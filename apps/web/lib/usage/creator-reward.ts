import { and, desc, eq, gte, inArray, like, or, sql } from 'drizzle-orm'
import { characters, db, officialVoices, rechargeGrants, rechargeLedger, turnUndos, usageLedger, users } from '@miro/db'
import { commit, reserve, type UsageTransaction } from './guard'
import { revisionEffective } from '@/lib/legal/revisions'
import { isUuid } from '@/lib/uuid'

/**
 * 창작 보상 1단계(11/11) — 다른 사람이 내 캐릭터와 대화하며 실제로 쓴 토큰의 일부를 만든 사람 지갑에 미로 토큰으로 적립한다(현금 아님).
 * 공식 캐릭터·자기 캐릭터와의 대화는 빼고, 턴 차감이 취소되면(리롤·실패) 같이 회수한다. 지급은 (provider, 예약 id) UNIQUE 로 한 번만.
 * 어뷰징은 가입 3일 미만·게스트 제외와 하루 상한으로 막는다. 유료 토큰으로 낸 몫의 보상만 수익(출금 가능)에 쌓인다.
 */
// 11/12 사용자: "업계 최고로, 지금은 원가를 따질 때가 아니다 — 30% 고정"(베이비챗 일반 10~13%·독점 28~37%, 제타는 정산 제도 확인 안 됨). 등급·독점 조건 없이 누구나.
// 내리는 건 회원에게 불리한 변경(30일 전 공지)이라 쉽게 못 내린다.
// 12/30 사용자: 현금 출금을 없애고 비율도 낮춘다(30 → 10%) — 약관 개정 시행일(2027-01-31, 30일 전 공지)의 대화부터. 그 전 대화는 30%.
export const REWARD_CHANGE = '2027-01-31'
export const CREATOR_REWARD_RATES = { before: 0.3, after: 0.1 } as const
export const creatorRewardRate = (now = new Date()) => revisionEffective('service', REWARD_CHANGE, now) ? CREATOR_REWARD_RATES.after : CREATOR_REWARD_RATES.before
export const CREATOR_REWARD_PROVIDER = 'creator_reward'
/** 무료 토큰(월간 제공·출석·가입 선물)으로 한 대화의 보상 — 출금이 안 되니 수익이 아니라 일반 지갑으로 바로 들어간다. */
export const CREATOR_REWARD_FREE_PROVIDER = 'creator_reward_free'
const REWARD_PROVIDERS = [CREATOR_REWARD_PROVIDER, CREATOR_REWARD_FREE_PROVIDER]
/**
 * 목소리 보상(11/12) — 목소리만 올리는 크리에이터를 위해: 다른 회원이 내가 녹음해 공개한 목소리로 답을 들으면 그 턴에 쓴 토큰의 3% 를 목소리 주인에게.
 * 작품 보상(10%)과 같은 지갑·같은 규칙(유료 몫만 수익, 가입 3일 미만·게스트 제외, 하루 상한, 차감 취소 시 회수)이고 비율만 작다(사용자 결정 3%).
 * 한 턴에 여러 회원의 목소리가 쓰이면 3% 를 목소리 수로 나눈다. 운영자 목소리·자기 목소리로 들은 턴은 없다.
 */
