'use client'
import { useEffect, useMemo, useState } from 'react'
import { ROOM_PARTS, splitUiTags, type RoomFont, type RoomMoment, type RoomPart, type RoomState, type RoomStyle } from '@miro/domain'
import { RoomScreen, useUiRoom } from '@/components/ui-inline'
import { useT } from '@/lib/i18n/client'
import type { Msg } from './messages'
import styles from './chat.module.css'

/**
 * 1/2 제작자가 꾸민 대화방 — 어떤 모습일지는 domain resolveRoom 이 정하고, 여기서는 그린다. 대화방과 만들기 미리보기가 같이 쓴다.
 * 클래스 이름을 그대로 쓰므로 chat.module.css 에서 이름을 바꾸면 PART 도 같이 바꾼다.
 */
const s = (...names: string[]) => names.map(n => `.${styles.main} .${styles[n]}`).join(',')
/** 요소 → [상자, 글자] 선택자. 미리보기에서 누른 곳이 어느 요소인지도 상자 선택자로 찾는다. */
const PART: Record<RoomPart, [box: string, text: string]> = {
  header: [s('header'), `${s('header')},.${styles.main} .${styles.header} :is(h1,a,button)`],
  card: [`${s('turnCard')},.${styles.main} .${styles.messageLine}[data-opening][data-kind='photo']`, ''],
  narration: [`.${styles.main} .${styles.flowText}[data-narration]`, `.${styles.main} .${styles.flowText}`],
  dialogue: [`.${styles.main} .${styles.flowText} .${styles.flowLine}`, `.${styles.main} .${styles.flowText} .${styles.flowLine}`],
  name: [`.${styles.main} .${styles.flowText} .${styles.flowLine} > strong`, `.${styles.main} .${styles.flowText} .${styles.flowLine} > strong`],
  thought: [`.${styles.main} .${styles.flowText} .${styles.thought}`, `.${styles.main} .${styles.flowText} .${styles.thought}`],
  user: [s('userBubble'), `${s('userBubble')},.${styles.main} .${styles.userBubble} :is(em,strong)`],
  composer: [s('composerForm'), `.${styles.main} .${styles.composerForm} .${styles.input}`],
  send: [s('send'), s('send')],
  tools: [`.${styles.main} .${styles.composerRow} button:not(.${styles.send})`, `.${styles.main} .${styles.composerRow} button:not(.${styles.send}),.${styles.main} .${styles.inputRow} > button`],
  status: [s('statusCard'), `.${styles.main} .${styles.statusCard} :is(summary,pre,ul)`],
}
// 안쪽 요소부터 — 대사 안의 이름을 누르면 이름이다.
const PICK: readonly RoomPart[] = ['send', 'tools', 'composer', 'name', 'thought', 'dialogue', 'narration', 'status', 'user', 'card', 'header']
export const partAt = (el: Element): RoomPart | 'bg' => PICK.find(p => el.closest(PART[p][0])) ?? 'bg'
export const partBox = (p: RoomPart) => PART[p][0]

const FONT: Record<RoomFont, string> = {
  sans: 'var(--font-sans, inherit)', mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  serif: "'MaruBuri', 'Noto Serif KR', AppleMyungjo, 'Hiragino Mincho ProN', 'Songti SC', serif",
}
const rgba = (hex: string) => [1, 3, 5, 7].map(i => (hex.length > i ? parseInt(hex.slice(i, i + 2), 16) : 255)) as [number, number, number, number]
/** 바탕색만 정하고 글자색을 안 정했을 때 읽히는 글자색. 많이 비치는 바탕은 그 뒤(under)와 섞어 보고, 뒤를 모르면 정하지 않는다. */
export function inkOn(bg: string | undefined, under?: string): string | undefined {
  if (!bg) return under && inkOn(under)
  const [r, g, b, a] = rgba(bg), k = a / 255
  if (k < .6 && !under) return undefined
  const back = under ? rgba(under) : [r, g, b], mix = [r, g, b].map((v, i) => v * k + back[i]! * (1 - k)).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  const lum = mix[0]! * .2126 + mix[1]! * .7152 + mix[2]! * .0722
  return lum > .179 ? '#18181b' : '#ffffff'
}

