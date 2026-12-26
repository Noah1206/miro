'use client'
import { useId, useState } from 'react'
import type { UiComponent } from '@miro/db'
import { useT } from '@/lib/i18n/client'
import { UiFrame } from '@/components/ui-frame'
import { box, fieldFont } from './form-parts'
import { uploadScreensZip } from './actions'
import { tracked } from './upload-tracker'

type Row = UiComponent & { id: number; preview?: boolean }
const KIND_LABEL: Record<UiComponent['kind'], string> = { site: '사이트', jsx: 'JSX', html: 'HTML' }

/**
 * 12/8 사용자: 대화방 화면은 zip 으로 코드를 넣는다 — 만들어 둔 JSX·HTML·사이트를 그대로.
 * zip 에 index.html 이 있으면 사이트 하나가 화면 하나, 없으면 .jsx·.html 파일마다 화면 하나(파일 이름 = 버튼 이름).
 * 화면 안에서 sendMessage("글") 을 부르면 그 말이 채팅으로 간다.
 */
export function UiComponentsEditor({ defaultValue }: { defaultValue: UiComponent[] }) {
  const t = useT()
  const uid = useId()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.map((d, id) => ({ id, ...d })))
  const [nextId, setNextId] = useState(defaultValue.length)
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
      else { setRows(rs => [...rs, ...r.screens.map((s, i) => ({ id: nextId + i, ...s }))].slice(0, 10)); setNextId(n => n + r.screens.length); if (r.skipped) setError(t('{n}개 파일은 너무 커서 빠졌어요. 파일 하나에 10만 자(200KB)까지예요.', { n: r.skipped })) }
    } catch { setError(t('올리지 못했어요. 30MB 이하 zip인지 확인해 주세요.')) } finally { setBusy(false) }
  }
  const value = rows.filter(r => r.name.trim() && r.code.trim()).map(({ name, kind, code, tpl }) => ({ name: name.trim(), kind, code, ...(tpl ? { tpl } : {}) }))
  const btn = { minHeight: 34, padding: '0 12px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 13 } as const
  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="uiComponents" value={JSON.stringify(value)} />
      <label htmlFor={`${uid}-zip`} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 96, borderRadius: 10, border: '1.5px dashed var(--color-border-strong)', cursor: busy ? 'wait' : 'pointer', color: 'var(--color-text-primary)' }}>
        <strong style={{ fontSize: 15 }}>{busy ? t('올리는 중…') : t('zip 올리기')}</strong>
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('JSX·HTML 파일이나 index.html 사이트를 zip으로 (30MB까지)')}</span>
      </label>
      <input id={`${uid}-zip`} type="file" hidden accept=".zip,application/zip" disabled={busy || rows.length >= 10} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; void upload(f) }} />
      {error && <p role="alert" className="t-caption" style={{ color: 'var(--color-danger)' }}>{error}</p>}
      {rows.map(r => (
        <div key={r.id} className="stack" style={{ gap: 8, padding: 12, borderRadius: 10, border: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input value={r.name} maxLength={30} aria-label={t('버튼 이름')} onChange={e => patch(r.id, { name: e.target.value })}
              style={{ ...box(false), flex: 1, minWidth: 0, minHeight: 40, padding: '0 10px', borderRadius: 8, fontSize: fieldFont, outline: 'none' }} />
            <span className="t-caption" style={{ flex: 'none', color: 'var(--color-text-tertiary)' }}>{KIND_LABEL[r.kind]}</span>
            <button type="button" onClick={() => patch(r.id, { preview: !r.preview })} style={btn}>{r.preview ? t('닫기') : t('미리보기')}</button>
            <button type="button" aria-label={t('빼기')} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
              style={{ width: 34, height: 34, flex: 'none', borderRadius: 17, border: 0, background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>×</button>
          </div>
          {r.preview && <UiFrame ui={r} status={null} height={360} onSend={text => console.info('[미리보기] 보낼 말:', text)} />}
        </div>
      ))}
    </div>
  )
}
