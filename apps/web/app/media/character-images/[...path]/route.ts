import { createHmac, timingSafeEqual } from 'node:crypto'
import { PUBLIC_BUCKET, mediaType, readMedia } from '@/lib/storage/media'
import { isUnveilPhoto } from '@/lib/unveil-photo'
import { currentUser } from '@/lib/auth'
import { homeUnveilEnabled } from '@/lib/home-mode'

const WIDTHS = new Set(['96', '192', '320', '640', '720', '1080'])   // components/character-visual 의 IMAGE_WIDTHS · next.config images
const PUBLIC_HEADERS = { 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' }
// 12/4 보안: 언베일 사진은 보는 사람의 브라우저만 캐시한다(private) — Cloudflare 가 캐시하면 로그인 없는 사람에게도 그대로 나간다.
const PRIVATE_HEADERS = { 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' }
/**
 * 12/4 보안: 언베일 사진(파일 이름 unveil-…·노출 사진 목록)은 주소만 알면 로그인 없이 열렸다(저장소가 공개라 이름 규칙도 공개).
 * 이제 언베일을 켠 회원(본인인증 성인)과 그 사진을 올린 사람에게만 내보낸다. 크기 변환(/_next/image)은 이 서버가 자기 자신에게 다시 묻는 길이라
 * 쿠키가 없다 — 서버만 만들 수 있는 열쇠(k)를 주소에 붙여 그 요청을 알아본다(열쇠 없는 /_next/image 직접 요청은 원본을 못 읽는다).
 * ponytail: 파일 이름으로 가린다 — 제작자가 표시(adult)만 붙인 상황 사진은 이름이 평범해 여기서 못 가린다(주소는 언베일을 켠 사람에게만 간다). 제대로 하려면 올릴 때 이름에 표시를 넣는다.
 */
const mediaKey = (name: string) => { const secret = process.env.CRON_SECRET || process.env.MIRO_PII_KEY; return secret ? createHmac('sha256', secret).update(`media:${name}`).digest('hex').slice(0, 32) : null }
const sameKey = (given: string | null, real: string | null) => !!given && !!real && given.length === real.length && timingSafeEqual(Buffer.from(given), Buffer.from(real))

/**
 * 11/16 공개 사진 — 서버 디스크에서 내보낸다. 파일은 올린 뒤 바뀌지 않으므로 1년 캐시.
 * ?w=<폭> 이면 줄인 WebP — Next 이미지 변환(/_next/image, 디스크 캐시)에 맡기고, 주소가 사진 확장자로 끝나 Cloudflare 가 캐시한다
 * (/_next/image 주소는 Cloudflare 가 캐시하지 않아 방문자마다 이 서버까지 왔다 — 처음 줄이는 데 1~3초, 그동안 카드가 검게 보였다).
 */
export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const name = (await params).path.join('/'), type = mediaType(name)
  const query = new URL(req.url).searchParams, width = query.get('w'), v = query.get('v')
  const guarded = !!type && isUnveilPhoto(`/${name}`), key = guarded ? mediaKey(name) : null
  if (guarded && !sameKey(query.get('k'), key)) {
    const user = await currentUser()
    if (!user || !(name.startsWith(`${user.id}/`) || await homeUnveilEnabled(user.id))) return new Response(null, { status: 404, headers: { 'cache-control': 'private, no-store' } })
  }
  const HEADERS = guarded ? PRIVATE_HEADERS : PUBLIC_HEADERS
  if (type && width && WIDTHS.has(width) && type !== 'image/webp' && type !== 'image/gif') {
    try {
      const qs = [v && /^\d{1,20}$/.test(v) ? `v=${v}` : '', key ? `k=${key}` : ''].filter(Boolean).join('&')   // 11/23 사진 버전 — 변환 캐시가 예전 사진을 주지 않게 · 12/4 언베일 사진은 열쇠
      const source = `/media/${PUBLIC_BUCKET}/${name.split('/').map(encodeURIComponent).join('/')}${qs ? `?${qs}` : ''}`
      const resized = await fetch(`http://127.0.0.1:${process.env.PORT ?? 3100}/_next/image?url=${encodeURIComponent(source)}&w=${width}&q=80`,
        { headers: { accept: 'image/webp' }, signal: AbortSignal.timeout(20_000) })
      const resizedType = resized.headers.get('content-type')
      if (resized.ok && resizedType?.startsWith('image/')) return new Response(resized.body, { headers: { ...HEADERS, 'content-type': resizedType } })
    } catch { /* 변환 실패 — 아래에서 원본을 준다 */ }
  }
  const bytes = type ? await readMedia(PUBLIC_BUCKET, name) : null
  if (!bytes || !type) return new Response(null, { status: 404, headers: { 'cache-control': 'public, max-age=60' } })
  // 11/19 BGM — Safari 는 음악을 바이트 범위(206)로만 재생한다.
  const range = type.startsWith('audio/') ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') : null
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, bytes.length - Number(range[2])), end = range[1] && range[2] ? Math.min(Number(range[2]), bytes.length - 1) : bytes.length - 1
    if (start > end || start >= bytes.length) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${bytes.length}` } })
    return new Response(new Uint8Array(bytes.subarray(start, end + 1)), { status: 206, headers: { ...HEADERS, 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${bytes.length}`, 'content-length': String(end - start + 1) } })
  }
  return new Response(new Uint8Array(bytes), { headers: { ...HEADERS, 'content-type': type, 'content-length': String(bytes.length), ...(type.startsWith('audio/') ? { 'accept-ranges': 'bytes' } : {}) } })
}
