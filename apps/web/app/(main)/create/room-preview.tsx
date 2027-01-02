'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { LOOK_RESET, LOOK_TAG, mergeStyles, readLiteral, resolveRoom, type RoomCall, type RoomLook, type RoomMoment, type RoomPart, type RoomState } from '@miro/domain'
import { Emphasis } from '@/components/scene/emphasis'
import { useToast } from '@/components/ui'
import { RoomScreen, UiRoomPreview, withValue } from '@/components/ui-inline'
import { useT } from '@/lib/i18n/client'
import type { UiKit } from '@/lib/ui-kit'
import type { RoomSetup } from '@/lib/ui-screens'
import glass from '@/components/chat-composer-glass.module.css'
import side from '@/components/chat-side.module.css'
import menu from '@/components/room-menu.module.css'
import { RoomSide } from '../chat/[sessionId]/room-side'
import { SuggestList } from '../chat/[sessionId]/suggest-replies'
import chat from '../chat/[sessionId]/chat.module.css'
import { partAt, partBox } from '../chat/[sessionId]/room-css'
import { photoPlace, RoomBackdrop, RoomFloats } from '../chat/[sessionId]/room-scene'
import { chosen, field, groupOf, note, pill, type CondSource, type Part } from './room-look-editor'
import { sampleCalls, SAMPLE_SCENES, sceneAt } from './room-sample'
import { SelectField } from './settings-controls'

/** 올린 상황 사진이 없을 때 보여 줄 그림 — 예시 장면마다 한 장. */
const SAMPLES = ['#8a7a6a,#3f342c', '#b56a5c,#4a1f1c', '#3b4a6b,#141b2d', '#f0cf9a,#8a5a34'].map(c => { const [a, b] = c.split(','); return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="${a}"/><circle cx="150" cy="130" r="58" fill="${b}"/><path d="M40 400c0-110 50-180 110-180s110 70 110 180z" fill="${b}"/></svg>`)}` })
/** '사진·음악' 탭에 지금 올라 있는 상황 사진(저장 전이라도) — 일반 사진부터. */
function uploadedPhotos(): string[] {
  try {
    const all = JSON.parse(document.querySelector<HTMLInputElement>('.create-page input[name="situationImages"]')?.value || '[]') as Array<{ image?: string; adult?: boolean }>
    return [...all.filter(x => !x.adult), ...all.filter(x => x.adult)].flatMap(x => (x.image ? [x.image] : [])).slice(0, 12)
  } catch { return [] }
}
type Turn = { scene: number; said: string }
/** 디자인 시험 — 보낸 만큼 쌓인 장면과, 손으로 바꿔 본 값(다음 장면으로 넘어가면 그 장면의 값으로 돌아간다). */
type Test = { on: boolean; turns: Turn[]; values: Record<string, string>; /** 더한 대화 횟수 */ more: number; /** 고른 AI 모습 — null 이면 장면대로 */ ai: string | null }
const TEST: Test = { on: false, turns: [{ scene: 0, said: '' }], values: {}, more: 0, ai: null }
/** 화면에 남겨 두는 장면 수 — JSX 화면은 하나하나가 iframe 이라 계속 쌓지 않는다. */
const KEEP = 6
const plain = (def: string) => { const v = readLiteral(def, 0)?.value; return typeof v === 'string' ? v : def }
const typed = (text: string): unknown => { const r = readLiteral(text, 0); return r && r.end === text.length ? r.value : text }
const shown = (v: unknown) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v))
const parts = (line: string) => ({ say: line.replace(/\*[^*]+\*/g, '').trim(), act: /\*([^*]+)\*/.exec(line)?.[1] ?? '' })

const Icon = ({ d, size }: { d: string; size?: number }) => <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>

/**
 * 만들기 미리보기 — 대화방과 같은 스타일 파일·같은 규칙으로 그리고, 내용은 미리 넣어 둔 예시 대화(room-sample)다.
 * 고치는 동안에는 모든 요소가 든 장면이 보이고, '디자인 시험해 보기'를 누르면 말을 보낼 때마다 다음 장면이 이어진다. AI 는 부르지 않는다.
 */
