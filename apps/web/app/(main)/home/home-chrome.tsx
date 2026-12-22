import { Do_Hyeon } from 'next/font/google'
import { accountProfile, type AccountProfile } from '@/lib/account-profile'
import { currentUser } from '@/lib/auth'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { ChatSide } from '@/components/chat-side'
import { TransitionLink } from '@/components/ui'
import { HeaderWallet } from '@/components/header-wallet'
import { HeaderMenu } from '@/components/header-menu'
import { ThemeSwitch, ThemeToggle } from '@/components/theme-toggle'
import { getT } from '@/lib/i18n/server'
import { HomeUnveilToggle } from './unveil-toggle'
import { HeaderSearch } from './header-search'
import { HeaderProfile, HeaderProfileGuest } from './profile-link'
import styles from './home.module.css'

/**
 * 12/16 사용자: 홈과 탐색이 같은 머리 — 바로가기 줄(지금 뜨는·전부 보기·신작·인기 순위·팔로우·장르)과 오른쪽 도구(잔액·테마·검색·언베일·프로필).
 * 12/16 사용자: PC 도 바로가기 줄은 배너 위(본문)에 — 검색창은 위 헤더(desktop-header)에.
 */

/** 12/12 사용자: 바로가기 줄의 글자 왼쪽 작은 그림(글자색을 따른다). 12/17 사용자: 선 그림 → 안이 채워진 그림, 뜻에 맞게 칸마다 다르게(팔로우·로맨스가 같은 하트였다). */
const NAV_ICONS = {
  fire: 'M12 2C13 5.5 18 7.5 18 14A6 6 0 0 1 6 14C6 10.8 7.8 9 9.3 7.6 9.5 9.6 10.4 10.8 11.6 11.3 11 8 11 4.8 12 2Z',
  grid: 'M5 3h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM15 3h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM5 13h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2ZM15 13h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Z',
  spark: 'M10 2C10.6 6.5 12.5 8.4 17 9 12.5 9.6 10.6 11.5 10 16 9.4 11.5 7.5 9.6 3 9 7.5 8.4 9.4 6.5 10 2ZM18 13C18.3 15 19 15.7 21 16 19 16.3 18.3 17 18 19 17.7 17 17 16.3 15 16 17 15.7 17.7 15 18 13ZM5 16.5C5.2 17.7 5.6 18.1 6.8 18.3 5.6 18.5 5.2 18.9 5 20.1 4.8 18.9 4.4 18.5 3.2 18.3 4.4 18.1 4.8 17.7 5 16.5Z',
  crown: 'M2.5 8 7.5 12 12 4.5 16.5 12 21.5 8 19.5 18H4.5L2.5 8ZM4.5 19.5h15V21h-15Z',
  follow: 'M10 3.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM2 20.5c0-3.9 3.6-6.8 8-6.8s8 2.9 8 6.8v.5H2v-.5ZM19 5.5h1.6V8H23v1.6h-2.4V12H19V9.6h-2.4V8H19Z',
  heart: 'M12 21C12 21 4.5 16.4 2.5 11.7 1.2 8.4 3.3 4.5 7 4.5 9 4.5 10.4 5.6 12 7.5 13.6 5.6 15 4.5 17 4.5 20.7 4.5 22.8 8.4 21.5 11.7 19.5 16.4 12 21 12 21Z',
  wand: 'M3.4 19 14.6 7.8 16.2 9.4 5 20.6ZM18 1.5C18.4 3.9 19.1 4.6 21.5 5 19.1 5.4 18.4 6.1 18 8.5 17.6 6.1 16.9 5.4 14.5 5 16.9 4.6 17.6 3.9 18 1.5ZM8.5 3.5C8.7 4.6 9 4.9 10.1 5.1 9 5.3 8.7 5.6 8.5 6.7 8.3 5.6 8 5.3 6.9 5.1 8 4.9 8.3 4.6 8.5 3.5ZM20 12.5C20.2 13.6 20.5 13.9 21.6 14.1 20.5 14.3 20.2 14.6 20 15.7 19.8 14.6 19.5 14.3 18.4 14.1 19.5 13.9 19.8 13.6 20 12.5Z',
  sword: 'M20.5 3.5 19.6 6.6 10.6 15.6 8.4 13.4 17.4 4.4ZM6.2 12.9 7.3 11.8 12.2 16.7 11.1 17.8ZM8.8 16.4 7.6 15.2 3.9 18.9 5.1 20.1ZM3.6 19a1.4 1.4 0 1 1 0 2.8 1.4 1.4 0 0 1 0-2.8Z',
  cap: 'M12 3 1.5 8.5 12 14 22.5 8.5ZM5.5 11.6V16c0 1.9 2.9 3.5 6.5 3.5s6.5-1.6 6.5-3.5v-4.4L12 15Z M20.8 9.6V16h1.5V8.8Z',
  smile: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20ZM8.5 8a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2ZM15.5 8a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2ZM7.3 13.5h9.4a4.7 4.7 0 0 1-9.4 0Z',
  search: 'M10 2.5a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15ZM10 5.3a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 0 0 0-9.4ZM15.4 17.3 17.3 15.4 22 20.1 20.1 22Z',
  skull: 'M12 2C7 2 4 5.5 4 10c0 2.6 1.2 4.4 3 5.4V19a1 1 0 0 0 1 1h1.5v-2h1.2v2h2.6v-2h1.2v2H16a1 1 0 0 0 1-1v-3.6c1.8-1 3-2.8 3-5.4 0-4.5-3-8-8-8ZM8.8 8.8a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2ZM15.2 8.8a2.1 2.1 0 1 1 0 4.2 2.1 2.1 0 0 1 0-4.2ZM12 13.3l1.1 2.2h-2.2Z',
  city: 'M2.5 21V9.5L9 6v15ZM10.5 21V2.5h11V21ZM13 5.5h2.2v2.2H13ZM17.3 5.5h2.2v2.2h-2.2ZM13 9.8h2.2V12H13ZM17.3 9.8h2.2V12h-2.2ZM13 14.1h2.2v2.2H13ZM17.3 14.1h2.2v2.2h-2.2ZM4.8 11.5h2v1.7h-2ZM4.8 15h2v1.7h-2Z',
  pad: 'M7 6.5h10a5 5 0 0 1 4.9 6l-.8 4a2.8 2.8 0 0 1-4.9 1.2L14.5 15.5h-5l-1.7 2.2a2.8 2.8 0 0 1-4.9-1.2l-.8-4A5 5 0 0 1 7 6.5ZM7 9h1.5v1.5H10V12H8.5v1.5H7V12H5.5v-1.5H7ZM15.6 9.4a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2ZM17.9 11.7a1.1 1.1 0 1 1 0 2.2 1.1 1.1 0 0 1 0-2.2Z',
} as const
const NavIcon = ({ name }: { name: keyof typeof NAV_ICONS }) => <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd"><path d={NAV_ICONS[name]} /></svg>
/** 12/17 사용자: 바로가기 줄 글씨를 예쁘고 독특한 폰트로 — 각지고 굵은 도현체(같은 날 주아체 → 도현체, 굵기 한 가지라 굵기는 CSS 에서 400). */
const navFont = Do_Hyeon({ weight: '400', subsets: ['latin'], preload: false, display: 'swap' })

