'use client'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { UiComponent } from '@miro/db'
import { componentShape, type RoomLook, type UiPlace, type UiWhen } from '@miro/domain'
import { useT } from '@/lib/i18n/client'
import { Switch, useToast } from '@/components/ui'
import { UiFrame } from '@/components/ui-frame'
import type { UiKit } from '@/lib/ui-kit'
import type { CodeError, RoomCode } from '@/lib/room-names'
import { parseLooks, parseStage, roomSetup } from '@/lib/ui-screens'
import { msg } from '@/lib/i18n'
import { box, fieldFont } from './form-parts'
import { previewScreens, uploadScreensZip } from './actions'
import { addRow, Block, Chevron, CondEditor, field, LookEditor, note, pill, Trash, Undo, type CondSource, type Part } from './room-look-editor'
import { roomManual, splitAnswer } from './room-manual'
import { RoomPreview, uploadedPhotos } from './room-preview'
import { readScenery, StageEditor, toStage } from './stage-editor'
import { tracked } from './upload-tracker'
import { UI_LIMITS } from './parse'
import { SelectField } from './settings-controls'
import { UI_BACKGROUND_SAMPLE, UI_FLOAT_SAMPLE, UI_PHOTO_SAMPLE, UI_SAMPLE } from './ui-guide'

type Row = UiComponent & { id: number }
const KIND_LABEL = { site: '사이트', jsx: 'JSX', html: 'HTML' } as const
const WHEN: Array<[UiWhen, string]> = [
  ['always', msg('AI가 알아서')],
  ['keyword', msg('키워드')],
  ['cond', msg('조건')],
  ['button', msg('버튼')],
  ['off', msg('끄기')],
]
const PLACE: Array<[UiPlace, string]> = [
  ['reply', msg('답 안')],
  ['top', msg('위쪽')],
  ['background', msg('배경')],
  ['float', msg('떠 있는 창')],
]
const sub = { margin: 0, fontSize: 15, fontWeight: 500 } as const
const LANGS = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文']] as const
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, lineHeight: 1.6 } as const
const area = { ...box(false), width: '100%', padding: '14px 16px', borderRadius: 10, resize: 'vertical', outline: 'none' } as const

/** 번역 문구 칸 — 언어마다 적은 글 그대로 둔다(쓰는 도중엔 JSON 이 아닐 수 있다). */
const readStrings = (code: string): Record<string, string> => {
  try { const v = JSON.parse(code || '{}') as Record<string, unknown>; return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? x : JSON.stringify(x, null, 2)])) } catch { return {} }
}

/** 저장할 것이 있는 모습만 — 아무것도 안 바꾼 기본 모습은 싣지 않는다. */
const filled = (l: RoomLook) => l.when !== 'base' || !!Object.keys(l.style.bg ?? {}).length || Object.values(l.style.parts ?? {}).some(p => Object.keys(p).length)

/**
 * 대화방 화면(JSX) — 1/2 사용자: 답 안에 바로 나오게, 배경까지 싹 다 바꾸게, 고치면 화면에 바로 보이게.
 * 색·사진·글씨(LookEditor)와 코드로 만드는 JSX 화면이 한 줄로 이어진다(1/2 사용자: 꾸미기와 JSX 를 왜 나누냐). 미리보기(RoomPreview)는 넓은 창에서는 오른쪽 칸(#room-preview-slot), 아니면 맨 위에 붙어 있다.
 * 12/8 의 zip 올리기(JSX·HTML·사이트)와 '화면' 버튼 방식은 그대로 둔다.
 */
