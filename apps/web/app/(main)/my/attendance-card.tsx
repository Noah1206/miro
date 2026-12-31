'use client'
import { useState, useTransition } from 'react'
import { ATTENDANCE_GRANT } from '@miro/config'
import { Button } from '@/components/ui'
import { useWallet } from '@/components/wallet/provider'
import type { Attendance } from '@/lib/attendance'
import { INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'
import { weekdayLabels } from '@/lib/weekdays'
import { attend } from './actions'
import styles from './my.module.css'

/** 11/10 출석 체크 — 누르면 오늘 500토큰(7일 유효, 11/16), 7일 연속마다 500 추가(11/14 1,500→500). 칸 7개는 이번 주 월~일(12/31 사용자: 1~7 대신 요일) — 연속 일수는 오른쪽 위에. */
export function AttendanceCard({ initial }: { initial: Attendance }) {
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  const { wallet, sync, refreshBalance } = useWallet()
  const [state, setState] = useState(initial)
  const [notice, setNotice] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const week = ATTENDANCE_GRANT.streakDays
  // 11/19 사용자: 누르자마자 토큰이 차게 — 서버 답을 기다리지 않고 점·잔액을 먼저 올리고(프로필 잔액은 세어 올라감), 답이 오면 실제 값으로 맞춘다.
  const check = () => {
    const prev = state, before = wallet, streak = state.streak + 1
    setState({ ...state, checkedToday: true, streak, week: state.week.map((on, i) => on || i === state.today) })
    if (wallet) sync({ ...wallet, available: wallet.available + ATTENDANCE_GRANT.daily + (streak % week === 0 ? ATTENDANCE_GRANT.weeklyBonus : 0) })
    start(async () => {
      setNotice(null)
      try {
        const r = await attend()
        setState({ checkedToday: r.checkedToday, streak: r.streak, week: r.week, today: r.today })
        if (r.granted > 0) setNotice(r.bonus ? t('{days}일 연속 출석! {amount}알파를 받았어요', { days: r.streak, amount: r.granted.toLocaleString(locale) })
          : t('{amount}알파를 받았어요 · 7일 동안 쓸 수 있어요', { amount: r.granted.toLocaleString(locale) }))
        void refreshBalance(true)
      } catch {
        setState(prev); if (before) sync(before)
        setNotice(t('출석하지 못했어요. 다시 시도해 주세요.'))
      }
    })
  }
  return (
    <section className={styles.credit} aria-label={t('출석 체크')} style={{ marginTop: 12 }}>
      <div className={styles.creditHeader}>
        <h2>{t('출석 체크')}</h2>
        <span className={styles.creditNote}>{t('{days}일 연속', { days: state.streak })}</span>
      </div>
      {/* 11/12 사용자: 출석하기 버튼은 일주일 점 줄 밑에 가로 전체로 */}
      <div className={styles.creditMain} style={{ marginBottom: 10, flexDirection: 'column', alignItems: 'stretch' }}>
        <ol aria-label={t('이번 주 출석 {n}/{week}일', { n: state.week.filter(Boolean).length, week })} className={styles.dots}>
          {weekdayLabels(locale).map((day, i) => <li key={i} aria-hidden className={styles.dot} data-on={state.week[i] || undefined} data-today={i === state.today || undefined}>{day}</li>)}
        </ol>
        <Button type="button" variant="primary" size="sm" className={`${styles.chargeButton} ${styles.attendButton}`} style={{ borderRadius: 8, width: '100%', background: 'var(--color-text-primary)', color: 'var(--color-bg)', borderColor: 'var(--color-text-primary)' }}
          onClick={check} disabled={state.checkedToday || pending}>{state.checkedToday ? t('출석 완료') : t('출석하기')}</Button>
      </div>
      <p className={styles.creditNote} role="status">
        {notice ?? t('매일 {daily}알파 · {week}일 연속이면 {bonus}알파 더', { daily: ATTENDANCE_GRANT.daily.toLocaleString(locale), week, bonus: ATTENDANCE_GRANT.weeklyBonus.toLocaleString(locale) })}
      </p>
    </section>
  )
}
