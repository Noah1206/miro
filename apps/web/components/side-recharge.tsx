'use client'
import { useWallet } from '@/components/wallet/provider'
import { useLoginSheet } from '@/components/ui/login-sheet'
import { useT } from '@/lib/i18n/client'

/** 12/31 사용자: PC 사이드바 만들기 위의 '알파 · 베타 충전하기' — 누르면 헤더 잔액과 같은 충전 시트, 로그인 전에는 로그인 시트. */
export function SideRecharge({ signedIn, className }: { signedIn: boolean; className?: string }) {
  const t = useT()
  const { openRecharge } = useWallet()
  const ask = useLoginSheet()
  const label = t('알파 · 베타 충전하기')
  return (
    <button type="button" className={className} onClick={() => signedIn ? openRecharge() : ask()} aria-label={label}>
      {/* 노란 동전 — 다크·라이트 어디서나 같은 색인 그림이라 색 토큰을 쓰지 않는다. */}
      <svg aria-hidden width="22" height="22" viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="10" fill="#E9A100" />
        <circle cx="12" cy="11.2" r="9.2" fill="#FFCB2E" />
        <circle cx="12" cy="11.2" r="6.6" fill="#FFDD6B" stroke="#E9A100" strokeWidth="1.2" />
        <path d="M9 14.2V8.6l3 3.4 3-3.4v5.6" fill="none" stroke="#B87400" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>{label}</span>
    </button>
  )
}