/** 12/12 홈 바로가기 줄의 장르 — 한 칸이 탐색 태그 여러 개(같은 분류 안에서는 '또는')를 묶는다. */
const HOME_GENRES: Array<{ label: string; tags: string[]; icon: keyof typeof NAV_ICONS }> = [
  { label: '로맨스', tags: ['로맨스', '순애', '러브코미디'], icon: 'heart' },
  { label: '판타지', tags: ['판타지', '현대 판타지', '이세계물'], icon: 'wand' },
  { label: '시뮬레이션', tags: ['시뮬레이션'], icon: 'pad' },
  { label: '무협/사극', tags: ['무협', '사극'], icon: 'sword' },
  { label: '학원/오피스', tags: ['캠퍼스물', '오피스물'], icon: 'cap' },
  { label: '일상/코믹', tags: ['일상', '개그', '힐링물'], icon: 'smile' },
  { label: '미스터리/스릴러', tags: ['미스터리', '스릴러'], icon: 'search' },
  { label: '아포칼립스', tags: ['아포칼립스', '서바이벌'], icon: 'skull' },
  { label: '현대물', tags: ['현대물'], icon: 'city' },
]
const genreHref = (tags: string[]) => `/explore?${tags.map(tag => `tag=${encodeURIComponent(`mood:${tag}`)}`).join('&')}`

/** 지금 화면이 바로가기 줄의 어느 칸인지 — 'hot'(홈)·'all'·'latest'·'ranking'·'following' 또는 장르 이름. */
export type SubnavActive = 'hot' | 'all' | 'latest' | 'ranking' | 'following' | string

