'use client'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Button, ButtonLink } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { duration, ease } from '@/lib/motion/tokens'
import { useFocusTrap } from '@/lib/motion/use-focus-trap'
import { lockScroll } from '@/lib/scroll-lock'
import styles from './event-popup.module.css'

/** 이벤트가 바뀌면 이름을 바꾼다 — 본 사람에게도 새 이벤트는 다시 한 번 뜬다. */
const SEEN = 'miro:event-popup:creator-carbon:v1'
const ART = '/events/creator-carbon-popup-3.webp'
/** PC 는 가로로 넓은 팝업이라 그림도 가로형. 두 그림 모두 맨 위에 제목 한 줄이 그려져 있다(원본 output/event-banner-light/popup-title-*.png). */
const ART_WIDE = '/events/creator-carbon-popup-wide-3.webp'
const WIDE = '(min-width: 768px)'

/**
 * 12/28 사용자: 이벤트 팝업 — 홈에서 이 기기에 한 번, 화면 가운데에 뜬다(사용자가 고른 모양: 제목 한 줄이 그려진 그림 · 폭을 꽉 채운 버튼 두 줄, PC 는 가로로 넓게).
 * '닫기'는 닫기만, '작품 만들기'는 만들기 화면으로 바로 간다. 바깥·Esc 로도 닫힌다. 다른 팝업(가입 선물·알림 등)이 떠 있으면 이번엔 건너뛰고 다음 방문 때 뜬다.
 */
export function EventPopup() {
  const t = useT()
  const reduce = useReducedMotion()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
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
      {/* 12/28 사용자: 열릴 때 팝업이 비쳐 보이면 안 된다 — 뒤 배경만 어두워지고, 팝업은 처음부터 불투명하게 살짝 커지며 나온다(닫힐 때만 흐려진다). */}
      {open && <motion.div key="event" className={styles.backdrop} onClick={close} initial={{ backgroundColor: 'rgba(0,0,0,0)' }} animate={{ backgroundColor: 'rgba(0,0,0,0.6)' }} exit={{ backgroundColor: 'rgba(0,0,0,0)' }}
        transition={{ duration: reduce ? 0 : duration.fast, ease: ease.enter }}>
        <motion.div ref={ref} role="dialog" aria-modal aria-label={t('작품을 공개하면 Carbon 7일 무료')} tabIndex={-1} className={styles.dialog} onClick={e => e.stopPropagation()}
          initial={reduce ? false : { scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : duration.fast, ease: ease.enter }}>
          {/* 12/28 사용자: 글자는 그림 안에 딱 한 줄(캐릭터 위쪽, 제목 글씨까지 그림으로) — 화면에는 그림과 버튼만 둔다. 제목은 화면 읽기용 이름으로 남긴다. */}
          <picture><source media={WIDE} srcSet={ART_WIDE} /><img className={styles.art} src={ART} alt="" decoding="async" /></picture>
          <div className={styles.actions}>
            <ButtonLink href="/create" variant="primary" full onClick={close}>{t('작품 만들러 가기')}<svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg></ButtonLink>{/* 12/28 사용자: 글자 옆에 → */}
            <Button full onClick={close}>{t('닫기')}</Button>
          </div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>
  )
}
