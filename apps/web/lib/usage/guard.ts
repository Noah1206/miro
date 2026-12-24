import { and, asc, desc, eq, gt, inArray, isNull, notInArray, or, sql } from 'drizzle-orm'
import { db, rechargeGrants, rechargeLedger, subscriptions, usageLedger, usageWindows, users } from '@miro/db'
import { usagePolicy, productionRuntime, type Plan } from '@miro/config'
import { costOf, decide, isEntitled, isWindowActive, openWindow, type UsageKind } from '@miro/domain'
import { track } from '@/lib/analytics/track'
import { observe } from '@/lib/observe'
import { revokeCreatorReward } from './creator-reward'

export class UsageExceededError extends Error {
  constructor(readonly plan: Plan, readonly resetsAt: Date) {
    super('usage limit reached')
    this.name = 'UsageExceededError'
  }
}

export type Reservation = { reservationId: string; cost: number; windowId: string; reused: boolean; continuity: boolean
  /** 이 예약이 충전 잔액에서 쓴 양. 월간에서 쓴 양은 cost - fromGrants. */
  fromGrants: number }

/** `db` 또는 열려 있는 트랜잭션(tx) 어느 쪽으로도 읽을 수 있게. */
type Reader = Pick<typeof db, 'select'>

/**
 * 유효 요금제. 구독(active, 또는 해지됐지만 기간이 남은)이 있으면 pro.
 * 없으면 users.plan — P13 전까지는 dev 토글이 이 값을 쓴다.
 *
 * 트랜잭션 안에서 부를 때는 반드시 그 tx 를 넘긴다. 전역 `db` 로 읽으면 커넥션을
 * 하나 더 요구하는데, 바깥 트랜잭션이 이미 advisory lock 을 쥔 채 풀을 점유하고 있어
 * 풀 크기가 작으면(서버리스·pooler 환경의 max:1) 서로를 기다리다 멈춘다.
 */
export async function effectivePlan(userId: string, now = new Date(), reader: Reader = db): Promise<Plan> {
  const [sub] = await reader.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  // 운영에서는 실제 결제로 생긴 구독만 Pro 다 — 계좌이체 지급(provider 'bank_transfer', 9/16)도 실제 결제인데 9/15 게이트에 빠져
  // 승인·지급이 끝나도 ECHO 가 잠겨 있었다(9/27 운영 실측). users.plan 은 여전히 운영 판정에 쓰지 않는다.
  if (sub && (!productionRuntime() || sub.provider === 'stripe' || sub.provider === 'bank_transfer') && isEntitled(sub as never, now)) return 'pro'
  if (productionRuntime()) return 'free'
  const [u] = await reader.select({ plan: users.plan }).from(users).where(eq(users.id, userId)).limit(1)
  return u?.plan ?? 'free'
}

export type UsageTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * 충전 잔액에서 need 만큼 확보한다. 먼저 만료되는 잔액부터, 같으면 오래된 것부터 쓴다.
 *
 * 행을 FOR UPDATE 로 잠그므로 동시 요청이 같은 잔액을 두 번 쓰지 못한다 —
 * 호출부가 이미 사용자 advisory lock 을 쥐고 있고, 이 잠금이 그 안에서 한 번 더 막는다.
 * 확보한 총량이 need 에 못 미치면 부분 목록을 그대로 돌려준다 — 판단은 호출부가 한다.
 */
/**
 * 11/11 수익 지갑 — 창작 보상(유료 몫)·받은 응원은 일반 지갑과 따로 쌓인다. 대화 등에 자동으로 쓰이지 않고,
 * 크리에이터가 '지갑으로 옮기기'(단방향) 하거나 출금할 때만 빠진다(onlyProviders).
 */
export const EARNINGS_PROVIDERS = ['creator_reward', 'creator_cheer', 'voice_reward']   // voice_reward(11/12) = 목소리 보상 중 충전 토큰에서 생긴 몫
const notEarnings = or(isNull(rechargeGrants.provider), notInArray(rechargeGrants.provider, EARNINGS_PROVIDERS))

