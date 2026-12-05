// 월드챗 서버 — 삶 불러오기(돌아옴 계산·새 버전 적용), AI 턴, 화면 조작(miro.act).
// 엔진(engine.ts)이 규칙을 정하고, 여기서는 저장·워든·모델 호출만 한다.
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { and, desc, eq, lt, sql } from 'drizzle-orm'
import { db, wcLives, wcTurns, wcVersions, wcWorlds } from '@miro/db'
import { createAI } from '@miro/providers'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { pushToUser } from '@/lib/push/to-user'
import { resolveChatModel } from '@/lib/ai/chat-models'
import { UsageExceededError, commit, reserve, rollback } from '@/lib/usage/guard'
import {
  Rejected, applyAiTurn, elapse, loadWorld, ready, migrateLife, startLife, userAct, viewState, visibleEffects,
  type Life, type World,
} from './engine'
import { assetUrls } from './assets'
import { buildWorldPrompt, WORLD_PROMPT_VERSION, type LogTurn } from './prompt'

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
  if (row.adult) return null // TODO(월드챗 4단계): 성인 월드 = 본인인증 + 언베일 회원만
  return row
}

const turnView = (t: typeof wcTurns.$inferSelect, w: World): TurnView => {
  const r = (t.result ?? {}) as { applied?: never[] }
  const urls = assetsOf(w)
  // show_asset 은 주소를 붙여 보낸다 — 화면은 e.url 을 그대로 <img> 에 쓰면 된다.
  const effects = visibleEffects(w, 'player', r.applied ?? []).map(e => e.builtin === 'show_asset' ? { ...e, url: urls[e.asset as string] ?? null } : e)
  return { id: t.id, input: t.input, text: t.aiText ?? '', effects, actor: t.actor, createdAt: t.createdAt.toISOString() }
}

/** 활성 삶을 연다(없으면 시작). 새 버전이면 옮겨 담고, 비운 시간만큼 규칙으로 계산한다(AI 요약은 3단계). */
export async function openLife(userId: string, world: typeof wcWorlds.$inferSelect, now = new Date()) {
  const w = await worldOf(world.currentVersionId!)
  let [row] = await db.select().from(wcLives).where(and(eq(wcLives.userId, userId), eq(wcLives.worldId, world.id), eq(wcLives.status, 'alive')))
  if (!row) {
    const life = startLife(w, Math.floor(Math.random() * 2 ** 31))
    try {
      ;[row] = await db.insert(wcLives).values({ worldId: world.id, userId, versionId: world.currentVersionId!, life, status: life.status, lastSeenAt: now }).returning()
      await db.insert(wcTurns).values({ lifeId: row!.id, clientTurnId: 'life-start', actor: 'rule', aiText: '', result: { applied: life.applied, notified: life.notified }, status: 'done' })
    } catch (e) {
      if ((e as { code?: string }).code !== '23505') throw e
      ;[row] = await db.select().from(wcLives).where(and(eq(wcLives.userId, userId), eq(wcLives.worldId, world.id), eq(wcLives.status, 'alive')))
    }
  }
  const ratio = Number(w.world.time?.ratio ?? 0)
  const worldHours = ratio > 0 ? Math.floor(((now.getTime() - row!.lastSeenAt.getTime()) / 3_600_000) * ratio) : 0
  if (row!.versionId === world.currentVersionId && worldHours < 1) return { row: row!, w }

  // 새 버전 적용 + 돌아옴 계산을 한 번에(낙관적 잠금).
  const life = migrateLife(w, row!.life as Life)
  const notifiedBefore = life.notified.length
  if (worldHours >= 1 && life.status === 'alive') elapse(w, life, worldHours)
  const consumedMs = ratio > 0 ? (worldHours / ratio) * 3_600_000 : 0
  const [next] = await db.update(wcLives).set({
    life, versionId: world.currentVersionId!, status: life.status, version: sql`${wcLives.version} + 1`,
    lastSeenAt: new Date(row!.lastSeenAt.getTime() + consumedMs), endedAt: life.status === 'ended' ? now : null,
  }).where(and(eq(wcLives.id, row!.id), eq(wcLives.version, row!.version))).returning()
  if (!next) return openLife(userId, world, now) // 다른 요청이 먼저 썼다 — 다시 읽는다
  if (worldHours >= 1) await db.insert(wcTurns).values({ lifeId: row!.id, clientTurnId: `catchup-${randomUUID()}`, actor: 'catchup',
    aiText: null, result: { applied: life.applied, notified: life.notified.slice(notifiedBefore), hours: worldHours, pending: true }, status: 'done' })
  return { row: next, w }
}