export const VOICE_REWARD_RATE = 0.03
export const VOICE_REWARD_PROVIDER = 'voice_reward'
export const VOICE_REWARD_FREE_PROVIDER = 'voice_reward_free'
export const VOICE_REWARD_DAILY_CAP_PER_PAYER = 930   // 11/22 1미로 = 1원 개편: 100 → 930(같은 원화 가치)
const VOICE_PROVIDERS = [VOICE_REWARD_PROVIDER, VOICE_REWARD_FREE_PROVIDER]
/** 11/11 어뷰징 막기 — 한 사람이 같은 크리에이터에게 하루(한국 시간)에 만들어 줄 수 있는 대화 보상 상한, 보상에서 빼는 새 계정 기간. */
export const REWARD_DAILY_CAP_PER_PAYER = 8400   // 11/12 비율을 3배(10→30%)로 올리며 같이 3배 — 한 사람이 하루 3,000 토큰을 쓸 때까지라는 기준은 그대로. 11/22 1미로 = 1원 개편: 900 → 8,400(같은 원화 가치)
export const REWARD_NEW_ACCOUNT_DAYS = 3
/** 보상 기록의 externalRef = '예약 id|캐릭터 id' — 예약 id 로 한 번만 지급하고, 캐릭터 id 로 작품별 수익을 묶는다. */
const refOf = (reservationId: string, characterId: string) => `${reservationId}|${characterId}`
const KST_DAY_START = sql`date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'`
/** 2단계 응원하기(11/11) — 충전한 토큰으로 만든 사람을 응원하면, 만든 사람이 그 70%를 받는다(베이비챗 첫 등급과 같은 비율). */
export const CHEER_PROVIDER = 'creator_cheer'
export const CHEER_SHARE = 0.7
/** 11/22 1미로 = 1원 개편: [100, 300, 500, 1000] → 10배(1,000원~10,000원). */
export const CHEER_AMOUNTS = [1000, 3000, 5000, 10000] as const

/** 턴 차감이 확정된 뒤 같은 트랜잭션에서 부른다. */
export async function accrueCreatorReward(tx: UsageTransaction, opts: { reservationId: string; payerId: string; characterId: string }): Promise<void> {
  const [c] = await tx.select({ ownerId: characters.ownerId, isOfficial: characters.isOfficial }).from(characters).where(eq(characters.id, opts.characterId)).limit(1)
  if (!c?.ownerId || c.isOfficial) return
  await accrueOwnerReward(tx, { reservationId: opts.reservationId, payerId: opts.payerId, ownerId: c.ownerId, key: opts.characterId })
}

/** 보상 계산 본체. 같은 규칙(30%, 유료 몫만 수익, 새 계정·게스트 제외, 한 사람→같은 제작자 하루 상한, 예약당 한 번). */
async function accrueOwnerReward(tx: UsageTransaction, opts: { reservationId: string; payerId: string; ownerId: string; key: string }): Promise<void> {
  const [l] = await tx.select({ amount: usageLedger.amount, status: usageLedger.status }).from(usageLedger).where(eq(usageLedger.id, opts.reservationId)).limit(1)
  if (!l || l.status !== 'committed') return
  const c = { ownerId: opts.ownerId }
  if (c.ownerId === opts.payerId) return
  // 게스트·가입 직후 계정의 대화는 보상하지 않는다 — 계정을 새로 만들어 자기 작품을 돌리는 걸 막는다.
  const [payer] = await tx.select({ isGuest: users.isGuest, createdAt: users.createdAt }).from(users).where(eq(users.id, opts.payerId)).limit(1)
  if (!payer || payer.isGuest || Date.now() - payer.createdAt.getTime() < REWARD_NEW_ACCOUNT_DAYS * 86_400_000) return
  // 12/11 사용자: 같은 기기에서 쓰인 계정끼리는 대화 보상 없음(응원과 같은 규칙).
  if (await sharesDevice(opts.payerId, c.ownerId, null, tx)) return
  // 한 사람 → 같은 크리에이터 하루 상한. 보낸 사람(예약의 주인)은 기록의 예약 id 로 찾는다.
  const [today] = await tx.execute<{ sum: number }>(sql`select coalesce(sum(g.amount), 0)::int as sum from ${rechargeGrants} g
    join ${usageLedger} l on l.id::text = split_part(g.external_ref, '|', 1)
    where g.user_id = ${c.ownerId} and g.provider in (${CREATOR_REWARD_PROVIDER}, ${CREATOR_REWARD_FREE_PROVIDER}) and g.status = 'active' and l.user_id = ${opts.payerId} and g.created_at >= ${KST_DAY_START}`)
  const rate = creatorRewardRate()
  const amount = Math.min(Math.floor(l.amount * rate), REWARD_DAILY_CAP_PER_PAYER - (today?.sum ?? 0))
  if (amount <= 0) return
  // 이 턴에서 충전 토큰으로 낸 몫의 보상 비율(creatorRewardRate) 까지만 수익, 나머지는 일반 지갑.
  const [paid] = await tx.select({ n: sql<number>`coalesce(sum(${rechargeLedger.amount}), 0)::int` }).from(rechargeLedger)
    .innerJoin(rechargeGrants, and(eq(rechargeGrants.id, rechargeLedger.grantId), eq(rechargeGrants.source, 'purchase')))
    .where(eq(rechargeLedger.ledgerId, opts.reservationId))
  const earned = Math.min(amount, Math.floor((paid?.n ?? 0) * rate))
  // 11/14 사용자: 무료 토큰으로 한 대화는 보상 없음(베이비챗과 같은 방식) — 약관 개정(2026-12-14 시행, 30일 전 공지)부터. 그 전엔 일반 지갑으로.
  const free = revisionEffective('service', '2026-12-14') ? 0 : amount - earned
  const ref = refOf(opts.reservationId, opts.key)
  for (const [provider, n] of [[CREATOR_REWARD_PROVIDER, earned], [CREATOR_REWARD_FREE_PROVIDER, free]] as const) {
    if (n > 0) await tx.insert(rechargeGrants).values({ userId: c.ownerId, amount: n, source: 'grant', provider, externalRef: ref }).onConflictDoNothing()
  }
}

