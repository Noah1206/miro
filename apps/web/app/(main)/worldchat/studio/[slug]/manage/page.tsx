import { notFound, redirect } from 'next/navigation'
import { getT } from '@/lib/i18n/server'
import { Page, PageHeader } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { testBundles, worldVersions } from '@/lib/worldchat/studio'
import { worldPool } from '@/lib/worldchat/participants'
import { ManageClient } from './manage-client'

export const dynamic = 'force-dynamic'

/** 월드 관리 — 버전 기록·되돌리기, 제작자 배치 인원. */
export default async function Manage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const user = await currentUser()
  if (!user) redirect('/login')
  const [versions, pool, data] = await Promise.all([worldVersions(user.id, slug), worldPool(user.id, slug), testBundles(user.id, slug)])
  if (!versions || !pool || !data) notFound()
  const t = await getT()
  return (
    <Page wide light style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-5))' }}>
      <PageHeader back="/worldchat/studio" title={t('관리: {slug}', { slug })} />
      <ManageClient slug={slug} versions={versions} pool={pool} pickKinds={data.roles.filter(r => r.kind !== 'player').map(r => ({ kind: r.kind, label: r.label }))} />
    </Page>
  )
}
