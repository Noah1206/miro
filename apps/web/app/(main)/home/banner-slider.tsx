'use client'
import { useEffect, useRef, useState } from 'react'
import type { HomeCard } from '@/lib/home'
import { TransitionLink } from '@/components/ui'
import { characterImageSources } from '@/components/character-visual'
import { cardBlurb } from '@/components/character-card'
import { coverTitle } from '@/lib/editorial/cover-title'
import { useT } from '@/lib/i18n/client'
import styles from './banner-slider.module.css'

/**
 * 11/27 사용자: 홈 배너가 3초마다 옆으로 자동으로 넘어간다 — 첫 장은 이벤트 배너, 그 뒤는 인기 작품.
 * 가운데 배너 양옆으로 이전·다음 배너가 어둡게 걸쳐 보인다(레퍼런스). 끝없이 돌도록 앞뒤에 복제 한 장씩 두고, 복제에 닿으면 소리 없이 진짜 자리로 옮긴다.
 * 가로 스크롤 스냅이라 손으로도 넘길 수 있고, 만지는 동안과 화면 밖에서는 멈춘다.
 * 12/17 사용자(반응형·인터랙티브): 창·사이드바 폭이 바뀌면 지금 배너를 다시 가운데로, PC 는 마우스로 끌어 넘기고(40px 넘게 끌면 한 장) 올려 두면 자동 넘김을 멈춘다.
 */
export type EventBanner = { href: string; src: string; label: string }
/**
 * 12/17 사용자(레퍼런스 배너처럼): 작품 배너를 글자 얹기 대신 그림 한 장으로 — 제목·한 줄 소개·해시태그가 그림 안에(Gemini 이미지 생성).
 * public/banners/<이름>-wide.webp(PC 2.8:1) · -mobile.webp(휴대폰 16:9). 여기 없는 작품은 예전 모양(흐린 표지 + 제목 글자).
 */
