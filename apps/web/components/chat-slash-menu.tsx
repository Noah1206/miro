'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Sheet, TransitionLink } from '@/components/ui'
import { useRoomControls } from '@/components/room-controls'
import { useWallet } from '@/components/wallet/provider'
import { searchCommands, type LibraryCommand } from '@/app/(main)/create/commands'
import { NewCommand } from '@/app/(main)/create/command-editor'
import { useT } from '@/lib/i18n/client'
import styles from './chat-slash-menu.module.css'

export type SelectedCommand = { name: string; sourceId?: string }
function Icon({ children }: { children: ReactNode }) {
  return <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
}
const icons = {
  library: <Icon><path d="M4 4h6v16H4zM14 4h6v16h-6zM7 7v4M17 7v4"/></Icon>,
  persona: <Icon><circle cx="12" cy="8" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></Icon>,
  model: <Icon><rect x="4" y="6" width="16" height="15" rx="3"/><path d="M12 2v4M8 11v3M16 11v3"/></Icon>,
  theme: <Icon><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-4h3a4 4 0 0 0 4-4c0-5-4-10-9-10Z"/><path d="M7 10h.01M10 7h.01M15 8h.01" strokeWidth="3"/></Icon>,
  memory: <Icon><path d="M4 4h12l4 4v12H4zM14 4v6h6M8 13h8M8 17h5"/></Icon>,
  message: <Icon><path d="M21 12a8 8 0 0 1-8 8H8l-5 2v-6a8 8 0 0 1 6-13h4a8 8 0 0 1 8 9Z"/></Icon>,
  create: <Icon><path d="M12 5v14M5 12h14"/></Icon>,
  wallet: <Icon><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 9h18M16 14h2"/></Icon>,
}

