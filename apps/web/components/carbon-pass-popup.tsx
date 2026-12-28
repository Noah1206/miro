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

/**
 * 연출 전체 길이(초)와 그 안의 때(0~1): 빙글 돌며 날아옴 → 기울어지며 광택 → 파르르 → 번쩍하며 찢어져 벌어짐 → 떨어지며 사라짐.
 * 벌어진 모습이 또렷이 보인 뒤에 흐려진다.
 */
const TOTAL = 3.2
const LANDED = 0.24, TUG = 0.55, RIP = 0.61, APART = 0.675
const SPIN: [number, number, number, number] = [0.16, 0.9, 0.24, 1]
const STAR = 'M12 0c1 7 4 10 12 12-8 2-11 5-12 12-1-7-4-10-12-12 8-2 11-5 12-12z'

/** 그릴 때마다 같은 값이 나오는 난수(0~1) — 별·종이 조각 자리를 정한다. */
const rnd = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) }
/** 티켓 둘레(가운데는 비움)에서 깜박이는 별 14개. */
const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2 + rnd(i, 1), r = 30 + rnd(i, 2) * 16
  return { left: 50 + Math.cos(a) * r * 1.15, top: 50 + Math.sin(a) * r * 0.82, size: 10 + rnd(i, 3) * 18, delay: rnd(i, 4) * 1.1 }
})
/** 찢어질 때 사방으로 터졌다가 떨어지는 종이 조각 36개. */
const COLORS = ['#ffe566', '#ffffff', '#c9b4ff', '#ff9be0', '#8fe3ff', '#9264fa']
const BITS = Array.from({ length: 36 }, (_, i) => {
  const a = i * 2.39996 + rnd(i, 5) * 0.6, d = 70 + rnd(i, 6) * 150
  return { dx: Math.cos(a) * d, dy: Math.sin(a) * d * 0.8 - 30, spin: (rnd(i, 7) - 0.5) * 900, w: 6 + rnd(i, 8) * 7, h: 8 + rnd(i, 9) * 9, color: COLORS[i % COLORS.length], drop: 170 + rnd(i, 10) * 150 }
})

/**
 * 12/28 사용자: 게시하는 순간, 팝업 안에서 무료권이 찢어지는 연출 — 그림 위에 무료권 한 장이 떴다가 절취선을 따라 두 조각으로 찢어져 떨어지고 그림(제목·캐릭터)이 드러난다.
 * 12/29 사용자: 3D 로 화려하게 — 빙글 돌며 날아와(앞·뒷면) 원근으로 기울고, 뒤에는 도는 빛줄기·번지는 빛·깜박이는 별, 겉에는 홀로그램 광택, 찢어지는 순간 번쩍하며 종이 조각이 터진다.
 * 참고한 모션 라이브러리의 '찢기' 는 유료 코드라 쓰지 않고 직접 만들었다(clip-path 톱니 두 조각 + motion). 보는 사람이 누를 것은 없다(pointer-events 없음). 동작 줄이기에서는 그리지 않는다.
 */
function TicketTear() {
  const t = useT()
  const reduce = useReducedMotion()
  const [done, setDone] = useState(false)
  if (reduce || done) return null
  const face = (
    <div className={styles.face}>
      <div className={styles.stub}><svg aria-hidden viewBox="0 0 24 24"><path fill="#fff" d={STAR} /></svg></div>
      <div className={styles.body}><small>FREE PASS</small><span>Gemini 4 Carbon</span><b>{t('7일 무료권')}</b></div>
    </div>
  )
  // 멈춤 → 확 벌어짐(빠르게 튀어나와 멈칫) → 떨어짐(점점 빨라짐)
  const fall: Transition = { duration: TOTAL, times: [0, RIP, APART, 1], ease: ['linear', [0.2, 0.9, 0.3, 1], [0.55, 0, 0.9, 0.45]] }
  const burst: Transition = { duration: TOTAL, times: [0, RIP, RIP + 0.1, 1], ease: ['linear', [0.1, 0.8, 0.3, 1], [0.5, 0, 0.9, 0.5]] }
  return (
    <motion.div aria-hidden className={styles.tear} initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} transition={{ duration: TOTAL, times: [0, 0.05, 0.82, 1] }} onAnimationComplete={() => setDone(true)}>
      <div className={styles.rays} />
      <div className={styles.glow} />
      <motion.div className={styles.shadow} animate={{ opacity: [0, 1, 1, 0], scale: [0.4, 1, 1, 1.3] }} transition={{ duration: TOTAL, times: [0, LANDED, RIP, APART] }} />
      <motion.div className={styles.ticket} initial={{ scale: 0.15, rotateY: 540, rotateX: 28, y: '60%' }}
        animate={{ scale: [0.15, 1.08, 1, 1, 1], rotateY: [540, 0, -16, 16, 0], rotateX: [28, 0, 9, -7, 0], y: ['60%', '0%', '-3%', '2%', '0%'], rotate: [0, 0, -3, 3, -2, 0] }}
        transition={{ default: { duration: TOTAL, times: [0, LANDED, 0.36, 0.48, TUG], ease: [SPIN, 'easeInOut', 'easeInOut', 'easeInOut'] }, rotate: { duration: TOTAL, times: [0, TUG, TUG + 0.015, TUG + 0.03, TUG + 0.045, RIP] } }}>
        <div className={styles.back}><svg aria-hidden viewBox="0 0 24 24"><path fill="#fff" d={STAR} /></svg></div>
        <motion.div className={styles.half} style={{ clipPath: STUB }} animate={{ x: ['0%', '0%', '-12%', '-46%'], y: ['0%', '0%', '3%', '150%'], rotate: [0, 0, -10, -48], rotateY: [0, 0, -30, -72], rotateX: [0, 0, 8, 42] }} transition={fall}>{face}</motion.div>
        <motion.div className={styles.half} style={{ clipPath: BODY }} animate={{ x: ['0%', '0%', '6%', '24%'], y: ['0%', '0%', '-2%', '140%'], rotate: [0, 0, 5, 22], rotateY: [0, 0, 20, 52], rotateX: [0, 0, -6, -32] }} transition={fall}>{face}</motion.div>
      </motion.div>
      {SPARKS.map((s, i) => <svg key={i} className={styles.spark} viewBox="0 0 24 24" width={s.size} height={s.size} style={{ left: `${s.left}%`, top: `${s.top}%`, animationDelay: `${s.delay}s` }}><path d={STAR} /></svg>)}
      {BITS.map((b, i) => <motion.span key={i} className={styles.bit} style={{ width: b.w, height: b.h, background: b.color }}
        animate={{ x: [0, 0, b.dx, b.dx * 1.2], y: [0, 0, b.dy, b.dy + b.drop], rotate: [0, 0, b.spin * 0.4, b.spin], rotateX: [0, 0, b.spin * 0.5, b.spin * 1.4], opacity: [0, 0, 1, 0] }} transition={burst} />)}
      <motion.div className={styles.flash} initial={{ opacity: 0, scale: 0.2 }} animate={{ opacity: [0, 0, 1, 0], scale: [0.2, 0.2, 1, 1.5] }} transition={{ duration: TOTAL, times: [0, RIP - 0.01, RIP + 0.015, RIP + 0.11] }} />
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
