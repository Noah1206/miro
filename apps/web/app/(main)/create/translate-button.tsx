'use client'
import { useState } from 'react'
import { useT } from '@/lib/i18n/client'
import { translateWork } from './helper'

export function TranslateButton({ characterId }: { characterId: string }) {
  const t = useT()
  const [state, setState] = useState<'idle' | 'busy' | 'done' | string>('idle')
  return <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
    <button type="button" disabled={state === 'busy'} onClick={async () => { setState('busy'); const r = await translateWork(characterId).catch(() => ({ error: t('번역하지 못했어요.') })); setState('ok' in r ? 'done' : r.error) }}
      style={{ minHeight: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 14 }}>
      {state === 'busy' ? t('번역 중…') : t('영어·일본어·중국어로 번역')}
    </button>
    <span className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{state === 'done' ? t('번역했어요. 저장된 소개 기준이에요.') : state !== 'idle' && state !== 'busy' ? state : t('저장된 제목·소개를 번역해요. 소개를 고쳐 저장하면 번역이 지워지니 다시 눌러 주세요.')}</span>
  </div>
}
