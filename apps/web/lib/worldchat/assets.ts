// 월드 그림 — 올릴 때 버전마다 서버 디스크(공개 미디어)에 쓰고, 화면·AI 는 assets/ 아래 이름으로 부른다.
import { createHmac } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import { PUBLIC_BUCKET, publicMediaUrl, writeMedia } from '@/lib/storage/media'

export const ASSET_LIMITS = { fileBytes: 3 * 1024 * 1024, totalBytes: 40 * 1024 * 1024, files: 200 }
const IMAGE = /\.(png|jpe?g|webp|gif)$/i

/** 확장자만 믿지 않는다 — 앞 바이트가 실제 그림 형식인지(그림인 척한 HTML·SVG 를 공개 주소로 내보내지 않게). */
export function isImage(path: string, b: Uint8Array): boolean {
  if (!IMAGE.test(path) || b.length < 12) return false
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
  const jpg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  const gif = b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46
  const webp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  return png || jpg || gif || webp
}

// assets/unveil/ 그림은 파일 이름을 unveil- 로 — 미디어 경로가 이 이름을 보고 언베일 회원에게만 내보낸다(lib/unveil-photo).
const mediaName = (worldId: string, versionId: string, path: string) => {
  const p = path.startsWith('assets/unveil/') ? path.replace(/^assets\/unveil\/(.*\/)?([^/]+)$/, (_, dir, f) => `assets/unveil/${dir ?? ''}unveil-${f}`) : path
  return `worldchat/${worldId}/${versionId}/${p}`
}
/** 미디어 경로(app/media/character-images)가 받는 서버 열쇠 — 같은 식이어야 한다. iframe 은 불투명 출처라 쿠키가 안 가서, 허락된 사람에게 주는 주소에 열쇠를 붙인다. */
const mediaKey = (name: string) => { const secret = process.env.CRON_SECRET || process.env.MIRO_PII_KEY; return secret ? createHmac('sha256', secret).update(`media:${name}`).digest('hex').slice(0, 32) : null }

/** 버전의 그림 주소표: 'pharmacy.png' → '/media/character-images/worldchat/…/assets/pharmacy.png'. 내용 '' 인 assets/ 경로가 그림이다. */
export function assetUrls(worldId: string, versionId: string, files: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const p of Object.keys(files)) if (p.startsWith('assets/') && IMAGE.test(p) && files[p] === '') {
    const name = mediaName(worldId, versionId, p), k = p.startsWith('assets/unveil/') ? mediaKey(name) : null
    out[p.slice('assets/'.length)] = publicMediaUrl(name) + (k ? `?k=${k}` : '')
  }
  return out
}

export async function saveAssets(worldId: string, versionId: string, assets: Record<string, Uint8Array>) {
  for (const [p, bytes] of Object.entries(assets)) await writeMedia(PUBLIC_BUCKET, mediaName(worldId, versionId, p), bytes)
}

/** zip 풀기(외부 라이브러리 없이). 저장(0)·deflate(8)만. 압축 폭탄은 선언 크기·실제 출력 상한으로 막는다. */
export function unzip(buf: Buffer, maxTotal = 60 * 1024 * 1024): Record<string, Buffer> {
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) throw new Error('zip 이 아님')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16), total = 0
  const out: Record<string, Buffer> = {}
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip 목차가 깨짐')
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24)
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8')
    p += 46 + nlen + xlen + clen
    if (name.endsWith('/') || name.startsWith('__MACOSX/')) continue
    total += usize
    if (total > maxTotal) throw new Error('압축을 푼 크기가 너무 큼')
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const data = buf.subarray(start, start + csize)
    if (method === 0) out[name] = Buffer.from(data)
    else if (method === 8) out[name] = inflateRawSync(data, { maxOutputLength: Math.max(usize, 1) })
    else throw new Error(`${name}: 지원하지 않는 압축 방식`)
  }
  return out
}
