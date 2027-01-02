'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from '@/components/ui/sheet'
import { useToast } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { UiFrame } from '@/components/ui-frame'
import { composeFromUi, UiInline, useUiRoom } from '@/components/ui-inline'
import type { ScreenButton } from '@/lib/ui-screens'

/** 12/8 대화방 '화면' 버튼 — 제작자 커스텀 화면(JSX·HTML)을 시트로 연다. 화면이 보낸 말은 입력창에 채우기만 한다(12/26 — 전에는 바로 전송돼 누르는 순간 턴을 썼다). */
export function UiPanel({ components }: { components: ScreenButton[] }) {
  const t = useT()
  const { kit, workId, status } = useUiRoom()
  const toast = useToast()
  const [open, setOpen] = useState<number | null>(null)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useEffect(() => { setSlot(document.getElementById('chat-screens-slot')) }, [])
  if (!components.length) return null
  const send = (text: string) => { setOpen(null); composeFromUi(text) }
  const current = open === null ? null : components[open] ?? null
  return <>
    {slot && createPortal(<button type="button" onClick={() => setOpen(0)} aria-label={t('화면 열기')}
      style={{ flex: 'none', height: 32, maxWidth: 140, padding: '0 12px', borderRadius: 999, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', fontSize: 13, fontWeight: 600, cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
      ▦ {components.length === 1 ? components[0]!.name : t('화면')}
    </button>, slot)}
    <Sheet open={open !== null} onClose={() => setOpen(null)} title={components[open ?? 0]?.name ?? t('화면')}>
      {components.length > 1 && <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 10 }}>
        {components.map((c, i) => <button key={c.name} type="button" onClick={() => setOpen(i)} aria-pressed={open === i}
          style={{ flex: 'none', padding: '6px 12px', borderRadius: 999, border: 0, background: open === i ? 'var(--color-accent)' : 'var(--color-surface-3)', color: open === i ? 'var(--color-accent-on)' : 'var(--color-text-primary)', fontSize: 13, cursor: 'pointer' }}>{c.name}</button>)}
      </div>}
      {current && (current.kind !== 'jsx' ? <UiFrame key={open} ui={current} status={status} height="min(70dvh, 640px)" onSend={send} onToast={text => toast(text)} />
        : kit?.comps[current.tag] ? <UiInline key={open} kit={kit} workId={workId} status={status} tag={current.tag} props={{}} live height="min(70dvh, 640px)" onSend={send} onFill={text => { setOpen(null); composeFromUi(text, true) }} />
        : <p className="t-body" style={{ color: 'var(--color-text-secondary)' }}>{t('이 화면은 지금 열 수 없어요.')}</p>)}
      <p className="t-caption" style={{ margin: '8px 0 0', color: 'var(--color-text-tertiary)' }}>{t('제작자가 만든 화면이에요. 비밀번호나 개인정보를 적지 마세요.')}</p>
    </Sheet>
  </>
}