/** 턴 차감이 취소되면 그 턴의 창작 보상도 회수한다. */
export async function revokeCreatorReward(tx: UsageTransaction, reservationId: string): Promise<void> {
  await tx.update(rechargeGrants).set({ status: 'revoked' })
    .where(and(inArray(rechargeGrants.provider, [...REWARD_PROVIDERS, ...VOICE_PROVIDERS]), or(eq(rechargeGrants.externalRef, reservationId), like(rechargeGrants.externalRef, `${reservationId}|%`))))
}

/**
 * 목소리 보상 적립 — 답을 목소리로 들려준 뒤 부른다(/api/tts 한 턴 통째 경로). voices = 그 턴에 쓰인 엔진 쪽 목소리 id 들.
 * 그 턴의 차감 기록은 되돌리기 기록(turn_undos — 방마다 마지막 턴 하나)에서 찾는다: 방금 받은 답을 들을 때만 적립되고, 지난 답을 다시 들을 때는 없다.
 * 같은 턴·같은 목소리는 (provider, externalRef) UNIQUE 로 한 번만.
 */
export async function accrueVoiceReward(opts: { sessionId: string; messageId: string; payerId: string; voices: string[] }): Promise<void> {
  const ids = [...new Set(opts.voices.filter(Boolean))]
  if (!ids.length) return
  const owned = (await db.select({ id: officialVoices.id, ownerId: officialVoices.ownerId }).from(officialVoices)
    .where(and(inArray(officialVoices.providerVoiceId, ids), eq(officialVoices.status, 'active'))))
    .filter((v): v is { id: string; ownerId: string } => !!v.ownerId && v.ownerId !== opts.payerId)
  if (!owned.length) return
  await db.transaction(async tx => {
    const [undo] = await tx.select({ before: turnUndos.before }).from(turnUndos)
      .where(and(eq(turnUndos.sessionId, opts.sessionId), sql`${opts.messageId}::uuid = any(${turnUndos.messageIds})`)).limit(1)
    const reservationId = undo?.before.ledgerId
    if (!reservationId) return
    const [l] = await tx.select({ amount: usageLedger.amount, status: usageLedger.status, userId: usageLedger.userId }).from(usageLedger).where(eq(usageLedger.id, reservationId)).limit(1)
    if (!l || l.status !== 'committed' || l.userId !== opts.payerId) return
    const [payer] = await tx.select({ isGuest: users.isGuest, createdAt: users.createdAt }).from(users).where(eq(users.id, opts.payerId)).limit(1)
    if (!payer || payer.isGuest || Date.now() - payer.createdAt.getTime() < REWARD_NEW_ACCOUNT_DAYS * 86_400_000) return
    // 12/11 사용자: 같은 기기에서 쓰인 계정의 목소리에는 보상 없음(나누는 수는 그대로 — 같은 기기 몫은 그냥 안 준다).
    const sameDevice = new Set<string>()
    for (const v of owned) if (await sharesDevice(opts.payerId, v.ownerId, null, tx)) sameDevice.add(v.ownerId)
    const [paid] = await tx.select({ n: sql<number>`coalesce(sum(${rechargeLedger.amount}), 0)::int` }).from(rechargeLedger)
      .innerJoin(rechargeGrants, and(eq(rechargeGrants.id, rechargeLedger.grantId), eq(rechargeGrants.source, 'purchase')))
      .where(eq(rechargeLedger.ledgerId, reservationId))
    const share = (n: number) => Math.floor(n * VOICE_REWARD_RATE / owned.length)
    for (const voice of owned) {
      if (sameDevice.has(voice.ownerId)) continue
      const [today] = await tx.execute<{ sum: number }>(sql`select coalesce(sum(g.amount), 0)::int as sum from ${rechargeGrants} g
        join ${usageLedger} l on l.id::text = split_part(g.external_ref, '|', 1)
        where g.user_id = ${voice.ownerId} and g.provider in (${VOICE_REWARD_PROVIDER}, ${VOICE_REWARD_FREE_PROVIDER}) and g.status = 'active' and l.user_id = ${opts.payerId} and g.created_at >= ${KST_DAY_START}`)
      const amount = Math.min(share(l.amount), VOICE_REWARD_DAILY_CAP_PER_PAYER - (today?.sum ?? 0))
      if (amount <= 0) continue
      const earned = Math.min(amount, share(paid?.n ?? 0))
      const ref = `${reservationId}|voice:${voice.id}`
      for (const [provider, n] of [[VOICE_REWARD_PROVIDER, earned], [VOICE_REWARD_FREE_PROVIDER, amount - earned]] as const) {
        if (n > 0) await tx.insert(rechargeGrants).values({ userId: voice.ownerId, amount: n, source: 'grant', provider, externalRef: ref }).onConflictDoNothing()
      }
    }
  })
}

