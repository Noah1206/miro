'use client'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { UiComponent } from '@miro/db'
import { componentShape, type UiWhen } from '@miro/domain'
import { useT } from '@/lib/i18n/client'
import { useToast } from '@/components/ui'
import { UiFrame } from '@/components/ui-frame'
import { UiInline } from '@/components/ui-inline'
import type { UiKit } from '@/lib/ui-kit'
import { msg } from '@/lib/i18n'
import { box, fieldFont } from './form-parts'
import { previewScreens, uploadScreensZip } from './actions'
import { tracked } from './upload-tracker'
import { UI_LIMITS } from './parse'
import { UI_AI_GUIDE, UI_SAMPLE } from './ui-guide'

type Row = UiComponent & { id: number }
const KIND_LABEL = { site: '사이트', jsx: 'JSX', html: 'HTML' } as const
const WHEN: Array<[UiWhen, string, string]> = [
  ['always', msg('항상'), msg('AI가 대화를 보고 어울릴 때 답 안에 띄워요. 매 턴 이 화면을 AI에게 알려 줘서 답이 조금 비싸져요.')],
  ['keyword', msg('키워드'), msg('유저가 보낸 말에 아래 낱말이 있을 때만 답 안에 띄워요. 평소에는 비용이 늘지 않아요.')],
  ['button', msg('버튼'), msg('답 안에는 나오지 않고, 대화방의 화면 버튼을 눌러서 열어요.')],
  ['off', msg('끄기'), msg('새로 띄우지 않아요. 이미 나온 화면은 그대로 보여요.')],
]
const LANGS = [['ko', '한국어'], ['en', 'English'], ['ja', '日本語'], ['zh-CN', '简体中文'], ['zh-TW', '繁體中文']] as const
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, lineHeight: 1.6 } as const
const area = { ...box(false), width: '100%', padding: 12, borderRadius: 8, resize: 'vertical', outline: 'none' } as const
const pill = { minHeight: 44, padding: '0 14px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', font: 'inherit', fontSize: 14 } as const
const note = { margin: 0, fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-secondary)' } as const

/** 번역 문구 칸 — 언어마다 적은 글 그대로 둔다(쓰는 도중엔 JSON 이 아닐 수 있다). */
const readStrings = (code: string): Record<string, string> => {
  try { const v = JSON.parse(code || '{}') as Record<string, unknown>; return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? x : JSON.stringify(x, null, 2)])) } catch { return {} }
}

/**
 * 대화방 화면(JSX) — 1/2 사용자: 답 안에 바로 나오게. 코드를 붙여 넣으면 AI 가 쓰는 태그와 값을 찾아 주고 옆에서 바로 그려 본다.
 * 12/8 의 zip 올리기(JSX·HTML·사이트)와 '화면' 버튼 방식은 그대로 둔다.
 */
