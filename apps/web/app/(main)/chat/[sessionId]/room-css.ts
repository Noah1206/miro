import type { RoomCode, RoomName } from '@/lib/room-names'
import { LOCKED_PARTS, ROOM_PARTS, type RoomFont, type RoomPart, type RoomStyle } from '@miro/domain'
import menu from '@/components/room-menu.module.css'
import slash from '@/components/chat-slash-menu.module.css'
import picker from './model-picker.module.css'
import styles from './chat.module.css'

/**
 * 1/2 제작자가 꾸민 대화방 — 어떤 모습일지는 domain resolveRoom 이 정하고, 여기서는 그린다. 대화방과 만들기 미리보기가 같이 쓴다.
 * 클래스 이름을 그대로 쓰므로 chat.module.css 에서 이름을 바꾸면 PART 도 같이 바꾼다. 다른 파일이 그리는 요소는 data-part 이름표로 찾는다.
 */
const m = `.${styles.main}`, c = (n: string) => `.${styles[n]}`, s = (...names: string[]) => names.map(n => `${m} ${c(n)}`).join(',')
const tag = (p: string) => `${m}${m} [data-part='${p}']`, button = (p: string): [string, string] => [tag(p), tag(p)]
/** 요소 → [상자, 글자] 선택자. 미리보기에서 누른 곳이 어느 요소인지도 상자 선택자로 찾는다. */
const PART: Record<RoomPart, [box: string, text: string]> = {
  header: [s('header'), `${s('header')},${m} ${c('header')} :is(h1,[data-part='bgm'])`],
  title: [`${m}${m} ${c('header')} ${c('title')}`, `${m}${m} ${c('header')} ${c('title')}`],
  back: [`${m}${m} ${c('header')} > a:first-child`, `${m}${m}${m} ${c('header')} > a:first-child`],
  bgm: button('bgm'), voice: button('voice'), menu: button('menu'),
  unveil: [`${m} ${c('headerUnveil')}`, ''],
  wallet: [`${m}${m}${m} ${c('siteHeader')} :is([data-header-wallet],[aria-haspopup='menu'])`, `${m}${m}${m} ${c('siteHeader')} :is([data-header-wallet],[aria-haspopup='menu']) :is(span,svg)`],
  side: [`${m} aside[data-chrome]`, `${m} aside[data-chrome] :is(a,button,span)`],
  notice: [`${m} ${c('roomNotes')} > *`, ''],
  card: [`${s('turnCard')},${m} ${c('messageLine')}[data-opening][data-kind='photo']`, ''],
  narration: [`${m} ${c('flowText')}[data-narration]`, `${m} ${c('flowText')}`],
  dialogue: [`${m} ${c('flowText')} ${c('flowLine')}`, `${m} ${c('flowText')} ${c('flowLine')}`],
  name: [`${m} ${c('flowText')} ${c('flowLine')} > strong`, `${m} ${c('flowText')} ${c('flowLine')} > strong`],
  thought: [`${m} ${c('flowText')} ${c('thought')}`, `${m} ${c('flowText')} ${c('thought')}`],
  action: [`${m} ${c('flowText')}:not([data-narration]) > p:not(${c('flowLine')}):not(${c('thought')})`, `${m} ${c('flowText')}:not([data-narration]) > p:not(${c('flowLine')}):not(${c('thought')})`],
  user: [s('userBubble'), `${s('userBubble')},${m} ${c('userBubble')} :is(em,strong)`],
  userAct: [`${m} ${c('userBubble')} em`, `${m}${m} ${c('userBubble')} em`],
  status: [s('statusCard'), `${m} ${c('statusCard')} :is(summary,pre,ul)`],
  statusTitle: [`${m}${m} ${c('statusCard')} summary`, `${m}${m} ${c('statusCard')} summary`],
  statusBar: [`${m} ${c('statusStats')} li > i`, ''],
  photo: [`${m} ${c('messages')} ${c('photo')},${m} ${c('messages')} ${c('photoMakingTile')}`, ''],
  turnBtn: [`${m} ${c('turnPhotoRow')} ${c('turnPhoto')}`, `${m} ${c('turnPhotoRow')} ${c('turnPhoto')}`],
  guide: [s('playGuide'), `${m} ${c('playGuide')} :is(strong,p)`],
  marker: [`${m} ${c('storyDateMarker')},${m} [data-scene-marker],${m} [data-call-record]`, `${m} ${c('storyDateMarker')},${m} [data-scene-marker],${m} [data-call-record]`],
  contact: [`${m} [data-reality-message]`, `${m} [data-reality-message] p`],
  typing: [s('typingBubble'), ''],
  skip: [s('openingSkip'), s('openingSkip')],
  down: [`${m} ${c('toBottom')} button`, `${m} ${c('toBottom')} button`],
  float: [s('roomFloat'), ''],
  effect: [`${m} .chat-fx`, ''],
  composer: [s('composerForm'), `${m} ${c('composerForm')} ${c('input')}`],
  hint: [`${m}${m} ${c('composerForm')} ${c('input')}::placeholder`, `${m}${m} ${c('composerForm')} ${c('input')}::placeholder`],
  tools: [`${m} ${c('composerRow')} button:not(${c('send')},[data-part='model'],[role='menu'] *)`, `${m} ${c('composerRow')} button:not(${c('send')},[data-part='model'],[role='menu'] *),${m} ${c('inputRow')} > button`],
  narr: [`${m}${m} ${c('inputRow')} > button`, `${m}${m} ${c('inputRow')} > button`],
  model: [`${m}${m} ${c('composerRow')} [data-part='model']`, `${m}${m} ${c('composerRow')} [data-part='model']`],
  slash: [`${m}${m} ${c('composerRow')} [data-part='slash']`, `${m}${m} ${c('composerRow')} [data-part='slash']`],
  chip: button('chip'),
  screens: [`${m}${m} ${c('composerRow')} [data-part='screens']`, `${m}${m} ${c('composerRow')} [data-part='screens']`],
  suggestBtn: [`${m}${m} ${c('composerRow')} ${c('suggestPill')}`, `${m}${m} ${c('composerRow')} ${c('suggestPill')}`],
  suggest: [`${m} ${c('suggest')} ${c('suggestCard')}`, `${m} ${c('suggest')} ${c('suggestCard')}`],
  send: [s('send'), s('send')],
  // 방 밖(body)에 뜨는 것 — 대화방에서는 이 스타일이 있는 동안만 걸리고, 만들기에서는 미리보기 안의 것만(roomCss 의 room).
  toast: [`[data-part='toast'],${m} ${c('blockedPoster')}`, ''], sheet: [`[data-part='sheet']`, ''], coach: [`[data-part='coach']`, ''],
}
// 안쪽 요소부터 — 대사 안의 이름을 누르면 이름이다. hint 는 글자만 있어 눌러서는 고를 수 없다.
const PICK: readonly RoomPart[] = ['toast', 'coach', 'sheet', 'side', 'wallet', 'unveil', 'back', 'bgm', 'voice', 'menu', 'title', 'send', 'narr', 'model', 'slash', 'screens', 'suggestBtn', 'chip', 'tools', 'composer', 'suggest', 'userAct', 'user', 'statusBar', 'statusTitle', 'status', 'photo', 'turnBtn', 'guide', 'marker', 'contact', 'typing', 'skip', 'down', 'float', 'name', 'thought', 'dialogue', 'action', 'narration', 'card', 'notice', 'header']
export const partAt = (el: Element): RoomPart | 'bg' => PICK.find(p => el.closest(PART[p][0])) ?? 'bg'
export const partBox = (p: RoomPart) => (p === 'hint' ? s('input') : PART[p][0])
/** 그 요소의 글자가 있는 곳 — 만들기에서 지금 글자색을 읽을 때. */
export const partText = (p: RoomPart) => (p === 'hint' ? s('input') : PART[p][1] || PART[p][0])

