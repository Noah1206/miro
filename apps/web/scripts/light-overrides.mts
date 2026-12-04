// 12/4 라이트 모드 2단계 — CSS 파일에 박힌 색마다 '라이트일 때만' 덮어쓰는 규칙을 만들어 파일 끝 표시 구역에 붙인다(다크 값은 그대로).
//   node scripts/light-overrides.mts <파일.css> [...]   (다시 돌리면 표시 구역만 새로 만든다)
// 규칙: 바탕·테두리의 어두운 무채색 → 아주 옅은 회청, 밝은 무채색 바탕(흰 알약) → 짙은 색, 글자 무채색은 밝기를 뒤집어 회청 계열,
//       채도 있는 밝은 글자(옅은 보라) → 짙게, 채도 있는 어두운 바탕 → 옅은 틴트. 보라 채움 위 글자·그림자 있는 글자(사진 위)·반투명 검정(그림자·가림막)은 그대로.
// ponytail: 밝기 규칙 기반이라 화면을 보고 어긋난 곳은 원래 규칙 옆에 라이트 규칙을 손으로 더한다.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const postcss = require(require.resolve('postcss', { paths: [require.resolve('next')] }))

const START = '/* @light-auto:start — scripts/light-overrides.mts 가 만든 구역, 손으로 고치지 말 것 */'
const END = '/* @light-auto:end */'
const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g

