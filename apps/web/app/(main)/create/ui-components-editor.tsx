'use client'
import { useState } from 'react'
import type { UiComponent } from '@miro/db'
import { useT } from '@/lib/i18n/client'
import { UiFrame } from '@/components/ui-frame'
import { box, fieldFont } from './form-parts'

type Row = UiComponent & { id: number; preview?: boolean }

/** 12/8 커스텀 화면(JSX·HTML) 편집 — 다른 플랫폼의 JSX 상태창·메뉴를 그대로 붙여 넣는다. 대화방 '화면' 버튼에서 열린다. */
export function UiComponentsEditor({ defaultValue }: { defaultValue: UiComponent[] }) {
  const t = useT()
  const [rows, setRows] = useState<Row[]>(() => defaultValue.map((d, id) => ({ id, ...d })))
  const [nextId, setNextId] = useState(defaultValue.length)
  const patch = (id: number, p: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  const value = rows.filter(r => r.name.trim() && r.code.trim()).map(r => ({ name: r.name.trim(), kind: r.kind, code: r.code }))
  const input = { ...box(false), minHeight: 40, padding: '0 10px', borderRadius: 8, fontSize: fieldFont, outline: 'none', minWidth: 0 } as const
  return (
    <div className="stack" style={{ gap: 12 }}>
      <input type="hidden" name="uiComponents" value={JSON.stringify(value)} />
      <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{t('JSX(React) 또는 HTML을 그대로 붙여 넣으세요. sendMessage("글")로 채팅에 말을 보내고, miro.state.status 로 지금 상태창을 읽어요.')}</p>
      {rows.map(r => (
        <div key={r.id} className="stack" style={{ gap: 8, padding: 12, borderRadius: 12, border: '1px solid var(--color-border)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input value={r.name} maxLength={30} placeholder={t('화면 이름 (예: 상태창, 지도, 인벤토리)')} aria-label={t('화면 이름')} onChange={e => patch(r.id, { name: e.target.value })} style={{ ...input, flex: 1 }} />
            <select value={r.kind} onChange={e => patch(r.id, { kind: e.target.value === 'jsx' ? 'jsx' : 'html' })} aria-label={t('종류')} style={{ ...input, flex: 'none' }}>
              <option value="jsx">JSX</option><option value="html">HTML</option>
            </select>
            <button type="button" aria-label={t('화면 빼기')} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}
              style={{ width: 36, height: 36, flex: 'none', borderRadius: 18, border: 0, background: 'var(--color-surface-3)', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>×</button>
          </div>
          <textarea value={r.code} onChange={e => patch(r.id, { code: e.target.value.slice(0, 100_000), preview: false })} rows={10} spellCheck={false} aria-label={t('코드')}
            placeholder={r.kind === 'jsx' ? 'export default function App() {\n  const [hp, setHp] = useState(100)\n  return <button onClick={() => sendMessage("공격한다")}>공격 (HP {hp})</button>\n}' : '<button onclick="sendMessage(\'공격한다\')">공격</button>'}
            style={{ ...box(false), width: '100%', padding: 12, borderRadius: 8, fontSize: 13, lineHeight: 1.5, resize: 'vertical', outline: 'none', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }} />
          <button type="button" onClick={() => patch(r.id, { preview: !r.preview })} disabled={!r.code.trim()}
            style={{ alignSelf: 'flex-start', minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 13 }}>{r.preview ? t('미리보기 닫기') : t('미리보기')}</button>
          {r.preview && <UiFrame ui={r} status={null} height={360} onSend={text => alertLess(text)} />}
        </div>
      ))}
      {rows.length < 10 && <button type="button" onClick={() => { setRows(rs => [...rs, { id: nextId, name: '', kind: 'jsx', code: '' }]); setNextId(n => n + 1) }}
        style={{ minHeight: 44, borderRadius: 12, border: '1.5px dashed var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-secondary)', cursor: 'pointer', font: 'inherit', fontSize: fieldFont }}>{t('+ 화면 추가')} ({rows.length}/10)</button>}
    </div>
  )
}
/** 미리보기에서 sendMessage 를 누르면 콘솔에만 — 만들기 화면엔 보낼 대화방이 없다. */
const alertLess = (text: string) => console.info('[miro ui preview] sendMessage:', text)