/** 표에 없는 이름 — 뒤에 깔리는 장면(room-scene)과 위쪽에 뜨는 화면. */
const EXTRA: Record<Exclude<RoomName, RoomPart>, string> = { room: m, scene: `${m} [data-room-bg]`, place: `${m} [data-room-bg] [data-room-photo]`, person: `${m} [data-room-person]`, shade: `${m} [data-room-shade]`, 'top-bar': `${m} [data-room-top]` }
/**
 * 검사기(lib/room-code)를 지난 제작자 코드의 {{이름}} 을 실제 선택자로. {{!이름}} 은 움직이는 속성이라 !important 없이 이겨야 하는 것 —
 * :is() 는 목록에서 가장 센 것의 세기를 가지므로, 없는 id 를 끼워 세기만 올린다.
 * 마지막 줄: 제작자 요소의 z-index 는 10 까지라(검사기) 나가기·신고·잔액·입력창이 늘 그 위에 있다.
 */
export function roomCode(code: RoomCode): string {
  if (!code.css) return ''
  const pick = (name: string) => EXTRA[name as keyof typeof EXTRA] ?? PART[name as RoomPart]?.[0] ?? '.none'
  const css = code.css.replace(/\{\{(!?)([\w-]+)\}\}/g, (_, up: string, name: string) => name === 'hint' || name === 'room' ? pick(name) : `:is(${pick(name)}${up ? ',#_#_#_#_' : ''})`)
  return `${css}\n${m} > :is(${c('header')},${c('composer')},${c('roomNotes')}){z-index:11!important}\n${m} > ${c('roomNotes')}{position:relative!important}`
}

