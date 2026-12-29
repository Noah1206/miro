import { accountProfile, type AccountProfile } from '@/lib/account-profile'
import { currentUser } from '@/lib/auth'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { ChatSide } from '@/components/chat-side'
import { LogoMark, TransitionLink } from '@/components/ui'
import { HeaderWallet } from '@/components/header-wallet'
import { HeaderMenu } from '@/components/header-menu'
import { CarbonPassTicket } from '@/components/carbon-pass-ticket'
import { ThemeSwitch } from '@/components/theme-toggle'
import { getT } from '@/lib/i18n/server'
import { HomeUnveilToggle } from './unveil-toggle'
import { HeaderSearch } from './header-search'
import { HeaderProfile, HeaderProfileGuest } from './profile-link'
import styles from './home.module.css'

/**
 * 12/16 사용자: 홈과 탐색이 같은 머리 — 오른쪽 도구(잔액·테마·검색·언베일·프로필). 검색창은 위 헤더(desktop-header)에.
 * 12/23 사용자: 배너 위 바로가기 줄(지금 뜨는·전부 보기·신작·인기 순위·팔로우·장르)은 삭제.
 */

/** 오른쪽 도구 — 잔액·테마·검색·언베일·프로필(11/20 사용자: 알림 종 삭제, 19 토글은 프로필 사진 옆, 그 왼쪽에 검색). */
export async function HeaderTools({ signedIn, unveil, profile }: { signedIn: boolean; unveil: boolean; profile: AccountProfile | null }) {
  const t = await getT()
  return <div data-header-tools className={styles.headerTools} style={{ display: 'flex', alignItems: 'center', gap: 4, marginRight: -8, marginLeft: 'auto' }}>
    <CarbonPassTicket profile={profile} />
    {signedIn && <HeaderWallet />}
    <ThemeSwitch />
    <HeaderSearch signedIn={signedIn} label={t('검색')} className={`hit ${styles.headerItem} ${styles.headerCircle} ${styles.headerSearchIcon}`} />
    <HomeUnveilToggle key={String(unveil)} enabled={unveil} signedIn={signedIn} />
    {profile ? <HeaderProfile initial={profile} /> : !signedIn && <HeaderProfileGuest />}
    {/* 12/22 사용자: 프로필 오른쪽에 3선 메뉴(다크 모드 토글도 그 안). 12/29 사용자: 휴대폰 헤더에 있는 것은 PC 헤더에도 모두 — 스위치와 3선 메뉴를 PC 에서도 그린다. */}
    <HeaderMenu signedIn={signedIn} profile={profile} />
    {/* 헤더에 로그인 버튼·내 정보 표시는 두지 않는다 — 로그인은 로그인이 필요한 곳(만들기·대화·나·알림)에 들어갈 때 시트로 묻는다(2026-09-30 요청). */}
  </div>
}

/** 홈 헤더 한 줄(휴대폰은 로고 + 도구, PC 는 위 헤더 오른쪽 끝의 도구). 12/29 사용자: 탐색 탭도 홈과 똑같은 헤더 — 두 화면이 이것을 같이 쓴다. */
export function HomeHeader(props: { signedIn: boolean; unveil: boolean; profile: AccountProfile | null }) {
  // 위 4px·아래 8px — 홈 화면에 추가한 앱의 상태 표시줄 여백은 유지한다. 내용 높이 40 — 탭을 옮겨도 마크가 같은 자리에 있다.
  return <header data-chrome className={`sticky-head ${styles.header}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 40, boxSizing: 'content-box', padding: 'calc(var(--space-1) + env(safe-area-inset-top)) var(--gutter) var(--space-2)' }}>
    {/* 마크 하나만 — 글자 없이 마크가 이름을 맡는다. 오른쪽 아이콘 상자(34px)와 눈높이가 맞는 크기. */}
    <span className={`${styles.headerItem} ${styles.headerLogo}`} style={{ display: 'block' }}><LogoMark size={30} /></span>
    <HeaderTools {...props} />
  </header>
}

/** 탐색의 PC 오른쪽 도구 — 홈 머리와 같은 자리(위 헤더 오른쪽 끝)에, 휴대폰에선 숨긴다(휴대폰 탐색은 제 머리가 있다). */
export function DesktopToolsHeader({ children }: { children: React.ReactNode }) {
  return <header className={`${styles.header} ${styles.desktopOnlyHeader}`} data-chrome>{children}</header>
}

/**
 * 12/16 사용자: 홈과 똑같은 PC 머리 한 벌 — 왼쪽 사이드바(주요 메뉴·채팅 목록), 위 헤더의 오른쪽 도구. 휴대폰에선 아무것도 안 보인다.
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
 * 화면 묶음의 틀(layout.tsx)에서 감싼다 — 로그인 전에는 사이드바(메뉴만)를 더한다(12/28 사용자 — 그 전에는 위 헤더의 로고·메뉴만 있었다). 12/29 오른쪽 도구도 홈과 같게. 헤더가 없는 화면 목록은 components/ui/nav.tsx 의 BARE.
 */
export async function SiteChrome({ active = '', children }: { active?: string; children?: React.ReactNode }) {
  const user = await currentUser()
  return <>{user ? <DesktopChrome user={user} sideActive={active} /> : <><ChatSide active={active} /><DesktopToolsHeader><HeaderTools signedIn={false} unveil={false} profile={null} /></DesktopToolsHeader></>}{children}</>
}
