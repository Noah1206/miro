'use client'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { LOOK_RESET, mergeStyles, PART_CAN, UI_OPS, type PartStyle, type RoomFont, type RoomLook, type RoomPart, type RoomStyle, type UiCond, type UiOp } from '@miro/domain'
import { Switch } from '@/components/ui'
import { PhotoPlaceCards } from '@/components/photo-place'
import { msg } from '@/lib/i18n'
import { useT } from '@/lib/i18n/client'
import { PART_CLASS } from '@/lib/room-names'
import { shrinkImage } from '@/lib/shrink-image'
import type { SampleTag } from './room-sample'
import { uploadSituationImage } from './actions'
import { box, fieldFont } from './form-parts'
import { SelectField } from './settings-controls'
import { partBox, partText } from '../chat/[sessionId]/room-css'
import { tracked } from './upload-tracker'

/**
 * 1/2 대화방 꾸미기 — 사용자: 배경까지 싹 다 바꾸고, 조건에 맞으면 바뀌고, 고치면 화면에 바로 보이게.
 * 1/2 저녁 다시 디자인(사용자: "누가 봐도 AI 가 만든 디자인"): 보라 버튼과 알약 더미를 걷어 내고, 만들기의 다른 탭처럼 섹션마다 나눠 한 줄씩 적는다.
 * 요소는 '이름 · 바탕 · 글자' 표 — 색은 줄에서 바로 바꾸고, 나머지는 줄을 펼쳐 고친다. 미리보기(room-preview)에서 누르면 그 줄이 펼쳐진다.
 */
export type Part = RoomPart | 'bg'
type Group = 'top' | 'talk' | 'type' | 'window'
/** main 은 늘 보이는 줄, rest 는 '더 보기'를 눌러야 나오는 줄. */
const GROUPS: Array<{ id: Group; name: string; main: RoomPart[]; rest: RoomPart[] }> = [
  { id: 'top', name: msg('위쪽'), main: ['header', 'title'], rest: ['back', 'menu', 'unveil', 'bgm', 'voice', 'notice', 'side', 'wallet'] },
  { id: 'talk', name: msg('대화'), main: ['card', 'dialogue', 'narration', 'name', 'thought', 'user', 'status'], rest: ['action', 'userAct', 'statusTitle', 'statusBar', 'photo', 'turnBtn', 'guide', 'marker', 'contact', 'typing', 'skip', 'down', 'float', 'effect'] },
  { id: 'type', name: msg('채팅박스'), main: ['composer', 'hint', 'send'], rest: ['tools', 'narr', 'model', 'slash', 'chip', 'screens', 'suggestBtn', 'suggest'] },
  { id: 'window', name: msg('알림과 창'), main: ['toast', 'sheet', 'coach'], rest: [] },
]
const NAME: Partial<Record<RoomPart, string>> = {
  header: msg('제목줄'), title: msg('작품 이름'), back: msg('뒤로 버튼'), bgm: msg('음악 버튼'), voice: msg('음성 스위치'), unveil: msg('19 버튼'), menu: msg('메뉴 버튼'), notice: msg('안내 띠'), side: msg('왼쪽 메뉴(PC)'), wallet: msg('잔액·프로필(PC)'),
  card: msg('답 카드'), narration: msg('서술'), dialogue: msg('대사'), name: msg('이름'), thought: msg('속마음'), action: msg('행동'), user: msg('유저 말풍선'), userAct: msg('유저 행동 글'), status: msg('상태창'), statusTitle: msg('상태창 제목'), statusBar: msg('스탯 막대'), photo: msg('대화 중간 사진'), turnBtn: msg('답 아래 버튼'), guide: msg('플레이 가이드'), marker: msg('장면 전환 줄'), contact: msg('먼저 온 연락'), typing: msg('답 기다리는 점'), skip: msg('인트로 건너뛰기'), down: msg('맨 아래로 버튼'), float: msg('떠 있는 창'), effect: msg('비·눈 효과'),
  composer: msg('채팅박스'), hint: msg('안내 글'), tools: msg('도구 버튼 전체'), narr: msg('행동 쓰기 버튼'), model: msg('모델 고르기'), slash: msg('명령어 버튼'), chip: msg('고른 명령어'), screens: msg('화면 버튼'), suggestBtn: msg('추천 답변 버튼'), suggest: msg('추천 답변 카드'), send: msg('보내기 버튼'),
  toast: msg('알림'), sheet: msg('설정 창'), coach: msg('첫 안내'),
}
export const groupOf = (p: Part): Group | null => GROUPS.find(g => p !== 'bg' && (g.main.includes(p) || g.rest.includes(p)))?.id ?? null
const FONTS: Array<[RoomFont, string]> = [['sans', msg('고딕')], ['serif', msg('명조')], ['mono', msg('고정폭')]]
/** 정하지 않았을 때의 자리와, 숫자 칸에 흐리게 보여 줄 기본값. */
const SIDE: Partial<Record<RoomPart, 'center' | 'right'>> = { user: 'right', suggest: 'right', skip: 'right', down: 'right', float: 'center' }