export async function HomeSubnav({ active, liveMoods }: { active: SubnavActive; liveMoods: Set<string> }) {
  const t = await getT()
  const current = (key: SubnavActive) => key === active ? 'page' as const : undefined
  return <nav aria-label={t('바로가기')} className={`${styles.subnav} ${navFont.className}`} data-chrome>
    {/* 12/12 사용자: 딱 보고 알 수 있는 말로 — 지금 뜨는(홈)·전부 보기·방금 나온 신작·인기 순위. 크리에이터는 뺐다. */}
    <TransitionLink href="/home" aria-current={current('hot')}><NavIcon name="fire" />{t('지금 뜨는')}</TransitionLink>
    <TransitionLink href="/explore?sort=all" aria-current={current('all')}><NavIcon name="grid" />{t('전부 보기')}</TransitionLink>
    <TransitionLink href="/explore?sort=latest" aria-current={current('latest')}><NavIcon name="spark" />{t('방금 나온 신작')}</TransitionLink>
    <TransitionLink href="/explore" aria-current={current('ranking')}><NavIcon name="crown" />{t('인기 순위')}</TransitionLink>
    {/* 12/12 사용자: 팔로우한 크리에이터의 작품 모음(/following — 로그인 전에는 로그인으로 보낸다). */}
    <TransitionLink href="/following" aria-current={current('following')}><NavIcon name="follow" />{t('팔로우')}</TransitionLink>
    {/* 12/12 사용자: 장르 바로가기도 같은 줄에 — 탐색 화면을 그 장르 태그로 연다. 지금 보이는 작품 중에 걸리는 게 없는 장르는 뺀다. */}
    {HOME_GENRES.filter(g => g.tags.some(tag => liveMoods.has(tag))).map(g =>
      <TransitionLink key={g.label} href={genreHref(g.tags)} aria-current={current(g.label)}><NavIcon name={g.icon} />{t(g.label)}</TransitionLink>)}
  </nav>
}

/** 오른쪽 도구 — 잔액·테마·검색·언베일·프로필(11/20 사용자: 알림 종 삭제, 19 토글은 프로필 사진 옆, 그 왼쪽에 검색). */
export async function HeaderTools({ signedIn, unveil, profile }: { signedIn: boolean; unveil: boolean; profile: AccountProfile | null }) {
  const t = await getT()
  return <div className={styles.headerTools} style={{ display: 'flex', alignItems: 'center', gap: 4, marginRight: -8, marginLeft: 'auto' }}>
    {signedIn && <HeaderWallet />}
    <ThemeSwitch />
    {/* 12/17 사용자: 프로필 메뉴에 다크 모드 토글이 있으니 해/달 아이콘은 지움 — 메뉴가 없는 로그인 전에만 남긴다. */}
    {!profile && <ThemeToggle className={`hit ${styles.headerItem} ${styles.headerCircle} ${styles.headerThemeIcon}`} />}
    <HeaderSearch signedIn={signedIn} label={t('검색')} className={`hit ${styles.headerItem} ${styles.headerCircle} ${styles.headerSearchIcon}`} />
    <HomeUnveilToggle key={String(unveil)} enabled={unveil} signedIn={signedIn} />
    {profile ? <HeaderProfile initial={profile} /> : !signedIn && <HeaderProfileGuest />}
    {/* 12/22 사용자: 휴대폰은 프로필 오른쪽에 3선 메뉴(다크 모드 토글도 그 안). PC 에서는 그리지 않는다. */}
    <HeaderMenu signedIn={signedIn} profile={profile} />
    {/* 헤더에 로그인 버튼·내 정보 표시는 두지 않는다 — 로그인은 로그인이 필요한 곳(만들기·대화·나·알림)에 들어갈 때 시트로 묻는다(2026-09-30 요청). */}
  </div>
}

/** 탐색의 PC 오른쪽 도구 — 홈 머리와 같은 자리(위 헤더 오른쪽 끝)에, 휴대폰에선 숨긴다(휴대폰 탐색은 제 머리가 있다). */
export function DesktopToolsHeader({ children }: { children: React.ReactNode }) {
  return <header className={`${styles.header} ${styles.desktopOnlyHeader}`} data-chrome>{children}</header>
}

/**
 * 12/16 사용자: 홈과 똑같은 PC 머리 한 벌 — 왼쪽 사이드바(주요 메뉴·채팅 목록), 위 헤더의 오른쪽 도구(바로가기 줄은 홈에만). 휴대폰에선 아무것도 안 보인다.
 * sideActive: 사이드바 주요 메뉴에서 진하게 보일 칸. list: 사이드바에 채팅 목록도(본문이 채팅 목록인 화면은 false).
 */
export async function DesktopChrome({ user, sideActive = '', list = true }: { user: Parameters<typeof accountProfile>[0]; sideActive?: string; list?: boolean }) {
  const [unveil, profile] = await Promise.all([homeUnveilEnabled(user.id), accountProfile(user)])
  return <>
    <ChatSide userId={user.id} active={sideActive} list={list} />
    <DesktopToolsHeader><HeaderTools signedIn unveil={unveil} profile={profile} /></DesktopToolsHeader>
  </>
}

/**
 * 12/22 사용자: 화면은 두 가지뿐 — 헤더가 있는 화면과 없는 화면. 헤더가 있는 화면은 모두 홈과 같은 PC 머리(DesktopChrome)를 쓴다.
 * 화면 묶음의 틀(layout.tsx)에서 감싼다 — 로그인 전에는 아무것도 더하지 않는다(위 헤더의 로고·메뉴·로그인 그대로). 헤더가 없는 화면 목록은 components/ui/nav.tsx 의 BARE.
 */
export async function SiteChrome({ active = '', children }: { active?: string; children?: React.ReactNode }) {
  const user = await currentUser()
  return <>{user && <DesktopChrome user={user} sideActive={active} />}{children}</>
}
