import { staticSetting } from '@miro/domain'
import { randomUUID } from 'node:crypto'
import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { characterAgencyCohort, characterAgencyMode } from '@miro/config'
import { authoredCharacter, createAgencyState, type AuthoredDocument } from '@miro/domain'
import { hashAuthoredCharacter } from '@miro/engine'
import { db, characters, worlds, characterVisualIdentities, characterRevisions, characterRuntimeStates, roleplaySessions } from '@miro/db'
import { afterResponse } from '@/lib/defer'
import { observe } from '@/lib/observe'
import { characterContext } from '@/lib/simulation/character-context'
import { resolveRpLLM } from '@/lib/simulation/mock-llm'
import { userAdult } from '@/lib/simulation/room-adult'
import { authoredDocument } from './authored'

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
export type CharacterRevision = typeof characterRevisions.$inferSelect
const NUMERIC_TRAITS = new Set(['personality.jealousy', 'personality.initiative', 'personality.emotionalExpression'])
// 11/24 예전 판의 문서에는 사진 목록이 들어 있다 — 그걸 뺀 내용이 지금 설정과 같으면 같은 판이다(다시 정리하지 않는다).
const PHOTO_FIELD = 'worldRole.situationImages'
const withoutPhotos = (d: AuthoredDocument): AuthoredDocument => ({
  fields: Object.fromEntries(Object.entries(d.fields).filter(([k]) => !k.startsWith(PHOTO_FIELD))),
  explicitFields: d.explicitFields.filter(k => !k.startsWith(PHOTO_FIELD)),
})
// jsonb 는 키 순서를 바꿔 돌려준다 — 키를 정렬해 비교한다.
const stable = (v: unknown) => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x)

/**
 * 세션: 그 세션의 자율성이 켜져 있을 때. 저장(세션 없음): 자율성이 live 이면 언제나(또는 운영 밖 '*' 코호트) —
 * 미로 캐릭터는 저장하는 순간 성격 규칙을 정리해 둬야 첫 대화의 첫 마디부터 그 사람이다(2026-10-02, 전엔 운영 저장은 잡지 않았다).
 */
function captureAllowed(sessionId?: string, policyVersion?: string): boolean {
  if (sessionId) return characterAgencyMode(sessionId, policyVersion) !== 'off'
  return characterAgencyMode() === 'live' || (characterAgencyMode() !== 'off' && characterAgencyCohort().all)
}

/** Called inside the authenticated character save/start transaction. Never rewrites an existing revision. */
export async function captureAgencyRevision(
  tx: Transaction, characterId: string, options: { explicitFields?: string[]; sessionId?: string; policyVersion?: string } = {},
): Promise<CharacterRevision | null> {
  if (!captureAllowed(options.sessionId, options.policyVersion)) return null
  // All capture/edit callers take the character row lock before related profile writes/reads.
  // A new session consequently receives one complete saved profile, not half of a concurrent edit.
  const [character] = await tx.select().from(characters)
    .where(and(eq(characters.id, characterId), isNull(characters.deletedAt))).for('update').limit(1)
  if (!character) throw new Error('CHARACTER_NOT_FOUND')
  const [world] = await tx.select().from(worlds).where(eq(worlds.characterId, characterId)).limit(1)
  const [visual] = await tx.select().from(characterVisualIdentities).where(and(
    eq(characterVisualIdentities.characterId, characterId), eq(characterVisualIdentities.isActive, true),
  )).orderBy(desc(characterVisualIdentities.version), desc(characterVisualIdentities.createdAt)).limit(1)
  const [previous] = await tx.select().from(characterRevisions).where(eq(characterRevisions.characterId, characterId))
    .orderBy(desc(characterRevisions.createdAt), desc(characterRevisions.id)).limit(1)
  const explicitFields = [...(previous?.authored.explicitFields ?? []), ...(options.explicitFields ?? [])]
    .filter(field => NUMERIC_TRAITS.has(field))
  // 판에는 작성자가 쓴 것만 고정한다 — 관계 성격표는 저장 뒤에 따로 만들어져 실행 때 지금의 표를 얹는다(turn-context).
  const profile = { character: authoredCharacter(characterContext(character, visual)), worldSetting: staticSetting(world?.worldSetting ?? null, 'world'), worldGenre: world?.genre ?? null }
  const authored = authoredDocument(profile.character, profile.worldSetting, explicitFields, profile.worldGenre)
  const sourceHash = hashAuthoredCharacter(authored)
  if (previous && previous.sourceHash !== sourceHash && previous.status !== 'failed' && hashAuthoredCharacter(withoutPhotos(previous.authored)) === sourceHash) {
    // 사진 목록만 지금 것으로 맞춘다(문서·해시 밖이라 정리 결과와 무관) — 바뀌었을 때만 쓴다.
    if (stable(previous.profile.character.worldRole.situationImages) !== stable(profile.character.worldRole.situationImages)) {
      await tx.update(characterRevisions).set({ profile }).where(eq(characterRevisions.id, previous.id))
    }
    return { ...previous, profile }
  }
  const [inserted] = await tx.insert(characterRevisions).values({ characterId, sourceHash, authored, profile })
    .onConflictDoNothing({ target: [characterRevisions.characterId, characterRevisions.sourceHash] }).returning()
  if (inserted) return inserted
  const [existing] = await tx.select().from(characterRevisions).where(and(
    eq(characterRevisions.characterId, characterId), eq(characterRevisions.sourceHash, sourceHash),
  )).limit(1)
  if (!existing) throw new Error('AGENCY_REVISION_NOT_FOUND')
  return existing
}

