'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { TransitionLink } from '@/components/ui'
import { useWallet } from '@/components/wallet/provider'
import type { WalletSnapshot } from '@/lib/wallet/types'
import { INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'
import styles from './my.module.css'
import { ProfileIcon } from './profile-icon'

/** 숫자가 바뀌면 0.6초 동안 빠르게 세어 올라간다(11/19 출석 — 토큰이 차는 게 보이게). */
function useCountUp(target: number) {
  const [shown, setShown] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const start = from.current, t0 = performance.now()
    if (start === target) return
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / 600), eased = 1 - (1 - p) ** 3
      const v = Math.round(start + (target - start) * eased)
      from.current = v; setShown(v)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return shown
}

/** Real wallet overview; 11/19 카드 전체를 누르면 사용 내역 화면(쿠폰 칸도 거기)으로. */
export function CreditCard({ initial }: { initial: WalletSnapshot }) {
  const { wallet, seed, openRecharge, openBeta, busy, live } = useWallet()
  const t = useT()
  const router = useRouter()
  const locale = INTL_LOCALE[useLanguage()]
  useEffect(() => { seed(initial) }, [initial, seed])
  const value = wallet ?? initial
  const shown = useCountUp(value.available)
  const go = (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest('a, button')) router.push('/my/subscription') }
  return (
    <section className={`${styles.credit} ${styles.pressCard}`} aria-label={t('알파')} onClick={go}>
      {/* 12/22 사용자: 알파·베타 잔액을 위에(PC 는 두 칸 나란히), 충전 버튼은 그 아래 가로로 두 칸. 베타(음성 전용, 분)는 베타 상품을 팔 때만 보인다. */}
      <div className={styles.balances}>
        <div>
          <div className={styles.creditHeader}>
            <h2>{t('보유 알파')}</h2>
            <TransitionLink href="/my/subscription" className={styles.historyLink}>{t('사용 내역')}<ProfileIcon name="chevron" size={14} /></TransitionLink>
          </div>
          <p className={styles.balance} aria-live="polite">
            {/* MIRO 로고 형태를 유지한 라벤더 토큰 심볼. */}
            <img src="/miro-token.svg" alt="" aria-hidden width={30} height={30} decoding="async" />
            <span data-profile-balance={value.available} data-wallet-live={live} data-wallet-observed-at={value.observedAt}>{shown.toLocaleString(locale)}</span><span className="sr-only">{t('알파')}</span>
          </p>
        </div>
        {value.beta && <div>
          <div className={styles.creditHeader}><h2>{t('음성 베타')}</h2></div>
          <p className={styles.balance}>
            <img src="/beta-token.png" alt="" aria-hidden width={30} height={30} decoding="async" />
            <span data-profile-beta={value.beta.minutes}>{value.beta.minutes.toLocaleString(locale)}</span><small style={{ fontSize: '.45em', fontWeight: 550 }}>{t('분')}</small>
          </p>
        </div>}
      </div>
      <div className={styles.chargeRow}>
        <ChargeTile icon="/miro-token.svg" label={t('알파 충전')} sub={t('대화·사진')} onClick={openRecharge} busy={busy} />
        {value.beta && <ChargeTile icon="/beta-token.png" label={t('베타 충전')} sub={t('음성 모드')} onClick={openBeta} />}
      </div>
    </section>
  )
}

/** 충전 버튼 한 칸 — 왼쪽 그림 칸, 이름과 쓰임새 두 줄. 로그인 전 프로필은 누름 없이 모양만 쓴다. */
export function ChargeTile({ icon, label, sub, onClick, busy }: { icon: string; label: string; sub: string; onClick?: () => void; busy?: boolean }) {
  return <button type="button" className={styles.chargeTile} onClick={onClick} disabled={busy} aria-busy={busy || undefined} tabIndex={onClick ? undefined : -1}>
    <span className={styles.chargeIcon} aria-hidden><img src={icon} alt="" width={28} height={28} decoding="async" /></span>
    <span className={styles.chargeCopy}><b>{label}</b><small>{sub}</small></span>
  </button>
}
