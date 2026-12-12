'use client'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { Sheet, useLoginSheet } from '@/components/ui'
import { supportLoad, supportSend, type SupportLine } from '@/app/(main)/home/actions'
import { useT } from '@/lib/i18n/client'

const GREETING = '안녕하세요, 미로예요. 불편한 점이나 바라는 기능, 궁금한 점을 편하게 남겨 주세요. 운영자가 직접 읽고 이 창에서 답해 드려요.'
const WAITING = '전달했어요. 운영자가 확인하는 대로 여기에 답이 떠요. 창을 닫아도 대화는 남아 있어요.'

/**
 * 12/12 사용자: 문의 채팅 — 화면 오른쪽 아래 말풍선 버튼. 로그인 전에는 로그인 시트.
 * 대화는 서버에 남는다(다시 열면 이어진다). 창이 열려 있는 동안 5초마다 새 답장을 읽는다. unread = 아직 안 읽은 운영자 답장 수(빨간 점).
 */
export function FeedbackButton({ signedIn, unread = 0, openNow = false }: { signedIn: boolean; unread?: number; openNow?: boolean }) {
  const t = useT(), login = useLoginSheet()
  const [open, setOpen] = useState(openNow && signedIn)
  const [text, setText] = useState('')
  const [lines, setLines] = useState<SupportLine[]>([])
  const [dot, setDot] = useState(unread > 0)
  const [note, setNote] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const end = useRef<HTMLDivElement>(null)
  const load = useCallback(async () => { try { setLines(await supportLoad()) } catch { /* 다음 주기에 다시 */ } }, [])
  useEffect(() => {
    if (!open) return
    setDot(false); void load()
    const timer = setInterval(() => { if (!document.hidden) void load() }, 5000)
    return () => clearInterval(timer)
  }, [open, load])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [lines, open, note])
  const submit = () => {
    const body = text.trim()
    if (body.length < 2 || pending) return
    setText(''); setNote(null)
    setLines(previous => [...previous, { id: `local-${Date.now()}`, from: 'me', text: body, at: new Date().toISOString() }])
    start(async () => {
      try { const result = await supportSend(body); if (!result.ok) setNote(result.error) } catch { setNote('지금은 보내지 못했어요. 잠시 후 다시 해 주세요.') }
      await load()
    })
  }
  const bubble = (from: 'me' | 'miro', body: string, key: string) => (
    <div key={key} style={{ display: 'flex', justifyContent: from === 'me' ? 'flex-end' : 'flex-start' }}>
      <p style={{ margin: 0, maxWidth: '82%', padding: '10px 14px', borderRadius: from === 'me' ? '16px 16px 4px 16px' : '16px 16px 16px 4px', fontSize: 15, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
        background: from === 'me' ? 'var(--color-lavender-600)' : 'var(--color-surface-3)', color: from === 'me' ? '#fff' : 'var(--color-text-primary)' }}>{body}</p>
    </div>
  )
  const last = lines.at(-1)
  return <>
    <button type="button" aria-label={t('문의·의견 보내기')} className="feedback-fab" onClick={() => signedIn ? setOpen(true) : login('/home')}>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6L4.5 21l4.3-2.3c1 .2 2.1.3 3.2.3 5.5 0 10-3.6 10-8s-4.5-8-10-8z" /><g fill="var(--color-lavender-300)"><circle cx="8" cy="11" r="1.3" /><circle cx="12" cy="11" r="1.3" /><circle cx="16" cy="11" r="1.3" /></g></svg>
      {dot && <span aria-label={t('새 답장')} style={{ position: 'absolute', top: -3, right: -3, width: 14, height: 14, borderRadius: '50%', background: '#F15B62', border: '2px solid var(--color-bg)' }} />}
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('미로 문의')}>
      <div style={{ display: 'flex', flexDirection: 'column', height: 'min(60dvh, 520px)', padding: '0 var(--gutter) var(--space-4)' }}>
        <div role="log" aria-live="polite" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8, paddingBottom: 12 }}>
          {bubble('miro', t(GREETING), 'greeting')}
          {lines.map(line => bubble(line.from, line.text, line.id))}
          {last?.from === 'me' && !note && bubble('miro', t(WAITING), 'waiting')}
          {note && bubble('miro', t(note), 'note')}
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
