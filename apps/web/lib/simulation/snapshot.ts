import type { CharacterEntry } from '@/lib/character-entry'
import { officialEntry, officialIntro } from '@/lib/editorial/official-copy'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { characterCanSeeMessage } from '@/lib/messenger/inbox'
import { sceneOpening } from '@/lib/intro-dialogue'
import { characterContext, conversationContext } from './character-context'
import { needsSettingDigest } from '@miro/engine'
import { scheduleSettingDigest } from '@/lib/setting-digest'
import { memoryRetriever } from '@/lib/ai/memory'
import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm'
import {
  db, characters, characterVisualIdentities, events, memories, messages, npcs, realityContacts, relationships,
  callSessions, roleplaySessions, scenes, userSettings, worldStates, worlds,
} from '@miro/db'
import { DEFAULT_CHARACTER_STATE, describeRoutine, lifeLines, localClock, momentLines, type CharacterState, type ContactBoundary, expandRandomMacros } from '@miro/domain'
import { recentLife } from '@/lib/agency/life'
import { activeMoments } from '@/lib/reality/moments'
import { characterAvailability } from '@/lib/reality/routine'
import { memoryLagFor } from '@/lib/ai/memory-jobs'
import { getConversationPersona } from '@/lib/persona'
import { adultModeGateFor } from '@/lib/ops/safety'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { auxiliaryLLM } from './mock-llm'
import { bridgeSummarizer, decideAdultTurn, inlineMirrorEnabled, maskExplicitHistory } from './inline-mirror'
import { POLICY } from '@miro/config'
import type { SimulationSnapshot } from '@miro/engine'
import { isUuid } from '@/lib/uuid'

export type LoadedSession = {
  /** 12/26 내가 만든 작품인가 · 초안인 채로 연 방인가 · 달라진 점. */
  ownWork: boolean
  draft: boolean
  change: { text: string; at: string } | null
  entry?: CharacterEntry | null
  /** 12/8 시작 설정 이름('' = 기본). */
  openingScene?: string
  personaConfigured: boolean
  snapshot: SimulationSnapshot
  sessionId: string
  characterId: string
  characterName: string
  /** 11/17 화면 제목(작품명)용 — coverTitle({ slug, name }). */
  characterSlug?: string | null
  characterPhoto?: string | null
  /** 11/6: 갤러리 순서 = 여러 인물 카드의 인물 순서(01 첫 히로인, 02 둘째 …) — 채팅 아바타용. */
  characterImages?: string[]
  characterStatus: string | null
  characterStatusAt: Date | null
  /** 운영 제한. 새 턴/미디어를 거부한다. */
  restricted: boolean
  /** chat 이면 선연락·사진·통화·Live 가 이 세션에서 열리지 않는다. */
  experienceType: 'chat' | 'reality'
  /** 세션 정책 버전(§6). 자율성 코호트 판정에 세션 id 와 함께 넘긴다. */
  policyVersion: 'legacy:v1' | 'agency:v1'
  lastInteractionAt: Date
  contactBoundary: ContactBoundary | null
  /** 성인 모드 — on: 지금 켜짐(화면 토글), since: 처음 켠 시각(있으면 이 방의 모든 AI 호출이 성인 전용 모델로 간다). */
  adult: { on: boolean; since: Date | null; turn: boolean }
  /** 명령어(10/19) — 채팅에서 /이름 으로 부르는 한 턴 지시. 제작자가 캐릭터에 붙인 복사본. */
  commands: Array<{ name: string; hint: string; prompt: string }>
}

const RECENT_RESOLVED_EVENT_LIMIT = 24

/**
 * 재진입 시 마지막 메시지가 아니라 Simulation State 전체를 복구한다.
 * 본인 세션만 조회 가능하다.
 */
