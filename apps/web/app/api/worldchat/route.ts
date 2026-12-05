import { NextResponse } from 'next/server'
import { z } from 'zod'
import { currentUser } from '@/lib/auth'
import { historyOf, runWorldAct, runWorldTurn } from '@/lib/worldchat/server'

const Id = z.string().regex(/^[\w-]{8,80}$/)
const Body = z.discriminatedUnion('op', [
  z.object({ op: z.literal('send'), lifeId: z.string().uuid(), clientTurnId: Id, text: z.string().min(1).max(1000), chatModel: z.string().max(80).optional() }),
  z.object({ op: z.literal('act'), lifeId: z.string().uuid(), clientTurnId: Id, id: z.string().min(1).max(80), args: z.record(z.unknown()).default({}) }),
  z.object({ op: z.literal('history'), lifeId: z.string().uuid(), n: z.number().int().min(1).max(100).default(30) }),
])

/** 월드챗 iframe SDK 의 서버 쪽 — send(채팅 턴) · act(화면 조작) · history. */
export async function POST(req: Request) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 })
  const b = parsed.data
  const headers = { 'cache-control': 'no-store' }
  if (b.op === 'history') {
    const turns = await historyOf(user.id, b.lifeId, b.n)
    return turns ? NextResponse.json({ turns }, { headers }) : NextResponse.json({ error: 'life' }, { status: 404, headers })
  }
  const out = b.op === 'send'
    ? await runWorldTurn({ userId: user.id, lifeId: b.lifeId, clientTurnId: b.clientTurnId, text: b.text, chatModel: b.chatModel })
    : await runWorldAct({ userId: user.id, lifeId: b.lifeId, clientTurnId: b.clientTurnId, actionId: b.id, args: b.args })
  return out.ok ? NextResponse.json(out, { headers }) : NextResponse.json({ error: out.error }, { status: out.status, headers })
}
