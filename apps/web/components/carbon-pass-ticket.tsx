'use client'
import { useAccountProfile } from '@/components/account-profile-provider'
import { TransitionLink } from '@/components/ui'
import type { AccountProfile } from '@/lib/account-profile'
import { useT } from '@/lib/i18n/client'
import { XMAS_UNTIL } from '@/components/snow'
import styles from './carbon-pass-ticket.module.css'

/**
 * 12/23 사용자: 카본 7일 무료권을 쓰는 동안 헤더에 새로 붙는 티켓(남은 날) — 프로필 사진 같은 기존 요소는 건드리지 않는다.
 * 시안 넷 가운데 고른 모양: 미로 보라 티켓 + 이벤트 배너의 ✦ 별과 산타 모자.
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
      <span aria-hidden data-carbon-ticket className={styles.ticket}>
        <i><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 0c.9 7.4 4.6 11.1 12 12-7.4.9-11.1 4.6-12 12-.9-7.4-4.6-11.1-12-12C7.4 11.1 11.1 7.4 12 0z" /></svg></i>
        <b className={styles.long}>{left}</b>
        <b className={styles.short}>{t('{days}일', { days })}</b>
      </span>
      {/* 모자는 12/31 까지만(이벤트는 1/28 까지) — 마지막 날 받은 무료권은 2/4 까지 이어진다. */}
      {Date.now() < XMAS_UNTIL && (
        <svg aria-hidden className={styles.hat} viewBox="0 0 28 23">
          <path d="M4 15.5C4.5 7.5 9.5 1.8 15.5 2.2c4.8.3 8.2 3.6 9 8.3-1.9-1.5-3.9-2-5.5-1.5l1.8 6.5z" fill="#f0344b" />
          <path d="M19 9c-1.2.3-2.1 1.2-2.6 2.5l1 4h3.4z" fill="#c21d36" />
          <g fill="#fff" stroke="#d8cbf5" strokeWidth=".7"><rect x="1.5" y="14" width="21.5" height="6.2" rx="3.1" /><circle cx="24.6" cy="11.6" r="2.9" /></g>
        </svg>
      )}
    </TransitionLink>
  )
}
