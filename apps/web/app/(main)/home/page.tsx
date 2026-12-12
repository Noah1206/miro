import { HomeUnveilToggle } from './unveil-toggle'
import { HeaderSearch } from './header-search'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { currentUser } from '@/lib/auth'
import { homeSections, hotCounts, interleaveAudience, type HomeCard } from '@/lib/home'
import { HotRanking, type HotTab } from './hot-ranking'
import { CharacterCard } from '@/components/character-card'
import { LogoMark, Page, TransitionLink } from '@/components/ui'
import { measured } from '@/lib/observe'
import { SiteFooter } from '@/components/site-footer'
import styles from './home.module.css'
import { getLanguage, getT } from '@/lib/i18n/server'
import { accountProfile } from '@/lib/account-profile'
import { HeaderProfile, HeaderProfileGuest } from './profile-link'
import { HeaderWallet } from '@/components/header-wallet'
import { ThemeToggle } from '@/components/theme-toggle'
import { availableDiscoveryGroups } from '@/lib/discovery-filters'
import { FeedbackButton } from '@/components/feedback-button'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { db, supportMessages } from '@miro/db'
import { BannerSlider } from './banner-slider'
import { HomeViewBeacon, HomeVoiceWake } from './view-beacon'
import { VoiceSoonSheet } from './voice-soon-sheet'
import { ChatSide } from '@/components/chat-side'
import { feature, voicePaused } from '@miro/config'

const SITE = 'https://miroapp.app'
const homeJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE}/#website`, url: `${SITE}/home`, name: '미로 AI 캐릭터챗', alternateName: ['미로', 'MIRO', 'miroapp.app'], inLanguage: 'ko-KR', publisher: { '@id': `${SITE}/#org` } },
    { '@type': 'Organization', '@id': `${SITE}/#org`, name: 'MIRO', legalName: '스터플', url: SITE, logo: `${SITE}/icon-512.png` },
    {
      '@type': 'WebApplication', name: '미로 AI 캐릭터챗', alternateName: 'MIRO', url: `${SITE}/home`, applicationCategory: 'EntertainmentApplication', operatingSystem: 'Web, iOS, Android',
      inLanguage: ['ko', 'en', 'ja', 'zh'], image: `${SITE}/miro-share-v3.png`,
      description: '성격과 세계관을 가진 AI 캐릭터와 1:1로 대화하고 문자를 주고받는 AI 캐릭터챗. 나만의 캐릭터도 직접 만들 수 있다.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
    },
  ],
}

/** 12/12 홈 바로가기 줄의 장르 — 한 칸이 탐색 태그 여러 개(같은 분류 안에서는 '또는')를 묶는다. */
/** 12/12 사용자: 바로가기 줄의 글자 왼쪽 작은 그림(선 그림, 글자색을 따른다). */
const NAV_ICONS = {
  fire: 'M12 3c1 3 4 5 4 9a4 4 0 0 1-8 0c0-1.5.6-2.6 1.4-3.6C9.6 10.6 11 9 12 3ZM12 21a6.5 6.5 0 0 0 6.5-6.5',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  crown: 'M4 18h16M4 18 3 8l5 4 4-6 4 6 5-4-1 10',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z',
  wand: 'M5 19 16 8M14 6l4 4M18 3v3M16.5 4.5h3M6 6v2M5 7h2',
  pad: 'M6 9h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.4 1.8L15.5 14h-7l-1.1 1.8A3 3 0 0 1 2 14v-1a4 4 0 0 1 4-4ZM8 11v3M6.5 12.5h3M16 12h.01',
  sword: 'M19 3l-9 9M19 3h-4M19 3v4M8 10l6 6M5 19l4-4M4 20l2-2',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2ZM4 21V5M8 7h7',
  smile: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  city: 'M3 21h18M5 21V8l6-4v17M11 10h8v11M8 9v.01M8 13v.01M8 17v.01M15 14v.01M15 18v.01',
} as const
const NavIcon = ({ name }: { name: keyof typeof NAV_ICONS }) => <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={NAV_ICONS[name]} /></svg>

const HOME_GENRES: Array<{ label: string; tags: string[]; icon: keyof typeof NAV_ICONS }> = [
  { label: '로맨스', tags: ['로맨스', '순애', '러브코미디'], icon: 'heart' },
  { label: '판타지', tags: ['판타지', '현대 판타지', '이세계물'], icon: 'wand' },
  { label: '시뮬레이션', tags: ['시뮬레이션'], icon: 'pad' },
  { label: '무협/사극', tags: ['무협', '사극'], icon: 'sword' },
  { label: '학원/오피스', tags: ['캠퍼스물', '오피스물'], icon: 'book' },
  { label: '일상/코믹', tags: ['일상', '개그', '힐링물'], icon: 'smile' },
  { label: '미스터리/스릴러', tags: ['미스터리', '스릴러'], icon: 'eye' },
  { label: '아포칼립스', tags: ['아포칼립스', '서바이벌'], icon: 'bolt' },
  { label: '현대물', tags: ['현대물'], icon: 'city' },
]

