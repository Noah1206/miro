import { currentUser } from '@/lib/auth'
import { subscribeSupport } from '@/lib/support'

export const dynamic = 'force-dynamic'

/**
 * 12/12 문의 채팅 실시간 — 로그인한 회원의 문의 창이 열어 두는 SSE. 새 답장(운영자·자동 답변)이 생기면 'new' 한 줄을 보내고,
 * 화면은 그때 대화를 다시 읽는다. 25초마다 빈 줄로 연결을 살려 둔다(터널·프록시가 조용한 연결을 끊지 않게).
 */
export async function GET(req: Request) {
  const user = await currentUser()
  if (!user) return new Response(null, { status: 401 })
  const encoder = new TextEncoder()
  let close = () => {}
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => { try { controller.enqueue(encoder.encode(text)) } catch { close() } }
      const off = subscribeSupport(user.id, () => send('data: new\n\n'))
      const beat = setInterval(() => send(': ping\n\n'), 25_000)
      close = () => { off(); clearInterval(beat); try { controller.close() } catch { /* 이미 닫힘 */ } }
      req.signal.addEventListener('abort', close)
      send(': open\n\n')
    },
    cancel() { close() },
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' } })
}
