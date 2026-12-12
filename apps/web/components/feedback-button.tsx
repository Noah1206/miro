'use client'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { usePathname } from 'next/navigation'
import { LogoMark, useLoginSheet } from '@/components/ui'
import { supportClear, supportLoad, supportSend, supportUpload, type SupportLine } from '@/app/(main)/home/actions'
import { useT } from '@/lib/i18n/client'

const GREETING = '안녕하세요, 미로예요. 불편한 점이나 바라는 기능, 궁금한 점을 편하게 남겨 주세요. 운영자가 직접 읽고 이 창에서 답해 드려요.'
const WAITING = '전달했어요. 운영자가 확인하는 대로 여기에 답이 떠요. 창을 닫아도 대화는 남아 있어요.'
/** 채팅방·만들기·통화처럼 아래에 입력칸이 있는 화면에서는 버튼을 띄우지 않는다(겹친다). */
const HIDDEN = /^\/(chat|messages|create|call|live)(\/|$)|^\/stories\/play\//
type Tab = 'home' | 'chat' | 'settings'

/**
 * 12/12 사용자: 문의 채팅 — 모든 화면 오른쪽 아래의 말풍선 버튼과, 그 위에 뜨는 작은 창(휴대폰은 화면 전체).
 * 탭 셋: 홈(인사·운영 시간·자주 묻는 질문) · 대화(말풍선·사진 첨부) · 설정(알림 안내·기록 지우기).
 * 새 답장은 SSE(/api/support/stream)로 바로 온다 — 창이 닫혀 있으면 버튼에 빨간 점. 연결이 끊긴 때를 위해 20초마다 한 번 더 읽는다.
 */
export function FeedbackButton({ signedIn, unread = 0, open: openHours, hours, faq }: { signedIn: boolean; unread?: number; open: boolean; hours: string; faq: [string, string][] }) {
  const t = useT(), login = useLoginSheet(), pathname = usePathname()
  const [shown, setShown] = useState(false)
  const [tab, setTab] = useState<Tab>('home')
  const [text, setText] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [lines, setLines] = useState<SupportLine[]>([])
  const [dot, setDot] = useState(unread > 0)
  const [note, setNote] = useState<string | null>(null)
  const [asked, setAsked] = useState<number | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [pending, start] = useTransition()
  const [uploading, setUploading] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  const shownRef = useRef(false); shownRef.current = shown
  const load = useCallback(async () => { try { setLines(await supportLoad()) } catch { /* 다음에 다시 */ } }, [])

  // 알림을 눌러 들어온 경우(/home?support=1) 바로 대화 탭으로.
  useEffect(() => { if (signedIn && new URLSearchParams(location.search).get('support') === '1') { setShown(true); setTab('chat') } }, [signedIn])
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
  useEffect(() => { if (tab === 'chat') end.current?.scrollIntoView({ block: 'end' }) }, [lines, shown, note, tab, photo])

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
  const last = lines.at(-1)
  return <>
    {!shown && <button type="button" aria-label={t('문의·의견 보내기')} className="feedback-fab" onClick={() => signedIn ? setShown(true) : login(pathname)}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.4 1.3 4.5 3.4 6L4.5 21l4.3-2.3c1 .2 2.1.3 3.2.3 5.5 0 10-3.6 10-8s-4.5-8-10-8z" /><g fill="var(--color-lavender-300)"><circle cx="8" cy="11" r="1.3" /><circle cx="12" cy="11" r="1.3" /><circle cx="16" cy="11" r="1.3" /></g></svg>
      {dot && <span aria-label={t('새 답장')} className="feedback-dot" />}
    </button>}
    {shown && <section role="dialog" aria-label={t('미로 문의')} className="support-panel">
      <header className="support-head">
        <span className="support-logo"><LogoMark size={22} label="" /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>{t('미로 문의')}</strong>
          <span data-open={openHours}>{openHours ? t('지금 운영 중이에요') : t('지금은 운영 시간이 아니에요')} · {hours}</span>
        </div>
        <button type="button" aria-label={t('닫기')} onClick={() => setShown(false)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
      </header>

      {tab === 'home' && <div className="support-body">
        <div className="support-card">
          <p>{t(GREETING)}</p>
          <p className="support-muted">{openHours ? t('운영 시간이라 곧 답해 드릴 수 있어요.') : t('남겨 두시면 다음 운영 시간에 답해 드려요.')}</p>
          <button type="button" className="support-primary" onClick={() => setTab('chat')}>{t('문의하기')}</button>
        </div>
        <h3 className="support-title">{t('자주 묻는 질문')}</h3>
        {faq.map(([q, a], i) => <div key={q} className="support-faq">
          <button type="button" aria-expanded={asked === i} onClick={() => setAsked(asked === i ? null : i)}>{t(q)}<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d={asked === i ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg></button>
          {asked === i && <p>{t(a)}</p>}
        </div>)}
      </div>}

      {tab === 'chat' && <>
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
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4 4 3 3-2 4 3" /></svg>
              <input type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif" disabled={uploading} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void pick(file) }} />
            </label>
            <textarea value={text} onChange={event => setText(event.target.value)} maxLength={1000} rows={1} aria-label={t('내용')} placeholder={t('메시지를 입력해 주세요')}
              onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); submit() } }} />
            <button type="submit" className="support-send" aria-label={t('보내기')} disabled={pending || uploading || (text.trim().length < 2 && !photo)}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
            </button>
          </div>
        </form>
      </>}

      {tab === 'settings' && <div className="support-body">
        <div className="support-card">
          <p><b>{t('답장 알림')}</b></p>
          <p className="support-muted">{t('기기 알림을 켜 두면 운영자의 답장을 알림으로 받아요. 알림을 켜지 않아도 이 버튼의 빨간 점으로 새 답장을 알 수 있어요.')}</p>
        </div>
        <div className="support-card">
          <p><b>{t('문의 기록')}</b></p>
          <p className="support-muted">{t('지금까지 주고받은 문의를 모두 지워요. 되돌릴 수 없어요.')}</p>
          <button type="button" className="support-danger" disabled={pending} onClick={() => { if (!confirmClear) { setConfirmClear(true); return } start(async () => { await supportClear(); setLines([]); setConfirmClear(false) }) }}>{confirmClear ? t('정말 지울게요') : t('문의 기록 지우기')}</button>
        </div>
      </div>}

      <nav className="support-tabs" aria-label={t('문의 창 메뉴')}>
        {([['home', '홈', 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z'], ['chat', '대화', 'M12 4C7 4 3 7.2 3 11.2c0 2.2 1.2 4.1 3.1 5.4L5.4 20l3.9-2c.9.2 1.8.3 2.7.3 5 0 9-3.2 9-7.1S17 4 12 4z'], ['settings', '설정', 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM19 12l2-1.5-2-3.4-2.4 1a7 7 0 0 0-1.6-.9L14.6 4h-4l-.4 3.2a7 7 0 0 0-1.6.9l-2.4-1-2 3.4L6.2 12l-2 1.5 2 3.4 2.4-1c.5.4 1 .7 1.6.9l.4 3.2h4l.4-3.2c.6-.2 1.1-.5 1.6-.9l2.4 1 2-3.4z']] as const).map(([key, label, d]) =>
          <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}>
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>{t(label)}
          </button>)}
      </nav>
    </section>}
  </>
}
