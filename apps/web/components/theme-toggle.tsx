'use client'
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/client'
import styles from './theme-switch.module.css'

/**
 * 라이트/다크 — html[data-theme] 를 바꾸고 이 기기에 기억한다(첫 그리기 전 적용은 app/layout.tsx 의 스크립트).
 * 12/16: 헤더 아이콘과 프로필 메뉴 토글이 같이 쓴다 — html 속성을 지켜봐서 한쪽을 바꾸면 다른 쪽도 따라 바뀐다.
 */
export function useLightTheme() {
  const [light, setLight] = useState(false)
  useEffect(() => {
    const read = () => setLight(document.documentElement.dataset.theme === 'light')
    read()
    const watch = new MutationObserver(read)
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => watch.disconnect()
  }, [])
  const toggle = () => {
    const next = document.documentElement.dataset.theme !== 'light'
    if (next) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme
    try { localStorage.setItem('miro:theme', next ? 'light' : 'dark') } catch { /* 저장소를 막은 브라우저 — 이번 화면에서만 */ }
  }
  return [light, toggle] as const
}

/** 12/22 사용자: 휴대폰 헤더의 잔액 자리에 — 해/달이 그려진 동그라미가 좌우로 오가는 스위치. 12/29 사용자: PC 헤더에도. */
export function ThemeSwitch() {
  const t = useT()
  const [light, toggle] = useLightTheme()
  return (
    <button type="button" role="switch" aria-checked={!light} aria-label={t('다크 모드')} onClick={toggle} className={`hit ${styles.track}`}>
      <span aria-hidden className={styles.knob}>
        <svg className={styles.sun} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
        <svg className={styles.moon} viewBox="0 0 24 24" fill="currentColor"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
      </span>
    </button>
  )
}
