'use client'
import { useState, useTransition } from 'react'
import { Button, Sheet, useLoginSheet, useToast } from '@/components/ui'
import { sendFeedback } from '@/app/(main)/home/actions'
import { useT } from '@/lib/i18n/client'

/** 12/12 사용자(레퍼런스): 화면 오른쪽 아래에 떠 있는 말풍선 버튼 — 누르면 문의·의견을 적어 보내는 시트. 로그인 전에는 로그인 시트. */
export function FeedbackButton({ signedIn }: { signedIn: boolean }) {
  const t = useT(), toast = useToast(), login = useLoginSheet()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [pending, start] = useTransition()
  const submit = () => start(async () => {
    try {
      const result = await sendFeedback(text)
      if (result.ok) { setText(''); setOpen(false); toast(t('보냈어요. 읽고 답이 필요하면 이메일로 연락드릴게요.')) }
      else toast(t(result.error))
    } catch { toast(t('지금은 보내지 못했어요. 잠시 후 다시 해 주세요.')) }
  })
  return <>
    <button type="button" aria-label={t('문의·의견 보내기')} onClick={() => signedIn ? setOpen(true) : login('/home')}
      style={{ position: 'fixed', right: 'max(16px, calc((100vw - var(--page-w, 100vw)) / 2 + 16px))', bottom: 'calc(var(--nav-h) + 16px)', zIndex: 29, display: 'grid', placeItems: 'center', width: 52, height: 52, border: 0, borderRadius: 18, background: 'var(--color-lavender-300)', color: '#fff', boxShadow: '0 6px 18px rgb(0 0 0 / .25)', cursor: 'pointer' }}>
      <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6L4.5 21l4.3-2.3c1 .2 2.1.3 3.2.3 5.5 0 10-3.6 10-8s-4.5-8-10-8z" /><g fill="var(--color-lavender-300)"><circle cx="8" cy="11" r="1.3" /><circle cx="12" cy="11" r="1.3" /><circle cx="16" cy="11" r="1.3" /></g></svg>
    </button>
    <Sheet open={open} onClose={() => setOpen(false)} title={t('문의·의견 보내기')}>
      <form className="stack" style={{ gap: 12, padding: '0 var(--gutter) var(--space-5)' }} onSubmit={event => { event.preventDefault(); submit() }}>
        <p className="t-caption" style={{ margin: 0, color: 'var(--color-text-secondary)' }}>{t('불편한 점, 바라는 기능, 궁금한 점을 적어 주세요. 운영자가 직접 읽어요.')}</p>
        <textarea value={text} onChange={event => setText(event.target.value)} maxLength={1000} rows={6} required aria-label={t('내용')} placeholder={t('내용을 적어 주세요')}
          style={{ width: '100%', padding: 12, borderRadius: 10, border: '1px solid var(--color-border-strong)', background: 'var(--color-surface-1)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 16, lineHeight: 1.5, resize: 'vertical' }} />
        <Button type="submit" variant="primary" size="lg" full disabled={pending || text.trim().length < 5} status={pending ? 'loading' : 'idle'}>{t('보내기')}</Button>
      </form>
    </Sheet>
  </>
}
