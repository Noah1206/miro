import postcss, { type AtRule, type ChildNode, type Container, type Declaration } from 'postcss'
import { LOCKED_PARTS, normalizeLook, PART_CAN, type PartStyle, type RoomPart } from '@miro/domain'
import type { UiComponent } from '@miro/db'
import type { RoomSetup } from '@/lib/ui-screens'
import { msg } from '@/lib/i18n'
import { isOwnImageUrl } from '@/lib/storage/own-url'
import { nameOfClass, PART_CLASS, type CodeError, type RoomCode, type RoomName } from './room-names'

/**
 * 1/2 제작자가 쓴 CSS → 대화방에 걸 수 있는 CSS. 남이 쓴 코드가 다른 사람의 화면에 걸리므로 허락한 것만 지나간다.
 * - 선택자는 요소 이름(room-names)으로 시작하는 것만. 앱의 다른 화면은 부를 수 없다.
 * - 잠긴 요소(신고·나가기·19·잔액·모델 값·안내)와 그것을 담은 상자(제목줄·채팅박스·도구)는 CSS 로 내보내지 않는다 —
 *   색·테두리·둥글기·크기만 읽어 꾸미기 값(PartStyle)으로 바꾸고, 글자가 읽히는지는 room-css 가 본다.
 * - 잠긴 것 옆에 있는 작은 버튼은 옆을 덮지 못하게 크기가 정해진 속성만.
 * - 바깥 주소(url·@import·글꼴)는 안 된다. 보는 사람의 접속 정보가 그 서버로 간다.
 * 규칙에 어긋난 줄만 빼고 나머지는 살리며, 뺀 까닭을 줄 번호와 함께 돌려준다.
 */
type Kind = 'free' | 'small' | 'guard' | 'room'
const BOXES: ReadonlySet<RoomName> = new Set<RoomName>(['header', 'composer', 'tools'])
const SMALL: ReadonlySet<RoomName> = new Set<RoomName>(['title', 'bgm', 'voice', 'hint', 'narr', 'slash', 'chip', 'screens', 'suggestBtn', 'send'])
const kindOf = (n: RoomName): Kind => n === 'room' ? 'room' : BOXES.has(n) || LOCKED_PARTS.has(n as RoomPart) ? 'guard' : SMALL.has(n) ? 'small' : 'free'
const classOf = (n: RoomName) => `.${PART_CLASS[n as RoomPart] ?? n}`

class Bad extends Error { constructor(readonly text: string, readonly vars?: Record<string, string>) { super(text) } }

