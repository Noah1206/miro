import { currentUser } from '@/lib/auth'
import { DesktopChrome } from '../../home/home-chrome'

/** 12/16 사용자: 만들기 탭(음성)의 PC 머리도 로딩 화면 바깥 틀에 — 내용이 오는 동안에도 같은 머리(my/characters/(list)/layout 과 같은 이유). */
export default async function VoicesLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  return <>{user && <DesktopChrome user={user} sideActive="/my/characters" />}{children}</>
}