const FONT: Record<RoomFont, string> = {
  sans: 'var(--font-sans, inherit)', mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  serif: "'MaruBuri', 'Noto Serif KR', AppleMyungjo, 'Hiragino Mincho ProN', 'Songti SC', serif",
}
const rgba = (hex: string) => [1, 3, 5, 7].map(i => (hex.length > i ? parseInt(hex.slice(i, i + 2), 16) : 255)) as [number, number, number, number]
/** 비치는 색은 뒤(under)와 섞은 뒤의 밝기. */
function light(hex: string, under = '#808080'): number {
  const [r, g, b, a] = rgba(hex), back = rgba(under), k = a / 255
  const [x, y, z] = [r, g, b].map((v, i) => v * k + back[i]! * (1 - k)).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  return x! * .2126 + y! * .7152 + z! * .0722
}
/** 바탕색만 정하고 글자색을 안 정했을 때 읽히는 글자색. 많이 비치는 바탕은 그 뒤(under)와 섞어 보고, 뒤를 모르면 정하지 않는다. */
export function inkOn(bg: string | undefined, under?: string): string | undefined {
  if (!bg) return under && inkOn(under)
  if (rgba(bg)[3] < 153 && !under) return undefined
  return light(bg, under) > .179 ? '#18181b' : '#ffffff'
}
const ratio = (a: number, b: number) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
/**
 * 잠긴 요소(잔액·안내·나가기…)의 글자 — 바탕과 4.5:1 이 안 되면 제작자가 고른 색 대신 읽히는 색.
 * 바탕을 모르면(정하지 않으면 유저의 밝은·어두운 화면을 따른다) 두 화면 모두에서 보이는 색만 받는다 — 글자색만 바꿔 숨기지 못하게.
 */
export function readable(text: string | undefined, bg: string | undefined, under?: string): string | undefined {
  if (!bg) return text && ratio(light(text), light('#1e1e1e')) >= 2.5 && ratio(light(text), light('#f5f7f9')) >= 2.5 ? text : undefined
  const b = light(bg, under)
  return text && ratio(light(text, bg.slice(0, 7)), b) >= 4.5 ? text : b > .179 ? '#18181b' : '#ffffff'
}
const mix = (ink: string, k: number, bg = 'transparent') => `color-mix(in srgb, ${ink} ${k}%, ${bg})`
/** 안쪽이 색 토큰(var(--color-*))으로 그려지는 상자 — 토큰째 바꿔 안의 글·선·버튼까지 어울리게. */
const tokens = (bg: string, ink: string) => ({ '--color-bg': bg, '--color-surface-1': mix(ink, 5, bg), '--color-surface-2': mix(ink, 8, bg), '--color-surface-3': mix(ink, 14, bg), '--color-border': mix(ink, 18, bg), '--color-border-strong': mix(ink, 30, bg), '--color-text-primary': ink, '--color-text-secondary': mix(ink, 80, bg), '--color-text-tertiary': mix(ink, 66, bg), '--color-accent-text': ink })
/**
 * 설정 창 안에는 밝은·어두운 화면마다 색이 박힌 카드와 글이 있다 — 밝은 화면에 어두운 색을 칠하면 밝은 카드에 밝은 글이 얹혀 잔액까지 안 보였다.
 * 그래서 칠한 색과 유저 화면의 밝기가 같을 때만 입힌다(어긋나면 미로 기본 창). 그 안에서 박힌 면과 글은 토큰으로 맞춘다(없어도 읽히고, 있으면 색이 어울린다).
 */
