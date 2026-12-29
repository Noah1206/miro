'use client'
import { usePathname } from 'next/navigation'

/** 제 머리가 있는 장면 화면(채팅·문자·만들기·작품 수정·작품 상세·스토리 플레이)과, 홈 헤더를 화면 안에 직접 그리는 홈·탐색 — 여기는 넣지 않는다. */
const OWN = /^\/$|^\/explore$|^\/create(?:\/|$)|^\/(chat|messages|live|call)\/|^\/character\/[^/]+$|^\/stories\/play\/|^\/my\/characters\/[^/]+\/edit/

/**
 * 12/29 사용자: 휴대폰은 모든 화면의 맨 위가 홈과 똑같은 헤더(로고 · 다크 모드 · 검색 · 19 · 프로필 · ≡). children = 서버가 그린 HomeHeader.
 * 화면이 가진 제목·뒤로 줄은 그 아래에 그대로 두고 고정하지 않는다(globals.css). PC 에서는 숨긴다 — PC 도구는 home-chrome 의 SiteChrome 이 그린다.
 * 예전(11/27): 헤더가 없는 화면에만 간단한 공통 헤더를 넣고, 있는 화면은 그 헤더를 고정했다.
 */
export function MobileHeader({ children }: { children: React.ReactNode }) {
  return OWN.test(usePathname()) ? null : <div className="mobile-header-slot">{children}</div>
}
