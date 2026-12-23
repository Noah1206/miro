/**
 * 11/13 사용자: 언베일을 안 켜도 홈 카드에서 '나만 보는 그녀' 알몸 사진이 넘어갔다 — 일반 이름(03.jpg 등)으로 올라간 노출 사진.
 * 자동 판별(anime_rating·nudenet)로 공식 작품 사진 480장을 훑고 눈으로 확인해 노출·성행위 사진만 골랐다.
 * 12/23 성인 전용 작품의 사진도 목록·상세에 열면서 분류가 빠진 노출 사진 5장을 더했다(104장을 눈으로 확인).
 * ponytail: 파일 목록이라 새 사진은 올릴 때 `unveil-` 이름을 붙여야 한다(upload-bl-photos u1.jpg·NNu.jpg 규칙).
 */
const EXPLICIT_FILES = /\/official\/(official-m-only-me\/(03|32|33)|official-m-baby-contract\/03|official-m-others-gf\/intro\.[2456]|official-m-wall-friend\/intro(\.2)?|official-m-boarding-wife\/cover-ass-logo|official-m-oracle-mail\/sq-cover-1|official-m-massage-club\/05|official-m-baek-jiyoon\/02|official-m-yoon-seoa\/05)\.jpg(\?|$)/
/** 언베일 수위 갤러리 사진(11/4) — 올릴 때 파일 이름을 `unveil-…` 로 붙인다(upload-bl-photos u1.jpg…). 언베일을 안 켠 사람에겐 이 사진만 흐린다. */
export const isUnveilPhoto = (src: string | null | undefined) => !!src && (/\/unveil-[^/?]+(\?|$)/.test(src) || EXPLICIT_FILES.test(src))
/** 11/25: 언베일을 안 켠 사람에겐 언베일 사진 주소를 아예 보내지 않는다 — 이 자리표시(이름이 unveil- 라 기존 흐림·잠금 표시는 그대로 뜬다). */
export const VEILED_SRC = '/unveil-veiled.jpg'
export const veilSrc = <T extends string | null | undefined>(src: T, unveil: boolean): T | typeof VEILED_SRC => !unveil && isUnveilPhoto(src) ? VEILED_SRC : src

/**
 * 19 토글을 안 켠 사람에게 보낼 사진(12/23 사용자): 작품은 숨기지 않고 19 로 분류된 사진만 뺀다.
 * 표지 자체가 19(coverUnveil)면 첫 장도 빼서 다음 일반 사진이 표지가 된다. 일반 사진이 한 장도 없을 때만 자리표시.
 */
export function safePhotos(images: string[], coverUnveil?: boolean | null): string[] {
  const shown = images.filter((src, i) => !(coverUnveil && i === 0) && !isUnveilPhoto(src))
  return shown.length || !images.length ? shown : [VEILED_SRC]
}

if (process.argv[1]?.endsWith('unveil-photo.ts')) {
  const u = (f: string) => `https://x.supabase.co/storage/v1/object/public/character-images/o/official/${f}?v=1`
  console.assert(isUnveilPhoto(u('official-m-only-me/03.jpg')) && isUnveilPhoto(u('official-m-wall-friend/intro.jpg')) && isUnveilPhoto(u('official-m-others-gf/intro.5.jpg')) && isUnveilPhoto(u('official-m-x/unveil-u1.jpg')))
  const [a, b, x] = [u('official-m-x/01.jpg'), u('official-m-x/02.jpg'), u('official-m-x/unveil-u1.jpg')]
  console.assert(safePhotos([a, x, b]).join() === [a, b].join() && safePhotos([a, x, b], true).join() === b && safePhotos([a, x], true).join() === VEILED_SRC && safePhotos([]).length === 0)
  console.assert(!isUnveilPhoto(u('official-m-only-me/01.jpg')) && !isUnveilPhoto(u('official-m-only-me/30.jpg')) && !isUnveilPhoto(u('official-m-others-gf/intro.3.jpg')) && !isUnveilPhoto(null))
}
