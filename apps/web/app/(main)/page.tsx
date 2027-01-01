import type { Metadata } from 'next'
import { HomeHeader } from './home/home-chrome'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { currentUser } from '@/lib/auth'
import { homeSections, hotCounts, interleaveAudience, pinnedFirst, type HomeCard } from '@/lib/home'
import { adultVerified } from '@/lib/adult-valid'
import { HotRanking, type HotTab } from './home/hot-ranking'
import { CharacterCard } from '@/components/character-card'
import { Page, TransitionLink } from '@/components/ui'
import { measured } from '@/lib/observe'
import { SiteFooter } from '@/components/site-footer'
import { NoticeRoll } from '@/components/notice-roll'
import { noticeHref, pinnedNotices } from '@/lib/notices'
import styles from './home/home.module.css'
import { getLanguage, getT } from '@/lib/i18n/server'
import { accountProfile } from '@/lib/account-profile'
import { BannerSlider } from './home/banner-slider'
import { HomeViewBeacon, HomeVoiceWake } from './home/view-beacon'
import { VoiceSoonSheet } from './home/voice-soon-sheet'
import { EventPopup } from './home/event-popup'
import { ChatSide } from '@/components/chat-side'
import { feature, voicePaused } from '@miro/config'
import { carbonEventOn, carbonEventOver, carbonPassEver } from '@/lib/usage/creator-reward'
import { knownMinor } from '@/lib/payments/minor'
import { pendingRevisions } from '@/lib/legal/revisions'
import { INTL_LOCALE } from '@/lib/i18n'
import { recommendFor } from '@/lib/taste'

const SITE = 'https://miroapp.app'
const homeJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE}/#website`, url: SITE, name: '미로 AI 캐릭터챗', alternateName: ['미로', 'MIRO', 'miroapp.app'], inLanguage: 'ko-KR', publisher: { '@id': `${SITE}/#org` } },
    { '@type': 'Organization', '@id': `${SITE}/#org`, name: 'MIRO', legalName: '스터플', url: SITE, logo: `${SITE}/icon-512.png` },
    {
      '@type': 'WebApplication', name: '미로 AI 캐릭터챗', alternateName: 'MIRO', url: SITE, applicationCategory: 'EntertainmentApplication', operatingSystem: 'Web, iOS, Android',
      inLanguage: ['ko', 'en', 'ja', 'zh'], image: `${SITE}/miro-share-v3.png`,
      description: '성격과 세계관을 가진 AI 캐릭터와 1:1로 대화하는 AI 캐릭터챗. 나만의 캐릭터도 직접 만들 수 있다.',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' },
    },
  ],
}


export const metadata: Metadata = { alternates: { canonical: '/' } }

/** 홈은 캐릭터 목록이 아니라 세계로 들어가는 입구다 — 주제를 가진 행으로 훑는다 (명세서 2.1). */
/** 12/23 홈 배너의 작품 그림(public/events/work-<slug>.webp·-mobile.webp, 원본 output/work-banners). adult = 19 작품. */
const WORK_BANNERS: Array<{ slug: string; title: string; adult?: true }> = [
  { slug: 'official-m-store-girl', title: '편의점 그녀는 내 시간을 외우고 있다' },
  { slug: 'official-m-apocalypse-bully', title: '종말에 만난 일진' },
  { slug: 'official-m-frustrated-madam', title: '마님은 욕구불만입니다.', adult: true },
  { slug: 'official-m-friend-unsubscribe', title: '청담동 비밀 과외', adult: true },
  { slug: 'official-m-jeong-seoyun', title: '서큐버스 대학교', adult: true },
  { slug: 'official-m-ski-resort', title: '스키장에서 생긴 일', adult: true },
]

