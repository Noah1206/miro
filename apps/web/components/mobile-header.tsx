'use client'
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { LogoMark, TransitionLink } from '@/components/ui'
import { ThemeSwitch } from '@/components/theme-toggle'
import { HeaderMenu } from '@/components/header-menu'
import { CarbonPassTicket } from '@/components/carbon-pass-ticket'
import { useT } from '@/lib/i18n/client'

/** 헤더를 스스로 고정해 둔 장면 화면(채팅·문자·만들기·작품 상세·스토리 플레이) — 여기는 건드리지 않는다(nav.tsx 와 같은 목록). */
const SCENE = /^\/create(?:\/|$)|^\/(chat|messages|live|call)\/|^\/character\/[^/]+$|^\/stories\/play\//

/**
 * 11/27 사용자: 휴대폰에서 헤더는 늘 위에 고정. 화면에 헤더가 있으면 그 헤더를 고정하고, 없으면 이 공통 헤더(로고·라이트/다크 스위치·3선 메뉴)를 넣는다.
 * 12/22 사용자: 홈 헤더처럼 돋보기를 빼고, 잔액 대신 라이트/다크 스위치(잔액은 3선 메뉴에). 12/29 사용자: 돋보기는 다시 넣는다(휴대폰 헤더에도 검색).
 * 흐름 안에 sticky 로 두어 헤더 높이만큼 본문이 자연히 내려간다. 컴퓨터(768px 이상)에서는 아무것도 하지 않는다(globals.css 가 숨긴다).
 * ponytail: 화면이 그려진 뒤 DOM 에서 header 를 찾는다(바로 + 0.6초 뒤 한 번 더). 늦게 뜨는 화면이 많아지면 화면마다 명시하게 바꾼다.
 */
export function MobileHeader({ signedIn }: { signedIn: boolean }) {
  const t = useT()
  const pathname = usePathname()
  const self = useRef<HTMLDivElement>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    setMissing(false)
    if (SCENE.test(pathname) || !matchMedia('(max-width: 767px)').matches) return
    const check = () => {
      // 12/22 보이는 헤더만 센다 — PC 전용 머리(오른쪽 도구, 휴대폰에선 display:none)가 먼저 잡혀, 화면의 진짜 헤더를 고정하지 못하고 헤더가 없는 화면에 공통 헤더도 넣지 못했다.
      const header = Array.from(self.current?.parentElement?.querySelectorAll<HTMLElement>('header:not([data-mobile-header])') ?? []).find(h => getComputedStyle(h).display !== 'none')
      if (!header) { setMissing(true); return }
      setMissing(false)
      if (getComputedStyle(header).position === 'static') Object.assign(header.style, { position: 'sticky', top: '0', zIndex: '20', background: 'var(--color-bg)' })
    }
    check()
    const id = setTimeout(check, 600)
    return () => clearTimeout(id)
  }, [pathname])
  return (
    <div ref={self} className="mobile-header-slot">
      {missing && <header data-mobile-header className="mobile-header">
        <TransitionLink href="/" aria-label={t('홈')} style={{ display: 'flex', alignItems: 'center' }}><LogoMark size={32} /></TransitionLink>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto' }}>
          <CarbonPassTicket />
          <ThemeSwitch />
          <TransitionLink href="/explore" aria-label={t('검색')} className="hit" style={{ display: 'grid', placeItems: 'center', width: 30, height: 32, color: 'var(--color-icon)' }}>
            <svg aria-hidden width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></svg>
          </TransitionLink>
          <HeaderMenu signedIn={signedIn} />
        </div>
      </header>}
    </div>
  )
}
