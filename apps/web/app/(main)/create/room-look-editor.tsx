'use client'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { LOCKED_PARTS, LOOK_RESET, LOOK_TAG, mergeStyles, PART_CAN, readLiteral, resolveRoom, UI_OPS, type PartStyle, type PhotoPlace, type RoomCall, type RoomFont, type RoomLook, type RoomPart, type RoomState, type RoomStyle, type UiCond, type UiOp, type UiProp } from '@miro/domain'
import { useToast } from '@/components/ui'
import { RoomScreen, UiRoomPreview, withValue } from '@/components/ui-inline'
import { msg } from '@/lib/i18n'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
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
import { uploadSituationImage } from './actions'
import { box, fieldFont } from './form-parts'
import { SelectField } from './settings-controls'
import { tracked } from './upload-tracker'

/**
 * 1/2 대화방 꾸미기 — 사용자: 배경까지 싹 다 바꾸고, 조건에 맞으면 바뀌고, 고치면 화면에 바로 보이게.
 * 미리보기(RoomPreview)는 대화방과 같은 스타일 파일·같은 규칙(room-scene)으로 그린다. 요소를 누르면 그 요소를 고친다.
 */
export type Part = RoomPart | 'bg'
type Group = 'bg' | 'top' | 'talk' | 'type' | 'window'
const GROUPS: Array<[Group, string]> = [['bg', msg('배경')], ['top', msg('위쪽')], ['talk', msg('대화')], ['type', msg('입력')], ['window', msg('창')]]
const PARTS: Record<Group, Array<[Part, string]>> = {
  bg: [['bg', msg('배경')]],
  top: [['header', msg('제목줄')], ['title', msg('작품 이름')], ['back', msg('뒤로 버튼')], ['bgm', msg('음악 버튼')], ['voice', msg('음성 스위치')], ['unveil', msg('19 버튼')], ['menu', msg('메뉴 버튼')], ['notice', msg('안내 띠')], ['side', msg('왼쪽 메뉴(PC)')], ['wallet', msg('잔액·프로필(PC)')]],
  talk: [['card', msg('답 카드')], ['narration', msg('서술')], ['dialogue', msg('대사')], ['name', msg('이름')], ['thought', msg('속마음')], ['action', msg('행동')], ['user', msg('유저 말풍선')], ['userAct', msg('유저 행동 글')], ['status', msg('상태창')], ['statusTitle', msg('상태창 제목')], ['statusBar', msg('스탯 막대')],
    ['photo', msg('글 사이 사진')], ['turnBtn', msg('답 아래 버튼')], ['guide', msg('플레이 가이드')], ['marker', msg('장면 전환 줄')], ['contact', msg('먼저 온 연락')], ['ending', msg('엔딩 카드')], ['endingBtn', msg('엔딩 버튼')], ['typing', msg('답 기다리는 점')], ['skip', msg('인트로 건너뛰기')], ['down', msg('맨 아래로 버튼')], ['float', msg('떠 있는 창')], ['effect', msg('비·눈 효과')]],
  type: [['composer', msg('입력창')], ['hint', msg('입력 안내 글')], ['tools', msg('도구 버튼 전체')], ['narr', msg('행동 쓰기 버튼')], ['model', msg('모델 고르기')], ['slash', msg('명령어 버튼')], ['chip', msg('고른 명령어')], ['screens', msg('화면 버튼')], ['suggestBtn', msg('추천 답변 버튼')], ['suggest', msg('추천 답변 카드')], ['send', msg('보내기 버튼')]],
  window: [['toast', msg('알림')], ['sheet', msg('설정 창')], ['coach', msg('첫 안내')]],
}
const groupOf = (p: Part) => GROUPS.find(([g]) => PARTS[g].some(x => x[0] === p))![0]
/** 글자색·바탕색이 다른 뜻인 요소의 칸 이름. */
const FIELD: Partial<Record<RoomPart, { bg?: string; text?: string }>> = { statusBar: { bg: msg('빈 막대'), text: msg('찬 막대') }, effect: { text: msg('색') }, typing: { text: msg('점 색') }, voice: { text: msg('아이콘 색') }, back: { text: msg('아이콘 색') }, bgm: { text: msg('아이콘 색') }, menu: { text: msg('아이콘 색') }, narr: { text: msg('아이콘 색') }, send: { text: msg('아이콘 색') }, down: { text: msg('아이콘 색') }, turnBtn: { text: msg('아이콘 색') } }
/** 세 색으로 전부 — 바탕·글자·강조에서 나머지 요소의 색을 만든다. 테두리·둥글기 같은 다른 값은 그대로 둔다. */
function paint(back: string, ink: string, accent: string): Partial<Record<RoomPart, PartStyle>> {
  const mixed = (a: string, b: string, k: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('')
  const panel = mixed(ink, back, .07), line = mixed(ink, back, .2), dim = mixed(ink, back, .74), button = { bg: panel, text: dim, border: line }
  return {
    header: { text: ink }, back: { text: ink }, menu: { text: ink }, bgm: { text: ink }, notice: { bg: panel, text: ink }, side: { bg: mixed(ink, back, .03), text: ink, border: line }, wallet: { bg: panel, text: ink },
    card: { bg: panel }, narration: { text: dim }, dialogue: { text: ink }, name: { text: accent }, thought: { text: dim }, action: { text: dim }, user: { bg: accent }, status: { bg: mixed(ink, back, .03), text: dim, border: line }, statusTitle: { text: accent }, statusBar: { bg: line, text: accent },
    turnBtn: { text: dim }, guide: { bg: panel, text: dim }, marker: { text: dim }, contact: { border: accent }, ending: { bg: panel, text: ink, border: line }, endingBtn: { bg: accent }, typing: { bg: panel, text: accent }, skip: { text: dim }, down: button, effect: { text: accent },
    composer: { bg: panel, text: ink, border: line }, tools: { text: dim }, model: button, slash: button, screens: button, suggestBtn: button, chip: { bg: accent }, suggest: { bg: panel, text: ink, border: line }, send: { bg: accent }, toast: { bg: panel, text: ink }, sheet: { bg: back, text: ink }, coach: { bg: panel, text: ink, border: accent },
  }
}
const FONTS: Array<[RoomFont, string]> = [['sans', msg('고딕')], ['serif', msg('명조')], ['mono', msg('고정폭')]]
export const label = { fontSize: 14, fontWeight: 600 } as const
export const note = { margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-secondary)' } as const
export const pill = { minHeight: 44, padding: '0 14px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', font: 'inherit', fontSize: 14 } as const
export const field = { ...box(false), minWidth: 0, minHeight: 44, padding: '0 12px', borderRadius: 8, fontSize: fieldFont, outline: 'none' } as const
const chosen = (on: boolean) => ({ ...pill, flex: 'none', whiteSpace: 'nowrap', border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`, background: on ? 'var(--color-accent)' : 'transparent', color: on ? 'var(--color-accent-on)' : 'var(--color-text-secondary)', fontWeight: on ? 600 : 400 }) as const

/** 한 줄 고르기 — 고른 칸만 채운다. */
export function Choice<V extends string>({ label: name, value, options, onChange }: { label: string; value: V; options: ReadonlyArray<readonly [V, string]>; onChange: (v: V) => void }) {
  const t = useT()
  return <div role="radiogroup" aria-label={name} style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${options.length > 4 ? 84 : 64}px, 1fr))`, gap: 4, padding: 4, borderRadius: 10, background: 'var(--color-surface-2)' }}>
    {options.map(([k, text]) => <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}
      style={{ font: 'inherit', minHeight: 44, padding: '0 4px', border: 0, borderRadius: 6, background: value === k ? 'var(--color-accent)' : 'transparent', color: value === k ? 'var(--color-accent-on)' : 'var(--color-text-secondary)', fontWeight: value === k ? 600 : 400, fontSize: 14, cursor: 'pointer' }}>{t(text)}</button>)}
  </div>
}

