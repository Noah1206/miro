import { pushToUser } from '@/lib/push/to-user'
import { publishSupport } from '@/lib/support'

/**
 * 12/12 문의 채팅 — 관리자 콘솔이 답장을 저장한 뒤 부른다(CRON_SECRET, 이 맥 안에서만). 회원 기기로 '답장이 왔어요' 알림.
 * 알림을 허용하지 않은 회원은 홈의 말풍선 버튼 빨간 점으로만 안다.
 */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response(null, { status: 404 })
  const body = await req.json().catch(() => null) as { userId?: unknown; text?: unknown; auto?: unknown } | null
  const userId = typeof body?.userId === 'string' && /^[0-9a-f-]{36}$/i.test(body.userId) ? body.userId : null
  if (!userId) return new Response(null, { status: 400 })
  // 점검용: { auto: '질문' } 이면 알림 대신 자동 답변만 돌려 본다(운영자만 부를 수 있는 주소).
  if (typeof body?.auto === 'string') { const { autoReply } = await import('@/lib/support'); await autoReply(userId, body.auto.slice(0, 1000)); return Response.json({ auto: true }) }
  publishSupport(userId)   // 열려 있는 문의 창에는 바로
  const sent = await pushToUser(userId, { title: '미로 문의 답장이 왔어요', body: String(body?.text ?? '').slice(0, 80), url: '/home?support=1', tag: 'support' }).catch(() => null)
  return Response.json({ sent: sent?.sent ?? 0 })
}
