import { expandRandomMacros } from '@miro/domain'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { adultModeGateFor } from '@/lib/ops/safety'
import { officialIntro } from '@/lib/editorial/official-copy'
import { introMessages, sceneOpening } from '@/lib/intro-dialogue'
import { and, eq, isNull, isNotNull, or, sql } from 'drizzle-orm'
import { db, characters, messages, relationships, roleplaySessions, worldStates, worlds } from '@miro/db'
import { captureAgencyRevision, pinAgencyRevision, scheduleAgencyCompilation } from '@/lib/agency/revisions'
import { defaultSessionPolicy } from '@miro/config'
import { inWrittenOrder } from './commit'
import { inlineMirrorEnabled } from './inline-mirror'

/** 시작 관계 기본값. 캐릭터는 처음부터 사용자에게 호감을 보이지 않는다 (명세서 4.1). */
const DEFAULT_START = {
  trust: 15, attraction: 5, jealousy: 0,
  protectiveness: 15, emotionalDistance: 80, attachment: 5,
  stage: 'stranger' as const,
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type StartedSession = { sessionId: string; characterId: string; isOfficial: boolean; created: boolean }

/**
 * 역할극 세션 생성 (또는 재진입).
 *
 * 같은 캐릭터라도 사용자마다 별도 세션과 별도 World/Relationship 을 만든다 — User A 의 토마스와
 * User B 의 토마스는 서로 다른 관계를 형성한다. 시작 상태는 DB 의 worlds/characters 행에서 읽는다.
 * 사용자가 만든 캐릭터도, 알파의 게스트 계정도 같은 경로를 탄다.
 */
export async function createRoleplaySession(
  userId: string, key: string,
  opts: { opening?: string; scene?: string; unveil?: boolean; fresh?: boolean } = {},
): Promise<StartedSession> {
  const found = await db
    .select({
      characterId: characters.id, isOfficial: characters.isOfficial,
    })
    .from(characters)
    .innerJoin(worlds, eq(worlds.characterId, characters.id))
    .where(and(
      UUID.test(key) ? eq(characters.id, key) : eq(characters.slug, key),
      or(eq(characters.isOfficial, true), eq(characters.isPublic, true), eq(characters.linkShared, true), eq(characters.ownerId, userId)),
      // 12/26 초안은 만든 사람만 연다(초안으로 대화해 보기).
      or(eq(characters.isDraft, false), eq(characters.ownerId, userId)),
      isNull(characters.deletedAt),
    ))
    .limit(1)
  const character = found[0]
  if (!character) throw new Error('CHARACTER_NOT_FOUND')

  let unveil = opts.unveil ?? await homeUnveilEnabled(userId)
  if (unveil) {
    const gate = await adultModeGateFor(userId, character.characterId)
    // 12/29 홈 19 토글만 켜 둔 사람은 막지 않고 일반 방으로 연다 — 나이 칸이 비어 있는 유저 작품이 전부 오류 화면('잠시 문제가 생겼어요')이었다.
    // 언베일로 열어 달라고 직접 요청한 경우(opts.unveil)만 예전처럼 거절한다. 언베일 여부는 턴마다 다시 판정한다.
    // 방을 따로 두는 배포(MIRO_INLINE_MIRROR=0)는 토글을 켠 동안 일반 방이 안 열리므로 예전처럼 거절한다.
    if (!gate.allowed) { if (opts.unveil || !inlineMirrorEnabled()) throw new Error(`UNVEIL_UNAVAILABLE:${gate.next}`); unveil = false }
  }
  // 11/3 사용자 결정: 언베일도 같은 방에서 이어진다(인라인 미러링 — 턴마다 언베일 모델로 보낼지 정하고, 상용 모델엔 원문 대신 줄거리).
  // 미러링을 끈 배포(MIRO_INLINE_MIRROR=0)만 예전처럼 언베일 방을 따로 둔다.
  const separate = unveil && !inlineMirrorEnabled()
  const modeCondition = separate ? isNotNull(roleplaySessions.adultSince) : isNull(roleplaySessions.adultSince)
  // 11/10 처음부터 다시(다회차) — 지금 방은 보관(archived)으로 남기고 새 방을 연다. 보관한 방도 대화 목록에서 열린다.
  if (opts.fresh) await db.update(roleplaySessions).set({ status: 'archived' }).where(and(
    eq(roleplaySessions.userId, userId), eq(roleplaySessions.characterId, character.characterId),
    eq(roleplaySessions.status, 'active'), isNull(roleplaySessions.deletedAt), modeCondition,
  ))
  const existing = await db.select({ id: roleplaySessions.id }).from(roleplaySessions)
    .where(and(
      eq(roleplaySessions.userId, userId), eq(roleplaySessions.characterId, character.characterId),
      eq(roleplaySessions.status, 'active'), isNull(roleplaySessions.deletedAt), modeCondition,
    )).limit(1)
  // 재진입은 저장된 상태 위에서 이어진다. 새 세션을 만들지 않는다.
  if (existing[0] && separate) await db.update(roleplaySessions).set({ adultMode: true }).where(eq(roleplaySessions.id, existing[0].id))
  if (existing[0]) return { sessionId: existing[0].id, characterId: character.characterId, isOfficial: character.isOfficial, created: false }

  const result = await db.transaction(async (tx) => {
    // Serialize double-clicks/retries for the same user's character before seeding intro messages.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId + ':' + character.characterId}, 0))`)
    const [active] = await tx.select({ id: roleplaySessions.id }).from(roleplaySessions).where(and(
      eq(roleplaySessions.userId, userId), eq(roleplaySessions.characterId, character.characterId),
      eq(roleplaySessions.status, 'active'), isNull(roleplaySessions.deletedAt), modeCondition,
    )).limit(1)
    if (active) {
      if (separate) await tx.update(roleplaySessions).set({ adultMode: true }).where(eq(roleplaySessions.id, active.id))
      return { sessionId: active.id, created: false, revisionId: undefined }
    }

    // Recheck access and read the opening under the same row lock as profile edits/capture.
    const [starting] = await tx.select({
      id: characters.id, slug: characters.slug,
      worldId: worlds.id, worldLocation: worlds.location, startingTime: characters.startingTime,
      initialRelationship: characters.initialRelationship, dialogue: characters.sampleDialogue,
      experienceType: characters.experienceType, isDraft: characters.isDraft,
    }).from(characters).innerJoin(worlds, eq(worlds.characterId, characters.id)).where(and(
      eq(characters.id, character.characterId),
      or(eq(characters.isOfficial, true), eq(characters.isPublic, true), eq(characters.linkShared, true), eq(characters.ownerId, userId)),
      or(eq(characters.isDraft, false), eq(characters.ownerId, userId)), isNull(characters.deletedAt),
    )).for('update', { of: characters }).limit(1)
    if (!starting) throw new Error('CHARACTER_NOT_FOUND')
    starting.dialogue = officialIntro(starting, starting.dialogue)

    // 세션 정책 버전은 만들 때 한 번 정해진다(§6). 이후는 switchSessionPolicy 가 전환 표시와 함께 바꾼다.
    const policyVersion = defaultSessionPolicy(starting.experienceType)
    // 고른 시작 상황 — 기본이 아니면 그 장면의 시각·장소로 시작하고, 대화방에 이름을 남겨 AI 의 첫 장면 설명도 바꾼다(10/6).
    const scene = opts.opening ? null : sceneOpening(starting.dialogue, opts.scene)
    const [session] = await tx.insert(roleplaySessions).values({
      userId, characterId: character.characterId, worldId: starting.worldId, policyVersion,
      openingScene: scene ? opts.scene : null, draft: starting.isDraft,
      ...(separate ? { adultMode: true, adultSince: new Date() } : {}),
    }).returning({ id: roleplaySessions.id })
    const id = session!.id
    // 시작 시점의 세계 상태. 이후 턴마다 초기화되지 않고 누적된다.
    await tx.insert(worldStates).values({
      // 만들기·편집의 소유자 세션(create/edit actions)과 같은 자리표시 — 화면의 장면 표시("어딘가 · 저녁")가 경로마다 다르지 않게.
      sessionId: id, currentLocation: scene?.location ?? starting.worldLocation ?? '어딘가', currentTime: scene?.time ?? starting.startingTime,
    })
    // 캐릭터별 시작 관계. 값이 없으면 안전한 기본값으로 떨어진다.
    const { bonding: _curve, ...startingRelationship } = starting.initialRelationship
    await tx.insert(relationships).values({ sessionId: id, ...DEFAULT_START, ...startingRelationship })
    // 캐릭터가 먼저 보낸 첫 마디 — 있으면 대화가 이미 시작된 상태로 들어간다.
    // 고른 도입부의 2인칭 시점을 유지한다.
    // 12/8 템플릿 변수({{random:}}·{{pick:}})는 대화를 열 때 한 번 뽑는다.
    const openingMessages = introMessages(id, starting.dialogue.map(d => (d.text.includes('{{') ? { ...d, text: expandRandomMacros(d.text) } : d)), opts.opening, { scene: opts.scene })
    if (openingMessages.length) await tx.insert(messages).values(inWrittenOrder(openingMessages))
    const revision = starting.experienceType === 'reality'
      ? await captureAgencyRevision(tx, character.characterId, { sessionId: id, policyVersion }) : null
    await pinAgencyRevision(tx, id, revision, new Date(), policyVersion)
    return { sessionId: id, created: true, revisionId: revision?.id }
  })
  await scheduleAgencyCompilation(result.revisionId, userId)
  return { sessionId: result.sessionId, created: result.created, characterId: character.characterId, isOfficial: character.isOfficial }
}
