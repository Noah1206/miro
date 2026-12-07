import { NextResponse } from 'next/server'
import { z } from 'zod'
import { currentUser } from '@/lib/auth'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { historyOf, joinShared, runWorldAct, runWorldTurn, syncSeat } from '@/lib/worldchat/server'
import { acceptInvite, applyTo, createInvite, decide, joinPool, leaveSeat, lifePanel, placeFromPool, setInviteBlock, setLifeOptions } from '@/lib/worldchat/participants'

const Id = z.string().regex(/^[\w-]{8,80}$/)
const Uuid = z.string().uuid()
// 자리: 플레이어는 lifeId, 참여자는 participantId
const Seat = { lifeId: Uuid.optional(), participantId: Uuid.optional() }
const Nick = z.string().min(1).max(20)
const Body = z.discriminatedUnion('op', [
  z.object({ op: z.literal('send'), ...Seat, clientTurnId: Id, text: z.string().min(1).max(1000), chatModel: z.string().max(80).optional() }),
  z.object({ op: z.literal('act'), ...Seat, clientTurnId: Id, id: z.string().min(1).max(80), args: z.record(z.string(), z.unknown()).default({}) }),
  z.object({ op: z.literal('history'), ...Seat, n: z.number().int().min(1).max(100).default(30) }),
  z.object({ op: z.literal('sync'), ...Seat, after: Uuid.optional() }),
  // 참여자 관리(플레이어)
  z.object({ op: z.literal('panel'), lifeId: Uuid }),
  z.object({ op: z.literal('options'), lifeId: Uuid, open: z.boolean().optional(), autoAccept: z.boolean().optional() }),
  z.object({ op: z.literal('invite'), lifeId: Uuid, kind: z.string().max(40) }),
  z.object({ op: z.literal('decide'), participantId: Uuid, action: z.enum(['accept', 'decline', 'kick']) }),
  // 들어오는 쪽
  z.object({ op: z.literal('join'), token: z.string().regex(/^[\w-]{10,40}$/), nickname: Nick, profile: z.string().max(200).default('') }),
  z.object({ op: z.literal('apply'), slug: z.string().regex(/^[a-z0-9-]{3,40}$/), kind: z.string().max(40), nickname: Nick, profile: z.string().max(200).default('') }),
  z.object({ op: z.literal('leave'), participantId: Uuid }),
  z.object({ op: z.literal('pickJoin'), token: z.string().regex(/^[\w-]{10,40}$/), nickname: Nick, profile: z.string().max(200).default('') }),
  z.object({ op: z.literal('place'), slug: z.string().regex(/^[a-z0-9-]{3,40}$/), kind: z.string().max(40) }),
  z.object({ op: z.literal('block'), block: z.boolean() }),
  z.object({ op: z.literal('sharedJoin'), slug: z.string().regex(/^[a-z0-9-]{3,40}$/), nickname: Nick }),
])

/** 월드챗 iframe SDK·참여자의 서버 쪽. */
export async function POST(req: Request) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 })
  const b = parsed.data
  const headers = { 'cache-control': 'no-store' }
  const json = (v: unknown, status = 200) => NextResponse.json(v, { status, headers })
  const seat = 'lifeId' in b || 'participantId' in b ? { lifeId: (b as { lifeId?: string }).lifeId, participantId: (b as { participantId?: string }).participantId } : {}

  switch (b.op) {
    case 'history': { const turns = await historyOf(user.id, seat, b.n); return turns ? json({ turns }) : json({ error: 'life' }, 404) }
    case 'sync': { const out = await syncSeat(user.id, seat, b.after); return out ? json(out) : json({ error: 'life' }, 404) }
    case 'send': case 'act': {
      const out = b.op === 'send'
        ? await runWorldTurn({ userId: user.id, ...seat, clientTurnId: b.clientTurnId, text: b.text, chatModel: b.chatModel })
        : await runWorldAct({ userId: user.id, ...seat, clientTurnId: b.clientTurnId, actionId: b.id, args: b.args })
      return out.ok ? json(out) : json({ error: out.error }, out.status)
    }
    case 'panel': { const p = await lifePanel(user.id, b.lifeId); return p ? json(p) : json({ error: 'life' }, 404) }
    case 'options': return (await setLifeOptions(user.id, b.lifeId, b)) ? json({ ok: true }) : json({ error: 'life' }, 404)
    case 'invite': {
      if (!(await takeUserQuota(user.id, 'worldchat_invite', [{ ms: 3_600_000, max: 20 }]))) return json({ error: 'rate_limited' }, 429)
      const inv = await createInvite(user.id, b.lifeId, b.kind); return inv ? json(inv) : json({ error: 'invite' }, 400)
    }
    case 'decide': return (await decide(user.id, b.participantId, b.action)) ? json({ ok: true }) : json({ error: 'decide' }, 400)
    case 'join': { const r = await acceptInvite(user.id, b.token, b.nickname.trim(), b.profile); return json(r, r.ok ? 200 : 400) }
    case 'apply': {
      if (!(await takeUserQuota(user.id, 'worldchat_apply', [{ ms: 3_600_000, max: 10 }]))) return json({ error: 'rate_limited' }, 429)
      const r = await applyTo(user.id, b.slug, b.kind, b.nickname.trim(), b.profile); return json(r, r.ok ? 200 : 400)
    }
    case 'leave': return (await leaveSeat(user.id, b.participantId)) ? json({ ok: true }) : json({ error: 'leave' }, 400)
    case 'block': await setInviteBlock(user.id, b.block); return json({ ok: true })
    case 'sharedJoin': { const r = await joinShared(user.id, b.slug, b.nickname.trim()); return json(r, r.ok ? 200 : 400) }
    case 'pickJoin': { const r = await joinPool(user.id, b.token, b.nickname.trim(), b.profile); return json(r, r.ok ? 200 : 400) }
    case 'place': { const r = await placeFromPool(user.id, b.slug, b.kind); return json(r, r.ok ? 200 : 400) }
  }
}
