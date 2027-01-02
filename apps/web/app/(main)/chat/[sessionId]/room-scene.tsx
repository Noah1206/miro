'use client'
import { useEffect, useMemo, useState } from 'react'
import { ROOM_PARTS, splitUiTags, type PhotoPlace, type RoomFont, type RoomMoment, type RoomPart, type RoomState, type RoomStyle } from '@miro/domain'
import { RoomScreen, useUiRoom } from '@/components/ui-inline'
import { characterImageSources, ownImagePath } from '@/lib/character-image'
import { isUnveilPhoto, VEILED_SRC } from '@/lib/unveil-photo'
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
/** seeThrough: 카드에 바탕이 없어(크게 따로) 글자가 방 바탕색 위에 바로 놓인다. */
export function roomCss(style: RoomStyle, sceneBehind = false, seeThrough = false): string {
  const out: string[] = [], { bg, parts = {} } = style
  const rule = (sel: string, decl: Record<string, string | number | undefined>) => {
    const body = Object.entries(decl).flatMap(([k, v]) => (v === undefined ? [] : [`${k}:${v}!important`])).join(';')
    if (sel && body) out.push(`${sel}{${body}}`)
  }
  const under = sceneBehind ? '#262626' : bg?.color, soft = (c?: string) => c && `color-mix(in srgb, ${c} 80%, transparent)`
  const cardInk = parts.card?.bg ? inkOn(parts.card.bg, under) : seeThrough ? inkOn(bg?.color) : undefined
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
  if (bg?.color && !sceneBehind && !parts.header?.bg) rule(PART.header[0], { background: `linear-gradient(${bg.color} 55%, transparent)` })
  // 위쪽 비우기 — 글이 시작하는 높이를 내린다. 글자판이 올라온 동안에는 자리가 모자라 비우지 않는다.
  if (bg?.clear) rule(`[data-chat-theme]:not([data-keyboard='true']) .${styles.main} .${styles.transcript}`, { 'margin-top': `calc(var(--room-h, 100dvh) * ${bg.clear / 100})`, 'padding-top': '16px' })
  return out.join('\n')
}

/** 상황 사진이 갈 곳. 화면에 맡겼는데 사진을 쓰는 화면이 없으면 글 사이 그대로 — 사진이 통째로 사라지지 않게. */
export const photoPlace = (style: RoomStyle, usesPhoto: boolean): PhotoPlace => style.bg?.photos === 'jsx' && !usesPhoto ? 'inline' : style.bg?.photos ?? 'inline'
/**
 * 유저가 화면 설정에서 고른 사진 자리를 작품의 모습 위에 얹는다. 배경·크게 따로는 사진이 가려지지 않게 위쪽을 비운다(작품이 정한 값이 있으면 그대로).
 * 아직 나온 사진이 없으면 대표 사진으로 — 왼쪽 칸이 비어 보이지 않게.
 */
export function withPhotoChoice(state: RoomState, chosen: PhotoPlace | '', portrait: string | null | undefined): RoomState {
  const bg = { ...state.style.bg, ...(chosen ? { photos: chosen } : {}) }, big = bg.photos === 'side' || bg.photos === 'back'
  if (bg.clear === undefined && (bg.photos === 'side' || chosen === 'back')) bg.clear = 40
  return { ...state, style: { ...state.style, bg }, photo: state.photo ?? (big && !bg.image && portrait && portrait !== VEILED_SRC && !isUnveilPhoto(portrait) && ownImagePath(portrait) ? portrait : null) }
}
/** 배경으로 보낼 수 있는 사진 — 장면 사진만. 먼저 온 연락의 사진, 유저가 버튼으로 만든 사진, 언베일을 켜지 않아 가려진 사진은 늘 글 사이에 둔다. */
export const scenePhoto = (m: Msg) => m.kind === 'photo' && m.role !== 'user' && m.content !== VEILED_SRC && !!ownImagePath(m.content) && !m.blocks.some(b => b.type === 'reality')