// ── 색·숫자 칸 ──
function Row({ name, onReset, children }: { name: string; onReset?: () => void; children: React.ReactNode }) {
  const t = useT()
  return <div style={{ display: 'grid', gridTemplateColumns: '72px minmax(0, 1fr) 44px', gap: 8, alignItems: 'center', minHeight: 44 }}>
    <span style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>{name}</span>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>{children}</div>
    {onReset ? <button type="button" aria-label={t('{name} 처음대로', { name })} title={t('처음대로')} onClick={onReset} style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, padding: 0, border: 0, background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
    </button> : <span />}
  </div>
}
const slider = { flex: 1, minWidth: 0, height: 44, accentColor: 'var(--color-accent)', cursor: 'pointer' } as const
const num = { flex: 'none', minWidth: 44, textAlign: 'right', fontSize: 13, fontVariantNumeric: 'tabular-nums', color: 'var(--color-text-secondary)' } as const

function ColorRow({ name, value, clear, onChange }: { name: string; value?: string; /** 비치는 정도까지 */ clear?: boolean; onChange: (v: string | undefined) => void }) {
  const t = useT()
  const rgb = value?.slice(0, 7) ?? '#888888', alpha = value && value.length > 7 ? Math.round(parseInt(value.slice(7), 16) / 2.55) : 100
  const put = (c: string, a: number) => onChange(a >= 100 ? c : c + Math.round(a * 2.55).toString(16).padStart(2, '0'))
  return <Row name={name} onReset={value ? () => onChange(undefined) : undefined}>
    <label style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, cursor: 'pointer', flex: clear && value ? 'none' : 1 }}>
      <span aria-hidden style={{ width: 32, height: 32, borderRadius: 8, border: '1px solid var(--color-border-strong)', background: value ? rgb : 'repeating-conic-gradient(var(--color-surface-3) 0 25%, transparent 0 50%) 0 0 / 12px 12px' }} />
      <span style={{ fontSize: 13, fontVariantNumeric: 'tabular-nums', color: 'var(--color-text-secondary)' }}>{value ? rgb : t('고르기')}</span>
      <input type="color" value={rgb} aria-label={name} onInput={e => put(e.currentTarget.value, alpha)} onChange={() => {}} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} />
    </label>
    {clear && value && <><input type="range" min={0} max={100} value={alpha} aria-label={t('{name} 진하기', { name })} onChange={e => put(rgb, Number(e.target.value))} style={slider} /><span style={num}>{alpha}%</span></>}
  </Row>
}
function NumberRow({ name, value, min, max, start, unit, onChange }: { name: string; value?: number; min: number; max: number; /** 정하지 않았을 때 막대의 자리 */ start: number; unit: string; onChange: (v: number | undefined) => void }) {
  return <Row name={name} onReset={value === undefined ? undefined : () => onChange(undefined)}>
    <input type="range" min={min} max={max} value={value ?? start} aria-label={name} onChange={e => onChange(Number(e.target.value))} style={slider} /><span style={num}>{value === undefined ? '—' : `${value}${unit}`}</span>
  </Row>
}