/** 내 음성 화면의 목소리 보상 요약 — 이번 달(한국 시간)·누적. */
export async function voiceRewardSummary(userId: string): Promise<{ month: number; total: number }> {
  const monthStart = sql`date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'`
  const [row] = await db.select({
    total: sql<number>`coalesce(sum(${rechargeGrants.amount}), 0)::int`,
    month: sql<number>`coalesce(sum(${rechargeGrants.amount}) filter (where ${rechargeGrants.createdAt} >= ${monthStart}), 0)::int`,
  }).from(rechargeGrants).where(and(eq(rechargeGrants.userId, userId), inArray(rechargeGrants.provider, VOICE_PROVIDERS), eq(rechargeGrants.status, 'active')))
  return { month: row?.month ?? 0, total: row?.total ?? 0 }
}

/** 내 캐릭터 화면의 창작 보상 요약 — 이번 달(한국 시간)·누적. */
export async function creatorRewardSummary(userId: string): Promise<{ month: number; total: number }> {
  const monthStart = sql`date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'`
  const [row] = await db.select({
    total: sql<number>`coalesce(sum(${rechargeGrants.amount}), 0)::int`,
    month: sql<number>`coalesce(sum(${rechargeGrants.amount}) filter (where ${rechargeGrants.createdAt} >= ${monthStart}), 0)::int`,
  }).from(rechargeGrants)
    .where(and(eq(rechargeGrants.userId, userId), inArray(rechargeGrants.provider, [...REWARD_PROVIDERS, CHEER_PROVIDER]), eq(rechargeGrants.status, 'active'), gte(rechargeGrants.amount, 1)))
  return { month: row?.month ?? 0, total: row?.total ?? 0 }
}

