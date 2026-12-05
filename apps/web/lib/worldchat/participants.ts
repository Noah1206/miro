// 월드챗 참여자 — 다른 유저가 제작자가 정의한 참여자 종류로 플레이어의 삶에 들어온다.
// 동의: 초대(플레이어가 링크를 만든다 → 받는 사람이 수락) · 지원(받는 사람이 지원 → 플레이어가 수락) · 자동 매칭(플레이어가 '자동 수락'을 켠 삶에만).
import { randomBytes } from 'node:crypto'
import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm'
import { db, users, wcInviteBlocks, wcInvites, wcLives, wcParticipants, wcVersions, wcWorlds } from '@miro/db'
import { pushToUser } from '@/lib/push/to-user'
import { join_, leave, loadWorld, ready, viewState, type Life, type World } from './engine'
import { assetUrls } from './assets'

const INVITE_DAYS = 7
const NICK = /^[^\s<>]{1,20}$/u

async function lifeWorld(lifeId: string) {
  const [life] = await db.select().from(wcLives).where(eq(wcLives.id, lifeId))
  if (!life) return null
  const [world] = await db.select().from(wcWorlds).where(eq(wcWorlds.id, life.worldId))
  const [ver] = await db.select({ files: wcVersions.files }).from(wcVersions).where(eq(wcVersions.id, life.versionId))
  if (!world || !ver) return null
  await ready()
  return { life, world, w: loadWorld(ver.files, life.versionId) }
}

/** 이 월드에서 다른 유저가 들어올 수 있는 종류(플레이어 제외). */
export const joinKinds = (w: World) => Object.values(w.roles).filter(r => r.kind !== 'player')
  .map(r => ({ kind: r.kind as string, label: (r.label ?? r.kind) as string, max: Number(r.max ?? 1), recruit: (r.recruit ?? []) as string[], profileField: (r.profile_field ?? '') as string, chat: r.chat === true }))

async function activeCount(lifeId: string, kind: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(wcParticipants).where(and(eq(wcParticipants.lifeId, lifeId), eq(wcParticipants.kind, kind), inArray(wcParticipants.status, ['pending', 'active'])))
  return r?.n ?? 0
}

/** 참여자를 실제로 세계에 넣는다(on_join hook). 삶 쓰기는 낙관적 잠금 — 겹치면 다시. */
async function enter(lifeId: string, participantId: string, attempt = 0): Promise<boolean> {
  const ctx = await lifeWorld(lifeId)
  const [p] = await db.select().from(wcParticipants).where(eq(wcParticipants.id, participantId))
  if (!ctx || !p || ctx.life.status !== 'alive') return false
  const life = structuredClone(ctx.life.life) as Life
  join_(ctx.w, life, { kind: p.kind, name: p.nickname, id: p.id, profile: p.profile })
  const [upd] = await db.update(wcLives).set({ life, version: sql`${wcLives.version} + 1` }).where(and(eq(wcLives.id, lifeId), eq(wcLives.version, ctx.life.version))).returning({ id: wcLives.id })
  if (!upd) return attempt < 3 ? enter(lifeId, participantId, attempt + 1) : false
  await db.update(wcParticipants).set({ status: 'active', joinedAt: new Date(), lastActiveAt: new Date() }).where(eq(wcParticipants.id, participantId))
  return true
}

async function blocked(userId: string) {
  const [b] = await db.select().from(wcInviteBlocks).where(eq(wcInviteBlocks.userId, userId))
  return !!b
}

// ── 플레이어 쪽 ─────────────────────────────────────────
export async function lifePanel(ownerId: string, lifeId: string) {
  const ctx = await lifeWorld(lifeId)
  if (!ctx || ctx.life.userId !== ownerId) return null
  const people = await db.select({ id: wcParticipants.id, kind: wcParticipants.kind, nickname: wcParticipants.nickname, profile: wcParticipants.profile, status: wcParticipants.status, via: wcParticipants.via, lastActiveAt: wcParticipants.lastActiveAt })
    .from(wcParticipants).where(and(eq(wcParticipants.lifeId, lifeId), inArray(wcParticipants.status, ['pending', 'active'])))
  return { open: ctx.life.participantsOpen, autoAccept: ctx.life.autoAccept, kinds: joinKinds(ctx.w), people: people.map(p => ({ ...p, lastActiveAt: p.lastActiveAt.toISOString() })) }
}

