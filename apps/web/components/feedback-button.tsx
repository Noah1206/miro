'use client'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { usePathname } from 'next/navigation'
import { LogoMark, useLoginSheet } from '@/components/ui'
import { supportLoad, supportSend, supportUpload, type SupportLine } from '@/app/(main)/home/actions'
import { useT } from '@/lib/i18n/client'

const GREETING = '안녕하세요, 미로예요. 불편한 점이나 바라는 기능, 궁금한 점을 편하게 남겨 주세요. 운영자가 직접 읽고 이 창에서 답해 드려요.'
const WAITING = '전달했어요. 운영자가 확인하는 대로 여기에 답이 떠요. 창을 닫아도 대화는 남아 있어요.'
/** 채팅방·만들기·통화처럼 아래에 입력칸이 있는 화면에서는 버튼을 띄우지 않는다(겹친다). */
const HIDDEN = /^\/(chat|messages|create|call|live)(\/|$)|^\/stories\/play\//
/** 12/29 오른쪽 끝에 누를 것(이어하기·>)이나 읽을 글이 있는 화면 — 휴대폰에서 말풍선이 그 위를 가려 숨긴다. 문의는 ☰ 메뉴·설정의 '문의하기'로. */
const TUCKED = /^\/(archive|character|persona|earnings|recharge|my\/(settings|subscription|characters|commands|voices))(\/|$)/

/**
 * 12/12 사용자: 문의 채팅 — 모든 화면 오른쪽 아래의 말풍선 버튼과, 그 위에 뜨는 작은 창(휴대폰은 화면 전체).
 * 12/12 사용자: 홈 탭(자주 묻는 질문)·설정 탭을 빼고 열면 바로 대화(말풍선·사진 첨부)만 남겼다.
 * 새 답장은 SSE(/api/support/stream)로 바로 온다 — 창이 닫혀 있으면 버튼에 빨간 점. 연결이 끊긴 때를 위해 20초마다 한 번 더 읽는다.
 */
