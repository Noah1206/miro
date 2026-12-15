import { accountProfile, type AccountProfile } from '@/lib/account-profile'
import { homeCatalog } from '@/lib/home'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { availableDiscoveryGroups } from '@/lib/discovery-filters'
import { ChatSide } from '@/components/chat-side'
import { TransitionLink } from '@/components/ui'
import { HeaderWallet } from '@/components/header-wallet'
import { HeaderSearchBox } from '@/components/header-search-box'
import { ThemeToggle } from '@/components/theme-toggle'
import { getT } from '@/lib/i18n/server'
import { HomeUnveilToggle } from './unveil-toggle'
import { HeaderSearch } from './header-search'
import { HeaderProfile, HeaderProfileGuest } from './profile-link'
import styles from './home.module.css'

/**
 * 12/16 사용자: 홈과 탐색이 같은 머리 — 바로가기 줄(지금 뜨는·전부 보기·신작·인기 순위·팔로우·장르)과 오른쪽 도구(잔액·테마·검색·언베일·프로필).
 * PC 에서 사이드바에 주요 메뉴가 있으면(로그인) 바로가기 줄은 위 헤더로 올라간다(home.module.css .subnav).
 */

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

/** 12/12 홈 바로가기 줄의 장르 — 한 칸이 탐색 태그 여러 개(같은 분류 안에서는 '또는')를 묶는다. */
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
const genreHref = (tags: string[]) => `/explore?${tags.map(tag => `tag=${encodeURIComponent(`mood:${tag}`)}`).join('&')}`

/** 지금 화면이 바로가기 줄의 어느 칸인지 — 'hot'(홈)·'all'·'latest'·'ranking'·'following' 또는 장르 이름. */
export type SubnavActive = 'hot' | 'all' | 'latest' | 'ranking' | 'following' | string

/** 탐색 주소(sort·tag)로 지금 칸을 고른다 — 장르 칸의 태그와 주소 태그가 같으면 그 장르, 아니면 정렬(기본 인기 순위). */
export function exploreActive(sort: string | undefined, tags: string[]): SubnavActive {
  const moods = tags.filter(t => t.startsWith('mood:')).map(t => t.slice(5)).sort().join('|')
  const genre = moods && HOME_GENRES.find(g => [...g.tags].sort().join('|') === moods)
  if (genre) return genre.label
  return sort === 'all' ? 'all' : sort === 'latest' ? 'latest' : 'ranking'
}

/** desktopOnly: 휴대폰·로그인 전에는 숨기고 PC 위 헤더에만(탐색 — 휴대폰 탐색은 제 거름 화면이 있다). */
export async function HomeSubnav({ active, liveMoods, desktopOnly = false }: { active: SubnavActive; liveMoods: Set<string>; desktopOnly?: boolean }) {
  const t = await getT()
  const current = (key: SubnavActive) => key === active ? 'page' as const : undefined
  return <nav aria-label={t('바로가기')} className={`${styles.subnav} ${desktopOnly ? styles.subnavDesktopOnly : ''}`} data-chrome>
    {/* 12/16 사용자: PC 위 헤더에선 줄 바로 오른쪽에 검색창 — 줄이 넘치면 줄만 옆으로 넘기고 검색창은 남게 링크를 한 묶음으로(휴대폰에선 묶음이 없는 것처럼, display: contents). */}
    <div className={styles.subnavLinks}>
    {/* 12/12 사용자: 딱 보고 알 수 있는 말로 — 지금 뜨는(홈)·전부 보기·방금 나온 신작·인기 순위. 크리에이터는 뺐다. */}
    <TransitionLink href="/home" aria-current={current('hot')}><NavIcon name="fire" />{t('지금 뜨는')}</TransitionLink>
    <TransitionLink href="/explore?sort=all" aria-current={current('all')}><NavIcon name="grid" />{t('전부 보기')}</TransitionLink>
    <TransitionLink href="/explore?sort=latest" aria-current={current('latest')}><NavIcon name="spark" />{t('방금 나온 신작')}</TransitionLink>
    <TransitionLink href="/explore" aria-current={current('ranking')}><NavIcon name="crown" />{t('인기 순위')}</TransitionLink>
    {/* 12/12 사용자: 팔로우한 크리에이터의 작품 모음(/following — 로그인 전에는 로그인으로 보낸다). */}
    <TransitionLink href="/following" aria-current={current('following')}><NavIcon name="heart" />{t('팔로우')}</TransitionLink>
    {/* 12/12 사용자: 장르 바로가기도 같은 줄에 — 탐색 화면을 그 장르 태그로 연다. 지금 보이는 작품 중에 걸리는 게 없는 장르는 뺀다. */}
    {HOME_GENRES.filter(g => g.tags.some(tag => liveMoods.has(tag))).map(g =>
      <TransitionLink key={g.label} href={genreHref(g.tags)} aria-current={current(g.label)}><NavIcon name={g.icon} />{t(g.label)}</TransitionLink>)}
    </div>
    {/* PC 위 헤더(사이드바에 주요 메뉴가 있을 때 = 로그인)에서만 보인다. */}
    <HeaderSearchBox signedIn className={styles.subnavSearch} />
  </nav>
}

