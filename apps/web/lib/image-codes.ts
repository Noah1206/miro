/**
 * 12/8 다른 플랫폼 이미지 코드 — 옮겨 온 인트로·AI 답 속 코드를 그 작품의 상황 사진으로 바꾼다.
 *   크랙·에덴 {{img::코드}} · {{img::코드|https://주소}}   베이비챗 img:[코드]   루나톡 {img:7}   에덴 <<이미지>> 코드
 * 코드 찾는 순서: 사진의 코드 → 키워드 → 숫자면 몇 번째 사진(1부터). 못 찾은 코드는 글에서만 지운다.
 * 12/29 만들기 저장만 못 찾은 코드를 글에 남긴다(keepMissing) — 사진을 올리기 전 첫 저장에서 코드가 지워져, 나중에 그 코드로 사진을 올려도 이어질 자리가 없었다.
 *   남은 코드는 화면·AI 로 나가는 곳에서 dropImageCodes 로 지운다(대화방 인트로·작품 화면·말투 예시).
 */
type Img = { image: string; code?: string; keywords?: string[]; situation?: string }
const RE = /\{\{\s*img::\s*([^}|]+?)\s*(?:\|\s*(https:\/\/[^\s}]+))?\s*\}\}|img:\[\s*([^\]]+?)\s*\]|\{\s*img:\s*([^}]+?)\s*\}|<<\s*이미지\s*>>\s*([^\s<]+)/g

export function resolveImageCode(code: string, images: Img[], byFileName = false): string | null {
  const c = code.trim().toLowerCase()
  // 12/29 byFileName(만들기 저장만): 올린 사진은 파일 이름이 '상황' 칸에 들어가고 코드 칸은 '분류_상황' 이름일 때만 채워진다 — 옮겨온 {{img::smile}} 뒤에 smile.png 를 올려도 이어지지 않았다.
  //   상황 글이 코드와 같으면(밑줄·붙임표는 올릴 때처럼 띄어쓰기로) 그 사진으로 본다. AI 답 속 코드는 전처럼 코드·키워드·순번만.
  const name = (s: string) => s.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  const hit = images.find(i => i.code?.trim().toLowerCase() === c) ?? images.find(i => i.keywords?.some(k => k.trim().toLowerCase() === c))
    ?? (byFileName ? images.find(i => !!i.situation && name(i.situation) === name(c)) : undefined)
  if (hit) return hit.image
  const n = /^\d+$/.test(c) ? Number(c) : NaN
  return Number.isInteger(n) && n >= 1 && n <= images.length ? images[n - 1]!.image : null
}

/** 글에서 코드를 빼고, 찾은 사진 주소를 순서대로 돌려준다. */
export function pullImageCodes(text: string, images: Img[], keepMissing = false): { text: string; urls: string[] } {
  const urls: string[] = []
  const out = text.replace(RE, (m, a?: string, url?: string, b?: string, c?: string, d?: string) => {
    const found = url ?? resolveImageCode((a ?? b ?? c ?? d)!, images, keepMissing)
    if (found && !urls.includes(found)) urls.push(found)
    return found || !keepMissing ? '' : m
  })
  return { text: urls.length || out !== text ? out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : text, urls }
}

/** 12/29 저장된 인트로·예시 글에 남아 있는 코드(사진을 아직 안 올린 것)를 지운 글 — 보여 줄 때·AI 에게 줄 때 쓴다. 코드가 없으면 글 그대로. */
export const dropImageCodes = (text: string): string => pullImageCodes(text, []).text

if (process.argv[1]?.endsWith('image-codes.ts')) {
  const imgs = [{ image: '/a.jpg', code: 'smile' }, { image: '/b.jpg', keywords: ['울음'] }, { image: '/c.jpg' }]
  console.assert(JSON.stringify(pullImageCodes('안녕 {{img::smile}} 반가워', imgs)) === JSON.stringify({ text: '안녕  반가워', urls: ['/a.jpg'] }), 'crack')
  console.assert(pullImageCodes('img:[울음]', imgs).urls[0] === '/b.jpg', 'babe keyword')
  console.assert(pullImageCodes('{img:3}', imgs).urls[0] === '/c.jpg', 'luna index')
  console.assert(pullImageCodes('<<이미지>> smile\n대사', imgs).urls[0] === '/a.jpg', 'eden')
  console.assert(pullImageCodes('{{img::x|https://e.com/x.png}}', imgs).urls[0] === 'https://e.com/x.png', 'url')
  console.assert(pullImageCodes('그냥 글', imgs).text === '그냥 글', 'untouched')
  console.assert(JSON.stringify(pullImageCodes('안녕 {{img::none}} {{img::smile}}', imgs, true)) === JSON.stringify({ text: '안녕 {{img::none}}', urls: ['/a.jpg'] }), 'keep missing')
  console.assert(dropImageCodes('안녕 {{img::none}}') === '안녕' && dropImageCodes('img:[none]') === '', 'drop')
  console.assert(pullImageCodes('{{img::happy-face}}', [{ image: '/d.jpg', situation: 'Happy face' }], true).urls[0] === '/d.jpg' && pullImageCodes('{{img::happy-face}}', [{ image: '/d.jpg', situation: 'Happy face' }]).urls.length === 0, 'file name, save only')
  console.log('image-codes ok')
}
