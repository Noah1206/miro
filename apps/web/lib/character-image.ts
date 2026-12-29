/**
 * 캐릭터 사진 주소 계산 — 서버 화면(웹툰으로 보기)과 클라이언트 컴포넌트(components/character-visual)가 같이 쓴다.
 * 12/22: character-visual('use client')에 있어 서버 화면이 부르면 오류가 났다(웹툰으로 보기가 사진이 있는 방에서 열리지 않음) — 순수 함수라 여기로 옮김.
 */
export type ImageSize = 'avatar' | 'thumbnail' | 'card' | 'detail'

const IMAGE_WIDTHS: Record<ImageSize, readonly number[]> = {
  avatar: [96, 192],
  thumbnail: [320, 640],
  card: [320, 640, 1080],   // 12/29 사용자: 표지 화질 — 고해상도 화면의 PC 카드(약 330px)에 640 은 모자라 늘어나 흐렸다
  detail: [720, 1080],
}

const MEDIA = '/media/character-images/'
const OLD_PUBLIC = '/storage/v1/object/public/character-images/'
/**
 * 우리 사진의 서버 경로(/media/character-images/…). 11/16 사진을 Supabase Storage 에서 운영 서버 디스크로 옮겼다 —
 * 예전 Supabase 주소로 저장된 것도 같은 파일이라 여기서 새 경로로 읽는다. 우리 사진이 아니면 null.
 */
export function ownImagePath(original: string): string | null {
  if (original.startsWith(MEDIA)) return original
  try {
    const url = new URL(original)
    return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co') && url.pathname.startsWith(OLD_PUBLIC) && url.pathname.length > OLD_PUBLIC.length
      ? MEDIA + url.pathname.slice(OLD_PUBLIC.length) + url.search : null
  } catch { return null }
}

/** 화면 크기에 맞게 줄인 사진 주소들(?w=폭) — 사진 경로(app/media)가 줄인 WebP 를 주고, 주소가 사진 확장자라 Cloudflare 가 캐시한다. */
export function characterImageSources(original: string, size: ImageSize) {
  const path = ownImagePath(original)
  if (!path) return { src: original }
  const [file, query] = path.split('?') as [string, string | undefined]
  // 11/23 사진을 바꾸면 ?v= 가 바뀐다 — 줄인 주소에도 붙여야 브라우저·Cloudflare·Next 변환 캐시가 예전 사진을 주지 않는다.
  const v = new URLSearchParams(query ?? '').get('v')
  // 움직이는 썸네일(11/4, animated WebP) — 크기 변환을 거치면 첫 장만 남는다. 원본 그대로.
  if (file.endsWith('.webp')) return { src: path }
  const candidates = IMAGE_WIDTHS[size].map((width) => ({ width, url: `${file}?w=${width}${v ? `&v=${encodeURIComponent(v)}` : ''}` }))
  return {
    src: candidates[0]!.url,
    srcSet: candidates.map(({ width, url: candidate }) => `${candidate} ${width}w`).join(', '),
  }
}