export function UiComponentsEditor({ defaultValue, name, show }: { defaultValue: UiComponent[]; name: string; /** 이 탭이 열려 있는가 — 닫혀 있으면 미리보기를 돌리지 않는다. */ show: boolean }) {
  const t = useT()
  const toast = useToast()
  const uid = useId()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.filter(d => d.kind === 'jsx' || d.kind === 'html' || d.kind === 'site').map((d, id) => ({ id, ...d })))
  const [shared, setShared] = useState(() => defaultValue.find(d => d.kind === 'shared')?.code ?? '')
  const [strings, setStrings] = useState(() => readStrings(defaultValue.find(d => d.kind === 'strings')?.code ?? ''))
  const [lang, setLang] = useState<string>('ko')
  const [looks, setLooks] = useState<RoomLook[]>(() => { const all = parseLooks(defaultValue.find(d => d.kind === 'looks')?.code); return [all.find(l => l.when === 'base') ?? { name: '기본', when: 'base', style: {} }, ...all.filter(l => l.when !== 'base')] })
  const [scenery, setScenery] = useState(() => readScenery(parseStage(defaultValue.find(d => d.kind === 'stage')?.code))), stage = useMemo(() => toStage(scenery), [scenery])
  const [css, setCss] = useState(() => defaultValue.find(d => d.kind === 'css')?.code ?? '')
  const { code, wrong } = useRoomCode(css)
  const [lookAt, setLookAt] = useState(0)
  const [part, setPart] = useState<Part>('bg')
  const [broke, setBroke] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [gone, setGone] = useState<{ row: Row; at: number } | null>(null)
  const remove = (r: Row) => { setGone({ row: r, at: rows.findIndex(x => x.id === r.id) }); setRows(rs => rs.filter(x => x.id !== r.id)) }
  const next = useRef(defaultValue.length)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const patch = (id: number, p: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  const upload = async (file: File | undefined) => {
    if (!file) return
    setBusy(true); setError(null)
    const fd = new FormData(); fd.set('file', file)
    try {
      const r = await tracked(uploadScreensZip(fd))
      if ('error' in r) setError(r.error)
      else {
        // 전체 화면용 이름(App)은 버튼으로, 나머지 JSX 는 답 안에 — 아래에서 바꿀 수 있다.
        const added = r.screens.map((s): Row => { const tag = s.kind === 'jsx' ? componentShape(s.code)?.tag : undefined; return { id: next.current++, ...s, ...(s.kind === 'jsx' ? { when: tag && tag !== 'App' ? 'always' as const : 'button' as const } : {}) } })
        setRows(rs => [...rs, ...added].slice(0, UI_LIMITS.items))
        if (r.skipped) setError(t('{n}개 파일은 너무 커서 빠졌어요. 파일 하나에 10만 자(200KB)까지예요.', { n: r.skipped }))
      }
    } catch { setError(t('올리지 못했어요. 30MB 이하 zip인지 확인해 주세요.')) } finally { setBusy(false) }
  }
  const stringsCode = Object.values(strings).some(v => v.trim()) ? JSON.stringify(strings) : ''
  const value = useMemo((): UiComponent[] => [
    ...rows.filter(r => r.code.trim()).map(({ id: _id, ...r }) => ({ ...r, name: r.name.trim() || componentShape(r.code)?.tag || (r.kind === 'jsx' ? 'JSX' : '') })).filter(r => r.name),
    ...(shared.trim() ? [{ name: 'shared', kind: 'shared' as const, code: shared }] : []),
    ...(stringsCode ? [{ name: 'strings', kind: 'strings' as const, code: stringsCode }] : []),
    ...(looks.some(filled) ? [{ name: 'looks', kind: 'looks' as const, code: JSON.stringify(looks.filter(filled)) }] : []),
    ...(stage.places.length || stage.cast.length ? [{ name: 'stage', kind: 'stage' as const, code: JSON.stringify(stage) }] : []),
    ...(css.trim() ? [{ name: 'css', kind: 'css' as const, code: css }] : []),
  ], [rows, shared, stringsCode, looks, stage, css])
  // 미리보기가 쓸 설정과 조건에서 고를 값 — 태그 이름은 저장할 때처럼 코드에서 읽는다.
  const shapes = useMemo(() => new Map(rows.map(r => [r.id, r.kind === 'jsx' ? componentShape(r.code) : null])), [rows])
  const setup = useMemo(() => ({ ...(roomSetup([...(shared.trim() ? [{ name: 'shared', kind: 'shared' as const, code: shared }] : []), ...rows.flatMap(({ id, ...r }) => { const tag = shapes.get(id)?.tag; return tag ? [{ ...r, tag }] : [] }), { name: 'looks', kind: 'looks', code: JSON.stringify(looks) }, { name: 'stage', kind: 'stage', code: JSON.stringify(stage) }]) ?? { names: [], screens: [], looks: [], usesPhoto: false }), ...(code ? { code } : {}) }), [rows, shapes, looks, shared, stage, code])
  const source = useMemo((): CondSource => ({
    tags: rows.flatMap(r => { const x = shapes.get(r.id); return x ? [{ tag: x.tag, props: x.props, when: r.when ?? 'button', keywords: r.keywords ?? [] }] : [] }),
    keys: [...new Set([shared, ...rows.map(r => r.code)].flatMap(code => [...code.matchAll(/UserValue\(\s*['"]([\w.-]+)['"]/g)].map(m => m[1]!)))].slice(0, 50),
  }), [shapes, rows, shared])
  // 미리보기 — 코드가 멈추고 0.7초 뒤 서버가 변환해 준다. 저장하지 않는다.
  const codes = JSON.stringify(value.filter(v => v.kind === 'jsx' || v.kind === 'shared' || v.kind === 'strings').map(({ name, kind, code }) => ({ name, kind, code })))
  const [kit, setKit] = useState<UiKit | null>(null)
  const [checking, setChecking] = useState(false)
  const asked = useRef('')
  const hasJsx = rows.some(r => r.kind === 'jsx' && r.code.trim())
  useEffect(() => {
    if (!hasJsx || !show || asked.current === codes) return
    setChecking(true)
    const timer = setTimeout(async () => {
      asked.current = codes
      const r = await previewScreens(codes).catch(() => null)
      if (asked.current !== codes) return
      if (r) { setKit(r); setBroke(null) } else asked.current = ''
      setChecking(false)
    }, 700)
    return () => clearTimeout(timer)
  }, [codes, hasJsx, show])
  useEffect(() => { setBroke(null) }, [open])
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1200px)'), on = () => setSlot(media.matches ? document.getElementById('room-preview-slot') : null)
    on(); media.addEventListener('change', on)
    return () => media.removeEventListener('change', on)
  }, [])
  const openRow = rows.find(r => r.id === open), openTag = openRow && shapes.get(openRow.id)?.tag
  const preview = show && <RoomPreview kit={kit} setup={setup} source={source} looks={looks} at={lookAt} part={part} name={name || t('캐릭터')}
    screen={openRow && openTag ? { tag: openTag, place: openRow.when === 'button' ? 'reply' : openRow.place ?? 'reply' } : null}
    compact={!slot} height={slot ? 'min(calc(100dvh - 180px), 740px)' : 'min(38dvh, 340px)'} onPart={p => { setPart(p); setOpen(null) }} onError={setBroke} />
  // 사진 자리 그림에는 올려 둔 상황 사진을 쓴다(없으면 데모 사진).
  const [photo, setPhoto] = useState<string>()
  useEffect(() => { if (show) setPhoto(uploadedPhotos()[0]) }, [show])
  const add = (row: Partial<Row> = {}) => { const id = next.current++; setRows(rs => [...rs, { id, name: '', kind: 'jsx', code: '', when: 'always', ...row }]); setOpen(id) }
  const full = rows.length >= UI_LIMITS.items
  const copyManual = async () => {
    const text = roomManual({ name, looks, stage, screens: rows.map(({ id, ...r }) => ({ ...r, tag: shapes.get(id)?.tag })), shared, css })
    try { await navigator.clipboard.writeText(text); toast(t('복사했어요. ChatGPT나 Claude에 붙여 넣고 바라는 모습을 이어서 적어 주세요.')) } catch { toast(t('복사하지 못했어요.'), 'error') }
  }
  /** AI 의 답을 통째로 붙여 넣으면 CSS 는 코드 칸에, JSX 는 화면으로 나눠 넣는다 — 이름이 같은 화면은 코드만 바꾼다. */
  const takeAnswer = (text: string): boolean => {
    const got = splitAnswer(text)
    if (!got) return false
    if (got.css) setCss(got.css.slice(0, UI_LIMITS.css))
    setRows(rs => got.screens.reduce((list, s) => {
      const tag = componentShape(s.code)?.tag, same = tag && list.find(r => r.kind === 'jsx' && componentShape(r.code)?.tag === tag)
      return same ? list.map(r => (r === same ? { ...r, code: s.code } : r)) : [...list, { id: next.current++, name: '', kind: 'jsx' as const, ...s }]
    }, rs).slice(0, UI_LIMITS.items))
    toast(got.css && got.screens.length ? t('CSS와 화면 {n}개를 넣었어요.', { n: got.screens.length }) : got.css ? t('CSS를 넣었어요.') : t('화면 {n}개를 넣었어요.', { n: got.screens.length }))
    return true
  }
  const samples: Array<[string, Partial<Row>]> = [
    [msg('상태창 예시'), { code: UI_SAMPLE }],
    [msg('비 내리는 배경 예시'), { code: UI_BACKGROUND_SAMPLE, place: 'background', guide: t('비가 오는 장면이 되면 넣는다. 비가 그치면 level을 0으로 넣는다.') }],
    [msg('사진 배경 예시'), { code: UI_PHOTO_SAMPLE, place: 'background', when: 'off', pin: true }],
    [msg('선택 창 예시'), { code: UI_FLOAT_SAMPLE, place: 'float', guide: t('유저가 무엇을 할지 골라야 하는 순간에 2~4개를 보여 준다.') }],
  ]
  return (
    <div className="stack" style={{ gap: 44 }}>
      <input type="hidden" name="uiComponents" value={JSON.stringify(value)} />
      {slot ? createPortal(preview, slot) : <div className="room-preview-inline">{preview}</div>}
      <LookEditor looks={looks} at={Math.min(lookAt, looks.length - 1)} part={part} source={source} limit={UI_LIMITS.looks} backdrop={setup.screens.some(s => s.place === 'background') || stage.places.length > 0} staged={!!setup.stage} show={show} scenery={<StageEditor value={scenery} onChange={setScenery} />} photo={photo} onLooks={setLooks} onAt={setLookAt} onPart={p => { setPart(p); setOpen(null) }} />
      <Block title={t('코드')}>
      <button type="button" onClick={() => void copyManual()} style={{ ...pill, width: '100%', minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: fieldFont }}>
        <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 9h11v11H9zM5 15H4V4h11v1" /></svg>{t('AI에게 줄 설명서 복사')}</button>
      <div className="stack" style={{ gap: 8 }}>
        <label htmlFor={`${uid}-css`} style={sub}>CSS</label>
        <textarea id={`${uid}-css`} value={css} maxLength={UI_LIMITS.css} rows={css.trim() ? 14 : 7} spellCheck={false} autoCapitalize="off" placeholder={t('AI의 답을 통째로 붙여 넣어도 돼요.') + '\n\n.reply { background: #00000080; }\n.speaker-name { color: #ffd9a0; }\n.person:not([data-on]) { filter: brightness(.3); }'}
          onPaste={e => { if (takeAnswer(e.clipboardData.getData('text/plain'))) e.preventDefault() }} onChange={e => setCss(e.target.value)} style={{ ...area, ...mono, whiteSpace: 'pre', overflowX: 'auto' }} />
        {wrong.length > 0 && <ul role="alert" style={{ ...note, padding: 0, listStyle: 'none', color: 'var(--color-danger)' }}>{wrong.slice(0, 6).map((e, i) => <li key={i}>{t('{n}번째 줄', { n: e.line })} · {t(e.text, e.vars)}</li>)}{wrong.length > 6 && <li>{t('그 밖에 {n}곳', { n: wrong.length - 6 })}</li>}</ul>}
      </div>
      <h3 style={{ ...sub, marginTop: 8 }}>{t('JSX 화면')}</h3>
      <div className="stack" style={{ gap: 0 }}>
      {rows.map((r, i) => <div key={r.id} style={{ borderTop: i ? '1px solid var(--color-border)' : undefined }}>{r.kind === 'jsx'
        ? <JsxCard row={r} kit={kit} checking={checking} broke={open === r.id ? broke : null} source={source} samples={samples.filter(([, x]) => !rows.some(o => o.code === x.code))} open={open === r.id} onOpen={() => { setOpen(open === r.id ? null : r.id); setPart('bg') }} onPatch={p => patch(r.id, p)} onRemove={() => remove(r)} />
        : <div className="stack" style={{ gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 64 }}>
            <input value={r.name} maxLength={30} aria-label={t('버튼 이름')} onChange={e => patch(r.id, { name: e.target.value })} style={{ ...field, flex: 1, width: 'auto' }} />
            <span style={{ flex: 'none', fontSize: 13, color: 'var(--color-text-secondary)' }}>{KIND_LABEL[r.kind as 'site' | 'html']}</span>
            <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} style={pill}>{open === r.id ? t('닫기') : t('미리보기')}</button>
            <Trash label={t('빼기')} onClick={() => remove(r)} />
          </div>
          {open === r.id && <UiFrame ui={{ name: r.name, kind: r.kind as 'site' | 'html', code: r.code }} status={null} height={360} onSend={text => toast(t('입력창에 채울 말: {text}', { text }))} />}
        </div>}</div>)}
      {gone && <Undo name={`‘${shapeName(gone.row) || t('새 화면')}’`} onUndo={() => { setRows(rs => [...rs.slice(0, gone.at), gone.row, ...rs.slice(gone.at)].slice(0, UI_LIMITS.items)); setGone(null) }} />}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', borderRadius: 10, border: '1.5px dashed var(--color-border-strong)' }}>
        <button type="button" onClick={() => { add(); setPart('bg') }} disabled={full} style={{ ...addRow, border: 0 }}>{t('+ 화면 추가')} ({rows.length}/{UI_LIMITS.items})</button>
        <label htmlFor={`${uid}-zip`} style={{ display: 'flex', alignItems: 'center', padding: '0 20px', borderLeft: '1px solid var(--color-border)', fontSize: fieldFont, color: 'var(--color-text-secondary)', cursor: busy ? 'wait' : 'pointer' }}>{busy ? t('올리는 중…') : t('zip 올리기')}</label>
        <input id={`${uid}-zip`} type="file" hidden accept=".zip,application/zip" disabled={busy || full} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f) }} />
      </div>
      {error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{error}</p>}
      {hasJsx && <details className="create-more">
        <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, paddingRight: 13, fontSize: 15, color: 'var(--color-text-primary)' }}>{t('공용 코드·번역 문구')}<Chevron open={false} /></summary>
        <div className="stack" style={{ gap: 16, paddingTop: 4 }}>
          <div className="stack" style={{ gap: 8 }}>
            <strong style={{ fontSize: 14, fontWeight: 600 }}>{t('공용 코드')}</strong>
            <p style={note}>{t('export를 붙인 이름은 모든 화면에서 바로 쓸 수 있어요.')}</p>
            <textarea value={shared} maxLength={UI_LIMITS.jsx} rows={5} spellCheck={false} aria-label={t('공용 코드')} placeholder={'export const MAX_HP = 100'} onChange={e => setShared(e.target.value)} style={{ ...area, ...mono }} />
            {kit?.errors.shared && <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{t(kit.errors.shared.text, kit.errors.shared.vars)}</p>}
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <strong style={{ fontSize: 14, fontWeight: 600 }}>{t('번역 문구')}</strong>
            <p style={note}>{t("코드에서 t('키')로 부르는 문구예요. 언어마다 JSON으로 적어요. 없는 언어는 한국어로 나와요.")}</p>
            <div role="tablist" aria-label={t('언어')} style={{ display: 'flex', gap: 4, overflowX: 'auto' }}>
              {LANGS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={lang === k} onClick={() => setLang(k)}
                style={{ flex: 'none', minHeight: 44, padding: '0 12px', border: 0, borderBottom: `2px solid ${lang === k ? 'var(--color-accent)' : 'transparent'}`, background: 'none', color: lang === k ? 'var(--color-text-primary)' : 'var(--color-text-secondary)', font: 'inherit', fontSize: 14, cursor: 'pointer' }}>{label}</button>)}
            </div>
            <textarea key={lang} value={strings[lang] ?? ''} maxLength={60_000} rows={5} spellCheck={false} aria-label={t('번역 문구')} placeholder={'{ "ui": { "items": "소지품" } }'} onChange={e => setStrings(s => ({ ...s, [lang]: e.target.value }))} style={{ ...area, ...mono }} />
            {kit?.errors.strings && <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{t(kit.errors.strings.text, kit.errors.strings.vars)}</p>}
          </div>
        </div>
      </details>}
      </Block>
    </div>
  )
}
/** 적는 대로 검사해 미리보기에 입힌다 — 검사기(postcss)는 코드를 적을 때만 받아 온다. */
function useRoomCode(css: string): { code: RoomCode | null; wrong: CodeError[] } {
  const [out, setOut] = useState<{ code: RoomCode | null; wrong: CodeError[] }>({ code: null, wrong: [] })
  useEffect(() => {
    if (!css.trim()) { setOut({ code: null, wrong: [] }); return }
    let alive = true
    const timer = setTimeout(async () => { const { compileRoomCode } = await import('@/lib/room-code'), { errors, ...code } = compileRoomCode(css); if (alive) setOut({ code, wrong: errors }) }, 250)
    return () => { alive = false; clearTimeout(timer) }
  }, [css])
  return out
}
const shapeName = (r: Row) => (r.kind === 'jsx' ? componentShape(r.code)?.tag : r.name) ?? ''

