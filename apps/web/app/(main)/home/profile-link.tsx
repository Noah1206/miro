'use client'
import { useEffect, useRef, useState } from 'react'
import { logout } from '@/app/(main)/my/actions'
import { ProfileIcon } from '@/app/(main)/my/profile-icon'
import { useAccountProfile } from '@/components/account-profile-provider'
import { useLightTheme } from '@/components/theme-toggle'
import { CharacterPhoto } from '@/components/character-visual'
import { LogoMark, TransitionLink, useLoginSheet, PersonMark } from '@/components/ui'
import type { AccountProfile } from '@/lib/account-profile'
import { useT } from '@/lib/i18n/client'
import styles from './home.module.css'

/** 11/6 요청(베이비챗 헤더처럼): 알림 종 옆 내 프로필 사진. 12/9: 누르면 바로 /my 가 아니라 작은 메뉴(프로필·로그아웃). 사진이 없으면 마크. */
export function HeaderProfile({ initial }: { initial: AccountProfile }) {
  const t = useT()
  const { profile } = useAccountProfile(initial)
  const [open, setOpen] = useState(false)
  const [light, toggleTheme] = useLightTheme()
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [open])
  const item = { display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 40, padding: '0 14px', border: 0, background: 'transparent', color: 'var(--color-text-primary)', fontSize: 14, textAlign: 'left', cursor: 'pointer', textDecoration: 'none' } as const
  return (
    <span ref={box} style={{ position: 'relative', display: 'inline-flex' }}>
      {/* 12/16 사용자: PC 는 사진만 동그랗게가 아니라 둥근 네모 안에 사진 + 이름 + ⌄(휴대폰은 사진만, home.module.css .headerProfile). */}
      <button type="button" onClick={() => setOpen(o => !o)} aria-label={t('내 프로필')} aria-haspopup="menu" aria-expanded={open} className={`hit ${styles.headerProfile}`}>
        <span className={styles.headerAvatar}>{profile.avatarUrl ? <CharacterPhoto key={profile.avatarUrl} src={profile.avatarUrl} alt="" size="avatar" width={30} height={30} sizes="30px" /> : <span className="avatar-default"><PersonMark size={20} /></span>}</span>
        <span className={styles.headerProfileName}>{profile.login ?? profile.name}</span>
        <svg aria-hidden className={styles.headerProfileChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <span role="menu" style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, zIndex: 50, minWidth: 180, padding: '6px 0', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-surface-2)', boxShadow: '0 8px 24px rgba(0,0,0,.28)', display: 'flex', flexDirection: 'column' }}>
          <TransitionLink href="/my" prefetch={true} role="menuitem" onClick={() => setOpen(false)} style={item}><ProfileIcon name="persona" size={18} />{t('프로필')}</TransitionLink>
          {/* 12/16 사용자: 프로필 메뉴에 다크 모드 토글 칸(누르면 바로 바뀌고 메뉴는 열린 채). */}
          <span className={styles.menuSection}>
            <button type="button" role="menuitemcheckbox" aria-checked={!light} onClick={toggleTheme} style={item}>
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
              {t('다크 모드')}
              <span aria-hidden className={styles.switch} data-on={!light || undefined} />
            </button>
          </span>
          <form action={logout} style={{ margin: 0 }}><button type="submit" role="menuitem" className={styles.menuLogout} style={item}><ProfileIcon name="logout" size={18} />{t('로그아웃')}</button></form>
        </span>
      )}
    </span>
  )
}

/** 11/12 요청: 로그인 전에도 같은 자리에 기본 프로필 — 누르면 로그인 시트. */
export function HeaderProfileGuest() {
  const t = useT()
  const ask = useLoginSheet()
  return (
    <button type="button" onClick={() => ask('/my')} aria-label={t('MIRO 로그인')} className={`hit ${styles.headerAvatar}`} style={{ border: 0, padding: 0, cursor: 'pointer' }}>
      <span className="avatar-default"><PersonMark size={20} /></span>
    </button>
  )
}
