import { redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { listSessions } from '@/lib/ops/archive'
import { Page } from '@/components/ui'
import { ArchiveList } from './list'
import { measured } from '@/lib/observe'
import { getT } from '@/lib/i18n/server'
import { DesktopChrome } from '../home/home-chrome'
import styles from './list.module.css'

export default async function ArchivePage({ searchParams }: { searchParams: Promise<{ deleted?: string; channel?:string }> }) {
  const user = await currentUser()
  if (!user) redirect('/login')
  const { deleted,channel:requestedChannel } = await searchParams
  void requestedChannel   // 12/12 사용자: 대화 탭에서 DM 을 뺐다 — 예전 주소(?channel=dm)로 와도 캐릭터챗 목록
  const channel = 'chat' as const
  const t = await getT()
  // 진행 중과 보관됨을 나누지 않는다 — 한 목록에서 진행 중이 위에 온다.
  const page = await measured('nav.archive_data', () => listSessions(user.id,{channel}))
  return (
    <Page wide className={styles.page}>
      {/* 12/16 사용자: 대화 탭도 홈과 똑같은 PC 머리 — 사이드바엔 주요 메뉴만(이 화면 본문이 곧 채팅 목록이라 같은 목록을 또 두지 않는다). */}
      <DesktopChrome user={user} sideActive="/archive" list={false} />
      {deleted && <p role="status" className="t-caption" style={{ marginBottom: 12 }}>{t('역할극을 삭제했습니다.')}</p>}
      <ArchiveList key={channel} initialPage={page} channel={channel} />
    </Page>
  )
}