export async function setLifeOptions(ownerId: string, lifeId: string, o: { open?: boolean; autoAccept?: boolean }) {
  const patch: Partial<typeof wcLives.$inferInsert> = {}
  if (o.open !== undefined) patch.participantsOpen = o.open
  if (o.autoAccept !== undefined) patch.autoAccept = o.autoAccept
  const [r] = await db.update(wcLives).set(patch).where(and(eq(wcLives.id, lifeId), eq(wcLives.userId, ownerId))).returning({ id: wcLives.id })
  return !!r
}

export async function createInvite(ownerId: string, lifeId: string, kind: string) {
  const ctx = await lifeWorld(lifeId)
  if (!ctx || ctx.life.userId !== ownerId || ctx.life.status !== 'alive') return null
  if (!joinKinds(ctx.w).some(k => k.kind === kind)) return null
  const token = randomBytes(12).toString('base64url')
  await db.insert(wcInvites).values({ token, lifeId, kind, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) })
  return { token, url: `/w/${ctx.world.slug}/join/${token}` }
}

/** 수락·거절(대기 중) · 내보내기(활동 중). 내보낸 자리의 변수는 지운다. */
export async function decide(ownerId: string, participantId: string, action: 'accept' | 'decline' | 'kick') {
  const [p] = await db.select().from(wcParticipants).where(eq(wcParticipants.id, participantId))
  if (!p) return false
  const ctx = await lifeWorld(p.lifeId)
  if (!ctx || ctx.life.userId !== ownerId) return false
  if (action === 'accept' && p.status === 'pending') {
    const role = ctx.w.roles[p.kind]
    if ((await activeCount(p.lifeId, p.kind)) > Number(role?.max ?? 1)) return false
    const ok = await enter(p.lifeId, p.id)
    if (ok) void pushToUser(p.userId, { title: ctx.world.title, body: '참여 신청이 받아들여졌어요.', url: `/w/${ctx.world.slug}/p/${p.id}`, tag: `world-join:${p.id}` }).catch(() => {})
    return ok
  }
  if (action === 'decline' && p.status === 'pending') { await db.update(wcParticipants).set({ status: 'declined' }).where(eq(wcParticipants.id, p.id)); return true }
  if (action === 'kick' && p.status === 'active') { await removeSeat(p.lifeId, p.id, p.kind, p.nickname, 'kicked'); return true }
  return false
}

async function removeSeat(lifeId: string, participantId: string, kind: string, name: string, status: 'left' | 'kicked') {
  await db.update(wcParticipants).set({ status }).where(eq(wcParticipants.id, participantId))
  for (let i = 0; i < 3; i++) {
    const [row] = await db.select().from(wcLives).where(eq(wcLives.id, lifeId))
    if (!row) return
    const life = structuredClone(row.life) as Life
    leave(life, { kind, name, id: participantId })
    const [upd] = await db.update(wcLives).set({ life, version: sql`${wcLives.version} + 1` }).where(and(eq(wcLives.id, lifeId), eq(wcLives.version, row.version))).returning({ id: wcLives.id })
    if (upd) return
  }
}

// ── 들어오는 쪽 ─────────────────────────────────────────
export async function inviteInfo(token: string) {
  const [inv] = await db.select().from(wcInvites).where(and(eq(wcInvites.token, token), gt(wcInvites.expiresAt, new Date())))
  if (!inv) return null
  const ctx = await lifeWorld(inv.lifeId)
  if (!ctx || ctx.life.status !== 'alive' || ctx.world.adult) return null
  const kind = joinKinds(ctx.w).find(k => k.kind === inv.kind)
  if (!kind) return null
  const [owner] = await db.select({ name: users.displayName }).from(users).where(eq(users.id, ctx.life.userId))
  return { world: { slug: ctx.world.slug, title: ctx.world.title, subtitle: String(ctx.w.world.subtitle ?? '') }, kind, ownerName: owner?.name ?? null, ownerId: ctx.life.userId, lifeId: inv.lifeId }
}

