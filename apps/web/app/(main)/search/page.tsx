import { Suspense } from 'react'
import { Page } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { SearchScreen } from './screen'
import { redirect } from 'next/navigation'
import styles from './search.module.css'
export async function generateMetadata() { const t = await getT(); return { title: t('검색') } }
export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // 12/29 탐색이 로그인 전에도 열려 있으니(11/12) 검색도 같다 — 전에는 말없이 홈으로 돌려보냈다.
  const incoming = await searchParams
  const params = new URLSearchParams()
  for (const key of ['q', 'tag', 'genre', 'relation']) {
    const values = incoming[key]
    for (const value of typeof values === 'string' ? [values] : values ?? []) if (value.trim()) params.append(key, value)
  }
  if (params.size) redirect(`/search/results?${params}`)
  return <Page immersive wide light className={styles.page}><Suspense><SearchScreen /></Suspense></Page>
}
