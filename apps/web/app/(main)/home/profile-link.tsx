'use client'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { logout } from '@/app/(main)/my/actions'
import { ProfileIcon } from '@/app/(main)/my/profile-icon'
import { useAccountProfile } from '@/components/account-profile-provider'
import { useLightTheme } from '@/components/theme-toggle'
import { CharacterPhoto } from '@/components/character-visual'
import { LogoMark, TransitionLink, useLoginSheet, PersonMark } from '@/components/ui'
import type { AccountProfile } from '@/lib/account-profile'
import { useT } from '@/lib/i18n/client'
import { tween } from '@/lib/motion/tokens'
import { useFocusTrap } from '@/lib/motion/use-focus-trap'
import styles from './home.module.css'
import menu from './profile-menu.module.css'

/** 11/6 요청(베이비챗 헤더처럼): 알림 종 옆 내 프로필 사진. 12/9: 누르면 바로 /my 가 아니라 작은 메뉴(프로필·로그아웃). 사진이 없으면 마크. */
export function HeaderProfile({ initial }: { initial: AccountProfile }) {
  const t = useT()
  const { profile } = useAccountProfile(initial)
  const [open, setOpen] = useState(false)
  const [light, toggleTheme] = useLightTheme()
  const box = useRef<HTMLSpanElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useFocusTrap(panel, open)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [open])
  const onArrow = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const rows = Array.from(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])
    rows[(rows.indexOf(document.activeElement as HTMLElement) + step + rows.length) % rows.length]?.focus()
  }
  const face = <span className={styles.headerAvatar}>{profile.avatarUrl ? <CharacterPhoto key={profile.avatarUrl} src={profile.avatarUrl} alt="" size="avatar" width={30} height={30} sizes="30px" /> : <span className="avatar-default"><PersonMark /></span>}</span>
  return (
    <span ref={box} style={{ position: 'relative', display: 'inline-flex' }}>
      {/* 12/22 사용자: 휴대폰은 메뉴 없이 바로 프로필 화면으로(다크 모드·로그아웃은 옆의 3선 메뉴에). 아래 메뉴 버튼은 PC 만 — 둘 중 하나만 보인다(home.module.css). */}
      <TransitionLink href="/my" prefetch={true} aria-label={t('내 프로필')} className={`hit ${styles.headerProfile} ${styles.phoneOnly}`}>{face}</TransitionLink>
      {/* 12/16 사용자: PC 는 사진만 동그랗게가 아니라 둥근 네모 안에 사진 + 이름 + ⌄(휴대폰은 사진만, home.module.css .headerProfile). */}
      <button type="button" onClick={() => setOpen(o => !o)} aria-label={t('내 프로필')} aria-haspopup="menu" aria-expanded={open} className={`hit ${styles.headerProfile} ${styles.pcOnly}`}>
        {face}
        <span className={styles.headerProfileName}>{profile.name}</span>
        <svg aria-hidden className={styles.headerProfileChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {/* 12/22 사용자: 앱 디자인 규칙대로(docs/UI_RULES.md §6) — 줄마다 있던 선은 로그아웃 앞 하나만, 열고 닫을 때 버튼 쪽 모서리에서 나오고 들어간다. */}
      <AnimatePresence>
        {open && (
          <motion.div ref={panel} role="menu" aria-label={t('내 프로필')} tabIndex={-1} onKeyDown={onArrow} className={menu.menu}
            initial={{ opacity: 0, scale: 0.97, y: -4 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: -4, transition: tween.exit }} transition={tween.fast}>
            <TransitionLink href="/my" prefetch={true} role="menuitem" onClick={() => setOpen(false)} className={menu.item}><ProfileIcon name="persona" size={18} />{t('프로필')}</TransitionLink>
            {/* 12/31 사용자: 사이드바에서 뺀 팔로우(크리에이터 작품 모음)를 여기에. */}
            <TransitionLink href="/following" role="menuitem" onClick={() => setOpen(false)} className={menu.item}><ProfileIcon name="follow" size={18} />{t('팔로우')}</TransitionLink>
            {/* 12/16 사용자: 프로필 메뉴에 다크 모드 토글 칸(누르면 바로 바뀌고 메뉴는 열린 채). */}
            <button type="button" role="menuitemcheckbox" aria-checked={!light} onClick={toggleTheme} className={`${menu.item} ${menu.theme}`}>
              <ProfileIcon name="moon" size={18} />{t('다크 모드')}<span aria-hidden className={menu.switch} />
            </button>
            <form action={logout} className={menu.exit}><button type="submit" role="menuitem" className={`${menu.item} ${menu.logout}`}><ProfileIcon name="logout" size={18} />{t('로그아웃')}</button></form>
          </motion.div>
        )}
      </AnimatePresence>
    </span>
  )
}

/** 11/12 요청: 로그인 전에도 같은 자리에 기본 프로필 — 누르면 로그인 시트. */
export function HeaderProfileGuest() {
  const t = useT()
  const ask = useLoginSheet()
  return (
    <button type="button" onClick={() => ask('/my')} aria-label={t('MIRO 로그인')} className={`hit ${styles.headerAvatar}`} style={{ border: 0, padding: 0, cursor: 'pointer' }}>
      <span className="avatar-default"><PersonMark /></span>
    </button>
  )
}