export type JoinResult = { ok: true; participantId: string; status: 'active' | 'pending' } | { ok: false; error: string }

async function insertSeat(userId: string, lifeId: string, kind: string, nickname: string, profile: string, via: 'invite' | 'apply' | 'auto_match'): Promise<string | null> {
  try {
    const [p] = await db.insert(wcParticipants).values({ lifeId, userId, kind, nickname, profile, via }).returning({ id: wcParticipants.id })
    return p!.id
  } catch (e) { if ((e as { code?: string }).code === '23505') return null; throw e }
}

const cleanProfile = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 120)

/** 초대 수락 — 플레이어가 링크로 이미 동의했으니 바로 들어간다. */
export async function acceptInvite(userId: string, token: string, nickname: string, profile: string): Promise<JoinResult> {
  const info = await inviteInfo(token)
  if (!info) return { ok: false, error: 'invite' }
  if (info.ownerId === userId) return { ok: false, error: 'self' }
  if (!NICK.test(nickname)) return { ok: false, error: 'nickname' }
  if ((await activeCount(info.lifeId, info.kind.kind)) >= info.kind.max) return { ok: false, error: 'full' }
  const id = await insertSeat(userId, info.lifeId, info.kind.kind, nickname, cleanProfile(profile), 'invite')
  if (!id) return { ok: false, error: 'already' }
  if (!(await enter(info.lifeId, id))) { await db.update(wcParticipants).set({ status: 'left' }).where(eq(wcParticipants.id, id)); return { ok: false, error: 'life' } }
  void pushToUser(info.ownerId, { title: info.world.title, body: `${nickname} 님이 ${info.kind.label}(으)로 들어왔어요.`, url: `/w/${info.world.slug}`, tag: `world-join:${id}` }).catch(() => {})
  return { ok: true, participantId: id, status: 'active' }
}

/** 지원·자동 매칭 — 참여자를 허용한 남의 삶 하나를 고른다. 자동 수락을 켠 삶이고 그 종류가 auto_match 면 바로, 아니면 플레이어 수락 대기. */
export async function applyTo(userId: string, slug: string, kind: string, nickname: string, profile: string): Promise<JoinResult> {
  if (!NICK.test(nickname)) return { ok: false, error: 'nickname' }
  const [world] = await db.select().from(wcWorlds).where(and(eq(wcWorlds.slug, slug), eq(wcWorlds.status, 'public'), eq(wcWorlds.adult, false)))
  if (!world?.currentVersionId) return { ok: false, error: 'world' }
  const [ver] = await db.select({ files: wcVersions.files }).from(wcVersions).where(eq(wcVersions.id, world.currentVersionId))
  await ready()
  const w = loadWorld(ver!.files, world.currentVersionId)
  const k = joinKinds(w).find(x => x.kind === kind)
  if (!k || !(k.recruit.includes('apply') || k.recruit.includes('auto_match'))) return { ok: false, error: 'kind' }
  const candidates = await db.select({ id: wcLives.id, ownerId: wcLives.userId, autoAccept: wcLives.autoAccept }).from(wcLives)
    .where(and(eq(wcLives.worldId, world.id), eq(wcLives.status, 'alive'), eq(wcLives.participantsOpen, true), ne(wcLives.userId, userId),
      sql`not exists (select 1 from ${wcInviteBlocks} b where b.user_id = ${wcLives.userId})`,
      sql`not exists (select 1 from ${wcParticipants} p where p.life_id = ${wcLives.id} and p.user_id = ${userId} and p.status in ('pending','active'))`,
      sql`(select count(*) from ${wcParticipants} p where p.life_id = ${wcLives.id} and p.kind = ${kind} and p.status in ('pending','active')) < ${k.max}`))
    .orderBy(sql`random()`).limit(20)
  // 자동으로 받을 수 있는 삶을 먼저
  const pick = (k.recruit.includes('auto_match') ? candidates.find(c => c.autoAccept) : undefined) ?? (k.recruit.includes('apply') ? candidates[0] : undefined)
  if (!pick) return { ok: false, error: 'no_life' }
  const auto = pick.autoAccept && k.recruit.includes('auto_match')
  const id = await insertSeat(userId, pick.id, kind, nickname, cleanProfile(profile), auto ? 'auto_match' : 'apply')
  if (!id) return { ok: false, error: 'already' }
  if (auto) {
    if (!(await enter(pick.id, id))) { await db.update(wcParticipants).set({ status: 'left' }).where(eq(wcParticipants.id, id)); return { ok: false, error: 'life' } }
    void pushToUser(pick.ownerId, { title: world.title, body: `${nickname} 님이 ${k.label}(으)로 들어왔어요.`, url: `/w/${world.slug}`, tag: `world-join:${id}` }).catch(() => {})
    return { ok: true, participantId: id, status: 'active' }
  }
  void pushToUser(pick.ownerId, { title: world.title, body: `${nickname} 님이 ${k.label}(으)로 참여하고 싶어 해요.`, url: `/w/${world.slug}`, tag: `world-apply:${id}` }).catch(() => {})
  return { ok: true, participantId: id, status: 'pending' }
}

