'use client'
import { usePathname, useRouter } from 'next/navigation'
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
  const router = useRouter()
  const activeIndex = activeNavIndex(pathname)
  // 12/16 사용자: 헤더에 검색창 — 입력하고 Enter 면 검색 결과로(검색 화면과 같은 40자). 검색은 로그인한 사람만이라 로그인 전엔 로그인 시트.
  const search = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim().slice(0, 40)
    if (!q) return
    const href = `/search/results?q=${encodeURIComponent(q)}`
    if (signedIn) router.push(href); else askLogin(href)
  }
  return <header className={styles.bar} data-desktop-header data-desktop-wide={wide || undefined}>
    <TransitionLink href="/home" className={styles.brand}><LogoMark size={26} /><span>MIRO</span></TransitionLink>
    <nav aria-label={t('주요')} className={styles.menu}>
      {NAV_ITEMS.map((it, i) => !signedIn && it.auth
        ? <button key={it.href} type="button" className={styles.item} onClick={() => askLogin(it.href)}>{t(it.label)}</button>
        : <TransitionLink key={it.href} href={it.href} prefetch={true} className={styles.item} aria-current={i === activeIndex ? 'page' : undefined}>{t(it.label)}</TransitionLink>)}
    </nav>
    <form role="search" className={styles.search} onSubmit={search}>
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
      <input name="q" type="search" enterKeyHint="search" maxLength={40} aria-label={t('검색')} placeholder={t('이름이나 키워드로 검색')} />
    </form>
    {!signedIn && pathname !== '/home' && <button type="button" className={styles.login} onClick={() => askLogin(pathname)}>{t('로그인')}</button>}
  </header>
}