async function takeFromGrants(tx: UsageTransaction, userId: string, need: number, now: Date, paidOnly = false, onlyProviders?: string[]): Promise<{ grantId: string; amount: number }[]> {
  const rows = await tx.select().from(rechargeGrants)
    .where(and(
      eq(rechargeGrants.userId, userId),
      eq(rechargeGrants.status, 'active'),
      paidOnly ? eq(rechargeGrants.source, 'purchase') : undefined,
      onlyProviders ? inArray(rechargeGrants.provider, onlyProviders) : notEarnings,
      or(isNull(rechargeGrants.expiresAt), gt(rechargeGrants.expiresAt, now)),
      sql`${rechargeGrants.amount} - ${rechargeGrants.consumed} - ${rechargeGrants.refunded} > 0`,
    ))
    .orderBy(asc(rechargeGrants.expiresAt), asc(rechargeGrants.createdAt))
    .for('update')

  const picked: { grantId: string; amount: number }[] = []
  let left = need
  for (const g of rows) {
    if (left <= 0) break
    const available = g.amount - g.consumed - g.refunded
    const take = Math.min(available, left)
    if (take > 0) { picked.push({ grantId: g.id, amount: take }); left -= take }
  }
  return picked
}

/** 남은 충전 잔액. 만료된 것과 회수된 것은 세지 않는다. */
export async function rechargeBalance(userId: string, now = new Date()): Promise<number> {
  const [row] = await db.select({ total: sql<number>`coalesce(sum(${rechargeGrants.amount} - ${rechargeGrants.consumed} - ${rechargeGrants.refunded}), 0)::int` })
    .from(rechargeGrants)
    .where(and(
      eq(rechargeGrants.userId, userId),
      eq(rechargeGrants.status, 'active'),
      or(isNull(rechargeGrants.expiresAt), gt(rechargeGrants.expiresAt, now)),
      notEarnings,
    ))
  return row?.total ?? 0
}

/** 수익 지갑 잔액(토큰). */
export async function earningsBalance(userId: string, tx: UsageTransaction | typeof db = db): Promise<number> {
  const [row] = await tx.select({ total: sql<number>`coalesce(sum(${rechargeGrants.amount} - ${rechargeGrants.consumed} - ${rechargeGrants.refunded}), 0)::int` })
    .from(rechargeGrants)
    .where(and(eq(rechargeGrants.userId, userId), eq(rechargeGrants.status, 'active'), inArray(rechargeGrants.provider, EARNINGS_PROVIDERS)))
  return row?.total ?? 0
}

/**
 * Provider 호출 전 예약. 서버 기준으로만 판정하며 클라이언트 값을 믿지 않는다.
 *
 * 창이 없거나 만료됐으면 해당 KST 달력 월의 창을 연다.
 * 같은 idempotencyKey 는 두 번 차감하지 않는다 (재시도 안전).
 * 한도 초과 시 UsageExceededError — 어떤 상태도 삭제하지 않는다.
 *
 * 사용자 단위 advisory lock 으로 동시 첫 요청의 창 중복 생성을 막는다.
 */