/** 바뀌는 사진 배경 — 새 사진이 다 온 뒤에 앞 사진 위로 겹쳐 나타난다(그 전에는 앞 사진이 그대로라 깜빡이지 않는다). */
function BackPhoto({ src, style }: { src: string; style: NonNullable<RoomStyle['bg']> }) {
  const [shown, setShown] = useState<string[]>([src])
  useEffect(() => {
    if (shown.at(-1) === src) return
    let alive = true, timer: ReturnType<typeof setTimeout> | undefined
    const image = new Image(), sized = characterImageSources(src, 'detail')
    image.sizes = '100vw'; if (sized.srcSet) image.srcset = sized.srcSet
    image.src = sized.src
    void image.decode().catch(() => {}).then(() => { if (!alive) return; setShown(x => [...x.slice(-1), src]); timer = setTimeout(() => setShown([src]), 800) })
    return () => { alive = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])
  const fit = style.fit ?? 'auto', blur = style.blur ?? 0, position = `50% ${{ top: '0%', center: '50%', bottom: '100%' }[style.focus ?? 'center']}`
  return <>{shown.map(x => <div key={x} className={styles.roomBgLayer}>
    {fit === 'tile'
      ? <div className={styles.roomBgFill} style={{ backgroundImage: `url(${JSON.stringify(characterImageSources(x, 'detail').src)})`, backgroundSize: '240px', filter: blur ? `blur(${blur}px)` : undefined }} />
      : <>
        {/* 전부 보이게 하면 남는 옆자리 — 바탕색을 정하지 않았으면 같은 사진을 크게 흐려 채운다. */}
        {(fit === 'contain' || fit === 'auto') && !style.color && <img alt="" {...characterImageSources(x, 'detail')} sizes="720px" className={fit === 'auto' ? styles.roomBgSides : undefined} style={{ objectFit: 'cover', filter: 'blur(48px)', transform: 'scale(1.2)' }} />}
        <img alt="" {...characterImageSources(x, 'detail')} sizes="100vw" data-room-photo className={fit === 'auto' ? styles.roomBgAuto : undefined} style={{ objectFit: fit === 'auto' ? undefined : fit, objectPosition: position, ...(blur ? { filter: `blur(${blur}px)`, transform: `scale(${1 + blur / 200})` } : {}) }} />
      </>}
  </div>)}</>
}

/** 대화 뒤에 깔리는 것 — 색 → 사진(지금 장면 사진, 없으면 정해 둔 사진) → 제작자 화면 → 어둡게. 스타일도 여기서 함께 넣는다. */
export function RoomBackdrop({ state }: { state: RoomState }) {
  const { kit, setup } = useUiRoom()
  const { bg } = state.style, drawn = state.background && kit?.comps[state.background.tag] ? state.background : null
  const place = photoPlace(state.style, !!setup?.usesPhoto), side = place === 'side', moving = (place === 'back' || place === 'both' || side) && state.photo, image = moving || bg?.image, scene = !!(image || drawn)
  // 크게 따로 — 넓은 화면에서는 대화 뒤에 사진이 없으므로 보통 방의 색으로, 좁은 화면에서는 배경 방식과 같은 색으로.
  const css = useMemo(() => side ? `@media (min-width:1100px){${roomCss({ ...state.style, bg: { ...state.style.bg, clear: undefined } }, false, true)}}\n@media (max-width:1099.98px){${roomCss(state.style, scene)}}` : roomCss(state.style, scene), [state.style, scene, side])
  return <>
    {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
    {(bg?.color || scene || side) && <div className={styles.roomBg} data-room-bg={scene ? 'scene' : 'color'} data-room-layout={side ? 'side' : undefined} aria-hidden style={{ backgroundColor: bg?.color }}>
      {image && <BackPhoto src={image} style={{ fit: moving ? 'auto' : 'cover', ...(moving ? { focus: 'top' } : {}), ...bg }} />}
      {drawn && <div key={drawn.tag} className={styles.roomBgLayer}><RoomScreen call={drawn} live={false} photoBehind={!!image} height="100%" /></div>}
      {scene && !!bg?.dim && <div className={styles.roomBgDim} style={{ opacity: bg.dim / 100 }} />}
    </div>}
  </>
}

/** 입력창 위에 떠 있는 창 — 닫으면 값이 바뀌거나 조건이 풀렸다 다시 맞을 때까지 나오지 않는다. */
export function RoomFloats({ calls, onGrow }: { calls: RoomState['floats']; onGrow?: () => void }) {
  const t = useT()
  const { kit } = useUiRoom()
  const keys = calls.map(c => `${c.tag}:${JSON.stringify(c.props)}`), joined = keys.join('\n')
  const [closed, setClosed] = useState<readonly string[]>([]), [ready, setReady] = useState<readonly string[]>([])   // 내용이 그려진 뒤에 닫기 버튼을 보인다
  useEffect(() => { const now = joined.split('\n'); setClosed(c => c.some(k => !now.includes(k)) ? c.filter(k => now.includes(k)) : c) }, [joined])
  const shown = calls.filter((c, i) => !closed.includes(keys[i]!) && kit?.comps[c.tag])
  if (!shown.length) return null
  return <div className={styles.roomFloats}>{shown.map(c => <div key={c.tag} className={styles.roomFloat}>
    <RoomScreen call={c} live onGrow={() => { setReady(x => (x.includes(c.tag) ? x : [...x, c.tag])); onGrow?.() }} />
    <button type="button" hidden={!ready.includes(c.tag)} aria-label={t('닫기')} onClick={() => setClosed(x => [...x, `${c.tag}:${JSON.stringify(c.props)}`])}>
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  </div>)}</div>
}

const memo = new WeakMap<Msg, RoomMoment>()
function readMoment(m: Msg, names: ReadonlySet<string>): RoomMoment {
  if (m.role === 'user') return { user: true, text: m.content, calls: [] }
  const texts = m.blocks.filter(b => typeof b.text === 'string').map(b => String(b.text))
  const parts = (texts.length ? texts : [m.content]).flatMap(x => splitUiTags(x, names))
  return { user: false, text: parts.flatMap(p => ('text' in p ? [p.text] : [])).join('\n'), calls: parts.flatMap(p => ('tag' in p ? [{ tag: p.tag, props: p.props }] : [])), ...(m.blocks.some(b => b.type === 'stage' && b.background) ? { stage: true } : {}) }
}
/** 아직 치는 중인 답 — 지금까지 나온 화면 수와 사진. 글이 그 자리에 닿을 때 배경이 바뀐다. */
export type Reached = { screens: number; photos: string[] }
/** 보이는 메시지들 → 모습을 정할 재료. 따로 온 사진(인트로·답 끝)은 바로 앞 글에 붙인다. */
export function momentsOf(list: readonly Msg[], names: ReadonlySet<string>, photosOf: (m: Msg) => string[], typing: (m: Msg) => Reached | null): RoomMoment[] {
  const out: RoomMoment[] = []
  for (const m of list) {
    if (m.kind === 'photo') {
      if (!scenePhoto(m)) continue
      const last = out.at(-1)
      if (last && !last.user) out[out.length - 1] = { ...last, photos: [...(last.photos ?? []), m.content] }
      else out.push({ user: false, text: '', calls: [], photos: [m.content] })
      continue
    }
    if (m.kind !== 'text') continue
    let hit = memo.get(m)
    if (!hit) memo.set(m, hit = readMoment(m, names))
    const at = typing(m), stage = m.blocks.find(b => b.type === 'stage' && typeof b.background === 'string')?.background as string | undefined   // '배경'으로 표시한 사진 — 그 답의 첫 사진으로 친다
    out.push(at ? { user: hit.user, text: '', calls: hit.calls.slice(0, at.screens), photos: at.photos } : { ...hit, photos: [...(stage ? [stage] : []), ...photosOf(m)] })
  }
  return out
}
