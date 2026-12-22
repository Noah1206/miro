import { getT } from '@/lib/i18n/server'
import { Page, PageHeader } from '@/components/ui'
import { SiteChrome } from '../home/home-chrome'
import { listStories } from '@/lib/stories/repo'
import { StoryCard } from './story-card'

export const dynamic = 'force-dynamic'

/** 오리지널 스토리 목록 — 여러 인물·사건·결말이 있는 미로 오리지널 작품. */
export default async function Stories() {
  const t = await getT()
  const list = await listStories()
  return (
    <Page wide style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-5))' }}>
      {/* 12/22 헤더가 있는 화면 — 홈과 같은 PC 머리(진행 화면 stories/play 는 헤더 없는 화면이라 묶음 틀 대신 여기에). */}
      <SiteChrome />
      <PageHeader back="/home" title={t('미로 오리지널')} lead={t('사건을 따라가고, 함께할 사람과 관계의 이름을 직접 정하는 이야기.')} />
      {list.length === 0
        ? <p className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('아직 공개된 작품이 없어요.')}</p>
        : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 'var(--space-4)' }}>
            {list.map(s => <StoryCard key={s.slug} s={s} />)}
          </div>}
    </Page>
  )
}
