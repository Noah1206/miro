'use client'
import { useEffect, useState } from 'react'
import { motion, useReducedMotion, type Transition } from 'motion/react'
import { Button, ButtonLink } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { PopupFrame, POPUP_ARROW, WIDE } from '@/app/(main)/home/event-popup'
import styles from './carbon-pass-popup.module.css'

/** 작품을 공개로 마친 폼이 무료권을 받았을 때 보내는 신호(create/character-form). */
export const CARBON_PASS_EVENT = 'miro:carbon-pass'
/** 제목 '작품 공개 완료! Carbon 7일 무료'가 그려진 그림(원본 output/event-banner-light/pass-title-*.png). */
const ART = '/events/creator-carbon-pass.webp'
const ART_WIDE = '/events/creator-carbon-pass-wide.webp'

/** 절취선(왼쪽에서 31%)을 따라 내려가는 톱니 — 두 조각이 같은 선을 나눠 가져 붙어 있을 때는 한 장으로 보인다. */
const TEETH = 14
const edge = Array.from({ length: TEETH + 1 }, (_, i) => `${i % 2 ? 32.3 : 29.7}% ${(i / TEETH) * 100}%`).join(', ')
const STUB = `polygon(0 0, ${edge}, 0 100%)`
const BODY = `polygon(100% 0, ${edge}, 100% 100%)`
/** 연출 전체 길이(초)와 그 안의 때: 나타남 → 잠깐 멈춤 → 파르르 → 확 찢어져 벌어짐 → 떨어지며 사라짐. 벌어진 모습이 또렷이 보인 뒤에 흐려진다. */
const TOTAL = 2.2
const TIMES = [0, 0.4, 0.5, 1]

/**
 * 12/28 사용자: 게시하는 순간, 팝업 안에서 무료권이 찢어지는 연출 — 그림 위에 무료권 한 장이 떴다가 절취선을 따라 두 조각으로 찢어져 떨어지고 그림(제목·캐릭터)이 드러난다.
 * 참고한 모션 라이브러리의 '찢기' 는 유료 코드라 쓰지 않고 직접 만들었다(clip-path 톱니 두 조각 + motion). 보는 사람이 누를 것은 없다(pointer-events 없음). 동작 줄이기에서는 그리지 않는다.
 */
function TicketTear() {
  const t = useT()
  const reduce = useReducedMotion()
  const [done, setDone] = useState(false)
  if (reduce || done) return null
  const face = (
    <div className={styles.face}>
      <div className={styles.stub}><svg aria-hidden viewBox="0 0 24 24"><path fill="#fff" d="M12 0c1 7 4 10 12 12-8 2-11 5-12 12-1-7-4-10-12-12 8-2 11-5 12-12z" /></svg></div>
      <div className={styles.body}><small>FREE PASS</small><span>Gemini 4 Carbon</span><b>{t('7일 무료권')}</b></div>
    </div>
  )
  // 멈춤 → 확 벌어짐(빠르게 튀어나와 멈칫) → 떨어짐(점점 빨라짐)
  const fall: Transition = { duration: TOTAL, times: TIMES, ease: ['linear', [0.2, 0.9, 0.3, 1], [0.55, 0, 0.9, 0.45]] }
  return (
    <motion.div aria-hidden className={styles.tear} initial={{ opacity: 1 }} animate={{ opacity: [1, 1, 0] }} transition={{ duration: TOTAL, times: [0, 0.8, 1] }} onAnimationComplete={() => setDone(true)}>
      <motion.div className={styles.ticket} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1, rotate: [0, 0, -3, 3, -2, 0] }}
        transition={{ scale: { duration: 0.32, ease: [0.22, 0.86, 0.24, 1] }, opacity: { duration: 0.2 }, rotate: { duration: TOTAL, times: [0, 0.26, 0.3, 0.34, 0.38, 0.4] } }}>
        <motion.div className={styles.half} style={{ clipPath: STUB }} animate={{ x: ['0%', '0%', '-9%', '-40%'], y: ['0%', '0%', '4%', '125%'], rotate: [0, 0, -9, -32] }} transition={fall}>{face}</motion.div>
        <motion.div className={styles.half} style={{ clipPath: BODY }} animate={{ x: ['0%', '0%', '5%', '20%'], y: ['0%', '0%', '-2%', '115%'], rotate: [0, 0, 4, 15] }} transition={fall}>{face}</motion.div>
      </motion.div>
    </motion.div>
  )
}

/**
 * 12/28 사용자: 작품을 공개해 Carbon 7일 무료권을 받으면 토스트 대신 팝업으로 알린다 — 홈 이벤트 팝업과 같은 틀(그림 + 버튼 두 줄).
 * 공개를 마치면 폼이 다른 화면으로 넘어가므로 화면 묶음의 틀((main)/layout)에 걸어 두고 신호를 기다린다. 그림을 다 받은 뒤에 띄운다.
 */
export function CarbonPassPopup() {
  const t = useT()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = () => {
      const art = new Image()
      art.onload = art.onerror = () => setOpen(true)
      art.src = matchMedia(WIDE).matches ? ART_WIDE : ART
    }
    window.addEventListener(CARBON_PASS_EVENT, show)
    return () => window.removeEventListener(CARBON_PASS_EVENT, show)
  }, [])
  const close = () => setOpen(false)
  return (
    <PopupFrame open={open} onClose={close} label={t('작품 공개 완료! Carbon 7일 무료')} art={ART} artWide={ART_WIDE} overlay={<TicketTear />}>
      <ButtonLink href="/" variant="primary" full onClick={close}>{t('대화하러 가기')}{POPUP_ARROW}</ButtonLink>
      <Button full onClick={close}>{t('닫기')}</Button>
    </PopupFrame>
  )
}