/** 값은 저장·읽기 때 걸러진 것(lib/ui-screens parseLooks)만 온다. !important: 밝은·어두운 화면의 기본 규칙보다 제작자가 정한 색이 먼저다. */
export function roomCss(style: RoomStyle, screenBehind = false): string {
  const out: string[] = [], { bg, parts = {} } = style
  const rule = (sel: string, decl: Record<string, string | number | undefined>) => {
    const body = Object.entries(decl).flatMap(([k, v]) => (v === undefined ? [] : [`${k}:${v}!important`])).join(';')
    if (sel && body) out.push(`${sel}{${body}}`)
  }
  const under = bg?.image || screenBehind ? '#262626' : bg?.color, soft = (c?: string) => c && `color-mix(in srgb, ${c} 80%, transparent)`
  const cardInk = inkOn(parts.card?.bg, under && !parts.card?.bg ? undefined : under)
  for (const p of ROOM_PARTS) {
    const v = parts[p], [box, text] = PART[p]
    const auto = p === 'narration' || p === 'thought' ? soft(cardInk) : p === 'dialogue' || p === 'name' ? cardInk : p === 'header' ? inkOn(v?.bg, under) : inkOn(v?.bg, under && v?.bg ? under : undefined)
    rule(text, { color: v?.text ?? auto })
    if (p === 'composer') { const ink = v?.text ?? auto; rule(`.${styles.main} .${styles.composerForm} .${styles.input}::placeholder`, { color: ink && `color-mix(in srgb, ${ink} 60%, transparent)` }); if (!parts.tools?.text) rule(PART.tools[1], { color: soft(ink) }) }
    if (!v) continue
    rule(box, { background: v.bg, border: v.border && p !== 'header' ? `1px solid ${v.border}` : undefined, 'border-bottom': v.border && p === 'header' ? `1px solid ${v.border}` : undefined })
    if (p === 'header' && v.bg) rule(`${box}::before`, { display: 'none' })
    if (p === 'send' && v.bg) rule(`${box.split(',')[0]}:disabled`, { opacity: .5 })
    if (p === 'status' && v.bg) rule(`.${styles.main} .${styles.statusCard} summary`, { background: 'transparent' })
    if (v.font) rule(text, { 'font-family': FONT[v.font] })
    // 읽는 사람이 화면 설정에서 고른 글자 크기가 먼저다.
    if (v.size) rule(text.split(',').map(x => `[data-chat-theme]:not([data-chat-font]) ${x}`).join(','), { 'font-size': `${v.size}px`, 'line-height': 1.55 })
    if (v.radius !== undefined && p !== 'card') rule(box, { 'border-radius': `${v.radius}px` })
  }
  // 인트로는 여러 줄이 카드 한 장으로 이어져 보인다 — 둥글기와 테두리는 맨 위·맨 아래에만.
  const card = parts.card, line = `.${styles.main} .${styles.messageLine}`, joined = `${line}[data-opening] + .${styles.messageLine}[data-opening]`, goesOn = `${line}[data-opening]:has(+ .${styles.messageLine}[data-opening])`
  const both = (sel: string) => `${sel} .${styles.turnCard},${sel}[data-kind='photo']`
  if (card?.radius !== undefined) {
    const r = `${card.radius}px`
    rule(s('turnCard'), { 'border-radius': r })
    rule(both(joined), { 'border-top-left-radius': 0, 'border-top-right-radius': 0 })
    rule(both(goesOn), { 'border-bottom-left-radius': 0, 'border-bottom-right-radius': 0 })
  }
  if (card?.border) { rule(both(joined), { 'border-top': 0 }); rule(both(goesOn), { 'border-bottom': 0 }) }
  if (bg?.color) rule(`.${styles.main}`, { background: bg.color })
  // 색만 바꾼 방 — 위로 올린 글이 제목과 겹쳐 보이지 않게 제목줄 위쪽은 같은 색으로 덮는다(기본 제목줄과 같은 모양).
  if (bg?.color && !bg.image && !screenBehind && !parts.header?.bg) rule(PART.header[0], { background: `linear-gradient(${bg.color} 55%, transparent)` })
  return out.join('\n')
}