/** Pin the source even while compilation is pending. An edit cannot replace this session's character. */
export async function pinAgencyRevision(tx: Transaction, sessionId: string, revision: CharacterRevision | null, now = new Date(), policyVersion?: string): Promise<boolean> {
  if (!revision || characterAgencyMode(sessionId, policyVersion) !== 'live') return false
  const [session] = await tx.select({ id: roleplaySessions.id }).from(roleplaySessions).where(and(
    eq(roleplaySessions.id, sessionId), eq(roleplaySessions.characterId, revision.characterId),
    eq(roleplaySessions.status, 'active'), isNull(roleplaySessions.deletedAt),
  )).limit(1)
  if (!session) throw new Error('AGENCY_REVISION_SESSION_MISMATCH')
  const [inserted] = await tx.insert(characterRuntimeStates).values({
    sessionId, revisionId: revision.id, mode: 'live', state: createAgencyState(revision.id, now.toISOString()),
  }).onConflictDoNothing({ target: characterRuntimeStates.sessionId }).returning({ sessionId: characterRuntimeStates.sessionId })
  return Boolean(inserted)
}

/**
 * 자율성이 live 인 동안 미로 캐릭터의 판을 미리 잡고 정리한다(스케줄러 정리 단계, 한 번에 limit 개).
 * 판이 없는 캐릭터는 지금 설정으로 잡고, 정리되지 않은 판(대기·3회 미만 실패)은 정리한다 — 켠 직후의 기존 캐릭터도
 * 첫 대화 전에 준비된다. 저장 직후의 정리(scheduleAgencyCompilation)가 응답 뒤 작업에서 유실돼도 여기서 거둔다.
 */
