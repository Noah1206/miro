'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n/client'

/** 배치 인원의 '들어가기' — 참여를 허용한 플레이어의 삶에 바로. */
export function PoolEnter({ slug, kind, label }: { slug: string; kind: string; label: string }) {
  const t = useT()
  const [msg, setMsg] = useState('')
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <button type="button" style={{ padding: '8px 12px', borderRadius: 10, border: 0, background: 'var(--color-accent)', color: 'var(--color-accent-on)', font: 'inherit', fontSize: 14, fontWeight: 700, cursor: 'pointer' }} onClick={async () => {
        setMsg('')
        const r = await fetch('/api/worldchat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: 'place', slug, kind }) })
        const j = await r.json().catch(() => ({}))
        if (j.ok) window.location.href = `/w/${slug}/p/${j.participantId}`
        else setMsg(j.error === 'no_life' ? t('지금 참여자를 받는 플레이어가 없어요. 잠시 뒤에 다시 해 주세요.') : j.error === 'already' ? t('이미 이 삶에 들어가 있거나 대기 중이에요.') : j.error ?? 'error')
      }}>{t('{kind}(으)로 들어가기', { kind: label })}</button>
      {msg && <span style={{ fontSize: 12, color: 'var(--color-danger, #d33)' }}>{msg}</span>}
    </span>
  )
}
