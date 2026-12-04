import { NextResponse } from 'next/server'
import { isAnalyticsEvent } from '@miro/domain'
import { getAlphaSession } from '@/lib/alpha/session'
import { trackAlpha } from '@/lib/alpha/track'
import { currentMode } from '@miro/config'

/** 브라우저에서 보는 이벤트(landing_view, reality_message_seen). 알 수 없는 이름은 버린다. */
export async function POST(req: Request): Promise<Response> {
  // 12/4 보안: 알파 전용 + 본문 크기 제한 — 로그인 없이 수십 MB 를 analytics_events 에 넣을 수 있었다.
  if (currentMode() !== 'alpha') return new Response(null, { status: 404 })
  if (Number(req.headers.get('content-length') ?? 0) > 4096) return NextResponse.json({ ok: false }, { status: 413 })
  const body = (await req.json().catch(() => null)) as { event?: unknown; props?: unknown } | null
  const event = typeof body?.event === 'string' ? body.event : ''
  if (!isAnalyticsEvent(event) || !event.match(/^(landing_view|reality_message_seen|waitlist_view)$/)) {
    return NextResponse.json({ ok: false }, { status: 400 })
  }
  const session = await getAlphaSession()
  trackAlpha(session?.userId ?? null, event, typeof body?.props === 'object' && body?.props ? Object.fromEntries(Object.entries(body.props as Record<string, unknown>).slice(0, 20)) : {})
  return NextResponse.json({ ok: true })
}
