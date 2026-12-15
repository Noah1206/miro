import { redirect } from 'next/navigation'
import { desc, eq } from 'drizzle-orm'
import { creatorFollows, db } from '@miro/db'
import { currentUser } from '@/lib/auth'
import { creatorCards } from '@/lib/home'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { getT } from '@/lib/i18n/server'
import { Back, Page } from '@/components/ui'
import { CharacterCard } from '@/components/character-card'
import { DesktopChrome } from '../home/home-chrome'
import styles from '../home/home.module.css'

export async function generateMetadata() { const t = await getT(); return { title: t('팔로우') } }

/**
 * 12/12 사용자: 팔로우한 크리에이터의 작품을 한곳에서 — 홈 바로가기 줄의 '팔로우'. 최신순.
 * 성인 전용 작품은 홈과 같은 규칙(성인 인증 + 19 토글을 켠 사람에게만)으로 보인다.
 * ponytail: 팔로우 30명까지만 읽고 크리에이터마다 한 번씩 질의한다 — 팔로우가 많아지면 한 번의 질의로 묶을 것.
 */
export default async function Following() {
  const user = await currentUser()
  if (!user) redirect('/home?login=1&next=/following')
  const t = await getT()
  const [follows, adultOn] = await Promise.all([
    db.select({ key: creatorFollows.creatorKey }).from(creatorFollows).where(eq(creatorFollows.followerId, user.id)).orderBy(desc(creatorFollows.createdAt)).limit(30),
    homeUnveilEnabled(user.id),
  ])
  const lists = await Promise.all(follows.map(f => creatorCards(f.key, user.id)))
  const seen = new Set<string>()
  const cards = lists.flat().filter(c => (adultOn || !c.adultOnly) && !seen.has(c.id) && seen.add(c.id))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  return (
    <Page wide>
      {/* 12/16 사용자: 홈·탐색과 똑같이(PC) — 왼쪽 사이드바, 위 헤더에 바로가기 줄('팔로우' 진하게)·검색창·오른쪽 도구. 휴대폰은 그대로. */}
      <DesktopChrome user={user} subnavActive="following" />
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 'var(--space-2) var(--gutter)' }}><Back href="/home" /><h1 className="t-title-2" style={{ margin: 0 }}>{t('팔로우')}</h1></header>
      {cards.length === 0
        ? <p className="empty-state" style={{ padding: 'var(--space-7) var(--gutter)' }}>{follows.length === 0 ? t('아직 팔로우한 크리에이터가 없어요. 작품을 만든 사람의 프로필에서 팔로우하면 그 사람의 작품이 여기에 모여요.') : t('팔로우한 크리에이터가 공개한 작품이 아직 없어요.')}</p>
        : <div className={`${styles.grid} ${styles.homeGrid}`} style={{ padding: '0 var(--gutter)' }}>{cards.map(c => <CharacterCard key={c.id} c={c} />)}</div>}
    </Page>
  )
}
