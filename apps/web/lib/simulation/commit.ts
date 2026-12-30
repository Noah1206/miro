import { and, eq, inArray, or, sql } from 'drizzle-orm'
import {
  db, events, memories, messages, npcs, relationships, roleplaySessions,
  scenes, worldStates, usageLedger, conversationRequests, userMoments,
  characterRuntimeStates, characterDecisions, characters, users, stateTransitions, turnUndos, type TurnUndoBefore,
} from '@miro/db'
import {
  applyRelationshipDelta, buildSceneKey, contactBoundaryActive, dedupeCandidates, nextCooldownTurn, pruneMemories, tagsOf, type RealityIntent,
} from '@miro/domain'
import { POLICY, characterAgencyMode, productionRuntime } from '@miro/config'
import type { Memory, CharacterState, RelationshipState, StateTransitionRecord, MomentDraft } from '@miro/domain'
import type { ValidatedTransition, AgencyPlan, TurnPolicy } from '@miro/engine'
import { applyMessageReceipt } from '@/lib/agency/receipts'
import { settleTokensInTransaction } from '@/lib/usage/guard'
import { accrueCreatorReward } from '@/lib/usage/creator-reward'
import { enqueueMemoryJobs } from '@/lib/ai/memory-jobs'
import { groundedMemoryCandidates } from '@/lib/ai/memory-sources'

/** One INSERT shares one now(). Step rows by a microsecond so every reader ordering by created_at
 * (snapshot, reality context, chat page, archive preview) keeps the order they were written in. */
export function inWrittenOrder<T extends object>(rows: T[]) {
  return rows.map((row, index) => ({ ...row, createdAt: sql.raw(`now() + interval '${index} microseconds'`) }))
}

export class StaleStateError extends Error {
  constructor() {
    super('simulation state changed underneath this turn')
    this.name = 'StaleStateError'
  }
}

/** 되돌리기 기록의 기억 한 줄 — jsonb 에 담기므로 시각은 문자열로. */
const undoMemory = (m: typeof memories.$inferSelect) => ({ ...m, createdAt: m.createdAt.toISOString() })

/** 이번 턴에 저장된 메시지 행. 액션이 그대로 화면에 붙인다 — 페이지를 다시 받아 오지 않는다. */
export type CommittedMessage = { id: string; role: string; kind: string; content: string; blocks: unknown; turnIndex: number }

export type CommitInput = {
  sessionId: string
  /** 상황별 사진 URL(10/28) — 키워드가 맞은 턴에만. */
  /** 11/18 이번 답에 띄울 상황별 사진(AI 가 고른 순서대로, 최대 2장). */
  situationImages?: Array<{ url: string; after: number | null }>
  /** null for unmetered MIRO turns — there is no ledger row to commit. */
  reservationId?: string | null
  actualTokens?: number
  moments?: { cancel: string[]; drafts: MomentDraft[] }
  requestId?: string
  requestResult?: unknown
  characterId: string
  turnIndex: number
  userInput: string
  userMessageId?: string
  /** 언베일 모델이 쓴 턴 — 이 턴의 모든 메시지에 is_explicit 를 단다(상용 모델로 가는 기록에서 요약으로 바뀐다). */
  explicit?: boolean
  agency?: { version: number; plan: AgencyPlan }
  responseText: string
  blocks: ValidatedTransition['blocks']
  transition: ValidatedTransition
  /** 읽어온 시점의 버전. 커밋 시점에 바뀌었으면 실패한다. */
  worldVersion: number
  relationshipVersion: number
  currentRelationship: RelationshipState
  /** 중복 기억 판정을 위한 기존 기억. */
  existingMemories: Memory[]
  /** 이번 턴 이후의 캐릭터 상태. runTurn 이 만든다. */
  characterState?: CharacterState
  /** 11/10 이번 턴 뒤 스탯 값(작품에 스탯이 있을 때만) */
  statValues?: Record<string, number>
  /** Live Scene 장면 표시 한 줄 (장소 · 시간). 미로 세션에서 장면이 바뀐 턴에만 온다. */
  sceneMarker?: string | null
  /** scene(기본) = 만나서 나누는 장면, messenger = 문자. 메시지 kind 가 여기서 갈린다 — 화면이 kind 로 두 페이지를 나눈다. */
  channel?: 'scene' | 'messenger'
  /**
   * 원장(§3.4): 이 턴이 승인·거부·보류한 변경과 그것을 정한 정책. 같은 트랜잭션에 남는다.
   * 없으면(옛 호출) 기록하지 않는다 — 원장은 추가 기능이지 커밋의 전제가 아니다.
   */
  ledger?: { policy: TurnPolicy; records: StateTransitionRecord[]; triggerKey?: string }
  /** 기억 후처리(§3.5): 정책이 deferred 면 추출·요약 작업을 메시지와 같은 트랜잭션에 남긴다. */
  memoryJobs?: { userId: string; auxiliary: 'planned' | 'always' }
  /** 리롤(10/27): 다시 받을 수 있는 장면 턴이면 되돌리기 기록을 남긴다(다시 보낼 때 붙일 명령어와 함께). 없으면 옛 기록을 지운다. */
  undo?: { command: string | null; commandId: string | null; voice?: boolean }
}

