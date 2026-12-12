import { randomUUID } from 'node:crypto'
import { cookies } from 'next/headers'
import { currentUser } from '@/lib/auth'
import { track } from '@/lib/analytics/track'
import { deviceOf, leavePresence, livePresence, presenceOf, touchPresence } from '@/lib/presence'

const clean = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 ? v.slice(0, max) : null
const USER_RECHECK_MS = 5 * 60_000
/** 11/24 첫 방문 출처(가입에 붙인다) — 30일, 처음 한 번만. 콜백이 signup 이벤트에 넣는다. */
const FIRST_SRC_COOKIE = 'miro_src'
/** 12/12 방문자 분석 — 자동 프로그램의 방문은 남기지 않는다. */
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|wget|python|axios|node-fetch/i
/** User-Agent 에서 브라우저·운영체제 이름만 — UA 문자열 자체는 남기지 않는다. 앱 안 브라우저를 먼저 본다(UA 에 Chrome·Safari 가 같이 들어 있다). */
const BROWSERS: [RegExp, string][] = [[/KAKAOTALK/i, 'KakaoTalk'], [/NAVER\(/i, 'Naver'], [/Instagram|FBAN|FBAV/i, 'Instagram·Facebook'], [/Edg(e|A|iOS)?\//, 'Edge'], [/OPR\/|Opera/, 'Opera'],
  [/SamsungBrowser/, 'Samsung'], [/Whale/, 'Whale'], [/Firefox|FxiOS/, 'Firefox'], [/CriOS|Chrome/, 'Chrome'], [/Safari/, 'Safari']]
const SYSTEMS: [RegExp, string][] = [[/iPhone|iPad|iPod/, 'iOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Mac OS X/, 'macOS'], [/Linux/, 'Linux']]
const nameOf = (ua: string, table: [RegExp, string][]) => table.find(([re]) => re.test(ua))?.[1] ?? '기타'

/**
 * 화면이 45초마다 보내는 '아직 보고 있어요' 신호(11/13). 익명 ID 쿠키(홈 방문 집계와 같은 것)로 사람을 구분한다.
 * 11/18: 주소가 바뀐 신호만 page_viewed 로 남긴다(같은 화면 새로고침·45초 신호는 안 남김), 탭을 닫으면 { leave: true }.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { path?: unknown; src?: unknown; ref?: unknown; camp?: unknown; term?: unknown; w?: unknown; leave?: unknown } | null
  const jar = await cookies()
  let id = jar.get('miro_anon')?.value
  const ua = req.headers.get('user-agent') ?? ''
  if (BOT.test(ua)) return new Response(null, { status: 204 })
  if (body?.leave === true) {
    // 12/12 나감 신호도 남긴다(한 번만) — 마지막 화면에 머문 시간을 재는 데 쓴다.
    const cur = id ? presenceOf(id) : undefined
    if (id && cur && !cur.leftAt) { void track(cur.userId ?? null, 'page_left', { anonId: id, path: cur.path }); leavePresence(id) }
    return new Response(null, { status: 204 })
  }
  // 주소만 — 쿼리(쿠폰 코드 등)는 받지 않는다. 분석 이벤트 칸 상한(80자)에 맞춘다.
  const path = clean(body?.path, 80)?.split('?')[0]
  if (!path || !path.startsWith('/')) return new Response(null, { status: 204 })
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) {
    id = randomUUID()
    jar.set('miro_anon', id, { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 365 * 86400 })
  }
  const src = clean(body?.src, 20), ref = clean(body?.ref, 60)
  // 광고·외부 링크로 처음 들어온 순간만 남긴다(이미 있으면 덮지 않음 = 첫 방문 기준).
  if ((src || ref) && !jar.get(FIRST_SRC_COOKIE)) {
    const first = { s: src && /^[a-z0-9_-]+$/i.test(src) ? src.toLowerCase() : undefined, r: ref ?? undefined, c: clean(body?.camp, 40) ?? undefined, k: clean(body?.term, 60) ?? undefined }
    jar.set(FIRST_SRC_COOKIE, JSON.stringify(first), { httpOnly: true, sameSite: 'lax', secure: true, path: '/', maxAge: 30 * 86400 })
  }
  const device = deviceOf(ua || null)
  const cur = presenceOf(id)
  const moved = !cur || !!cur.leftAt || cur.path !== path
  // 누구인지는 화면을 옮길 때나 5분에 한 번만 확인한다 — 45초 신호마다 DB 를 읽지 않는다.
  if (moved || Date.now() - cur.checkedAt > USER_RECHECK_MS) {
    const user = await currentUser().catch(() => null)
    touchPresence(id, { path, src: src && /^[a-z0-9_-]+$/i.test(src) ? src.toLowerCase() : null, ref, userId: user?.id ?? null, device, checked: true })
  } else touchPresence(id, { path, device })
  // 12/12 방문자 분석: 어디서 왔는지(utm_source·referrer 호스트)·브라우저·운영체제·화면 폭도 같이 남긴다. IP·UA 원문은 남기지 않는다.
  const w = typeof body?.w === 'number' && body.w > 0 && body.w < 10000 ? Math.round(body.w) : null
  if (moved) void track(presenceOf(id)?.userId ?? null, 'page_viewed', { anonId: id, path, device, ref, src: src && /^[a-z0-9_-]+$/i.test(src) ? src.toLowerCase() : null,
    camp: clean(body?.camp, 40), browser: ua ? nameOf(ua, BROWSERS) : null, os: ua ? nameOf(ua, SYSTEMS) : null, w })
  return new Response(null, { status: 204 })
}

/** 운영자 현황 페이지가 읽는다 — CRON_SECRET 이 있어야 열린다(이 맥의 로컬 페이지가 서버에 직접 묻는다). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response(null, { status: 404 })
  return Response.json({ now: Date.now(), people: livePresence() }, { headers: { 'Cache-Control': 'no-store' } })
}