export function UiComponentsEditor({ defaultValue }: { defaultValue: UiComponent[] }) {
  const t = useT()
  const toast = useToast()
  const uid = useId()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.filter(d => d.kind !== 'shared' && d.kind !== 'strings').map((d, id) => ({ id, ...d })))
  const [shared, setShared] = useState(() => defaultValue.find(d => d.kind === 'shared')?.code ?? '')
  const [strings, setStrings] = useState(() => readStrings(defaultValue.find(d => d.kind === 'strings')?.code ?? ''))
  const [lang, setLang] = useState<string>('ko')
  const [open, setOpen] = useState<number | null>(null)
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
  ], [rows, shared, stringsCode])
  // 미리보기 — 코드가 멈추고 0.7초 뒤 서버가 변환해 준다. 저장하지 않는다.
  const source = JSON.stringify(value.filter(v => v.kind === 'jsx' || v.kind === 'shared' || v.kind === 'strings').map(({ name, kind, code }) => ({ name, kind, code })))
  const [kit, setKit] = useState<UiKit | null>(null)
  const [checking, setChecking] = useState(false)
  const asked = useRef('')
  const hasJsx = rows.some(r => r.kind === 'jsx' && r.code.trim())
  useEffect(() => {
    if (!hasJsx || open === null || asked.current === source) return
    setChecking(true)
    const timer = setTimeout(async () => {
      asked.current = source
      const r = await previewScreens(source).catch(() => null)
      if (asked.current !== source) return
      if (r) setKit(r); else asked.current = ''
      setChecking(false)
    }, 700)
    return () => clearTimeout(timer)
  }, [source, hasJsx, open])
  const add = () => { const id = next.current++; setRows(rs => [...rs, { id, name: '', kind: 'jsx', code: rs.some(r => r.code === UI_SAMPLE) ? '' : UI_SAMPLE, when: 'always' }]); setOpen(id) }
  const copyGuide = async () => { try { await navigator.clipboard.writeText(UI_AI_GUIDE); toast(t('복사했어요. ChatGPT나 Claude에 붙여 넣고 만들고 싶은 화면을 이어서 적어 주세요.')) } catch { toast(t('복사하지 못했어요. 다시 눌러 주세요.')) } }
  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="uiComponents" value={JSON.stringify(value)} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={add} disabled={rows.length >= UI_LIMITS.items} style={{ ...pill, border: 0, background: 'var(--color-accent)', color: 'var(--color-accent-on)', fontWeight: 600 }}>{t('+ 화면 추가')}</button>
        <button type="button" onClick={copyGuide} style={pill}>{t('AI에게 맡길 안내문 복사')}</button>
        <label htmlFor={`${uid}-zip`} style={{ ...pill, display: 'inline-flex', alignItems: 'center', cursor: busy ? 'wait' : 'pointer' }}>{busy ? t('올리는 중…') : t('zip 올리기')}</label>
        <input id={`${uid}-zip`} type="file" hidden accept=".zip,application/zip" disabled={busy || rows.length >= UI_LIMITS.items} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f) }} />
      </div>
      <p style={note}>{t('JSX 코드를 붙여 넣으면 AI가 답 안에 화면을 띄우고 값을 채워요. zip은 JSX·HTML 파일이나 index.html 사이트를 30MB까지 받아요.')}</p>
      {error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{error}</p>}
      {rows.map(r => r.kind === 'jsx'
        ? <JsxCard key={r.id} row={r} kit={kit} checking={checking} open={open === r.id} onOpen={() => setOpen(open === r.id ? null : r.id)} onPatch={p => patch(r.id, p)} onRemove={() => setRows(rs => rs.filter(x => x.id !== r.id))} />
        : <div key={r.id} className="stack" style={{ gap: 8, padding: 12, borderRadius: 10, border: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input value={r.name} maxLength={30} aria-label={t('버튼 이름')} onChange={e => patch(r.id, { name: e.target.value })}
              style={{ ...box(false), flex: 1, minWidth: 0, minHeight: 44, padding: '0 10px', borderRadius: 8, fontSize: fieldFont, outline: 'none' }} />
            <span className="t-caption" style={{ flex: 'none', color: 'var(--color-text-tertiary)' }}>{KIND_LABEL[r.kind as 'site' | 'html']}</span>
            <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} style={pill}>{open === r.id ? t('닫기') : t('미리보기')}</button>
            <Remove label={t('빼기')} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))} />
          </div>
          {open === r.id && <UiFrame ui={{ name: r.name, kind: r.kind as 'site' | 'html', code: r.code }} status={null} height={360} onSend={text => toast(t('입력창에 채울 말: {text}', { text }))} />}
        </div>)}
      {hasJsx && <details className="create-more">
        <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', alignItems: 'center', gap: 6, minHeight: 48, fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)' }}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>{t('공용 코드·번역 문구')}
        </summary>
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
    </div>
  )
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" aria-label={label} onClick={onClick}
    style={{ width: 44, height: 44, flex: 'none', borderRadius: 8, border: 0, background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)', cursor: 'pointer', fontSize: 16 }}>×</button>
}