export async function loadSession(
  sessionId: string,
  userId: string,
  input = '',
  /** view: 화면을 그리기만 할 때(대화방·문자방 페이지, 10/27). AI 턴에만 쓰는 조회(기억 검색·NPC·지난 사건·장면·선연락·외형·통화·기억 지연·자기 삶·일정·생활 리듬)를 건너뛴다. 소유 확인과 언베일 판정·최근 대화·마스킹은 그대로 돈다. AI 호출에는 쓰지 말 것. */
  opts: { view?: boolean } = {},
): Promise<LoadedSession | null> {
  if (!isUuid(sessionId)) return null
  const ai = <T>(work: () => Promise<T>, empty: T): Promise<T> => opts.view ? Promise.resolve(empty) : work()
  const rows = await db
    .select({ session: roleplaySessions, character: characters, world: worldStates,
              relationship: relationships, worldSetting: worlds.worldSetting, worldGenre: worlds.genre })
    .from(roleplaySessions)
    .innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .innerJoin(worldStates, eq(worldStates.sessionId, roleplaySessions.id))
    .innerJoin(relationships, eq(relationships.sessionId, roleplaySessions.id))
    .leftJoin(worlds, eq(worlds.id, roleplaySessions.worldId))
    .where(and(
      eq(roleplaySessions.id, sessionId),
      eq(roleplaySessions.userId, userId),
      isNull(roleplaySessions.deletedAt),
    ))
    .limit(1)

  const row = rows[0]
  if (!row) return null
  // 인라인 미러링이 켜져 있으면 일반 방은 언베일 스위치와 무관하게 열린다(턴마다 아래에서 모델을 정한다). 언베일 방은 스위치가 켜져 있어야 한다.
  const unveilOn = await homeUnveilEnabled(userId)
  // 12/4 보안: 성인 전용 작품은 방을 읽을 때마다 확인한다 — 입장 때만 봐서, 성인 전용으로 바뀌기 전에 연 방은 언베일(본인인증 성인)을 안 켠 사람·청소년도 계속 대화할 수 있었다. 만든 사람 본인은 그대로.
  if (row.character.adultOnly && row.character.ownerId !== userId && !unveilOn) return null
  const inline = inlineMirrorEnabled() && row.session.adultSince === null
  if (row.session.adultSince !== null ? !unveilOn : !inline && unveilOn) return null

  const [activeEvents, recentlyResolvedEvents, coolingEvents, sessionNpcs, sessionMemories, currentScene, recent, recentContacts, visual, owner, calls, memoryLag, userPersona, life, adultOk, moments] = await Promise.all([
    db.select().from(events)
      .where(and(eq(events.sessionId, sessionId), inArray(events.status, ['active', 'escalated']))),
    ai(() => db.select().from(events)
      .where(and(eq(events.sessionId, sessionId), eq(events.status, 'resolved')))
      .orderBy(sql`${events.resolvedAtTurn} DESC NULLS LAST`, desc(events.id))
      .limit(RECENT_RESOLVED_EVENT_LIMIT), []),
    ai(() => db.selectDistinctOn([events.type]).from(events)
      .where(and(eq(events.sessionId, sessionId), eq(events.status, 'resolved'), gt(events.cooldownUntilTurn, row.session.turnCount)))
      .orderBy(events.type, desc(events.cooldownUntilTurn), desc(events.id)), []),
    ai(() => db.select().from(npcs).where(and(eq(npcs.sessionId, sessionId), eq(npcs.isActive, true))), []),
    ai(() => memoryRetriever.retrieve({ sessionId, userId, query: input, limit: 40 }), []),
    row.world.currentSceneId && !opts.view
      ? db.select().from(scenes).where(eq(scenes.id, row.world.currentSceneId)).limit(1)
      : Promise.resolve([]),
    db.select().from(messages)
      .where(and(eq(messages.sessionId, sessionId), isNull(messages.hiddenAt), inArray(messages.role, ['user', 'character', 'narrator', 'npc']), characterCanSeeMessage))
      .orderBy(desc(messages.createdAt), desc(messages.turnIndex), desc(messages.id))
      // 11/10 긴 맥락: 대사 창 30개(ECHO 는 최대 60개)와 요약 입력(10턴마다 지난 30턴)을 함께 채운다.
      .limit(60),
    ai(() => db.select({ channel: realityContacts.channel, sentAt: realityContacts.sentAt })
      .from(realityContacts)
      .where(and(eq(realityContacts.sessionId, sessionId), eq(realityContacts.status, 'sent')))
      .orderBy(desc(realityContacts.sentAt)).limit(3), []),
    ai(() => db.select().from(characterVisualIdentities)
      .where(and(eq(characterVisualIdentities.characterId, row.character.id), eq(characterVisualIdentities.isActive, true)))
      .orderBy(desc(characterVisualIdentities.version), desc(characterVisualIdentities.createdAt), desc(characterVisualIdentities.id)).limit(1), []),
    // 현실 시계는 사용자 시간대로 — 캐릭터가 "지금 몇 시인지" 알아야 하루의 때에 맞게 말한다.
    db.select({ timeZone: userSettings.timeZone, language: userSettings.language }).from(userSettings).where(eq(userSettings.userId, userId)).limit(1),
    // 최근 통화 — 못 받은 전화, 끊은 전화를 캐릭터가 안다. 울리는 중인 것은 아직 사실이 아니다.
    ai(() => db.select().from(callSessions).where(and(eq(callSessions.sessionId, sessionId), inArray(callSessions.status, ['ended', 'missed', 'declined', 'unanswered'])))
      .orderBy(desc(callSessions.createdAt)).limit(3), []),
    ai(() => memoryLagFor(sessionId), false),
    // 사용자가 정한 자기 설정 — 캐릭터가 부를 이름과 소개(없으면 '사용자').
    getConversationPersona(userId, sessionId),
    // 자기 삶 — 대화가 없는 동안 캐릭터가 겪은 일(미로 캐릭터의 자율성 세션에만 생긴다).
    row.character.experienceType === 'reality' && !opts.view ? recentLife(sessionId) : Promise.resolve([]),
    // 성인 모드 대사 지시는 매 턴 다시 판정한다 — 켠 뒤에 캐릭터 나이가 바뀌거나 인증이 사라지면 일반 기준으로 돌아간다(모델은 그대로 전용).
    row.session.adultMode && row.session.adultSince ? adultModeGateFor(userId, row.character.id, sessionId).then((g) => g.allowed) : Promise.resolve(false),
    // 사용자가 말한 자기 일정 — 캐릭터가 기억했다가 그날이 다가오거나 지나면 챙긴다(10/9).
    ai(() => activeMoments(sessionId), []),
  ])
  // 이번 턴 모델 — 언베일 방은 늘 전용 모델, 인라인 일반 방은 게이트를 통과하고 성인 맥락일 때만(입력 감지만으로는 안 넘어간다).
  const inlineGate = inline && unveilOn ? await adultModeGateFor(userId, row.character.id, sessionId) : null
  const inlineAdult = !!inlineGate && decideAdultTurn({ gateAllowed: inlineGate.allowed, input, lastExplicit: recent.find(m => m.role === 'character')?.isExplicit === true })
  const adultTurn = row.session.adultSince !== null || inlineAdult
  // 상용 모델로 가는 턴이면 이력의 언베일 원문을 줄거리로 바꾼다(요약은 언베일 전용 모델, 구간별 캐시).
  const history = adultTurn ? recent.reverse() : await maskExplicitHistory(recent.reverse(), bridgeSummarizer(
    () => auxiliaryLLM(row.character.name, { userId, sessionId, requestId: randomUUID(), workload: 'background', origin: 'inline:mirror', adult: true }),
    z.object({ summary: z.string() }), row.character.name))
  const timeZone = owner[0]?.timeZone ?? POLICY.reality.defaultTimeZone
  const now = new Date()
  // 생활 리듬은 미로 캐릭터의 것이다(연락 프로필이 있어야 한다).
  const availability = row.character.experienceType === 'reality' && !opts.view ? await characterAvailability(row.character.id, now, timeZone) : null

  const c = row.character
  const character = characterContext(c, visual[0], true)
  // 1/2 긴 비밀설정인데 지금 글로 만든 요약이 없으면 응답 뒤에 만든다(저장 때 실패했거나 이 기능 전에 저장된 작품). 이번 턴은 예전처럼 앞부분을 싣는다.
  if (!c.slug && needsSettingDigest(c.secret) && !character.personality.secretDigest) void scheduleSettingDigest(c.id).catch(() => undefined)
  // 기본이 아닌 시작 상황으로 연 방은 그 장면의 첫 장면 설명을 쓴다(10/6).
  const opening = sceneOpening(officialIntro(c, c.sampleDialogue), row.session.openingScene)?.context
  if (opening) character.worldRole.startingContext = opening
  // 11/12 설정집 항목 중 다른 시작 설정 전용은 뺀다(시작 설정을 안 고른 방은 전용 항목 없이).
  if (character.worldRole.lore) character.worldRole.lore = character.worldRole.lore.filter(e => !e.scene || e.scene === row.session.openingScene)
  // 12/8 시작 상황별 보조 프롬프트('' = 기본 시작).
  const scenePrompt = c.sceneExtras?.[row.session.openingScene ?? '']?.prompt
  if (scenePrompt?.trim()) character.worldRole.scenePrompt = scenePrompt
  // 12/8 크랙: 시작 설정 전용 스탯·사진 — 다른 시작 설정 것은 이 방에서 뺀다(사진은 코드 번호를 지키려고 off 표시만). 에덴 프리셋: 이 시작 설정의 인물만.
  const sceneName = row.session.openingScene ?? ''
  if (character.worldRole.stats) character.worldRole.stats = character.worldRole.stats.filter(st => !st.scene || st.scene === sceneName)
  if (character.worldRole.situationImages) character.worldRole.situationImages = character.worldRole.situationImages.map((e, i) => { const sc = c.situationImages?.[i]?.scene; return sc && sc !== sceneName ? { ...e, off: true } : e })
  const castOnly = c.sceneExtras?.[sceneName]?.cast
  if (castOnly?.length && character.worldRole.cast) character.worldRole.cast = character.worldRole.cast.filter(p => castOnly.includes(p.name))
  // 12/8 에덴 템플릿 변수({{random:1-100}}·{{pick:A|B}}) — 지시문에 들어가는 작가 글마다 매 턴 새로 뽑는다.
  const wr = character.worldRole
  character.personality.personality = expandRandomMacros(character.personality.personality)
  // 1/1 비밀설정도 — 옮겨온 원고는 대부분 이 칸에 들어간다.
  if (character.personality.secret) character.personality.secret = expandRandomMacros(character.personality.secret)
  for (const k of ['rules', 'scenePrompt', 'startingContext', 'statusFormat'] as const) if (wr[k]) wr[k] = expandRandomMacros(wr[k]!)
  if (wr.lore) wr.lore = wr.lore.map(e => (e.content.includes('{{') ? { ...e, content: expandRandomMacros(e.content) } : e))
  // 11/19 상태창이 있는 작품: 직전 상태창을 AI 에 넘겨 값이 턴마다 이어지게(빠뜨린 턴엔 turn.ts 가 이걸 그대로 붙인다).
  // 12/26 화면만 그릴 때도 커스텀 화면이 있는 작품은 읽는다 — miro.state.status 가 늘 비어 있었다.
  if (character.worldRole.statusFormat?.trim() && (!opts.view || c.uiComponents?.length)) { const last = await lastStatus(sessionId); if (last) character.worldRole.lastStatus = last }
  const snapshot: SimulationSnapshot = {
    character,
    world: row.world as never,
    worldSetting: row.worldSetting ? expandRandomMacros(row.worldSetting) : row.worldSetting,
    worldGenre: row.worldGenre,
    relationship: row.relationship as never,
    scene: (currentScene[0] ?? null) as never,
    memories: sessionMemories,
    recentMessages: conversationContext(history, timeZone),
    activeEvents: activeEvents as never,
    recentlyResolvedEvents: [...new Map([...recentlyResolvedEvents, ...coolingEvents].map((event) => [event.id, event])).values()] as never,
    activeNpcs: sessionNpcs as never,
    recentRealityContacts: recentContacts
      .filter((c): c is { channel: string; sentAt: Date } => c.sentAt !== null),
    turnCount: row.session.turnCount,
    memoryLag,
    userPersona,
    userLanguage: owner[0]?.language ?? null,
    experienceType: c.experienceType,
    contactBoundary: row.session.contactBoundary,
    characterState: { ...DEFAULT_CHARACTER_STATE, ...(row.session.characterState as Partial<CharacterState>) },
    statValues: row.session.statValues,
    userNote: row.session.userNote,
    clock: localClock(now, timeZone),
    routine: availability ? describeRoutine(availability.routine, availability) : null,
    life: lifeLines(life, timeZone),
    userMoments: momentLines(moments, now, timeZone),
    adultMode: adultOk || inlineAdult,
    recentCalls: calls.map((c) => {
      const when = localClock(c.endedAt ?? c.createdAt, timeZone).label
      const kind = c.channel === 'voice' ? '음성통화' : '영상통화'
      const what = c.status === 'unanswered' ? `사용자가 걸었지만 내가 받지 못함(${c.reason ?? '바쁜'} 중)`
        : c.status === 'missed' ? '내가 걸었지만 사용자가 받지 않음'
        : c.status === 'declined' ? '내가 걸었지만 사용자가 끊음'
        : `${c.direction === 'incoming' ? '내가 건' : '사용자가 건'} ${kind} ${Math.round((c.durationSec ?? 0) / 60)}분`
      return `${when} · ${what}`
    }),
  }

  return {
    snapshot,
    entry: officialEntry(c, c.sampleDialogue, row.session.openingScene),
    /** 12/8 이 방의 시작 설정 이름('' = 기본) — 시작 상황별 플레이 가이드·추천 답변을 고른다. */
    openingScene: row.session.openingScene ?? '',
    personaConfigured: row.session.userPersona !== null,
    sessionId,
    characterId: c.id,
    characterName: c.name,
    characterSlug: c.slug,
    characterPhoto: c.images[0] ?? null,
    characterImages: c.images,
    characterStatus: row.session.characterStatus,
    characterStatusAt: row.session.characterStatusAt,
    restricted: row.session.restrictedAt !== null,
    experienceType: c.experienceType,
    policyVersion: row.session.policyVersion,
    contactBoundary: row.session.contactBoundary,
    lastInteractionAt: row.session.lastInteractionAt,
    adult: { on: row.session.adultMode, since: row.session.adultSince, turn: adultTurn },
    commands: c.commands,
    ownWork: c.ownerId === userId,
    draft: row.session.draft && c.isDraft,
    // 방을 연 뒤에 적힌 '달라진 점'만 — 처음 온 사람에겐 뜻이 없다.
    change: c.workNotice?.change && c.ownerId !== userId && row.session.turnCount > 0 && new Date(c.workNotice.change.at) > row.session.createdAt ? c.workNotice.change : null,
  }
}

export { inArray }

/** 이 방에서 가장 최근 상태창 글(인트로 포함). 없으면 null. */
export async function lastStatus(sessionId: string): Promise<string | null> {
  const [row] = await db.execute<{ text: string }>(sql`
    SELECT b->>'text' AS text FROM messages m, jsonb_array_elements(m.blocks) b
    WHERE m.session_id = ${sessionId}::uuid AND m.hidden_at IS NULL AND b->>'type' = 'status' AND coalesce(b->>'text', '') <> ''
    ORDER BY m.turn_index DESC LIMIT 1`)
  return row?.text ?? null
}