export default async function Home({ searchParams }: { searchParams: Promise<{ audience?: string }> }) {
  const user = await currentUser()
  // 남성향/여성향(11/4) — '전체' 버튼 창에서 고른다. 없으면 전체.
  const params = await searchParams
  const raw = params.audience
  // 11/27 사용자: 비공개했던 여성향(남자 캐릭터)을 다시 연다(11/13 뺌 → 11/15 되살림 → 11/20 뺌 → 11/24 되살렸다 뺌 → 11/27 되살림) — 공식 여성향 38개 재공개(목록 output/ads/hidden-female-2026-11-20.txt).
  // 12/9 뺐다가 12/11 사용자: 여성향 다시 — 공식 여성향 8개 재공개(output/ads/hidden-female-2026-12-09.txt). 12/31 사용자: 기본 화면에서는 빼고 여성향을 고른 사람에게만(lib/home notOfficialFemale).
  const audience = raw === 'male' || raw === 'female' ? raw : undefined
  // 11/20 사용자: 알림 종을 뺐다 — 안 읽은 연락 수도 더는 읽지 않는다.
  const [sections, unveil, profile, minor] = await Promise.all([
    measured('nav.home_data', () => homeSections(user?.id ?? null, audience)),  // 11/12: 로그인 전에도 이름·소개 그대로(19세 막 시절의 글자 비우기 삭제)
    homeUnveilEnabled(user?.id ?? null),
    user ? accountProfile(user) : null,
    user && !user.adultVerifiedAt ? knownMinor(user.id) : false,
  ])
  const [t, language] = await Promise.all([getT(), getLanguage()])
  // 12/27 음성 무료 시간 공지 — 음성이 열려 있을 때만. 사용자가 날짜를 정해 미리 알리므로 날짜도 적는다(한국 시간).
  const termsChange = pendingRevisions(new Date(), 'service').find(r => r.kind === 'major')
  // 11/25 사용자: 배너 아래 '지금 가장 핫한' — 기간별 대화한 사람 수 순, 탭마다 10개(11/27 사용자: 1~10위까지만).
  const pool = sections.all.filter(c => c.isPublic || c.isOfficial)
  // 12/17 사용자: 배너는 19 토글과 상관없이 성인 인기 작품도(목록에서 뺀 것까지). 12/19 사용자: 미성년으로 확인된 회원에게는 뺀다(행사 배너만 남는다).
  const hot = await hotCounts(pool.map(c => c.id))
  const cutoff = new Date(Date.now() - 21 * 864e5).toISOString()
  const rank = (key: 'live' | 'day' | 'week' | 'month' | 'all', pick: (c: HomeCard) => boolean = c => (hot.get(c.id)?.[key] ?? 0) > 0) =>
    pool.filter(pick).sort((a, b) => (hot.get(b.id)?.[key] ?? 0) - (hot.get(a.id)?.[key] ?? 0) || (hot.get(b.id)?.all ?? 0) - (hot.get(a.id)?.all ?? 0) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  // 11/26 사용자: 탭은 신작·전체 두 개만. 신작 = 올리면 바로 1위(최근 3주 작품을 최신순, 11/27 사용자: 공식 작품은 넣지 않는다 — 제작자가 올린 작품만), 전체 = 누적 인원 순.
  const verified = adultVerified(user?.adultVerifiedAt)
  // 인증한 사람: 1위 고정 작품 → 2위 남자 캐릭터(여성향) → 세 칸에 하나씩. 12/28 사용자: 인증 전에는 1위 '신탁이 잘못 배달됐습니다' → 2위 남성향 → 3위에 남자 캐릭터(1위와 3위를 맞바꿈).
  const ranked = (list: HomeCard[]) => (verified ? pinnedFirst(interleaveAudience(list, true)) : interleaveAudience(pinnedFirst(list, false))).slice(0, 10)
  const hotLists: Record<HotTab, HomeCard[]> = { new: interleaveAudience(pool.filter(c => !c.isOfficial && !c.slug?.startsWith('official-') && (c.createdAt ?? '') >= cutoff).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))).slice(0, 10),
    // 12/11 사용자: '전체' 탭 대신 월간(30일)·주간(7일) — 그 기간에 대화한 사람 수 순, 같으면 누적 순(기간 안 기록이 없는 작품도 뒤에 채운다).
    // 12/28 사용자: 19 인증을 하지 않은 사람(로그인 전 포함)의 순위에는 고정 작품(니 엄마 잘먹겠습니다)을 넣지 않는다.
    month: ranked(rank('month', () => true)), week: ranked(rank('week', () => true)) }
  // 1/1 사용자: 탐색 격자는 유튜브처럼 저절로 취향 순 — 남성향·여성향을 따로 센다(lib/taste). 아직 취향을 모르면 지금까지의 순서.
  const shownAbove = (c: HomeCard) => hotLists.month.includes(c) || hotLists.week.includes(c) || hotLists.new.includes(c)
  const taste = user ? await recommendFor(user.id, pinnedFirst(pool, verified), audience ?? 'male').catch(() => null) : null
  const explore = (taste?.filter(c => !shownAbove(c)) ?? interleaveAudience(pinnedFirst(pool, verified).filter(c => !shownAbove(c)).sort((a, b) => b.plays - a.plays))).slice(0, 10)
  // 11/13 사용자: 인증 직후(하루)와 로그인 전에는 안내 시트(음성 예고·제작자 모집)를 띄우지 않는다 — 인증한 10명 중 9명이 홈에서 대화를 시작하지 않았다.
  const settled = !!user && (!user.adultVerifiedAt || Date.now() - new Date(user.adultVerifiedAt).getTime() > 86_400_000)
  // 이벤트 팝업 — 이벤트 기간에, 이번 이벤트로 무료권을 받은 적이 없는 사람에게만(조회가 실패하면 띄우지 않는다).
  const eventPopup = carbonEventOn() && !(user && await carbonPassEver(user.id).catch(() => true))

  return (
    <Page immersive wide light style={{ paddingBottom: 'calc(var(--nav-h) + var(--space-3))', '--font-title-3': '16px' } as React.CSSProperties}>
      {/* 12/8 사용자: 캐챗을 한 번이라도 했으면 PC 홈 왼쪽에 채팅 목록만(대화방이 없으면 ChatSide 가 아무것도 안 그린다). */}
      {/* 12/28 사용자: 로그인 전에도 사이드바(메뉴만). */}
      <ChatSide userId={user?.id} />
      <HomeHeader signedIn={!!user} unveil={unveil} profile={profile} />

      <HomeViewBeacon signedIn={!!user} />
      {user && feature('characterVoice') && !voicePaused() && <HomeVoiceWake />}

      {/* 11/12 음성 서버가 멈춘 동안: 음성 모드 예고 시트(이 기기에 한 번, 로그인한 사람만). */}
      {settled && voicePaused() && <VoiceSoonSheet />}
      {/* 12/28 사용자: 제작·이식 이벤트 팝업 — 이벤트가 시작하면(12/30) 뜨고 끝나면(배너와 같은 시각) 저절로 안 뜬다. */}
      {/* 12/29 사용자: 무료권을 한 번이라도 받은 사람에게는 아예 띄우지 않는다 — 만들러 가라고 다시 권할 이유가 없다(무료권 지급 팝업 뒤에 홈으로 오면 겹쳤다). 무료 7일이 끝난 뒤에도 안 뜬다. */}
      {eventPopup && <EventPopup />}
      {/* 12/22 사용자: 공지 한 줄은 배너 위(PC·휴대폰 모두), 내용은 음성 모델 출시. 음성이 멈춘 동안은 '곧 출시', 열면(MIRO_VOICE_PAUSED 삭제) 저절로 '출시'로 바뀐다. */}
      {/* 12/28 사용자: 공지 줄에는 제목만 — 누르면 그 공지 화면(/notice/…)으로. 걸린 공지가 여럿이면 번갈아 넘긴다(lib/notices 의 pinUntil). 약관 개정 예고는 시행일까지 함께 건다(약관 제3조 ③). */}
      <NoticeRoll className={styles.noticeRoll}>
        {pinnedNotices().map(n => <TransitionLink key={n.id} href={noticeHref(n)} className={styles.notice}>
          <span className={styles.noticeTag} role="img" aria-label={t('공지')}><svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.6 8.8h3.1L16 4.5v13.6l-8.3-4.3H4.6A1.6 1.6 0 0 1 3 12.2v-1.8a1.6 1.6 0 0 1 1.6-1.6Z" /><path d="m7.6 14.2 1.1 4.9h2.7l-.9-3.5M19.4 9.1a4.2 4.2 0 0 1 0 4.4" /></svg></span>
          <span className={styles.noticeText}>{t(n.title)}</span>
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m9 6 6 6-6 6" /></svg>
        </TransitionLink>)}
        {termsChange && !pinnedNotices().some(n => n.href === '/terms/revisions') ? <TransitionLink href="/terms/revisions" className={styles.notice}>
          <span className={styles.noticeTag} role="img" aria-label={t('공지')}><svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.6 8.8h3.1L16 4.5v13.6l-8.3-4.3H4.6A1.6 1.6 0 0 1 3 12.2v-1.8a1.6 1.6 0 0 1 1.6-1.6Z" /><path d="m7.6 14.2 1.1 4.9h2.7l-.9-3.5M19.4 9.1a4.2 4.2 0 0 1 0 4.4" /></svg></span>
          <span className={styles.noticeText}>{t('{date}부터 이용약관이 바뀌어요.', { date: new Date(`${termsChange.to}T00:00:00+09:00`).toLocaleDateString(INTL_LOCALE[language], { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric' }) })}</span>
          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m9 6 6 6-6 6" /></svg>
        </TransitionLink> : null}
      </NoticeRoll>
      {/* 컴퓨터에서만 보이는 배너 — 헤더 - 배너 - 캐릭터(2026-09-30 요청). */}
      {/* 11/10 사용자: 로그인한 사람에겐 배너 대신 크랙식 추천(들어올 때마다 랜덤 6작품, 표지가 언베일인 작품은 뺀다). 로그인 전엔 가입 선물 배너 그대로. */}
      {/* 11/12 사용자: 로그인 전에도 크랙식 추천(데스크톱 소개 카드의 흐린 배경 포함) — 가입 선물 안내는 로그인 팝업의 선물 카드가 맡는다. */}
      {/* 11/23 뺐다가 11/24 사용자 "배너 있어야 해" 로 되살림 — 좌우로 넘기는 작품 카드(휴대폰은 가운데 카드만). */}
      {/* 12/31 사용자: 이벤트를 2/28 까지 — 한복 새해 배너(1.1~2.28). 11/25 사용자: 배너는 한 장 — 창작자 카본 무료 이벤트(12/1~12/7, 12/8 사용자: 2차 12/14 까지·무제한 — 배너 날짜 12.8~12.14, 12/11 사용자: 12/31 까지 연장 → wide-5, 12/22 사용자: 크리스마스 배너 가로형 1800×643 → creator-carbon-xmas, 12/27 사용자: 날짜만 12.28~1.28 로 → -2·-mobile-5, 같은 날 밤 사용자: 크리스마스가 지나 옷은 흰 니트·글자는 '제작·이식 이벤트'로, 캐릭터가 Carbon 7일 무료권을 손에 쥔 그림으로 → creator-carbon-ticket, 12/28 사용자: 보라 단색 배경에 서서 두 손으로 무료권을 건네는 그림으로 → creator-carbon-bow, 같은 날: 머리 꼭대기가 잘리지 않는 그림으로 다시 → -2, 같은 날 밤: 시작을 12/29 낮 12시로 — 날짜 12.29~1.28 → -3, 시작 전에는 배너를 걸지 않는다, 12/30 사용자: 시작일을 12/30 → 같은 날 다시 12/31 로 → -5, 배너는 시작 전부터 예고로 건다, 같은 날 오후 사용자: 바로 시작 → 12.30 그림 -4 로). 누르면 만들기. 예전 작품 카드 배너(HomeHero)는 hero.tsx 에 그대로 있다. */}
      {/* 11/27 사용자: 배너가 3초마다 옆으로 자동으로 넘어간다 — 이벤트 배너 + 인기 작품 4개(언베일 표지는 뺀다). */}
      {/* 12/23 사용자: 작품 배너도 제목까지 넣은 그림 한 장(레퍼런스) — 크리스마스 이벤트 + 일반 작품 4 + 19 작품 4. 19 작품 그림은 노출 없이 잘라 19 토글과 상관없이 넣되, 미성년으로 확인된 회원에게는 뺀다(12/19). */}
      <BannerSlider events={[
        ...(!carbonEventOver() ? [{ href: '/create', src: '/events/creator-opus-hanbok-1.webp', mobileSrc: '/events/creator-opus-hanbok-mobile-1.webp', label: t('제작자 이벤트: 2월 28일까지 작품을 공개하면 Opus 7일 무제한 무료') }] : []),
        ...(audience === 'female' ? [] : WORK_BANNERS).filter(w => !(minor && w.adult)).map(w => ({ href: `/character/${w.slug}`, src: `/events/work-${w.slug}.webp`, mobileSrc: `/events/work-${w.slug}-mobile.webp`, label: w.title })),
      ]} />
      {/* 12/31 사용자: 남자 캐릭터는 기본 화면에서 빼고, 남성향을 원하지 않는 사람이 여성향을 고르면 그때만 보인다. 11/25 에 뺀 '전체' 버튼 창 대신 글자 두 개. */}
      <nav className={styles.audienceTabs} aria-label={t('대상')}>
        <TransitionLink href="/" className="hit" aria-current={audience === 'female' ? undefined : 'page'}>{t('남성향')}</TransitionLink>
        <TransitionLink href="/?audience=female" className="hit" aria-current={audience === 'female' ? 'page' : undefined}>{t('여성향')}</TransitionLink>
      </nav>
      <HotRanking key={audience ?? 'all'} lists={hotLists} />
      {/* 11/26 사용자: 그 밑은 탐색 탭처럼 작품 카드 격자(대화량 순). */}
      {/* 12/31 여성향은 작품이 적어 위 순위에 다 나온다 — 빈 격자와 남성향 목록으로 가는 '더 보기'를 그리지 않는다. */}
      {(audience !== 'female' || (taste && explore.length > 0)) && <>
      <h2 className={styles.exploreTitle}>{t('탐색')}</h2>
      <div className={`${styles.grid} ${styles.homeGrid} ${styles.peekGrid}`} style={{ padding: '0 var(--gutter)' }}>{/* 11/27 사용자: 남성향 무리·여성향 무리로 나뉘지 않게 고르게 섞는다(각 쪽 안의 순서는 그대로). *//* 11/27 사용자: 위 순위(전체·신작)에 나온 작품은 이 격자에서 뺀다. *//* 12/28 순위에서 뺀 고정 작품이 이 격자로 내려오지 않게 같은 기준으로 거른다(탐색 탭·검색에는 그대로 있다). */explore.map(c => <CharacterCard key={c.id} c={c} />)}</div>
      {/* 11/27 사용자: 홈에는 한 줄 + 흐리게 비치는 둘째 줄까지, 나머지는 탐색 탭으로 가는 버튼. */}
      {audience !== 'female' && <TransitionLink href="/search/results" className={styles.more}>{t('더 보기')}</TransitionLink>}
      </>}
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