/** 홈은 캐릭터 목록이 아니라 세계로 들어가는 입구다 — 주제를 가진 행으로 훑는다 (명세서 2.1). */
export default async function Home({ searchParams }: { searchParams: Promise<{ audience?: string; support?: string }> }) {
  const user = await currentUser()
  // 남성향/여성향(11/4) — '전체' 버튼 창에서 고른다. 없으면 전체.
  const params = await searchParams
  const raw = params.audience
  // 11/27 사용자: 비공개했던 여성향(남자 캐릭터)을 다시 연다(11/13 뺌 → 11/15 되살림 → 11/20 뺌 → 11/24 되살렸다 뺌 → 11/27 되살림) — 공식 여성향 38개 재공개(목록 output/ads/hidden-female-2026-11-20.txt).
  // 12/9 뺐다가 12/11 사용자: 여성향 다시 — 공식 여성향 8개 재공개(output/ads/hidden-female-2026-12-09.txt).
  const audience = raw === 'male' || raw === 'female' ? raw : undefined
  // 11/20 사용자: 알림 종을 뺐다 — 안 읽은 연락 수도 더는 읽지 않는다.
  const [sections, unveil, profile] = await Promise.all([
    measured('nav.home_data', () => homeSections(user?.id ?? null, audience)),  // 11/12: 로그인 전에도 이름·소개 그대로(19세 막 시절의 글자 비우기 삭제)
    homeUnveilEnabled(user?.id ?? null),
    user ? accountProfile(user) : null,
  ])
  const [t, language] = await Promise.all([getT(), getLanguage()])
  // 12/12 문의 채팅 — 아직 안 읽은 운영자 답장 수(말풍선 버튼의 빨간 점).
  const supportUnread = user ? (await db.select({ n: sql<number>`count(*)::int` }).from(supportMessages).where(and(eq(supportMessages.userId, user.id), eq(supportMessages.sender, 'operator'), isNull(supportMessages.readAt))))[0]?.n ?? 0 : 0
  // 11/25 사용자: 배너 아래 '지금 가장 핫한' — 기간별 대화한 사람 수 순, 탭마다 10개(11/27 사용자: 1~10위까지만).
  const pool = sections.all.filter(c => c.isPublic || c.isOfficial)
  const hot = await hotCounts(pool.map(c => c.id))
  const liveMoods = new Set(availableDiscoveryGroups(pool, true).find(g => g.id === 'mood')?.tags.map(tag => tag.slice(tag.indexOf(':') + 1)) ?? [])
  const cutoff = new Date(Date.now() - 21 * 864e5).toISOString()
  const rank = (key: 'live' | 'day' | 'week' | 'month' | 'all', pick: (c: HomeCard) => boolean = c => (hot.get(c.id)?.[key] ?? 0) > 0) =>
    pool.filter(pick).sort((a, b) => (hot.get(b.id)?.[key] ?? 0) - (hot.get(a.id)?.[key] ?? 0) || (hot.get(b.id)?.all ?? 0) - (hot.get(a.id)?.all ?? 0) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  // 11/26 사용자: 탭은 신작·전체 두 개만. 신작 = 올리면 바로 1위(최근 3주 작품을 최신순, 11/27 사용자: 공식 작품은 넣지 않는다 — 제작자가 올린 작품만), 전체 = 누적 인원 순.
  const hotLists: Record<HotTab, HomeCard[]> = { new: interleaveAudience(pool.filter(c => !c.isOfficial && !c.slug?.startsWith('official-') && (c.createdAt ?? '') >= cutoff).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))).slice(0, 10),
    // 12/11 사용자: '전체' 탭 대신 월간(30일)·주간(7일) — 그 기간에 대화한 사람 수 순, 같으면 누적 순(기간 안 기록이 없는 작품도 뒤에 채운다).
    month: interleaveAudience(rank('month', () => true), true).slice(0, 10), week: interleaveAudience(rank('week', () => true), true).slice(0, 10) }
  // 11/13 사용자: 인증 직후(하루)와 로그인 전에는 안내 시트(음성 예고·제작자 모집)를 띄우지 않는다 — 인증한 10명 중 9명이 홈에서 대화를 시작하지 않았다.
  const settled = !!user && (!user.adultVerifiedAt || Date.now() - new Date(user.adultVerifiedAt).getTime() > 86_400_000)

  return (
    <Page immersive wide light style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-3))', '--font-title-3': '16px' } as React.CSSProperties}>
      {/* 12/8 사용자: 캐챗을 한 번이라도 했으면 PC 홈 왼쪽에 채팅 목록만(대화방이 없으면 ChatSide 가 아무것도 안 그린다). */}
      {user && <ChatSide userId={user.id} />}
      {/* 위 4px·아래 8px — 홈 화면에 추가한 앱의 상태 표시줄 여백은 유지한다. */}
      {/* 내용 높이 40 = 홈·미로 공통 — 탭을 옮겨도 마크가 같은 자리에 있다. */}
      <header className={`sticky-head ${styles.header}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, boxSizing: 'content-box', padding: 'calc(var(--space-1) + env(safe-area-inset-top)) var(--gutter) var(--space-2)' }}>
        {/* 마크 하나만 — 글자 없이 마크가 이름을 맡는다. 오른쪽 아이콘 상자(34px)와 눈높이가 맞는 크기. */}
        <span className={`${styles.headerItem} ${styles.headerLogo}`} style={{ display: 'block' }}><LogoMark size={30} /></span>

        <div className={styles.headerTools} style={{ display: 'flex', alignItems: 'center', gap: 4, marginRight: -8, marginLeft: 'auto' }}>
          {user && <HeaderWallet />}
          <ThemeToggle className={`hit ${styles.headerItem} ${styles.headerCircle}`} />
          {/* 11/20 사용자: 알림 종 삭제, 19 토글은 프로필 사진 옆, 그 왼쪽에 흰 검색 아이콘 — 누르면 검색 화면(최근 검색어·입력칸 포커스). */}
          <HeaderSearch signedIn={!!user} label={t('검색')} className={`hit ${styles.headerItem} ${styles.headerCircle}`} />
          <HomeUnveilToggle key={String(unveil)} enabled={unveil} signedIn={!!user} />
          {profile ? <HeaderProfile initial={profile} /> : !user && <HeaderProfileGuest />}
          {/* 헤더에 로그인 버튼·내 정보 표시는 두지 않는다 — 로그인은 로그인이 필요한 곳(만들기·대화·나·알림)에 들어갈 때 시트로 묻는다(2026-09-30 요청). */}
        </div>
      </header>

      {/* 12/12 사용자(레퍼런스): 배너 위 바로가기 줄 — 지금 화면(메인 화면)만 진하게, 좁으면 옆으로 넘긴다. */}
      <nav aria-label={t('바로가기')} className={styles.subnav}>
        {/* 12/12 사용자: 딱 보고 알 수 있는 말로 — 지금 뜨는(홈)·전부 보기·방금 나온 신작·인기 순위. 크리에이터는 뺐다. */}
        <TransitionLink href="/home" aria-current="page"><NavIcon name="fire" />{t('지금 뜨는')}</TransitionLink>
        <TransitionLink href="/explore?sort=all"><NavIcon name="grid" />{t('전부 보기')}</TransitionLink>
        <TransitionLink href="/explore?sort=latest"><NavIcon name="spark" />{t('방금 나온 신작')}</TransitionLink>
        <TransitionLink href="/explore"><NavIcon name="crown" />{t('인기 순위')}</TransitionLink>
        {/* 12/12 사용자: 팔로우한 크리에이터의 작품 모음(/following — 로그인 전에는 로그인으로 보낸다). */}
        <TransitionLink href="/following"><NavIcon name="heart" />{t('팔로우')}</TransitionLink>
        {/* 12/12 사용자: 장르 바로가기도 같은 줄에 — 탐색 화면을 그 장르 태그로 연다. 지금 보이는 작품 중에 걸리는 게 없는 장르는 뺀다. */}
        {HOME_GENRES.filter(g => g.tags.some(tag => liveMoods.has(tag))).map(g =>
          <TransitionLink key={g.label} href={`/explore?${g.tags.map(tag => `tag=${encodeURIComponent(`mood:${tag}`)}`).join('&')}`}><NavIcon name={g.icon} />{t(g.label)}</TransitionLink>)}
      </nav>
      <HomeViewBeacon signedIn={!!user} />
      <FeedbackButton signedIn={!!user} unread={supportUnread} openNow={params.support === '1'} />
      {user && feature('characterVoice') && !voicePaused() && <HomeVoiceWake />}

      {/* 11/12 음성 서버가 멈춘 동안: 음성 모드 예고 시트(이 기기에 한 번, 로그인한 사람만). */}
      {settled && voicePaused() && <VoiceSoonSheet />}
      {/* 컴퓨터에서만 보이는 배너 — 헤더 - 배너 - 캐릭터(2026-09-30 요청). */}
      {/* 11/10 사용자: 로그인한 사람에겐 배너 대신 크랙식 추천(들어올 때마다 랜덤 6작품, 표지가 언베일인 작품은 뺀다). 로그인 전엔 가입 선물 배너 그대로. */}
      {/* 11/12 사용자: 로그인 전에도 크랙식 추천(데스크톱 소개 카드의 흐린 배경 포함) — 가입 선물 안내는 로그인 팝업의 선물 카드가 맡는다. */}
      {/* 11/23 뺐다가 11/24 사용자 "배너 있어야 해" 로 되살림 — 좌우로 넘기는 작품 카드(휴대폰은 가운데 카드만). */}
      {/* 11/25 사용자: 배너는 한 장 — 창작자 카본 무료 이벤트(12/1~12/7, 12/8 사용자: 2차 12/14 까지·무제한 — 배너 날짜 12.8~12.14, 12/11 사용자: 12/31 까지 연장 → wide-5). 누르면 만들기. 예전 작품 카드 배너(HomeHero)는 hero.tsx 에 그대로 있다. */}
      {/* 11/27 사용자: 배너가 3초마다 옆으로 자동으로 넘어간다 — 이벤트 배너 + 인기 작품 4개(언베일 표지는 뺀다). */}
      {/* 12/4 사용자: 배너 작품 카드는 언세이프(성인 전용) 인기 작품 4장 — 표지 그림은 그대로 보여 준다(누르면 상세에서 19 인증). 표지 그림 자체가 노출(coverExplicit)인 작품은 언베일 켠 사람에게만. */}
      {/* 12/4 사용자: 랭킹과 겹치지 않게 — 인기 랭킹(전체·신작)에 나온 작품은 빼고 그다음 인기순. */}
      <BannerSlider works={pool.slice().sort((a, b) => (hot.get(b.id)?.all ?? 0) - (hot.get(a.id)?.all ?? 0) || b.plays - a.plays).filter(c => c.adultOnly && (!c.coverExplicit || !c.veiled) && !hotLists.month.includes(c) && !hotLists.week.includes(c) && !hotLists.new.includes(c)).slice(0, 4)} events={[
        { href: '/create', src: '/events/creator-carbon-wide-5.webp', square: '/events/creator-carbon-square-5.webp', label: t('제작자 이벤트: 12월 31일까지 작품을 공개하면 카본 7일 무제한 무료') },
      ]} />
      {/* 12/12 사용자: 배너 밑 공지 한 줄(컴퓨터만 — 휴대폰은 배너가 없다). 글을 바꾸려면 이 줄만 고친다. */}
      <TransitionLink href="/terms/revisions" className={styles.notice}>
        <span className={styles.noticeTag}>{t('공지')}</span>
        <span className={styles.noticeText}>{t('창작 수익 출금은 목요일까지 신청하면 그 주 금요일에 보내 드려요.')}</span>
        <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m9 6 6 6-6 6" /></svg>
      </TransitionLink>
      <HotRanking lists={hotLists} />
      {/* 11/26 사용자: 그 밑은 탐색 탭처럼 작품 카드 격자(대화량 순). */}
      <h2 className={styles.exploreTitle}>{t('탐색')}</h2>
      <div className={`${styles.grid} ${styles.homeGrid} ${styles.peekGrid}`} style={{ padding: '0 var(--gutter)' }}>{/* 11/27 사용자: 남성향 무리·여성향 무리로 나뉘지 않게 고르게 섞는다(각 쪽 안의 순서는 그대로). *//* 11/27 사용자: 위 순위(전체·신작)에 나온 작품은 이 격자에서 뺀다. */interleaveAudience(pool.filter(c => !hotLists.month.includes(c) && !hotLists.week.includes(c) && !hotLists.new.includes(c)).sort((a, b) => b.plays - a.plays)).slice(0, 10).map(c => <CharacterCard key={c.id} c={c} />)}</div>
      {/* 11/27 사용자: 홈에는 한 줄 + 흐리게 비치는 둘째 줄까지, 나머지는 탐색 탭으로 가는 버튼. */}
      <TransitionLink href="/search/results" className={styles.more}>{t('더 보기')}</TransitionLink>
      {/* 11/25 사용자: 휴대폰·컴퓨터 모두 검색칸·전체 버튼·섹션 줄·작품 격자 없이 배너·지금 가장 핫한·신작만. 검색은 헤더 아이콘, 전체 목록은 탐색 탭. */}
      <h1 className="sr-only">{t('미로 AI 캐릭터챗')}</h1>
      {/* 11/13 SEO·AEO: 검색엔진·AI 답변용 구조화 데이터(사이트·운영 주체·앱). */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd) }} />
      {/* 11/13 처음 온 사람에게 제작자 모집을 한 번 알린다(브라우저당 한 번, 다른 시트가 닫힌 뒤). */}
      {/* 11/21 사용자: 제작자 모집 시트(CreatorInvite)는 띄우지 않는다. */}
      {/* 초기화면의 사업자 정보·약관·호스팅 제공자·고객문의(전자상거래법 제10조, 10/5). */}
      <SiteFooter />
    </Page>
  )
}
