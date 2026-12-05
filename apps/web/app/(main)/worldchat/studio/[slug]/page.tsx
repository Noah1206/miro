import { notFound, redirect } from 'next/navigation'
import { getT } from '@/lib/i18n/server'
import { Page, PageHeader } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { testBundles } from '@/lib/worldchat/studio'
import { TestConsole } from './test-console'

export const dynamic = 'force-dynamic'

/** AI 비용 0 테스트 — 제작자 화면이 진짜로 돌고, AI 답변은 제작자가 대신 쓴다. 저장·워든 없음. */
export default async function WorldTest({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const user = await currentUser()
  if (!user) redirect('/login')
  const data = await testBundles(user.id, slug)
  if (!data) notFound()
  const t = await getT()
  return (
    <Page wide light style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-5))' }}>
      <PageHeader back="/worldchat/studio" title={t('테스트: {slug}', { slug })} lead={t('AI 를 부르지 않아요. 채팅을 보내면 AI 대역 칸에 답을 직접 써서 넣어 주세요. 이 테스트 삶은 저장되지 않아요.')} />
      <TestConsole slug={slug} bundles={data.bundles} assets={data.assets} roles={data.roles} actions={data.actions} />
    </Page>
  )
}
