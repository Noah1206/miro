'use client'
import { useId, useState } from 'react'
import { LOCKED_PARTS, LOOK_RESET, PART_CAN, UI_OPS, type PartStyle, type PhotoPlace, type RoomFont, type RoomLook, type RoomPart, type RoomStyle, type UiCond, type UiOp } from '@miro/domain'
import { msg } from '@/lib/i18n'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
import type { SampleTag } from './room-sample'
import { uploadSituationImage } from './actions'
import { box, fieldFont } from './form-parts'
import { SelectField } from './settings-controls'
import { tracked } from './upload-tracker'

/**
 * 1/2 대화방 꾸미기 — 사용자: 배경까지 싹 다 바꾸고, 조건에 맞으면 바뀌고, 고치면 화면에 바로 보이게.
 * 미리보기(room-preview)는 대화방과 같은 스타일 파일·같은 규칙(room-scene)으로 그린다. 요소를 누르면 그 요소를 고친다.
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
export const groupOf = (p: Part) => GROUPS.find(([g]) => PARTS[g].some(x => x[0] === p))![0]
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
export const chosen = (on: boolean) => ({ ...pill, flex: 'none', whiteSpace: 'nowrap', border: `1px solid ${on ? 'var(--color-accent)' : 'var(--color-border)'}`, background: on ? 'var(--color-accent)' : 'transparent', color: on ? 'var(--color-accent-on)' : 'var(--color-text-secondary)', fontWeight: on ? 600 : 400 }) as const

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

// ── 상황 사진 자리 ──
const PHOTOS: Array<[PhotoPlace, string]> = [['inline', msg('글 사이')], ['back', msg('배경')], ['both', msg('둘 다')], ['side', msg('크게 따로')], ['jsx', 'JSX']]
const PHOTO_NOTE: Record<PhotoPlace, string> = {
  inline: msg('AI가 장면에 맞게 고른 사진이 글 사이에 나와요.'), back: msg('글이 그 장면에 닿을 때마다 배경 사진이 바뀌어요. 글 사이에는 나오지 않아요.'),
  both: msg('글 사이에도 나오고, 배경도 같은 사진으로 바뀌어요.'), side: msg('컴퓨터는 왼쪽에 사진, 오른쪽에 대화. 휴대폰은 위에 사진, 아래에 대화가 나와요.'), jsx: msg('사진을 화면(JSX)에 넘겨요. 코드에서 usePhoto()로 지금 사진을 받아요.'),
}