export class CheerError extends Error {}

/**
 * 12/11 사용자: 같은 기기에서 쓰인 계정끼리는 응원 금지, 대화·목소리 보상도 없음 — 카드 충전 → 응원 → 출금으로 현금화하는 길(환금성)을 막는다.
 * 기기 = 방문 통계 쿠키 miro_anon(1년). 화면 이동 기록(page_viewed)에 로그인한 회원과 함께 남으므로, 두 회원이 같은 값을 쓴 적이 있으면 같은 기기로 본다.
 * ponytail: analytics_events 를 user_id 로 훑는다(색인 없음, 지금 수천 행) — 커지면 (user_id) 색인이나 회원-기기 표를 따로 둘 것.
 */
async function sharesDevice(userId: string, ownerId: string, anonId?: string | null, exec: Pick<UsageTransaction, 'execute'> = db): Promise<boolean> {
  const current = anonId && /^[0-9a-f-]{36}$/.test(anonId) ? anonId : ''
  const rows = await exec.execute(sql`select 1 from analytics_events o
    where o.user_id = ${ownerId} and o.event = 'page_viewed'
      and o.props->>'anonId' in (select s.props->>'anonId' from analytics_events s where s.user_id = ${userId} and s.event = 'page_viewed' union select ${current})
    limit 1`)
  return [...rows].length > 0
}

/**
 * 응원 보내기 — 보낸 사람 지갑에서 충전한 토큰만 차감하고(가입 선물·창작 보상 토큰은 안 된다 — 무료 토큰을 다른 계정으로 옮기는 통로를 막는다),
 * 만든 사람에게 70% 를 미로 토큰으로 준다. requestId 가 같으면 한 번만 처리된다.
 */
/** 처리했으면 알림용 정보(만든 사람·캐릭터·받은 양), 같은 requestId 로 이미 처리된 거면 null. */
export async function sendCheer(opts: { userId: string; characterId: string; amount: number; requestId: string; anonId?: string | null }): Promise<{ ownerId: string; characterName: string; images: string[]; earned: number } | null> {
  if (!CHEER_AMOUNTS.includes(opts.amount as typeof CHEER_AMOUNTS[number])) throw new CheerError('invalid_amount')
  if (!isUuid(opts.requestId)) throw new CheerError('invalid_request')
  if (!isUuid(opts.characterId)) throw new CheerError('not_cheerable')
  const [c] = await db.select({ ownerId: characters.ownerId, isOfficial: characters.isOfficial, isPublic: characters.isPublic, deletedAt: characters.deletedAt, name: characters.name, images: characters.images })
    .from(characters).where(eq(characters.id, opts.characterId)).limit(1)
  if (!c || c.deletedAt || !c.isPublic || c.isOfficial || !c.ownerId) throw new CheerError('not_cheerable')
  if (c.ownerId === opts.userId) throw new CheerError('own_character')
  const ownerId = c.ownerId
  if (await sharesDevice(opts.userId, ownerId, opts.anonId)) throw new CheerError('same_device')
  const earned = Math.floor(opts.amount * CHEER_SHARE)
  const done = await db.transaction(async tx => {
    const reservation = await reserve({ userId: opts.userId, kind: 'cheer', tokenAmount: opts.amount, paidOnly: true, idempotencyKey: `cheer:${opts.userId}:${opts.requestId}` }, tx)
    if (reservation.reused) return false
    await commit(reservation.reservationId, undefined, tx)
    await tx.insert(rechargeGrants).values({ userId: ownerId, amount: earned, source: 'grant', provider: CHEER_PROVIDER, externalRef: refOf(reservation.reservationId, opts.characterId) })
      .onConflictDoNothing()
    return true
  })
  return done ? { ownerId, characterName: c.name, images: c.images ?? [], earned } : null
}

