'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter, useSearchParams } from 'next/navigation'
import { useRoomControls } from '@/components/room-controls'
import type { UserPersona } from '@miro/domain'
import type { CharacterEntry } from '@/lib/character-entry'
import type { AccountProfile } from '@/lib/account-profile'
import { useAccountProfile } from '@/components/account-profile-provider'
import type { ChatModelChoice } from '@/lib/ai/chat-models'
import { Button, LogoMark, Sheet, useToast, PersonMark } from '@/components/ui'
import { CharacterPhoto } from '@/components/character-visual'
import { ConversationPersona } from '@/components/conversation-persona'
import { InstallAppButton } from '@/components/pwa-install'
import { TransitionLink } from '@/components/ui/transition-link'
import { useWallet } from '@/components/wallet/provider'
import { INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'
import { ChatModelOptions } from '@/app/(main)/chat/[sessionId]/model-picker'
import { useImmersive } from '@/app/(main)/chat/[sessionId]/immersive'
import { RoomVoicePanel, type RoomVoice } from '@/components/room-voice'
import { RoomGallery } from '@/components/room-gallery'
import { ReplyLengthPanel } from '@/components/reply-length-sheet'
import { PacePanel } from '@/components/chat-pace'
import { DisplayPanel } from '@/components/chat-display'
import { listCharacterRooms, openCharacterRoom, startNewRoom, type CharacterRoom } from '@/app/(main)/chat/[sessionId]/actions'
import styles from './room-menu.module.css'
import sheetStyles from './push-subscribe.module.css'

type Panel = 'persona' | 'theme' | 'model' | 'memory' | 'note'
export type IconName = Panel | 'voice' | 'length' | 'pace' | 'display' | 'fresh' | 'message' | 'archive' | 'character' | 'settings' | 'download' | 'webtoon' | 'exit'
export function MenuIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    persona: <><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></>,
    voice: <><path d="M11 5 6.5 9H4v6h2.5L11 19V5Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></>,
    theme: <><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.4-3.4 1.5 1.5 0 0 1 1.1-2.6H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z"/><path d="M7 10h.01M10 6.5h.01M15 7h.01M18 10h.01" strokeWidth="3"/></>,
    model: <><rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 3v4M8 12v3M16 12v3M1 12h3M20 12h3"/></>,
    memory: <><path d="M8 4h8l4 4v12H4V4h4M15 4v5h5M8 13h8M8 17h5"/></>,
    note: <><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="M13.5 6.5l4 4"/></>,
    length: <><path d="M4 6h16M4 10h12M4 14h16M4 18h9"/></>,
    pace: <><path d="m5 6 6 6-6 6"/><path d="m13 6 6 6-6 6"/></>,
    fresh: <><path d="M12 5v14M5 12h14"/></>,
    display: <><path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/></>,
    message: <path d="M21 11a8 8 0 0 1-8 8H8l-5 3v-6a8 8 0 0 1 0-10A8 8 0 0 1 9 3h4a8 8 0 0 1 8 8Z"/>,
    archive: <><path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2"/></>,
    character: <><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="12" cy="9" r="3"/><path d="M6 20v-2a6 6 0 0 1 12 0v2"/></>,
    settings: <><path d="M3 6h18M3 12h18M3 18h18M8 3v6M16 9v6M9 15v6"/></>,
    download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
    webtoon: <><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 9h14M5 15h14"/></>,
    exit: <><path d="M9 4h11v16H9M13 12H2m4-4-4 4 4 4"/></>,
  }
  return <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}
