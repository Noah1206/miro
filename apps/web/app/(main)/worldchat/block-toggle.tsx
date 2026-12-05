'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n/client'

/** 내 모든 삶에서 참여자(지원·자동 매칭·제작자 배치)를 받지 않는다 — 삶마다의 '참여 허용'보다 우선. */
export function BlockToggle({ initial }: { initial: boolean }) {
  const t = useT()
  const [on, setOn] = useState(initial)
  return (
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 'var(--space-4)' }}>
      <input type="checkbox" checked={on} onChange={async e => {
        const next = e.target.checked; setOn(next)
        const r = await fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'block', block: next }) })
        if (!r.ok) setOn(!next)
      }} />
      {t('내 월드에 다른 유저가 들어오지 않게(모든 삶에서 참여자 받지 않기)')}
    </label>
  )
}
