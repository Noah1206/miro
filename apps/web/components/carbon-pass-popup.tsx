'use client'
import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'
import { Button, ButtonLink } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { duration } from '@/lib/motion/tokens'
import { lockScroll } from '@/lib/scroll-lock'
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

const STAR = 'M12 0c1 7 4 10 12 12-8 2-11 5-12 12-1-7-4-10-12-12 8-2 11-5 12-12z'
/** 스프링 값 — 참고한 MIT 모션 모음의 프리셋(통통·탁·부드럽게)을 따랐다. */
const BOUNCY: Transition = { type: 'spring', stiffness: 300, damping: 17, mass: 1 }
const SNAPPY: Transition = { type: 'spring', stiffness: 420, damping: 15, mass: 0.8 }
const DROP: Transition = { duration: 0.6, ease: [0.55, 0, 0.9, 0.45] }
/** 때(ms): 내려앉아 기울어진 채 멈춤 → 탁 찢어져 벌어짐 → 떨어지며 사라짐 → 끝. */
const RIP_AT = 1300, DROP_AT = 1800, END_AT = 2500
type Phase = 'in' | 'rip' | 'drop'

/**
 * 12/28 사용자: 게시하는 순간, 팝업 안에서 무료권이 찢어지는 연출 — 그림 위에 무료권 한 장이 떴다가 절취선을 따라 두 조각으로 찢어져 떨어지고 그림(제목·캐릭터)이 드러난다.
 * 12/29 사용자: 3D 로, 깔끔하되 효과는 확실하게(빛줄기·번쩍임·종이 조각은 뺐다) — 두께가 있는 무료권이 뒷면에서 뒤집히며 스프링으로 내려앉아 기울어진 채 멈추고, 광택이 한 번 스친 뒤,
 * 절취선을 축으로 탁 꺾여 찢어지며 고리 하나가 퍼진다. 조각은 떨어지며 사라진다.
 * 같은 날: 팝업 위가 아니라 팝업보다 먼저 — 어두워진 화면 가운데에서 다 끝난 뒤(onDone) 팝업이 뜬다. 누르면 건너뛴다. 동작 줄이기에서는 부르지 않는다(CarbonPassPopup).
 */
function TicketTear({ onDone }: { onDone: () => void }) {
  const t = useT()
  const [phase, setPhase] = useState<Phase>('in')
  useEffect(() => {
    const timers = [setTimeout(() => setPhase('rip'), RIP_AT), setTimeout(() => setPhase('drop'), DROP_AT), setTimeout(onDone, END_AT)]
    const unlock = lockScroll()
    return () => { timers.forEach(clearTimeout); unlock() }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 한 번만 건다(끝 신호 함수는 그릴 때마다 새로 만들어진다).
  }, [])
  const star = <svg aria-hidden viewBox="0 0 24 24"><path fill="#fff" d={STAR} /></svg>
  const face = (
    <div className={styles.face}>
      <div className={styles.stub}>{star}</div>
      <div className={styles.body}><small>FREE PASS</small><span>Gemini 4 Carbon</span><b>{t('7일 무료권')}</b></div>
    </div>
  )
  const torn = phase !== 'in', gone = phase === 'drop'
  return (
    <motion.div aria-hidden className={styles.tear} onClick={onDone} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: duration.fast }}>
      <motion.div className={styles.shadow} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: torn ? 0 : 1, scale: torn ? 1.2 : 1 }} transition={torn ? { duration: 0.2 } : BOUNCY} />
      {/* 뒷면에서 반 바퀴 뒤집히며 내려앉아 살짝 기운 채 멈춘다 → 찢어질 때 정면으로 */}
      <motion.div className={styles.ticket} initial={{ scale: 0.55, rotateY: -180, rotateX: 24, y: '34%', opacity: 0 }}
        animate={torn ? { scale: 1, rotateY: 0, rotateX: 0, y: '0%', opacity: 1 } : { scale: 1, rotateY: -14, rotateX: 10, y: '0%', opacity: 1 }}
        transition={torn ? SNAPPY : { ...BOUNCY, opacity: { duration: 0.15 } }}>
        <motion.div className={styles.edge} animate={{ opacity: torn ? 0 : 1 }} transition={{ duration: 0.08 }} />
        <div className={styles.back}>{star}</div>
        {/* 절취선(31%)을 축으로 탁 꺾여 벌어졌다가(스프링이 한 번 튄다) 떨어진다 */}
        <motion.div className={styles.half} style={{ clipPath: STUB }}
          animate={gone ? { x: '-34%', y: '150%', rotate: -42, rotateY: -60, opacity: 0 } : torn ? { x: '-9%', y: '2%', rotate: -7, rotateY: -42, opacity: 1 } : { x: '0%', y: '0%', rotate: 0, rotateY: 0, opacity: 1 }}
          transition={gone ? DROP : SNAPPY}>{face}</motion.div>
        <motion.div className={styles.half} style={{ clipPath: BODY }}
          animate={gone ? { x: '18%', y: '140%', rotate: 16, rotateY: 30, opacity: 0 } : torn ? { x: '5%', y: '-1%', rotate: 3, rotateY: 12, opacity: 1 } : { x: '0%', y: '0%', rotate: 0, rotateY: 0, opacity: 1 }}
          transition={gone ? { ...DROP, delay: 0.05 } : SNAPPY}>{face}</motion.div>
      </motion.div>
      {torn && <motion.span className={styles.ring} initial={{ scale: 0.25, opacity: 0.95 }} animate={{ scale: 2.1, opacity: 0 }} transition={{ duration: 0.6, ease: [0.16, 0.8, 0.3, 1] }} />}
    </motion.div>
  )
}

/**
 * 12/28 사용자: 작품을 공개해 Carbon 7일 무료권을 받으면 토스트 대신 팝업으로 알린다 — 홈 이벤트 팝업과 같은 틀(그림 + 버튼 두 줄).
 * 공개를 마치면 폼이 다른 화면으로 넘어가므로 화면 묶음의 틀((main)/layout)에 걸어 두고 신호를 기다린다. 그림을 다 받은 뒤에 띄운다.
 */
export function CarbonPassPopup() {
  const t = useT()
  const reduce = useReducedMotion()
  /** tear = 무료권이 찢어지는 중(팝업은 아직), open = 팝업 */
  const [stage, setStage] = useState<'idle' | 'tear' | 'open'>('idle')
  useEffect(() => {
    const show = () => {
      const art = new Image()
      art.onload = art.onerror = () => setStage(reduce ? 'open' : 'tear')
      art.src = matchMedia(WIDE).matches ? ART_WIDE : ART
    }
    window.addEventListener(CARBON_PASS_EVENT, show)
    return () => window.removeEventListener(CARBON_PASS_EVENT, show)
  }, [reduce])
  const close = () => setStage('idle')
  return (<>
    {/* 12/29 사용자: 먼저 찢어지고 사라진 다음에 팝업 — 연출의 어두운 배경이 걷히는 동안 팝업 배경이 같은 빠르기로 어두워져 이어진다. */}
    <AnimatePresence>{stage === 'tear' && <TicketTear key="tear" onDone={() => setStage('open')} />}</AnimatePresence>
    <PopupFrame pop open={stage === 'open'} onClose={close} label={t('작품 공개 완료! Carbon 7일 무료')} art={ART} artWide={ART_WIDE}>
      <ButtonLink href="/" variant="primary" full onClick={close}>{t('대화하러 가기')}{POPUP_ARROW}</ButtonLink>
      <Button full onClick={close}>{t('닫기')}</Button>
    </PopupFrame>
  </>)
}