export async function reserve(opts: {
  userId: string; kind: UsageKind; units?: number; tokenAmount?: number; idempotencyKey: string; now?: Date; paidOnly?: boolean
  /** 이 provider 의 충전 잔액에서만 뺀다(월간 제공량은 안 씀) — 출금 신청이 창작 보상 토큰만 빼도록. */
  onlyProviders?: string[]
}, existingTx?: UsageTransaction): Promise<Reservation> {
  const now = opts.now ?? new Date()
  const units = opts.units ?? 1
  const policy = usagePolicy()
  costOf(opts.kind, units)
  const quotedCost = opts.tokenAmount ?? costOf(opts.kind, units)
  if (!Number.isSafeInteger(quotedCost) || quotedCost < 0 || quotedCost > 2_000_000_000) throw new Error('invalid token reservation')

  const work = async (tx: UsageTransaction): Promise<Reservation> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${opts.userId}))`)

    const [existing] = await tx.select().from(usageLedger)
      .where(eq(usageLedger.idempotencyKey, opts.idempotencyKey)).limit(1)
    if (existing && (existing.userId !== opts.userId || existing.kind !== opts.kind || existing.units !== units)) throw new Error('idempotency mismatch')
    if (existing && existing.status !== 'rolled_back') {
      return { reservationId: existing.id, cost: existing.amount, windowId: existing.windowId, reused: true, continuity: existing.continuity, fromGrants: existing.fromGrants }
    }

    let [win] = await tx.select().from(usageWindows)
      .where(and(eq(usageWindows.userId, opts.userId), gt(usageWindows.endsAt, now), eq(usageWindows.period, 'monthly')))
      .orderBy(desc(usageWindows.startedAt)).limit(1)

    if (!win || !isWindowActive(win, now)) {
      const plan = await effectivePlan(opts.userId, now, tx)
      ;[win] = await tx.insert(usageWindows).values({ ...openWindow(opts.userId, plan, now), policyVersion: policy.version }).returning()
    }

    const plan = await effectivePlan(opts.userId, now, tx)
    const limit = Math.max(policy.monthly[plan], win!.limit)
    await tx.update(usageWindows).set({ plan, limit, policyVersion: policy.version }).where(eq(usageWindows.id, win!.id))
    win = { ...win!, plan, limit }
    const cost = quotedCost
    const decision = opts.tokenAmount === undefined ? decide(win, opts.kind, units, now)
      : { allowed: win.consumed + cost <= win.limit, plan, resetsAt: win.endsAt }


    // 월간 제공량을 먼저 쓰고, 모자란 만큼만 충전 잔액에서 가져온다.
    const restricted = opts.paidOnly || !!opts.onlyProviders
    const fromMonthly = restricted ? 0 : Math.max(0, Math.min(cost, limit - win.consumed))
    const shortfall = cost - fromMonthly
    const picked = shortfall > 0 ? await takeFromGrants(tx, opts.userId, shortfall, now, opts.paidOnly, opts.onlyProviders) : []
    const fromGrants = picked.reduce((n, g) => n + g.amount, 0)
    const covered = restricted ? fromGrants === cost : decision.allowed || fromMonthly + fromGrants === cost

    const continuity = opts.tokenAmount === undefined && !covered && ['textRP', 'complexEvent', 'majorEvent'].includes(opts.kind) && policy.continuity.enabled && win.continuityConsumed + cost <= policy.continuity.reserve
    if (!covered && !continuity) {
      observe('usage.limit_reached', { userId: opts.userId, kind: opts.kind, plan })
      void track(opts.userId, 'usage_limit_reached', { kind: opts.kind, plan })
      throw new UsageExceededError(plan, win.endsAt)
    }
    // continuity 여유분으로 나가는 턴은 두 잔액 어느 쪽도 쓰지 않는다.
    const grantSplit = continuity ? [] : picked
    const grantAmount = continuity ? 0 : fromGrants
    const monthlyAmount = continuity ? cost : cost - grantAmount

    const values = { windowId: win.id, userId: opts.userId, kind: opts.kind, units, amount: cost,
      idempotencyKey: opts.idempotencyKey, continuity, fromGrants: grantAmount, status: 'reserved' as const }
    const [ledger] = existing
      ? await tx.update(usageLedger).set(values).where(eq(usageLedger.id, existing.id)).returning({ id: usageLedger.id })
      : await tx.insert(usageLedger).values(values).returning({ id: usageLedger.id })

    // 재시도로 되살아난 예약에 이전 분배가 남아 있으면 지운다 — 아래에서 새로 기록한다.
    if (existing) await tx.delete(rechargeLedger).where(eq(rechargeLedger.ledgerId, ledger!.id))
    for (const g of grantSplit) {
      await tx.update(rechargeGrants).set({ consumed: sql`${rechargeGrants.consumed} + ${g.amount}` }).where(eq(rechargeGrants.id, g.grantId))
      await tx.insert(rechargeLedger).values({ ledgerId: ledger!.id, grantId: g.grantId, amount: g.amount })
    }
    await tx.update(usageWindows).set(continuity
      ? { continuityConsumed: sql`${usageWindows.continuityConsumed} + ${cost}` }
      : { consumed: sql`${usageWindows.consumed} + ${monthlyAmount}` }).where(eq(usageWindows.id, win.id))
    return { reservationId: ledger!.id, cost, windowId: win.id, reused: false, continuity, fromGrants: grantAmount }

  }
  return existingTx ? work(existingTx) : db.transaction(work)
}

/** Provider 성공 후 확정. 통화처럼 실제 사용량이 나중에 정해지면 actualUnits 로 보정한다. */
export async function commit(reservationId: string, actualUnits?: number, existingTx?: UsageTransaction): Promise<void> {
  const work = async (tx: UsageTransaction) => {
    const [l] = await tx.select().from(usageLedger).where(eq(usageLedger.id, reservationId)).limit(1).for('update')
    if (!l || l.status !== 'reserved') return
    let amount = l.amount
    let fromGrants = l.fromGrants
    if (actualUnits !== undefined && actualUnits !== l.units) {
      if (!Number.isSafeInteger(actualUnits) || actualUnits < 0) throw new Error('invalid actual usage')
      amount = l.units > 0 ? Math.ceil(l.amount / l.units * actualUnits) : 0
      // 줄어든 만큼은 나중에 쓴 출처인 충전 잔액부터 돌려준다. 늘어나면 월간 쪽이 받는다.
      let giveBack = Math.max(0, Math.min(l.fromGrants, l.amount - amount))
      for (const part of await tx.select().from(rechargeLedger).where(eq(rechargeLedger.ledgerId, reservationId))) {
        if (giveBack <= 0) break
        const back = Math.min(part.amount, giveBack)
        await tx.update(rechargeGrants).set({ consumed: sql`greatest(0, ${rechargeGrants.consumed} - ${back})` }).where(eq(rechargeGrants.id, part.grantId))
        if (back === part.amount) await tx.delete(rechargeLedger).where(eq(rechargeLedger.id, part.id))
        else await tx.update(rechargeLedger).set({ amount: part.amount - back }).where(eq(rechargeLedger.id, part.id))
        giveBack -= back; fromGrants -= back
      }
      const monthlyDelta = (amount - fromGrants) - (l.amount - l.fromGrants)
      await tx.update(usageWindows)
        .set(l.continuity ? { continuityConsumed: sql`${usageWindows.continuityConsumed} + ${amount - l.amount}` } : { consumed: sql`${usageWindows.consumed} + ${monthlyDelta}` })
        .where(eq(usageWindows.id, l.windowId))
    }
    await tx.update(usageLedger).set({ status: 'committed', units: actualUnits ?? l.units, amount, fromGrants })
      .where(eq(usageLedger.id, reservationId))
  }
  if (existingTx) await work(existingTx)
  else await db.transaction(work)
}

/** Provider 실패 시 되돌린다. 실패한 생성에 사용량을 물리지 않는다. */
/** Reuse the caller transaction so request failure and refund commit together. */
/** committed: 이미 확정된 차감도 돌려준다 — 리롤(10/27)은 무료라 되돌린 턴의 차감을 같은 출처로 돌려준다. */
export async function rollbackInTransaction(tx: UsageTransaction, reservationId: string, opts: { committed?: boolean } = {}): Promise<void> {
    const [owner] = await tx.select({ userId: usageLedger.userId }).from(usageLedger).where(eq(usageLedger.id, reservationId))
    if (!owner) return
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${owner.userId}))`)
    const [l] = await tx.select().from(usageLedger).where(eq(usageLedger.id, reservationId)).limit(1).for('update')
    if (!l || (l.status !== 'reserved' && !(opts.committed && l.status === 'committed'))) return
    await tx.update(usageLedger).set({ status: 'rolled_back' }).where(eq(usageLedger.id, reservationId))
    // 11/11 창작 보상 — 차감이 취소된 턴의 보상은 회수한다(리롤·실패).
    if (l.status === 'committed') await revokeCreatorReward(tx, reservationId)
    // 각 출처로 정확히 되돌린다 — 충전에서 쓴 만큼은 그 잔액으로, 나머지는 월간 창으로.
    for (const part of await tx.select().from(rechargeLedger).where(eq(rechargeLedger.ledgerId, reservationId))) {
      await tx.update(rechargeGrants).set({ consumed: sql`greatest(0, ${rechargeGrants.consumed} - ${part.amount})` }).where(eq(rechargeGrants.id, part.grantId))
    }
    await tx.delete(rechargeLedger).where(eq(rechargeLedger.ledgerId, reservationId))
    const monthly = l.amount - l.fromGrants
    await tx.update(usageWindows)
      .set(l.continuity ? { continuityConsumed: sql`greatest(0, ${usageWindows.continuityConsumed} - ${l.amount})` } : { consumed: sql`greatest(0, ${usageWindows.consumed} - ${monthly})` })
      .where(eq(usageWindows.id, l.windowId))
}

