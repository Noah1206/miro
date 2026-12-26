import { redirect } from 'next/navigation'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { characters, db, worlds } from '@miro/db'
import { currentUser } from '@/lib/auth'
import { Page, TransitionLink } from '@/components/ui'
import { CharacterCard, type CardCharacter } from '@/components/character-card'
import { msg } from '@/lib/i18n'
import { getT } from '@/lib/i18n/server'
import styles from '../characters.module.css'
import { MakeTabs } from '../make-tabs'
import { CreatorNotice } from '../creator-notice'

type Filter = 'all' | 'public' | 'private' | 'draft'
const FILTERS: Array<{ key: Filter; label: string }> = [
  { key: 'all', label: msg('전체') }, { key: 'public', label: msg('공개') }, { key: 'private', label: msg('비공개') }, { key: 'draft', label: msg('임시저장') },
]

/** 내가 만든 캐릭터 — '나' 화면의 활동 목록에서 들어온다(2026-09-30, 예전엔 '나' 화면에 바로 있던 목록). 칩으로 거른다. */
export default async function MyCharacters({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const user = await currentUser()
  if (!user) redirect('/login')
  const { filter: rawFilter } = await searchParams
  const t = await getT()
  const filter: Filter = (FILTERS.some((f) => f.key === rawFilter) ? rawFilter : 'all') as Filter

  const mine = await db.select({
    id: characters.id, slug: characters.slug, name: characters.name, tagline: characters.tagline,
    accentA: characters.accentA, genre: worlds.genre, relationshipKeywords: characters.relationshipKeywords,
    images: characters.images,
    isPublic: characters.isPublic, linkShared: characters.linkShared, isDraft: characters.isDraft, workNotice: characters.workNotice,
    newComments: sql<number>`(select count(*)::int from character_comments cc where cc.character_id = ${characters.id} and cc.created_at > ${characters.commentsSeenAt} and cc.user_id <> ${user.id} and cc.hidden_at is null)`,
  })
    .from(characters).leftJoin(worlds, eq(worlds.characterId, characters.id))
    .where(and(eq(characters.ownerId, user.id), isNull(characters.deletedAt)))
    .orderBy(desc(characters.createdAt))

  const shown = mine.filter((c) =>
    filter === 'all' ? true : filter === 'public' ? c.isPublic && !c.isDraft : filter === 'private' ? !c.isPublic && !c.isDraft : c.isDraft)
  const cards: CardCharacter[] = shown.map(({ workNotice, newComments, ...c }) => ({
    ...c, slug: c.slug ?? c.id,
    caption: [c.isDraft ? t('임시저장') : c.isPublic ? t('공개') : workNotice?.down ? t('내림') : c.linkShared ? t('링크 공개') : t('비공개'), newComments > 0 && t('새 댓글 {n}개', { n: newComments })].filter(Boolean).join(' · '),
    href: c.isDraft ? `/my/characters/${c.id}/edit` : undefined,
  }))

  return (
    <Page wide className={styles.page}>
      <div className={styles.frame}>
      <header className={styles.header}><h1 className="sr-only">{t('내 캐릭터')}</h1><MakeTabs active="characters" /></header>
      {/* 11/20 사용자: 창작 보상·작품별 수익·작품별 대화 통계 카드를 이 화면에서 뺐다(수익 지갑은 지갑 화면의 "자세히"로 간다). */}
      {/* 11/20 사용자: 전체·공개·비공개·임시저장은 '캐릭터 음성' 바로 밑에 왼쪽 정렬 한 줄로. */}
      <nav aria-label={t('내가 만든 캐릭터')} className={styles.filters}>
        {FILTERS.map(f => <TransitionLink key={f.key} href={f.key === 'all' ? '/my/characters' : `/my/characters?filter=${f.key}`} aria-current={filter === f.key ? 'page' : undefined}>{t(f.label)}</TransitionLink>)}
      </nav>
      <CreatorNotice />
      {cards.length === 0 ? (
        <section className={styles.empty} aria-label={t('캐릭터 목록')}>
          <h2>{mine.length === 0 ? t('나만의 캐릭터를\n직접 만들어 볼까요?') : filter === 'draft' ? t('작성 중인 캐릭터가 없어요') : filter === 'private' ? t('비공개 캐릭터가 없어요') : t('공개한 캐릭터가 없어요')}</h2>
          {mine.length > 0 && <p>{t('다른 분류에서 캐릭터를 확인해 보세요.')}</p>}
          {/* 12/12 사용자: 처음 만들 때는 보라 버튼 대신 회색 원 안의 + (글자 없이). */}
          {mine.length === 0
            ? <TransitionLink href="/create" aria-label={t('캐릭터 만들기')} className={styles.createCircle}>
                <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </TransitionLink>
            : <TransitionLink href="/my/characters" className={styles.createLink}>{t('전체 보기')}</TransitionLink>}
        </section>
      ) : (
        <>
          <div className={styles.summary}><span>{t('{n}개', { n: shown.length })}</span><TransitionLink href="/create" className={styles.newButton}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>{t('새로 만들기')}</TransitionLink></div>
          <div className="grid-2">{cards.map((c) => <CharacterCard key={c.id} c={c} />)}</div>
        </>
      )}
      </div>
    </Page>
  )
}
