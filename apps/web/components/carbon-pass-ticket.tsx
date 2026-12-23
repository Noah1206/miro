'use client'
import { useAccountProfile } from '@/components/account-profile-provider'
import { TransitionLink } from '@/components/ui'
import type { AccountProfile } from '@/lib/account-profile'
import { useT } from '@/lib/i18n/client'
import styles from './carbon-pass-ticket.module.css'

/**
 * 12/23 사용자: 카본 7일 무료권을 쓰는 동안 헤더에 새로 붙는 금색 티켓(남은 날) — 프로필 사진 같은 기존 요소는 건드리지 않는다.
 * 누르면 끝나는 날짜가 있는 프로필로 간다. 무료권이 없으면 아무것도 그리지 않는다.
 */
export function CarbonPassTicket({ profile: initial = null }: { profile?: AccountProfile | null }) {
  const t = useT()
  const { profile } = useAccountProfile(initial)
  const days = profile?.passUntil ? Math.ceil((Date.parse(profile.passUntil) - Date.now()) / 86_400_000) : 0
  if (days < 1) return null
  const left = t('{days}일 남음', { days })
  const label = `${t('Carbon 무료 이용권')} · ${left}`
  return (
    <TransitionLink href="/my" aria-label={label} title={label} className={`hit ${styles.link}`}>
      <span aria-hidden className={styles.ticket}>
        <i><svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" /></svg></i>
        <b className={styles.long}>{left}</b>
        <b className={styles.short}>{t('{days}일', { days })}</b>
      </span>
    </TransitionLink>
  )
}
