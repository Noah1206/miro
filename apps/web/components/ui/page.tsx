'use client'
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { fadeUp, stagger } from '@/lib/motion/tokens'
import { TransitionLink } from './transition-link'
import { canGoBack } from '@/lib/motion/view-transition'
import { msg } from '@/lib/i18n'
import { useT } from '@/lib/i18n/client'

/** Render page content together without entry fades or staggered reveals. wide = 컴퓨터에서 넓게 펴는 하단 탭 화면(globals.css .page--wide). */
/** light = 12/4 라이트 모드 1단계 — 색을 토큰으로 정리한 화면. 라이트에서 뒤집기 대신 진짜 라이트 색을 쓴다(globals.css [data-light]). */
export function Page({ children, immersive, wide, light, className, style }: { children: ReactNode; immersive?: boolean; wide?: boolean; light?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <motion.main id="main" tabIndex={-1} initial={false} animate="show" data-light={light || undefined}
      variants={{ show: { opacity: 1, y: 0 } }}
      className={`page ${immersive ? 'page--immersive' : ''} ${wide ? 'page--wide' : ''} ${className ?? ''}`} style={{ outline: 'none', ...style }}>
      {children}
    </motion.main>
  )
}

/** 뒤로 가기. 화살표 하나, 조용하게. */
export function Back({ href, label = msg('뒤로'), bold, size }: { href: string; label?: string; bold?: boolean; size?: number }) {
  const t = useT()
  // bold = 사진 위에 배경 없이 올리는 굵은 <(11/5 캐릭터 상세)
  return (
    // 11/21 사용자: < 는 무조건 바로 전에 있던 페이지로 — 앱 안에서 들어왔으면 브라우저 뒤로, 주소로 바로 들어온 경우만 href 로.
    <TransitionLink href={href} direction="back" aria-label={t(label)} className="hit back-press"
      onClick={e => { if (canGoBack()) { e.preventDefault(); window.history.back() } }} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: bold ? 'var(--color-text-primary)' : 'var(--color-text-secondary)', fontSize: 'var(--font-caption)', padding: '6px 0', ...(bold ? { filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.35))' } : {}) }}>
      <svg aria-hidden width={size ?? (bold ? 26 : 18)} height={size ?? (bold ? 26 : 18)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={bold ? 2.75 : 1.75} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
    </TransitionLink>
  )
}

/** 줄 단위로 나타난다: 눈썹 → 제목 → 리드. */
export function PageHeader({ eyebrow, title, lead, back, align }: { eyebrow?: string; title: string; lead?: string; back?: string; align?: 'center' }) {
  return (
    <motion.header className="stack" variants={{ hidden: {}, show: { transition: { staggerChildren: stagger.normal } } }}
      style={{ gap: 6, marginBottom: 'var(--space-5)', ...(align === 'center' ? { alignItems: 'center', textAlign: 'center' } : {}) }}>
      {back && <motion.div variants={fadeUp} style={align === 'center' ? { alignSelf: 'flex-start' } : undefined}><Back href={back} /></motion.div>}
      {eyebrow && <motion.p className="t-micro" variants={fadeUp}>{eyebrow}</motion.p>}
      <motion.h1 className="t-title-1" variants={fadeUp}>{title}</motion.h1>
      {lead && <motion.p className="t-body" variants={fadeUp} style={{ color: 'var(--color-text-secondary)' }}>{lead}</motion.p>}
    </motion.header>
  )
}
