'use client'
import { useId, useState } from 'react'
import type { UiComponent, UiTemplate } from '@miro/db'
import { useT } from '@/lib/i18n/client'
import { shrinkImage } from '@/lib/shrink-image'
import { UiFrame } from '@/components/ui-frame'
import { box, fieldFont } from './form-parts'
import { uploadSituationImage } from './actions'

type Row = UiComponent & { id: number; preview?: boolean }
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
const STYLE = '<style>body{margin:0;padding:14px;font-family:system-ui,sans-serif;color:#eee}button{display:block;width:100%;margin:0 0 8px;padding:12px;border-radius:12px;border:1px solid #444;background:#222;color:#fff;font-size:15px;text-align:left;cursor:pointer}dl{margin:0}dt{color:#aaa;font-size:13px}dd{margin:0 0 10px;font-size:15px}img{width:100%;border-radius:12px;display:block}</style>'

/** 코드 없이 만든 화면 → HTML. 선택지는 누르면 그 글이 채팅으로 간다. */
function build(tpl: UiTemplate): string {
  if (tpl.type === 'image') return `${STYLE}<img src="${esc(tpl.image.startsWith('/') ? `https://miroapp.app${tpl.image}` : tpl.image)}" alt="">`
  const lines = tpl.lines.map(l => l.trim()).filter(Boolean)
  if (tpl.type === 'choices') return `${STYLE}${lines.map(l => `<button onclick='sendMessage(${JSON.stringify(l).replace(/'/g, '&#39;')})'>${esc(l)}</button>`).join('')}`
  return `${STYLE}<dl>${lines.map(l => { const [k, ...v] = l.split(':'); return v.length ? `<dt>${esc(k!.trim())}</dt><dd>${esc(v.join(':').trim())}</dd>` : `<dd>${esc(l)}</dd>` }).join('')}</dl>`
}

const KINDS: Array<[UiTemplate['type'] | 'code', string, string]> = [
  ['choices', '선택지 버튼', '누르면 그 말이 바로 채팅으로 가요'],
  ['card', '정보 카드', '인물 정보·규칙·소지품 같은 목록'],
  ['image', '이미지·지도', '지도나 설정화를 크게 보여 줘요'],
  ['code', '직접 코드 넣기', '다른 곳에서 만든 JSX·HTML 그대로'],
]

/**
 * 12/8 '대화방 화면' — 대화방에서 버튼을 누르면 열리는 화면. 기본은 코드 없이(선택지·정보 카드·이미지), 다른 곳의 JSX·HTML 은 '직접 코드 넣기'.
 */