export function RoomPreview({ kit, setup, source, looks, at, part, screen, name, height, compact, onPart, onError }: {
  /** 좁은 창 — 작게 줄여 그리고, 입력창은 그것을 고칠 때만 보인다. */
  compact: boolean
  kit: UiKit | null; setup: RoomSetup; source: CondSource; looks: RoomLook[]; at: number; /** 고치는 중인 요소 — 테두리로 보여 준다. */ part: Part | null
  /** 지금 펼쳐 놓은 화면 — 정한 자리에 그린다. */
  screen: { tag: string; place: 'reply' | 'background' | 'float' } | null
  name: string; height: string; onPart: (p: Part) => void; onError: (text: string | null) => void
}) {
  const t = useT(), toast = useToast()
  const [test, setTest] = useState<Test>(TEST), testing = test.on
  const [draft, setDraft] = useState(''), [pending, setPending] = useState<string | null>(null), [suggest, setSuggest] = useState(false)
  const [saved, setSaved] = useState<Record<string, unknown>>({})
  const [album, setAlbum] = useState<string[]>(SAMPLES), [shot, setShot] = useState(0)
  useEffect(() => { const mine = uploadedPhotos(); if (mine.length) setAlbum(mine) }, [])
  const root = useRef<HTMLDivElement>(null), end = useRef<HTMLDivElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  // ── 예시 대화 ──
  const scripted = (n: number) => t(SAMPLE_SCENES[sceneAt(n)]!.user)
  const turns: Turn[] = testing ? test.turns : [{ scene: 0, said: '' }, { scene: 1, said: scripted(1) }]
  const photoOf = (x: Turn, i: number) => album[(testing ? x.scene : shot + i) % album.length]!
  const photo = photoOf(turns.at(-1)!, turns.length - 1)
  const conds = [...setup.looks, ...setup.screens].flatMap(x => x.conds ?? []), aiLooks = setup.looks.filter(l => l.when === 'ai').map(l => l.name)
  const vars = [...new Map(conds.flatMap(c => (c.on === 'value' ? [[`${c.tag}.${c.prop}`, c] as const] : []))).entries()], keys = [...new Set(conds.flatMap(c => (c.on === 'saved' ? [c.key] : [])))]
  const hasTurn = conds.some(c => c.on === 'turn')
  const defOf = (tag: string, prop: string) => plain(source.tags.find(x => x.tag === tag)?.props.find(p => p.name === prop)?.def ?? '')
  const placeOf = (tag: string) => setup.screens.find(s => s.tag === tag)?.place ?? 'reply'
  const calls = turns.map((x): RoomCall[] => sampleCalls(x.scene, x.said, name, source.tags, setup.screens, aiLooks))
  if (testing) {
    const forced = new Map<string, Record<string, unknown>>(), now = calls.length - 1
    for (const [k, c] of vars) if (test.values[k] !== undefined) forced.set(c.tag, { ...forced.get(c.tag), [c.prop]: typed(test.values[k]!) })
    calls[now] = [...(test.ai === null ? [] : [{ tag: LOOK_TAG, props: { name: test.ai || LOOK_RESET } }]), ...calls[now]!.filter(c => test.ai === null || c.tag !== LOOK_TAG).map(c => ({ ...c, props: { ...c.props, ...forced.get(c.tag) } }))]
    // 이 장면에서 부르지 않은 화면의 값 — 앞 장면에서 채운 것으로 둔다.
    const absent = [...forced].filter(([tag]) => !calls[now]!.some(c => c.tag === tag)).map(([tag, props]) => ({ tag, props }))
    if (absent.length) calls[now] = [...absent, ...calls[now]!]
  }
  const words = (n: number) => { const s = SAMPLE_SCENES[n]!; return [s.narration, s.dialogue, s.thought, s.action, s.status].map(x => t(x)).join('\n') }
  const moments = (): RoomMoment[] => [
    ...Array.from({ length: test.more }, () => ({ user: true, text: '', calls: [] })),
    ...turns.flatMap((x, i): RoomMoment[] => [...(i ? [{ user: true, text: x.said, calls: [] }] : []), { user: false, text: words(x.scene), calls: calls[i]!, photos: [photoOf(x, i)] }]),
  ]
  const scene = testing ? resolveRoom(setup.screens, setup.looks, moments(), saved)
    : { style: mergeStyles([looks[0]!.style, ...(at > 0 && looks[at] ? [looks[at]!.style] : [])]), background: screen?.place === 'background' ? { tag: screen.tag, props: {} } : null, tail: [], floats: screen?.place === 'float' ? [{ tag: screen.tag, props: {} }] : [], values: {} as RoomState['values'] }
  const state: RoomState = { ...scene, photo, photos: [photo] }, place = photoPlace(state.style, setup.usesPhoto)
  const inReply = (i: number): RoomCall[] => !testing && !part ? (i === 0 && screen?.place === 'reply' ? [{ tag: screen.tag, props: {} }] : []) : !testing && i ? [] : calls[i]!.filter(c => c.tag !== LOOK_TAG && placeOf(c.tag) === 'reply')
  const nowAi = calls.at(-1)!.find(c => c.tag === LOOK_TAG)?.props.name

  // ── 시험: 보내면 다음 장면 ──
  const send = (text: string) => {
    if (pending !== null) return
    const said = text.trim() || scripted(test.turns.length)
    setDraft(''); setSuggest(false); setPending(said)
    timer.current = setTimeout(() => { setPending(null); setTest(x => ({ ...x, turns: [...x.turns, { scene: sceneAt(x.turns.length), said }], values: {}, ai: null })) }, 700)
  }
  const begin = () => { setTest({ ...TEST, on: true }); setSaved({}) }
  const stop = () => { clearTimeout(timer.current); setTest(TEST); setSaved({}); setPending(null); setDraft(''); setSuggest(false) }
  const undo = () => { if (testing && pending === null) setTest(x => (x.turns.length > 1 ? { ...x, turns: x.turns.slice(0, -1), values: {}, ai: null } : x)) }
  const edit = (p: Partial<Test>) => setTest(x => ({ ...x, ...p }))
  // 화면 속 버튼 — 시험 중이면 그 말로 이어 가고, 고치는 중이면 무슨 말을 보낼지만 알려 준다.
  const compose = useRef<(d: { text: string; how: string }) => void>(() => {})
  compose.current = d => {
    if (!testing) toast(d.how === 'send' ? t('유저가 보낼 말: {text}', { text: d.text }) : t('입력창에 채울 말: {text}', { text: d.text }))
    else if (d.how === 'send') send(d.text)
    else setDraft(x => (x ? `${x} ${d.text}` : d.text))
  }
  useEffect(() => {
    const on = (e: Event) => compose.current((e as CustomEvent<{ text: string; how: string }>).detail)
    window.addEventListener('miro:compose', on)
    return () => window.removeEventListener('miro:compose', on)
  }, [])
  // 시험 중에는 늘 맨 아래를 본다 — 사진과 화면(iframe)은 조금 뒤에 키가 자라므로 3초 동안 따라간다. 끝내면 처음으로.
  useEffect(() => {
    const s = end.current?.parentElement
    if (!s) return
    if (!testing) { s.scrollTop = 0; return }
    const grow = new ResizeObserver(() => { s.scrollTop = s.scrollHeight }), off = setTimeout(() => grow.disconnect(), 3000)
    for (const el of Array.from(s.children)) grow.observe(el)
    return () => { clearTimeout(off); grow.disconnect() }
  }, [testing, test.turns.length, pending, suggest])
  // 고치는 요소가 미리보기 밖으로 밀려나 있으면 보이게 한다.
  useEffect(() => {
    const scroller = end.current?.parentElement, el = !testing && part && part !== 'bg' ? root.current?.querySelector<HTMLElement>(partBox(part)) : null
    if (!scroller || !el || !scroller.contains(el)) return
    const a = scroller.getBoundingClientRect(), b = el.getBoundingClientRect()
    if (b.top < a.top + 64 || b.bottom > a.bottom - 120) scroller.scrollTop += b.top - a.top - 90
  }, [part, testing])
  const outline = useMemo(() => (part && part !== 'bg' && !testing ? `${partBox(part).split(',').map(x => `[data-room-preview] ${x}`).join(',')}{outline:2px dashed var(--color-accent)!important;outline-offset:2px}` : ''), [part, testing])
  // 대화를 가리는 요소(떠 있는 창·알림·효과…)는 골랐을 때, 그리고 같은 묶음을 고치는 동안 이미 꾸민 것만 나타난다.
  const wide = !testing && (part === 'side' || part === 'wallet'), group = part ? groupOf(part) : 'bg'
  const show = (p: RoomPart) => !testing && (part === p || p !== 'effect' && groupOf(p) === group && !!state.style.parts?.[p])
  const withComposer = testing || !compact || group === 'type' || part === 'bg' || wide
  const zoom = wide ? .42 : place === 'side' && !compact ? .6 : compact ? .8 : 1
  const line = { display: 'grid', gap: 4, minWidth: 0, fontSize: 13, color: 'var(--color-text-secondary)' } as const
  // 시험 칸이 늘어난 만큼 미리보기를 줄여 둘 다 한 화면에 보이게. 좁은 창에서는 줄이지 않고, 붙어 있던 것을 풀어 아래로 내려 보게 한다(globals.css).
  const rows = testing ? Math.ceil((vars.length + keys.length + Number(hasTurn) + Number(aiLooks.length > 0)) / 2) : 0
  const tall = !testing ? height : compact ? 'min(64dvh, 560px)' : `max(220px, calc(${height} - ${rows * 76 + 30}px))`
  const bubble = (text: string) => <div className={chat.messageLine} data-message-role="user"><div className={chat.userRow}><p className={chat.userBubble}><Emphasis text={text} /></p></div></div>
  const reply = (x: Turn, i: number) => {
    const s = SAMPLE_SCENES[x.scene]!, last = i === turns.length - 1, big = testing || show('photo')
    return <div key={i} style={{ display: 'contents' }}>
      {i > 0 && bubble(x.said)}
      {s.marker && <div className={chat.storyDateMarker}><span>{t(s.marker)}</span></div>}
      <div className={chat.messageLine} data-message-role="character"><div className={chat.turnCard}>
        <div className={`${chat.reply} ${chat.flow}`}>
          <div className={chat.flowText} data-narration><p>{t(s.narration)}</p></div>
          {(place === 'inline' || place === 'both' || show('photo')) && <div className={chat.inlinePhotos}><img src={photoOf(x, i)} alt={t('상황 사진')} className={chat.photo} style={big ? undefined : { width: '45%' }} /></div>}
          <div className={chat.flowText}><p className={chat.flowLine}><strong style={{ fontWeight: 700 }}>{name}</strong> | &quot;{t(s.dialogue)}&quot;</p><p className={chat.thought}>{t(s.thought)}</p><p>{t(s.action)}</p></div>
          {inReply(i).map(c => <div key={c.tag} className={chat.uiScreen}><RoomScreen call={c} live={last || !testing} photos={last ? undefined : [photoOf(x, i)]} onError={onError} /></div>)}
        </div>
        {last && state.tail.map(c => <div key={c.tag} className={chat.uiScreen}><RoomScreen call={c} live onError={onError} /></div>)}
        <details className={chat.statusCard} open><summary onClick={e => e.preventDefault()}>INFO</summary><pre className={chat.statusText}>{t(s.status)}</pre><ul className={chat.statusStats}><li style={{ flexWrap: 'wrap' }}><span>{t('호감')}</span><b>{s.gauge}</b><i aria-hidden style={{ flexBasis: '100%', height: 4, borderRadius: 2, background: 'var(--color-surface-3)', overflow: 'hidden', display: 'block' }}><i style={{ display: 'block', width: `${s.gauge}%`, height: '100%', background: 'var(--color-accent)' }} /></i></li></ul></details>
        {last && (!testing || i > 0) && <div className={chat.turnPhotoRow}><button type="button" className={chat.turnPhoto} aria-label={t('되돌리기')} onClick={undo}><Icon d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></button></div>}
      </div></div>
    </div>
  }
  const from = Math.max(0, turns.length - KEEP)
  return <div className="stack" data-room-testing={testing || undefined} style={{ gap: 12 }}>
    <div ref={root} data-room-preview data-chat-theme="miro" aria-label={t('대화방 미리보기')} role="group" style={{ position: 'relative', height: tall, overflow: 'hidden', contain: 'layout paint', borderRadius: 10, border: '1px solid var(--color-border)', ['--composer-h' as string]: withComposer ? '118px' : '0px', ['--room-h' as string]: `calc((${tall}) / ${zoom})` }}
      onClickCapture={e => { const el = e.target as Element; if (testing) { if (el.closest('a')) e.preventDefault(); return } if (el.closest('[data-ui-screen]')) return; e.preventDefault(); e.stopPropagation(); onPart(partAt(el)) }}>
      {outline && <style dangerouslySetInnerHTML={{ __html: outline }} />}
      <UiRoomPreview kit={kit} setup={setup} values={saved} setValue={(k, v) => setSaved(cur => withValue(cur, k, v))} photo={photo} photos={state.photos}>
        <div className={chat.main} style={{ height: '100%', minHeight: 0, padding: 0, display: 'flex', flexDirection: 'column', zoom, ...(place === 'side' && !compact ? { ['--side-w' as string]: '44%' } : {}), ...(wide ? { paddingLeft: 256 } : {}) }}>
          {wide && <>
            <aside data-chrome className={side.side} style={{ display: 'flex', position: 'absolute', top: 0, left: 0, bottom: 0 }}><RoomSide sessionId="preview" characterHref="/" hasModels /></aside>
            <div className={chat.siteHeader} style={{ display: 'flex', position: 'absolute' }}><button type="button" data-header-wallet style={walletStyle}>{t('잔액')} 1,000</button><button type="button" data-header-wallet style={walletStyle}>{t('프로필')}</button></div>
          </>}
          <div className={chat.header} role="presentation">
            <a href="#back" aria-label={t('뒤로 버튼')}><Icon d="m15 5-7 7 7 7" /></a>
            <div className={chat.headerIdentity}><div className={chat.headerTitleRow}><h1 className={chat.title} style={{ fontSize: 18 }}>{name}</h1></div></div>
            {show('bgm') && <button type="button" data-part="bgm" className={chat.toolButton} aria-label={t('음악 버튼')}><Icon d="M9 18V5l11-2v13M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM20 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z" /></button>}
            {show('voice') && <button type="button" data-part="voice" className={menu.voiceSwitch} aria-label={t('음성 스위치')}><span className={menu.voiceKnob} aria-hidden /></button>}
            <span className={chat.headerUnveil} style={{ display: 'flex' }}><button type="button" aria-label={t('19 버튼')} style={{ width: 44, height: 24, padding: '0 3px', border: 0, borderRadius: 999, background: 'var(--color-surface-3)', display: 'flex', alignItems: 'center' }}><b style={{ width: 20, height: 20, borderRadius: '50%', border: '2px solid #e02424', background: '#fff', color: '#111', fontSize: 9, lineHeight: '16px', textAlign: 'center' }}>19</b></button></span>
            <button type="button" data-part="menu" className={menu.trigger} style={{ display: 'grid' }} aria-label={t('메뉴 버튼')}><Icon size={22} d="M4 7h16M4 12h16M4 17h16" /></button>
          </div>
          {show('notice') && <div className={chat.roomNotes}><div role="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 16px', background: 'var(--color-surface-1)', color: 'var(--color-text-secondary)', fontSize: 13 }}><span><b style={{ color: 'var(--color-text-primary)' }}>{t('달라진 점')}</b> · {t('새 장면이 추가됐어요.')}</span><b style={{ color: 'var(--color-text-primary)' }}>{t('확인')}</b></div></div>}
          <div className={chat.transcript} style={{ paddingInline: 16 }}>
            <RoomBackdrop state={state} room="[data-room-preview]" />
            {show('effect') && <div aria-hidden className="chat-fx chat-fx--rain">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * .37) % 3}s`, animationDuration: `${.9 + (i % 5) * .15}s` }} />)}</div>}
            <div className={chat.messages}>
              {from === 0 && <aside className={chat.playGuide}><strong>{t('플레이 가이드')}</strong><p>{t('마음 가는 대로 말을 걸어 보세요.')}</p></aside>}
              {turns.map((x, i) => (i < from ? null : reply(x, i)))}
              {pending !== null && bubble(pending)}
              {!testing && <div className={chat.messageLine}><div data-reality-message style={{ paddingLeft: 12, borderLeft: '2px solid var(--color-accent)' }}><p className={chat.flowText} style={{ margin: 0 }}>{t('자요? 창밖에 눈이 와요.')}</p></div></div>}
              {(!testing || pending === null && turns.at(-1)!.scene === SAMPLE_SCENES.length - 1) && <aside className={chat.endingCard}><div className={chat.endingInfo}><strong>{t('엔딩 조건 달성')}</strong><p>{t('이 결말로 맺거나, 이어서 할 수 있어요.')}</p></div><div style={{ display: 'flex', gap: 6, flex: 'none' }}><button type="button" className={chat.endingSkip} onClick={() => send('')}>{t('이어서 하기')}</button><button type="button" className={chat.endingView} onClick={() => toast(t('실제 대화에서는 엔딩이 열려요.'))}>{t('엔딩 보기')}</button></div></aside>}
            </div>
            {(show('typing') || pending !== null) && <div style={{ marginTop: 16 }}><span className={chat.typingBubble} style={{ display: 'inline-flex' }}><span className={chat.typingDots}><i /><i /><i /></span></span></div>}
            {(show('suggest') || testing && suggest) && <SuggestList state={[parts(scripted(turns.length)), { say: t('정말 기다렸어?'), act: '' }, { say: '', act: t('말없이 손을 내민다') }]} onPick={(text, now) => { if (now) send(text); else { setDraft(text); setSuggest(false) } }} onClose={() => setSuggest(false)} />}
            {show('skip') && <button type="button" className={chat.openingSkip}>{t('인트로 전체 보기')}</button>}
            {show('down') && <div className={chat.toBottom}><button type="button" aria-label={t('맨 아래로')}><Icon size={20} d="M12 5v14M6 13l6 6 6-6" /></button></div>}
            {show('float') && !state.floats.length && <div className={chat.roomFloats}><div className={chat.roomFloat}><div style={{ padding: 16, borderRadius: 16, background: '#18181b', color: '#f4f4f5', fontSize: 14 }}>{t('떠 있는 창')}</div></div></div>}
            {pending === null && <RoomFloats calls={state.floats} />}
            <div ref={end} />
          </div>
          {withComposer && <div className={chat.composer} style={{ paddingInline: 12, ...(wide ? { left: 256 } : {}) }}>
            <div className={`${chat.composerForm} ${glass.surface}`}>
              {show('chip') && <div style={{ display: 'flex', marginBottom: 6 }}><span data-part="chip" style={{ padding: '4px 10px', borderRadius: 999, background: 'var(--color-accent)', color: 'var(--color-accent-on)', fontSize: 12, fontWeight: 600 }}>/{t('일기')}</span></div>}
              <div className={chat.inputRow}><button type="button" tabIndex={-1} aria-label={t('행동 쓰기 버튼')} style={{ ...toolStyle, padding: 0, flex: 'none' }}><Icon size={19} d="M12 4v16M5.1 8l13.8 8M5.1 16l13.8-8" /></button><textarea className={chat.input} readOnly={!testing} tabIndex={testing ? 0 : -1} rows={1} maxLength={500} value={draft} onChange={e => setDraft(e.target.value)} placeholder={testing ? scripted(turns.length) : t('대사, 행동, 묘사를 자유롭게…')} aria-label={t('입력창')} style={{ minHeight: 44 }}
                onKeyDown={e => { if (testing && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft) } }} /></div>
              <div className={chat.composerRow}>
                <div className={chat.composerTools}><button type="button" tabIndex={-1} data-part="model" style={toolStyle}>{t('모델')}</button><button type="button" tabIndex={-1} data-part="slash" style={toolStyle}>/</button>{show('screens') && <button type="button" tabIndex={-1} data-part="screens" style={{ ...toolStyle, border: '1px solid var(--color-border-strong)' }}>▦ {t('화면')}</button>}</div>
                <div className={chat.composerBar}><button type="button" tabIndex={testing ? 0 : -1} className={chat.suggestPill} onClick={() => setSuggest(x => !x)}><Icon d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z" /><span>{t('추천 답변')}</span></button><button type="button" tabIndex={testing ? 0 : -1} className={chat.send} aria-label={t('보내기 버튼')} onClick={() => send(draft)}><Icon d="M12 19V5M6 11l6-6 6 6" /></button></div>
              </div>
            </div>
          </div>}
          {!testing && part === 'toast' && <div style={{ position: 'absolute', top: 12, left: 0, right: 0, zIndex: 9, display: 'flex', justifyContent: 'center' }}><div data-part="toast" style={{ padding: '10px 16px', borderRadius: 6, border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-3)', color: 'var(--color-text-primary)', fontSize: 13 }}>{t('복사했어요')}</div></div>}
          {!testing && part === 'coach' && <div style={{ position: 'absolute', bottom: 130, left: 16, right: 16, zIndex: 9 }}><div data-part="coach" style={{ padding: '16px 18px', borderRadius: 18, border: '2px solid var(--color-accent)', background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', fontSize: 15, fontWeight: 700 }}>{t('여기에 말을 적어 보내요')}</div></div>}
          {!testing && part === 'sheet' && <div data-part="sheet" style={{ position: 'absolute', inset: '0 0 0 18%', zIndex: 9, padding: 16, background: 'var(--color-bg)', color: 'var(--color-text-primary)', borderLeft: '1px solid var(--color-border)' }}><strong style={{ fontSize: 16 }}>{t('화면 설정')}</strong><p style={{ margin: '12px 0', fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('대화 화면을 보기 편하게 맞춰요. 이 기기에만 저장돼요.')}</p><div style={{ padding: 12, borderRadius: 10, background: 'var(--color-surface-2)', fontSize: 14 }}>{t('글자 크기')}</div></div>}
        </div>
      </UiRoomPreview>
    </div>
    <div className="stack" style={{ gap: 8 }}>
      <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)', gap: 8 }}>
        {testing ? <button type="button" disabled={pending !== null} onClick={() => send('')} style={pill}>{t('다음 장면')}</button>
          : (place !== 'inline' || setup.usesPhoto) && <button type="button" onClick={() => setShot(n => n + 1)} style={pill}>{t('다음 장면 사진')}</button>}
        <button type="button" aria-pressed={testing} onClick={testing ? stop : begin} style={chosen(testing)}>{testing ? t('시험 끝내기') : t('디자인 시험해 보기')}</button>
      </div>
      {testing && <p style={note}>{t('미리 넣어 둔 대화로 이어져요. AI를 부르지 않아 알파가 들지 않아요.')}</p>}
      {testing && rows > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {vars.map(([k, c]) => <label key={k} style={line}><span style={{ overflowWrap: 'anywhere' }}>{c.tag} · {c.prop}</span><input value={test.values[k] ?? shown(state.values[c.tag]?.[c.prop] ?? defOf(c.tag, c.prop))} onChange={e => edit({ values: { ...test.values, [k]: e.target.value } })} style={field} /></label>)}
        {keys.map(k => <label key={k} style={line}><span style={{ overflowWrap: 'anywhere' }}>{t('저장한 값 {key}', { key: k })}</span><input value={saved[k] === undefined ? '' : shown(saved[k])} onChange={e => setSaved(cur => withValue(cur, k, e.target.value === '' ? null : typed(e.target.value)))} style={field} /></label>)}
        {hasTurn && <label style={line}><span>{t('대화 횟수')}</span><input type="number" min={turns.length - 1} max={9999} value={turns.length - 1 + test.more} onChange={e => edit({ more: Math.max(0, Math.min(9999, Number(e.target.value) || 0) - turns.length + 1) })} style={field} /></label>}
        {aiLooks.length > 0 && <label style={line}><span>{t('AI가 고른 모습')}</span><SelectField name="" value={typeof nowAi === 'string' && nowAi !== LOOK_RESET ? nowAi : ''} onChange={ai => edit({ ai })} options={[{ value: '', label: t('기본') }, ...aiLooks.map(l => ({ value: l, label: l }))]} /></label>}
      </div>}
    </div>
  </div>
}
const walletStyle = { height: 36, padding: '0 14px', border: 0, borderRadius: 999, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 15 } as const
const toolStyle = { height: 32, minWidth: 32, padding: '0 10px', border: 0, borderRadius: 999, background: 'transparent', color: 'var(--color-text-secondary)', font: 'inherit', fontSize: 13 } as const
