'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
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
export const WIDE = '(min-width: 768px)'
/** 글자 옆 → (12/28 사용자). */
export const POPUP_ARROW = <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>

/**
 * 12/28 사용자가 고른 이벤트 팝업 틀 — 화면 가운데, 제목 한 줄이 그려진 그림(휴대폰 800×961 · PC 1536×950) 아래에 폭을 꽉 채운 버튼 두 줄(children). PC 는 가로로 넓게.
 * 바깥·Esc 로도 닫힌다. 제목은 그림 안에 있으므로 label 은 화면 읽기용 이름이다. 홈 이벤트 팝업과 무료권 지급 팝업(components/carbon-pass-popup)이 같이 쓴다.
 */
export function PopupFrame({ open, onClose, label, art, artWide, pop, children }: { open: boolean; onClose: () => void; label: string; art: string; artWide: string; pop?: boolean; children: ReactNode }) {
  const reduce = useReducedMotion()
  /** 12/29 사용자: 무료권 지급 팝업은 나올 때 확실히 — 아래에서 살짝 누운 채 스프링으로 튀어 올라와 선다(불투명한 채로). */
  const spring = !!pop && !reduce
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref, open)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const unlock = lockScroll()
    return () => { document.removeEventListener('keydown', onKey); unlock() }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 닫기 함수는 그릴 때마다 새로 만들어진다. 열림이 바뀔 때만 다시 건다.
  }, [open])
  return (
    <AnimatePresence>
      {/* 12/28 사용자: 열릴 때 팝업이 비쳐 보이면 안 된다 — 뒤 배경만 어두워지고, 팝업은 처음부터 불투명하게 살짝 커지며 나온다(닫힐 때만 흐려진다). */}
      {open && <motion.div key="event" className={styles.backdrop} onClick={onClose} initial={{ backgroundColor: 'rgba(0,0,0,0)' }} animate={{ backgroundColor: 'rgba(0,0,0,0.6)' }} exit={{ backgroundColor: 'rgba(0,0,0,0)' }}
        transition={{ duration: reduce ? 0 : duration.fast, ease: ease.enter }}>
        <motion.div ref={ref} role="dialog" aria-modal aria-label={label} tabIndex={-1} className={styles.dialog} onClick={e => e.stopPropagation()}
          style={spring ? { transformPerspective: 800 } : undefined}
          initial={reduce ? false : spring ? { scale: 0.72, y: 56, rotateX: 16 } : { scale: 0.96 }}
          animate={spring ? { opacity: 1, scale: 1, y: 0, rotateX: 0 } : { opacity: 1, scale: 1 }}
          exit={{ opacity: 0, transition: { duration: reduce ? 0 : duration.fast } }}
          transition={spring ? { type: 'spring', stiffness: 320, damping: 21, mass: 0.9 } : { duration: reduce ? 0 : duration.fast, ease: ease.enter }}>
          {/* 12/28 사용자: 글자는 그림 안에 딱 한 줄(캐릭터 위쪽, 제목 글씨까지 그림으로) — 화면에는 그림과 버튼만 둔다. */}
          <picture><source media={WIDE} srcSet={artWide} /><img className={styles.art} src={art} alt="" decoding="sync" /></picture>
          <div className={styles.actions}>{children}</div>
        </motion.div>
      </motion.div>}
    </AnimatePresence>
  )
}

/**
 * 12/28 사용자: 이벤트 팝업 — 홈에서 화면 가운데에 뜬다(12/30 사용자: 이 기기에 한 번 → 브라우저를 껐다 다시 들어오면 다시. 닫은 표시를 sessionStorage 에 둔다 — 탭마다 따로라 새 탭에서도 한 번 뜬다. 무료권을 받은 사람에게는 서버가 아예 안 띄운다)(사용자가 고른 모양: 제목 한 줄이 그려진 그림 · 폭을 꽉 채운 버튼 두 줄, PC 는 가로로 넓게).
 * '닫기'는 닫기만, '작품 만들기'는 만들기 화면으로 바로 간다. 바깥·Esc 로도 닫힌다. 다른 팝업(가입 선물·알림 등)이 떠 있으면 이번엔 건너뛰고 다음 방문 때 뜬다.
 */
export function EventPopup() {
  const t = useT()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    try { if (sessionStorage.getItem(SEEN)) return } catch { return }
    // 그림을 먼저 받아 둔다 — 팝업이 뜬 뒤에 그림이 내려오면 2초쯤 윗부분이 비어 보였다(12/28 운영 확인).
    const art = new Image()
    art.src = matchMedia(WIDE).matches ? ART_WIDE : ART
    const show = () => { if (!document.querySelector('dialog[open], [role="dialog"], [aria-modal="true"]')) setOpen(true) }
    const timer = setTimeout(() => { if (art.complete) show(); else art.onload = show }, 1200)
    return () => { clearTimeout(timer); art.onload = null }
  }, [])
  const close = () => { try { sessionStorage.setItem(SEEN, '1') } catch { /* 이번 화면에서만 */ } setOpen(false) }
  return (
    <PopupFrame open={open} onClose={close} label={t('작품을 공개하면 Carbon 7일 무료')} art={ART} artWide={ART_WIDE}>
      <ButtonLink href="/create" variant="primary" full onClick={close}>{t('작품 만들러 가기')}{POPUP_ARROW}</ButtonLink>
      <Button full onClick={close}>{t('닫기')}</Button>
    </PopupFrame>
  )
}