export async function rollback(reservationId: string): Promise<void> {
  await db.transaction(tx => rollbackInTransaction(tx, reservationId))
}

/** Provider 호출을 예약/확정/롤백으로 감싼다. 호출부 6곳이 이 한 함수를 쓴다. */
export async function guarded<T>(
  opts: { userId: string; kind: UsageKind; units?: number; idempotencyKey: string },
  work: () => Promise<T>,
): Promise<T> {
  const r = await reserve(opts)
  if (r.reused) throw new Error('request already processed')
  try {
    const out = await work()
    await commit(r.reservationId)
    return out
  } catch (e) {
    if (!r.reused) { await rollback(r.reservationId); observe('usage.rolled_back', { userId: opts.userId, kind: opts.kind }) }
    throw e
  }
}

/** 함수가 강제로 끊겨 확정도 롤백도 못 한 그림 예약을 돌려준다(11/9) — 그림은 300초 안에 끝나므로 30분 지난 예약은 버려진 것. 통화처럼 오래 열린 예약은 건드리지 않는다. */
export async function rollbackStaleMediaReservations(now = new Date()): Promise<number> {
  const stale = await db.select({ id: usageLedger.id }).from(usageLedger)
    .where(and(eq(usageLedger.status, 'reserved'), sql`${usageLedger.kind} in ('photo', 'background', 'faceCast', 'liveScene')`,
      sql`${usageLedger.createdAt} < ${new Date(now.getTime() - 30 * 60_000).toISOString()}::timestamptz`)).limit(100)
  for (const { id } of stale) await rollback(id)
  if (stale.length) observe('usage.stale_media_rolled_back', { count: stale.length })
  return stale.length
}