/**
 * 한 턴의 상태 변화를 하나의 트랜잭션으로 커밋한다.
 *
 * world_states / relationships 는 읽어온 version 과 일치할 때만 갱신된다.
 * 동시에 두 요청이 들어오면 뒤늦은 쪽이 StaleStateError 로 실패하고,
 * 호출자가 최신 상태를 다시 읽어 재시도한다 — 조용한 덮어쓰기를 막는다.
 */
export async function commitTurn(input: CommitInput): Promise<{ messages: CommittedMessage[] }> {
  return db.transaction(async (tx) => {
    // Recheck after inference: deletion/restriction may happen while the model runs.
    const [session] = await tx.select().from(roleplaySessions).where(eq(roleplaySessions.id, input.sessionId)).for('update')
    if (!session || session.status !== 'active' || session.deletedAt || session.restrictedAt || session.characterId !== input.characterId) throw new StaleStateError()
    if (input.agency) {
      const [character] = await tx.select().from(characters).where(eq(characters.id, input.characterId)).for('share')
      const [user] = await tx.select().from(users).where(eq(users.id, session.userId)).for('share')
      if (!character || character.deletedAt || !user || user.deletedAt) throw new StaleStateError()
    }
    if (input.requestId) {
      const [r] = await tx.select().from(conversationRequests).where(eq(conversationRequests.id, input.requestId)).for('update')
      if (!r || r.sessionId !== input.sessionId || r.userId !== session.userId || r.status !== 'pending' || r.leaseUntil <= new Date()) throw new StaleStateError()
    }
    if (input.reservationId) {
      if (input.actualTokens !== undefined) {
        if (!await settleTokensInTransaction(tx, input.reservationId, session.userId, input.actualTokens)) throw new StaleStateError()
      } else {
        const [r] = await tx.update(usageLedger).set({ status: 'committed' }).where(and(eq(usageLedger.id, input.reservationId), eq(usageLedger.userId, session.userId), eq(usageLedger.status, 'reserved'))).returning({ id: usageLedger.id })
        if (!r) throw new StaleStateError()
      }
      // 11/11 창작 보상 — 다른 사람이 만든 캐릭터와의 턴이면 쓴 토큰의 일부(creatorRewardRate — 2027-01-31 부터 10%, 그 전 30%)를 만든 사람에게 적립한다.
      await accrueCreatorReward(tx, { reservationId: input.reservationId, payerId: session.userId, characterId: input.characterId })
    }
    const t = input.transition
    // 되돌리기 기록 — 이 턴이 덮어쓰기 전 값. 아래 단계들이 자기가 바꾸는 것의 이전 값을 채운다.
    const [worldBefore] = input.undo ? await tx.select().from(worldStates).where(eq(worldStates.sessionId, input.sessionId)).limit(1) : []
    const undo: Omit<TurnUndoBefore, 'versions' | 'world' | 'relationship' | 'session' | 'command'> = {
      runtime: null, events: { created: [], updated: [] }, npcs: [], moments: [], memories: { inserted: [], deleted: [] },
    }

    /* ---- world ---- */
    const worldPatch: Record<string, unknown> = {}
    if (t.worldDelta?.currentLocation) worldPatch.currentLocation = t.worldDelta.currentLocation
    if (t.worldDelta?.currentTime) worldPatch.currentTime = t.worldDelta.currentTime
    if (t.worldDelta?.worldStatus) worldPatch.worldStatus = t.worldDelta.worldStatus

    const worldUpdated = await tx.update(worldStates)
      .set({ ...worldPatch, version: input.worldVersion + 1, updatedAt: new Date() })
      .where(and(
        eq(worldStates.sessionId, input.sessionId),
        eq(worldStates.version, input.worldVersion),
      ))
      .returning({ id: worldStates.id })

    if (worldUpdated.length === 0) throw new StaleStateError()

    /* ---- relationship ---- */
    const next = applyRelationshipDelta(input.currentRelationship, t.relationshipDelta)
    const relUpdated = await tx.update(relationships)
      .set({
        trust: next.trust, attraction: next.attraction, jealousy: next.jealousy,
        protectiveness: next.protectiveness, emotionalDistance: next.emotionalDistance,
        attachment: next.attachment, stage: next.stage,
        version: input.relationshipVersion + 1, updatedAt: new Date(),
      })
      .where(and(
        eq(relationships.sessionId, input.sessionId),
        eq(relationships.version, input.relationshipVersion),
      ))
      .returning({ id: relationships.id })

    if (relUpdated.length === 0) throw new StaleStateError()

    /* ---- messages ---- */
    const ORDER: Record<string, number> = { user: 0, narrator: 1, character: 2 }
    const rows: Array<typeof messages.$inferInsert> = [
      // 음성 통화에서는 사용자가 말하기 전에 캐릭터가 먼저 말할 수 있다 — 그때는 캐릭터의 말만 남긴다.
      ...(input.userInput ? [{
        ...(input.userMessageId ? { id: input.userMessageId } : {}),
        sessionId: input.sessionId, role: 'user' as const, kind: input.channel === 'messenger' ? 'messenger' as const : 'text' as const,
        content: input.userInput, blocks: [], turnIndex: input.turnIndex, isExplicit: input.explicit ?? false,
      }] : []),
      // 장면 표시는 답장보다 먼저 — 장소가 바뀌고, 그 안에서 대사가 이어진다.
      ...(input.sceneMarker ? [{
        sessionId: input.sessionId, role: 'narrator' as const, kind: 'live_scene' as const,
        content: input.sceneMarker, blocks: [], turnIndex: input.turnIndex, isExplicit: input.explicit ?? false,
      }] : []),
      {
        sessionId: input.sessionId, role: 'character', kind: input.channel === 'messenger' ? 'reality_message' : 'text',
        content: input.responseText,
        blocks: input.blocks as never, turnIndex: input.turnIndex, isExplicit: input.explicit ?? false,
      },
      // 상황별 사진 — 답 바로 뒤 행에, AI 가 고른 순서대로(11/18 바베챗식, 최대 2장).
      // 11/18 사용자: 화면에선 답 중간 — anchor.after(답 블록 1부터 센 번호) 뒤에 그린다(messages.tsx). 없으면 답 끝.
      ...(input.situationImages ?? []).map(({ url, after }) => ({
        sessionId: input.sessionId, role: 'character' as const, kind: 'photo' as const,
        content: url, blocks: after ? [{ type: 'anchor', after }] : [], turnIndex: input.turnIndex, isExplicit: input.explicit ?? false,
      })),
    ]
    const inserted = (await tx.insert(messages).values(inWrittenOrder(rows)).returning({ id: messages.id, role: messages.role, kind: messages.kind, content: messages.content, blocks: messages.blocks, turnIndex: messages.turnIndex }))
      .sort((a, b) => (ORDER[a.role] ?? 9) - (ORDER[b.role] ?? 9))
    if (input.agency) {
      const { plan, version } = input.agency
      if (characterAgencyMode(input.sessionId, session.policyVersion) !== 'live' || (productionRuntime() && plan.providerMode !== 'live')
        || plan.decision.sessionId !== input.sessionId || plan.context.actor !== input.characterId) throw new StaleStateError()
      const [runtime] = await tx.select().from(characterRuntimeStates).where(eq(characterRuntimeStates.sessionId, input.sessionId)).for('update')
      if (!runtime || runtime.mode !== 'live' || runtime.version !== version || runtime.revisionId !== plan.decision.revisionId
        || runtime.state.sequence !== plan.transition.expectedSequence) throw new StaleStateError()
      undo.runtime = { state: runtime.state, nextWakeAt: runtime.nextWakeAt?.toISOString() ?? null }
      const reply = inserted.find(m => m.role === 'character')!
      const nextState = applyMessageReceipt(plan, reply.id)
      const due = nextState.goals.filter(g => g.status === 'active' && g.clock === 'real_time' && g.dueAt)
        .map(g => new Date(g.dueAt!)).sort((a, b) => a.getTime() - b.getTime())[0] ?? null
      const updated = await tx.update(characterRuntimeStates).set({ state: nextState, version: version + 1,
        nextWakeAt: due, updatedAt: new Date() }).where(and(eq(characterRuntimeStates.sessionId, input.sessionId),
          eq(characterRuntimeStates.version, version))).returning({ id: characterRuntimeStates.sessionId })
      if (!updated.length) throw new StaleStateError()
      await tx.insert(characterDecisions).values({ sessionId: input.sessionId, revisionId: runtime.revisionId,
        triggerKey: `chat:${input.requestId ?? inserted.find(m => m.role === 'user')!.id}`, mode: 'live',
        decision: plan.decision, providerMode: plan.providerMode })
    }
    // 재전송이 같은 결과를 돌려받도록 메시지까지 함께 남긴다.
    if (input.requestId) {
      await tx.update(conversationRequests)
        .set({ status: 'completed', result: { ...(input.requestResult as Record<string, unknown> | undefined), messages: inserted } })
        .where(eq(conversationRequests.id, input.requestId))
    }

    /* ---- event ---- */
    if (t.newEvent) {
      const [created] = await tx.insert(events).values({
        sessionId: input.sessionId,
        type: t.newEvent.candidate.type,
        status: 'active',
        context: t.newEvent.candidate.context,
        participantNpcIds: t.newEvent.candidate.participantNpcIds,
        continuationState: t.newEvent.candidate.context,
        cooldownUntilTurn: nextCooldownTurn(input.turnIndex),
        createdAtTurn: input.turnIndex,
      }).returning({ id: events.id })

      if (created) {
        undo.events.created.push(created.id)
        await tx.update(worldStates)
          .set({
            activeEventIds: sql`${worldStates.activeEventIds} || ${JSON.stringify([created.id])}::jsonb`,
          })
          .where(eq(worldStates.sessionId, input.sessionId))
      }
    }

    /* ---- event updates ---- */
    if (input.undo && t.eventUpdates.length) undo.events.updated = await tx.select({ id: events.id, status: events.status, continuationState: events.continuationState,
      consequences: events.consequences, cooldownUntilTurn: events.cooldownUntilTurn, resolvedAtTurn: events.resolvedAtTurn }).from(events)
      .where(and(eq(events.sessionId, input.sessionId), inArray(events.id, t.eventUpdates.map(u => u.eventId))))
    for (const u of t.eventUpdates) {
      const patch: Record<string, unknown> = { status: u.status }
      if (u.continuationState) patch.continuationState = u.continuationState
      if (u.status === 'resolved' || u.status === 'cancelled') {
        patch.resolvedAtTurn = input.turnIndex
        // 해결된 사건은 쿨다운이 시작된다 — 다음 턴에 곧바로 재발하지 않는다.
        patch.cooldownUntilTurn = nextCooldownTurn(input.turnIndex)
      }
      if (u.consequence) {
        patch.consequences = sql`${events.consequences} || ${JSON.stringify([u.consequence])}::jsonb`
      }

      await tx.update(events).set(patch)
        .where(and(eq(events.id, u.eventId), eq(events.sessionId, input.sessionId)))
    }

    // 해결/취소된 사건은 world 의 활성 목록에서 빠진다.
    const closed = t.eventUpdates
      .filter((u) => u.status === 'resolved' || u.status === 'cancelled')
      .map((u) => u.eventId)

    if (closed.length > 0) {
      const [w] = await tx.select({ ids: worldStates.activeEventIds })
        .from(worldStates).where(eq(worldStates.sessionId, input.sessionId)).limit(1)
      if (w) {
        await tx.update(worldStates)
          .set({ activeEventIds: w.ids.filter((id) => !closed.includes(id)) })
          .where(eq(worldStates.sessionId, input.sessionId))
      }
    }

    /* ---- npc introductions ---- */
    for (const intro of t.npcIntroductions) {
      const [created] = await tx.insert(npcs).values({
        sessionId: input.sessionId,
        name: intro.name,
        role: intro.role,
        knows: intro.knows,
        relationshipToCharacter: intro.relationshipToCharacter,
        relationshipToUser: intro.relationshipToUser,
      }).returning({ id: npcs.id })

      if (created) {
        undo.npcs.push(created.id)
        await tx.update(worldStates)
          .set({
            activeNpcIds: sql`${worldStates.activeNpcIds} || ${JSON.stringify([created.id])}::jsonb`,
          })
          .where(eq(worldStates.sessionId, input.sessionId))
      }
    }

    if (input.moments) {
      if (input.moments.cancel.length) undo.moments = (await tx.update(userMoments).set({ status: 'cancelled' })
        .where(and(eq(userMoments.sessionId, input.sessionId), inArray(userMoments.id, input.moments.cancel), eq(userMoments.status, 'active')))
        .returning({ id: userMoments.id })).map(m => m.id)
      if (input.moments.drafts.length) await tx.insert(userMoments).values(input.moments.drafts.map(d => ({
        sessionId: input.sessionId, sourceMessageId: inserted.find(message => message.role === 'user')!.id, ...d,
      }))).onConflictDoNothing()
    }

    /* ---- memories ---- */
    // 같은 사실을 반복 저장하지 않는다.
    const memorySource = inserted.find(message => message.role === 'user')?.id
    const grounded = memorySource ? await groundedMemoryCandidates(tx, t.memories, input.sessionId, memorySource) : []
    const replacements = grounded.filter(m => m.replaces && input.existingMemories.some(old => old.id === m.replaces && old.sessionId === input.sessionId && old.type === m.type))
      .map(m => m.replaces!)
    const candidates = grounded.filter(m => !m.replaces || replacements.includes(m.replaces))
    const fresh = dedupeCandidates(candidates, input.existingMemories.filter(m => !replacements.includes(m.id)) as never)
    if (fresh.length > 0) {
      const accepted = fresh.flatMap(m => m.replaces ? [m.replaces] : [])
      const summary = fresh.some(m => m.type === 'short_term_summary')
      if (input.undo && (accepted.length || summary)) undo.memories.deleted.push(...(await tx.select().from(memories).where(and(eq(memories.sessionId, input.sessionId),
        or(accepted.length ? inArray(memories.id, accepted) : undefined, summary ? eq(memories.type, 'short_term_summary') : undefined)))).map(undoMemory))
      if (accepted.length) await tx.delete(memories).where(and(eq(memories.sessionId, input.sessionId), inArray(memories.id, accepted)))
      // 11/3: 예전 요약은 '지난 이야기'로 남긴다. 11/10: 되돌릴 수 있는 턴(채팅방은 늘 그렇다)도 — 예전엔 지우기만 해서 채팅방의 과거가 요약 한 편에만 남았다.
      // 되돌릴 수 있게 원본은 지우고(undo.deleted 에 이미 담김) 같은 글의 '지난 이야기' 사본을 새로 넣는다 — 다시 받기가 사본을 지우고 원본을 되살린다.
      let chapters: string[] = []
      if (summary) {
        const old = and(eq(memories.sessionId, input.sessionId), eq(memories.type, 'short_term_summary'))
        if (input.undo) {
          const rows = await tx.delete(memories).where(old).returning()
          if (rows.length) chapters = (await tx.insert(memories).values(rows.map(({ id: _id, ...m }) => ({ ...m, type: 'chapter' as const })))
            .returning({ id: memories.id })).map(m => m.id)
        } else await tx.update(memories).set({ type: 'chapter' }).where(old)
      }
      undo.memories.inserted = chapters.concat((await tx.insert(memories).values(fresh.map((m) => ({
        sessionId: input.sessionId,
        characterId: input.characterId,
        sourceMessageId: m.sourceMessageId!,
        type: m.type,
        content: m.content,
        importance: Math.round(m.importance * 100),
        persistence: Math.round(m.persistence * 100),
        confidence: Math.round(m.confidence * 100),
        tags: tagsOf({ content: m.content, tags: m.tags ?? [] }),
      }))).returning({ id: memories.id })).map(m => m.id))

      // 한도를 넘으면 중요도가 낮은 것부터 정리한다.
      const all = await tx.select().from(memories)
        .where(eq(memories.sessionId, input.sessionId))
      const { drop } = pruneMemories(all as never, POLICY.memory.maxPerSession)
      const dropped = new Set(drop.map(m => m.id))
      if (input.undo) undo.memories.deleted.push(...all.filter(m => dropped.has(m.id) && !undo.memories.inserted.includes(m.id)).map(undoMemory))
      for (const m of drop) {
        await tx.delete(memories).where(eq(memories.id, m.id))
      }
    }

    /* ---- scene ---- */
    if (t.sceneDelta) {
      const [current] = await tx.select().from(worldStates)
        .where(eq(worldStates.sessionId, input.sessionId)).limit(1)

      const spec = {
        location: t.sceneDelta.location ?? current?.currentLocation ?? '',
        time: t.sceneDelta.time ?? current?.currentTime ?? '',
        mood: t.sceneDelta.mood ?? '',
        weather: t.sceneDelta.weather ?? '',
      }
      const sceneKey = buildSceneKey(spec)

      // 같은 장면이면 새로 만들지 않는다 — 기존 asset 재사용.
      const [existing] = await tx.select({ id: scenes.id }).from(scenes)
        .where(and(eq(scenes.sessionId, input.sessionId), eq(scenes.sceneKey, sceneKey)))
        .limit(1)

      const sceneId = existing?.id ?? (await tx.insert(scenes)
        .values({ sessionId: input.sessionId, ...spec, sceneKey })
        .returning({ id: scenes.id }))[0]?.id

      if (sceneId) {
        await tx.update(worldStates).set({ currentSceneId: sceneId })
          .where(eq(worldStates.sessionId, input.sessionId))
      }
    }

    /* ---- memory jobs ---- */
    const userMessage = inserted.find(m => m.role === 'user')
    if (input.memoryJobs && userMessage && input.userInput) {
      await enqueueMemoryJobs(tx, { sessionId: input.sessionId, characterId: input.characterId, userId: input.memoryJobs.userId, requestId: input.requestId,
        messageId: userMessage.id, turnIndex: input.turnIndex, input: input.userInput, auxiliary: input.memoryJobs.auxiliary })
    }

    /* ---- ledger ---- */
    // 원장은 저장된 사실만 가리킨다: 이 턴의 요청/메시지, 읽어온 버전, 결정. (session_id, trigger_key, seq) 고유 — 재시도가 효과를 두 번 남기지 못한다.
    if (input.ledger) {
      const cause = inserted.find(m => m.role === 'user')?.id ?? null
      const triggerKey = input.ledger.triggerKey ?? (input.requestId ? `chat:${input.requestId}` : `turn:${cause ?? input.turnIndex}`)
      // 전환 표시(§6.4): 이 세션의 마지막 턴과 다른 경로로 답했으면 원장에 남긴다 — 관계·대화는 그대로 이어진다.
      // 운영자의 전환 행(actor operator)은 '요청' 이지 실제로 돈 경로가 아니다 — 실제 턴끼리만 비교한다.
      const [last] = await tx.select({ engine: stateTransitions.engine }).from(stateTransitions)
        .where(and(eq(stateTransitions.sessionId, input.sessionId), sql`${stateTransitions.actor} <> 'operator'`))
        .orderBy(sql`${stateTransitions.createdAt} desc, ${stateTransitions.seq} desc`).limit(1)
      const records = [...(last && last.engine !== input.ledger.policy.engine
        ? [{ field: 'session.engine', before: last.engine, after: input.ledger.policy.engine, rule: 'policy_switch' as const, status: 'applied' as const, clock: 'real' as const, actor: 'server' }] : []),
        ...input.ledger.records]
      if (records.length) await tx.insert(stateTransitions).values(records.map((r, seq) => ({
        sessionId: input.sessionId, triggerKey, seq, policyVersion: input.ledger!.policy.version, engine: input.ledger!.policy.engine,
        revisionId: input.agency ? input.agency.plan.decision.revisionId : null, decisionId: r.decisionId ?? null, causeMessageId: cause,
        actor: r.actor, target: r.target ?? null, field: r.field, before: r.before ?? null, after: r.after ?? null, rule: r.rule, status: r.status, clock: r.clock,
        worldVersion: input.worldVersion + 1, relationshipVersion: input.relationshipVersion + 1, runtimeVersion: input.agency ? input.agency.version + 1 : null,
        outcomeRef: r.outcomeRef ?? null,
      })))
    }

    /* ---- session ---- */
    // AI 가 "나중에 연락하고 싶은 이유" 를 남겼다면 저장한다. 스케줄러가 우선 참고한다.
    // 사용자가 돌아와 턴을 진행했으므로 이전 의도는 더 이상 유효하지 않다 — 새 값으로 덮는다.
    await tx.update(roleplaySessions)
      .set({
        turnCount: input.turnIndex,
        lastInteractionAt: new Date(),
        // 지키지 않은 약속(첫 대화의 "이따 문자할게")은 대화가 이어져도 남긴다 — 새 의도가 없을 때만.
        pendingRealityIntent: contactBoundaryActive(session.contactBoundary, new Date()) ? null
          : t.realityIntent ?? ((session.pendingRealityIntent as RealityIntent | null)?.promise ? session.pendingRealityIntent : null),
        ...(input.characterState ? { characterState: input.characterState } : {}),
        ...(input.statValues ? { statValues: input.statValues } : {}),
      })
      .where(eq(roleplaySessions.id, input.sessionId))

    /* ---- undo (리롤) ---- */
    // 마지막 장면 턴 하나만 되돌릴 수 있다. 다른 경로(문자·통화)의 턴은 옛 기록을 지운다 — 그 뒤로는 되돌릴 턴이 없다.
    if (input.undo && worldBefore) {
      const r = input.currentRelationship
      const before: TurnUndoBefore = {
        versions: { world: input.worldVersion + 1, relationship: input.relationshipVersion + 1, runtime: input.agency ? input.agency.version + 1 : null },
        world: { currentLocation: worldBefore.currentLocation, currentTime: worldBefore.currentTime, worldStatus: worldBefore.worldStatus,
          activeEventIds: worldBefore.activeEventIds, activeNpcIds: worldBefore.activeNpcIds, currentSceneId: worldBefore.currentSceneId },
        relationship: { trust: r.trust, attraction: r.attraction, jealousy: r.jealousy, protectiveness: r.protectiveness,
          emotionalDistance: r.emotionalDistance, attachment: r.attachment, stage: r.stage },
        session: { turnCount: session.turnCount, lastInteractionAt: session.lastInteractionAt.toISOString(),
          pendingRealityIntent: session.pendingRealityIntent, characterState: session.characterState, statValues: session.statValues },
        command: { name: input.undo.command, sourceId: input.undo.commandId },
        ledgerId: input.reservationId ?? null,
        ...(input.undo.voice ? { voice: true } : {}),
        ...undo,
      }
      const record = { turnIndex: input.turnIndex, messageIds: inserted.map(m => m.id), input: input.userInput, before, createdAt: new Date() }
      await tx.insert(turnUndos).values({ sessionId: input.sessionId, ...record }).onConflictDoUpdate({ target: turnUndos.sessionId, set: record })
    } else await tx.delete(turnUndos).where(eq(turnUndos.sessionId, input.sessionId))
    return { messages: inserted }
  })
}