// ── 조건 ──
export type CondSource = { tags: Array<{ tag: string; props: UiProp[] }>; keys: string[] }
const OPS: Record<UiOp, string> = { '<=': msg('이하'), '>=': msg('이상'), '=': msg('같음'), '!=': msg('다름'), has: msg('들어 있음') }
export function CondEditor({ conds, source, onChange }: { conds: UiCond[]; source: CondSource; onChange: (c: UiCond[]) => void }) {
  const t = useT(), list = useId()
  const values = source.tags.flatMap(x => x.props.map(p => ({ value: `${x.tag}.${p.name}`, label: `${x.tag} · ${p.name}` })))
  // 처음 고르는 값은 숫자부터 — '이름이 몇 이하' 같은 말이 안 되는 조건으로 시작하지 않게.
  const all = source.tags.flatMap(x => x.props.map(p => ({ tag: x.tag, ...p }))), lead = all.find(p => p.type === 'number') ?? all[0]
  const fresh = (on: UiCond['on']): UiCond => on === 'value' ? { on, tag: lead?.tag ?? '', prop: lead?.name ?? '', op: lead?.type === 'number' ? '<=' : '=', to: '' } : on === 'saved' ? { on, key: source.keys[0] ?? '', op: '=', to: '' } : on === 'word' ? { on, words: [] } : { on, from: 5 }
  const kinds = [...(values.length ? [{ value: 'value', label: t('화면의 값') }] : []), { value: 'word', label: t('나온 말') }, { value: 'turn', label: t('대화 횟수') }, { value: 'saved', label: t('버튼이 저장한 값') }]
  const put = (i: number, c: UiCond) => onChange(conds.map((x, k) => (k === i ? c : x)))
  return <div className="stack" style={{ gap: 8 }}>
    {conds.map((c, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 44px', gap: 8, padding: 8, borderRadius: 10, background: 'var(--color-surface-2)' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
        <div style={{ flex: '1 1 140px' }}><SelectField name="" value={c.on} onChange={v => put(i, fresh(v as UiCond['on']))} options={kinds} /></div>
        {c.on === 'value' && <div style={{ flex: '2 1 180px' }}><SelectField name="" value={`${c.tag}.${c.prop}`} onChange={v => { const at = v.indexOf('.'); put(i, { ...c, tag: v.slice(0, at), prop: v.slice(at + 1) }) }} options={values.some(v => v.value === `${c.tag}.${c.prop}`) ? values : [{ value: `${c.tag}.${c.prop}`, label: t('지워진 값') }, ...values]} /></div>}
        {c.on === 'saved' && <><input value={c.key} list={list} maxLength={64} aria-label={t('저장한 이름')} placeholder={t('저장한 이름')} onChange={e => put(i, { ...c, key: e.target.value })} style={{ ...field, flex: '2 1 140px' }} /><datalist id={list}>{source.keys.map(k => <option key={k} value={k} />)}</datalist></>}
        {(c.on === 'value' || c.on === 'saved') && <>
          <div style={{ flex: '1 1 110px' }}><SelectField name="" value={c.op} onChange={v => put(i, { ...c, op: v as UiOp })} options={UI_OPS.map(o => ({ value: o, label: t(OPS[o]) }))} /></div>
          <input value={c.to} maxLength={60} aria-label={t('비교할 값')} placeholder={t('예) 30')} onChange={e => put(i, { ...c, to: e.target.value })} style={{ ...field, flex: '1 1 90px' }} />
        </>}
        {c.on === 'word' && <input defaultValue={c.words.join(', ')} maxLength={200} aria-label={t('낱말')} placeholder={t('쉼표로 나눠 적어요. 예) 숲, 나무')} onChange={e => put(i, { on: 'word', words: e.target.value.split(',').map(w => w.trim()).filter(Boolean) })} style={{ ...field, flex: '3 1 200px' }} />}
        {c.on === 'turn' && <label style={{ flex: '3 1 200px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}><input type="number" min={1} max={9999} value={c.from || ''} aria-label={t('대화 횟수')} onChange={e => put(i, { on: 'turn', from: Number(e.target.value) })} style={{ ...field, width: 88 }} />{t('번째 말부터')}</label>}
      </div>
      <button type="button" aria-label={t('조건 빼기')} onClick={() => onChange(conds.filter((_, k) => k !== i))} style={{ width: 44, height: 44, border: 0, background: 'none', color: 'var(--color-text-secondary)', cursor: 'pointer', display: 'grid', placeItems: 'center' }}>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
    </div>)}
    {conds.length < 5 && <button type="button" onClick={() => onChange([...conds, fresh(values.length && !conds.length ? 'value' : 'word')])} style={pill}>{t('+ 조건 추가')}</button>}
    {conds.length > 1 && <p style={note}>{t('조건이 모두 맞아야 바뀌어요.')}</p>}
    {conds.length > 0 && conds.every(c => c.on === 'word') && <p style={note}>{t('이 말이 나오면 바뀌고, 다음에 다른 것으로 바뀔 때까지 이어져요.')}</p>}
  </div>
}

// ── 모습 ──
const styleOf = (look: RoomLook, part: RoomPart): PartStyle => look.style.parts?.[part] ?? {}
/** 처음부터 왼쪽이 아닌 요소의 자리. */
const RIGHT: Partial<Record<RoomPart, 'center' | 'right'>> = { user: 'right', suggest: 'right', skip: 'right', down: 'right', float: 'center' }
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
export const lookName = (l: RoomLook) => (l.when === 'base' ? msg('기본') : l.name)

export function LookEditor({ looks, at, part, source, limit, backdrop, usesPhoto, onLooks, onAt, onPart }: {
  /** 배경 자리에 그리는 화면이 있다 — 사진이 없어도 어둡게 할 것이 있다. */
  backdrop: boolean
  /** 상황 사진을 쓰는 화면(JSX)이 있다. */
  usesPhoto: boolean
  /** 맨 앞은 늘 기본 모습. */
  looks: RoomLook[]; at: number; part: Part; source: CondSource; limit: number
  onLooks: (f: (l: RoomLook[]) => RoomLook[]) => void; onAt: (i: number) => void; onPart: (p: Part) => void
}) {
  const t = useT(), look = looks[at] ?? looks[0]!, uid = useId()
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const patch = (p: Partial<RoomLook>) => onLooks(ls => ls.map((l, i) => (i === at ? { ...l, ...p } : l)))
  const setStyle = (f: (s: RoomStyle) => RoomStyle) => onLooks(ls => ls.map((l, i) => (i === at ? { ...l, style: f(l.style) } : l)))
  const setBg = (p: Partial<NonNullable<RoomStyle['bg']>>) => setStyle(s => ({ ...s, bg: clean({ ...s.bg, ...p }) }))
  const setPart = (p: Partial<PartStyle>) => { if (part !== 'bg') setStyle(s => ({ ...s, parts: { ...s.parts, [part]: clean({ ...s.parts?.[part], ...p }) } })) }
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true); setError(null)
    try {
      const fd = new FormData(); fd.set('file', await shrinkImage(file))
      const r = await tracked(uploadSituationImage(fd))
      if ('url' in r) setBg({ image: r.url }); else setError(r.error)
    } catch { setError(t('사진을 올리지 못했어요.')) } finally { setBusy(false) }
  }
  const taken = at > 0 && looks.some((l, i) => i !== at && l.when !== 'base' && l.name.trim() === look.name.trim()) || look.name.trim() === LOOK_RESET && at > 0
  const base = looks[0]!.style.bg ?? {}, photos = look.style.bg?.photos ?? base.photos ?? 'inline', moving = photos === 'back' || photos === 'both' || photos === 'side'
  const [three, setThree] = useState({ back: '#14161d', ink: '#f4f1ea', accent: '#d9a441' }), group = groupOf(part)
  const bg = look.style.bg ?? {}, pictured = moving || !!bg.image || !!base.image, now = part === 'bg' ? {} as PartStyle : styleOf(look, part), can: readonly string[] = part === 'bg' ? [] : PART_CAN[part], title = part === 'bg' ? {} : FIELD[part] ?? {}, one = part === 'bg' ? null : part
  return <div className="stack" style={{ gap: 20 }}>
    <div className="stack" style={{ gap: 8 }}>
      <strong style={label}>{t('모습')}</strong>
      <div role="tablist" aria-label={t('모습')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {looks.map((l, i) => <button key={i} type="button" role="tab" aria-selected={i === at} onClick={() => onAt(i)} style={chosen(i === at)}>{l.when === 'base' ? t('기본') : l.name.trim() || t('이름 없음')}</button>)}
        {looks.length < limit && <button type="button" onClick={() => { onLooks(ls => [...ls, { name: '', when: 'cond', style: {}, conds: [] }]); onAt(looks.length) }} style={{ ...pill, borderStyle: 'dashed' }}>{t('+ 모습 추가')}</button>}
      </div>
      <p style={note}>{at === 0 ? t('대화방을 열면 늘 보이는 모습이에요. 모습을 더 만들면 장면이나 조건에 따라 바뀌어요.') : t('기본 모습에서 달라질 부분만 바꿔 주세요. 나머지는 기본 그대로예요.')}</p>
    </div>
    {at > 0 && <>
      <div className="stack" style={{ gap: 8 }}>
        <strong style={label}>{t('모습 이름')}</strong>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={look.name} maxLength={20} aria-label={t('모습 이름')} placeholder={t('예) 밤, 위험, 숲속')} onChange={e => patch({ name: e.target.value })} style={{ ...field, flex: 1 }} />
          <button type="button" onClick={() => { onLooks(ls => ls.filter((_, i) => i !== at)); onAt(0) }} style={{ ...pill, color: 'var(--color-danger)' }}>{t('지우기')}</button>
        </div>
        {(taken || !look.name.trim()) && <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{taken ? t('다른 이름을 적어 주세요. 이미 쓰는 이름이에요.') : t('이름을 적어야 저장돼요.')}</p>}
      </div>
      <div className="stack" style={{ gap: 8 }}>
        <strong style={label}>{t('언제 바뀔까요?')}</strong>
        <Choice label={t('언제 바뀔까요?')} value={look.when === 'ai' ? 'ai' : 'cond'} onChange={when => patch({ when })} options={[['cond', msg('조건에 맞을 때')], ['ai', msg('AI가 장면을 보고')]]} />
        {look.when === 'ai'
          ? <><textarea value={look.guide ?? ''} maxLength={300} rows={2} aria-label={t('쓰는 때')} placeholder={t('예) 해가 지고 밤이 되면')} onChange={e => patch({ guide: e.target.value })} style={{ ...field, padding: 12, resize: 'vertical', fontFamily: 'inherit' }} />
            <p style={note}>{t('AI가 이 장면이 되면 모습을 바꾸고, 끝나면 되돌려요. 매 턴 AI에게 알려 줘서 답이 조금 비싸져요.')}</p></>
          : <CondEditor key={at} conds={look.conds ?? []} source={source} onChange={conds => patch({ conds })} />}
      </div>
    </>}
    <div className="stack" style={{ gap: 8 }}>
      <strong style={label}>{t('한 번에 색 맞추기')}</strong>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(92px, 1fr))', gap: 8 }}>
        {([['back', t('바탕')], ['ink', t('글자')], ['accent', t('강조')]] as const).map(([k, name]) => <label key={k} style={{ ...pill, position: 'relative', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span aria-hidden style={{ width: 24, height: 24, flex: 'none', borderRadius: 6, border: '1px solid var(--color-border-strong)', background: three[k] }} />{name}
          <input type="color" value={three[k]} aria-label={t('{name} 색', { name })} onInput={e => { const v = e.currentTarget.value; setThree(x => ({ ...x, [k]: v })) }} onChange={() => {}} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} />
        </label>)}
        <button type="button" onClick={() => setStyle(st => { const next = paint(three.back, three.ink, three.accent); return { ...st, bg: { ...st.bg, color: three.back }, parts: Object.fromEntries([...new Set([...Object.keys(st.parts ?? {}), ...Object.keys(next)] as RoomPart[])].map(p => { const { bg: _b, text: _t, border: _l, ...rest } = st.parts?.[p] ?? {}; return [p, { ...rest, ...next[p] }] })) } })}
          style={{ ...pill, border: 0, background: 'var(--color-accent)', color: 'var(--color-accent-on)', fontWeight: 600 }}>{t('모두 칠하기')}</button>
      </div>
      <p style={note}>{t('세 가지 색으로 모든 요소를 한 번에 칠해요. 그다음 마음에 안 드는 곳만 아래에서 고치면 돼요.')}</p>
    </div>
    <div className="stack" style={{ gap: 8 }}>
      <strong style={label}>{t('바꿀 부분')}</strong>
      <Choice label={t('바꿀 부분')} value={group} onChange={g => onPart(PARTS[g][0]![0])} options={GROUPS} />
      {group !== 'bg' && <div role="tablist" aria-label={t('요소')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {PARTS[group].map(([p, name]) => { const done = p !== 'bg' && Object.keys(look.style.parts?.[p] ?? {}).length > 0
          return <button key={p} type="button" role="tab" aria-selected={part === p} onClick={() => onPart(p)} style={chosen(part === p)}>{t(name)}{done && <><span aria-hidden> •</span><span className="sr-only">{t('바꿈')}</span></>}</button> })}
      </div>}
      <p style={note}>{t('미리보기에서 바꾸고 싶은 곳을 눌러도 골라져요.')}</p>
    </div>
    <div className="stack" style={{ gap: 4 }} key={`${at}:${part}`}>
      {part === 'bg' ? <>
        <ColorRow name={t('바탕색')} value={bg.color} onChange={color => setBg({ color })} />
        <Row name={t('상황 사진')} onReset={bg.photos ? () => setBg({ photos: undefined }) : undefined}><div style={{ flex: 1 }}><Choice label={t('상황 사진')} value={photos} onChange={p => setBg({ photos: p, ...((p === 'back' || p === 'side') && bg.clear === undefined && base.clear === undefined ? { clear: 40 } : {}) })} options={PHOTOS} /></div></Row>
        <p style={note}>{photos === 'jsx' && !usesPhoto ? t("상황 사진을 쓰는 화면(JSX)이 아직 없어서 글 사이에 그대로 나와요. 화면(JSX)에서 '사진 배경 예시'를 넣어 보세요.") : t(PHOTO_NOTE[photos])}</p>
        <Row name={moving ? t('첫 배경') : t('사진')} onReset={bg.image ? () => setBg({ image: undefined }) : undefined}>
          {bg.image && <span aria-hidden style={{ width: 44, height: 44, flex: 'none', borderRadius: 8, background: `url(${JSON.stringify(bg.image)}) center / cover` }} />}
          <label htmlFor={`${uid}-bg`} style={{ ...pill, display: 'inline-flex', alignItems: 'center', cursor: busy ? 'wait' : 'pointer' }}>{busy ? t('올리는 중…') : bg.image ? t('다른 사진') : t('사진 올리기')}</label>
          <input id={`${uid}-bg`} type="file" hidden accept="image/*" disabled={busy} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f) }} />
        </Row>
        {error && <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{t(error)}</p>}
        {pictured && <><Row name={t('채우기')}><div style={{ flex: 1 }}><Choice label={t('채우기')} value={bg.fit ?? base.fit ?? (moving ? 'auto' : 'cover')} onChange={fit => setBg({ fit })} options={[['auto', msg('알맞게')], ['cover', msg('꽉 차게')], ['contain', msg('전부 보이게')], ['tile', msg('무늬로')]]} /></div></Row>
          <Row name={t('보일 곳')} onReset={bg.focus ? () => setBg({ focus: undefined }) : undefined}><div style={{ flex: 1 }}><Choice label={t('보일 곳')} value={bg.focus ?? base.focus ?? (moving ? 'top' : 'center')} onChange={focus => setBg({ focus })} options={[['top', msg('위쪽')], ['center', msg('가운데')], ['bottom', msg('아래쪽')]]} /></div></Row>
          <NumberRow name={t('흐리게')} value={bg.blur} min={0} max={20} start={0} unit="" onChange={blur => setBg({ blur })} /></>}
        {(pictured || backdrop || photos === 'jsx' || !!bg.clear) && <NumberRow name={t('위쪽 비우기')} value={bg.clear} min={0} max={70} start={base.clear ?? 0} unit="%" onChange={clear => setBg({ clear })} />}
        {(pictured || backdrop) && <NumberRow name={t('어둡게')} value={bg.dim} min={0} max={90} start={0} unit="%" onChange={dim => setBg({ dim })} />}
        <p style={note}>{t('움직이는 배경은 화면(JSX)에서 자리를 배경으로 고르면 돼요.')}</p>
      </> : <>
        {can.includes('bg') && <ColorRow name={t(title.bg ?? '바탕색')} value={now.bg} clear onChange={v => setPart({ bg: v })} />}
        {can.includes('text') && <ColorRow name={t(title.text ?? '글자색')} value={now.text} onChange={text => setPart({ text })} />}
        {can.includes('border') && <ColorRow name={t('테두리')} value={now.border} clear onChange={border => setPart({ border })} />}
        {can.includes('radius') && <NumberRow name={t('둥글기')} value={now.radius} min={0} max={40} start={16} unit="px" onChange={radius => setPart({ radius })} />}
        {can.includes('size') && <NumberRow name={t('글자 크기')} value={now.size} min={11} max={26} start={15} unit="px" onChange={size => setPart({ size })} />}
        {can.includes('font') && <Row name={t('글씨체')} onReset={now.font ? () => setPart({ font: undefined }) : undefined}><div style={{ flex: 1 }}><Choice label={t('글씨체')} value={now.font ?? 'sans'} onChange={font => setPart({ font })} options={FONTS} /></div></Row>}
        {can.includes('weight') && <Row name={t('굵기')} onReset={now.weight ? () => setPart({ weight: undefined }) : undefined}><div style={{ flex: 1 }}><Choice label={t('굵기')} value={now.weight ?? 'normal'} onChange={weight => setPart({ weight })} options={[['normal', msg('보통')], ['bold', msg('굵게')]]} /></div></Row>}
        {can.includes('box') && <NumberRow name={t('버튼 크기')} value={now.box} min={28} max={64} start={36} unit="px" onChange={box => setPart({ box })} />}
        {can.includes('pad') && <NumberRow name={t('안쪽 여백')} value={now.pad} min={0} max={40} start={14} unit="px" onChange={pad => setPart({ pad })} />}
        {can.includes('width') && <NumberRow name={t('너비')} value={now.width} min={20} max={100} start={one === 'user' ? 75 : 100} unit="%" onChange={width => setPart({ width })} />}
        {can.includes('align') && <Row name={t('자리')} onReset={now.align ? () => setPart({ align: undefined }) : undefined}><div style={{ flex: 1 }}><Choice label={t('자리')} value={now.align ?? RIGHT[one!] ?? 'left'} onChange={align => setPart({ align })} options={[['left', msg('왼쪽')], ['center', msg('가운데')], ['right', msg('오른쪽')]]} /></div></Row>}
        {can.includes('spot') && <Row name={t('순서')} onReset={now.spot ? () => setPart({ spot: undefined }) : undefined}><div style={{ flex: 1 }}><Choice label={t('순서')} value={now.spot ?? 'bottom'} onChange={spot => setPart({ spot })} options={[['top', msg('글 위')], ['bottom', msg('글 아래')]]} /></div></Row>}
        {can.includes('hide') && <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 14, cursor: 'pointer' }}><input type="checkbox" checked={!!now.hide} onChange={e => setPart({ hide: e.target.checked ? true : undefined })} style={{ width: 20, height: 20, accentColor: 'var(--color-accent)' }} />{t('숨기기')}</label>}
        {one === 'sheet' && <p style={note}>{t('어두운 색은 어두운 화면을 쓰는 유저에게, 밝은 색은 밝은 화면을 쓰는 유저에게만 입혀요. 다른 유저는 기본 설정 창을 봐요.')}</p>}
        {one && LOCKED_PARTS.has(one) && <p style={note}>{t('유저에게 꼭 필요한 것이라 숨길 수 없어요. 글자가 안 보이는 색을 고르면 읽히는 색으로 바꿔서 보여 줘요.')}</p>}
        {part === 'card' && <p style={note}>{t('글자색은 서술·대사·속마음에서 따로 정해요. 비워 두면 카드 색에 맞춰 읽히는 색으로 나와요.')}</p>}
      </>}
    </div>
  </div>
}

