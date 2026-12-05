'use client'
import { usePathname } from 'next/navigation'
import { useT } from '@/lib/i18n/client'
import { TransitionLink } from './transition-link'
import { useLoginSheet } from './login-sheet'
import { NAV_ITEMS, activeNavIndex } from './nav-items'
import { LogoMark } from './logo'
import styles from './desktop-header.module.css'

/**
 * 12/4 사용자(에덴챗처럼): 컴퓨터의 왼쪽 사이드바를 위쪽 고정 헤더로 — 로고 · 메뉴(홈·탐색·만들기·대화·프로필) · 오른쪽 로그인.
 * 12/4 사용자: 예외 없이 모든 화면에(채팅방은 자기 도구 줄을 이 줄 오른쪽에 얹는다, chat.module.css). 휴대폰에서는 CSS 로 숨는다(하단 탭 그대로). 홈은 자기 헤더의 도구(잔액·테마·검색·언베일·프로필)를 이 줄 오른쪽에 붙인다(home.module.css).
 */
export function DesktopHeader({ signedIn, wide = false }: { signedIn: boolean; wide?: boolean }) {
  const pathname = usePathname()
  const t = useT()
  const askLogin = useLoginSheet()
  const activeIndex = activeNavIndex(pathname)
  const worldchat = /^\/(worldchat|w)(\/|$)/.test(pathname)
  return <header className={styles.bar} data-desktop-header data-desktop-wide={wide || undefined}>
    <TransitionLink href="/home" className={styles.brand}><LogoMark size={26} /><span>MIRO</span></TransitionLink>
    <nav aria-label={t('주요')} className={styles.menu}>
      {NAV_ITEMS.map((it, i) => !signedIn && it.auth
        ? <button key={it.href} type="button" className={styles.item} onClick={() => askLogin(it.href)}>{t(it.label)}</button>
        : <TransitionLink key={it.href} href={it.href} prefetch={true} className={styles.item} aria-current={i === activeIndex && !worldchat ? 'page' : undefined}>{t(it.label)}</TransitionLink>)}
      {/* 12/5 사용자: 헤더에 월드챗 섹션(하단 탭에는 아직 없음). */}
      <TransitionLink href="/worldchat" prefetch={true} className={styles.item} aria-current={worldchat ? 'page' : undefined}>{t('월드챗')}</TransitionLink>
    </nav>
    {!signedIn && pathname !== '/home' && <button type="button" className={styles.login} onClick={() => askLogin(pathname)}>{t('로그인')}</button>}
  </header>
}