/** 작품별 이번 달(한국 시간) 수익 — 대화 보상과 받은 응원을 따로. 캐릭터 id → 값. */
export async function creatorRewardByCharacter(userId: string): Promise<Map<string, { reward: number; cheer: number }>> {
  const monthStart = sql`date_trunc('month', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'`
  const rows = await db.execute<{ character: string; reward: number; cheer: number }>(sql`select split_part(external_ref, '|', 2) as character,
      coalesce(sum(amount) filter (where provider <> ${CHEER_PROVIDER}), 0)::int as reward,
      coalesce(sum(amount) filter (where provider = ${CHEER_PROVIDER}), 0)::int as cheer
    from ${rechargeGrants} where user_id = ${userId} and status = 'active' and provider in (${CREATOR_REWARD_PROVIDER}, ${CREATOR_REWARD_FREE_PROVIDER}, ${CHEER_PROVIDER})
      and created_at >= ${monthStart} and external_ref like '%|%'
    group by 1`)
  return new Map([...rows].map(r => [r.character, { reward: r.reward, cheer: r.cheer }]))
}

/**
 * 11/25 사용자: 창작자 이벤트 — 기간(KST)에 작품을 만들어(이식 포함) 공개한 사람은 그 기간 카본 무료(처음엔 아르곤, 11/27 카본으로). 워든은 주지 않는다.
 * 11/30 사용자: 기간을 12/1~12/7 일주일로(원래 11/27~12/4, 닫아 둔 채였다). 12/4: 그 기간에 공개하면 공개한 날부터 7일 무료.
 * 하루 150턴(아르곤 대화 호출 수)을 넘으면 그날만 일반 차감. ponytail: 날짜·상한 고정, 기간 전에 만든 작품을 기간 중 공개로 바꾼 건 안 셈.
 */
// 12/4 사용자: 무료는 공개한 날부터 7일(사람마다) — 공개 마감은 12/7 끝 그대로, 무료는 늦으면 12/14 까지.
// 12/8 사용자: 2차 — 공개 마감 12/14 끝까지 연장, 하루 상한 없앰(무제한). 12/1~ 공개한 사람도 남은 날은 무제한으로 이어진다.
const ARGON_PASS = { modelId: 'claude-opus',   /* 1/1 사용자: 카본 대신 Opus(1/1 까지 무료권을 받은 사람은 없었다). 11/27: 아르곤 대신 카본 */ dailyTurns: Number.MAX_SAFE_INTEGER, from: Date.parse('2026-12-30T00:00:00+09:00'), until: Date.parse('2027-03-01T00:00:00+09:00'), days: 7 }   // 12/31 사용자: 공개 마감 1/28 → 2/28 끝까지 연장(배너는 1.1~2.28, 12/30·31 에 공개한 사람도 그대로 받는다). 12/30 사용자: 12/31 로 미뤘다가 같은 날 오후 바로 시작(12/29 오후 6시~그때까지 공개된 작품은 없었다). 12/29 사용자: 시작을 12/29 오후 6시로(12/28 에 정한 낮 12시에서 미룸 — 12시~그때까지 공개된 작품은 없었다. 그 전 12/1 00:00). 공개 ~ 1/28 끝(12/27 사용자: 배너 기간 12.28~1.28 로 연장. 12/11 사용자: 12/14 → 12/31 연장)
// 12/8 사용자: 만든 날이 아니라 '공개한 날'부터 7일 — published_at(처음 공개한 시각). 예전에 만든 작품을 기간 안에 공개해도 받는다.
const passWhere = (userId: string) => sql`owner_id = ${userId} and is_public and not is_draft and deleted_at is null
  and published_at >= ${new Date(ARGON_PASS.from).toISOString()}::timestamptz and published_at < ${new Date(ARGON_PASS.until).toISOString()}::timestamptz and published_at > now() - make_interval(days => ${ARGON_PASS.days})`
