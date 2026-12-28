'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Button, ButtonLink } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { duration, ease } from '@/lib/motion/tokens'
import { useFocusTrap } from '@/lib/motion/use-focus-trap'
import { lockScroll } from '@/lib/scroll-lock'
import styles from './event-popup.module.css'

/** 이벤트가 바뀌면 이름을 바꾼다 — 본 사람에게도 새 이벤트는 다시 한 번 뜬다. */
const SEEN = 'miro:event-popup:creator-carbon:v1'
const ART = '/events/creator-carbon-popup.webp'

/**
 * 12/28 사용자: 이벤트 팝업 — 홈에서 이 기기에 한 번, 화면 가운데에 뜬다(사용자가 고른 모양: 그림 · 글 · 가운데 정렬 버튼 두 개).
 * '닫기'는 닫기만, '작품 만들기'는 만들기 화면으로 바로 간다. 바깥·Esc 로도 닫힌다. 다른 팝업(가입 선물·알림 등)이 떠 있으면 이번엔 건너뛰고 다음 방문 때 뜬다.
 */
export function EventPopup() {
  const t = useT()
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()
  useFocusTrap(ref, open)
  useEffect(() => {
    try { if (localStorage.getItem(SEEN)) return } catch { return }
    // 그림을 먼저 받아 둔다 — 팝업이 뜬 뒤에 그림이 내려오면 2초쯤 윗부분이 비어 보였다(12/28 운영 확인).
    const art = new Image()
    art.src = ART
    const show = () => { if (!document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) setOpen(true) }
    const timer = setTimeout(() => { if (art.complete) show(); else art.onload = show }, 1200)
    return () => { clearTimeout(timer); art.onload = null }
  }, [])
  const close = () => { try { localStorage.setItem(SEEN, '1') } catch { /* 이번 화면에서만 */ } setOpen(false) }
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    const unlock = lockScroll()
    return () => { document.removeEventListener('keydown', onKey); unlock() }
  }, [open])
  return (
    <AnimatePresence>
      {open && <motion.div key="event" className={styles.backdrop} onClick={close} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        transition={{ duration: reduce ? 0 : duration.fast, ease: ease.enter }}>
        <motion.div ref={ref} role="dialog" aria-modal aria-labelledby={titleId} tabIndex={-1} className={styles.dialog} onClick={e => e.stopPropagation()}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
          transition={{ duration: reduce ? 0 : duration.fast, ease: ease.enter }}>
          <img className={styles.art} src={ART} alt="" width={720} height={912} decoding="async" />
          <div className={styles.side}>
          <div className={styles.copy}>
            <p className={styles.eyebrow}>{t('제작·이식 이벤트 · 1월 28일까지')}</p>
            <h2 id={titleId} className={styles.title} tabIndex={-1} data-initial-focus>{t('작품을 공개하면 Carbon 7일 무료')}</h2>
            <p className={styles.line}>{t('새로 만든 작품도, 옮겨 온 작품도 공개한 날부터 7일 동안 Gemini 4 Carbon 을 무료로 쓸 수 있어요.')}</p>
          </div>
          <div className={styles.actions}>
            <Button onClick={close}>{t('닫기')}</Button>
            <ButtonLink href="/create" variant="primary" onClick={close}>{t('작품 만들기')}</ButtonLink>
          </div>
          </div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>
  )
}