const pick = (css: Record<string, string>, ...names: string[]) => names.flatMap(n => (css[n] ? [`.${css[n]}`] : [])).join(',')
const PANEL = { ink: pick(picker, 'heading', 'sidePrice', 'price'), face: [pick(menu, 'account', 'tile', 'detail', 'modes', 'row', 'voiceRow', 'avatar'), pick(picker, 'panelHead', 'more', 'option')].join(','), dim: [pick(slash, 'description', 'slash', 'status'), pick(picker, 'description', 'sideList', 'group', 'wallet', 'back', 'more')].join(',') }
const TOKENS: ReadonlySet<RoomPart> = new Set<RoomPart>(['wallet', 'side', 'notice', 'toast', 'sheet', 'coach'])
/** 가로 자리 — 요소를 담은 줄을 정렬한다. 없으면 요소 자신을 바깥 여백으로 민다. */
const ROW: Partial<Record<RoomPart, string>> = { title: `${m} ${c('headerTitleRow')}`, user: s('userRow'), turnBtn: s('turnPhotoRow'), suggest: s('suggestRow') }
const FLEX = { left: 'flex-start', center: 'center', right: 'flex-end' } as const, MARGIN = { left: '0 auto', center: 'auto', right: 'auto 0' } as const

/**
 * 값은 저장·읽기 때 걸러진 것(lib/ui-screens parseLooks)만 온다. !important: 밝은·어두운 화면의 기본 규칙보다 제작자가 정한 색이 먼저다.
 * sceneBehind: 뒤에 사진·화면이 있다 · seeThrough: 카드에 바탕이 없어(크게 따로) 글자가 방 바탕색 위에 바로 놓인다 · room: 방 밖에 뜨는 것(알림·설정 창)을 찾을 범위.
 */