// 11/27 사용자(레퍼런스): 음성 줄 = 얼굴 아이콘 + '보이스 캐스팅'
function VoiceFace() { return <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3.2 11.6c2.7-.4 5-1.9 6.4-4.1 2 2.3 5.6 3.8 11.2 4.1A9 9 0 0 0 3.2 11.6Z" fill="currentColor"/><circle cx="9" cy="14" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="14" r="1" fill="currentColor" stroke="none"/><path d="M9.8 17c1.4.9 3 .9 4.4 0"/></svg> }
function Chevron() { return <svg aria-hidden="true" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m9 5 7 7-7 7"/></svg> }

type Screen = 'main' | 'persona' | 'model' | 'length' | 'pace' | 'display' | 'fresh' | 'voice'
const SCREENS = new Set<string>(['main', 'persona', 'model', 'length', 'pace', 'display', 'fresh', 'voice'])

/**
 * 11/21 사용자: ☰ 를 누르면 서랍 대신 화면 전체가 '채팅방 설정' 페이지로 — 머리의 < 로 바로 채팅방으로 돌아온다.
 * 페르소나·AI 모델·출력량도 각자 따로 된 페이지(같은 방법). 주소에 ?menu=… 를 남겨 브라우저 뒤로 가기도 같은 순서로 돌아간다
 * (주소만 바꾸고 서버를 다시 부르지 않는다 — history.pushState). 대화방의 상태(음성·모델 고르기)를 그대로 쓰려고 대화방 안에서 그린다.
 */
function useRoomScreen() {
  const v = useSearchParams().get('menu')
  // 서버에서 그릴 땐 열지 않는다(페이지는 body 에 그린다) — 새로고침으로 ?menu 가 남아 있어도 화면이 살아난 뒤에 연다.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const screen = mounted && v && SCREENS.has(v) ? v as Screen : null
  const pushed = useRef(0)
  const go = (next: Screen) => { const u = new URL(window.location.href); u.searchParams.set('menu', next); window.history.pushState(null, '', u); pushed.current++ }
  // 이 화면에서 연 페이지면 한 칸 뒤로, 주소로 바로 들어온 경우(새로고침)는 메뉴 표시만 지운다.
  const back = () => {
    if (pushed.current > 0) { pushed.current--; window.history.back(); return }
    const u = new URL(window.location.href); u.searchParams.delete('menu'); window.history.replaceState(null, '', u)
  }
  return { screen, go, back }
}

function RoomPage({ title, onBack, children, footer, action }: { title: string; onBack: () => void; children: ReactNode; footer?: ReactNode; /** 머리 오른쪽(예: 저장). */ action?: ReactNode }) {
  const t = useT()
  // 머리가 숨을 때 움직이는(transform) 조상 밖으로 — 화면 전체를 덮게 body 에 그린다(같은 React 트리라 대화방 상태는 그대로).
  // 11/26 사용자: 데스크톱은 오른쪽에서 밀려 나오는 패널 — 뒤 화면은 어둡게, 누르면 닫힌다(휴대폰은 전체 화면 그대로).
  return createPortal(<><div className={styles.pageScrim} aria-hidden="true" onClick={onBack} /><div className={styles.page} data-part="sheet" role="dialog" aria-modal="true" aria-label={title}>
    <header className={styles.pageHead}>
      <button type="button" className={`${styles.pageBack} back-press`} aria-label={t('뒤로')} onClick={onBack}>
        <svg aria-hidden width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <h2>{title}</h2>
      <span className={styles.pageAction}>{action}</span>
    </header>
    <div className={styles.pageBody}>{children}</div>
    {footer && <div className={styles.pageFoot}>{footer}</div>}
  </div></>, document.body)
}

/** 11/24 '새 대화방' → 11/26 사용자: '대화방' 화면 — 이 캐릭터의 대화방 목록에서 오가고, 맨 아래에서 새로 연다. 대화 목록에는 캐릭터당 한 줄. */
function NewRoomPanel({ sessionId }: { sessionId: string }) {
  const t = useT()
  const language = useLanguage()
  const router = useRouter()
  const toast = useToast()
  const [pending, setPending] = useState(false)
  const [rooms, setRooms] = useState<CharacterRoom[] | null>(null)
  useEffect(() => { let alive = true; listCharacterRooms(sessionId).then(r => { if (alive) setRooms(r) }).catch(() => { if (alive) setRooms([]) }); return () => { alive = false } }, [sessionId])
  const day = (iso: string) => new Intl.DateTimeFormat(INTL_LOCALE[language], { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso))
  const start = async () => {
    if (pending) return
    setPending(true)
    try {
      const r = await startNewRoom(sessionId)
      if ('error' in r) { toast(t(r.error), 'error'); setPending(false); return }
      router.push(`/chat/${r.sessionId}`)
    } catch { toast(t('지금은 새 대화방을 열 수 없어요. 잠시 뒤 다시 시도해 주세요.'), 'error'); setPending(false) }
  }
  const open = async (id: string) => {
    if (pending) return
    setPending(true)
    try {
      const r = await openCharacterRoom(sessionId, id)
      if ('error' in r) { toast(t(r.error), 'error'); setPending(false); return }
      router.push(`/chat/${id}`)
    } catch { toast(t('대화방을 찾을 수 없어요.'), 'error'); setPending(false) }
  }
  return (
    <div className="stack" style={{ gap: 12, padding: '4px 0 var(--space-5)' }}>
      {rooms === null && <p className="t-caption" style={{ color: 'var(--color-text-tertiary)' }}>{t('불러오는 중')}</p>}
      {rooms && rooms.length > 0 && <ul role="list" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {rooms.map((r, i) => <li key={r.id}>
          <button type="button" disabled={r.current || pending} aria-current={r.current ? 'true' : undefined} onClick={() => open(r.id)}
            style={{ all: 'unset', boxSizing: 'border-box', width: '100%', display: 'grid', gap: 4, padding: '12px 14px', borderRadius: 'var(--radius-lg)', cursor: r.current ? 'default' : 'pointer',
              background: 'var(--color-surface-2)', border: r.current ? '1px solid var(--color-lavender-400)' : '1px solid transparent' }}>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14, fontWeight: 700 }}>
              <span>{t('대화방 {n}', { n: rooms.length - i })}{r.current && <em style={{ fontStyle: 'normal', marginLeft: 8, fontSize: 12, color: 'var(--color-lavender-300)' }}>{t('지금 대화방')}</em>}</span>
              <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--color-text-tertiary)' }}>{day(r.lastAt)}</span>
            </span>
            <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.preview?.replace(/\s+/g, ' ') || t('아직 대화 전')}</span>
          </button>
        </li>)}
      </ul>}
      <Button variant="primary" full onClick={start} status={pending ? 'loading' : 'idle'} disabled={pending}>{t('새 대화방 시작')}</Button>
    </div>
  )
}

