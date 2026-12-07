/**
 * 12/8 다른 플랫폼 이미지 코드 — 옮겨 온 인트로·AI 답 속 코드를 그 작품의 상황 사진으로 바꾼다.
 *   크랙·에덴 {{img::코드}} · {{img::코드|https://주소}}   베이비챗 img:[코드]   루나톡 {img:7}   에덴 <<이미지>> 코드
 * 코드 찾는 순서: 사진의 코드 → 키워드 → 숫자면 몇 번째 사진(1부터). 못 찾은 코드는 글에서만 지운다.
 */
type Img = { image: string; code?: string; keywords?: string[] }
const RE = /\{\{\s*img::\s*([^}|]+?)\s*(?:\|\s*(https:\/\/[^\s}]+))?\s*\}\}|img:\[\s*([^\]]+?)\s*\]|\{\s*img:\s*([^}]+?)\s*\}|<<\s*이미지\s*>>\s*([^\s<]+)/g

export function resolveImageCode(code: string, images: Img[]): string | null {
  const c = code.trim().toLowerCase()
  const hit = images.find(i => i.code?.trim().toLowerCase() === c) ?? images.find(i => i.keywords?.some(k => k.trim().toLowerCase() === c))
  if (hit) return hit.image
  const n = /^\d+$/.test(c) ? Number(c) : NaN
  return Number.isInteger(n) && n >= 1 && n <= images.length ? images[n - 1]!.image : null
}

/** 글에서 코드를 빼고, 찾은 사진 주소를 순서대로 돌려준다. */
export function pullImageCodes(text: string, images: Img[]): { text: string; urls: string[] } {
  const urls: string[] = []
  const out = text.replace(RE, (_m, a?: string, url?: string, b?: string, c?: string, d?: string) => {
    const found = url ?? resolveImageCode((a ?? b ?? c ?? d)!, images)
    if (found && !urls.includes(found)) urls.push(found)
    return ''
  })
  return { text: urls.length || out !== text ? out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : text, urls }
}

if (process.argv[1]?.endsWith('image-codes.ts')) {
  const imgs = [{ image: '/a.jpg', code: 'smile' }, { image: '/b.jpg', keywords: ['울음'] }, { image: '/c.jpg' }]
  console.assert(JSON.stringify(pullImageCodes('안녕 {{img::smile}} 반가워', imgs)) === JSON.stringify({ text: '안녕  반가워', urls: ['/a.jpg'] }), 'crack')
  console.assert(pullImageCodes('img:[울음]', imgs).urls[0] === '/b.jpg', 'babe keyword')
  console.assert(pullImageCodes('{img:3}', imgs).urls[0] === '/c.jpg', 'luna index')
  console.assert(pullImageCodes('<<이미지>> smile\n대사', imgs).urls[0] === '/a.jpg', 'eden')
  console.assert(pullImageCodes('{{img::x|https://e.com/x.png}}', imgs).urls[0] === 'https://e.com/x.png', 'url')
  console.assert(pullImageCodes('그냥 글', imgs).text === '그냥 글', 'untouched')
  console.log('image-codes ok')
}