export async function lifeView(userId: string, slug: string) {
  const world = await worldBySlug(slug, userId)
  if (!world) return null
  const { row, w } = await openLife(userId, world)
  await summarizeAway(row.id, w).catch(e => console.warn('[worldchat] summary failed', (e as Error).message))
  const life = row.life as Life
  return { world: { slug: world.slug, title: world.title }, lifeId: row.id, status: row.status, state: viewState(w, life, 'player'), endReason: life.endReason ?? null, assets: assetsOf(w) }
}

export async function historyOf(userId: string, lifeId: string, n = 30): Promise<TurnView[] | null> {
  const [row] = await db.select().from(wcLives).where(and(eq(wcLives.id, lifeId), eq(wcLives.userId, userId)))
  if (!row) return null
  const w = await worldOf(row.versionId)
  const rows = await db.select().from(wcTurns).where(and(eq(wcTurns.lifeId, lifeId), eq(wcTurns.status, 'done')))
    .orderBy(desc(wcTurns.createdAt)).limit(Math.min(Math.max(n, 1), 100))
  return rows.reverse().filter(t => !(t.actor === 'catchup' && !t.aiText)).map(t => turnView(t, w)).filter(t => t.text || t.input || t.effects.length)
}

async function ownLife(userId: string, lifeId: string) {
  const [row] = await db.select().from(wcLives).where(and(eq(wcLives.id, lifeId), eq(wcLives.userId, userId)))
  if (!row) return null
  const [world] = await db.select().from(wcWorlds).where(eq(wcWorlds.id, row.worldId))
  if (!world || !(await worldBySlug(world.slug, userId))) return null
  return world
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
    const [upd] = await tx.update(wcLives).set({ life, status: life.status, version: sql`${wcLives.version} + 1`, lastSeenAt: now, endedAt: life.status === 'ended' ? now : null })
      .where(and(eq(wcLives.id, rowId), eq(wcLives.version, baseVersion))).returning({ id: wcLives.id })
    if (!upd) { await tx.update(wcTurns).set({ status: 'failed', error: 'stale_state' }).where(eq(wcTurns.id, turnId)); return null }
    const [t] = await tx.update(wcTurns).set({ ...patch, status: 'done' }).where(eq(wcTurns.id, turnId)).returning()
    return t!
  })
}

async function done(w: World, life: Life, t: typeof wcTurns.$inferSelect): Promise<WorldOutcome> {
  return { ok: true, turn: turnView(t, w), state: viewState(w, life, 'player'), life: life.status, rejected: ((t.result as { rejected?: string[] } | null)?.rejected) ?? [] }
}