/** 오른쪽 도구 — 잔액·테마·검색·언베일·프로필(11/20 사용자: 알림 종 삭제, 19 토글은 프로필 사진 옆, 그 왼쪽에 검색). */
export async function HeaderTools({ signedIn, unveil, profile }: { signedIn: boolean; unveil: boolean; profile: AccountProfile | null }) {
  const t = await getT()
  return <div className={styles.headerTools} style={{ display: 'flex', alignItems: 'center', gap: 4, marginRight: -8, marginLeft: 'auto' }}>
    {signedIn && <HeaderWallet />}
    <ThemeToggle className={`hit ${styles.headerItem} ${styles.headerCircle}`} />
    <HeaderSearch signedIn={signedIn} label={t('검색')} className={`hit ${styles.headerItem} ${styles.headerCircle}`} />
    <HomeUnveilToggle key={String(unveil)} enabled={unveil} signedIn={signedIn} />
    {profile ? <HeaderProfile initial={profile} /> : !signedIn && <HeaderProfileGuest />}
    {/* 헤더에 로그인 버튼·내 정보 표시는 두지 않는다 — 로그인은 로그인이 필요한 곳(만들기·대화·나·알림)에 들어갈 때 시트로 묻는다(2026-09-30 요청). */}
  </div>
}

/** 탐색의 PC 오른쪽 도구 — 홈 머리와 같은 자리(위 헤더 오른쪽 끝)에, 휴대폰에선 숨긴다(휴대폰 탐색은 제 머리가 있다). */
export function DesktopToolsHeader({ children }: { children: React.ReactNode }) {
  return <header className={`${styles.header} ${styles.desktopOnlyHeader}`} data-chrome>{children}</header>
}

/** 작품 목록에서 지금 작품이 있는 분위기 태그(바로가기 줄 장르 칸을 거른다). */
export const liveMoodsOf = (items: Parameters<typeof availableDiscoveryGroups>[0]) =>
  new Set(availableDiscoveryGroups(items, true).find(g => g.id === 'mood')?.tags.map(tag => tag.slice(tag.indexOf(':') + 1)) ?? [])

/** ponytail: 장르 칸 거르기에 전체 목록을 매번 읽지 않게 이 서버 프로세스에 10분 기억(공개 목록 기준) — 서버가 여러 대가 되면 공용 캐시로. */
let moodMemo: { at: number; moods: Promise<Set<string>> } | null = null
function liveMoodsCached(): Promise<Set<string>> {
  if (!moodMemo || Date.now() - moodMemo.at > 10 * 60_000) {
    const moods = homeCatalog(null, { sort: 'ranking' }).then(({ items }) => liveMoodsOf(items))
    moods.catch(() => { moodMemo = null })
    moodMemo = { at: Date.now(), moods }
  }
  return moodMemo.moods
}

/**
 * 12/16 사용자: 홈과 똑같은 PC 머리 한 벌 — 왼쪽 사이드바(주요 메뉴·채팅 목록), 위 헤더의 바로가기 줄(+검색창)·오른쪽 도구. 휴대폰에선 아무것도 안 보인다.
 * sideActive: 사이드바 주요 메뉴에서 진하게 보일 칸. list: 사이드바에 채팅 목록도(본문이 채팅 목록인 화면은 false).
 */
export async function DesktopChrome({ user, sideActive = '', subnavActive = '', list = true }: { user: Parameters<typeof accountProfile>[0]; sideActive?: string; subnavActive?: SubnavActive; list?: boolean }) {
  const [unveil, profile, liveMoods] = await Promise.all([homeUnveilEnabled(user.id), accountProfile(user), liveMoodsCached().catch(() => new Set<string>())])
  return <>
    <ChatSide userId={user.id} active={sideActive} list={list} />
    <DesktopToolsHeader><HeaderTools signedIn unveil={unveil} profile={profile} /></DesktopToolsHeader>
    <HomeSubnav active={subnavActive} liveMoods={liveMoods} desktopOnly />
  </>
}