export const label = { fontSize: 15, fontWeight: 500 } as const
export const note = { margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-secondary)' } as const
export const pill = { minHeight: 44, padding: '0 14px', borderRadius: 10, border: '1px solid var(--color-border)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', font: 'inherit', fontSize: 14 } as const
export const field = { ...box(false), width: '100%', minWidth: 0, minHeight: 52, padding: '0 16px', borderRadius: 10, fontSize: fieldFont, outline: 'none' } as const
/** 글자만 있는 버튼 — 되돌리기·바꾸기처럼 곁들이는 일. */
export const quiet = { minHeight: 44, padding: '0 4px', border: 0, background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: 14, textDecoration: 'underline', textUnderlineOffset: 3 } as const
/** 줄 추가 — 설정집·시작 설정과 같은 폭 전체 점선. */
export const addRow = { width: '100%', minHeight: 52, borderRadius: 10, border: '1.5px dashed var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', font: 'inherit', fontSize: fieldFont } as const
const rule = '1px solid var(--color-border)'
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section className="stack" style={{ gap: 14 }}><h2 style={{ margin: 0, fontSize: 18, fontWeight: 600, letterSpacing: '-.01em' }}>{title}</h2>{children}</section>
}
export const Chevron = ({ open }: { open: boolean }) => <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', transition: 'transform 180ms', transform: open ? 'rotate(180deg)' : undefined }}><path d="m6 9 6 6 6-6" /></svg>
export function Trash({ label: name, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" aria-label={name} title={name} onClick={onClick} style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, flex: 'none', padding: 0, border: 0, background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
    <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg></button>
}
/** 지운 것 되돌리기 — 코드나 색을 한 번에 잃지 않게, 지운 자리에 한 줄로 남긴다. */
export function Undo({ name, onUndo }: { name: string; onUndo: () => void }) {
  const t = useT()
  return <p role="status" style={{ ...note, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTop: rule }}>{t('{name} 지웠어요.', { name })}<button type="button" onClick={onUndo} style={quiet}>{t('되돌리기')}</button></p>
}

// ── 색·숫자 칸 ──
/** 색 한 칸 — 정하지 않았으면 지금 미리보기에 보이는 색(shown), 정한 색은 밝은 테두리로 구분한다. 비치는 요소는 빈 점선. */
function Well({ name, value, shown, onChange }: { name: string; value?: string; shown?: string; onChange: (v: string) => void }) {
  const rgb = value?.slice(0, 7) ?? shown ?? '#888888', alpha = value?.slice(7) ?? '', fill = value ?? shown
  return <label style={{ position: 'relative', display: 'grid', placeItems: 'center', width: 44, height: 44, justifySelf: 'center', cursor: 'pointer' }}>
    <span aria-hidden style={{ width: 28, height: 28, borderRadius: 8, border: value ? '2px solid var(--color-text-primary)' : fill ? '1px solid var(--color-border-strong)' : '1.5px dashed var(--color-border-strong)', background: fill ? `linear-gradient(${fill}, ${fill}), repeating-conic-gradient(var(--color-surface-3) 0 25%, transparent 0 50%) 0 0 / 10px 10px` : undefined }} />
    <input type="color" value={rgb} aria-label={name} onInput={e => onChange(e.currentTarget.value + alpha)} onChange={() => {}} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} />
  </label>
}
function Labeled({ name, children }: { name: string; children: ReactNode }) {
  return <label style={{ display: 'grid', gap: 6, minWidth: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>{name}{children}</label>
}
function NumberField({ name, value, min, max, start, unit, onChange }: { name: string; value?: number; min: number; max: number; start: number; unit: string; onChange: (v: number | undefined) => void }) {
  const [text, setText] = useState(value === undefined ? '' : String(value))
  useEffect(() => { setText(x => (x !== '' && Number(x) === value || x === '' && value === undefined ? x : value === undefined ? '' : String(value))) }, [value])
  return <Labeled name={name}><span style={{ position: 'relative', display: 'block' }}>
    <input type="number" inputMode="numeric" min={min} max={max} value={text} placeholder={String(start)} aria-label={name} style={{ ...field, paddingRight: 40 }}
      onChange={e => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value === '') onChange(undefined); else if (n >= min && n <= max) onChange(Math.round(n)) }}
      onBlur={() => { if (text === '') return; const n = Math.round(Math.min(max, Math.max(min, Number(text) || min))); setText(String(n)); onChange(n) }} />
    <span aria-hidden style={{ position: 'absolute', right: 14, top: 0, height: 52, display: 'flex', alignItems: 'center', fontSize: 13 }}>{unit}</span>
  </span></Labeled>
}
function Pick<V extends string>({ name, value, options, onChange }: { name: string; value: V; options: ReadonlyArray<readonly [V, string]>; onChange: (v: V) => void }) {
  const t = useT()
  return <Labeled name={name}><SelectField name="" value={value} onChange={v => onChange(v as V)} options={options.map(([k, text]) => ({ value: k, label: t(text) }))} /></Labeled>
}