// ── 선택자 ──
const STATES = new Set(['hover', 'active', 'focus', 'focus-visible', 'focus-within', 'disabled', 'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type', 'empty'])
const NTH = new Set(['nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type']), BITS = new Set(['before', 'after', 'first-letter', 'first-line', 'marker', 'selection'])
const TOKEN = /\s*([>+~])\s*|(\s+)|\.([A-Za-z][\w-]*)|\[\s*(data-[a-z]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([\p{L}\p{N}_-]+))\s*)?\]|(::?)([a-z-]+)(\()?|([a-z][a-z0-9]*|\*)/uy
type Piece = { join: string; name?: RoomName; tag?: string; rest: string; /** 뒤에 아무것도 붙지 않았다 */ bare: boolean }
type Target = { text: string; name: RoomName; kind: Kind; bare: boolean }

function readSelector(raw: string, inner = false): Target {
  const s = raw.trim(), pieces: Piece[] = [{ join: '', rest: '', bare: true }]
  if (/[\\{}<]/.test(s)) throw new Bad(msg('쓸 수 없는 글자가 있어요: {what}'), { what: raw.slice(0, 40) })
  for (let i = 0; i < s.length;) {
    TOKEN.lastIndex = i
    const m = TOKEN.exec(s), now = pieces.at(-1)!
    if (!m) throw new Bad(msg('읽지 못한 선택자예요: {what}'), { what: s.slice(0, 60) })
    i = TOKEN.lastIndex
    const [, join, space, cls, attr, v1, v2, v3, colon, word, paren, tag] = m
    if (join || space) { pieces.push({ join: join ? ` ${join} ` : ' ', rest: '', bare: true }); continue }
    if (cls) {
      const name = nameOfClass.get(cls)
      if (!name) throw new Bad(msg('{name}은(는) 없는 이름이에요.'), { name: `.${cls}` })
      if (now.name || now.tag) throw new Bad(msg('이름은 한 번에 하나만 붙여 주세요: {what}'), { what: s.slice(0, 60) })
      now.name = name; continue
    }
    if (tag) { if (now.name || now.tag) throw new Bad(msg('읽지 못한 선택자예요: {what}'), { what: s.slice(0, 60) }); now.tag = tag; continue }
    now.bare = false
    if (attr) {
      const v = v1 ?? v2 ?? v3, test = v === undefined ? `[${attr}]` : `[${attr}="${v.replace(/"/g, '')}"]`
      if (now.name === 'room' && ['data-look', 'data-place', 'data-speaker', 'data-photo'].includes(attr)) { now.rest += `:has([data-room-state]${test})`; continue }
      if (now.name === 'person' && ['data-who', 'data-mood', 'data-on'].includes(attr)) { now.rest += test; continue }
      throw new Bad(msg('{what} 조건은 쓸 수 없어요.'), { what: `[${attr}]` })
    }
    if (colon === '::' || BITS.has(word!)) {
      if (word === 'placeholder' && now.name === 'composer' && !inner) { now.name = 'hint'; now.bare = true; continue }
      if (inner || paren || !BITS.has(word!)) throw new Bad(msg('{what}은(는) 쓸 수 없어요.'), { what: `::${word}` })
      now.rest += `::${word}`; continue
    }
    if (!paren) { if (!STATES.has(word!)) throw new Bad(msg('{what}은(는) 쓸 수 없어요.'), { what: `:${word}` }); now.rest += `:${word}`; continue }
    let depth = 1, end = i
    for (; end < s.length && depth; end++) depth += s[end] === '(' ? 1 : s[end] === ')' ? -1 : 0
    const arg = s.slice(i, end - 1).trim(); i = end
    if (NTH.has(word!) && /^(odd|even|[-+\dn\s]+)$/.test(arg)) { now.rest += `:${word}(${arg})`; continue }
    if ((word === 'not' || word === 'has') && !inner) {
      now.rest += `:${word}(${postcss.list.comma(arg).map(x => condition(x, now.name)).join(',')})`; continue
    }
    throw new Bad(msg('{what}은(는) 쓸 수 없어요.'), { what: `:${word}()` })
  }
  const at = pieces.map(p => !!p.name).lastIndexOf(true), last = pieces.at(-1)!
  if (at < 0) throw new Bad(msg('요소 이름으로 시작해야 해요: {what}'), { what: s.slice(0, 60) })
  const name = pieces[at]!.name!, kind = kindOf(name)
  // 이름 뒤에 태그만 이어지면 그 이름의 안쪽만 — 옆(+ ~)으로 건너가면 이름 없는 남의 요소에 닿는다.
  if (pieces.slice(at + 1).some(p => /[+~]/.test(p.join))) throw new Bad(msg('+ 와 ~ 뒤에는 요소 이름을 적어 주세요: {what}'), { what: s.slice(0, 60) })
  if (at < pieces.length - 1 && (kind === 'guard' || kind === 'room' || name === 'hint')) throw new Bad(msg('{name} 안의 것은 그 이름으로 불러 주세요.'), { name: classOf(name) })
  // 이름 없이 태그로 부르면 그 안의 신고 창(data-lock)은 비켜 간다.
  const end2 = pieces.length - 1, spare = (rest: string) => { const cut = rest.indexOf('::'); return cut < 0 ? `${rest}:not([data-lock],[data-lock] *)` : `${rest.slice(0, cut)}:not([data-lock],[data-lock] *)${rest.slice(cut)}` }
  return { text: pieces.map((p, i) => p.join + (p.name ? `{{${p.name}}}` : p.tag ?? (p.rest ? '*' : '')) + (i === end2 && !p.name && !inner ? spare(p.rest) : p.rest)).join(''), name, kind, bare: pieces.length === 1 && last.bare }
}
/** :not()·:has() 안 — 조건일 뿐 무엇을 고를지는 바꾸지 않는다. `:not([data-on])` 처럼 이름 없이 쓰면 그 요소의 조건이다. */
function condition(x: string, name: RoomName | undefined): string {
  const s = x.trim(), own = /^[[:]/.test(s) && name
  if (!own) return readSelector(s.replace(/^>\s*/, ''), true).text
  return readSelector(`.${PART_CLASS[name as RoomPart] ?? name}${s}`, true).text.replace(`{{${name}}}`, '')
}

// ── 값 ──
/** 작은 버튼에 쓸 수 있는 것 — 자리를 옮기거나 옆을 덮는 속성은 없다. */
const CALM = /^(background(-(color|image|size|position|repeat|clip))?|color|border(-(top|right|bottom|left))?(-(color|style|width))?|border(-(top|bottom)-(left|right))?-radius|box-shadow|text-shadow|font(-(size|weight|family|style|variant))?|letter-spacing|line-height|text-(align|transform|decoration)|opacity|(-webkit-)?(backdrop-)?filter|transition(-[a-z-]+)?|cursor|visibility|(min-|max-)?(width|height)|padding(-(top|right|bottom|left))?|gap|fill|stroke|white-space|content|-webkit-(background-clip|text-fill-color|text-stroke))$/
const FETCH = /(?:^|[^\w-])(image-set|-webkit-image-set|image|src|cross-fade|-webkit-cross-fade|element|-moz-element|paint|expression)\(/i
const DATA_IMAGE = /^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/i

function readValue(prop: string, raw: string, kind: Kind): string {
  const value = raw.replace(/\/\*.*?\*\//gs, ' ').replace(/\s*!important\s*$/i, '').trim()
  if (!value || /[\\{}]/.test(value) && !/^["']/.test(value)) throw new Bad(msg('읽지 못한 값이에요: {what}'), { what: `${prop}: ${raw.slice(0, 40)}` })
  if (/\\|\{\{|\}\}/.test(value)) throw new Bad(msg('쓸 수 없는 글자가 있어요: {what}'), { what: `${prop}: ${raw.slice(0, 40)}` })
  if (FETCH.test(value)) throw new Bad(msg('{what}은(는) 쓸 수 없어요.'), { what: `${FETCH.exec(value)![1]}()` })
  for (const at of value.matchAll(/url\(/gi)) {
    const arg = /^\s*(?:"([^"]*)"|'([^']*)'|([^"'()\s]+))\s*\)/.exec(value.slice(at.index + 4)), url = (arg?.[1] ?? arg?.[2] ?? arg?.[3] ?? '').trim()
    if (!isOwnImageUrl(url) && !DATA_IMAGE.test(url)) throw new Bad(msg('그림 주소는 미로에 올린 것만 쓸 수 있어요: {what}'), { what: url.slice(0, 60) })
  }
  if (prop === 'position' && !/^(static|relative|absolute)$/i.test(value)) throw new Bad(msg('position은 relative와 absolute만 쓸 수 있어요.'))
  if (prop === 'z-index' && !(/^-?\d+$/.test(value) && Number(value) >= -1 && Number(value) <= 10)) throw new Bad(msg('z-index는 -1부터 10까지예요.'))
  if (kind === 'small') {
    if (!CALM.test(prop)) throw new Bad(msg('이 버튼에는 {what}을(를) 쓸 수 없어요.'), { what: prop })
    if (/(calc|min|max|clamp|var|env)\(/i.test(value) || /\d(vw|vh|vmin|vmax|[sld]v[wh]|cq\w+|cm|mm|in|pt|pc|ch|ex|lh|rlh)\b/i.test(value)) throw new Bad(msg('이 버튼의 크기는 px로 적어 주세요: {what}'), { what: `${prop}: ${value.slice(0, 40)}` })
    for (const [, n, unit] of value.matchAll(/(-?[\d.]+(?:e[+-]?\d+)?)(px|rem|em|%)/gi)) if (Math.abs(Number(n)) * (unit === 'px' || unit === '%' ? 1 : 16) > (unit === '%' ? 100 : prop.startsWith('font') ? 32 : 64)) throw new Bad(msg('이 버튼에는 너무 큰 값이에요: {what}'), { what: `${prop}: ${value.slice(0, 40)}` })
  }
  return value
}
const COLOR_WORD: Record<string, string> = { transparent: '#00000000', white: '#ffffff', black: '#000000' }
/** 색 하나 → #rrggbb(aa). 그라데이션이나 계산하는 색은 null. */
export function hexOf(value: string): string | null {
  const v = value.trim().toLowerCase(), two = (n: number) => Math.round(Math.min(255, Math.max(0, n))).toString(16).padStart(2, '0')
  if (COLOR_WORD[v]) return COLOR_WORD[v]!
  if (/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(v)) return v.length < 6 ? '#' + [...v.slice(1)].map(c => c + c).join('') : v
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%)?)?\s*\)$/.exec(v)
  if (!m) return null
  const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1)
  return `#${two(+m[1]!)}${two(+m[2]!)}${two(+m[3]!)}${a < 1 ? two(a * 255) : ''}`
}
/** 잠긴 요소와 그 상자 — 표로 고칠 때와 같은 값으로만 바꾼다. */
function readGuard(name: RoomPart, prop: string, value: string): PartStyle {
  const can = PART_CAN[name] as readonly string[], allow = (k: string) => { if (!can.includes(k)) throw new Bad(msg('{name}에는 {what}을(를) 쓸 수 없어요.'), { name: classOf(name), what: prop }) }
  const color = (k: 'bg' | 'text' | 'border', v: string) => { allow(k); const hex = hexOf(v); if (!hex) throw new Bad(msg('{name}의 색은 #1a2b3c 처럼 색 하나로 적어 주세요.'), { name: classOf(name) }); return { [k]: hex } }
  const px = (k: 'radius' | 'size' | 'box') => { allow(k); const n = /^(\d+(?:\.\d+)?)px$/.exec(value.trim()); if (!n && value.trim() !== '0') throw new Bad(msg('{name}의 크기는 px로 적어 주세요.'), { name: classOf(name) }); return { [k]: Number(n?.[1] ?? 0) } }
  if (prop === 'background' || prop === 'background-color') return color('bg', value)
  if (prop === 'color') return color('text', value)
  if (/^border(-(top|right|bottom|left))?(-color)?$/.test(prop)) { if (/^(none|0)$/.test(value.trim())) return color('border', 'transparent'); return color('border', /(#[0-9a-f]+|rgba?\([^)]*\)|transparent|white|black)\s*$/i.exec(value)?.[1] ?? value) }
  if (prop === 'border-radius') return px('radius')
  if (prop === 'font-size') return px('size')
  if (prop === 'width' || prop === 'height') return px('box')
  if (prop === 'font-weight') { allow('weight'); return { weight: /^(bold|bolder|[6-9]00)$/.test(value.trim()) ? 'bold' : 'normal' } }
  if (prop === 'font-family') { allow('font'); return { font: /mono/i.test(value) ? 'mono' : /(?<!sans-)serif|myungjo|maru/i.test(value) ? 'serif' : 'sans' } }
  throw new Bad(msg('{name}에는 {what}을(를) 쓸 수 없어요.'), { name: classOf(name), what: prop })
}

/** 서버 화면이 방을 그릴 때 — 저장된 코드를 검사기에 통과시켜 싣는다. 검사기가 바뀌면 예전에 저장한 코드도 새 규칙으로 걸러진다. */
export function withRoomCode(setup: RoomSetup | null, list: readonly UiComponent[] | null | undefined): RoomSetup | null {
  const source = list?.find(u => u.kind === 'css')?.code
  if (!setup || !source) return setup
  const { css, style } = compileRoomCode(source)
  return { ...setup, code: { css, style } }
}

export function compileRoomCode(source: string): RoomCode & { errors: CodeError[] } {
  const errors: CodeError[] = [], parts: Partial<Record<RoomPart, PartStyle>> = {}
  let root: Container, color: string | undefined
  try { root = postcss.parse(source) } catch (e) {
    const at = e as { line?: number; reason?: string }
    return { css: '', style: {}, errors: [{ line: at.line ?? 1, text: msg('코드를 읽지 못했어요: {why}'), vars: { why: at.reason ?? '' } }] }
  }
  const attempt = (node: { source?: { start?: { line: number } } }, run: () => void) => {
    try { run() } catch (e) { if (!(e instanceof Bad)) throw e; if (errors.length < 30) errors.push({ line: node.source?.start?.line ?? 1, text: e.text, ...(e.vars ? { vars: e.vars } : {}) }) }
  }
  // 먼저 훑어 둘 것 — 움직임 이름과 거기서 바뀌는 속성, 맨 위에서 정한 변수.
  const moves = new Set<string>(), moving = new Set<string>(), vars = new Map<string, string>()
  root.walkAtRules(/^(-webkit-)?keyframes$/i, r => { if (/^[A-Za-z_][\w-]*$/.test(r.params.trim())) moves.add(r.params.trim()); r.walkDecls(d => { moving.add(d.prop.toLowerCase()) }) })
  root.walkDecls(/^--/, d => { if (!vars.has(d.prop)) vars.set(d.prop, d.value.trim()) })
  const plain = (v: string) => { for (let i = 0; i < 5 && /var\(/.test(v); i++) v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (_, k: string, or?: string) => vars.get(k) ?? or ?? ''); return v }
  const rename = (v: string) => v.replace(/(var\(\s*--)([\w-]+)/g, '$1rc-$2')
  const first: string[] = [], late: string[] = []   // first: 층(@layer) 안 !important · late: 움직이는 속성(!important 를 붙이면 움직임이 멈춘다)
  const put = (list: string[], wrap: readonly string[], body: string) => { list.push(wrap.reduceRight((x, w) => `${w}{${x}}`, body)) }

  const decls = (nodes: readonly Declaration[], targets: readonly Target[], wrap: readonly string[]) => {
    for (const kind of ['free', 'small', 'guard', 'room'] as const) {
      const group = targets.filter(t => t.kind === kind)
      if (!group.length) continue
      if (kind === 'guard' || kind === 'room') {
        for (const t of group) for (const d of nodes) attempt(d, () => {
          const prop = d.prop.toLowerCase(), value = plain(d.value.replace(/\s*!important\s*$/i, ''))
          if (kind === 'room' && prop.startsWith('--')) { put(first, wrap, `${t.text}{--rc-${d.prop.slice(2)}:${rename(readValue(prop, d.value, 'free'))}}`); return }
          if (!t.bare || wrap.length) throw new Bad(msg('{name}의 모양은 조건 없이 한 가지로만 정할 수 있어요.'), { name: classOf(t.name) })
          if (kind === 'guard') { parts[t.name as RoomPart] = { ...parts[t.name as RoomPart], ...readGuard(t.name as RoomPart, prop, value) }; return }
          if (prop !== 'background' && prop !== 'background-color') throw new Bad(msg('.room에는 변수와 바탕색만 쓸 수 있어요. 배경은 .scene에 적어 주세요.'))
          const hex = hexOf(value)
          if (!hex) throw new Bad(msg('.room에는 변수와 바탕색만 쓸 수 있어요. 배경은 .scene에 적어 주세요.'))
          color = hex
        })
        continue
      }
      const sure: string[] = [], live: string[] = []
      for (const d of nodes) attempt(d, () => {
        const prop = d.prop.toLowerCase(), own = prop.startsWith('--')
        if (!own && !/^-?[a-z]+(-[a-z]+)*$/.test(prop) || /^(behavior|-moz-binding|src)$/.test(prop)) throw new Bad(msg('{what}은(는) 쓸 수 없어요.'), { what: d.prop })
        let value = readValue(prop, kind === 'small' ? plain(d.value) : d.value, kind)
        if (/^(-webkit-)?animation(-name)?$/.test(prop)) value = value.replace(/[A-Za-z_][\w-]*/g, w => (moves.has(w) ? `rc-${w}` : w))
        const line = `${own ? `--rc-${d.prop.slice(2)}` : prop}:${rename(value)}`
        if (moving.has(prop)) live.push(line); else sure.push(`${line}${own ? '' : '!important'}`)
      })
      if (sure.length) put(first, wrap, `${group.map(t => t.text).join(',')}{${sure.join(';')}}`)
      if (live.length) put(late, wrap, `${group.map(t => t.text.replace(/\{\{(\w[\w-]*)\}\}/, '{{!$1}}')).join(',')}{${live.join(';')}}`)
    }
  }
  const visit = (box: Container, parents: readonly string[], wrap: readonly string[]) => {
    const own = (box.nodes ?? []).filter((n): n is Declaration => n.type === 'decl')
    if (own.length && parents.length) {
      const targets: Target[] = []
      for (const p of parents) attempt(box as ChildNode, () => { targets.push(p === ':root' ? { text: '{{room}}', name: 'room', kind: 'room', bare: true } : readSelector(p)) })
      decls(own, targets, wrap)
    }
    for (const n of box.nodes ?? []) {
      if (n.type === 'rule') visit(n, n.selectors.flatMap(s => parents.length ? parents.map(p => (s.includes('&') ? s.replaceAll('&', p) : `${p} ${s}`)) : [s]), wrap)
      else if (n.type === 'atrule') attempt(n, () => atRule(n, parents, wrap))
    }
  }
  const atRule = (n: AtRule, parents: readonly string[], wrap: readonly string[]) => {
    const name = n.name.toLowerCase(), params = n.params.trim()
    if (name === 'media' || name === 'supports') {
      if (!/^[\w\s():.,<>=%#/-]+$/.test(params) || /<[/!]|url/i.test(params)) throw new Bad(msg('읽지 못한 값이에요: {what}'), { what: `@${name} ${params.slice(0, 40)}` })
      visit(n, parents, [...wrap, `@${name} ${params}`]); return
    }
    if (/^(-webkit-)?keyframes$/.test(name) && moves.has(params)) {
      const frames = (n.nodes ?? []).flatMap(f => {
        if (f.type !== 'rule' || !/^(from|to|[\d.]+%)(\s*,\s*(from|to|[\d.]+%))*$/.test(f.selector.trim())) return []
        const body = (f.nodes ?? []).flatMap(d => { let line = ''; if (d.type === 'decl') attempt(d, () => { const prop = d.prop.toLowerCase(); if (/^(position|z-index|display)$/.test(prop) || !/^-?-?[a-z][a-z-]*$/.test(prop)) throw new Bad(msg('{what}은(는) 쓸 수 없어요.'), { what: d.prop }); line = `${prop.startsWith('--') ? `--rc-${d.prop.slice(2)}` : prop}:${rename(readValue(prop, d.value, 'free'))}` }); return line ? [line] : [] })
        return [`${f.selector}{${body.join(';')}}`]
      })
      late.push(`@keyframes rc-${params}{${frames.join('')}}`); return
    }
    throw new Bad(name === 'import' || name === 'font-face' ? msg('바깥 글꼴과 파일은 불러올 수 없어요. font-family에 serif, sans-serif, monospace를 쓰세요.') : msg('{what}은(는) 쓸 수 없어요.'), { what: `@${n.name}` })
  }
  visit(root, [], [])
  const style = normalizeLook({ name: 'code', when: 'base', style: { bg: { color }, parts } }, () => false)?.style ?? {}
  // '<' 는 글자 안에서도 \3c 로 — <style> 을 닫고 나올 수 없게. 화면 폭 조건(@media (width < 600px))의 것은 위에서 걸렀다.
  const css = [...(first.length ? [`@layer room{${first.join('\n')}}`] : []), ...late].join('\n').replace(/<(?=[/!a-zA-Z?])/g, '\\3c ')
  return { css, style, errors }
}
