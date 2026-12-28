import { SiteChrome } from '@/app/(main)/home/home-chrome'

/** 12/28 공지사항도 헤더가 있는 화면 — 홈과 같은 PC 머리(사이드바). */
export default function L({ children }: { children: React.ReactNode }) { return <SiteChrome>{children}</SiteChrome> }
