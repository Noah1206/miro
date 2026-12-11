import { TransitionLink } from '@/components/ui'

/**
 * 홈 헤더 돋보기.
 * 12/11 사용자: 입력칸(컴퓨터 펼침 패널·휴대폰 검색 화면) 없이 탐색 탭으로 바로 간다. 로그인 전에도 같다(탐색은 로그인 없이 열린다).
 */
export function HeaderSearch({ label, className }: { label: string; className?: string; signedIn?: boolean }) {
  return <TransitionLink href="/explore" aria-label={label} className={className} style={{ display: 'grid', placeItems: 'center', color: 'var(--color-icon)' }}>
    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
  </TransitionLink>
}