export type UsageStatus = {
  plan: Plan
  limit: number
  consumed: number
  remaining: number
  /** 활성 창이 없으면 null — 다음 요청이 새 창을 연다. */
  resetsAt: Date | null
  period: 'monthly'
  usedPercent: number
  continuityRemaining: number
  /** 구매한 충전 잔액. 월간 제공량과 합치지 않고 따로 보여준다. */
  rechargeRemaining: number
}

export async function usageStatus(userId: string, now = new Date()): Promise<UsageStatus> {
  const plan = await effectivePlan(userId, now)
  const rechargeRemaining = await rechargeBalance(userId, now)
  const [win] = await db.select().from(usageWindows)
    .where(and(eq(usageWindows.userId, userId), gt(usageWindows.endsAt, now), eq(usageWindows.period, 'monthly')))
    .orderBy(desc(usageWindows.startedAt)).limit(1)
  const policy = usagePolicy()
  const limit = Math.max(policy.monthly[plan], win?.limit ?? 0)
  if (!win) return { plan, limit, consumed: 0, remaining: limit, resetsAt: openWindow(userId, plan, now).endsAt, period: 'monthly', usedPercent: 0, continuityRemaining: policy.continuity.enabled ? policy.continuity.reserve : 0, rechargeRemaining }
  return {
    plan, limit, consumed: win.consumed,
    remaining: Math.max(0, limit - win.consumed), resetsAt: win.endsAt,
    period: 'monthly', usedPercent: limit > 0 ? Math.min(100, Math.round(win.consumed / limit * 100)) : 0,
    continuityRemaining: policy.continuity.enabled ? Math.max(0, policy.continuity.reserve - win.continuityConsumed) : 0,
    rechargeRemaining,
  }
}