// ── 미리보기 ──
const PHOTOS: Array<[PhotoPlace, string]> = [['inline', msg('글 사이')], ['back', msg('배경')], ['both', msg('둘 다')], ['side', msg('크게 따로')], ['jsx', 'JSX']]
const PHOTO_NOTE: Record<PhotoPlace, string> = {
  inline: msg('AI가 장면에 맞게 고른 사진이 글 사이에 나와요.'), back: msg('글이 그 장면에 닿을 때마다 배경 사진이 바뀌어요. 글 사이에는 나오지 않아요.'),
  both: msg('글 사이에도 나오고, 배경도 같은 사진으로 바뀌어요.'), side: msg('컴퓨터는 왼쪽에 사진, 오른쪽에 대화. 휴대폰은 위에 사진, 아래에 대화가 나와요.'), jsx: msg('사진을 화면(JSX)에 넘겨요. 코드에서 usePhoto()로 지금 사진을 받아요.'),
}
/** 올린 상황 사진이 없을 때 보여 줄 그림 두 장. */
const SAMPLES = ['#9db4c0,#5c6b73', '#e0a96d,#6b4226'].map(c => { const [a, b] = c.split(','); return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><rect width="300" height="400" fill="${a}"/><circle cx="150" cy="130" r="58" fill="${b}"/><path d="M40 400c0-110 50-180 110-180s110 70 110 180z" fill="${b}"/></svg>`)}` })
/** '사진·음악' 탭에 지금 올라 있는 상황 사진(저장 전이라도) — 일반 사진부터. */
function uploadedPhotos(): string[] {
  try {
    const all = JSON.parse(document.querySelector<HTMLInputElement>('.create-page input[name="situationImages"]')?.value || '[]') as Array<{ image?: string; adult?: boolean }>
    return [...all.filter(x => !x.adult), ...all.filter(x => x.adult)].flatMap(x => (x.image ? [x.image] : [])).slice(0, 12)
  } catch { return [] }
}
type Test = { on: boolean; values: Record<string, string>; word: string; turn: number; ai: string }
const TEST: Test = { on: false, values: {}, word: '', turn: 1, ai: '' }
const plain = (def: string) => (readLiteral(def, 0)?.value !== undefined && typeof readLiteral(def, 0)!.value === 'string' ? String(readLiteral(def, 0)!.value) : def)
const typed = (text: string): unknown => { const r = readLiteral(text, 0); return r && r.end === text.length ? r.value : text }

