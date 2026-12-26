import { randomBytes } from 'node:crypto'
import { readFile, rm, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { unzipSync, zipSync } from 'fflate'
import { mediaPath, writeMedia } from '@/lib/storage/media'

/**
 * 12/8 작품 기록관 사이트 — 제작자가 직접 만든 정적 사이트(index.html 이 든 zip)를 그대로 올려 w-<id>.miroapp.app 에서 띄운다.
 * 보안: 제작자의 HTML·JS 를 남의 하위 주소에, 응답마다 CSP sandbox(allow-same-origin 없음)로 낸다 — 스크립트는 '이름 없는 출처'에서 돌아
 * 미로 쿠키·저장소에 닿지 못하고 쿠키도 못 심는다(미로 쿠키는 miroapp.app 전용). 서버 코드는 못 돌린다(정적 파일만).
 * ponytail: 파일은 맥 디스크(~/miro-media/work-sites/<id>/), 다시 올리면 새 id — 옛 폴더는 저장 때 지운다.
 */
export const SITE_BUCKET = 'work-sites'
export const SITE_ZIP_MAX = 30 * 1024 * 1024
const UNZIPPED_MAX = 200 * 1024 * 1024
const FILES_MAX = 3000
export const SITE_ID = /^[a-z0-9]{12}$/
export const SITE_HOST = /^w-([a-z0-9]{12})\.miroapp\.app$/
export const siteUrl = (id: string) => (process.env.NODE_ENV === 'production' ? `https://w-${id}.miroapp.app/` : `/work-site/${id}/`)

export const SITE_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.jsx': 'text/javascript; charset=utf-8', '.tsx': 'text/javascript; charset=utf-8', '.ts': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime',
}

/** zip 안 경로 → 사이트 안 경로. 숨김·맥 찌꺼기·바깥으로 나가는 이름은 null. */
/** zip 이름이 UTF-8 인데 UTF-8 표시 없이 저장되면(맥 zip 등) 한 바이트씩 글자로 읽혀 깨진다 — 다시 UTF-8 로 읽는다. */
function fixName(name: string): string {
  if (!/[\u0080-\u00ff]/.test(name) || /[^\u0000-\u00ff]/.test(name)) return name
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(name, c => c.charCodeAt(0))) } catch { return name }
}
function clean(rawName: string): string | null {
  const name = fixName(rawName)
  const parts = name.replace(/\\/g, '/').split('/').filter(Boolean)
  if (!parts.length || name.endsWith('/') || parts.some(p => p === '..' || p === '.' || p === '__MACOSX' || p.startsWith('.'))) return null
  return parts.join('/')
}

/** zip 을 풀어 검사만 한다(쓰지 않음). index.html 이 맨 위나 폴더 하나 아래에 있어야 한다 — 폴더째 압축한 zip 은 그 폴더를 벗긴다. */
export function readSiteZip(bytes: Uint8Array): { files: Map<string, Uint8Array> } | { error: string } {
  let total = 0, count = 0
  let raw: Record<string, Uint8Array>
  try {
    raw = unzipSync(bytes, { filter: f => { count++; total += f.originalSize; return count <= FILES_MAX && total <= UNZIPPED_MAX && !!clean(f.name) && !!SITE_TYPES[extname(f.name).toLowerCase()] } })
  } catch { return { error: 'zip 파일을 열지 못했어요.' } }
  if (count > FILES_MAX) return { error: `파일이 너무 많아요(최대 ${FILES_MAX}개).` }
  if (total > UNZIPPED_MAX) return { error: '압축을 푼 크기가 200MB를 넘어요.' }
  const files = new Map(Object.entries(raw).flatMap(([n, b]) => { const c = clean(n); return c ? [[c, b] as const] : [] }))
  if (!files.has('index.html')) {
    const tops = new Set([...files.keys()].map(k => k.split('/')[0]))
    const [top] = tops
    if (tops.size === 1 && top && files.has(`${top}/index.html`)) return { files: new Map([...files].map(([k, b]) => [k.slice(top.length + 1), b])) }
    return { error: '맨 위에 index.html 이 있는 사이트 zip 을 올려 주세요.' }
  }
  return { files }
}

/** 검사를 통과한 사이트를 새 id 로 쓴다. 주인 표시(.owner)는 저장 때 본인 확인에 쓴다. */
export async function writeSite(files: Map<string, Uint8Array>, ownerId: string): Promise<string> {
  const id = randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(12, '0').slice(0, 12)
  for (const [name, bytes] of files) await writeMedia(SITE_BUCKET, `${id}/${name}`, bytes)
  await writeMedia(SITE_BUCKET, `${id}/.owner`, new TextEncoder().encode(ownerId))
  return id
}

/** 저장할 사이트 id — 형식이 맞고 이 사람이 올린 것만. 아니면 null(칸을 비운다). */
export async function ownedSite(id: string | null | undefined, ownerId: string): Promise<string | null> {
  if (!id || !SITE_ID.test(id)) return null
  const path = mediaPath(SITE_BUCKET, `${id}/.owner`)
  const owner = path ? await readFile(path, 'utf8').catch(() => null) : null
  return owner === ownerId ? id : null
}

