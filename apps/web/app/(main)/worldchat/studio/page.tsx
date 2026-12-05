import { redirect } from 'next/navigation'
import { getT } from '@/lib/i18n/server'
import { Page, PageHeader } from '@/components/ui'
import { currentUser } from '@/lib/auth'
import { myWorlds } from '@/lib/worldchat/studio'
import { StudioClient } from './studio-client'

export const dynamic = 'force-dynamic'

/** 월드챗 제작소 — 템플릿 받기 → 폴더 채우기 → 올리기(자동 검사) → 테스트 → 공개. */
export default async function Studio() {
  const user = await currentUser()
  if (!user) redirect('/login')
  const [t, worlds] = await Promise.all([getT(), myWorlds(user.id)])
  return (
    <Page wide light style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-5))' }}>
      <PageHeader back="/worldchat" title={t('월드 제작소')} lead={t('템플릿 폴더를 받아 채운 뒤 폴더째 올리면 자동으로 검사해요. 통과한 월드는 AI 비용 없이 테스트하고 공개할 수 있어요.')} />
      <StudioClient worlds={worlds} />
    </Page>
  )
}