// ── 조건 ──
export type CondSource = { tags: SampleTag[]; keys: string[] }
const OPS: Record<UiOp, string> = { '<=': msg('이하'), '>=': msg('이상'), '=': msg('같음'), '!=': msg('다름'), has: msg('들어 있음') }
export function CondEditor({ conds, source, onChange }: { conds: UiCond[]; source: CondSource; onChange: (c: UiCond[]) => void }) {
  const t = useT(), list = useId()
  const values = source.tags.flatMap(x => x.props.map(p => ({ value: `${x.tag}.${p.name}`, label: `${x.tag} · ${p.name}` })))
  // 처음 고르는 값은 숫자부터 — '이름이 몇 이하' 같은 말이 안 되는 조건으로 시작하지 않게.
  const all = source.tags.flatMap(x => x.props.map(p => ({ tag: x.tag, ...p }))), lead = all.find(p => p.type === 'number') ?? all[0]
  const fresh = (on: UiCond['on']): UiCond => on === 'value' ? { on, tag: lead?.tag ?? '', prop: lead?.name ?? '', op: lead?.type === 'number' ? '<=' : '=', to: '' } : on === 'saved' ? { on, key: source.keys[0] ?? '', op: '=', to: '' } : on === 'word' ? { on, words: [] } : { on, from: 5 }
  const kinds = [...(values.length ? [{ value: 'value', label: t('화면의 값') }] : []), { value: 'word', label: t('나온 말') }, { value: 'turn', label: t('대화 횟수') }, { value: 'saved', label: t('버튼이 저장한 값') }]
  const put = (i: number, c: UiCond) => onChange(conds.map((x, k) => (k === i ? c : x)))
  return <div className="stack" style={{ gap: 0 }}>
    {conds.map((c, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 44px', gap: 4, alignItems: 'start', padding: '0 0 12px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
        <div style={{ flex: '1 1 140px' }}><SelectField name="" value={c.on} onChange={v => put(i, fresh(v as UiCond['on']))} options={kinds} /></div>
        {c.on === 'value' && <div style={{ flex: '2 1 180px' }}><SelectField name="" value={`${c.tag}.${c.prop}`} onChange={v => { const at = v.indexOf('.'); put(i, { ...c, tag: v.slice(0, at), prop: v.slice(at + 1) }) }} options={values.some(v => v.value === `${c.tag}.${c.prop}`) ? values : [{ value: `${c.tag}.${c.prop}`, label: t('지워진 값') }, ...values]} /></div>}
        {c.on === 'saved' && <div style={{ flex: '2 1 140px' }}><input value={c.key} list={list} maxLength={64} aria-label={t('저장한 이름')} placeholder={t('저장한 이름')} onChange={e => put(i, { ...c, key: e.target.value })} style={field} /><datalist id={list}>{source.keys.map(k => <option key={k} value={k} />)}</datalist></div>}
        {(c.on === 'value' || c.on === 'saved') && <>
          <input value={c.to} maxLength={60} aria-label={t('비교할 값')} placeholder={t('예) 30')} onChange={e => put(i, { ...c, to: e.target.value })} style={{ ...field, flex: '1 1 90px', width: 'auto' }} />
          <div style={{ flex: '1 1 110px' }}><SelectField name="" value={c.op} onChange={v => put(i, { ...c, op: v as UiOp })} options={UI_OPS.map(o => ({ value: o, label: t(OPS[o]) }))} /></div>
        </>}
        {c.on === 'word' && <input defaultValue={c.words.join(', ')} maxLength={200} aria-label={t('낱말')} placeholder={t('쉼표로 나눠 적어요. 예) 숲, 나무')} onChange={e => put(i, { on: 'word', words: e.target.value.split(',').map(w => w.trim()).filter(Boolean) })} style={{ ...field, flex: '3 1 200px', width: 'auto' }} />}
        {c.on === 'turn' && <label style={{ flex: '3 1 200px', display: 'flex', alignItems: 'center', gap: 10, fontSize: 15 }}><input type="number" min={1} max={9999} value={c.from || ''} aria-label={t('대화 횟수')} onChange={e => put(i, { on: 'turn', from: Number(e.target.value) })} style={{ ...field, width: 96 }} />{t('번째 말부터')}</label>}
      </div>
      <div style={{ paddingTop: 4 }}><Trash label={t('조건 빼기')} onClick={() => onChange(conds.filter((_, k) => k !== i))} /></div>
    </div>)}
    {conds.length > 1 && <p style={{ ...note, paddingBottom: 12 }}>{t('조건이 모두 맞아야 바뀌어요.')}</p>}
    {conds.length < 5 && <button type="button" onClick={() => onChange([...conds, fresh(values.length && !conds.length ? 'value' : 'word')])} style={addRow}>{t('+ 조건 추가')}</button>}
  </div>
}

// ── 모습 ──
export const lookName = (l: RoomLook) => (l.when === 'base' ? msg('기본') : l.name)
/** 목록 한 줄에 적는 '바뀌는 때' 요약. */
function whenText(l: RoomLook, t: ReturnType<typeof useT>): string {
  if (l.when === 'base') return t('늘 보이는 모습')
  const conds = (l.conds ?? []).flatMap(c => c.on === 'word' ? (c.words.length ? [t('‘{word}’ 말이 나오면', { word: c.words.join(', ') })] : []) : c.on === 'turn' ? [t('{n}번째 말부터', { n: c.from })] : c.to ? [`${c.on === 'value' ? c.prop : c.key} ${c.to} ${t(OPS[c.op])}`] : [])
  return [...(l.guide?.trim() ? [l.guide.trim()] : []), ...(conds.length ? [conds.join(' + ')] : [])].join(' · ')
}
/** 그 모습의 색으로 그린 작은 대화방. */
function LookThumb({ style }: { style: RoomStyle }) {
  const { bg, parts = {} } = style, bar = (w: string, c: string, end = false) => <span style={{ display: 'block', width: w, height: 7, borderRadius: 2, background: c, marginLeft: end ? 'auto' : undefined }} />
  return <span aria-hidden style={{ display: 'grid', alignContent: 'center', gap: 4, width: 52, height: 38, flex: 'none', padding: '0 7px', borderRadius: 7, border: rule, background: bg?.image ? `center / cover url(${JSON.stringify(bg.image)})` : bg?.color ?? 'var(--color-surface-1)' }}>
    {bar('78%', parts.card?.bg ?? 'var(--color-surface-3)')}{bar('46%', parts.user?.bg ?? 'var(--color-lavender-600)', true)}</span>
}

export function LookEditor({ looks, at, part, source, limit, backdrop, scenery, staged, show, photo, onLooks, onAt, onPart }: {
  /** 장소와 인물 — 모든 모습이 같이 쓴다. */
  scenery: ReactNode; /** 장소나 인물이 있다 — 상황 사진은 화면 전체가 기본이 된다. */ staged: boolean; /** 이 탭이 열려 있다 — 미리보기가 그려져 있어 지금 색을 읽을 수 있다. */ show: boolean
  /** 장소 그림이나 배경 자리에 그리는 화면이 있다 — 사진이 없어도 어둡게 할 것이 있다. */
  backdrop: boolean
  /** 사진 자리 그림에 쓸 사진(없으면 데모 사진). */
  photo?: string
  /** 맨 앞은 늘 기본 모습. */
  looks: RoomLook[]; at: number; part: Part; source: CondSource; limit: number
  onLooks: (f: (l: RoomLook[]) => RoomLook[]) => void; onAt: (i: number) => void; onPart: (p: Part) => void
}) {
  const t = useT(), look = looks[at] ?? looks[0]!, uid = useId(), root = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const [gone, setGone] = useState<{ look: RoomLook; at: number } | null>(null), [more, setMore] = useState<readonly Group[]>([])
  const patch = (p: Partial<RoomLook>) => onLooks(ls => ls.map((l, i) => (i === at ? { ...l, ...p } : l)))
  const setStyle = (f: (s: RoomStyle) => RoomStyle) => onLooks(ls => ls.map((l, i) => (i === at ? { ...l, style: f(l.style) } : l)))
  const setBg = (p: Partial<NonNullable<RoomStyle['bg']>>) => setStyle(s => ({ ...s, bg: clean({ ...s.bg, ...p }) }))
  const setPart = (k: RoomPart, p: Partial<PartStyle> | null) => setStyle(s => { const { [k]: old, ...rest } = s.parts ?? {}, next = p ? clean({ ...old, ...p }) : {}; return { ...s, parts: Object.keys(next).length ? { ...rest, [k]: next } : rest } })
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true); setError(null)
    try {
      const fd = new FormData(); fd.set('file', await shrinkImage(file))
      const r = await tracked(uploadSituationImage(fd))
      if ('url' in r) setBg({ image: r.url }); else setError(r.error)
    } catch { setError(t('사진을 올리지 못했어요.')) } finally { setBusy(false) }
  }
  const add = () => { const used = new Set(looks.map(l => l.name)); let n = looks.length; while (used.has(t('모습 {n}', { n }))) n++; onLooks(ls => [...ls, { name: t('모습 {n}', { n }), when: 'cond', style: {}, conds: [] }]); onAt(looks.length); setGone(null) }
  const taken = at > 0 && (looks.some((l, i) => i !== at && l.when !== 'base' && l.name.trim() === look.name.trim()) || look.name.trim() === LOOK_RESET)
  const base = looks[0]!.style.bg ?? {}, bg = look.style.bg ?? {}, photos = bg.photos ?? base.photos ?? (staged ? 'back' : 'inline'), moving = photos !== 'inline' && photos !== 'jsx', pictured = moving || !!bg.image || !!base.image || backdrop
  // 미리보기에서 고른 요소의 줄이 화면 밖이면 보이게.
  useEffect(() => {
    const row = part !== 'bg' ? root.current?.querySelector(`[data-part-row="${part}"]`) : null
    if (!row) return
    // 휴대폰은 위에 미리보기가 붙어 있으므로 그 아래에 오게.
    const top = row.getBoundingClientRect().top, edge = Math.max(72, document.querySelector('.room-preview-inline')?.getBoundingClientRect().bottom ?? 0)
    if (top < edge || top > window.innerHeight - 260) window.scrollBy({ top: top - edge - 12, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [part])
  // 정하지 않은 색 칸에는 지금 미리보기에 보이는 색을 — 미리보기가 다 그려진 뒤에 읽는다.
  const [seen, setSeen] = useState<Partial<Record<Part, { bg?: string; text?: string }>>>({})
  useEffect(() => {
    if (!show) return
    const read = () => {
      const preview = document.querySelector('[data-room-preview]')
      if (!preview || preview.closest('[data-room-testing]')) return   // 시험 중에는 장면마다 모습이 바뀐다
      const main = preview.querySelector('h1')?.closest('[role=presentation]')?.parentElement
      setSeen({ bg: { bg: main ? behind(main) : undefined }, ...Object.fromEntries(GROUPS.flatMap(g => [...g.main, ...g.rest]).flatMap(p => { const el = preview.querySelector(partBox(p)), ink = preview.querySelector(partText(p)) ?? el; return el ? [[p, { bg: behind(el), text: ink ? hex(getComputedStyle(ink).color) : undefined }]] : [] })) })
    }
    const timers = [60, 900].map(ms => setTimeout(read, ms))
    return () => timers.forEach(clearTimeout)
  }, [looks, at, part, show, staged])
  return <div ref={root} className="stack" style={{ gap: 44 }}>
    <Block title={t('모습')}>
      <div className="stack" style={{ gap: 0 }}>
        {looks.map((l, i) => { const on = i === at, when = whenText(l, t)
          return <div key={i} style={{ borderTop: i ? rule : undefined }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button type="button" aria-pressed={on} onClick={() => onAt(i)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 14, minHeight: 64, padding: 0, border: 0, background: 'none', color: 'var(--color-text-primary)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                <LookThumb style={mergeStyles(i ? [looks[0]!.style, l.style] : [l.style])} />
                <span style={{ minWidth: 0, flex: 1 }}>
                  <span style={{ display: 'block', fontSize: 15, fontWeight: on ? 600 : 400 }}>{l.when === 'base' ? t('기본') : l.name.trim() || t('이름 없음')}</span>
                  <span style={{ display: 'block', marginTop: 2, fontSize: 13, color: when ? 'var(--color-text-secondary)' : 'var(--color-danger)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{when || t('바뀌는 때를 적어야 나와요')}</span>
                </span>
                {on && looks.length > 1 && <span style={{ flex: 'none', fontSize: 13, color: 'var(--color-accent-text, var(--color-accent))' }}>{t('고치는 중')}</span>}
              </button>
              {i > 0 && <Trash label={t('{name} 지우기', { name: l.name })} onClick={() => { setGone({ look: l, at: i }); onLooks(ls => ls.filter((_, k) => k !== i)); onAt(at >= i ? Math.max(0, at - 1) : at) }} />}
            </div>
            {on && i > 0 && <div className="stack" style={{ gap: 20, padding: '8px 0 24px' }}>
              <Labeled name={t('이름')}><input value={look.name} maxLength={20} aria-label={t('모습 이름')} placeholder={t('예) 밤, 위험, 숲속')} onChange={e => patch({ name: e.target.value })} style={field} />
                {(taken || !look.name.trim()) && <span role="alert" style={{ color: 'var(--color-danger)' }}>{taken ? t('다른 이름을 적어 주세요. 이미 쓰는 이름이에요.') : t('이름을 적어야 저장돼요.')}</span>}</Labeled>
              {/* 1/2 사용자: 조건과 AI 판단을 나누지 않는다 — 장면을 적으면 AI 가 보고 바꾸고, 조건이 맞아도 바뀐다. */}
              <Labeled name={t('이런 장면이 되면')}><textarea value={look.guide ?? ''} maxLength={300} rows={2} aria-label={t('이런 장면이 되면')} placeholder={t('예) 해가 지고 밤이 되면')} onChange={e => patch({ guide: e.target.value, when: e.target.value.trim() ? 'ai' : 'cond' })} style={{ ...field, padding: '14px 16px', resize: 'vertical', fontFamily: 'inherit' }} /></Labeled>
              <div className="stack" style={{ gap: 6 }}><span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('또는 이 조건이 맞으면')}</span><CondEditor key={at} conds={look.conds ?? []} source={source} onChange={conds => patch({ conds })} /></div>
            </div>}
          </div> })}
        {gone && <Undo name={`‘${gone.look.name}’`} onUndo={() => { onLooks(ls => [...ls.slice(0, gone.at), gone.look, ...ls.slice(gone.at)]); onAt(gone.at); setGone(null) }} />}
      </div>
      {looks.length < limit && <button type="button" onClick={add} style={addRow}>{t('+ 모습 추가')}</button>}
    </Block>

    <Block title={t('배경')}>
      {scenery}
      <div className="stack" style={{ gap: 0 }}>
        {/* 1/2 사용자: 바탕색 칸은 두지 않는다. 기본 모습의 배경은 위의 장소, 다른 모습은 사진 한 장으로 바꿀 수 있다. */}
        {(at > 0 || bg.image) && <div style={{ display: 'flex', alignItems: 'center', minHeight: 64, gap: 12, borderTop: rule }}><span style={{ flex: 1, fontSize: 15 }}>{at > 0 ? t('이 모습의 배경 사진') : t('배경 사진')}</span>
          {bg.image && <><button type="button" onClick={() => setBg({ image: undefined })} style={quiet}>{t('빼기')}</button><span aria-hidden style={{ width: 64, height: 44, borderRadius: 8, background: `url(${JSON.stringify(bg.image)}) center / cover` }} /></>}
          <label htmlFor={`${uid}-bg`} style={{ ...pill, display: 'inline-flex', alignItems: 'center', cursor: busy ? 'wait' : 'pointer' }}>{busy ? t('올리는 중…') : bg.image ? t('바꾸기') : t('사진 올리기')}</label>
          <input id={`${uid}-bg`} type="file" hidden accept="image/*" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f) }} />
        </div>}
        {error && <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{t(error)}</p>}
        {pictured && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, padding: '16px 0 0', borderTop: rule }}>
          <NumberField name={t('어둡게')} value={bg.dim} min={0} max={90} start={base.dim ?? 0} unit="%" onChange={dim => setBg({ dim })} />
          <NumberField name={t('흐리게')} value={bg.blur} min={0} max={20} start={base.blur ?? 0} unit="px" onChange={blur => setBg({ blur })} />
        </div>}
      </div>
    </Block>

    <Block title={t('상황 사진')}>
      {/* 사진이 가려지지 않게 배경·크게 따로는 글이 아래쪽에서 시작한다(clear 40). 1/2 사용자: 크기 칸은 두지 않는다. */}
      <PhotoPlaceCards value={photos} photo={photo} places={['inline', 'back', 'both', 'side']} onChange={p => setBg({ photos: p, clear: p === 'back' || p === 'side' ? bg.clear ?? 40 : undefined })} />
    </Block>

    {GROUPS.map(g => { const opened = more.includes(g.id) || g.rest.some(p => p === part), rows = opened ? [...g.main, ...g.rest] : g.main
      return <Block key={g.id} title={t(g.name)}>
        <div>
          <div aria-hidden style={{ ...grid, minHeight: 28, fontSize: 13, color: 'var(--color-text-secondary)' }}><span /><span style={{ textAlign: 'center' }}>{t('바탕')}</span><span style={{ textAlign: 'center' }}>{t('글자')}</span><span /></div>
          {rows.map(p => <PartRow key={`${at}:${p}`} part={p} seen={seen[p]} value={look.style.parts?.[p] ?? {}} open={part === p} onOpen={() => onPart(part === p ? 'bg' : p)} onChange={v => setPart(p, v)} />)}
          {g.rest.length > 0 && !g.rest.some(p => p === part) && <button type="button" aria-expanded={opened} onClick={() => setMore(x => (opened ? x.filter(k => k !== g.id) : [...x, g.id]))} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', minHeight: 52, padding: '0 13px 0 0', border: 0, borderTop: rule, background: 'none', color: 'var(--color-text-secondary)', font: 'inherit', fontSize: 14, cursor: 'pointer' }}>{opened ? t('접기') : t('{n}개 더 보기', { n: g.rest.length })}<Chevron open={opened} /></button>}
        </div>
      </Block> })}
  </div>
}
/** 계산된 색 → #rrggbb. 비치는 색(투명)은 없는 것으로. */
function hex(color: string): string | undefined {
  const srgb = /^color\(srgb/.test(color), n = (color.match(/[\d.]+(?:e-?\d+)?/g) ?? []).map(Number)
  if (!/^(rgb|color\(srgb)/.test(color) || (n[3] ?? 1) < .05) return undefined
  return '#' + n.slice(0, 3).map(v => Math.round(srgb ? v * 255 : v).toString(16).padStart(2, '0')).join('')
}
/** 그 자리에 보이는 바탕색 — 비치는 요소는 뒤에 깔린 색. */
function behind(el: Element): string | undefined {
  for (let x: Element | null = el; x; x = x.parentElement) { const c = hex(getComputedStyle(x).backgroundColor); if (c) return c }
  return undefined
}
const grid = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 56px 56px 44px', alignItems: 'center' } as const

/** 요소 한 줄 — 색 두 칸은 바로 바꾸고, 줄을 펼치면 나머지. */
function PartRow({ part, value: now, seen, open, onOpen, onChange }: { part: RoomPart; value: PartStyle; seen?: { bg?: string; text?: string }; open: boolean; onOpen: () => void; onChange: (p: Partial<PartStyle> | null) => void }) {
  const t = useT(), name = t(NAME[part] ?? part), can: readonly string[] = PART_CAN[part], changed = Object.keys(now).length > 0
  const number = (k: 'radius' | 'size' | 'box' | 'pad' | 'width', title: string, min: number, max: number, start: number, unit: string) => can.includes(k) && <NumberField name={title} value={now[k]} min={min} max={max} start={start} unit={unit} onChange={v => onChange({ [k]: v })} />
  return <div data-part-row={part} style={{ borderTop: rule }}>
    <div style={{ ...grid, minHeight: 52 }}>
      <button type="button" aria-expanded={open} onClick={onOpen} style={{ minWidth: 0, minHeight: 52, padding: 0, border: 0, background: 'none', color: now.hide ? 'var(--color-text-tertiary)' : 'var(--color-text-primary)', font: 'inherit', fontSize: 15, fontWeight: open ? 600 : 400, textAlign: 'left', cursor: 'pointer' }}>{name}<code style={{ marginLeft: 10, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 12, fontWeight: 400, color: 'var(--color-text-tertiary)' }}>.{PART_CLASS[part]}</code>{now.hide && <span style={{ marginLeft: 8, fontSize: 13 }}>{t('숨김')}</span>}</button>
      {can.includes('bg') ? <Well name={t('{name} 바탕', { name })} value={now.bg} shown={seen?.bg} onChange={bg => onChange({ bg })} /> : <span />}
      {can.includes('text') ? <Well name={t('{name} 글자', { name })} value={now.text} shown={seen?.text} onChange={text => onChange({ text })} /> : <span />}
      <button type="button" tabIndex={-1} aria-hidden onClick={onOpen} style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, padding: 0, border: 0, background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}><Chevron open={open} /></button>
    </div>
    {open && <div className="stack" style={{ gap: 16, padding: '4px 0 20px' }}>
      {can.includes('hide') && <Switch name="" label={t('보이기')} checked={!now.hide} onChange={v => onChange({ hide: v ? undefined : true })} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
        {number('size', t('글자 크기'), 12, 26, 15, 'px')}
        {can.includes('font') && <Pick name={t('글씨체')} value={now.font ?? 'sans'} options={FONTS} onChange={font => onChange({ font })} />}
        {can.includes('weight') && <Pick name={t('굵기')} value={now.weight ?? 'normal'} options={[['normal', msg('보통')], ['bold', msg('굵게')]]} onChange={weight => onChange({ weight })} />}
        {now.bg && <NumberField name={t('바탕 진하기')} value={now.bg.length > 7 ? Math.round(parseInt(now.bg.slice(7), 16) / 2.55) : undefined} min={0} max={100} start={100} unit="%" onChange={a => onChange({ bg: now.bg!.slice(0, 7) + (a === undefined || a >= 100 ? '' : Math.round(a * 2.55).toString(16).padStart(2, '0')) })} />}
        {number('radius', t('둥글기'), 0, 40, 16, 'px')}
        {number('box', t('버튼 크기'), 28, 64, 36, 'px')}
        {number('pad', t('안쪽 여백'), 0, 40, 14, 'px')}
        {number('width', t('너비'), 20, 100, part === 'user' ? 75 : 100, '%')}
        {can.includes('align') && <Pick name={t('자리')} value={now.align ?? SIDE[part] ?? 'left'} options={[['left', msg('왼쪽')], ['center', msg('가운데')], ['right', msg('오른쪽')]]} onChange={align => onChange({ align })} />}
        {can.includes('spot') && <Pick name={t('순서')} value={now.spot ?? 'bottom'} options={[['top', msg('글 위')], ['bottom', msg('글 아래')]]} onChange={spot => onChange({ spot })} />}
        {can.includes('border') && <div style={{ display: 'grid', gap: 6, fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('테두리')}<span style={{ display: 'flex', alignItems: 'center', minHeight: 52, marginLeft: -8 }}><Well name={t('{name} 테두리', { name })} value={now.border} onChange={border => onChange({ border })} /></span></div>}
      </div>
      {part === 'sheet' && <p style={note}>{t('어두운 색은 어두운 화면을 쓰는 유저에게, 밝은 색은 밝은 화면을 쓰는 유저에게만 입혀요.')}</p>}
      {changed && <div><button type="button" onClick={() => onChange(null)} style={quiet}>{t('{name} 처음대로', { name })}</button></div>}
    </div>}
  </div>
}
