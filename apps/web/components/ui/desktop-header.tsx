'use client'
import { usePathname } from 'next/navigation'
import { HeaderSearchBox } from '@/components/header-search-box'
import { HeaderMenu } from '@/components/header-menu'
import { ThemeSwitch } from '@/components/theme-toggle'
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
export function DesktopHeader({ signedIn, wide = false, bare = false }: { signedIn: boolean; wide?: boolean; /** 12/22 헤더가 없는 화면 — 자리(셸 폭 규칙)만 남기고 숨긴다(globals.css). */ bare?: boolean }) {
  const pathname = usePathname()
  const t = useT()
  const askLogin = useLoginSheet()
  const activeIndex = activeNavIndex(pathname)
  return <header className={styles.bar} data-desktop-header data-desktop-wide={wide || undefined} data-desktop-bare={bare || undefined}>
    <TransitionLink href="/" className={styles.brand}><LogoMark size={26} /><span>MIRO</span></TransitionLink>
    <nav aria-label={t('주요')} className={styles.menu}>
      {NAV_ITEMS.map((it, i) => !signedIn && it.auth
        ? <button key={it.href} type="button" className={styles.item} onClick={() => askLogin(it.href)}>{t(it.label)}</button>
        : <TransitionLink key={it.href} href={it.href} prefetch={true} className={styles.item} aria-current={i === activeIndex ? 'page' : undefined}>{t(it.label)}</TransitionLink>)}
    </nav>
    {/* 12/16 사용자: 헤더 검색창(홈·탐색·팔로우는 바로가기 줄 오른쪽에 따로 — 거기선 이건 숨는다, chat-side.module.css). */}
    <HeaderSearchBox signedIn={signedIn} className={styles.search} />
    {/* 12/29 사용자: 휴대폰 헤더에 있는 다크 모드 스위치·≡ 메뉴를 로그인 전 PC 헤더에도(로그인한 화면과 홈은 오른쪽 도구에 있다). */}
    {!signedIn && pathname !== '/' && pathname !== '/explore' && <div className={styles.guestTools}><ThemeSwitch /><button type="button" className={styles.login} onClick={() => askLogin(pathname)}>{t('로그인')}</button><HeaderMenu signedIn={false} /></div>}
  </header>
}
