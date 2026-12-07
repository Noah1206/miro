'use client'
import { useEffect, useState } from 'react'
import { LogoMark, TransitionLink } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import styles from './chat-side.module.css'

const KEY = 'miro:side-collapsed'
/** 12/8 사용자(에덴처럼): 사이드바 맨 위 로고 + 접기 버튼. 접으면 아이콘만 남는 좁은 줄(html[data-side-collapsed]), 이 기기에 기억. */
export function ChatSideTop() {
  const t = useT()
  const [collapsed, setCollapsed] = useState(false)
  useEffect(() => { try { setCollapsed(localStorage.getItem(KEY) === '1') } catch { /* 저장소 막힘 — 펼친 채로 */ } }, [])
  useEffect(() => {
    document.documentElement.toggleAttribute('data-side-collapsed', collapsed)
    return () => document.documentElement.removeAttribute('data-side-collapsed')
  }, [collapsed])
  const flip = () => setCollapsed(c => { try { localStorage.setItem(KEY, c ? '0' : '1') } catch { /* 무시 */ } return !c })
  return (
    <div className={styles.top}>
      <TransitionLink href="/home" className={styles.brand} aria-label={t('홈')}><LogoMark size={26} /><span>MIRO</span></TransitionLink>
      <button type="button" className={styles.fold} onClick={flip} aria-label={collapsed ? t('사이드바 펼치기') : t('사이드바 접기')} aria-expanded={!collapsed}>
        <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9.5 4.5v15"/></svg>
      </button>
    </div>
  )
}