/** 바꾸거나 뺀 옛 사이트 폴더를 지운다. 실패해도 저장은 그대로(디스크만 남는다). */
export async function removeSite(id: string | null | undefined): Promise<void> {
  const path = id && SITE_ID.test(id) ? mediaPath(SITE_BUCKET, id) : null
  if (path) await rm(path, { recursive: true, force: true }).catch(() => {})
}

/** 사이트 안 경로 → 실제 파일 이름. 폴더면 index.html, 확장자 없으면 .html 도 본다, 없는 화면 경로는 index.html(한 페이지 앱). */
export async function resolveSiteFile(id: string, path: string): Promise<string | null> {
  const p = path.replace(/^\/+|\/+$/g, '')
  const tries = p ? (extname(p) ? [p] : [`${p}.html`, `${p}/index.html`, 'index.html']) : ['index.html']
  for (const name of tries) {
    if (name.split('/').some(s => s.startsWith('.'))) continue
    const full = mediaPath(SITE_BUCKET, `${id}/${name}`)
    if (full && await stat(full).then(s => s.isFile(), () => false)) return name
  }
  return null
}

/** 12/8 대화방 화면 zip — index.html 이 있으면 사이트 하나(sendMessage 연결 스크립트를 넣는다), 없으면 .jsx·.tsx·.html 파일 하나 = 화면 하나. */
export const UI_BRIDGE = `<script>window.miro={state:{status:null},send:function(t){parent.postMessage({miro:'send',text:String(t)},'*')},notify:function(m){parent.postMessage({miro:'toast',text:String(m)},'*')}};window.sendMessage=window.miro.send;window.showNotification=window.miro.notify;try{window.miro.state=JSON.parse(window.name)||window.miro.state}catch(e){}</script>`
export function readScreensZip(bytes: Uint8Array): { site: Map<string, Uint8Array>; title: string } | { files: Array<{ name: string; kind: 'jsx' | 'html'; code: string }>; skipped: number } | { error: string } {
  const site = readSiteZip(bytes)
  if ('files' in site) {
    const index = new TextDecoder().decode(site.files.get('index.html')!)
    const withBridge = /<head[^>]*>/i.test(index) ? index.replace(/<head[^>]*>/i, m => m + UI_BRIDGE) : UI_BRIDGE + index
    site.files.set('index.html', new TextEncoder().encode(withBridge))
    // 버튼 이름은 사이트 <title> 로(zip 파일 이름은 'screens-site' 같은 게 그대로 보였다).
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(index)?.[1]?.replace(/\s+/g, ' ').trim().slice(0, 30) ?? ''
    return { site: site.files, title }
  }
  let raw: Record<string, Uint8Array>
  // 12/19 200KB 넘는 파일은 말없이 빠졌다 — 몇 개가 빠졌는지 세어 알린다. 12/26 10만 자를 넘는 코드도 — 전에는 뒤가 말없이 잘려 화면이 깨졌다.
  let big = 0
  try { raw = unzipSync(bytes, { filter: f => { if (!clean(f.name) || !/\.(jsx|tsx|html?)$/i.test(f.name)) return false; if (f.originalSize > 200_000) { big++; return false } return true } }) } catch { return { error: 'zip 파일을 열지 못했어요.' } }
  const files = Object.entries(raw).flatMap(([n, b]) => { const c = clean(n); if (!c) return []
    const code = new TextDecoder().decode(b)
    if (code.length > 100_000) { big++; return [] }
    const base = c.split('/').pop()!.replace(/\.[^.]+$/, '')
    return [{ name: base.slice(0, 30), kind: /\.html?$/i.test(c) ? 'html' as const : 'jsx' as const, code }] }).slice(0, 10)
  return files.length ? { files, skipped: big } : { error: big ? 'zip 안의 파일이 너무 커요. 파일 하나에 10만 자(200KB)까지예요. 나눠서 올려 주세요.' : 'zip 안에 index.html 이나 .jsx·.html 파일이 없어요.' }
}

if (process.argv[1]?.endsWith('work-site.ts')) {
  const enc = (s: string) => new TextEncoder().encode(s)
  const ok = readSiteZip(zipSync({ 'site/index.html': enc('<h1>hi</h1>'), 'site/a.js': enc('1'), '__MACOSX/x': enc('') }))
  console.assert('files' in ok && ok.files.has('index.html') && ok.files.has('a.js') && ok.files.size === 2, 'strip top folder')
  console.assert('error' in readSiteZip(zipSync({ 'a.js': enc('1') })), 'needs index.html')
  console.assert('error' in readSiteZip(enc('not a zip')), 'bad zip')
  const evil = readSiteZip(zipSync({ 'index.html': enc('x'), '../evil.html': enc('x'), 'run.sh': enc('x') }))
  console.assert('files' in evil && evil.files.size === 1, 'drops traversal and unknown types')
  console.assert(clean(String.fromCharCode(...new TextEncoder().encode('전투.jsx'))) === '전투.jsx', 'utf8 name')
  const screens = readScreensZip(zipSync({ 'ok.html': enc('<b>1</b>'), 'long.html': enc('x'.repeat(100_001)) }))
  console.assert('files' in screens && screens.files.length === 1 && screens.skipped === 1, 'counts screens over 100k chars')
  console.log('work-site ok')
}
