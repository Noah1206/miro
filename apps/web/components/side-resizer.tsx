'use client'
import { useEffect } from 'react'
import { useT } from '@/lib/i18n/client'
import styles from './chat-side.module.css'

/** 1/2 기본 폭을 252 → 360 으로 넓혔다 — 예전에 끌어 둔 폭은 새 기본보다 넓을 때만 이어 쓴다. */
const KEY = 'miro:side-w3', OLD_KEY = 'miro:side-w', WIDTH = 360
const MIN = 220
const MAX = 520
const apply = (w: number) => {
  const v = Math.round(Math.min(MAX, Math.max(MIN, w)))
  document.documentElement.style.setProperty('--side-w', `${v}px`)
  return v
}
const save = (w: number) => { try { localStorage.setItem(KEY, String(w)) } catch { /* 저장소 막힘 — 이번 화면에만 */ } }

/** 12/16 사용자: PC 사이드바 오른쪽 끝 — 올리면 선이 진해지고 가운데 <> 동그라미, 끌면 폭이 바뀐다(220~520, 이 기기에 기억). */
export function SideResizer() {
  const t = useT()
  useEffect(() => { try { const old = Number(localStorage.getItem(OLD_KEY)), w = Number(localStorage.getItem(KEY)) || (old > WIDTH ? old : 0); if (w) apply(w) } catch { /* 기본 폭 */ } }, [])
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    el.dataset.dragging = ''
    let w = 0
    const move = (ev: PointerEvent) => { w = apply(ev.clientX) }
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
      delete el.dataset.dragging
      if (w) save(w)
    }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }
  // 키보드: 좌우 화살표로 16px 씩.
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const now = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--side-w')) || WIDTH
    save(apply(now + (e.key === 'ArrowRight' ? 16 : -16)))
  }
  return <div className={styles.resizer} role="separator" aria-orientation="vertical" aria-label={t('사이드바 폭 조절')} tabIndex={0} onPointerDown={down} onKeyDown={key}>
    <span className={styles.grip} aria-hidden>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 7-5 5 5 5M15 7l5 5-5 5" /></svg>
    </span>
  </div>
}