export async function leaveSeat(userId: string, participantId: string) {
  const [p] = await db.select().from(wcParticipants).where(and(eq(wcParticipants.id, participantId), eq(wcParticipants.userId, userId), inArray(wcParticipants.status, ['pending', 'active'])))
  if (!p) return false
  if (p.status === 'pending') { await db.update(wcParticipants).set({ status: 'left' }).where(eq(wcParticipants.id, p.id)); return true }
  await removeSeat(p.lifeId, p.id, p.kind, p.nickname, 'left')
  return true
}

export async function setInviteBlock(userId: string, block: boolean) {
  if (block) await db.insert(wcInviteBlocks).values({ userId }).onConflictDoNothing()
  else await db.delete(wcInviteBlocks).where(eq(wcInviteBlocks.userId, userId))
}

/** 내 참여 자리들(대기·활동). */
export async function mySeats(userId: string) {
  return db.select({ id: wcParticipants.id, kind: wcParticipants.kind, nickname: wcParticipants.nickname, status: wcParticipants.status, slug: wcWorlds.slug, title: wcWorlds.title })
    .from(wcParticipants).innerJoin(wcLives, eq(wcLives.id, wcParticipants.lifeId)).innerJoin(wcWorlds, eq(wcWorlds.id, wcLives.worldId))
    .where(and(eq(wcParticipants.userId, userId), inArray(wcParticipants.status, ['pending', 'active']), eq(wcLives.status, 'alive')))
}

/** 참여자 화면에 필요한 것: 그 종류의 번들·볼 수 있는 상태·그림. */
export async function seatView(userId: string, participantId: string) {
  const [p] = await db.select().from(wcParticipants).where(and(eq(wcParticipants.id, participantId), eq(wcParticipants.userId, userId)))
  if (!p) return null
  const ctx = await lifeWorld(p.lifeId)
  if (!ctx || ctx.world.adult) return null
  const [ver] = await db.select({ bundles: wcVersions.bundles, files: wcVersions.files }).from(wcVersions).where(eq(wcVersions.id, ctx.life.versionId))
  const role = joinKinds(ctx.w).find(k => k.kind === p.kind)
  return {
    status: p.status, lifeEnded: ctx.life.status !== 'alive', world: { slug: ctx.world.slug, title: ctx.world.title }, kind: p.kind, label: role?.label ?? p.kind,
    bundle: ver?.bundles[p.kind] ?? null, state: p.status === 'active' ? viewState(ctx.w, ctx.life.life as Life, p.kind, p.id) : null,
    assets: assetUrls(ctx.world.id, ctx.life.versionId, ver?.files ?? {}),
  }
}