const WORK_BANNERS: Record<string, string> = {
  'official-m-frustrated-madam': 'frustrated-madam',
  'official-m-crush-roommate': 'crush-roommate',
  'official-m-oracle-mail': 'oracle-mail',
  'official-m-baby-contract': 'baby-contract',
  'official-m-mother-daughter': 'mother-daughter',
  'official-m-moon-app': 'moon-app',
  'official-m-bully-bj': 'bully-bj',
  'official-m-wall-friend': 'wall-friend',
}
export function BannerSlider({ works, events }: { works: HomeCard[]; events: EventBanner[] }) {
  const t = useT()
  const box = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const go = useRef((_: number) => {})
  const [cur, setCur] = useState(1)
  const n = works.length + events.length
  useEffect(() => {
    const el = track.current, wrap = box.current
    if (!el || !wrap || n < 2) return
    const slides = Array.from(el.children) as HTMLElement[]   // [복제(마지막), 진짜 n장, 복제(첫 장)]
    const left = (i: number) => slides[i]!.offsetLeft - (el.clientWidth - slides[i]!.offsetWidth) / 2
    const nearest = () => slides.reduce((best, s, i) => Math.abs(left(i) - el.scrollLeft) < Math.abs(left(best) - el.scrollLeft) ? i : best, 0)
    const clamp = (i: number) => Math.max(0, Math.min(n + 1, i))
    let active = 1
    const mark = (i: number) => { active = i; slides.forEach((s, k) => s.toggleAttribute('data-active', k === i)); setCur(i === 0 ? n : i === n + 1 ? 1 : i) }
    const jump = (i: number) => { el.style.scrollBehavior = 'auto'; el.scrollLeft = left(i); el.style.scrollBehavior = ''; mark(i) }
    const slideTo = (i: number) => el.scrollTo({ left: left(clamp(i)), behavior: 'smooth' })
    jump(1)
    go.current = d => slideTo(active + d)
    let held = false, hover = false, free = false, swallow = false, settle: ReturnType<typeof setTimeout> | undefined
    let drag: { x: number; left: number; from: number; dx: number } | null = null
    const onScroll = () => {
      mark(nearest())
      clearTimeout(settle)
      settle = setTimeout(() => {
        if (free && !drag) { free = false; el.style.scrollSnapType = '' }
        const i = nearest(); if (i === 0) jump(n); else if (i === n + 1) jump(1)
      }, 140)
    }
    // 창·사이드바 폭이 바뀌면 픽셀 위치가 어긋나 한쪽으로 쏠린다 — 지금 배너를 다시 가운데로.
    const resize = new ResizeObserver(() => jump(active))
    resize.observe(el)
    // 마우스 끌기(터치는 브라우저 스크롤 그대로): 끄는 동안 스냅을 끄고, 놓으면 끈 방향으로 한 장.
    const down = (e: PointerEvent) => {
      held = true
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      drag = { x: e.clientX, left: el.scrollLeft, from: active, dx: 0 }
      free = true; el.style.scrollSnapType = 'none'; el.style.scrollBehavior = 'auto'
    }
    const move = (e: PointerEvent) => {
      if (!drag) return
      drag.dx = e.clientX - drag.x
      if (Math.abs(drag.dx) > 5) el.toggleAttribute('data-dragging', true)
      el.scrollLeft = drag.left - drag.dx
    }
    const up = () => {
      held = false
      if (!drag) return
      const { dx, from } = drag
      drag = null; el.style.scrollBehavior = ''; el.removeAttribute('data-dragging')
      swallow = Math.abs(dx) > 5
      slideTo(Math.abs(dx) > 40 ? from - Math.sign(dx) : from)
    }
    const click = (e: MouseEvent) => { if (swallow) { e.preventDefault(); e.stopPropagation(); swallow = false } }
    const noDrag = (e: DragEvent) => e.preventDefault()
    const enter = () => { hover = true }, leave = () => { hover = false }
    el.addEventListener('scroll', onScroll, { passive: true }); el.addEventListener('pointerdown', down); el.addEventListener('click', click, true); el.addEventListener('dragstart', noDrag)
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
    wrap.addEventListener('mouseenter', enter); wrap.addEventListener('mouseleave', leave)
    const auto = matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined
      : setInterval(() => { if (!held && !hover && !document.hidden) slideTo(active + 1) }, 3000)
    return () => {
      clearInterval(auto); clearTimeout(settle); resize.disconnect()
      el.removeEventListener('scroll', onScroll); el.removeEventListener('pointerdown', down); el.removeEventListener('click', click, true); el.removeEventListener('dragstart', noDrag)
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      wrap.removeEventListener('mouseenter', enter); wrap.removeEventListener('mouseleave', leave)
    }
  }, [n])
  // 12/17 사용자(레퍼런스): 휴대폰 틀(358:190)에서도 그림 전체가 보이게 — 가로 그림을 틀 안에 다 넣고 남는 위아래는 같은 그림을 흐리게 깐다(PC 는 꽉 채움).
  const event = (e: EventBanner, key: string, clone = false) => (
    <TransitionLink key={key} href={e.href} aria-label={e.label} aria-hidden={clone || undefined} tabIndex={clone ? -1 : undefined} className={styles.slide}>
      <span className={styles.eventPicture}>
        <span aria-hidden className={styles.eventBackdrop} style={{ backgroundImage: `url(${JSON.stringify(e.src)})` }} />
        <img src={e.src} alt="" width={1800} height={510} draggable={false} className={styles.eventImage} />
      </span>
    </TransitionLink>
  )
  // 11/27 사용자: 작품 배너도 이벤트 배너처럼 한 장의 그림으로 — 표지를 흐리게 깐 배경 + 오른쪽에 표지가 번지듯 이어지고 그 위에 제목.
  const work = (c: HomeCard, key: string, clone = false) => {
    const banner = c.slug ? WORK_BANNERS[c.slug] : undefined
    if (banner) return (
      <TransitionLink key={key} href={`/character/${c.slug}`} aria-label={coverTitle(c)} aria-hidden={clone || undefined} tabIndex={clone ? -1 : undefined} className={styles.slide}>
        <picture className={styles.eventPicture}>
          <source media="(max-width: 767px)" srcSet={`/banners/${banner}-mobile.webp`} />
          <img src={`/banners/${banner}-wide.webp`} alt="" width={1344} height={480} draggable={false} className={styles.workBanner} loading="lazy" decoding="async" />
        </picture>
      </TransitionLink>
    )
    const art = c.images[0] ? characterImageSources(c.images[0], 'detail') : null
    const thumb = c.images[0] ? characterImageSources(c.images[0], 'thumbnail').src : null
    return (
      <TransitionLink key={key} href={`/character/${c.slug ?? c.id}`} aria-hidden={clone || undefined} tabIndex={clone ? -1 : undefined} className={`${styles.slide} ${styles.work}`}>
        {thumb && <span aria-hidden className={styles.backdrop} style={{ backgroundImage: `url(${JSON.stringify(thumb)})` }} />}
        <span aria-hidden className={styles.shade} />
        {art && <img {...art} sizes="(max-width: 767px) 50vw, 600px" alt="" draggable={false} className={styles.art} loading="lazy" decoding="async" />}
        <div className={styles.copy}>
          <p className={styles.title}>{coverTitle(c)}</p>
          <p className={styles.blurb}>{cardBlurb(c)}</p>
        </div>
      </TransitionLink>
    )
  }
  const lastWork = works.at(-1), lastEvent = events.at(-1), first = events[0]
  const arrow = (d: -1 | 1) => (
    <button type="button" aria-label={t(d < 0 ? '이전 배너' : '다음 배너')} className={`${styles.arrow} ${d < 0 ? styles.prev : styles.next}`} onClick={() => go.current(d)}>
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d={d < 0 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} /></svg>
    </button>
  )
  // 12/17 사용자(레퍼런스): PC 는 마우스를 올리면 양옆 걸친 배너 위에 이전·다음 동그라미 버튼, 휴대폰은 오른쪽 아래 '지금 / 전체' 장수.
  return (
    <div ref={box} className={styles.box}>
      <div ref={track} className={styles.track}>
        {n > 1 && (lastWork ? work(lastWork, 'clone-last', true) : lastEvent && event(lastEvent, 'clone-last', true))}
        {events.map(e => event(e, e.src))}
        {works.map(c => work(c, c.id))}
        {n > 1 && (first ? event(first, 'clone-first', true) : works[0] && work(works[0], 'clone-first', true))}
      </div>
      {n > 1 && arrow(-1)}
      {n > 1 && arrow(1)}
      {n > 1 && <span aria-hidden className={styles.count}><b>{cur}</b><i>/</i>{n}</span>}
    </div>
  )
}