export async function precompileAgencyRevisions(limit = 2): Promise<number> {
  if (characterAgencyMode() !== 'live') return 0
  const missing = await db.select({ id: characters.id }).from(characters)
    .leftJoin(characterRevisions, eq(characterRevisions.characterId, characters.id))
    .where(and(eq(characters.experienceType, 'reality'), isNull(characters.deletedAt), isNull(characterRevisions.id))).limit(limit)
  for (const { id } of missing) await db.transaction(tx => captureAgencyRevision(tx, id))
  // 공개 캐릭터는 설정이 바뀌었는지 매번 본다 — 시드·공식 문구 수정·판 형식 변경은 편집기를 거치지 않아, 새 판이 첫 대화 때에야
  // 생겨 그 첫 턴이 옛 경로로 돌았다(10/17 운영 서이안). 바뀐 게 없으면 기존 판을 돌려줄 뿐이다(DB 만, 모델 호출 없음).
  // ponytail: 공개 캐릭터 전부를 매번 훑는다(10/17 12명). 수백 명이 되면 설정 갱신 시각 컬럼으로 바뀐 것만.
  const listed = await db.select({ id: characters.id }).from(characters)
    .where(and(eq(characters.experienceType, 'reality'), eq(characters.isPublic, true), isNull(characters.deletedAt)))
  for (const { id } of listed) await db.transaction(tx => captureAgencyRevision(tx, id))
  const pending = await db.select({ id: characterRevisions.id, ownerId: characters.ownerId }).from(characterRevisions)
    .innerJoin(characters, eq(characters.id, characterRevisions.characterId))
    .where(and(isNull(characters.deletedAt), or(eq(characterRevisions.status, 'pending'),
      and(inArray(characterRevisions.status, ['compiling', 'failed']), lt(characterRevisions.attempts, 3), lt(characterRevisions.leaseUntil, new Date()))),
      // 11/24 비용: 그 캐릭터의 가장 새 판이거나 어느 방이 쓰고 있는 판만 정리한다 — 설정을 하루에 여러 번 고치면 이미 대체된 판까지 하나씩 다 정리했다.
      // 12/29 비용: 초안은 방이 쓰는 판만 — 저장 때 예약을 빼도(create·edit actions) 임시저장한 초안의 가장 새 판을 여기서 다시 정리했다. 게시하면 가장 새 판으로 거둔다.
      sql`((not ${characters.isDraft} and ${characterRevisions.createdAt} = (select max(r2.created_at) from character_revisions r2 where r2.character_id = ${characterRevisions.characterId}))
        or exists (select 1 from character_runtime_states rs where rs.revision_id = ${characterRevisions.id}))`))
    // 공개 캐릭터 여럿이 한 번에 바뀌면(10/17: 7명) 한 번에 2개씩으로는 정리가 몇 시간 밀렸다 — 4개까지(같은 정리 함수의 300초 안에서 다른 단계 몫을 남긴다). 배경 호출은 서버마다
    // 한 번에 하나만 허용되므로(acquireProvider) 차례로 한다(하나 약 17초).
    .orderBy(desc(characterRevisions.createdAt)).limit(Math.max(limit, 4))
  const { compileAgencyRevision } = await import('./runtime')
  let compiled = 0
  for (const revision of pending) {
    const llm = resolveRpLLM('캐릭터 설정', { userId: revision.ownerId ?? undefined, requestId: randomUUID(), workload: 'background', usageUnits: 0, adult: await userAdult(revision.ownerId) }, true)
    if (await compileAgencyRevision(revision.id, llm)) compiled++
  }
  return compiled
}

/** Shares the existing provider gateway, user budget and compile lease; no model call in the save transaction. */
export async function scheduleAgencyCompilation(revisionId: string | null | undefined, userId: string): Promise<void> {
  if (!revisionId || characterAgencyMode() === 'off') return
  await afterResponse(async () => {
    try {
      // Dynamic import keeps capture independent from runtime loading and its lazy capture path.
      const { compileAgencyRevision } = await import('./runtime')
      // ai_usage.request_id is a uuid column: a composite key here made every compile fail.
      const llm = resolveRpLLM('캐릭터 설정', {
        userId, requestId: randomUUID(), workload: 'background', usageUnits: 0, adult: await userAdult(userId),   // 11/24 언베일을 켠 계정의 설정은 처음부터 OpenRouter
        shadow: characterAgencyMode() === 'shadow',
      }, true) // 11/18 수위 높은 설정이 Gemini 안전 필터에 막혀 3회 한도를 다 쓰고 영영 정리되지 않았다(스키장에서 생긴 일 등)
      await compileAgencyRevision(revisionId, llm)
    } catch {
      observe('agency.compilation_schedule_failed', { revisionId })
    }
  })
}