/** Existing room controls share one drawer; detail panels expand in place. */
export function RoomMenu({ sessionId, initialPersona, characterName, profile: initialProfile, entry, portrait, messengerHref, characterHref, choices = [], turnCount = 0, messenger = false, roomVoice, avgCharge, avgTurns = 0 }: {
  sessionId: string; initialPersona: UserPersona | null; characterName: string
  profile: AccountProfile
  entry?: CharacterEntry | null; portrait?: string | null; messengerHref?: string; characterHref?: string
  choices?: ChatModelChoice[]; turnCount?: number; messenger?: boolean; roomVoice?: RoomVoice
  /** 12/4 이 방에서 최근 avgTurns 턴에 실제로 빠진 워든의 평균. */
  avgCharge?: number; avgTurns?: number
}) {
  const t = useT()
  const { profile, refresh: refreshProfile } = useAccountProfile(initialProfile)
  const locale = INTL_LOCALE[useLanguage()]
  const { available, soon, on, started, toggle } = useImmersive()
  const toast = useToast()
  const { wallet, openRecharge, refreshBalance, live } = useWallet()
  const { screen, go, back } = useRoomScreen()
  const open = screen !== null
  const { request } = useRoomControls()
  const goRef = useRef(go); goRef.current = go
  useEffect(() => {
    if (!request) return
    goRef.current('main'); if (request.panel === 'persona' || request.panel === 'model') goRef.current(request.panel)
    void refreshProfile(); void refreshBalance()
  }, [request, refreshProfile, refreshBalance])
  // 11/21 사용자: 첫 안내(코치마크)가 목소리 고르기를 짚을 때 설정 페이지를 열고, 안내가 끝나면 닫는다.
  const openRef = useRef(open); openRef.current = open
  const backRef = useRef(back); backRef.current = back
  useEffect(() => {
    const show = () => { if (!openRef.current) goRef.current('main') }
    const hide = () => { if (openRef.current) backRef.current() }
    window.addEventListener('miro:coach-open-menu', show); window.addEventListener('miro:coach-close-menu', hide)
    return () => { window.removeEventListener('miro:coach-open-menu', show); window.removeEventListener('miro:coach-close-menu', hide) }
  }, [])
  // 다른 페이지로 넘어가는 링크는 그대로 이동(설정 페이지 표시는 대화방 주소에 남아 뒤로 오면 다시 보인다).
  const close = () => {}
  const titles: Record<Panel, string> = { persona: t('페르소나'), model: t('AI 모델'), theme: t('채팅방 테마'), memory: t('기억 노트'), note: t('유저노트') }
  const tiles: Panel[] = ['persona', 'model', 'memory', 'note']   // 11/19 사용자: 채팅방 테마 고르기 삭제(늘 기본 테마)
  const archiveHref = messenger ? '/archive?channel=dm' : '/archive'
  const row = (href: string, icon: IconName, label: string) => <TransitionLink href={href} className={styles.row} onClick={close}><MenuIcon name={icon}/><span>{label}</span><Chevron/></TransitionLink>
  // 11/19 사용자: 이 계정에서 음성 모드를 처음 켜면 토스트 대신 안내 시트(무엇이 되는지·비용·끄는 곳). 두 번째부터는 토스트.
  // 12/25 음성이 정말 시작될 때 연다(started) — 알파·베타가 모자라 멈췄는데 '켜졌어요'가 충전 창 뒤에 떴다. 본 것으로 적는 것도 그때.
  const [voiceIntro, setVoiceIntro] = useState(false), [introDue, setIntroDue] = useState(false)
  const introKey = `miro:voice-intro:${profile.userId}`
  useEffect(() => {
    if (!introDue || !started) return
    setIntroDue(false); setVoiceIntro(true)
  }, [introDue, started])
  // 닫을 때 본 것으로 적는다 — 그 전에는 남은 베타 토스트(immersive)도 띄우지 않는다.
  const closeIntro = () => { setVoiceIntro(false); try { localStorage.setItem(introKey, '1') } catch { /* 다음에 한 번 더 보인다 */ } }
  const voiceToggle = () => {
    if (!on) {
      let seen = true
      try { seen = localStorage.getItem(introKey) === '1' } catch { /* 저장소를 막은 브라우저 — 토스트로 */ }
      // 12/22 베타를 파는 동안에는 남은 베타 안내(immersive)가 따로 뜬다.
      if (seen) { if (!wallet?.beta) toast(t('음성 모드가 켜졌어요. 읽는 대사 100자마다 10알파가 더 들어요')) }
      else setIntroDue(true)
    }
    toggle()
  }
  // 12/8 PC 사이드바의 '보이스 캐스팅'은 이 칸만 따로 된 화면(?menu=voice)으로 연다.
  const voiceSection = <>
      {(available || soon) && <section className={styles.section} aria-label={t('음성 모드')}>
        <h3>{t('음성')}</h3>
        {available && <button type="button" role="switch" aria-checked={on} className={styles.voiceRow} onClick={voiceToggle}><VoiceFace/><span>{t('보이스 캐스팅')}</span>{wallet?.beta && !wallet.beta.free && <em className={styles.voiceBeta}>{t('남은 베타 {n}분', { n: wallet.beta.minutes.toLocaleString(locale) })}</em>}<i aria-hidden /></button>}
        {/* 11/12 음성 서버가 멈춘 동안: 켤 수 없는 줄로 '곧 열림' 만 알린다. */}
        {!available && soon && <button type="button" disabled className={styles.voiceRow}><VoiceFace/><span>{t('보이스 캐스팅')}</span><em>{t('곧 열림')}</em></button>}
        {available && on && roomVoice && <RoomVoicePanel voice={roomVoice}/>}
      </section>}
  </>
  return <>
    <Sheet open={voiceIntro} onClose={closeIntro} label={t('음성 모드가 켜졌어요')} compact>
      <div className={sheetStyles.stack}>
        <div className={sheetStyles.center}>
          <svg className={sheetStyles.icon} aria-hidden="true" viewBox="0 0 64 64" width="64" height="64">
            <circle cx="32" cy="32" r="32" fill="#111"/>
            <g transform="translate(14 14) scale(1.5)" fill="none" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11.2 5.3 7.4 8.6H5.2a1.7 1.7 0 0 0-1.7 1.7v3.4a1.7 1.7 0 0 0 1.7 1.7h2.2l3.8 3.3a.7.7 0 0 0 1.15-.53V5.83a.7.7 0 0 0-1.15-.53Z" fill="#fff" stroke="none"/>
              <path d="M15.7 9.3a3.8 3.8 0 0 1 0 5.4M18.4 6.8a7.4 7.4 0 0 1 0 10.4"/>
            </g>
          </svg>
          <h2 className="t-title-2" tabIndex={-1} data-initial-focus>{t('음성 모드가 켜졌어요')}</h2>
          <p>{wallet?.beta?.free ? t('이제 캐릭터가 대사를 목소리로 읽어 줘요. 지금은 무료 시간이라 베타가 줄지 않고, 헤더의 스위치로 언제든 끌 수 있어요.') : wallet?.beta ? t('이제 캐릭터가 대사를 목소리로 읽어 줘요. 첫 소리가 나온 뒤부터 1분마다 베타 1분이 줄고, 헤더의 스위치로 언제든 끌 수 있어요.') : t('이제 캐릭터가 대사를 목소리로 읽어 줘요. 읽는 대사 100자마다 10알파가 더 들고, 헤더의 스위치로 언제든 끌 수 있어요.')}</p>
          {wallet?.beta && !wallet.beta.free && <p>{t('남은 베타 {n}분', { n: wallet.beta.minutes.toLocaleString(locale) })}</p>}
        </div>
        <div className={sheetStyles.actions}>
          <Button variant="primary" full pressScale={0.94} onClick={closeIntro}
            style={{ background: 'var(--color-lavender-600)', border: '1px solid var(--color-lavender-600)', color: 'var(--color-white)', fontWeight: 'var(--weight-regular)', borderRadius: 'var(--radius-lg)' }}>{t('좋아요')}</Button>
          <Button variant="ghost" size="sm" full onClick={() => { closeIntro(); if (on) toggle() }} style={{ color: 'var(--color-text-primary)' }}>{t('다시 끄기')}</Button>
        </div>
      </div>
    </Sheet>
    {/* 11/16 사용자: 헤더에서도 음성 모드를 켠다 — 메뉴 버튼과 같은 크기의 스피커 아이콘, 켜면 라벤더색에 소리 물결. */}
    {available && <button type="button" role="switch" aria-checked={on} aria-label={t('음성 모드')} title={t('음성 모드')} data-part="voice" className={styles.voiceSwitch} onClick={voiceToggle} data-coach="voice">
      {/* 11/19 사용자(레퍼런스): 음성 버튼 = 알약 스위치 — 꺼짐은 어두운 바탕·흰 손잡이 왼쪽(꺼진 스피커), 켜짐은 흰 바탕·검은 손잡이 오른쪽(물결). */}
      <span className={styles.voiceKnob} aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11.2 5.3 7.4 8.6H5.2a1.7 1.7 0 0 0-1.7 1.7v3.4a1.7 1.7 0 0 0 1.7 1.7h2.2l3.8 3.3a.7.7 0 0 0 1.15-.53V5.83a.7.7 0 0 0-1.15-.53Z" fill="currentColor" stroke="none"/>
          <g className={styles.voiceWaves}><path d="M15.7 9.3a3.8 3.8 0 0 1 0 5.4"/><path d="M18.4 6.8a7.4 7.4 0 0 1 0 10.4"/></g>
          <g className={styles.voiceMute}><path d="m16.5 9.8 4.2 4.4M20.7 9.8l-4.2 4.4"/></g>
        </svg>
      </span>
    </button>}
    <button type="button" data-part="menu" className={styles.trigger} aria-label={t('대화 메뉴')} onClick={() => { go('main'); void refreshProfile(); void refreshBalance() }}>
      <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
    </button>
    {screen === 'persona' && <RoomPage title={titles.persona} onBack={back} action={<button type="submit" form="room-persona-form" className={styles.pageSave}>{t('저장')}</button>}><ConversationPersona inline formId="room-persona-form" sessionId={sessionId} initial={initialPersona} characterName={characterName} entry={entry}/></RoomPage>}
    {screen === 'model' && <RoomPage title={titles.model} onBack={back}><ChatModelOptions choices={choices}/></RoomPage>}
    {screen === 'length' && <RoomPage title={t('출력량 설정')} onBack={back}><ReplyLengthPanel open onClose={back} choices={choices}/></RoomPage>}
    {screen === 'pace' && <RoomPage title={t('전개 설정')} onBack={back}><PacePanel onClose={back}/></RoomPage>}
    {screen === 'display' && <RoomPage title={t('화면 설정')} onBack={back}><DisplayPanel onClose={back}/></RoomPage>}
    {screen === 'voice' && <RoomPage title={t('보이스 캐스팅')} onBack={back}>{voiceSection}{!available && !soon && <p className="t-caption" style={{ padding: '0 var(--gutter)', color: 'var(--color-text-tertiary)' }}>{t('이 작품은 아직 목소리를 쓸 수 없어요.')}</p>}</RoomPage>}
    {screen === 'fresh' && <RoomPage title={t('대화방')} onBack={back}><NewRoomPanel sessionId={sessionId}/></RoomPage>}
    {screen === 'main' && <RoomPage title={t('채팅방 설정')} onBack={back} footer={row(archiveHref, 'exit', t('대화 목록으로'))}>
      {/* 11/19 사용자: 채팅방 메뉴에서는 갤러리를 뺀다 — 문자방 메뉴에는 그대로. */}
      {messenger && <RoomGallery sessionId={sessionId} open={open}/>}
      <section className={styles.account} aria-label={t('내 프로필')}>
        <TransitionLink href="/my" className={styles.identity} aria-label={t('내 프로필')} onClick={close}><span className={styles.avatar} aria-hidden="true">{profile.avatarUrl ? <CharacterPhoto key={profile.avatarUrl} src={profile.avatarUrl} alt="" size="avatar" width={38} height={38} sizes="38px"/> : <span className="avatar-default"><PersonMark /></span>}</span><span className={styles.identityText}><strong>{profile.name}</strong></span></TransitionLink>
        <div className={styles.wallet} aria-label={t('보유 알파')}>
          <p className={styles.balance} aria-live="polite"><img src="/miro-token.svg" alt="" aria-hidden="true" width={24} height={24} decoding="async"/><strong data-room-balance={wallet?.available} data-wallet-live={live} data-wallet-observed-at={wallet?.observedAt}>{wallet ? wallet.available.toLocaleString(locale) : '—'}</strong><span className="sr-only">{t('알파')}</span></p>
          <button type="button" onClick={() => { back(); openRecharge() }}>{t('충전하기')}</button>
        </div>
      </section>
      {avgCharge !== undefined && <p className="t-caption" style={{ margin: 0, padding: '0 var(--gutter)', color: 'var(--color-text-tertiary)' }}>{t('이 방 최근 {n}턴 평균 {avg} 알파/턴', { n: avgTurns, avg: avgCharge.toLocaleString(locale) })}</p>}
      {/* 11/21 사용자: 음성 모드는 따로 된 칸 — 켜면 바로 아래 캐릭터별 목소리(12/22 고르기는 뺌, 보여 주기만). 이 탭이 아이폰 소리 잠금도 푼다. */}
      {voiceSection}
      {/* 11/21 사용자: 두 줄 칸(타일) 대신 모두 한 줄 — 페르소나·AI 모델·출력량은 따로 된 페이지, 기억 노트·유저노트는 각 페이지로. */}
      <section className={`${styles.section} ${styles.actions}`} aria-label={t('내 설정')}>
        <h3>{t('내 설정')}</h3>
        {tiles.map(id => id === 'memory' || id === 'note'
          ? <TransitionLink key={id} href={`/chat/${sessionId}/${id}`} className={styles.row} onClick={close}><MenuIcon name={id}/><span>{titles[id]}</span><Chevron/></TransitionLink>
          : <button key={id} type="button" className={styles.row} onClick={() => go(id as Screen)}><MenuIcon name={id}/><span>{titles[id]}</span><Chevron/></button>)}
        {choices.length > 0 && <button type="button" className={styles.row} onClick={() => go('length')}><MenuIcon name="length"/><span>{t('출력량 설정')}</span><Chevron/></button>}
        {/* 11/24 사용자: 전개 설정 — 누가 이야기를 끌고 갈지·늘어지는 시간 건너뛰기 */}
        <button type="button" className={styles.row} onClick={() => go('pace')}><MenuIcon name="pace"/><span>{t('전개 설정')}</span><Chevron/></button>
        {/* 11/24 사용자: 화면 설정 — 글자 크기·글씨체·사진 크기·대화창 넓이(이 기기에만) */}
        <button type="button" className={styles.row} onClick={() => go('display')}><MenuIcon name="display"/><span>{t('화면 설정')}</span><Chevron/></button>
      </section>
      {/* 11/21 사용자: 캐릭터 정보·이전 대화 보기·대화 내려받기·알림·접근 권한 줄은 지웠다. */}
      <section className={`${styles.section} ${styles.actions} ${styles.management}`} aria-label={t('대화 관리')}>
        {messengerHref && row(messengerHref, 'message', t('메시지 창으로 이동'))}
        {/* 11/24 사용자: 같은 캐릭터로 새 대화방 — 지금 방은 대화 목록에 남는다 */}
        {!messenger && <button type="button" className={styles.row} onClick={() => go('fresh')}><MenuIcon name="fresh"/><span>{t('대화방')}</span><Chevron/></button>}
        {row(`/chat/${sessionId}/webtoon`, 'webtoon', t('웹툰으로 보기'))}
      </section>
      <section className={`${styles.section} ${styles.actions}`} aria-label={t('환경')}>
        <InstallAppButton className={styles.row} onOpen={back}><MenuIcon name="download"/><span>{t('홈 화면에 추가')}</span><Chevron/></InstallAppButton>
      </section>
    </RoomPage>}
  </>
}
