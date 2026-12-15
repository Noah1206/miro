'use client'
import { useRouter } from 'next/navigation'
import { useT } from '@/lib/i18n/client'
import { useLoginSheet } from '@/components/ui/login-sheet'
import styles from './header-search-box.module.css'

/**
 * 12/16 사용자: PC 헤더 검색창 — 입력하고 Enter 면 검색 결과로(검색 화면과 같은 40자). 검색은 로그인한 사람만이라 로그인 전엔 로그인 시트.
 * 위 헤더(desktop-header)와 홈·탐색·팔로우의 바로가기 줄 오른쪽(home-chrome)이 같이 쓴다. 보일지 말지는 className 이 정한다.
 */
export function HeaderSearchBox({ signedIn, className }: { signedIn: boolean; className?: string }) {
  const t = useT()
  const router = useRouter()
  const askLogin = useLoginSheet()
  const search = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim().slice(0, 40)
    if (!q) return
    const href = `/search/results?q=${encodeURIComponent(q)}`
    if (signedIn) router.push(href); else askLogin(href)
  }
  return <form role="search" className={`${styles.box} ${className ?? ''}`} onSubmit={search}>
    <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
    <input name="q" type="search" enterKeyHint="search" maxLength={40} aria-label={t('검색')} placeholder={t('이름이나 키워드로 검색')} />
  </form>
}