export function FeedbackButton({ signedIn, unread = 0, open: openHours, hours }: { signedIn: boolean; unread?: number; open: boolean; hours: string }) {
  const t = useT(), login = useLoginSheet(), pathname = usePathname()
  const [shown, setShown] = useState(false)
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [lines, setLines] = useState<SupportLine[]>([])
  const [dot, setDot] = useState(unread > 0)
  const [note, setNote] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const [uploading, setUploading] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const shownRef = useRef(false); shownRef.current = shown
  const load = useCallback(async () => { try { setLines(await supportLoad()) } catch { /* 다음에 다시 */ } }, [])

  // 알림을 눌러 들어온 경우(/?support=1) 바로 창을 연다.
  useEffect(() => { if (signedIn && new URLSearchParams(location.search).get('support') === '1') setShown(true) }, [signedIn])
  // 실시간 — 로그인한 동안 연결을 하나 열어 둔다. 창이 열려 있으면 다시 읽고, 닫혀 있으면 점만 켠다.
  useEffect(() => {
    if (!signedIn) return
    const source = new EventSource('/api/support/stream')
    source.onmessage = () => { if (shownRef.current) void load(); else setDot(true) }
    return () => source.close()
  }, [signedIn, load])
  useEffect(() => {
    if (!shown) return
    setDot(false); void load()
    const timer = setInterval(() => { if (!document.hidden) void load() }, 20_000)
    return () => clearInterval(timer)
  }, [shown, load])
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [lines, shown, note, photo])

  const submit = () => {
    const body = text.trim(), image = photo
    if ((body.length < 2 && !image) || pending) return
    setText(''); setPhoto(null); setNote(null)
    setLines(previous => [...previous, { id: `local-${Date.now()}`, from: 'me', text: body, image, at: new Date().toISOString() }])
    start(async () => {
      try { const result = await supportSend(body, image); if (!result.ok) setNote(result.error) } catch { setNote('지금은 보내지 못했어요. 잠시 후 다시 해 주세요.') }
      await load()
    })
  }
  const pick = async (file: File | undefined) => {
    if (!file || uploading) return
    setUploading(true); setNote(null)
    const form = new FormData(); form.set('file', file)
    try { const result = await supportUpload(form); if ('url' in result) setPhoto(result.url); else setNote(result.error) }
    catch { setNote('사진을 올리지 못했어요.') } finally { setUploading(false) }
  }
  const bubble = (from: SupportLine['from'], body: string, key: string, image?: string | null) => (
    <div key={key} className="support-row" data-from={from}>
      <div className="support-bubble">
        {from === 'bot' && <span className="support-auto">{t('자동 답변')}</span>}
        {/* eslint-disable-next-line @next/next/no-img-element -- 회원이 올린 첨부 사진 */}
        {image && <a href={image} target="_blank" rel="noopener"><img src={image} alt={t('첨부 사진')} /></a>}
        {body}
      </div>
    </div>
  )
  if (HIDDEN.test(pathname)) return null
  // 새 답장이 와 있거나 창이 열려 있으면 어디서든 보인다.
  const tucked = !dot && !shown && TUCKED.test(pathname)
  const last = lines.at(-1)
  return <>
    {/* 12/12 레퍼런스를 직접 열어 보고 맞춤: 창이 떠도 버튼은 그 자리에 남아 닫기(×)가 된다(휴대폰은 창이 화면을 덮어 머리의 닫기를 쓴다). */}
    <button type="button" aria-label={shown ? t('닫기') : t('문의·의견 보내기')} className="feedback-fab" data-open={shown || undefined} data-tucked={tucked || undefined} onClick={() => shown ? setShown(false) : signedIn ? setShown(true) : login(pathname)}>
      {shown
        ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        : <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6L4.5 21l4.3-2.3c1 .2 2.1.3 3.2.3 5.5 0 10-3.6 10-8s-4.5-8-10-8z" /><g fill="var(--color-lavender-300)"><circle cx="8" cy="11" r="1.3" /><circle cx="12" cy="11" r="1.3" /><circle cx="16" cy="11" r="1.3" /></g></svg>}
      {dot && !shown && <span aria-label={t('새 답장')} className="feedback-dot" />}
    </button>
    {shown && <section role="dialog" aria-label={t('미로 문의')} className="support-panel">
      <header className="support-head">
        <span className="support-logo"><LogoMark size={22} label="" /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>{t('미로 문의')}</strong>
          <span data-open={openHours}>{openHours ? t('지금 운영 중이에요') : t('지금은 운영 시간이 아니에요')} · {hours}</span>
        </div>
        <button type="button" aria-label={t('닫기')} onClick={() => setShown(false)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </header>

      <>
        <div role="log" aria-live="polite" className="support-body support-log">
          {bubble('miro', t(GREETING), 'greeting')}
          {lines.map(line => bubble(line.from, line.text, line.id, line.image))}
          {last?.from === 'me' && !note && bubble('miro', t(WAITING), 'waiting')}
          {note && bubble('miro', t(note), 'note')}
          <div ref={end} />
        </div>
        <form className="support-composer" onSubmit={event => { event.preventDefault(); submit() }}>
          {photo && <div className="support-preview">
            {/* eslint-disable-next-line @next/next/no-img-element -- 방금 올린 첨부 사진 미리보기 */}
            <img src={photo} alt="" /><button type="button" aria-label={t('사진 빼기')} onClick={() => setPhoto(null)}>×</button>
          </div>}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
            <label className="support-attach" aria-label={t('사진 첨부')} data-busy={uploading || undefined}>
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4 4 3 3-2 4 3" /></svg>
              <input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" disabled={uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void pick(file) }} />
            </label>
            <textarea value={text} onChange={event => setText(event.target.value)} maxLength={1000} rows={1} aria-label={t('내용')} placeholder={t('메시지를 입력해 주세요')}
              onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit() } }} />
            <button type="submit" className="support-send" aria-label={t('보내기')} disabled={pending || uploading || (text.trim().length < 2 && !photo)}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          </div>
        </form>
      </>
    </section>}
  </>
}