/** 대화 뒤에 깔리는 것 — 색 → 사진 → 제작자 화면 → 어둡게. 스타일도 여기서 함께 넣는다. */
export function RoomBackdrop({ state }: { state: RoomState }) {
  const { kit } = useUiRoom()
  const { bg } = state.style, drawn = state.background && kit?.comps[state.background.tag] ? state.background : null
  const css = useMemo(() => roomCss(state.style, !!drawn), [state.style, drawn])
  const image = bg?.image, fit = bg?.fit ?? 'cover'
  return <>
    {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
    {(bg?.color || image || drawn) && <div className={styles.roomBg} data-room-bg={image || drawn ? 'scene' : 'color'} aria-hidden style={{ backgroundColor: bg?.color }}>
      {image && <div key={image} className={styles.roomBgLayer} style={{ backgroundImage: `url(${JSON.stringify(image)})`, backgroundSize: fit === 'tile' ? '240px' : fit, backgroundRepeat: fit === 'tile' ? 'repeat' : 'no-repeat', backgroundPosition: 'center', ...(bg?.blur ? { filter: `blur(${bg.blur}px)`, inset: -bg.blur * 2 } : {}) }} />}
      {drawn && <div key={drawn.tag} className={styles.roomBgLayer}><RoomScreen call={drawn} live={false} height="100%" /></div>}
      {(image || drawn) && !!bg?.dim && <div className={styles.roomBgDim} style={{ opacity: bg.dim / 100 }} />}
    </div>}
  </>
}

/** 입력창 위에 떠 있는 창 — 닫으면 값이 바뀌거나 조건이 풀렸다 다시 맞을 때까지 나오지 않는다. */
export function RoomFloats({ calls, onGrow }: { calls: RoomState['floats']; onGrow?: () => void }) {
  const t = useT()
  const { kit } = useUiRoom()
  const keys = calls.map(c => `${c.tag}:${JSON.stringify(c.props)}`), joined = keys.join('\n')
  const [closed, setClosed] = useState<readonly string[]>([])
  useEffect(() => { const now = joined.split('\n'); setClosed(c => c.some(k => !now.includes(k)) ? c.filter(k => now.includes(k)) : c) }, [joined])
  const shown = calls.filter((c, i) => !closed.includes(keys[i]!) && kit?.comps[c.tag])
  if (!shown.length) return null
  return <div className={styles.roomFloats}>{shown.map(c => <div key={c.tag} className={styles.roomFloat}>
    <RoomScreen call={c} live onGrow={onGrow} />
    <button type="button" aria-label={t('닫기')} onClick={() => setClosed(x => [...x, `${c.tag}:${JSON.stringify(c.props)}`])}>
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  </div>)}</div>
}

const memo = new WeakMap<Msg, RoomMoment>()
/** 메시지 하나 → 조건을 볼 글과 부른 화면. reached: 아직 치는 중인 답이면 그때까지 나온 화면 수 — 글이 그 자리에 닿을 때 배경이 바뀐다. */
export function momentOf(m: Msg, names: ReadonlySet<string>, reached = Infinity): RoomMoment {
  let hit = memo.get(m)
  if (!hit) {
    if (m.role === 'user') hit = { user: true, text: m.content, calls: [] }
    else {
      const texts = m.blocks.filter(b => typeof b.text === 'string').map(b => String(b.text))
      const parts = (texts.length ? texts : [m.content]).flatMap(x => splitUiTags(x, names))
      hit = { user: false, text: parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n'), calls: parts.flatMap(p => ('tag' in p ? [{ tag: p.tag, props: p.props }] : [])), ...(m.blocks.some(b => b.type === 'stage' && b.background) ? { stage: true } : {}) }
    }
    memo.set(m, hit)
  }
  return reached === Infinity ? hit : { ...hit, text: '', calls: hit.calls.slice(0, reached), stage: false }
}
