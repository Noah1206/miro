'use client'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { createPortal } from 'react-dom'
import { logout } from '@/app/(main)/my/actions'
import { ProfileIcon, type ProfileIconName } from '@/app/(main)/my/profile-icon'
import { useAccountProfile } from '@/components/account-profile-provider'
import { CharacterPhoto } from '@/components/character-visual'
import { InstallAppButton } from '@/components/pwa-install'
import { useLightTheme } from '@/components/theme-toggle'
import { PersonMark, TransitionLink, useLoginSheet } from '@/components/ui'
import { useWallet } from '@/components/wallet/provider'
import type { AccountProfile } from '@/lib/account-profile'
import { INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'
import { OPERATOR } from '@/lib/legal/operator'
import { duration, ease } from '@/lib/motion/tokens'
import { useFocusTrap } from '@/lib/motion/use-focus-trap'
import { lockScroll } from '@/lib/scroll-lock'
import styles from './header-menu.module.css'

/**
 * 12/22 사용자: 휴대폰 헤더의 프로필 오른쪽에 3선(≡) — 누르면 메뉴(프로필 · 잔액과 충전 · 서비스 · 내 활동 · 보기 설정 · 약관 · 로그아웃).
 * 같은 날 사용자: 아래에서 올라오는 시트가 아니라 옆(오른쪽)에서 나와 화면을 꽉 채운다.
 * 헤더에 있던 해/달 아이콘은 이 메뉴의 '다크 모드' 스위치로 옮겼다(휴대폰). 12/29 사용자: 휴대폰 헤더에 있는 것은 PC 에도 — PC 는 오른쪽 칸(400px)으로 열린다. 프로필을 누르면 열리는 작은 메뉴는 그대로.
 * 메뉴 화면은 body 에 그린다 — 헤더가 위에 고정돼 있어 그 안에 두면 화면 전체를 덮지 못할 수 있다.
 */
export function HeaderMenu({ signedIn, profile: initial = null }: { signedIn: boolean; profile?: AccountProfile | null }) {
  const t = useT()
  // 12/22 사용자: 사진을 정했으면 어느 화면에서든 그 사진 — 공통 헤더(mobile-header)는 프로필을 넘기지 않아 늘 기본 그림이었다.
  const { profile } = useAccountProfile(initial)
  const locale = INTL_LOCALE[useLanguage()]
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [light, toggleTheme] = useLightTheme()
  const { wallet, openRecharge } = useWallet()
  const ask = useLoginSheet()
  const panel = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  useFocusTrap(panel, open)
  useEffect(() => { setMounted(true) }, [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    const unlock = lockScroll()
    return () => { document.removeEventListener('keydown', onKey); unlock() }
  }, [open])
  const close = () => setOpen(false)
  const inner = (icon: ProfileIconName, label: string) => <><span className={styles.icon}><ProfileIcon name={icon} size={22} /></span><span className={styles.label}>{label}</span></>
  const link = (href: string, icon: ProfileIconName, label: string) => <TransitionLink href={href} className={styles.row} onClick={close}>{inner(icon, label)}</TransitionLink>
  const face = <span className={styles.face}>{profile?.avatarUrl ? <CharacterPhoto key={profile.avatarUrl} src={profile.avatarUrl} alt="" size="avatar" width={36} height={36} sizes="36px" /> : <span className="avatar-default"><PersonMark /></span>}</span>
  const chevron = <span className={styles.chevron}><ProfileIcon name="chevron" size={18} /></span>
  return <span className={styles.wrap}>
    <button type="button" className={`hit ${styles.trigger}`} aria-label={t('메뉴')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
      <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
    </button>
    {mounted && createPortal(
      <AnimatePresence>
        {open && <motion.div key="menu" ref={panel} role="dialog" aria-modal aria-label={t('메뉴')} tabIndex={-1} className={styles.page} onClick={e => { if (e.target === e.currentTarget) close() }}
          initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }} transition={reduce ? { duration: 0 } : { duration: duration.fast, ease: ease.standard }}>
        <div className={styles.head}>
          <h2>{t('메뉴')}</h2>
          <button type="button" onClick={close} aria-label={t('닫기')} className={styles.close}>
            <svg aria-hidden width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.33" strokeLinecap="round"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </div>
        <div className={styles.menu} data-header-menu>
          {signedIn
            ? <TransitionLink href="/my" className={styles.profile} onClick={close}>{face}<b>{profile ? profile.login ?? profile.name : t('프로필')}</b>{chevron}</TransitionLink>
            : <button type="button" className={styles.profile} onClick={() => { close(); ask('/my') }}>{face}<b>{t('로그인하고 시작하기')}</b>{chevron}</button>}
          {signedIn && <div className={styles.balance}>
            <span className={styles.amounts}>
              <img src="/miro-token.svg" alt="" aria-hidden width={22} height={22} /><b aria-label={t('보유 알파')}>{wallet ? wallet.available.toLocaleString(locale) : '—'}</b>
              {wallet?.beta && <><i aria-hidden /><img src="/beta-token.png" alt="" aria-hidden width={22} height={22} /><b aria-label={t('음성 베타')}>{wallet.beta.minutes.toLocaleString(locale)}{t('분')}</b></>}
            </span>
            <button type="button" className={styles.charge} onClick={() => { close(); openRecharge() }}>{t('충전하기')}</button>
          </div>}
          <section className={styles.section}>
            <h3>{t('서비스')}</h3>
            {/* 12/28 사용자: 공지사항 목록으로 — 홈이 아닌 화면에서도 바로 갈 수 있게 */}
            {link('/notice', 'megaphone', t('공지사항'))}
            <a href={`mailto:${OPERATOR.email}`} className={styles.row}>{inner('help', t('문의하기'))}</a>
            <InstallAppButton className={styles.row} onOpen={close}>{inner('download', t('앱 설치'))}</InstallAppButton>
            {signedIn && link('/my/settings', 'settings', t('설정'))}
          </section>
          {signedIn && <section className={styles.section}>
            <h3>{t('내 활동')}</h3>
            {link('/my/characters', 'characters', t('내가 만든 캐릭터'))}
            {link('/my/likes', 'heart', t('좋아요한 캐릭터'))}
            {link('/following', 'follow', t('팔로우'))}
            {link('/persona?next=/my', 'persona', t('페르소나'))}
          </section>}
          <section className={styles.section}>
            <h3>{t('보기 설정')}</h3>
            <button type="button" role="switch" aria-checked={!light} className={styles.row} onClick={toggleTheme}>
              <span className={styles.icon}><svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg></span>
              <span className={styles.label}>{t('다크 모드')}</span>
              <span aria-hidden className={styles.switch} data-on={!light || undefined} />
            </button>
          </section>
          <section className={styles.section}>
            <h3>{t('약관')}</h3>
            {link('/terms/service', 'document', t('이용약관'))}
            {link('/terms/privacy', 'lock', t('개인정보 처리방침'))}
            {link('/terms/refund', 'receipt', t('취소·환불 규정'))}
          </section>
          {signedIn && <form action={logout} className={styles.section} style={{ margin: 0 }}>
            <button type="submit" className={styles.row}>{inner('logout', t('로그아웃'))}</button>
          </form>}
        </div>
        </motion.div>}
      </AnimatePresence>, document.body)}
  </span>
}
