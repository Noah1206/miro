'use client'
import { useEffect } from 'react'
import { useWallet } from '@/components/wallet/provider'
import { INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'

/** 11/10 헤더의 남은 토큰 — 누르면 충전 시트. 홈·대화방 헤더가 같이 쓴다.
 *  12/22 사용자: 휴대폰 헤더도 기존(PC) 헤더에 맞춰 — 테두리 없이 옅은 면을 채운 알약. 휴대폰에서는 자리가 좁아 끝의 ＋ 를 숨긴다(globals.css data-header-plus). */
export function HeaderWallet() {
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  const { wallet, refreshBalance, openRecharge } = useWallet()
  useEffect(() => { if (!wallet) void refreshBalance() }, [wallet, refreshBalance])
  return (
    <button type="button" data-header-wallet onClick={openRecharge} aria-label={`${t('남은 알파')} ${wallet ? wallet.available.toLocaleString(locale) : ''}${wallet?.beta ? ` · ${t('음성 베타')} ${wallet.beta.minutes.toLocaleString(locale)}${t('분')}` : ''} · ${t('충전하기')}`}
      style={{ display: 'flex', alignItems: 'center', gap: 5, height: 32, padding: '0 10px 0 8px', marginRight: 4, borderRadius: 999, border: 0, background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 13, fontWeight: 600, fontVariantNumeric: 'tabular-nums', cursor: 'pointer', whiteSpace: 'nowrap' }}>
      <img src="/miro-token.svg" alt="" aria-hidden width={16} height={16} decoding="async" />
      <span data-header-balance={wallet?.available}>{wallet ? wallet.available.toLocaleString(locale) : '—'}</span>
      {/* 12/22 사용자: 헤더에도 베타(음성 전용 재화, 분)를 같이 — 베타 상품을 팔 때만. 알약 하나에 가는 세로줄로 나눈다. */}
      {wallet?.beta && <>
        <span aria-hidden style={{ width: 1, height: 12, margin: '0 2px', background: 'var(--color-text-tertiary)', opacity: .5 }} />
        <img src="/beta-token.png" alt="" aria-hidden width={16} height={16} decoding="async" />
        <span data-header-beta={wallet.beta.minutes}>{wallet.beta.minutes.toLocaleString(locale)}{t('분')}</span>
      </>}
      <span aria-hidden data-header-plus style={{ color: 'var(--color-text-secondary)', fontWeight: 500 }}>＋</span>
    </button>
  )
}
