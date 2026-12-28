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
const ART = '/events/creator-carbon-popup-2.webp'
/** PC 는 가로로 넓은 팝업이라 그림도 가로로 넓은 것(같은 그림, 양옆을 배경색으로 넓힘). */
const ART_WIDE = '/events/creator-carbon-popup-wide-2.webp'
const WIDE = '(min-width: 768px)'

/**
 * 12/28 사용자: 이벤트 팝업 — 홈에서 이 기기에 한 번, 화면 가운데에 뜬다(사용자가 고른 모양: 보라 그림 안 위쪽에 왼쪽 정렬 글 · 그 아래 캐릭터 · 폭을 꽉 채운 버튼 두 줄, PC 는 가로로 넓게).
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
    art.src = matchMedia(WIDE).matches ? ART_WIDE : ART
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
          {/* 12/28 사용자: 글자는 그림 안, 캐릭터 위쪽에 — 그림 바탕과 같은 보라 위에 흰 글자로 얹고 그 아래로 그림이 이어진다. */}
          <div className={styles.hero}>
            <div className={styles.copy}>
              <p className={styles.eyebrow}>{t('제작·이식 이벤트 · 1월 28일까지')}</p>
              <h2 id={titleId} className={styles.title} tabIndex={-1} data-initial-focus>{t('작품을 공개하면 Carbon 7일 무료')}</h2>
              <p className={styles.line}>{t('새로 만든 작품도, 옮겨 온 작품도 공개한 날부터 7일 동안 Gemini 4 Carbon 을 무료로 쓸 수 있어요.')}</p>
            </div>
            <picture><source media={WIDE} srcSet={ART_WIDE} /><img className={styles.art} src={ART} alt="" decoding="async" /></picture>
          </div>
          <div className={styles.actions}>
            <ButtonLink href="/create" variant="primary" full onClick={close}>{t('작품 만들기')}</ButtonLink>
            <Button full onClick={close}>{t('닫기')}</Button>
          </div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>
  )
}
