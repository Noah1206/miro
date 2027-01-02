'use client'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { mergeStyles, resolveStage, splitUiTags, STAGE_STYLE, type PhotoPlace, type RoomMoment, type RoomState, type RoomStyle, type StageAct, type StageSet, type StageState } from '@miro/domain'
import { RoomScreen, useUiRoom } from '@/components/ui-inline'
import { characterImageSources, ownImagePath } from '@/lib/character-image'
import { isUnveilPhoto, VEILED_SRC } from '@/lib/unveil-photo'
import { useT } from '@/lib/i18n/client'
import type { Msg } from './messages'
import type { Segment } from './reply-segments'
import { roomCode, roomCss } from './room-css'
import styles from './chat.module.css'

/** 1/2 제작자가 꾸민 대화방을 그린다 — 어떤 모습일지는 domain resolveRoom 이, 색과 크기는 room-css 가 정한다. 대화방과 만들기 미리보기가 같이 쓴다. */
/** 상황 사진이 갈 곳. 화면에 맡겼는데 사진을 쓰는 화면이 없으면 글 사이 그대로 — 사진이 통째로 사라지지 않게. */
export const photoPlace = (style: RoomStyle, usesPhoto: boolean): PhotoPlace => style.bg?.photos === 'jsx' && !usesPhoto ? 'inline' : style.bg?.photos ?? 'inline'
/**
 * 유저가 화면 설정에서 고른 사진 자리를 작품의 모습 위에 얹는다. 배경·크게 따로는 사진이 가려지지 않게 위쪽을 비운다(작품이 정한 값이 있으면 그대로).
 * 아직 나온 사진이 없으면 대표 사진으로 — 왼쪽 칸이 비어 보이지 않게.
 */
export function withPhotoChoice(state: RoomState, chosen: PhotoPlace | '', portrait: string | null | undefined): RoomState {
  const bg = { ...state.style.bg, ...(chosen ? { photos: chosen } : {}) }, big = bg.photos === 'side' || bg.photos === 'back'
  if (bg.clear === undefined && (bg.photos === 'side' || chosen === 'back')) bg.clear = 40
  return { ...state, style: { ...state.style, bg }, photo: state.photo ?? (big && !bg.image && !state.stage && portrait && portrait !== VEILED_SRC && !isUnveilPhoto(portrait) && ownImagePath(portrait) ? portrait : null) }
}
/** 장소와 인물 그림을 올린 작품 — 지금까지의 대사와 태그를 따라 장면을 세우고, 글이 아래쪽에 오는 모습을 바닥에 깐다. */
export function withStage(state: RoomState, set: StageSet | undefined, moments: readonly RoomMoment[]): RoomState {
  return set ? { ...state, stage: resolveStage(set, moments.flatMap(m => m.acts ?? [])), style: mergeStyles([STAGE_STYLE, state.style]) } : state
}
/** 나뉜 답 → 장면이 바뀌는 순서. lead: 작품 이름으로 온 대사의 진짜 인물(여럿 나오는 작품). */
export const actsOf = (segments: readonly Segment[], name: string, lead?: string): StageAct[] => segments.flatMap((seg): StageAct[] => seg.kind === 'bubble' ? [{ say: seg.speaker === name && lead ? lead : seg.speaker, self: seg.speaker === name && !lead }] : seg.kind === 'screen' ? [{ call: seg.paragraphs[0]!.screen! }] : [])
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

/** 글 칸(transcript) 밖, 방에 바로 그린다 — 장면 방의 글 칸은 위쪽이 흐려지게 지우므로(마스크), 그 안에 있으면 배경까지 지워진다. */
function InRoom({ children }: { children: ReactNode }) {
  const at = useRef<HTMLElement>(null), [host, setHost] = useState<Element | null>(null)
  useEffect(() => { setHost(at.current!.closest(`.${styles.main}`)) }, [])
  return <><i ref={at} hidden />{host && createPortal(children, host)}</>
}

/** 인물이 서는 자리 — 가운데에서 얼마나 비키는지(사람 폭의 비율). */
const SPOTS = [[0], [-.5, .5], [-.8, 0, .8]] as const
/** 장소 위에 선 인물들 — 말하는 사람은 밝고 나머지는 어둡다. 그림의 가로세로 비율을 알아야 어떤 그림이든 머리가 같은 높이에 온다. */
function Cast({ cast }: { cast: StageState['cast'] }) {
  const [ratio, setRatio] = useState<Record<string, number>>({})
  const read = (src: string, img: HTMLImageElement | null) => { if (img?.naturalWidth && ratio[src] === undefined) setRatio(r => ({ ...r, [src]: img.naturalWidth / img.naturalHeight })) }
  return <div className={styles.stageCast} data-n={cast.length}>{cast.map((c, i) => <img key={c.who} ref={el => { if (el?.complete) read(c.image, el) }} onLoad={e => read(c.image, e.currentTarget)} alt="" src={characterImageSources(c.image, 'detail').src} srcSet={characterImageSources(c.image, 'detail').srcSet} sizes="720px"
    className={styles.stagePerson} data-room-person data-who={c.who} data-mood={c.mood} data-on={c.on || undefined} style={{ ['--ratio' as string]: ratio[c.image] ?? .6, ['--spot' as string]: SPOTS[cast.length - 1]![i], zIndex: c.on ? 1 : 0 }} />)}</div>
}