export function roomCss(style: RoomStyle, sceneBehind = false, seeThrough = false, room = ''): string {
  const out: string[] = [], { bg, parts = {} } = style
  const rule = (sel: string, decl: Record<string, string | number | undefined>) => {
    const body = Object.entries(decl).flatMap(([k, v]) => (v === undefined ? [] : [`${k}:${v}!important`])).join(';')
    if (sel && body) out.push(`${sel}{${body}}`)
  }
  const under = sceneBehind ? '#262626' : bg?.color, soft = (ink?: string) => ink && mix(ink, 80)
  const cardInk = parts.card?.bg ? inkOn(parts.card.bg, under) : seeThrough ? inkOn(bg?.color) : undefined
  // 잠긴 버튼은 담은 상자(제목줄·입력창)의 색이 바뀌면 따로 정하지 않았어도 글자를 다시 정한다 — 상자를 흰 바탕에 흰 글자로 해서 나가기나 모델 값을 숨기지 못하게.
  const top0 = parts.header?.bg ?? bg?.color, { bg: toolBg, text: toolInk, border: toolLine, radius: toolRound } = parts.tools ?? {}
  const held: Partial<Record<RoomPart, { on: boolean; behind?: string; ink?: string }>> = { back: { on: !!(parts.header || bg?.color), behind: top0, ink: parts.header?.text }, model: { on: !!(parts.composer || parts.tools), behind: parts.composer?.bg, ink: toolInk ?? parts.composer?.text } }
  held.menu = held.back
  for (const p of ROOM_PARTS) {
    const hold = held[p], v = p === 'model' && parts.tools ? { bg: toolBg, border: toolLine, radius: toolRound, ...parts.model } : parts[p] ?? (hold?.on ? {} : undefined), [box0, text] = PART[p], scope = room && (p === 'toast' || p === 'sheet' || p === 'coach') ? room : p === 'sheet' && v?.bg ? (light(v.bg.slice(0, 7)) > .179 ? "html[data-theme='light']" : "html:not([data-theme='light'])") : ''
    const box = scope ? box0.split(',').map(x => `${scope} ${x}`).join(',') : box0
    if (v?.hide) { rule(box, p === 'hint' ? { opacity: 0 } : { display: 'none' }); continue }
    // 제목줄 바탕을 정하지 않은 방은 유저의 밝은·어두운 화면 색을 따르므로 글자도 그대로 둔다.
    const top = p === 'header' ? v?.bg ?? bg?.color : undefined
    if (top && !v?.text) rule(text, { color: inkOn(top, under) })
    if (p === 'narration' || p === 'thought') rule(text, { color: v?.text ?? soft(cardInk) })
    if (p === 'dialogue' || p === 'name') rule(text, { color: v?.text ?? cardInk })
    if (!v) continue
    const locked = LOCKED_PARTS.has(p), want = v.text ?? hold?.ink
    const ink = locked ? readable(want, v.bg ?? hold?.behind, under) ?? (hold && want ? 'var(--color-text-primary)' : undefined) : v.text ?? (v.bg && p !== 'statusBar' ? inkOn(v.bg, under) : undefined)
    // 바탕·테두리·둥글기
    const line = p === 'header' || p === 'notice' ? 'border-bottom' : p === 'contact' ? 'border-left' : p === 'side' ? 'border-right' : 'border'
    rule(box, { background: v.bg, [line]: v.border && `${p === 'contact' ? 2 : 1}px solid ${v.border}` })
    if (v.radius !== undefined && p !== 'card') rule(box, { 'border-radius': `${v.radius}px` })
    // 글자
    if (TOKENS.has(p)) { const base = v.bg?.slice(0, 7), t = ink ?? (base && inkOn(base)); if (base && t) rule(box, { ...tokens(base, t), color: t }); else if (ink) rule(box, { '--color-text-primary': ink, '--color-text-secondary': mix(ink, 80), color: ink }) }
    if (p === 'sheet' && v.bg) { rule(`${box} :is(${PANEL.face})`, { background: 'var(--color-surface-2)', color: 'var(--color-text-primary)' }); rule(`${box} :is(${PANEL.dim})`, { color: 'var(--color-text-secondary)' }); rule(`${box} :is(${PANEL.ink}),${box} :is(${PANEL.ink}) strong,${box} ${pick(picker, 'group')} h3,${box} ${pick(picker, 'wallet')} strong`, { color: 'var(--color-text-primary)' }); rule(`${box} ${pick(slash, 'row')}`, { background: 'transparent' }) }
    if (text && p !== 'narration' && p !== 'thought' && p !== 'dialogue' && p !== 'name') rule(text, { color: ink })
    if (v.font) rule(text, { 'font-family': FONT[v.font] })
    if (v.weight) rule(text, { 'font-weight': v.weight === 'bold' ? 700 : 400 })
    // 읽는 사람이 화면 설정에서 고른 글자 크기가 먼저다.
    if (v.size) rule(text.split(',').map(x => `[data-chat-theme]:not([data-chat-font]) ${x}`).join(','), { 'font-size': `${v.size}px`, 'line-height': 1.55 })
    // 크기·자리
    if (v.pad !== undefined) rule(box, { padding: p === 'card' ? `${v.pad}px ${v.pad}px ${Math.max(4, v.pad - 6)}px` : `${v.pad}px` })
    if (v.width) rule(box, { width: `${v.width}%`, 'max-width': p === 'user' ? `${v.width}%` : undefined })
    if (v.box) { rule(box, { width: `${v.box}px`, height: `${v.box}px`, 'min-width': `${v.box}px`, 'min-height': `${v.box}px`, 'flex-basis': `${v.box}px`, padding: 0, 'justify-content': 'center' }); rule(box.split(',').map(x => `${x} svg`).join(','), { width: `${Math.round(v.box * .55)}px`, height: `${Math.round(v.box * .55)}px` }) }
    if (v.align) {
      if (ROW[p]) rule(ROW[p]!, { display: 'flex', 'justify-content': FLEX[v.align], ...(p === 'suggest' ? { 'padding-left': 0 } : {}) })
      else if (p === 'skip') rule(box, { 'align-self': FLEX[v.align] })
      else if (p === 'down') rule(`${m} ${c('toBottom')}`, { 'align-self': FLEX[v.align] })
      else if (p === 'float') rule(box, { 'justify-self': { left: 'start', center: 'center', right: 'end' }[v.align] })
      else rule(box, { 'margin-inline': MARGIN[v.align] })
    }
    // 요소마다 따로
    // 배경 폭 전체에 이어 까는 띠 — 비치는 색은 두 번 겹치고, 둥근 모서리는 가려지므로 뺀다.
    if (p === 'header' && (v.radius !== undefined || v.bg && v.bg.length > 7)) rule(`${box}::before`, { display: 'none' })
    if (p === 'title' && v.align) rule(`${m} ${c('headerIdentity')}`, { 'align-items': 'stretch' })
    if (p === 'send' && v.bg) rule(`${m} ${c('send')}:disabled`, { opacity: .5 })
    if (p === 'composer') { rule(`${m} ${c('composerForm')} ${c('input')}::placeholder`, { color: ink && mix(ink, 60) }); if (!parts.tools?.text) rule(PART.tools[1], { color: soft(ink) }) }
    if (p === 'status') { if (v.bg) rule(`${m} ${c('statusCard')} summary`, { background: 'transparent' }); if (v.spot === 'top') rule(box, { order: -1 }) }
    if (p === 'statusBar') rule(`${m} ${c('statusStats')} li > i > i`, { background: v.text })
    if (p === 'guide' && ink) rule(`${m} ${c('playGuide')} strong::after`, { background: mix(ink, 30) })
    if (p === 'typing' && ink) rule(`${m} ${c('typingDots')}`, { '--dot-1': ink, '--dot-2': mix(ink, 70), '--dot-3': mix(ink, 40) })
    if (p === 'effect') rule(`${m} .chat-fx i`, { background: v.text })
    if (p === 'marker') rule(`${m} ${c('storyDateMarker')}::before,${m} ${c('storyDateMarker')}::after`, { background: v.text && mix(v.text, 40) })
  }
  // 인트로는 여러 줄이 카드 한 장으로 이어져 보인다 — 둥글기와 테두리는 맨 위·맨 아래에만.
  const card = parts.card, line = `${m} ${c('messageLine')}`, joined = `${line}[data-opening] + ${c('messageLine')}[data-opening]`, goesOn = `${line}[data-opening]:has(+ ${c('messageLine')}[data-opening])`
  const both = (sel: string) => `${sel} ${c('turnCard')},${sel}[data-kind='photo']`
  if (card?.radius !== undefined) {
    const r = `${card.radius}px`
    rule(s('turnCard'), { 'border-radius': r })
    rule(both(joined), { 'border-top-left-radius': 0, 'border-top-right-radius': 0 })
    rule(both(goesOn), { 'border-bottom-left-radius': 0, 'border-bottom-right-radius': 0 })
  }
  if (card?.border) { rule(both(joined), { 'border-top': 0 }); rule(both(goesOn), { 'border-bottom': 0 }) }
  if (bg?.color) rule(m, { background: bg.color })
  // 방 바탕색을 바꾼 방 — 위로 올린 글이 제목과 겹쳐 보이지 않게 제목줄도 같은 색으로 덮는다.
  if (bg?.color && !parts.header?.bg) rule(PART.header[0], { background: bg.color })
  // 위쪽 비우기 — 글이 시작하는 높이를 내린다. 글자판이 올라온 동안에는 자리가 모자라 비우지 않는다.
  if (bg?.clear) rule(`[data-chat-theme]:not([data-keyboard='true']) ${m} ${c('transcript')}`, { 'margin-top': `calc(var(--room-h, 100dvh) * ${bg.clear / 100})`, 'padding-top': '16px' })
  return out.join('\n')
}
