import { extname } from 'node:path'
import { readMedia } from '@/lib/storage/media'
import { SITE_BUCKET, SITE_HOST, SITE_ID, SITE_TYPES, resolveSiteFile } from '@/lib/work-site'

/**
 * 12/8 작품 기록관 사이트 파일 — w-<id>.miroapp.app/<경로> 를 next.config 가 여기로 돌린다(그 하위 주소로 온 요청만 내보낸다).
 * CSP sandbox(allow-same-origin 없음): 제작자 스크립트는 이름 없는 출처에서 돈다 — 쿠키·저장소·미로 화면에 닿지 못한다.
 * 그래서 같은 주소의 모듈 스크립트·글꼴·fetch 도 교차 출처가 되므로 CORS 를 연다(공개 파일이다). 미로 화면 안(iframe)에서만 열리게 frame-ancestors.
 */
const SANDBOX = [
  'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-pointer-lock allow-presentation',
  "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'",
  `frame-ancestors https://miroapp.app https://www.miroapp.app${process.env.NODE_ENV === 'production' ? '' : ' http://localhost:*'}`,
].join('; ')
const HEADERS = { 'content-security-policy': SANDBOX, 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'public, max-age=31536000, immutable' }

// 12/25 Next 가 이미 푼 경로를 한 번 더 푸는 것은 예전 그대로 두되, '%' 가 든 이름에서 실패해 서버 오류가 나지 않게 — 못 풀면 받은 그대로 쓴다.
const plain = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

export async function GET(req: Request, { params }: { params: Promise<{ id: string; path?: string[] }> }) {
  const { id, path } = await params
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(':')[0]!
  const local = process.env.NODE_ENV !== 'production'
  if (!SITE_ID.test(id) || (!local && SITE_HOST.exec(host)?.[1] !== id)) return new Response(null, { status: 404 })
  const name = await resolveSiteFile(id, (path ?? []).map(plain).join('/'))
  const bytes = name ? await readMedia(SITE_BUCKET, `${id}/${name}`) : null
  const type = name ? SITE_TYPES[extname(name).toLowerCase()] : null
  if (!bytes || !type) return new Response('not found', { status: 404, headers: { 'cache-control': 'public, max-age=60' } })
  // 음악·영상은 바이트 범위(206) — Safari 는 범위 응답으로만 재생한다.
  const range = /^(audio|video)\//.test(type) ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') : null
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2])), end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1
    if (start > end || start >= bytes.length) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${bytes.length}` } })
    return new Response(new Uint8Array(bytes.subarray(start, end + 1)), { status: 206, headers: { ...HEADERS, 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${bytes.length}`, 'content-length': String(end - start + 1) } })
  }
  return new Response(new Uint8Array(bytes), { headers: { ...HEADERS, 'content-type': type, 'content-length': String(bytes.length), ...(/^(audio|video)\//.test(type) ? { 'accept-ranges': 'bytes' } : {}) } })
}