export function RoomPreview({ kit, setup, source, looks, at, part, screen, name, height, compact, onPart, onError }: {
  /** 좁은 창 — 작게 줄여 그리고, 입력창은 그것을 고칠 때만 보인다. */
  compact: boolean
  kit: UiKit | null; setup: RoomSetup; source: CondSource; looks: RoomLook[]; at: number; /** 고치는 중인 요소 — 테두리로 보여 준다. */ part: Part | null
  /** 지금 펼쳐 놓은 화면 — 정한 자리에 그린다. */
  screen: { tag: string; place: 'reply' | 'background' | 'float' } | null
  name: string; height: string; onPart: (p: Part) => void; onError: (text: string | null) => void
}) {
  const t = useT(), toast = useToast()
  const [test, setTest] = useState<Test>(TEST)
  const [saved, setSaved] = useState<Record<string, unknown>>({})
  const [album, setAlbum] = useState<string[]>(SAMPLES), [shot, setShot] = useState(0), photo = album[shot % album.length]!
  useEffect(() => { const mine = uploadedPhotos(); if (mine.length) setAlbum(mine) }, [])
  const conds = [...setup.looks, ...setup.screens].flatMap(x => x.conds ?? []), aiLooks = setup.looks.filter(l => l.when === 'ai')
  const vars = [...new Map(conds.flatMap(c => (c.on === 'value' ? [[`${c.tag}.${c.prop}`, c] as const] : []))).entries()], keys = [...new Set(conds.flatMap(c => (c.on === 'saved' ? [c.key] : [])))]
  const has = (on: UiCond['on']) => conds.some(c => c.on === on), testable = conds.length > 0 || aiLooks.length > 0
  const defOf = (tag: string, prop: string) => plain(source.tags.find(x => x.tag === tag)?.props.find(p => p.name === prop)?.def ?? '')
  const testing = test.on && testable
  const calls: RoomCall[] = [...new Set(vars.map(([, c]) => c.tag))].map(tag => ({ tag, props: Object.fromEntries(vars.filter(([, c]) => c.tag === tag).map(([k, c]) => [c.prop, typed(test.values[k] ?? defOf(tag, c.prop))])) }))
  const placeOf = (tag: string) => setup.screens.find(s => s.tag === tag)?.place ?? 'reply'
  const scene = testing
    ? resolveRoom(setup.screens, setup.looks, [{ user: false, text: '', calls: [...calls, ...(test.ai ? [{ tag: LOOK_TAG, props: { name: test.ai } }] : [])] }, ...Array.from({ length: Math.max(0, Math.min(9999, test.turn) - 1) }, () => ({ user: true, text: '', calls: [] })), { user: true, text: test.word, calls: [] }], saved)
    : { style: mergeStyles([looks[0]!.style, ...(at > 0 && looks[at] ? [looks[at]!.style] : [])]), background: screen?.place === 'background' ? { tag: screen.tag, props: {} } : null, tail: [], floats: screen?.place === 'float' ? [{ tag: screen.tag, props: {} }] : [], values: {} }
  const state: RoomState = { ...scene, photo, photos: [photo] }, place = photoPlace(state.style, setup.usesPhoto)
  const inReply = testing ? calls.filter(c => placeOf(c.tag) === 'reply') : screen?.place === 'reply' ? [{ tag: screen.tag, props: {} }] : []
  // 화면 속 버튼 — 만들기에서는 보내지 않고 무슨 말을 보낼지만 알려 준다. 시험 중이면 그 말이 나온 것으로 본다.
  const root = useRef<HTMLDivElement>(null), end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ text: string; how: string }>).detail; toast(d.how === 'send' ? t('유저가 보낼 말: {text}', { text: d.text }) : t('입력창에 채울 말: {text}', { text: d.text })); if (d.how === 'send') setTest(x => ({ ...x, word: d.text, turn: x.turn + 1 })) }
    window.addEventListener('miro:compose', on)
    return () => window.removeEventListener('miro:compose', on)
  }, [toast, t])
  // 고치는 요소가 미리보기 밖으로 밀려나 있으면 보이게 한다.
  useEffect(() => {
    const scroller = end.current?.parentElement, el = part && part !== 'bg' ? root.current?.querySelector<HTMLElement>(partBox(part)) : null
    if (!scroller || !el || !scroller.contains(el)) return
    const a = scroller.getBoundingClientRect(), b = el.getBoundingClientRect()
    if (b.top < a.top + 64 || b.bottom > a.bottom - 120) scroller.scrollTop += b.top - a.top - 90
  }, [part])
  const outline = useMemo(() => (part && part !== 'bg' && !testing ? `${partBox(part).split(',').map(x => `[data-room-preview] ${x}`).join(',')}{outline:2px dashed var(--color-accent)!important;outline-offset:2px}` : ''), [part, testing])
  // 늘 보이지 않는 요소는 골랐을 때, 그리고 같은 묶음을 고치는 동안 이미 꾸민 것이 미리보기에 나타난다.
  const wide = part === 'side' || part === 'wallet', group = part ? groupOf(part) : 'bg'
  const show = (p: RoomPart) => !testing && (part === p || p !== 'effect' && groupOf(p) === group && !!state.style.parts?.[p])
  const withComposer = !compact || !testing && (group === 'type' || part === 'bg' || wide)
  const zoom = wide ? .42 : place === 'side' && !compact ? .6 : compact ? .8 : 1
  const edit = (p: Partial<Test>) => setTest(x => ({ ...x, ...p }))
  const line = { display: 'grid', gap: 4, minWidth: 0, fontSize: 13, color: 'var(--color-text-secondary)' } as const
  // 시험 칸이 늘어난 만큼 미리보기를 줄여 둘 다 한 화면에 보이게.
  const rows = testing ? Math.ceil((vars.length + keys.length + Number(has('word')) + Number(has('turn')) + Number(aiLooks.length > 0)) / 2) : 0
  return <div className="stack" style={{ gap: 12 }}>
    <div ref={root} data-room-preview data-chat-theme="miro" aria-label={t('대화방 미리보기')} role="group" style={{ position: 'relative', height: rows ? `max(220px, calc(${height} - ${rows * 76}px))` : height, overflow: 'hidden', contain: 'layout paint', borderRadius: 10, border: '1px solid var(--color-border)', ['--composer-h' as string]: withComposer ? '118px' : '0px', ['--room-h' as string]: `calc((${rows ? `max(220px, calc(${height} - ${rows * 76}px))` : height}) / ${zoom})` }}
      onClickCapture={e => { const el = e.target as Element; if (testing || el.closest('[data-ui-screen]')) return; e.preventDefault(); e.stopPropagation(); onPart(partAt(el)) }}>
      {outline && <style dangerouslySetInnerHTML={{ __html: outline }} />}
      <UiRoomPreview kit={kit} setup={setup} values={saved} setValue={(k, v) => setSaved(cur => withValue(cur, k, v))} photo={photo} photos={state.photos}>
        <div className={chat.main} style={{ height: '100%', minHeight: 0, padding: 0, display: 'flex', flexDirection: 'column', zoom, ...(place === 'side' && !compact ? { ['--side-w' as string]: '44%' } : {}), ...(wide ? { paddingLeft: 256 } : {}) }}>
          {wide && <>
            <aside data-chrome className={side.side} style={{ display: 'flex', position: 'absolute', top: 0, left: 0, bottom: 0 }}><RoomSide sessionId="preview" characterHref="/" hasModels /></aside>
            <div className={chat.siteHeader} style={{ display: 'flex', position: 'absolute' }}><button type="button" style={walletStyle}>{t('잔액')} 1,000</button><button type="button" style={walletStyle}>{t('프로필')}</button></div>
          </>}
          <div className={chat.header} role="presentation">
            <a href="#back" aria-label={t('뒤로 버튼')}><svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 5-7 7 7 7" /></svg></a>
            <div className={chat.headerIdentity}><div className={chat.headerTitleRow}><h1 className={chat.title} style={{ fontSize: 18 }}>{name}</h1></div></div>
            {show('bgm') && <button type="button" data-part="bgm" className={chat.toolButton} aria-label={t('음악 버튼')}><svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></svg></button>}
            {show('voice') && <button type="button" data-part="voice" className={menu.voiceSwitch} aria-label={t('음성 스위치')}><span className={menu.voiceKnob} aria-hidden /></button>}
            <span className={chat.headerUnveil} style={{ display: 'flex' }}><button type="button" aria-label={t('19 버튼')} style={{ width: 44, height: 24, padding: '0 3px', border: 0, borderRadius: 999, background: 'var(--color-surface-3)', display: 'flex', alignItems: 'center' }}><b style={{ width: 20, height: 20, borderRadius: '50%', border: '2px solid #e02424', background: '#fff', color: '#111', fontSize: 9, lineHeight: '16px', textAlign: 'center' }}>19</b></button></span>
            <button type="button" data-part="menu" className={menu.trigger} style={{ display: 'grid' }} aria-label={t('메뉴 버튼')}><svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg></button>
          </div>
          {show('notice') && <div className={chat.roomNotes}><div role="note" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 16px', background: 'var(--color-surface-1)', color: 'var(--color-text-secondary)', fontSize: 13 }}><span><b style={{ color: 'var(--color-text-primary)' }}>{t('달라진 점')}</b> · {t('새 장면이 추가됐어요.')}</span><b style={{ color: 'var(--color-text-primary)' }}>{t('확인')}</b></div></div>}
          <div className={chat.transcript} style={{ paddingInline: 16 }}>
            <RoomBackdrop state={state} room="[data-room-preview]" />
            {show('effect') && <div aria-hidden className="chat-fx chat-fx--rain">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * .37) % 3}s`, animationDuration: `${.9 + (i % 5) * .15}s` }} />)}</div>}
            <div className={chat.messages}>
              {show('guide') && <aside className={chat.playGuide}><strong>{t('플레이 가이드')}</strong><p>{t('마음 가는 대로 말을 걸어 보세요.')}</p></aside>}
              {show('marker') && <div className={chat.storyDateMarker}><span>{t('다음 날 아침')}</span></div>}
              <div className={chat.messageLine} data-message-role="character"><div className={chat.turnCard}>
                <div className={`${chat.reply} ${chat.flow}`}>
                  <div className={chat.flowText} data-narration><p>{t('문이 천천히 열리고, 찬 공기가 방 안으로 밀려들었다.')}</p></div>
                  {((place === 'inline' || place === 'both') && (part === 'bg' || testing) || show('photo')) && <div className={chat.inlinePhotos}><img src={photo} alt={t('상황 사진')} className={chat.photo} style={show('photo') ? undefined : { width: '45%' }} /></div>}
                  <div className={chat.flowText}><p className={chat.flowLine}><strong style={{ fontWeight: 700 }}>{name}</strong> | {t('"늦었네. 기다리고 있었어."')}</p><p className={chat.thought}>{t('왜 이제야 온 걸까.')}</p>{show('action') && <p>{t('젖은 머리카락을 쓸어 넘기며 자리에서 일어선다.')}</p>}</div>
                  {inReply.map(c => <div key={c.tag} className={chat.uiScreen}><RoomScreen call={c} live onError={onError} /></div>)}
                </div>
                {state.tail.map(c => <div key={c.tag} className={chat.uiScreen}><RoomScreen call={c} live onError={onError} /></div>)}
                <details className={chat.statusCard} open><summary onClick={e => e.preventDefault()}>INFO</summary><pre className={chat.statusText}>{t('장소: 오래된 저택\n시간: 밤 11시')}</pre>{show('statusBar') && <ul className={chat.statusStats}><li style={{ flexWrap: 'wrap' }}><span>{t('호감')}</span><b>60</b><i aria-hidden style={{ flexBasis: '100%', height: 4, borderRadius: 2, background: 'var(--color-surface-3)', overflow: 'hidden', display: 'block' }}><i style={{ display: 'block', width: '60%', height: '100%', background: 'var(--color-accent)' }} /></i></li></ul>}</details>
                <div className={chat.turnPhotoRow}><button type="button" className={chat.turnPhoto} aria-label={t('되돌리기')}><svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg></button></div>
              </div></div>
              <div className={chat.messageLine} data-message-role="user"><div className={chat.userRow}><p className={chat.userBubble}>{t('미안, 길이 막혔어.')} <em>{t('젖은 외투를 벗는다')}</em></p></div></div>
              {show('contact') && <div className={chat.messageLine}><div data-reality-message style={{ paddingLeft: 12, borderLeft: '2px solid var(--color-accent)' }}><p className={chat.flowText} style={{ margin: 0 }}>{t('자요? 창밖에 눈이 와요.')}</p></div></div>}
              {(show('ending') || show('endingBtn')) && <aside className={chat.endingCard}><div className={chat.endingInfo}><strong>{t('엔딩 조건 달성')}</strong><p>{t('이 결말로 맺거나, 이어서 할 수 있어요.')}</p></div><div style={{ display: 'flex', gap: 6, flex: 'none' }}><button type="button" className={chat.endingSkip}>{t('이어서 하기')}</button><button type="button" className={chat.endingView}>{t('엔딩 보기')}</button></div></aside>}
            </div>
            {show('typing') && <div style={{ marginTop: 16 }}><span className={chat.typingBubble} style={{ display: 'inline-flex' }}><span className={chat.typingDots}><i /><i /><i /></span></span></div>}
            {show('suggest') && <SuggestList state={[{ say: t('정말 기다렸어?'), act: '' }, { say: '', act: t('말없이 손을 내민다') }]} onPick={() => {}} onClose={() => {}} />}
            {show('skip') && <button type="button" className={chat.openingSkip}>{t('인트로 전체 보기')}</button>}
            {show('down') && <div className={chat.toBottom}><button type="button" aria-label={t('맨 아래로')}><svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M6 13l6 6 6-6" /></svg></button></div>}
            {show('float') && !state.floats.length && <div className={chat.roomFloats}><div className={chat.roomFloat}><div style={{ padding: 16, borderRadius: 16, background: '#18181b', color: '#f4f4f5', fontSize: 14 }}>{t('떠 있는 창')}</div></div></div>}
            <RoomFloats calls={state.floats} />
            <div ref={end} />
          </div>
          {withComposer && <div className={chat.composer} style={{ paddingInline: 12, ...(wide ? { left: 256 } : {}) }}>
            <div className={`${chat.composerForm} ${glass.surface}`}>
              {show('chip') && <div style={{ display: 'flex', marginBottom: 6 }}><span data-part="chip" style={{ padding: '4px 10px', borderRadius: 999, background: 'var(--color-accent)', color: 'var(--color-accent-on)', fontSize: 12, fontWeight: 600 }}>/{t('일기')}</span></div>}
              <div className={chat.inputRow}><button type="button" tabIndex={-1} aria-label={t('행동 쓰기 버튼')} style={{ ...toolStyle, padding: 0, flex: 'none' }}><svg aria-hidden width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 4v16M5.1 8l13.8 8M5.1 16l13.8-8" /></svg></button><textarea className={chat.input} readOnly tabIndex={-1} rows={1} placeholder={t('대사, 행동, 묘사를 자유롭게…')} aria-label={t('입력창')} style={{ minHeight: 44 }} /></div>
              <div className={chat.composerRow}>
                <div className={chat.composerTools}><button type="button" tabIndex={-1} data-part="model" style={toolStyle}>{t('모델')}</button><button type="button" tabIndex={-1} data-part="slash" style={toolStyle}>/</button>{show('screens') && <button type="button" tabIndex={-1} data-part="screens" style={{ ...toolStyle, border: '1px solid var(--color-border-strong)' }}>▦ {t('화면')}</button>}</div>
                <div className={chat.composerBar}><button type="button" tabIndex={-1} className={chat.suggestPill}><svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3Z" /></svg><span>{t('추천 답변')}</span></button><button type="button" tabIndex={-1} className={chat.send} aria-label={t('보내기 버튼')}><svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 19V5M6 11l6-6 6 6" /></svg></button></div>
              </div>
            </div>
          </div>}
          {!testing && part === 'toast' && <div style={{ position: 'absolute', top: 12, left: 0, right: 0, zIndex: 9, display: 'flex', justifyContent: 'center' }}><div data-part="toast" style={{ padding: '10px 16px', borderRadius: 6, border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-3)', color: 'var(--color-text-primary)', fontSize: 13 }}>{t('복사했어요')}</div></div>}
          {!testing && part === 'coach' && <div style={{ position: 'absolute', bottom: 130, left: 16, right: 16, zIndex: 9 }}><div data-part="coach" style={{ padding: '16px 18px', borderRadius: 18, border: '2px solid var(--color-accent)', background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', fontSize: 15, fontWeight: 700 }}>{t('여기에 말을 적어 보내요')}</div></div>}
          {!testing && part === 'sheet' && <div data-part="sheet" style={{ position: 'absolute', inset: '0 0 0 18%', zIndex: 9, padding: 16, background: 'var(--color-bg)', color: 'var(--color-text-primary)', borderLeft: '1px solid var(--color-border)' }}><strong style={{ fontSize: 16 }}>{t('화면 설정')}</strong><p style={{ margin: '12px 0', fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('대화 화면을 보기 편하게 맞춰요. 이 기기에만 저장돼요.')}</p><div style={{ padding: 12, borderRadius: 10, background: 'var(--color-surface-2)', fontSize: 14 }}>{t('글자 크기')}</div></div>}
        </div>
      </UiRoomPreview>
    </div>
    {(testable || place !== 'inline' || setup.usesPhoto) && <div className="stack" style={{ gap: 8 }}>
      <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)', gap: 8 }}>
        {(place !== 'inline' || setup.usesPhoto) && <button type="button" onClick={() => setShot(n => n + 1)} style={pill}>{t('다음 장면 사진')}</button>}
        {testable && <button type="button" aria-pressed={testing} onClick={() => { edit({ on: !testing }); if (testing) setSaved({}) }} style={chosen(testing)}>{testing ? t('조건 시험 끝내기') : t('조건 시험해 보기')}</button>}
      </div>
      {testing && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {vars.map(([k, c]) => <label key={k} style={line}><span style={{ overflowWrap: 'anywhere' }}>{c.tag} · {c.prop}</span><input value={test.values[k] ?? defOf(c.tag, c.prop)} onChange={e => edit({ values: { ...test.values, [k]: e.target.value } })} style={field} /></label>)}
        {keys.map(k => <label key={k} style={line}><span style={{ overflowWrap: 'anywhere' }}>{t('저장한 값 {key}', { key: k })}</span><input value={saved[k] === undefined ? '' : typeof saved[k] === 'string' ? String(saved[k]) : JSON.stringify(saved[k])} onChange={e => setSaved(cur => withValue(cur, k, e.target.value === '' ? null : typed(e.target.value)))} style={field} /></label>)}
        {has('word') && <label style={line}><span>{t('방금 나온 말')}</span><input value={test.word} onChange={e => edit({ word: e.target.value })} style={field} /></label>}
        {has('turn') && <label style={line}><span>{t('대화 횟수')}</span><input type="number" min={1} max={9999} value={test.turn || ''} onChange={e => edit({ turn: Number(e.target.value) })} style={field} /></label>}
        {aiLooks.length > 0 && <label style={line}><span>{t('AI가 고른 모습')}</span><SelectField name="" value={test.ai} onChange={ai => edit({ ai })} options={[{ value: '', label: t('기본') }, ...aiLooks.map(l => ({ value: l.name, label: l.name }))]} /></label>}
      </div>}
    </div>}
  </div>
}
const walletStyle = { height: 36, padding: '0 14px', border: 0, borderRadius: 999, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 15 } as const
const toolStyle = { height: 32, minWidth: 32, padding: '0 10px', border: 0, borderRadius: 999, background: 'transparent', color: 'var(--color-text-secondary)', font: 'inherit', fontSize: 13 } as const
