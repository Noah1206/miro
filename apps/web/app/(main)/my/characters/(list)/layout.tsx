import { currentUser } from '@/lib/auth'
import { DesktopChrome } from '../../../home/home-chrome'

/**
 * 12/16 사용자 "로딩될 때 나타나는 헤더는 왜 다른 헤더?": 만들기 탭의 PC 머리(사이드바·바로가기 줄·검색창·오른쪽 도구)를 페이지가 아니라 이 틀에 둔다 —
 * 틀은 로딩 화면(loading.tsx) 바깥이라, 내용이 오는 동안에도 같은 머리가 먼저 보인다. 편집 화면([id])은 이 묶음 밖이라 머리가 붙지 않는다.
 */
export default async function MakeListLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser()
  return <>{user && <DesktopChrome user={user} sideActive="/my/characters" />}{children}</>
}