function JsxCard({ row, kit, checking, broke, source, samples, open, onOpen, onPatch, onRemove }: { row: Row; kit: UiKit | null; checking: boolean; /** 그리다 멈춘 까닭 */ broke: string | null; source: CondSource; samples: Array<[string, Partial<Row>]>; open: boolean; onOpen: () => void; onPatch: (p: Partial<Row>) => void; onRemove: () => void }) {
  const t = useT()
  const shape = useMemo(() => componentShape(row.code), [row.code])
  const when = row.when ?? 'button', place = row.place ?? 'reply', byAi = when === 'always' || when === 'keyword'
  const problem = shape ? kit?.errors[shape.tag] : row.code.trim() ? kit?.errors[row.name.trim() || 'JSX'] : undefined
  const desc = new Map((row.props ?? []).map(p => [p.name, p.desc ?? '']))
  const setDesc = (name: string, text: string) => onPatch({ props: (shape?.props ?? []).map(p => ({ ...p, desc: p.name === name ? text : desc.get(p.name) ?? '' })) })
  const pick = (name: string, node: React.ReactNode) => <label style={{ display: 'grid', gap: 6, minWidth: 0, fontSize: 13, color: 'var(--color-text-secondary)' }}>{name}{node}</label>
  return (
    <div className="stack" style={{ gap: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <button type="button" onClick={onOpen} aria-expanded={open} style={{ flex: 1, minWidth: 0, minHeight: 64, display: 'flex', alignItems: 'center', gap: 12, border: 0, background: 'none', color: 'var(--color-text-primary)', font: 'inherit', textAlign: 'left', cursor: 'pointer', padding: 0 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: open ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shape?.tag ?? t('새 화면')}</span>
            <span style={{ display: 'block', marginTop: 2, fontSize: 13, color: problem ? 'var(--color-danger)' : 'var(--color-text-secondary)' }}>{problem ? t('확인 필요') : [row.pin && place !== 'reply' ? t('늘 보임') : t(WHEN.find(w => w[0] === when)![1]), ...(when !== 'button' ? [t(PLACE.find(p => p[0] === place)![1])] : [])].join(' · ')}</span>
          </span><Chevron open={open} />
        </button>
        <Trash label={t('빼기')} onClick={onRemove} />
      </div>
      {open && <div className="stack" style={{ gap: 20, padding: '8px 0 28px' }}>
        {!row.code.trim() && samples.length > 0 && <SelectField name="" value="" placeholder={t('예시에서 시작하기')} onChange={k => onPatch(samples.find(([name]) => name === k)![1])} options={samples.map(([name]) => ({ value: name, label: t(name) }))} />}
        {pick(t('코드'), <textarea value={row.code} maxLength={UI_LIMITS.jsx} rows={12} spellCheck={false} autoCapitalize="off" aria-label={t('코드')} onChange={e => onPatch({ code: e.target.value })}
          placeholder={"function StatusCard({ name = '아리아', hp = 80 }) { … }"} style={{ ...area, ...mono, whiteSpace: 'pre', overflowX: 'auto' }} />)}
        {(problem || broke) && <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{problem ? t(problem.text, problem.vars) : t('그리는 중에 멈췄어요: {why}', { why: broke! })}</p>}
        {row.code.length > UI_LIMITS.jsx * .8 && <p style={note}>{row.code.length.toLocaleString()} / {UI_LIMITS.jsx.toLocaleString()}</p>}
        <p role="status" className="sr-only">{checking ? t('그리는 중…') : ''}</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          {pick(t('언제'), <SelectField name="" value={when} onChange={k => onPatch({ when: k as UiWhen })} options={WHEN.map(([k, name]) => ({ value: k, label: t(name) }))} />)}
          {when !== 'button' && pick(t('어디에'), <SelectField name="" value={place} onChange={k => onPatch({ place: k as UiPlace })} options={PLACE.map(([k, name]) => ({ value: k, label: t(name) }))} />)}
          {when === 'button' && pick(t('버튼 이름'), <input value={row.name} maxLength={30} aria-label={t('버튼 이름')} placeholder={shape?.tag ?? t('버튼 이름')} onChange={e => onPatch({ name: e.target.value })} style={field} />)}
        </div>
        {when === 'keyword' && pick(t('키워드'), <input defaultValue={(row.keywords ?? []).join(', ')} maxLength={200} aria-label={t('키워드')} placeholder={t('쉼표로 나눠 적어요. 예) 상태창, !폰')}
          onChange={e => onPatch({ keywords: e.target.value.split(',').map(k => k.trim()).filter(Boolean) })} style={field} />)}
        {when === 'cond' && <CondEditor conds={row.conds ?? []} source={source} onChange={conds => onPatch({ conds })} />}
        {when !== 'button' && place !== 'reply' && <Switch name="" label={t('늘 띄워 두기')} checked={!!row.pin} onChange={v => onPatch({ pin: v || undefined })} />}
        {byAi && pick(t('AI에게 알려 줄 것'), <textarea value={row.guide ?? ''} maxLength={UI_LIMITS.guide} rows={2} aria-label={t('AI에게 알려 줄 것')} placeholder={t('예) 전투가 끝나면 남은 체력을 보여 준다')} onChange={e => onPatch({ guide: e.target.value })} style={{ ...area, fontSize: fieldFont, fontFamily: 'inherit' }} />)}
        {byAi && !!shape?.props.length && <div className="stack" style={{ gap: 8 }}>
          <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{t('값 설명')}</span>
          {shape.props.map(p => <label key={p.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)', gap: 12, alignItems: 'center' }}>
            <span style={{ ...mono, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.def}>{p.name}{p.def && <span style={{ color: 'var(--color-text-tertiary)' }}> = {p.def}</span>}</span>
            <input value={desc.get(p.name) ?? ''} maxLength={UI_LIMITS.desc} placeholder={t('설명 (선택)')} onChange={e => setDesc(p.name, e.target.value)} style={field} />
          </label>)}
        </div>}
      </div>}
    </div>
  )
}