/** 날짜(KST, YYYY-MM-DD)별 확정 사용량. 충전소의 월별 칸 그림에 쓴다. */
export async function dailyUsage(userId: string, since: Date): Promise<Record<string, number>> {
  const day = sql<string>`to_char(${usageLedger.createdAt} at time zone 'Asia/Seoul', 'YYYY-MM-DD')`
  const rows = await db.select({ day, amount: sql<number>`sum(${usageLedger.amount})::int` }).from(usageLedger)
    .where(and(eq(usageLedger.userId, userId), eq(usageLedger.status, 'committed'), gt(usageLedger.createdAt, since)))
    .groupBy(day)
  return Object.fromEntries(rows.map((r) => [r.day, r.amount]))
}

/**
 * 서버 액션이 사용자에게 돌려줄 한도 안내.
 * 사용량이 0 이어도 MIRO 기본 대화는 계속 가능하므로 그 길을 함께 알린다 — 모델을 몰래 바꾸지는 않는다.
 */
export function exceededMessage(_e: UsageExceededError): string {
  return '알파가 부족해요. 충전한 뒤 대화를 이어갈 수 있어요. 기존 대화와 기억은 그대로 유지돼요.'
}

/** Exact, downward-only settlement inside the same transaction as the delivered answer. */
export async function settleTokensInTransaction(tx: UsageTransaction, reservationId: string, userId: string, actualTokens: number): Promise<boolean> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`)
  const [l] = await tx.select().from(usageLedger).where(and(eq(usageLedger.id, reservationId), eq(usageLedger.userId, userId))).for('update')
  if (!l || l.status !== 'reserved') return false
  if (!Number.isSafeInteger(actualTokens) || actualTokens < 0 || actualTokens > l.amount) throw new Error('invalid token settlement')
  const refund = l.amount - actualTokens
  let giveBack = Math.min(l.fromGrants, refund)
  let fromGrants = l.fromGrants
  const parts = await tx.select().from(rechargeLedger).where(eq(rechargeLedger.ledgerId, reservationId)).orderBy(rechargeLedger.id)
  for (const part of parts) {
    const back = Math.min(part.amount, giveBack)
    if (back <= 0) continue
    await tx.update(rechargeGrants).set({ consumed: sql`${rechargeGrants.consumed} - ${back}` }).where(eq(rechargeGrants.id, part.grantId))
    if (back === part.amount) await tx.delete(rechargeLedger).where(eq(rechargeLedger.id, part.id))
    else await tx.update(rechargeLedger).set({ amount: part.amount - back }).where(eq(rechargeLedger.id, part.id))
    giveBack -= back; fromGrants -= back
  }
  const monthlyRefund = refund - (l.fromGrants - fromGrants)
  if (monthlyRefund) await tx.update(usageWindows).set({ consumed: sql`${usageWindows.consumed} - ${monthlyRefund}` }).where(eq(usageWindows.id, l.windowId))
  await tx.update(usageLedger).set({ status: 'committed', amount: actualTokens, fromGrants }).where(eq(usageLedger.id, reservationId))
  return true
}

/**
 * 충전 잔액 지급. 검증된 서버 결제 결과만 이 함수를 부른다 — 브라우저의 성공 화면으로는 지급하지 않는다.
 *
 * (provider, externalRef) 가 같은 지급은 DB UNIQUE 가 막는다. 같은 결제 이벤트가 두 번 와도
 * 잔액이 두 번 늘지 않고, 이미 지급된 행을 그대로 돌려준다.
 */
export async function grantRecharge(opts: {
  userId: string; amount: number; source: 'purchase' | 'grant' | 'refund_reversal'
  provider?: string; externalRef?: string; expiresAt?: Date | null
}, tx: UsageTransaction | typeof db = db): Promise<{ grantId: string; granted: boolean }> {
  if (!Number.isSafeInteger(opts.amount) || opts.amount <= 0) throw new Error('invalid recharge amount')
  const [row] = await tx.insert(rechargeGrants).values({
    userId: opts.userId, amount: opts.amount, source: opts.source,
    provider: opts.provider ?? null, externalRef: opts.externalRef ?? null, expiresAt: opts.expiresAt ?? null,
  }).onConflictDoNothing().returning({ id: rechargeGrants.id })
  if (row) return { grantId: row.id, granted: true }
  const [existing] = await tx.select({ id: rechargeGrants.id }).from(rechargeGrants)
    .where(and(eq(rechargeGrants.provider, opts.provider ?? ''), eq(rechargeGrants.externalRef, opts.externalRef ?? ''))).limit(1)
  if (!existing) throw new Error('recharge grant failed')
  observe('recharge.duplicate_grant', { userId: opts.userId, provider: opts.provider, externalRef: opts.externalRef })
  return { grantId: existing.id, granted: false }
}

/**
 * 환불·결제 취소. 아직 쓰지 않은 잔액만 회수한다 — 이미 쓴 만큼은 되돌리지 않는다.
 * 부분 사용 후 환불에서 잔액이 음수가 되지 않게 남은 양까지만 refunded 로 옮긴다.
 */
export async function revokeRecharge(provider: string, externalRef: string, existingTx?: UsageTransaction): Promise<{ revoked: number }> {
  const work = async (tx: UsageTransaction) => {
    const [g] = await tx.select().from(rechargeGrants)
      .where(and(eq(rechargeGrants.provider, provider), eq(rechargeGrants.externalRef, externalRef))).limit(1).for('update')
    if (!g) return { revoked: 0 }
    const unused = g.amount - g.consumed - g.refunded
    if (unused > 0) await tx.update(rechargeGrants).set({ refunded: g.refunded + unused }).where(eq(rechargeGrants.id, g.id))
    await tx.update(rechargeGrants).set({ status: 'revoked' }).where(eq(rechargeGrants.id, g.id))
    return { revoked: unused }
  }
  return existingTx ? work(existingTx) : db.transaction(work)
}

export type RechargeHistoryItem = {
  id: string; amount: number; remaining: number; source: 'purchase' | 'grant' | 'refund_reversal'
  status: 'active' | 'revoked'; expiresAt: Date | null; createdAt: Date
}

/** 구매 내역. 회수된 것과 만료된 것도 숨기지 않고 상태와 함께 보여준다. */
export async function rechargeHistory(userId: string, limit = 20): Promise<RechargeHistoryItem[]> {
  const rows = await db.select().from(rechargeGrants)
    .where(eq(rechargeGrants.userId, userId))
    .orderBy(desc(rechargeGrants.createdAt)).limit(limit)
  return rows.map(r => ({
    id: r.id, amount: r.amount, remaining: Math.max(0, r.amount - r.consumed - r.refunded),
    source: r.source, status: r.status, expiresAt: r.expiresAt, createdAt: r.createdAt,
  }))
}
