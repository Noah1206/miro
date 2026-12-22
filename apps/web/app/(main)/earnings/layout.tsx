import { SiteChrome } from '@/app/(main)/home/home-chrome'

/** 12/22 헤더가 있는 화면 — 홈과 같은 PC 머리(home-chrome 의 SiteChrome). */
export default function L({ children }: { children: React.ReactNode }) { return <SiteChrome active="/my/characters">{children}</SiteChrome> }
