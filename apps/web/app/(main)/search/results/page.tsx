import { Suspense } from 'react'
import { Page } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { homeCatalog, periodData, shuffledCards } from '@/lib/home'
import { availableDiscoveryGroups } from '@/lib/discovery-filters'
import { getT } from '@/lib/i18n/server'
import { SearchScreen } from '../screen'
import styles from '../search.module.css'

export async function generateMetadata() { const t = await getT(); return { title: t('검색 결과') } }

export default async function SearchResultsPage() {
  const user = await currentUser()
  // 12/29 로그인 전에도 탐색과 같은 목록(homeCatalog 가 로그인 전에 보일 것만 준다).
  const { items } = await homeCatalog(user?.id ?? null)
  return <Page immersive wide light className={styles.page}><Suspense><SearchScreen isResults groups={availableDiscoveryGroups(items, !user?.adultVerifiedAt)} filterCatalog={items} initialPage={{ items: shuffledCards(items), nextCursor: null }} periods={await periodData(user?.id ?? null, items)} /></Suspense></Page>
}
