import { TransitionLink } from '@/components/ui'

/**
 * 홈 헤더 돋보기.
 * 12/11 사용자: 입력칸(컴퓨터 펼침 패널·휴대폰 검색 화면) 없이 탐색 탭으로 바로 간다. 로그인 전에도 같다(탐색은 로그인 없이 열린다).
 * 12/29 돋보기를 누르면 바로 글자를 칠 수 있게 검색 화면으로 — 탐색을 거치면 검색칸을 한 번 더 눌러야 했다(탐색은 아래 탭에 있다).
 */
export function HeaderSearch({ label, className }: { label: string; className?: string; signedIn?: boolean }) {
  return <TransitionLink href="/search" aria-label={label} className={className} style={{ display: 'grid', placeItems: 'center', color: 'var(--color-icon)' }}>
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
  </TransitionLink>
}
