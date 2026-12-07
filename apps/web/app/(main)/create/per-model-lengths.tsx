'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { box } from './form-parts'

const LENGTHS = [['', '권장 따름'], ['short', '짧게'], ['scene', '기본'], ['plus', '조금 길게'], ['long', '길게'], ['saga', '아주 길게']] as const

/** 12/8 모델별 권장 출력량(베이비챗 '개별 설정') — 고른 모델만 저장. */
export function PerModelLengths({ models, defaultValue }: { models: Array<{ id: string; name: string }>; defaultValue: Record<string, string> }) {
  const t = useT()
  const [open, setOpen] = useState(Object.keys(defaultValue).length > 0)
  const [value, setValue] = useState<Record<string, string>>(defaultValue)
  return (
    <div className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="recommendedPerModel" value={open ? JSON.stringify(Object.fromEntries(Object.entries(value).filter(([, v]) => v))) : '{}'} />
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}><input type="checkbox" checked={open} onChange={e => setOpen(e.target.checked)} />{t('모델별로 출력량 따로 정하기')}</label>
      {open && models.map(m => (
        <label key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>
          <select value={value[m.id] ?? ''} onChange={e => setValue(v => ({ ...v, [m.id]: e.target.value }))} style={{ ...box(false), minHeight: 34, padding: '0 8px', borderRadius: 8, fontSize: 13 }}>
            {LENGTHS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
          </select>
        </label>
      ))}
    </div>
  )
}
