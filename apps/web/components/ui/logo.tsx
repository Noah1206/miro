'use client'
import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ease, tween } from '@/lib/motion/tokens'

/** MIRO 03 심볼. 흰색 기본·라벤더 포인트, 원본은 docs/brand/logo-symbol.svg. */
export function LogoMark({ size = 28, label = 'MIRO' }: { size?: number; label?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/logo-mark.svg" alt={label} width={size} height={size} style={{ width: size, height: size, display: 'block' }} />
}

/** 12/12 사용자: 프로필 사진이 없을 때의 기본 그림 — 로고 대신 사람 모양(머리·어깨). 12/22 사용자: 작은 아이콘이 가운데 떠 있던 것을, 원을 꽉 채우고 어깨가 아래로 잘리는 옅은 실루엣으로(크기는 감싼 원을 따른다). */
export function PersonMark() {
  return <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 24 24" fill="currentColor" style={{ display: 'block', borderRadius: '50%', color: 'color-mix(in srgb, var(--color-text-tertiary) 45%, transparent)' }}><circle cx="12" cy="9.6" r="4.3" /><path d="M12 15.6c-5.2 0-8.6 3.1-8.6 7.4V25h17.2v-2c0-4.3-3.4-7.4-8.6-7.4Z" /></svg>
}

type Phase = 'hidden' | 'join' | 'open'

/**
 * Launch sequence (DESIGN §22): 검은 화면 → 왼쪽 조각은 왼쪽에서, 오른쪽 조각은 오른쪽에서 → 가운데에서 만나 하나 → 이름이 뜨며 세계가 열림.
 * 두 단계는 차례로 일어나야 한다 — 한 번에 두 variant 를 주면 마지막 값이 이겨서 '만나는' 순간이 사라진다.
 * 마크는 SVG의 좌우 곡면 두 층(logo-m · logo-s)이다. reduce-motion 이면 마지막 프레임만.
 */
export function LogoIntro({ onDone, size = 156 }: { onDone?: () => void; size?: number }) {
  const reduce = useReducedMotion()
  const [phase, setPhase] = useState<Phase>(reduce ? 'open' : 'hidden')

  useEffect(() => {
    if (reduce) { onDone?.(); return }
    setPhase('join')                                   // 마운트 직후: 양쪽에서 들어와 만난다
    const t = setTimeout(() => setPhase('open'), 1000) // 만난 채로 잠시 머문 뒤 이름이 뜬다
    return () => clearTimeout(t)
    // onDone 은 이름이 뜬 뒤 한 번만 (onAnimationComplete)
  }, [reduce])                                          // eslint-disable-line react-hooks/exhaustive-deps

  const piece = (dir: -1 | 1) => ({
    hidden: { opacity: 0, x: dir * size * 0.5 },
    join: { opacity: 1, x: 0, transition: { duration: 0.72, ease: ease.enter } },
    open: { opacity: 1, x: 0 },
  })
  const layer = (file: string): React.CSSProperties => ({ position: 'absolute', inset: 0, backgroundImage: `url(${file})`, backgroundSize: '100% 100%' })

  return (
    <motion.div role="img" aria-label="MIRO" initial={reduce ? false : 'hidden'} animate={phase}
      onAnimationComplete={(d) => { if (d === 'open') onDone?.() }}
      style={{ position: 'relative', width: size, height: size }}>
      <motion.div aria-hidden variants={piece(-1)} style={layer('/logo-m.png')} />
      <motion.div aria-hidden variants={piece(1)} style={layer('/logo-s.png')} />
      <motion.span aria-hidden className="t-micro"
        variants={{ hidden: { opacity: 0 }, join: { opacity: 0 }, open: { opacity: 1, transition: { ...tween.enter, delay: 0.3 } } }}
        style={{ position: 'absolute', top: '100%', left: 0, right: 0, textAlign: 'center', marginTop: 14, letterSpacing: '0.34em', color: 'var(--color-text-secondary)' }}>MIRO</motion.span>
    </motion.div>
  )
}