/** 대화 뒤에 깔리는 것 — 색 → 사진(지금 장면 사진, 없으면 정해 둔 사진이나 장소) → 인물 → 제작자 화면 → 어둡게. 스타일도 여기서 함께 넣는다. */
export function RoomBackdrop({ state, room = '' }: { state: RoomState; /** 만들기 미리보기의 범위 선택자 — 방 밖에 뜨는 것도 그 안의 것만 꾸민다. */ room?: string }) {
  const { kit, setup } = useUiRoom(), code = setup?.code
  const style = useMemo(() => (code ? mergeStyles([state.style, code.style]) : state.style), [state.style, code])
  const { bg } = style, drawn = state.background && kit?.comps[state.background.tag] ? state.background : null
  const at = photoPlace(style, !!setup?.usesPhoto), side = at === 'side', back = at === 'back' || at === 'both' || side
  // 장소가 있는 작품은 이번 답에 사진이 나왔을 때만 그 사진이 화면을 채우고, 다음 답에서 장소와 인물로 돌아온다.
  const moving = back && (!state.stage || state.photos.length > 0) && state.photo, stage = moving ? undefined : state.stage
  // 모습마다 따로 정한 배경 사진은 장소보다 먼저, 늘 깔리는 기본 사진은 장소보다 뒤.
  const fixed = bg?.image, always = setup?.looks.find(l => l.when === 'base')?.style.bg?.image, image = moving || (stage?.place && (!fixed || fixed === always) ? stage.place.image : fixed), scene = !!(image || drawn || stage)
  // 크게 따로 — 넓은 화면에서는 대화 뒤에 사진이 없으므로 보통 방의 색으로, 좁은 화면에서는 배경 방식과 같은 색으로.
  const css = useMemo(() => side ? `@media (min-width:1100px){${roomCss({ ...style, bg: { ...style.bg, clear: undefined } }, false, true, room)}}\n@media (max-width:1099.98px){${roomCss(style, scene, false, room)}}` : roomCss(style, scene, false, room), [style, scene, side, room])
  const own = useMemo(() => (code ? roomCode(code) : ''), [code])
  return <>
    {(css || own) && <style dangerouslySetInnerHTML={{ __html: `${css}\n${own}` }} />}
    {/* 제작자 코드의 조건(.room[data-look=…])이 읽는 지금 상태 */}
    {own && <i hidden data-room-state data-look={state.look ?? '기본'} data-place={state.stage?.place?.name} data-speaker={state.stage?.speaker ?? undefined} data-photo={moving ? '' : undefined} />}
    {state.stage ? <InRoom>{layers()}</InRoom> : layers()}
  </>
  function layers() {
    return (bg?.color || scene || side || own.includes('data-room-bg')) && <div className={styles.roomBg} data-room-bg={scene ? 'scene' : 'color'} data-room-layout={side ? 'side' : undefined} data-room-stage={state.stage ? '' : undefined} aria-hidden style={{ backgroundColor: bg?.color }}>
      {image && <BackPhoto src={image} style={{ fit: moving ? 'auto' : 'cover', ...(moving ? { focus: 'top' } : {}), ...(stage?.cast.length ? { blur: 4 } : {}), ...bg }} />}
      {!!stage?.cast.length && <Cast cast={stage.cast} />}
      {drawn && <div key={drawn.tag} className={styles.roomBgLayer}><RoomScreen call={drawn} live={false} photoBehind={!!image} height="100%" /></div>}
      {state.stage && <div className={styles.stageShade} data-room-shade />}
      {scene && !!bg?.dim && <div className={styles.roomBgDim} style={{ opacity: bg.dim / 100 }} />}
    </div>
  }
}

/** 화면 위쪽에 떠 있는 것 — 시간·장소·관계처럼 늘 보이는 정보. 글을 올려 읽어도 그 자리에 있다. */
export function RoomTops({ calls }: { calls: RoomState['tops'] }) {
  const { kit } = useUiRoom(), shown = calls.filter(c => kit?.comps[c.tag])
  return shown.length ? <InRoom><div className={styles.roomTops} data-room-top>{shown.map(c => <RoomScreen key={c.tag} call={c} live />)}</div></InRoom> : null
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
export type Reached = { screens: number; photos: string[]; acts?: StageAct[] }
/** 보이는 메시지들 → 모습을 정할 재료. 따로 온 사진(인트로·답 끝)은 바로 앞 글에 붙인다. */
export function momentsOf(list: readonly Msg[], names: ReadonlySet<string>, photosOf: (m: Msg) => string[], typing: (m: Msg) => Reached | null, acts?: (m: Msg) => StageAct[]): RoomMoment[] {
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
    out.push(at ? { user: hit.user, text: '', calls: hit.calls.slice(0, at.screens), photos: at.photos, acts: at.acts } : { ...hit, photos: [...(stage ? [stage] : []), ...photosOf(m)], ...(acts && !hit.user ? { acts: acts(m) } : {}) })
  }
  return out
}