function JsxCard({ row, kit, checking, open, onOpen, onPatch, onRemove }: { row: Row; kit: UiKit | null; checking: boolean; open: boolean; onOpen: () => void; onPatch: (p: Partial<Row>) => void; onRemove: () => void }) {
  const t = useT()
  const toast = useToast()
  const shape = useMemo(() => componentShape(row.code), [row.code])
  const [broke, setBroke] = useState<string | null>(null)
  // 새로 변환되면 지난 오류를 지우고 다시 그려 본다 — 오류로 가려 둔 동안은 화면이 보이지 않아 스스로 다시 시작하지 못한다.
  useEffect(() => { setBroke(null) }, [kit])
  const when = row.when ?? 'button'
  const problem = shape ? kit?.errors[shape.tag] : row.code.trim() ? kit?.errors[row.name.trim() || 'JSX'] : undefined
  const desc = new Map((row.props ?? []).map(p => [p.name, p.desc ?? '']))
  const setDesc = (name: string, text: string) => onPatch({ props: (shape?.props ?? []).map(p => ({ ...p, desc: p.name === name ? text : desc.get(p.name) ?? '' })) })
  const example = shape ? `<${shape.tag}${shape.props.filter(p => p.def).map(p => ` ${p.name}=${p.type === 'string' ? p.def : `{${p.def}}`}`).join('')} />` : ''
  const label = { fontSize: 14, fontWeight: 600 } as const
  return (
    <div className="stack" style={{ gap: 16, padding: 12, borderRadius: 10, border: '1px solid var(--color-border)' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button type="button" onClick={onOpen} aria-expanded={open} style={{ flex: 1, minWidth: 0, minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, border: 0, background: 'none', color: 'var(--color-text-primary)', font: 'inherit', textAlign: 'left', cursor: 'pointer', padding: 0 }}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none', transform: open ? 'rotate(180deg)' : undefined }}><path d="m6 9 6 6 6-6" /></svg>
          <strong style={{ fontSize: 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{shape?.tag ?? t('새 화면')}</strong>
          <span style={{ flex: 'none', fontSize: 13, color: problem ? 'var(--color-danger)' : 'var(--color-text-secondary)' }}>{problem ? t('확인 필요') : t(WHEN.find(w => w[0] === when)![1])}</span>
        </button>
        <Remove label={t('빼기')} onClick={onRemove} />
      </div>
      {open && <>
        <div className="stack" style={{ gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><strong style={label}>{t('코드')}</strong><span style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums', color: 'var(--color-text-tertiary)' }}>{row.code.length.toLocaleString()} / {UI_LIMITS.jsx.toLocaleString()}</span></div>
          <textarea value={row.code} maxLength={UI_LIMITS.jsx} rows={14} spellCheck={false} autoCapitalize="off" aria-label={t('코드')} onChange={e => onPatch({ code: e.target.value })}
            placeholder={"function StatusCard({ name = '아리아', hp = 80 }) { … }"} style={{ ...area, ...mono, whiteSpace: 'pre', overflowX: 'auto' }} />
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <strong style={label}>{t('미리보기')}</strong>
          <div style={{ padding: 12, borderRadius: 8, border: '1px dashed var(--color-border-strong)', minHeight: 48, color: 'var(--color-text-primary)' }}>
            {problem || broke ? <p role="alert" style={{ ...note, color: 'var(--color-danger)' }}>{problem ? t(problem.text, problem.vars) : t('그리는 중에 멈췄어요: {why}', { why: broke! })}</p>
              : !shape || !kit?.comps[shape.tag] ? <p style={note}>{checking ? t('그리는 중…') : t('코드를 붙여 넣으면 여기에 보여요.')}</p> : null}
            {shape && kit?.comps[shape.tag] && !problem && <div hidden={!!broke} style={{ maxWidth: 480 }}><UiInline kit={kit} tag={shape.tag} props={{}} live workId="preview" onError={setBroke}
              onSend={text => toast(t('입력창에 채울 말: {text}', { text }))} onFill={text => toast(t('입력창에 채울 말: {text}', { text }))} /></div>}
          </div>
          {example && <p style={{ ...note, ...mono, fontSize: 12, overflowWrap: 'anywhere' }}>{t('AI가 쓰는 태그')} {example}</p>}
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <strong style={label}>{t('언제 띄울까요?')}</strong>
          <div role="radiogroup" aria-label={t('언제 띄울까요?')} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4, padding: 4, borderRadius: 10, background: 'var(--color-surface-2)' }}>
            {WHEN.map(([k, name]) => <button key={k} type="button" role="radio" aria-checked={when === k} onClick={() => onPatch({ when: k })}
              style={{ font: 'inherit', minHeight: 44, border: 0, borderRadius: 6, background: when === k ? 'var(--color-accent)' : 'transparent', color: when === k ? 'var(--color-accent-on)' : 'var(--color-text-secondary)', fontWeight: when === k ? 600 : 400, fontSize: 14, cursor: 'pointer' }}>{t(name)}</button>)}
          </div>
          <p style={note}>{t(WHEN.find(w => w[0] === when)![2])}</p>
          {when === 'keyword' && <input defaultValue={(row.keywords ?? []).join(', ')} maxLength={200} aria-label={t('키워드')} placeholder={t('쉼표로 나눠 적어요. 예) 상태창, !폰')}
            onChange={e => onPatch({ keywords: e.target.value.split(',').map(k => k.trim()).filter(Boolean) })} style={{ ...box(false), minHeight: 44, padding: '0 12px', borderRadius: 8, fontSize: fieldFont, outline: 'none' }} />}
          {when === 'button' && <input value={row.name} maxLength={30} aria-label={t('버튼 이름')} placeholder={shape?.tag ?? t('버튼 이름')} onChange={e => onPatch({ name: e.target.value })} style={{ ...box(false), minHeight: 44, padding: '0 12px', borderRadius: 8, fontSize: fieldFont, outline: 'none' }} />}
        </div>
        {(when === 'always' || when === 'keyword') && <>
          <div className="stack" style={{ gap: 8 }}>
            <strong style={label}>{t('사용 지침')}</strong>
            <textarea value={row.guide ?? ''} maxLength={UI_LIMITS.guide} rows={2} aria-label={t('사용 지침')} placeholder={t('예) 전투가 끝나면 남은 체력을 보여 준다')} onChange={e => onPatch({ guide: e.target.value })} style={{ ...area, fontSize: fieldFont, fontFamily: 'inherit' }} />
            <p style={note}>{t('AI가 언제 어떻게 쓸지 적어 주세요. 비워 두면 이름과 값을 보고 알아서 써요.')}</p>
          </div>
          {!!shape?.props.length && <div className="stack" style={{ gap: 8 }}>
            <strong style={label}>{t('값 설명')}</strong>
            <p style={note}>{t('코드에서 찾은 값이에요. 설명을 적으면 AI가 더 정확하게 채워요.')}</p>
            {shape.props.map(p => <label key={p.name} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 3fr)', gap: 8, alignItems: 'center' }}>
              <span style={{ ...mono, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={p.def}>{p.name}{p.def && <span style={{ color: 'var(--color-text-tertiary)' }}> = {p.def}</span>}</span>
              <input value={desc.get(p.name) ?? ''} maxLength={UI_LIMITS.desc} placeholder={t('설명 (선택)')} onChange={e => setDesc(p.name, e.target.value)} style={{ ...box(false), minWidth: 0, minHeight: 44, padding: '0 10px', borderRadius: 8, fontSize: fieldFont, outline: 'none' }} />
            </label>)}
          </div>}
        </>}
      </>}
    </div>
  )
}
