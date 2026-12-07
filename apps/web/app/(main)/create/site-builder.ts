'use server'
import { requireUser } from '@/lib/auth'
import { msg } from '@/lib/i18n'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { isUnveilPhoto } from '@/lib/unveil-photo'
import { siteUrl, writeSite } from '@/lib/work-site'

/**
 * 12/8 사용자: 만들기 페이지에서 웹사이트를 바로 만든다 — 지금 폼의 '공개되는' 칸(이름·한 줄 소개·첫 장면·인트로·인물·사진·기록 문서·음악)으로
 * 기록보관소형 정적 사이트를 만들어 w-<id>.miroapp.app 에 올린다. 숨은 칸(상세 설정·세계관·규칙)과 언베일 사진은 넣지 않는다. 하루 20번.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const abs = (u: string) => (u.startsWith('/') ? `https://miroapp.app${u}` : u)
const json = <T,>(v: string | undefined, d: T): T => { try { return v ? JSON.parse(v) as T : d } catch { return d } }

export async function buildArchiveSite(entries: Array<[string, string]>): Promise<{ id: string; url: string } | { error: string }> {
  const user = await requireUser()
  if (!(await takeUserQuota(user.id, 'archive_site', [{ ms: 86_400_000, max: 20 }]))) return { error: msg('오늘은 사이트를 더 만들 수 없어요.') }
  const f = new Map<string, string>(), all = (k: string) => entries.filter(([key]) => key === k).map(([, v]) => v)
  for (const [k, v] of entries) if (!f.has(k)) f.set(k, v)
  const name = (f.get('name') ?? '').trim() || '이름 없는 작품', tagline = (f.get('title') ?? '').trim(), opening = (f.get('startingContext') ?? '').trim()
  const intro = json<Array<{ role: string; text: string }>>(f.get('introDialogue'), []).slice(0, 12)
  const ok = (u: unknown): u is string => typeof u === 'string' && (u.startsWith('/media/character-images/') || u.startsWith('https://')) && !isUnveilPhoto(u)
  const images = all('keptImages').filter(ok)
  const photos = json<Array<{ image: string; situation?: string; adult?: boolean; hidden?: boolean; outfit?: string }>>(f.get('situationImages'), []).filter(p => ok(p.image) && !p.adult && !p.hidden && p.outfit !== 'bare').slice(0, 48)
  const castPhotos = json<Record<string, string>>(f.get('ensemblePhotos'), {})
  const cast = Object.keys(json<Record<string, string>>(f.get('ensembleVoices'), {})).filter(Boolean)
  const docs = json<Array<{ title: string; body: string; image?: string; spoiler?: boolean }>>(f.get('archive'), []).slice(0, 20)
  const bgm = json<Array<{ url: string; name?: string; situation?: string }>>(f.get('bgm'), []).filter(b => typeof b.url === 'string').slice(0, 20)
  const cover = images[0] ? abs(images[0]) : photos[0] ? abs(photos[0].image) : ''
  const nav = [opening || intro.length ? ['story', '이야기'] : null, cast.length ? ['people', '인물'] : null, photos.length ? ['gallery', '갤러리'] : null, docs.length ? ['docs', '기록'] : null, bgm.length ? ['music', '음악'] : null].filter(Boolean) as string[][]
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)} · 기록보관소</title>
<style>:root{--bg:#0d0d10;--fg:#f2f0f5;--muted:#a9a4b4;--line:#26242c;--accent:#b49cff}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif;line-height:1.7}
header{position:relative;min-height:62vh;display:flex;align-items:flex-end;padding:40px 6vw;background:#000 ${cover ? `url("${esc(cover)}") center 25%/cover` : ''}}header::after{content:"";position:absolute;inset:0;background:linear-gradient(to top,var(--bg),rgba(0,0,0,.25) 60%,rgba(0,0,0,.4))}
header div{position:relative;z-index:1}h1{font-size:clamp(32px,6vw,64px);margin:0;letter-spacing:-.02em}header p{color:var(--muted);font-size:18px;margin:8px 0 0}
nav{position:sticky;top:0;z-index:5;display:flex;gap:6px;overflow-x:auto;padding:12px 6vw;background:rgba(13,13,16,.9);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}nav a{flex:none;color:var(--fg);text-decoration:none;padding:6px 14px;border-radius:999px;background:#1b1a20;font-size:14px}
section{padding:48px 6vw;max-width:1100px;margin:0 auto}h2{font-size:13px;letter-spacing:.18em;color:var(--accent);text-transform:uppercase;margin:0 0 18px}.lede{white-space:pre-wrap;color:var(--muted);font-size:17px}
.line{white-space:pre-wrap;margin:10px 0}.line.c{color:var(--fg);font-weight:600}.line.n{color:var(--muted);font-style:italic}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}.card{border-radius:14px;overflow:hidden;background:#17161b;border:1px solid var(--line)}.card img{width:100%;aspect-ratio:3/4;object-fit:cover;display:block}.card b{display:block;padding:10px 12px}
.gal{columns:3 220px;gap:10px}.gal img{width:100%;border-radius:10px;margin:0 0 10px;display:block;cursor:zoom-in}.doc{border:1px solid var(--line);border-radius:14px;padding:18px;margin:0 0 12px;background:#141318}.doc h3{margin:0 0 8px}.doc p{white-space:pre-wrap;color:var(--muted);margin:0}.doc img{max-width:100%;border-radius:10px;margin:10px 0}
audio{width:100%}.track{margin:0 0 14px}.track b{display:block;margin:0 0 6px}footer{padding:40px 6vw;color:var(--muted);font-size:13px;text-align:center}
#lb{position:fixed;inset:0;background:rgba(0,0,0,.92);display:none;align-items:center;justify-content:center;z-index:9}#lb img{max-width:94vw;max-height:92vh}</style></head><body>
<header><div><h1>${esc(name)}</h1>${tagline ? `<p>${esc(tagline)}</p>` : ''}</div></header>
${nav.length ? `<nav>${nav.map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}</nav>` : ''}
${opening || intro.length ? `<section id="story"><h2>Story</h2>${opening ? `<p class="lede">${esc(opening)}</p>` : ''}${intro.map(l => `<p class="line ${l.role === 'character' ? 'c' : 'n'}">${esc(l.text)}</p>`).join('')}</section>` : ''}
${cast.length ? `<section id="people"><h2>Characters</h2><div class="grid">${[name, ...cast].map(n => { const ph = n === name ? images[0] : castPhotos[n]; return `<div class="card">${ph && ok(ph) ? `<img src="${esc(abs(ph))}" alt="">` : ''}<b>${esc(n)}</b></div>` }).join('')}</div></section>` : ''}
${photos.length ? `<section id="gallery"><h2>Gallery</h2><div class="gal">${photos.map(p => `<img src="${esc(abs(p.image))}" alt="${esc(p.situation ?? '')}" loading="lazy">`).join('')}</div></section>` : ''}
${docs.length ? `<section id="docs"><h2>Archive</h2>${docs.map(d => d.spoiler ? `<details class="doc"><summary><b>${esc(d.title)}</b> · 스포일러</summary>${d.image && ok(d.image) ? `<img src="${esc(abs(d.image))}" alt="">` : ''}<p>${esc(d.body)}</p></details>` : `<div class="doc"><h3>${esc(d.title)}</h3>${d.image && ok(d.image) ? `<img src="${esc(abs(d.image))}" alt="">` : ''}<p>${esc(d.body)}</p></div>`).join('')}</section>` : ''}
${bgm.length ? `<section id="music"><h2>Music</h2>${bgm.map((b, i) => `<div class="track"><b>${esc(b.name || `Theme ${i + 1}`)}${b.situation ? ` · ${esc(b.situation)}` : ''}</b><audio controls preload="none" src="${esc(abs(b.url))}"></audio></div>`).join('')}</section>` : ''}
<footer>${esc(name)} · MIRO</footer><div id="lb" onclick="this.style.display='none'"><img alt=""></div>
<script>document.querySelectorAll('.gal img').forEach(function(i){i.onclick=function(){var l=document.getElementById('lb');l.firstElementChild.src=i.src;l.style.display='flex'}})</script></body></html>`
  const id = await writeSite(new Map([['index.html', new TextEncoder().encode(html)]]), user.id)
  return { id, url: siteUrl(id) }
}
