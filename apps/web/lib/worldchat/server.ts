// 월드챗 서버 — 삶 불러오기(돌아옴 계산·새 버전 적용), AI 턴, 화면 조작(miro.act).
// 엔진(engine.ts)이 규칙을 정하고, 여기서는 저장·워든·모델 호출만 한다.
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { and, desc, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { db, wcLives, wcParticipants, wcTurns, wcVersions, wcWorlds } from '@miro/db'
import { createAI } from '@miro/providers'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { pushToUser } from '@/lib/push/to-user'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { accrueWorldReward } from '@/lib/usage/creator-reward'
import { applyShares, maybeExtract, recall } from './memory'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { resolveChatModel } from '@/lib/ai/chat-models'
import { UsageExceededError, commit, reserve, rollback } from '@/lib/usage/guard'
import {
  Rejected, applyAiTurn, applyProxyCalls, globalDefaults, join_, replayGlobal, elapse, loadWorld, ready, migrateLife, startLife, userAct, viewState, visibleEffects,
  type Actor, type Life, type World,
} from './engine'
import { assetUrls } from './assets'
import { buildProxyPrompt, buildWorldPrompt, WORLD_PROMPT_VERSION, type LogTurn } from './prompt'

const STALE_MS = 3 * 60_000
const LOG_TURNS = 12
const Out = z.object({ text: z.string().min(1).max(4000), calls: z.array(z.object({ id: z.string().max(80), args_json: z.string().max(2000) })).max(12) })

export type TurnView = { id: string; input: string | null; text: string; effects: unknown[]; actor: string; createdAt: string }
export type WorldOutcome =
  | { ok: true; turn: TurnView | null; state: unknown; life: 'alive' | 'ended'; rejected: string[] }
  | { ok: false; status: number; error: string }

// 버전 하나를 매 요청 다시 파싱하지 않는다(규칙 컴파일 포함).
const worldCache = new Map<string, World>()
const urlCache = new Map<string, Record<string, string>>()
/** 버전의 그림 주소표(assets/ 아래 이름 → 공개 주소). worldOf 가 채운다. */
export const assetsOf = (w: World) => urlCache.get(w.dir) ?? {}
async function worldOf(versionId: string): Promise<World> {
  const hit = worldCache.get(versionId)
  if (hit) return hit
  const [v] = await db.select({ files: wcVersions.files, worldId: wcVersions.worldId }).from(wcVersions).where(eq(wcVersions.id, versionId))
  if (!v) throw new Error('version_missing')
  await ready()
  const w = loadWorld(v.files, versionId)
  urlCache.set(versionId, assetUrls(v.worldId, versionId, v.files))
  if (worldCache.size > 50) worldCache.clear()
  worldCache.set(versionId, w)
  return w
}

/** 공개 월드 또는 내가 만든 월드. 성인 월드는 본인인증 게이트가 붙기 전까지 열지 않는다. */
export async function worldBySlug(slug: string, userId: string | null) {
  const [row] = await db.select().from(wcWorlds).where(eq(wcWorlds.slug, slug))
  if (!row || !row.currentVersionId) return null
  if (row.status !== 'public' && row.creatorId !== userId) return null
  // 성인 월드 = 본인인증·성인 정책 동의·언베일을 켠 회원만(제작자 본인도 같다).
  if (row.adult && !(await homeUnveilEnabled(userId))) return null
  return row
}

// ── 전역 변수·월드 전체 알림 ────────────────────────────
/** 묶음을 돌리기 전에 최신 전역 값을 넣는다(삶에 남은 사본은 낡았을 수 있다). */
export async function withGlobal(worldId: string, w: World, life: Life) {
  if (!Object.keys(w.state.global ?? {}).length) return
  const [row] = await db.select({ global: wcWorlds.global }).from(wcWorlds).where(eq(wcWorlds.id, worldId))
  life.state.global = globalDefaults(w, row?.global)
}
/** 저장이 끝난 묶음의 전역 효과를 행 잠금 안에서 최신 값에 다시 적용하고, to:'all' 알림을 그 월드의 다른 플레이어에게 보낸다. */
export async function afterBatch(world: { id: string; slug: string; title: string; adult: boolean }, w: World, applied: { var?: string }[], notified: { to?: unknown; text?: unknown }[], exceptUserId?: string) {
  if (applied.some(e => e.var?.startsWith('global.'))) {
    await db.transaction(async tx => {
      const [row] = await tx.select({ global: wcWorlds.global }).from(wcWorlds).where(eq(wcWorlds.id, world.id)).for('update')
      await tx.update(wcWorlds).set({ global: replayGlobal(w, row?.global, applied as never[]) }).where(eq(wcWorlds.id, world.id))
    })
  }
  const all = notified.filter(n => n.to === 'all' && n.text).slice(0, 1)
  // 월드 전체 알림은 월드마다 한 시간에 3번까지(제작자 규칙이 스팸이 되지 않게).
  if (all.length && await takeUserQuota(world.id, 'worldchat_broadcast', [{ ms: 3_600_000, max: 3 }])) {
    // 개인 삶의 주인 + 공유 세계 멤버(공유 세계 인스턴스의 주인 칸은 제작자라 빼고 멤버를 넣는다).
    const solo = await db.selectDistinct({ userId: wcLives.userId }).from(wcLives).where(and(eq(wcLives.worldId, world.id), eq(wcLives.status, 'alive'), eq(wcLives.shared, false))).limit(500)
    const members = await db.selectDistinct({ userId: wcParticipants.userId }).from(wcParticipants).innerJoin(wcLives, eq(wcLives.id, wcParticipants.lifeId))
      .where(and(eq(wcLives.worldId, world.id), eq(wcLives.status, 'alive'), eq(wcLives.shared, true), eq(wcParticipants.kind, 'player'), eq(wcParticipants.status, 'active'))).limit(500)
    const owners = [...new Map([...solo, ...members].map(o => [o.userId, o])).values()]
    const body = world.adult ? '새 소식이 있어요' : String(all[0]!.text).slice(0, 140)
    void Promise.all(owners.filter(o => o.userId !== exceptUserId).map(o => pushToUser(o.userId, { title: world.title, body, url: `/w/${world.slug}`, tag: `world-all:${world.slug}` }).catch(() => {})))
  }
}

const turnView = (t: typeof wcTurns.$inferSelect, w: World, kind = 'player'): TurnView => {
  const r = (t.result ?? {}) as { applied?: never[] }
  const urls = assetsOf(w)
  // show_asset 은 주소를 붙여 보낸다 — 화면은 e.url 을 그대로 <img> 에 쓰면 된다.
  const effects = visibleEffects(w, kind, r.applied ?? []).map(e => e.builtin === 'show_asset' ? { ...e, url: urls[e.asset as string] ?? null } : e)
  return { id: t.id, input: t.input, text: t.aiText ?? '', effects, actor: t.actor, createdAt: t.createdAt.toISOString() }
}

/** 활성 삶을 연다(없으면 시작). 새 버전이면 옮겨 담고, 비운 시간만큼 규칙으로 계산한다(AI 요약은 3단계). */
/** lifeId 를 주면 그 삶(공유 세계 인스턴스·참여 중인 남의 삶)을, 없으면 이 사람의 개인 삶을(없으면 시작). */
export async function openLife(userId: string, world: typeof wcWorlds.$inferSelect, now = new Date(), lifeId?: string): Promise<{ row: typeof wcLives.$inferSelect; w: World }> {
  const w = await worldOf(world.currentVersionId!)
  let [row] = lifeId ? await db.select().from(wcLives).where(eq(wcLives.id, lifeId))
    : await db.select().from(wcLives).where(and(eq(wcLives.userId, userId), eq(wcLives.worldId, world.id), eq(wcLives.status, 'alive'), eq(wcLives.shared, false)))
  if (!row && lifeId) throw new Error('life_missing')
  if (!row) {
    const life = startLife(w, Math.floor(Math.random() * 2 ** 31))
    try {
      ;[row] = await db.insert(wcLives).values({ worldId: world.id, userId, versionId: world.currentVersionId!, life, status: life.status, lastSeenAt: now }).returning()
      await db.insert(wcTurns).values({ lifeId: row!.id, clientTurnId: 'life-start', actor: 'rule', aiText: '', result: { applied: life.applied, notified: life.notified }, status: 'done' })
    } catch (e) {
      if ((e as { code?: string }).code !== '23505') throw e
      ;[row] = await db.select().from(wcLives).where(and(eq(wcLives.userId, userId), eq(wcLives.worldId, world.id), eq(wcLives.status, 'alive'), eq(wcLives.shared, false)))
    }
  }
  const ratio = Number(w.world.time?.ratio ?? 0)
  const worldHours = ratio > 0 ? Math.floor(((now.getTime() - row!.lastSeenAt.getTime()) / 3_600_000) * ratio) : 0
  if (row!.versionId === world.currentVersionId && worldHours < 1) return { row: row!, w }

  // 새 버전 적용 + 돌아옴 계산을 한 번에(낙관적 잠금).
  const life = migrateLife(w, row!.life as Life)
  const notifiedBefore = life.notified.length
  await withGlobal(world.id, w, life)
  if (worldHours >= 1 && life.status === 'alive') elapse(w, life, worldHours)
  const consumedMs = ratio > 0 ? (worldHours / ratio) * 3_600_000 : 0
  const [next] = await db.update(wcLives).set({
    life, versionId: world.currentVersionId!, status: life.status, version: sql`${wcLives.version} + 1`,
    lastSeenAt: new Date(row!.lastSeenAt.getTime() + consumedMs), endedAt: life.status === 'ended' ? now : null,
  }).where(and(eq(wcLives.id, row!.id), eq(wcLives.version, row!.version))).returning()
  if (!next) return openLife(userId, world, now, row!.id) // 다른 요청이 먼저 썼다 — 다시 읽는다
  if (worldHours >= 1) await afterBatch(world, w, life.applied, life.notified.slice(notifiedBefore), row!.shared ? undefined : userId)
  if (worldHours >= 1) await db.insert(wcTurns).values({ lifeId: row!.id, clientTurnId: `catchup-${randomUUID()}`, actor: 'catchup',
    aiText: null, result: { applied: life.applied, notified: life.notified.slice(notifiedBefore), hours: worldHours, pending: true }, status: 'done' })
  return { row: next, w }
}

export async function lifeView(userId: string, slug: string) {
  const world = await worldBySlug(slug, userId)
  if (!world) return null
  const { row, w } = await openLife(userId, world)
  await summarizeAway(row.id, w, world.adult).catch(e => console.warn('[worldchat] summary failed', (e as Error).message))
  const life = row.life as Life
  return { world: { slug: world.slug, title: world.title }, lifeId: row.id, status: row.status, state: viewState(w, life, 'player'), endReason: life.endReason ?? null, assets: assetsOf(w), hasJoinKinds: Object.keys(w.roles).some(k => k !== 'player') }
}

// ── 자리(seat): 이 요청을 누가 어떤 자격으로 하는가. 플레이어 = 삶의 주인, 참여자 = wc_participants 의 active 자리. ──
export type SeatRef = { lifeId?: string; participantId?: string }
type Seat = { world: typeof wcWorlds.$inferSelect; ownerId: string; lifeId: string; actor: Actor; kind: string; payerId: string; participantId: string | null; shared: boolean }

async function resolveSeat(userId: string, ref: SeatRef): Promise<Seat | null> {
  if (ref.participantId) {
    const [p] = await db.select().from(wcParticipants).where(and(eq(wcParticipants.id, ref.participantId), eq(wcParticipants.userId, userId), eq(wcParticipants.status, 'active')))
    if (!p) return null
    const [life] = await db.select({ userId: wcLives.userId, worldId: wcLives.worldId, status: wcLives.status, shared: wcLives.shared }).from(wcLives).where(eq(wcLives.id, p.lifeId))
    if (!life) return null
    const [world] = await db.select().from(wcWorlds).where(eq(wcWorlds.id, life.worldId))
    if (!world || !world.currentVersionId || (world.adult && !(await homeUnveilEnabled(userId)))) return null
    await db.update(wcParticipants).set({ lastActiveAt: new Date() }).where(eq(wcParticipants.id, p.id))
    return { world, ownerId: life.userId, lifeId: p.lifeId, actor: { kind: p.kind, name: p.nickname, id: p.id, profile: p.profile }, kind: p.kind, payerId: userId, participantId: p.id, shared: life.shared }
  }
  if (!ref.lifeId) return null
  const [row] = await db.select({ worldId: wcLives.worldId }).from(wcLives).where(and(eq(wcLives.id, ref.lifeId), eq(wcLives.userId, userId)))
  if (!row) return null
  const [world] = await db.select().from(wcWorlds).where(eq(wcWorlds.id, row.worldId))
  if (!world || !(await worldBySlug(world.slug, userId))) return null
  return { world, ownerId: userId, lifeId: ref.lifeId, actor: { kind: 'player', name: 'player' }, kind: 'player', payerId: userId, participantId: null, shared: false }
}

/** 참여자는 그 종류가 chat 이면 본문(대화 원문)도, 아니면 sees 가 허락한 변수 변화만 본다. */
const seesText = (w: World, kind: string) => kind === 'player' || w.roles[kind]?.chat === true
const viewFor = (t: typeof wcTurns.$inferSelect, w: World, kind: string): TurnView => {
  const v = turnView(t, w, kind)
  return seesText(w, kind) ? v : { ...v, input: null, text: '' }
}
const seatState = (w: World, life: Life, seat: Seat) => viewState(w, life, seat.kind, seat.participantId ?? 'player')
/** 공유 세계 멤버는 자기 캐릭터가 끝나면 '끝남'(세계는 계속). */
const seatLife = (life: Life, seat: Seat): 'alive' | 'ended' => seat.shared && seat.kind === 'player' ? (life.players?.[seat.participantId!] ? 'alive' : 'ended') : life.status
const memberOf = (seat: Seat) => (seat.shared && seat.kind === 'player' ? seat.participantId! : undefined)

export async function historyOf(userId: string, ref: SeatRef, n = 30, after?: string): Promise<TurnView[] | null> {
  const seat = await resolveSeat(userId, ref)
  if (!seat) return null
  const [row] = await db.select({ versionId: wcLives.versionId }).from(wcLives).where(eq(wcLives.id, seat.lifeId))
  const w = await worldOf(row!.versionId)
  let since: Date | null = null
  if (after) { const [t] = await db.select({ at: wcTurns.createdAt }).from(wcTurns).where(and(eq(wcTurns.id, after), eq(wcTurns.lifeId, seat.lifeId))); since = t?.at ?? null }
  const rows = await db.select().from(wcTurns).where(and(eq(wcTurns.lifeId, seat.lifeId), eq(wcTurns.status, 'done'), since ? gt(wcTurns.createdAt, since) : undefined))
    .orderBy(desc(wcTurns.createdAt)).limit(Math.min(Math.max(n, 1), 100))
  return rows.reverse().filter(t => !(t.actor === 'catchup' && !t.aiText)).map(t => viewFor(t, w, seat.kind)).filter(t => t.text || t.input || t.effects.length)
}

/** 참여자가 있는 동안 화면이 20초마다 묻는다 — 그 사이 다른 사람이 바꾼 상태와 새 턴. */
export async function syncSeat(userId: string, ref: SeatRef, after?: string) {
  const seat = await resolveSeat(userId, ref)
  if (!seat) return null
  const [row] = await db.select().from(wcLives).where(eq(wcLives.id, seat.lifeId))
  if (!row) return null
  const w = await worldOf(row.versionId)
  return { state: seatState(w, row.life as Life, seat), life: seatLife(row.life as Life, seat), turns: await historyOf(userId, ref, 30, after) ?? [] }
}

/** 같은 client_turn_id 는 한 번만. 진행 중 턴은 삶마다 하나. */
async function claim(lifeId: string, clientTurnId: string, actor: string, input: string | null, now: Date): Promise<{ id: string } | { done: typeof wcTurns.$inferSelect } | { busy: true }> {
  await db.update(wcTurns).set({ status: 'failed', error: 'stale_lease' })
    .where(and(eq(wcTurns.lifeId, lifeId), eq(wcTurns.status, 'running'), lt(wcTurns.createdAt, new Date(now.getTime() - STALE_MS))))
  const [existing] = await db.select().from(wcTurns).where(and(eq(wcTurns.lifeId, lifeId), eq(wcTurns.clientTurnId, clientTurnId)))
  if (existing) {
    if (existing.status === 'done') return { done: existing }
    if (existing.status === 'running') return { busy: true }
    await db.delete(wcTurns).where(eq(wcTurns.id, existing.id))
  }
  try {
    const [t] = await db.insert(wcTurns).values({ lifeId, clientTurnId, actor, input, createdAt: now }).returning({ id: wcTurns.id })
    return { id: t!.id }
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return { busy: true }
    throw e
  }
}

/** 삶 쓰기: 읽은 버전 그대로일 때만. */
async function save(rowId: string, baseVersion: number, life: Life, turnId: string, patch: Partial<typeof wcTurns.$inferInsert>, now: Date) {
  return db.transaction(async tx => {
    const [upd] = await tx.update(wcLives).set({ life, status: life.status, version: sql`${wcLives.version} + 1`, endedAt: life.status === 'ended' ? now : null })
      .where(and(eq(wcLives.id, rowId), eq(wcLives.version, baseVersion))).returning({ id: wcLives.id })
    if (!upd) { await tx.update(wcTurns).set({ status: 'failed', error: 'stale_state' }).where(eq(wcTurns.id, turnId)); return null }
    const [t] = await tx.update(wcTurns).set({ ...patch, status: 'done' }).where(eq(wcTurns.id, turnId)).returning()
    return t!
  })
}

function done(w: World, life: Life, t: typeof wcTurns.$inferSelect, seat: Seat): WorldOutcome {
  return { ok: true, turn: viewFor(t, w, seat.kind), state: seatState(w, life, seat), life: seatLife(life, seat), rejected: ((t.result as { rejected?: string[] } | null)?.rejected) ?? [] }
}
const actorTag = (seat: Seat) => (seat.participantId ? `participant:${seat.participantId}` : 'player')

/** 차감 확정 + 창작 보상(다른 사람이 내 월드에서 쓴 몫, 같은 트랜잭션). */
async function settle(reservationId: string, payerId: string, world: typeof wcWorlds.$inferSelect) {
  await db.transaction(async tx => {
    await commit(reservationId, undefined, tx)
    await accrueWorldReward(tx, { reservationId, payerId, worldId: world.id, creatorId: world.creatorId })
  })
}
/** 턴 뒤 기억 일(소문 옮기기·기억 뽑기) — 답을 늦추지 않게 뒤에서. */
function afterTurn(lifeId: string, w: World, before: Life, after: Life, adult: boolean) {
  const shares = after.memories.slice(before.memories?.length ?? 0)
  void (async () => {
    if (shares.length) await applyShares(lifeId, shares)
    await maybeExtract(lifeId, w, adult)
  })().catch(e => console.warn('[worldchat] memory', (e as Error).message))
}

/**
 * 묶음 저장 — 읽은 뒤 다른 사람이 먼저 썼으면(공유 세계·참여자) 최신 상태를 다시 읽어 같은 입력(AI 가 낸 호출·화면 조작)을 다시 적용한다.
 * AI 는 다시 부르지 않는다. 엔진이 결정적이라 같은 입력이면 최신 상태 기준의 결과가 나온다(조건이 안 맞으면 그 호출만 거부).
 */
async function commitBatch(seat: Seat, w: World, first: typeof wcLives.$inferSelect, turnId: string, run: (life: Life) => void, patch: (life: Life, base: Life) => Partial<typeof wcTurns.$inferInsert>, now: Date) {
  let base = first
  for (let attempt = 0; attempt < 4; attempt++) {
    const life = structuredClone(base.life) as Life
    await withGlobal(seat.world.id, w, life)
    run(life)
    const t = await save(base.id, base.version, life, turnId, patch(life, base.life as Life), now)
    if (t) return { t, life, base: base.life as Life }
    const [fresh] = await db.select().from(wcLives).where(eq(wcLives.id, base.id))
    if (!fresh || fresh.status !== 'alive') break
    await db.update(wcTurns).set({ status: 'running', error: null }).where(eq(wcTurns.id, turnId))
    base = fresh
  }
  return null
}

/** 공유 세계에서 캐릭터가 끝난 멤버의 자리를 닫는다. */
async function closeEnded(life: Life, base: Life) {
  const ended = (life.memberEnded ?? []).slice(base.memberEnded?.length ?? 0)
  if (ended.length) await db.update(wcParticipants).set({ status: 'ended' }).where(inArray(wcParticipants.id, ended.map(e => e.key)))
}

/** 채팅 한 턴(miro.send). 답은 스트리밍 없이 본문+효과 한 묶음. 참여자는 그 종류가 chat 일 때만, 워든은 보낸 사람이 낸다. */
export async function runWorldTurn(opts: { userId: string; clientTurnId: string; text: string; chatModel?: string } & SeatRef, now = new Date()): Promise<WorldOutcome> {
  const text = opts.text.trim()
  if (!text || text.length > 1000) return { ok: false, status: 400, error: 'text_length' }
  const seat = await resolveSeat(opts.userId, opts)
  if (!seat) return { ok: false, status: 404, error: 'life' }
  const { row, w } = await openLife(seat.ownerId, seat.world, now, seat.lifeId)
  if (row.status !== 'alive' || seatLife(row.life as Life, seat) !== 'alive') return { ok: false, status: 409, error: 'life_ended' }
  if (seat.kind !== 'player' && !seesText(w, seat.kind)) return { ok: false, status: 403, error: 'no_chat' }
  const member = memberOf(seat)
  // 누가 한 말인지 붙여서 AI·기록에 남긴다(공유 세계 플레이어는 [닉네임], 다른 참여자는 [역할 닉네임]).
  const input = member ? `[${seat.actor.name}] ${text}` : seat.participantId ? `[${w.roles[seat.kind]?.label ?? seat.kind} ${seat.actor.name}] ${text}` : text
  const c = await claim(row.id, opts.clientTurnId, actorTag(seat), input, now)
  if ('busy' in c) return { ok: false, status: 409, error: 'busy' }
  if ('done' in c) return done(w, row.life as Life, c.done, seat)

  let reservationId: string | null = null
  try {
    const adult = seat.world.adult
    const model = await resolveChatModel(seat.payerId, opts.chatModel ?? 'miro', adult)
    const cost = Math.max(0, Math.round(model.floorTokens))
    if (cost > 0) reservationId = (await reserve({ userId: seat.payerId, kind: 'textRP', tokenAmount: cost, idempotencyKey: `world:${c.id}` })).reservationId

    const recentRows = await db.select().from(wcTurns).where(and(eq(wcTurns.lifeId, row.id), eq(wcTurns.status, 'done')))
      .orderBy(desc(wcTurns.createdAt)).limit(LOG_TURNS)
    const recent: LogTurn[] = recentRows.reverse().filter(t => t.aiText || t.input)
      .map(t => ({ input: t.input, text: t.aiText ?? '', rejected: (t.result as { rejected?: string[] } | null)?.rejected }))
    const snap = structuredClone(row.life) as Life
    await withGlobal(seat.world.id, w, snap)
    const present = Object.values(w.ais).filter(a => !a._proxyFor && !a._narrator).map(a => a.id as string)
    const memories = await recall(row.id, input, present).catch(() => undefined)
    const p = buildWorldPrompt(w, snap, input, recent, { unveil: adult, memories, member })
    installAIUsageSink()
    const llm = createAI({ mock: () => ({ text: '(모의 응답)', calls: [] }), context: { userId: seat.payerId, dialogueModelId: model.modelId, workload: 'interactive', origin: 'worldchat:turn', requestId: c.id, adult } })
    const out = Out.parse(await llm.generateStructured({ task: 'dialogue', schema: Out, system: p.system, prompt: p.prompt, promptVersion: WORLD_PROMPT_VERSION, maxTokens: 2400 }))
    const calls = out.calls.map(k => { try { return { id: k.id, args: JSON.parse(k.args_json || '{}') } } catch { return { id: k.id, args: { __bad: k.args_json } } } })

    const saved = await commitBatch(seat, w, row, c.id, life => { applyAiTurn(w, life, { text: out.text, calls }, member) },
      (life, base) => ({ aiText: out.text, warden: cost, result: { applied: life.applied, rejected: life.rejected, calls, notified: life.notified.slice(base.notified.length), included: p.included } }), now)
    if (!saved) { if (reservationId) await rollback(reservationId); return { ok: false, status: 409, error: 'stale_state' } }
    if (reservationId) await settle(reservationId, seat.payerId, seat.world)
    await closeEnded(saved.life, saved.base)
    await afterBatch(seat.world, w, saved.life.applied, saved.life.notified.slice(saved.base.notified.length), seat.payerId)
    afterTurn(row.id, w, saved.base, saved.life, adult)
    return done(w, saved.life, saved.t, seat)
  } catch (e) {
    if (reservationId) await rollback(reservationId).catch(() => {})
    const error = e instanceof Error ? e.message.slice(0, 200) : 'unknown'
    await db.update(wcTurns).set({ status: 'failed', error }).where(eq(wcTurns.id, c.id))
    if (e instanceof UsageExceededError) return { ok: false, status: 402, error: 'usage' }
    return { ok: false, status: 502, error }
  }
}

/** 화면 조작(miro.act). AI 호출 없음. 행동의 cost.warden 은 그 행동을 한 사람(플레이어·참여자)이 낸다. */
export async function runWorldAct(opts: { userId: string; clientTurnId: string; actionId: string; args: unknown } & SeatRef, now = new Date()): Promise<WorldOutcome> {
  const seat = await resolveSeat(opts.userId, opts)
  if (!seat) return { ok: false, status: 404, error: 'life' }
  const { row, w } = await openLife(seat.ownerId, seat.world, now, seat.lifeId)
  if (row.status !== 'alive' || seatLife(row.life as Life, seat) !== 'alive') return { ok: false, status: 409, error: 'life_ended' }
  const c = await claim(row.id, opts.clientTurnId, actorTag(seat), null, now)
  if ('busy' in c) return { ok: false, status: 409, error: 'busy' }
  if ('done' in c) return done(w, row.life as Life, c.done, seat)
  // 먼저 한 번 돌려 거부·비용을 안다(저장 전에 워든을 예약해야 한다).
  const probe = structuredClone(row.life) as Life
  await withGlobal(seat.world.id, w, probe)
  try { userAct(w, probe, opts.actionId, opts.args ?? {}, seat.actor) } catch (e) {
    await db.delete(wcTurns).where(eq(wcTurns.id, c.id))
    if (e instanceof Rejected) return { ok: false, status: 422, error: e.message }
    throw e
  }
  const cost = probe.warden - (row.life as Life).warden
  let reservationId: string | null = null
  try {
    if (cost > 0) reservationId = (await reserve({ userId: seat.payerId, kind: 'textRP', tokenAmount: cost, idempotencyKey: `world-act:${c.id}` })).reservationId
  } catch {
    await db.delete(wcTurns).where(eq(wcTurns.id, c.id))
    return { ok: false, status: 402, error: 'usage' }
  }
  let rejectedLate: string | null = null
  const saved = await commitBatch(seat, w, row, c.id, life => {
    try { userAct(w, life, opts.actionId, opts.args ?? {}, seat.actor) } catch (e) { if (e instanceof Rejected) { rejectedLate = e.message; throw e } throw e }
  }, (life, base) => ({ warden: cost, result: { action: opts.actionId, args: opts.args, by: seat.participantId ? { kind: seat.kind, name: seat.actor.name } : undefined,
    applied: life.applied, rejected: life.rejected, notified: life.notified.slice(base.notified.length) } }), now).catch(e => { if (e instanceof Rejected) return null; throw e })
  if (!saved) {
    if (reservationId) await rollback(reservationId)
    await db.delete(wcTurns).where(eq(wcTurns.id, c.id))
    return rejectedLate ? { ok: false, status: 422, error: rejectedLate } : { ok: false, status: 409, error: 'stale_state' }
  }
  if (reservationId) await settle(reservationId, seat.payerId, seat.world)
  await closeEnded(saved.life, saved.base)
  await afterBatch(seat.world, w, saved.life.applied, saved.life.notified.slice(saved.base.notified.length), seat.payerId)
  const shares = saved.life.memories.slice(saved.base.memories?.length ?? 0)
  if (shares.length) void applyShares(row.id, shares).catch(() => {})
  return done(w, saved.life, saved.t, seat)
}

// ── 공유 세계 ───────────────────────────────────────────
/** world.json shared 설정. 없으면 개인 세계. */
export const sharedOf = (w: World): { max: number } | null => (w.world.shared ? { max: Math.max(2, Math.min(200, Number(w.world.shared.max_players ?? 30))) } : null)

/** 이 사람의 공유 세계 자리(활동 중). */
export async function sharedSeatOf(userId: string, worldId: string) {
  const [p] = await db.select({ id: wcParticipants.id }).from(wcParticipants).innerJoin(wcLives, eq(wcLives.id, wcParticipants.lifeId))
    .where(and(eq(wcParticipants.userId, userId), eq(wcParticipants.status, 'active'), eq(wcParticipants.kind, 'player'), eq(wcLives.worldId, worldId), eq(wcLives.shared, true), eq(wcLives.status, 'alive')))
  return p?.id ?? null
}

/** 공유 세계에 들어가기 — 자리가 남은 인스턴스(멤버가 많은 곳부터 채운다), 없으면 새 인스턴스를 연다. */
export async function joinShared(userId: string, slug: string, nickname: string): Promise<{ ok: true; participantId: string } | { ok: false; error: string }> {
  if (!/^[^\s<>]{1,20}$/u.test(nickname)) return { ok: false, error: 'nickname' }
  const world = await worldBySlug(slug, userId)
  if (!world) return { ok: false, error: 'world' }
  const w = await worldOf(world.currentVersionId!)
  const cfg = sharedOf(w)
  if (!cfg) return { ok: false, error: 'not_shared' }
  const existing = await sharedSeatOf(userId, world.id)
  if (existing) return { ok: true, participantId: existing }
  const count = sql<number>`(select count(*)::int from ${wcParticipants} p where p.life_id = ${wcLives.id} and p.kind = 'player' and p.status = 'active')`
  const [open] = await db.select({ id: wcLives.id, n: count }).from(wcLives)
    .where(and(eq(wcLives.worldId, world.id), eq(wcLives.shared, true), eq(wcLives.status, 'alive'), sql`${count} < ${cfg.max}`)).orderBy(desc(count)).limit(1)
  let lifeId = open?.id
  if (!lifeId) {
    const life = startLife(w, Math.floor(Math.random() * 2 ** 31), true)
    const [row] = await db.insert(wcLives).values({ worldId: world.id, userId: world.creatorId, versionId: world.currentVersionId!, life, status: 'alive', shared: true }).returning({ id: wcLives.id })
    lifeId = row!.id
    await db.insert(wcTurns).values({ lifeId, clientTurnId: 'life-start', actor: 'rule', aiText: '', result: { applied: life.applied, notified: life.notified }, status: 'done' })
  }
  const [p] = await db.insert(wcParticipants).values({ lifeId, userId, kind: 'player', nickname, via: 'shared', status: 'pending' }).returning({ id: wcParticipants.id })
  // 세계에 넣는다(on_join) — 겹치면 다시
  for (let i = 0; i < 4; i++) {
    const [row] = await db.select().from(wcLives).where(eq(wcLives.id, lifeId))
    const life = structuredClone(row!.life) as Life
    await withGlobal(world.id, w, life)
    const notifiedBefore = life.notified.length
    life.applied = []
    join_(w, life, { kind: 'player', name: nickname, id: p!.id })
    const [upd] = await db.update(wcLives).set({ life, version: sql`${wcLives.version} + 1` }).where(and(eq(wcLives.id, lifeId), eq(wcLives.version, row!.version))).returning({ id: wcLives.id })
    if (upd) {
      await db.update(wcParticipants).set({ status: 'active', joinedAt: new Date() }).where(eq(wcParticipants.id, p!.id))
      await db.insert(wcTurns).values({ lifeId, clientTurnId: `join-${p!.id}`, actor: `participant:${p!.id}`, aiText: `(${nickname} 님이 이 세계에 들어왔다)`, result: { applied: life.applied, notified: life.notified.slice(notifiedBefore) }, status: 'done' })
      await afterBatch(world, w, life.applied, life.notified.slice(notifiedBefore), userId)
      return { ok: true, participantId: p!.id }
    }
  }
  await db.update(wcParticipants).set({ status: 'left' }).where(eq(wcParticipants.id, p!.id))
  return { ok: false, error: 'busy' }
}

/** 월드 화면: 공유 세계인지, 내 자리, 지금 사람 수. */
export async function sharedInfo(userId: string, slug: string) {
  const world = await worldBySlug(slug, userId)
  if (!world) return null
  const w = await worldOf(world.currentVersionId!)
  const cfg = sharedOf(w)
  if (!cfg) return { shared: false as const }
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(wcParticipants).innerJoin(wcLives, eq(wcLives.id, wcParticipants.lifeId))
    .where(and(eq(wcLives.worldId, world.id), eq(wcLives.shared, true), eq(wcLives.status, 'alive'), eq(wcParticipants.kind, 'player'), eq(wcParticipants.status, 'active')))
  return { shared: true as const, seat: await sharedSeatOf(userId, world.id), players: n?.n ?? 0, max: cfg.max, title: world.title, subtitle: String(w.world.subtitle ?? '') }
}

/** 월드챗 목록: 공개 월드 + 내가 만든 월드(성인 월드는 게이트 전까지 뺀다). 최근 업데이트순. */
export async function listWorlds(userId: string | null) {
  const unveil = await homeUnveilEnabled(userId)
  const rows = await db.select({ slug: wcWorlds.slug, title: wcWorlds.title, status: wcWorlds.status, creatorId: wcWorlds.creatorId, updatedAt: wcWorlds.updatedAt,
    adult: wcWorlds.adult, world: sql<string | null>`${wcVersions.files}->>'world.json'` })
    .from(wcWorlds).innerJoin(wcVersions, eq(wcVersions.id, wcWorlds.currentVersionId))
    .where(and(unveil ? undefined : eq(wcWorlds.adult, false), userId ? sql`(${wcWorlds.status} = 'public' or ${wcWorlds.creatorId} = ${userId})` : eq(wcWorlds.status, 'public')))
    .orderBy(desc(wcWorlds.updatedAt)).limit(60)
  return rows.map(r => {
    let meta: { subtitle?: string; genre?: string; shared?: unknown } = {}
    try { meta = JSON.parse(r.world ?? '{}') } catch {}
    return { slug: r.slug, title: r.title, subtitle: meta.subtitle ?? '', genre: meta.genre ?? '', mine: r.creatorId === userId, draft: r.status !== 'public', adult: r.adult, shared: !!meta.shared }
  })
}

// ── 돌아왔을 때 '그동안 일어난 일' 요약(미로 부담, 가장 싼 모델) ─────────────
const Summary = z.object({ text: z.string().min(1).max(600) })
/** 아직 요약 안 된 돌아옴 계산(pending)을 한 문단으로. 일어난 일이 없으면 시간만 적는다. */
export async function summarizeAway(lifeId: string, w: World, adult = false) {
  const pending = (await db.select().from(wcTurns).where(and(eq(wcTurns.lifeId, lifeId), eq(wcTurns.actor, 'catchup'), sql`${wcTurns.result}->>'pending' = 'true'`))
    .orderBy(wcTurns.createdAt)).slice(0, 200)
  if (!pending.length) return
  const hours = pending.reduce((n, t) => n + Number((t.result as { hours?: number }).hours ?? 0), 0)
  const events = pending.flatMap(t => {
    const r = t.result as { applied?: never[]; notified?: { text?: string }[] }
    return [...visibleEffects(w, 'player', r.applied ?? []).map(e => `${(e as { var?: string }).var ?? ''} ${(e as { op?: string }).op ?? ''} ${JSON.stringify((e as { value?: unknown }).value ?? '')}`),
      ...(r.notified ?? []).filter(n => n.text).map(n => `알림: ${n.text}`)]
  }).slice(-60)
  let text = `(자리를 비운 사이 ${hours}시간이 흘렀다)`
  if (events.length) {
    installAIUsageSink()
    const llm = createAI({ mock: () => ({ text }), context: { workload: 'background', origin: 'worldchat:away', adult } })
    const lore = (w.world.system && w.files[w.world.system]) ? w.files[w.world.system]!.slice(0, 1500) : ''
    const out = Summary.parse(await llm.generateStructured({ task: 'memory_summary', schema: Summary, maxTokens: 400, promptVersion: 'worldchat-away:v1',
      system: `너는 '${w.world.title ?? ''}' 세계의 서술자다. 플레이어가 자리를 비운 동안 바뀐 일을 2~4문장으로 담담하게 알려 준다. 변수 이름·숫자 기호를 그대로 쓰지 말고 이야기로 풀되, 없는 사건을 지어내지 않는다.\n\n${lore}`,
      prompt: JSON.stringify({ hours, changes: events }) }))
    text = out.text.trim()
  }
  await db.transaction(async tx => {
    for (const t of pending) await tx.update(wcTurns).set({ result: { ...(t.result as object), pending: false } }).where(eq(wcTurns.id, t.id))
    await tx.insert(wcTurns).values({ lifeId, clientTurnId: `away-${randomUUID()}`, actor: 'catchup', aiText: text, result: { applied: [], hours, summaryOf: pending.length }, status: 'done' })
  })
}

// ── 크론: 자리를 비운 플레이어의 세계를 굴리고, 월드가 보낸 알림을 푸시로 ─────────────
/** 15분마다. 비운 지 30분 넘은 삶을 규칙으로 진행시킨다(AI 없음 — 요약은 돌아올 때 한 번). */
export async function runWorldTick(now = new Date(), limit = 100) {
  const due = await db.select({ life: wcLives, world: wcWorlds }).from(wcLives).innerJoin(wcWorlds, eq(wcWorlds.id, wcLives.worldId))
    .where(and(eq(wcLives.status, 'alive'), lt(wcLives.lastSeenAt, new Date(now.getTime() - 30 * 60_000))))
    .orderBy(wcLives.lastSeenAt).limit(limit)
  let advanced = 0, pushed = 0, failed = 0
  for (const { life, world } of due) {
    try {
      if (!world.currentVersionId) continue
      const before = (life.life as Life).notified?.length ?? 0
      const { row } = await openLife(life.userId, world, now, life.id)
      if (row.version === life.version) continue // 아직 한 시간이 안 찼다(비율이 낮은 월드)
      advanced++
      if (life.shared) continue // 공유 세계는 주인이 제작자 — 개인 푸시 대신 화면 동기화·to:'all' 알림으로
      // 지금 플레이 중이면(30분 안에 직접 턴) 푸시하지 않는다 — 화면 동기화로 본다.
      const [recent] = await db.select({ at: wcTurns.createdAt }).from(wcTurns).where(and(eq(wcTurns.lifeId, life.id), eq(wcTurns.actor, 'player'), gt(wcTurns.createdAt, new Date(now.getTime() - 30 * 60_000)))).limit(1)
      if (recent) continue
      const fresh = (row.life as Life).notified.slice(before).filter(n => (n.to ?? 'player') === 'player' && n.text).slice(-2)
      for (const n of fresh) {
        await pushToUser(life.userId, { title: world.title, body: world.adult ? '새 소식이 있어요' : String(n.text).slice(0, 140), url: `/w/${world.slug}`, tag: `world:${world.slug}` }, now).catch(() => {})
        pushed++
      }
    } catch (e) { failed++; console.warn('[worldchat] tick failed', life.id, (e as Error).message) }
  }
  const proxy = await runProxyTurns(now).catch(e => { console.warn('[worldchat] proxy failed', (e as Error).message); return { proxyRan: 0, proxyFailed: 1 } })
  return { worldDue: due.length, worldAdvanced: advanced, worldPushed: pushed, worldFailed: failed, ...proxy }
}

const ProxyOut = z.object({ calls: z.array(z.object({ id: z.string().max(80), args_json: z.string().max(1000) })).max(3) })
/** 6시간 넘게 안 들어온 참여자 — 그 종류에 offline.ai 가 있으면 하루 한 번 대신 움직인다(가장 싼 모델, 미로 부담, 워든 드는 행동 금지). */
export async function runProxyTurns(now = new Date(), limit = 20) {
  const due = await db.select({ p: wcParticipants, life: wcLives }).from(wcParticipants).innerJoin(wcLives, eq(wcLives.id, wcParticipants.lifeId))
    .where(and(eq(wcParticipants.status, 'active'), eq(wcLives.status, 'alive'), lt(wcParticipants.lastActiveAt, new Date(now.getTime() - 6 * 3_600_000)),
      or(isNull(wcParticipants.lastProxyAt), lt(wcParticipants.lastProxyAt, new Date(now.getTime() - 24 * 3_600_000)))))
    .limit(limit)
  let ran = 0, failed = 0
  for (const { p, life } of due) {
    await db.update(wcParticipants).set({ lastProxyAt: now }).where(eq(wcParticipants.id, p.id))
    try {
      const w = await worldOf(life.versionId)
      const ai = Object.values(w.ais).find(a => a._proxyFor === p.kind)
      if (!ai) continue
      const actor: Actor = { kind: p.kind, name: p.nickname, id: p.id, profile: p.profile }
      const recent = await db.select().from(wcTurns).where(and(eq(wcTurns.lifeId, life.id), eq(wcTurns.status, 'done'))).orderBy(desc(wcTurns.createdAt)).limit(8)
      const events = recent.reverse().flatMap(t => visibleEffects(w, p.kind, ((t.result as { applied?: never[] } | null)?.applied) ?? []).map(e => `${(e as { var?: string }).var ?? ''} ${(e as { op?: string }).op ?? ''} ${JSON.stringify((e as { value?: unknown }).value ?? '')}`))
      const cur = structuredClone(life.life) as Life
      await withGlobal(life.worldId, w, cur)
      const pp = buildProxyPrompt(w, cur, ai, actor, events)
      installAIUsageSink()
      const [wrow] = await db.select({ adult: wcWorlds.adult }).from(wcWorlds).where(eq(wcWorlds.id, life.worldId))
      const llm = createAI({ mock: () => ({ calls: [] }), context: { workload: 'background', origin: 'worldchat:proxy', adult: !!wrow?.adult } })
      const out = ProxyOut.parse(await llm.generateStructured({ task: 'memory_summary', schema: ProxyOut, system: pp.system, prompt: pp.prompt, promptVersion: 'worldchat-proxy:v1', maxTokens: 300 }))
      if (!out.calls.length) continue
      const calls = out.calls.map(k => { try { return { id: k.id, args: JSON.parse(k.args_json || '{}') } } catch { return { id: k.id, args: {} } } })
      const notifiedBefore = cur.notified.length
      applyProxyCalls(w, cur, actor, calls)
      if (!cur.applied.length) continue
      const ok = await db.transaction(async tx => {
        const [upd] = await tx.update(wcLives).set({ life: cur, status: cur.status, version: sql`${wcLives.version} + 1`, endedAt: cur.status === 'ended' ? now : null })
          .where(and(eq(wcLives.id, life.id), eq(wcLives.version, life.version))).returning({ id: wcLives.id })
        if (!upd) return false
        await tx.insert(wcTurns).values({ lifeId: life.id, clientTurnId: `proxy-${randomUUID()}`, actor: `participant:${p.id}`, status: 'done',
          result: { proxy: true, by: { kind: p.kind, name: p.nickname }, calls, applied: cur.applied, rejected: cur.rejected, notified: cur.notified.slice(notifiedBefore) } })
        return true
      })
      if (ok) {
        ran++
        const [wrow2] = await db.select().from(wcWorlds).where(eq(wcWorlds.id, life.worldId))
        if (wrow2) await afterBatch(wrow2, w, cur.applied, cur.notified.slice(notifiedBefore))
      }
    } catch (e) { failed++; console.warn('[worldchat] proxy', p.id, (e as Error).message) }
  }
  return { proxyRan: ran, proxyFailed: failed }
}

/** 지원 화면용: 공개 월드의 참여자 종류(지원·자동 매칭을 받는 것만). */
export async function applyKinds(slug: string, userId: string) {
  const [world] = await db.select().from(wcWorlds).where(and(eq(wcWorlds.slug, slug), eq(wcWorlds.status, 'public')))
  if (!world?.currentVersionId || (world.adult && !(await homeUnveilEnabled(userId)))) return null
  const w = await worldOf(world.currentVersionId)
  return { world: { slug: world.slug, title: world.title, subtitle: String(w.world.subtitle ?? '') },
    kinds: Object.values(w.roles).filter(r => r.kind !== 'player' && ((r.recruit ?? []) as string[]).some(x => x === 'apply' || x === 'auto_match'))
      .map(r => ({ kind: r.kind as string, label: (r.label ?? r.kind) as string, profileField: (r.profile_field ?? '') as string, max: Number(r.max ?? 1) })) }
}