export function UiComponentsEditor({ defaultValue }: { defaultValue: UiComponent[] }) {
  const t = useT()
  const uid = useId()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.map((d, id) => ({ id, ...d })))
  const [nextId, setNextId] = useState(defaultValue.length)
  const [choosing, setChoosing] = useState(false)
  const patch = (id: number, p: Partial<Row>) => setRows(rs => rs.map(r => {
    if (r.id !== id) return r
    const n = { ...r, ...p }
    return n.tpl ? { ...n, kind: 'html', code: build(n.tpl) } : n
  }))
  const add = (k: (typeof KINDS)[number][0]) => {
    const tpl: UiTemplate | undefined = k === 'choices' || k === 'card' ? { type: k, lines: [] } : k === 'image' ? { type: 'image', image: '' } : undefined
    setRows(rs => [...rs, { id: nextId, name: t(KINDS.find(x => x[0] === k)![1]), kind: k === 'code' ? 'jsx' : 'html', code: tpl ? build(tpl) : '', ...(tpl ? { tpl } : {}) }])
    setNextId(n => n + 1); setChoosing(false)
  }
  const upload = async (id: number, file: File | undefined) => {
    if (!file) return
    const fd = new FormData(); fd.set('file', await shrinkImage(file))
    const r = await uploadSituationImage(fd).catch(() => null)
    if (r && 'url' in r) patch(id, { tpl: { type: 'image', image: r.url } })
  }
  const value = rows.filter(r => r.name.trim() && r.code.trim() && (!r.tpl || r.tpl.type === 'image' ? !!r.code : true)).map(({ name, kind, code, tpl }) => ({ name: name.trim(), kind, code, ...(tpl ? { tpl } : {}) }))
  const input = { ...box(false), minHeight: 40, padding: '0 10px', borderRadius: 8, fontSize: fieldFont, outline: 'none', minWidth: 0 } as const
  const area = { ...box(false), width: '100%', padding: 12, borderRadius: 8, fontSize: fieldFont, resize: 'vertical', outline: 'none', fontFamily: 'inherit' } as const
  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="uiComponents" value={JSON.stringify(value)} />
      {rows.map(r => (
        <div key={r.id} className="stack" style={{ gap: 8, padding: 12, borderRadius: 12, border: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input value={r.name} maxLength={30} placeholder={t('버튼 이름 (대화방에 보여요)')} aria-label={t('버튼 이름')} onChange={e => patch(r.id, { name: e.target.value })} style={{ ...input, flex: 1 }} />
            <button type="button" aria-label={t('빼기')} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
              style={{ width: 36, height: 36, flex: 'none', borderRadius: 18, border: 0, background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>×</button>
          </div>
          {r.tpl?.type === 'choices' && <textarea value={r.tpl.lines.join('\n')} rows={4} onChange={e => patch(r.id, { tpl: { type: 'choices', lines: e.target.value.split('\n') } })}
            placeholder={t('한 줄에 선택지 하나\n예) 문을 연다\n예) 뒤로 물러난다')} aria-label={t('선택지')} style={area} />}
          {r.tpl?.type === 'card' && <textarea value={r.tpl.lines.join('\n')} rows={4} onChange={e => patch(r.id, { tpl: { type: 'card', lines: e.target.value.split('\n') } })}
            placeholder={t('한 줄에 하나, 이름: 내용\n예) 소지금: 120골드\n예) 동료: 리안, 세라')} aria-label={t('정보')} style={area} />}
          {r.tpl?.type === 'image' && <>
            <label htmlFor={`${uid}-${r.id}`} style={{ display: 'grid', placeItems: 'center', minHeight: 120, borderRadius: 10, border: r.tpl.image ? 0 : '1.5px dashed var(--color-border-strong)', overflow: 'hidden', cursor: 'pointer', color: 'var(--color-text-tertiary)' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.tpl.image ? <img src={r.tpl.image} alt="" style={{ width: '100%', display: 'block' }} /> : t('+ 이미지 올리기')}
            </label>
            <input id={`${uid}-${r.id}`} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(r.id, f) }} />
          </>}
          {!r.tpl && <>
            <select value={r.kind} onChange={e => patch(r.id, { kind: e.target.value === 'jsx' ? 'jsx' : 'html' })} aria-label={t('코드 종류')} style={{ ...input, alignSelf: 'flex-start' }}>
              <option value="jsx">JSX (React)</option><option value="html">HTML</option>
            </select>
            <textarea value={r.code} onChange={e => patch(r.id, { code: e.target.value.slice(0, 100_000) })} rows={8} spellCheck={false} aria-label={t('코드')}
              placeholder={t('다른 곳에서 만든 코드를 그대로 붙여 넣으세요. sendMessage("글") 로 채팅에 말을 보낼 수 있어요.')}
              style={{ ...area, fontSize: 13, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }} />
          </>}
          <button type="button" onClick={() => setRows(rs => rs.map(x => x.id === r.id ? { ...x, preview: !x.preview } : x))} disabled={!r.code.trim()}
            style={{ alignSelf: 'flex-start', minHeight: 34, padding: '0 12px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 13 }}>{r.preview ? t('미리보기 닫기') : t('미리보기')}</button>
          {r.preview && <UiFrame ui={r} status={null} height={300} onSend={text => console.info('[미리보기] 보낼 말:', text)} />}
        </div>
      ))}
      {rows.length < 10 && (choosing
        ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 8 }}>
            {KINDS.map(([k, label, hint]) => <button key={k} type="button" onClick={() => add(k)}
              style={{ textAlign: 'left', padding: 14, borderRadius: 12, border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-1)', color: 'var(--color-text-primary)', cursor: 'pointer' }}>
              <strong style={{ display: 'block', fontSize: 15 }}>{t(label)}</strong><span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t(hint)}</span>
            </button>)}
          </div>
        : <button type="button" onClick={() => setChoosing(true)}
            style={{ minHeight: 44, borderRadius: 12, border: '1.5px dashed var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: fieldFont }}>{t('+ 화면 추가')} ({rows.length}/10)</button>)}
    </div>
  )
}