/** 채팅 한 턴(miro.send). 답은 스트리밍 없이 본문+효과 한 묶음. */
export async function runWorldTurn(opts: { userId: string; lifeId: string; clientTurnId: string; text: string; chatModel?: string }, now = new Date()): Promise<WorldOutcome> {
  const text = opts.text.trim()
  if (!text || text.length > 1000) return { ok: false, status: 400, error: 'text_length' }
  const world = await ownLife(opts.userId, opts.lifeId)
  if (!world) return { ok: false, status: 404, error: 'life' }
  const { row, w } = await openLife(opts.userId, world, now)
  if (row.id !== opts.lifeId || row.status !== 'alive') return { ok: false, status: 409, error: 'life_ended' }
  const c = await claim(row.id, opts.clientTurnId, 'player', text, now)
  if ('busy' in c) return { ok: false, status: 409, error: 'busy' }
  if ('done' in c) return done(w, row.life as Life, c.done)

  let reservationId: string | null = null
  try {
    const model = await resolveChatModel(opts.userId, opts.chatModel ?? 'miro', false)
    const cost = Math.max(0, Math.round(model.floorTokens))
    if (cost > 0) reservationId = (await reserve({ userId: opts.userId, kind: 'textRP', tokenAmount: cost, idempotencyKey: `world:${c.id}` })).reservationId

    const recentRows = await db.select().from(wcTurns).where(and(eq(wcTurns.lifeId, row.id), eq(wcTurns.status, 'done')))
      .orderBy(desc(wcTurns.createdAt)).limit(LOG_TURNS)
    const recent: LogTurn[] = recentRows.reverse().filter(t => t.aiText || t.input)
      .map(t => ({ input: t.input, text: t.aiText ?? '', rejected: (t.result as { rejected?: string[] } | null)?.rejected }))
    const life = structuredClone(row.life) as Life
    const p = buildWorldPrompt(w, life, text, recent)
    installAIUsageSink()
    const llm = createAI({ mock: () => ({ text: '(모의 응답)', calls: [] }), context: { userId: opts.userId, dialogueModelId: model.modelId, workload: 'interactive', origin: 'worldchat:turn', requestId: c.id } })
    const out = Out.parse(await llm.generateStructured({ task: 'dialogue', schema: Out, system: p.system, prompt: p.prompt, promptVersion: WORLD_PROMPT_VERSION, maxTokens: 2400 }))
    const calls = out.calls.map(k => { try { return { id: k.id, args: JSON.parse(k.args_json || '{}') } } catch { return { id: k.id, args: { __bad: k.args_json } } } })
    const res = applyAiTurn(w, life, { text: out.text, calls })

    const t = await save(row.id, row.version, life, c.id, { aiText: out.text, warden: cost,
      result: { applied: life.applied, rejected: res.rejected, calls, notified: life.notified.slice((row.life as Life).notified.length), included: p.included } }, now)
    if (!t) { if (reservationId) await rollback(reservationId); return { ok: false, status: 409, error: 'stale_state' } }
    if (reservationId) await commit(reservationId)
    return done(w, life, t)
  } catch (e) {
    if (reservationId) await rollback(reservationId).catch(() => {})
    const error = e instanceof Error ? e.message.slice(0, 200) : 'unknown'
    await db.update(wcTurns).set({ status: 'failed', error }).where(eq(wcTurns.id, c.id))
    if (e instanceof UsageExceededError) return { ok: false, status: 402, error: 'usage' }
    return { ok: false, status: 502, error }
  }
}

/** 화면 조작(miro.act). AI 호출 없음. 행동의 cost.warden 은 이 사람이 낸다. */
export async function runWorldAct(opts: { userId: string; lifeId: string; clientTurnId: string; actionId: string; args: unknown }, now = new Date()): Promise<WorldOutcome> {
  const world = await ownLife(opts.userId, opts.lifeId)
  if (!world) return { ok: false, status: 404, error: 'life' }
  const { row, w } = await openLife(opts.userId, world, now)
  if (row.id !== opts.lifeId || row.status !== 'alive') return { ok: false, status: 409, error: 'life_ended' }
  const c = await claim(row.id, opts.clientTurnId, 'player', null, now)
  if ('busy' in c) return { ok: false, status: 409, error: 'busy' }
  if ('done' in c) return done(w, row.life as Life, c.done)
  const life = structuredClone(row.life) as Life
  const before = life.warden
  const notifiedBefore = life.notified.length
  try {
    userAct(w, life, opts.actionId, opts.args ?? {})
  } catch (e) {
    await db.delete(wcTurns).where(eq(wcTurns.id, c.id))
    if (e instanceof Rejected) return { ok: false, status: 422, error: e.message }
    throw e
  }
  const cost = life.warden - before
  let reservationId: string | null = null
  try {
    if (cost > 0) reservationId = (await reserve({ userId: opts.userId, kind: 'textRP', tokenAmount: cost, idempotencyKey: `world-act:${c.id}` })).reservationId
  } catch {
    await db.delete(wcTurns).where(eq(wcTurns.id, c.id))
    return { ok: false, status: 402, error: 'usage' }
  }
  const t = await save(row.id, row.version, life, c.id, { warden: cost, result: { action: opts.actionId, args: opts.args, applied: life.applied, rejected: life.rejected, notified: life.notified.slice(notifiedBefore) } }, now)
  if (!t) { if (reservationId) await rollback(reservationId); return { ok: false, status: 409, error: 'stale_state' } }
  if (reservationId) await commit(reservationId)
  return done(w, life, t)
}

