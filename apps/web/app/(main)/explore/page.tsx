import { Suspense } from 'react'
import { currentUser } from '@/lib/auth'
import { homeCatalog, periodData } from '@/lib/home'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { accountProfile } from '@/lib/account-profile'
import { availableDiscoveryGroups } from '@/lib/discovery-filters'
import { Page } from '@/components/ui'
import { ChatSide } from '@/components/chat-side'
import { getT } from '@/lib/i18n/server'
import { SearchScreen } from '../search/screen'
import { HomeHeader } from '../home/home-chrome'
import styles from '../search/search.module.css'

export async function generateMetadata() { const t = await getT(); return { title: t('탐색') } }

export default async function Explore() {
  const user = await currentUser()
  // 11/12 사용자: 로그인 전에도 탐색할 수 있다(성인 표지는 흐림).
  // 11/22 사용자: 처음 목록은 Rank(대화량 순) — 화면도 같은 정렬 키로 받아 다시 부르지 않는다.
  const [{ items }, unveil, profile] = await Promise.all([
    homeCatalog(user?.id ?? null, { sort: 'ranking' }), homeUnveilEnabled(user?.id ?? null), user ? accountProfile(user) : null,
  ])
  const periods = await periodData(user?.id ?? null, items)
  const groups = availableDiscoveryGroups(items, !user?.adultVerifiedAt)
  // 12/16 사용자: 탐색도 홈과 똑같이(PC) — 왼쪽 사이드바(주요 메뉴·채팅 목록), 위 헤더에 검색창·오른쪽 도구.
  return <Page immersive wide light className={styles.page}>
    <ChatSide userId={user?.id} active="/explore" />
    {/* 12/29 사용자: 휴대폰·로그인 전도 홈과 똑같은 헤더. */}
    <HomeHeader signedIn={!!user} unveil={unveil} profile={profile} />
    <Suspense><SearchScreen isResults resultsPath="/explore" groups={groups} filterCatalog={items} initialPage={{ items, nextCursor: null }} initialKey="sort=ranking" periods={periods} /></Suspense>
  </Page>
}
