'use client'
import { useState } from 'react'
import { Sheet } from '@/components/ui/sheet'
import { useToast } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { UiFrame, type UiCode } from '@/components/ui-frame'

/** 12/8 대화방 '화면' 버튼 — 제작자 커스텀 화면(JSX·HTML)을 시트로 연다. 화면이 보낸 말은 입력창으로(miro:compose 이벤트, composer.tsx). */
export function UiPanel({ components, status }: { components: UiCode[]; status: string | null }) {
  const t = useT()
  const toast = useToast()
  const [open, setOpen] = useState<number | null>(null)
  if (!components.length) return null
  const send = (text: string) => { setOpen(null); window.dispatchEvent(new CustomEvent('miro:compose', { detail: { text, send: true } })) }
  return <>
    <button type="button" onClick={() => setOpen(0)} aria-label={t('화면 열기')}
      style={{ position: 'fixed', right: 16, bottom: 'calc(140px + env(safe-area-inset-bottom))', zIndex: 30, minHeight: 40, padding: '0 14px', borderRadius: 20, border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
      ▦ {components.length === 1 ? components[0]!.name : t('화면')}
    </button>
    <Sheet open={open !== null} onClose={() => setOpen(null)} title={components[open ?? 0]?.name ?? t('화면')}>
      {components.length > 1 && <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 10 }}>
        {components.map((c, i) => <button key={c.name} type="button" onClick={() => setOpen(i)} aria-pressed={open === i}
          style={{ flex: 'none', padding: '6px 12px', borderRadius: 999, border: 0, background: open === i ? 'var(--color-accent)' : 'var(--color-surface-3)', color: open === i ? 'var(--color-accent-on)' : 'var(--color-text-primary)', fontSize: 13, cursor: 'pointer' }}>{c.name}</button>)}
      </div>}
      {open !== null && components[open] && <UiFrame key={open} ui={components[open]} status={status} height="min(70dvh, 640px)" onSend={send} onToast={text => toast(text)} />}
    </Sheet>
  </>
}