const passWork = (userId: string) => sql`exists(select 1 from ${characters} where ${passWhere(userId)})`
/** 12/21 사용자: 프로필의 이용권 카드용 — 카본 무료가 끝나는 시각(가장 늦게 공개한 작품 + 7일), 없으면 null. */
export async function carbonPassUntil(userId: string, now = Date.now()): Promise<Date | null> {
  if (now < ARGON_PASS.from || now >= ARGON_PASS.until + ARGON_PASS.days * 86_400_000) return null
  const [row] = await db.select({ at: characters.publishedAt }).from(characters).where(passWhere(userId)).orderBy(desc(characters.publishedAt)).limit(1)
  return row?.at ? new Date(row.at.getTime() + ARGON_PASS.days * 86_400_000) : null
}
/** 이 시각 뒤에 공개하면 무료권이 없다 — 홈 이벤트 배너도 같은 시각에 내려간다(12/27). */
/** 12/28 사용자: 이벤트는 시작 시각(ARGON_PASS.from)에 시작 — 팝업은 시작부터 끝까지만 보인다(날짜가 없는 그림이라, 시작 전에 보고 공개하면 무료권이 안 나온다). */
export const carbonEventOn = (now = Date.now()) => now >= ARGON_PASS.from && now < ARGON_PASS.until
/** 12/30 사용자: 홈 배너는 시작 전부터 예고로 걸고(기간이 그림에 적혀 있다) 끝나면 내린다. */
export const carbonEventOver = (now = Date.now()) => now >= ARGON_PASS.until
/** 12/29 사용자: 이번 이벤트에서 무료권을 한 번이라도 받았는지 — 이벤트 기간에 처음 공개한 작품이 있으면 받은 사람이다(무료 7일이 지났거나 그 뒤 비공개·삭제해도 그대로). 홈 이벤트 팝업을 다시 띄우지 않는 데 쓴다. */
export async function carbonPassEver(userId: string): Promise<boolean> {
  const rows = await db.execute<{ ok: boolean }>(sql`select exists(select 1 from ${characters} where owner_id = ${userId}
    and published_at >= ${new Date(ARGON_PASS.from).toISOString()}::timestamptz and published_at < ${new Date(ARGON_PASS.until).toISOString()}::timestamptz) as ok`)
  return !![...rows][0]?.ok
}
/** 무료권이 통하는 모델 — 채팅 화면이 이 모델에만 '알파 없이 보내기'를 연다(서버 argonPassTurn 과 같은 기준). */
export const PASS_MODEL = ARGON_PASS.modelId
/** 공개 완료 안내용 — 지금 카본 무료를 받는 중인지. */
export async function carbonPassActive(userId: string, now = Date.now()): Promise<boolean> {
  if (now < ARGON_PASS.from || now >= ARGON_PASS.until + ARGON_PASS.days * 86_400_000) return false
  const rows = await db.execute<{ ok: boolean }>(sql`select ${passWork(userId)} as ok`)
  return !![...rows][0]?.ok
}
export async function argonPassTurn(userId: string, modelId: string, now = Date.now()): Promise<boolean> {
  if (modelId !== ARGON_PASS.modelId || now < ARGON_PASS.from || now >= ARGON_PASS.until + ARGON_PASS.days * 86_400_000) return false
  const rows = await db.execute<{ ok: boolean }>(sql`select ${passWork(userId)}
      and (select count(*) from ai_usage where user_id = ${userId} and model_id = ${modelId} and task = 'dialogue'
        and created_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') < ${ARGON_PASS.dailyTurns} as ok`)
  return !![...rows][0]?.ok
}