type RGBA = [number, number, number, number]
function parse(c: string): RGBA | null {
  if (c.startsWith('#')) {
    let h = c.slice(1)
    if (h.length === 3 || h.length === 4) h = [...h].map(x => x + x).join('')
    if (h.length !== 6 && h.length !== 8) return null
    const n = [0, 2, 4, 6].map(i => parseInt(h.slice(i, i + 2) || 'ff', 16))
    return [n[0]!, n[1]!, n[2]!, (h.length === 8 ? n[3]! : 255) / 255]
  }
  const parts = c.replace(/rgba?\(|\)/g, '').split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3) return null
  const num = (s: string, max: number) => s.endsWith('%') ? parseFloat(s) / 100 * max : parseFloat(s)
  return [num(parts[0]!, 255), num(parts[1]!, 255), num(parts[2]!, 255), parts[3] ? num(parts[3], 1) : 1]
}
function hsl([r, g, b]: RGBA): [number, number, number] {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (mx === mn) return [0, 0, l]
  const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn)
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
const out = (h: number, s: number, l: number, a: number) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(Math.max(0, Math.min(1, l)) * 1000) / 10}%${a < 1 ? ` / ${Math.round(a * 100) / 100}` : ''})`

type Kind = 'text' | 'bg' | 'line' | 'shadow'
function map(c: string, kind: Kind): string {
  const v = parse(c); if (!v) return c
  const [h, s, l] = hsl(v), a = v[3]
  const neutral = s < .14 || (l < .08 || l > .97)
  if (kind === 'shadow') return v[0] + v[1] + v[2] < 60 ? c : out(215, .2, .6, Math.min(a, .25))   // 그림자: 검정은 그대로
  if (neutral && a < 1 && l < .1) return c                                                         // 반투명 검정 = 가림막·그림자
  if (neutral) {
    if (kind === 'text') return out(215, .18, l > .5 ? .1 + (1 - l) * .9 : .92 - l * .4, a)          // 흰 글자 → #18181b 근처, 짙은 글자(흰 알약 위) → 옅게
    if (kind === 'line') return out(214, .3, 1 - l * .4, a)
    if (l <= .35) return out(210, .35, 1 - l * .3, a)                                                // 어두운 면 → 아주 옅은 회청
    if (l <= .6) return out(214, .25, 1 - l * .55, a)
    return out(222, .12, .1 + (1 - l) * .6, a)                                                       // 흰 알약 → 짙게
  }
  if (kind === 'text') return l > .6 ? out(h, Math.min(s, .7), .42, a) : c
  if (kind === 'line') return l < .3 ? out(h, Math.min(s, .5), .88, a) : c
  if (l < .25) return out(h, Math.min(s, .6), .95, a)                                                // 짙은 틴트 면 → 옅은 틴트
  return c                                                                                           // 보라 채움 등은 그대로
}
const kindOf = (prop: string): Kind | null =>
  /^(color|fill|stroke|caret-color|-webkit-text-fill-color|text-decoration-color|accent-color)$/.test(prop) ? 'text'
  : /^(background|background-color|background-image)$/.test(prop) ? 'bg'
  : /^(border|border-(top|right|bottom|left|color|top-color|right-color|bottom-color|left-color|block|inline|block-start|block-end|inline-start|inline-end)|outline|outline-color|column-rule|scrollbar-color)$/.test(prop) ? 'line'
  : /^(box-shadow|text-shadow|filter|drop-shadow)$/.test(prop) ? 'shadow' : null

// :where() 로 감싸 우선순위를 더하지 않는다 — 원래 규칙끼리의 순서(.tab 보다 .tab[aria-current] 가 이김)가 라이트에서도 그대로.
const PREFIX_GLOBAL = ":where(html[data-theme='light']:has([data-light]))"
function prefix(sel: string, module: boolean): string | null {
  const parts = sel.split(/,(?![^(]*\))/).map(p => p.trim())
  const res: string[] = []
  for (const p of parts) {
    if (/data-theme/.test(p) || /^:root/.test(p)) return null
    if (/data-chat-theme=(?!['"]?miro['"\]])/.test(p)) return null   // 사용자가 고른 채팅 스킨(DM·톡…)은 제 디자인 그대로, 기본 스킨 'miro' 만 바꾼다
    if (/^html\b/.test(p)) { res.push(p.replace(/^html/, "html:where([data-theme='light']:has([data-light]))")); continue }
    if (/^:global\(html\b/.test(p)) return null
    res.push(module ? `:global(${PREFIX_GLOBAL}) ${p}` : `${PREFIX_GLOBAL} ${p}`)
  }
  return res.join(',\n')
}

for (const file of process.argv.slice(2)) {
  const src = readFileSync(file, 'utf8')
  const base = src.includes(START) ? src.slice(0, src.indexOf(START)).trimEnd() + '\n' : src
  const module = file.endsWith('.module.css')
  const root = postcss.parse(base)
  const gen = postcss.root()
  let count = 0
  root.walkRules((rule: any) => {
    if (rule.parent?.type === 'atrule' && /keyframes/.test(rule.parent.name)) return
    const decls = rule.nodes.filter((n: any) => n.type === 'decl')
    const hasShadowText = decls.some((d: any) => d.prop === 'text-shadow' && d.value !== 'none')
    const bgDecls = decls.filter((d: any) => kindOf(d.prop) === 'bg')
    // 채움이 채도 있는 색·그림·보라 토큰이면 그 위 글자는 그대로(흰 글자 유지).
    const filledBg = bgDecls.some((d: any) => /url\(|gradient|--color-accent|lavender-[4-9]|--color-danger-strong/.test(d.value)
      || (d.value.match(COLOR) ?? []).some((c: string) => { const v = parse(c); if (!v) return false; const [, s, l] = hsl(v); return s >= .14 && l >= .25 && l <= .8 && v[3] > .5 }))
    const changed: any[] = []
    for (const d of decls) {
      // 화면이 색 토큰을 어두운 값으로 다시 정한 경우(--color-bg: #1c1c1c 등)도 라이트 값으로.
      if (d.prop === '--color-bg') { changed.push(postcss.decl({ prop: d.prop, value: '#ffffff', important: d.important })); continue }
      if (d.prop === '--color-bg-rgb') { changed.push(postcss.decl({ prop: d.prop, value: '255, 255, 255', important: d.important })); continue }
      // 화면 고유 토큰(--profile-bg 등)도 이름으로 가른다.
      const tokenKind: Kind | null = !d.prop.startsWith('--') ? null : /text|muted|fg|ink|label/.test(d.prop) ? 'text' : /border|divider|line|stroke/.test(d.prop) ? 'line' : /bg|surface|control|panel|card|fill|field|chip|track/.test(d.prop) ? 'bg' : null
      const kind = tokenKind ?? kindOf(d.prop); if (!kind || !COLOR.test(d.value)) continue
      COLOR.lastIndex = 0
      if (kind === 'text' && (filledBg || hasShadowText)) continue
      const value = d.value.replace(COLOR, (c: string) => map(c, kind))
      if (value !== d.value) changed.push(postcss.decl({ prop: d.prop, value, important: d.important }))
    }
    if (!changed.length) return
    const sel = prefix(rule.selector, module); if (!sel) return
    const r = postcss.rule({ selector: sel }); changed.forEach(d => r.append(d))
    // 감싼 @media/@supports 를 그대로 다시 씌운다.
    let node: any = r, p = rule.parent
    while (p && p.type === 'atrule') { const a = postcss.atRule({ name: p.name, params: p.params }); a.append(node); node = a; p = p.parent }
    gen.append(node); count += changed.length
  })
  const css = gen.toString()
  writeFileSync(file, count ? `${base.trimEnd()}\n\n${START}\n${css}\n${END}\n` : base)
  console.log(`${file}: ${count}개 덮어씀`)
}
