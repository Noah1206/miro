'use client'
import { useEffect, useRef, useState, useTransition } from 'react'
import { Sheet, useLoginSheet } from '@/components/ui'
import { sendFeedback } from '@/app/(main)/home/actions'
import { useT } from '@/lib/i18n/client'

type Line = { from: 'me' | 'miro'; text: string }

/**
 * 12/12 사용자(레퍼런스): 화면 오른쪽 아래에 떠 있는 말풍선 버튼 — 누르면 문의 창. 로그인 전에는 로그인 시트.
 * 12/12 사용자: 문의 창은 채팅 상담처럼 — 운영자 인사 말풍선, 내가 보낸 말풍선, 아래 입력칸. 보낸 말은 운영자 채널로 바로 간다.
 * 답은 이 창이 아니라 이메일로 온다(대화 기록을 따로 저장하지 않아 창을 닫았다 열면 이번에 보낸 말만 보인다).
 */
export function FeedbackButton({ signedIn }: { signedIn: boolean }) {
  const t = useT(), login = useLoginSheet()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [pending, start] = useTransition()
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [lines, open])
  const submit = () => {
    const body = text.trim()
    if (body.length < 2 || pending) return
    setText(''); setLines(previous => [...previous, { from: 'me', text: body }])
    start(async () => {
      let reply = '전달했어요. 답이 필요하면 가입한 이메일로 연락드릴게요.'
      try { const result = await sendFeedback(body); if (!result.ok) reply = result.error } catch { reply = '지금은 보내지 못했어요. 잠시 후 다시 해 주세요.' }
      setLines(previous => [...previous, { from: 'miro', text: reply }])
    })
  }
  const bubble = (line: Line, key: number) => (
    <div key={key} style={{ display: 'flex', justifyContent: line.from === 'me' ? 'flex-end' : 'flex-start' }}>
      <p style={{ margin: 0, maxWidth: '82%', padding: '10px 14px', borderRadius: line.from === 'me' ? '16px 16px 4px 16px' : '16px 16px 16px 4px', fontSize: 15, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
        background: line.from === 'me' ? 'var(--color-lavender-600)' : 'var(--color-surface-3)', color: line.from === 'me' ? '#fff' : 'var(--color-text-primary)' }}>{line.from === 'miro' ? t(line.text) : line.text}</p>
    </div>
  )
  return <>
    <button type="button" aria-label={t('문의·의견 보내기')} onClick={() => signedIn ? setOpen(true) : login('/home')}
      style={{ position: 'fixed', right: 'clamp(10px, 2vw, 32px)' /* 12/12 사용자: 더 오른쪽 — 본문 폭 안쪽이 아니라 창 오른쪽 끝 기준 */, bottom: 'calc(var(--nav-h) + 16px)', zIndex: 29, display: 'grid', placeItems: 'center', width: 52, height: 52, border: 0, borderRadius: 18, background: 'var(--color-lavender-300)', color: '#fff', boxShadow: '0 6px 18px rgb(0 0 0 / .25)', cursor: 'pointer' }}>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6L4.5 21l4.3-2.3c1 .2 2.1.3 3.2.3 5.5 0 10-3.6 10-8s-4.5-8-10-8z" /><g fill="var(--color-lavender-300)"><circle cx="8" cy="11" r="1.3" /><circle cx="12" cy="11" r="1.3" /><circle cx="16" cy="11" r="1.3" /></g></svg>
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('미로 문의')}>
      <div style={{ display: 'flex', flexDirection: 'column', height: 'min(60dvh, 520px)', padding: '0 var(--gutter) var(--space-4)' }}>
        <div role="log" aria-live="polite" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 12 }}>
          {bubble({ from: 'miro', text: '안녕하세요, 미로예요. 불편한 점이나 바라는 기능, 궁금한 점을 편하게 남겨 주세요. 운영자가 직접 읽어요.' }, -1)}
          {lines.map(bubble)}
          {pending && <div style={{ display: 'flex' }}><p aria-label={t('보내는 중')} style={{ margin: 0, padding: '10px 14px', borderRadius: '16px 16px 16px 4px', background: 'var(--color-surface-3)', color: 'var(--color-text-tertiary)', fontSize: 15 }}>…</p></div>}
          <div ref={end} />
        </div>
        <form onSubmit={event => { event.preventDefault(); submit() }} style={{ flex: 'none', display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <textarea value={text} onChange={event => setText(event.target.value)} maxLength={1000} rows={1} aria-label={t('내용')} placeholder={t('메시지를 입력해 주세요')}
            onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit() } }}
            style={{ flex: 1, minWidth: 0, minHeight: 44, maxHeight: 120, padding: '10px 14px', borderRadius: 22, border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-1)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 16, lineHeight: 1.4, resize: 'none' }} />
          <button type="submit" aria-label={t('보내기')} disabled={pending || text.trim().length < 2}
            style={{ flex: 'none', display: 'grid', placeItems: 'center', width: 44, height: 44, border: 0, borderRadius: '50%', background: 'var(--color-lavender-600)', color: '#fff', cursor: 'pointer', opacity: pending || text.trim().length < 2 ? .4 : 1 }}>
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>
        </form>
      </div>
    </Sheet>
  </>
}