/** The slash palette exposes existing room controls and selectable server-owned commands. */
export function ChatSlashMenu({ commands, messengerHref, disabled, onPick, typed = null, onSlash, onOoc, onDismiss, hideTrigger = false, adultAllowed = false }: {
  /** 11/22 직접 만들기의 '언베일 전용' 스위치 — 만들기 화면과 같은 기준(만 19세 이상). 서버도 미성년이면 [언베일] 을 뗀다. */
  adultAllowed?: boolean
  /** 11/6 사용자: 도구 줄의 '/' 버튼은 지운다 — 입력칸에 '/' 를 치면 뜨는 목록은 그대로. */
  hideTrigger?: boolean
  commands: Array<{ name: string; hint: string }>; messengerHref?: string
  disabled: boolean; onPick: (command: SelectedCommand) => void
  /** 11/3: 입력칸 맨 앞에 '/' 를 치면 그 뒤 글자(없으면 '') — 라이브러리 목록을 위로 띄우고 이 글자로 거른다. 아니면 null. */
  typed?: string | null
  /** 11/3: 있으면 '/' 버튼이 입력칸에 '/' 를 넣는다(그러면 라이브러리 목록이 위로 뜬다) — 이미 쓴 글이 있어 넣지 못하면 false, 그때는 라이브러리 창을 연다. */
  onSlash?: () => boolean
  /** 11/24 OOC(역할 밖 지시) — 고르면 입력칸에 `(OOC: )` 를 넣는다. 없으면 줄을 띄우지 않는다. */
  onOoc?: () => void
  /** 12/29 고르지 않고 닫았을 때(바깥 누름·Esc) — 버튼이 넣은 '/' 가 입력칸에 남지 않게. 입력칸을 누른 것은 이어 쓰려는 것이라 뺀다. */
  onDismiss?: () => void
}) {
  const t = useT()
  const { openRoomPanel, setPickerOpen } = useRoomControls()
  const { openRecharge } = useWallet()
  const [open, setOpen] = useState(false)
  const [making, setMaking] = useState(false)
  const [makingName, setMakingName] = useState('')
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const [library, setLibrary] = useState(false)
  const [query, setQuery] = useState('')
  const [rows, setRows] = useState<LibraryCommand[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const dismiss = useRef(onDismiss); dismiss.current = onDismiss
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (root.current?.contains(event.target as Node)) return; setOpen(false); if (!(event.target instanceof HTMLTextAreaElement)) dismiss.current?.() }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); dismiss.current?.(); trigger.current?.focus() } }
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  // 입력칸에서 '/' 로 시작하면 라이브러리를 그 글자로 바로 연다. '/' 를 지우면 닫는다.
  const typing = typed !== null
  const own = typing ? commands.filter(c => c.name.toLowerCase().startsWith((typed ?? '').toLowerCase())) : []
  // OOC 줄은 목록 맨 앞(방향키 순서 0번) — 뒤의 줄들은 그만큼 밀린다.
  const ooc = !!onOoc && 'ooc'.startsWith(query.trim().toLowerCase()) ? 1 : 0
  useEffect(() => {
    if (typed === null) { setOpen(false); return }
    setLibrary(true); setQuery(typed); setActive(0); setOpen(true)
  }, [typed])
  // 입력 중에는 초점이 입력칸에 있다 — 방향키로 고르고 Enter 로 적용(보내기보다 먼저 받는다).
  useEffect(() => {
    if (!open || !typing) return
    const keys = (event: KeyboardEvent) => {
      if (!(event.target instanceof HTMLTextAreaElement) || event.isComposing) return
      const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); if (items.length) setActive(i => (i + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length)
      } else if (event.key === 'Enter' && !event.shiftKey && items.length) {
        event.preventDefault(); event.stopPropagation(); items[Math.min(active, items.length - 1)]?.click()
      }
    }
    document.addEventListener('keydown', keys, true)
    return () => document.removeEventListener('keydown', keys, true)
  }, [open, typing, active, rows])
  useEffect(() => {
    if (!open || !library) return
    let active = true
    setRows(null); setFailed(false)
    const timer = setTimeout(() => {
      void searchCommands(query).then(result => { if (active) setRows(result) }).catch(() => { if (active) setFailed(true) })
    }, 180)
    return () => { active = false; clearTimeout(timer) }
  }, [open, library, query, retry])
  const act = (run: () => void) => { setOpen(false); run() }
  const pick = (command: SelectedCommand) => act(() => onPick(command))
  const row = (icon: ReactNode, name: string, description: string, run: () => void) => <button type="button" role="menuitem" className={styles.row} onClick={() => act(run)}>
    {icon}<span className={styles.name}>{name}</span><span className={styles.description}>{description}</span>
  </button>
  return <div ref={root} className={styles.root}>
    <button ref={trigger} type="button" hidden={hideTrigger} disabled={disabled} data-part="slash" className={styles.trigger} aria-label={t('대화 기능')} aria-haspopup="menu" aria-expanded={open}
      onClick={() => { if (onSlash) { if (!onSlash()) { setLibrary(true); setQuery(''); setOpen(value => !value) } return } setLibrary(false); setOpen(value => !value) }}>
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m15 4-6 16"/></svg>
    </button>
    {open && <div ref={panel} data-part="sheet" className={styles.panel} role="menu" aria-label={t(library ? '명령어 라이브러리' : '대화 기능')}
      onKeyDown={event => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) || event.target instanceof HTMLInputElement) return
        const items = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
        const index = items.indexOf(document.activeElement as HTMLElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length
        event.preventDefault(); items[next]?.focus()
      }}>
      {library ? <>
        {/* 11/22 사용자(UX 깊이): 만들기를 맨 아래에 묻지 않는다 — 맨 위, 친 글자('/일기')를 이름으로 이어받는다. role=menuitem 이 아니라 방향키 순서는 그대로다. */}
        <button type="button" className={styles.row} onClick={() => { setMakingName(query); setOpen(false); setMaking(true) }}>
          {icons.create}<span className={styles.name}>{query.trim() ? t("'/{name}' 만들기", { name: query.trim().replace(/^\//, '') }) : t('명령어 만들기')}</span><span className={styles.description}>{t('새 명령어를 만들어 바로 적용')}</span>
        </button>
        {ooc > 0 && <button type="button" role="menuitem" className={styles.row} data-active={typing && active === 0 || undefined} onClick={() => act(onOoc!)}>
          <span className={styles.slash} aria-hidden>/</span><span className={styles.name}>/ooc</span><span className={styles.description}>{t('캐릭터에게 하는 말이 아니라 진행을 지시해요')}</span>
        </button>}
        {own.map((command, i) => <button key={`own-${command.name}`} type="button" role="menuitem" className={styles.row} data-active={i + ooc === active || undefined} onClick={() => pick({ name: command.name })}>
          <span className={styles.slash} aria-hidden>/</span><span className={styles.name}>/{command.name}</span><span className={styles.description}>{command.hint}</span>
        </button>)}
        {!typing && <div className={styles.search}>
          <input aria-label={t('명령어 찾기')} placeholder={t('이름이나 설명으로 찾기')} maxLength={40} value={query} onChange={event => setQuery(event.target.value)} />
        </div>}
        {failed ? <button type="button" role="menuitem" className={styles.row} onClick={() => setRetry(value => value + 1)}>{t('다시 불러오기')}</button>
          : rows === null ? <p className={styles.status}>{t('불러오는 중…')}</p>
          : rows.length === 0 ? <p className={styles.status}>{t('명령어가 없어요.')}</p>
          : rows.map((command, i) => <button key={command.id} type="button" role="menuitem" className={styles.row} data-active={typing && own.length + i + ooc === active || undefined} onClick={() => pick({ name: command.name, sourceId: command.id })}>
            {icons.library}<span className={styles.name}>/{command.name}</span><span className={styles.description}>{command.hint || command.prompt}</span>
          </button>)}
        <TransitionLink href="/my/commands" role="menuitem" className={styles.row} onClick={() => setOpen(false)}>
          {icons.library}<span className={styles.name}>{t('라이브러리 전체 보기')}</span><span className={styles.description}>{t('명령어를 찾아보고 관리')}</span>
        </TransitionLink>
      </> : <>
        {row(icons.library, t('라이브러리'), t('명령어를 찾아 대화에 적용'), () => { setLibrary(true); setOpen(true) })}
        {row(icons.create, t('명령어 만들기'), t('새 명령어를 만들어 바로 적용'), () => { setMakingName(''); setMaking(true) })}
        {row(icons.persona, t('페르소나'), t('대화에서 사용할 내 정보'), () => openRoomPanel('persona'))}
        {row(icons.model, t('AI 모델'), t('사용할 모델과 답변 길이 선택'), () => setPickerOpen(true))}
        {row(icons.memory, t('대화 기억'), t('이 대화의 기억 확인'), () => openRoomPanel('memory'))}
        {messengerHref && <TransitionLink href={messengerHref} role="menuitem" className={styles.row} onClick={() => setOpen(false)}>{icons.message}<span className={styles.name}>{t('문자방')}</span><span className={styles.description}>{t('캐릭터와 문자로 대화')}</span></TransitionLink>}
        {row(icons.wallet, t('충전하기'), t('보유 알파 확인 및 충전'), openRecharge)}
        {commands.length > 0 && <div className={styles.commands}>{commands.map(command => <button key={command.name} type="button" role="menuitem" className={styles.row} onClick={() => pick({ name: command.name })}>
          <span className={styles.slash} aria-hidden>/</span><span className={styles.name}>/{command.name}</span><span className={styles.description}>{command.hint}</span>
        </button>)}</div>}
      </>}
    </div>}
    {mounted && createPortal(<Sheet open={making} onClose={() => setMaking(false)} title={t('명령어 직접 만들기')}>
      <div style={{ padding: '0 var(--space-4) var(--space-5)' }}><NewCommand key={makingName} initialName={makingName} adultAllowed={adultAllowed} onDone={cmd => { setMaking(false); onPick({ name: cmd.name, sourceId: cmd.sourceId }) }} /></div>
    </Sheet>, document.body)}
  </div>
}