/** 월드챗 목록: 공개 월드 + 내가 만든 월드(성인 월드는 게이트 전까지 뺀다). 최근 업데이트순. */
export async function listWorlds(userId: string | null) {
  const rows = await db.select({ slug: wcWorlds.slug, title: wcWorlds.title, status: wcWorlds.status, creatorId: wcWorlds.creatorId, updatedAt: wcWorlds.updatedAt,
    world: sql<string | null>`${wcVersions.files}->>'world.json'` })
    .from(wcWorlds).innerJoin(wcVersions, eq(wcVersions.id, wcWorlds.currentVersionId))
    .where(and(eq(wcWorlds.adult, false), userId ? sql`(${wcWorlds.status} = 'public' or ${wcWorlds.creatorId} = ${userId})` : eq(wcWorlds.status, 'public')))
    .orderBy(desc(wcWorlds.updatedAt)).limit(60)
  return rows.map(r => {
    let meta: { subtitle?: string; genre?: string } = {}
    try { meta = JSON.parse(r.world ?? '{}') } catch {}
    return { slug: r.slug, title: r.title, subtitle: meta.subtitle ?? '', genre: meta.genre ?? '', mine: r.creatorId === userId, draft: r.status !== 'public' }
  })
}

// ── 돌아왔을 때 '그동안 일어난 일' 요약(미로 부담, 가장 싼 모델) ─────────────
const Summary = z.object({ text: z.string().min(1).max(600) })
/** 아직 요약 안 된 돌아옴 계산(pending)을 한 문단으로. 일어난 일이 없으면 시간만 적는다. */
export async function summarizeAway(lifeId: string, w: World) {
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
    const llm = createAI({ mock: () => ({ text }), context: { workload: 'background', origin: 'worldchat:away' } })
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
    .where(and(eq(wcLives.status, 'alive'), lt(wcLives.lastSeenAt, new Date(now.getTime() - 30 * 60_000)), eq(wcWorlds.adult, false)))
    .orderBy(wcLives.lastSeenAt).limit(limit)
  let advanced = 0, pushed = 0, failed = 0
  for (const { life, world } of due) {
    try {
      if (!world.currentVersionId) continue
      const before = (life.life as Life).notified?.length ?? 0
      const { row } = await openLife(life.userId, world, now)
      if (row.version === life.version) continue // 아직 한 시간이 안 찼다(비율이 낮은 월드)
      advanced++
      const fresh = (row.life as Life).notified.slice(before).filter(n => (n.to ?? 'player') === 'player' && n.text).slice(-2)
      for (const n of fresh) {
        await pushToUser(life.userId, { title: world.title, body: String(n.text).slice(0, 140), url: `/w/${world.slug}`, tag: `world:${world.slug}` }, now).catch(() => {})
        pushed++
      }
    } catch (e) { failed++; console.warn('[worldchat] tick failed', life.id, (e as Error).message) }
  }
  return { worldDue: due.length, worldAdvanced: advanced, worldPushed: pushed, worldFailed: failed }
}
