import { OAUTH_LABEL, resolveOAuth, type OAuthProviderId } from '@miro/providers'
import { Nav } from '@/components/ui/nav'
import { MobileHeader } from '@/components/mobile-header'
import { HomeHeader } from './home/home-chrome'
import { accountProfile } from '@/lib/account-profile'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { NavigationFeedback } from '@/components/navigation-feedback'
import { HydrationCover } from '@/components/loading-dots'
import { LoginSheetProvider } from '@/components/ui/login-sheet'
import { redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { consentRedirect } from '@/lib/consent-gate'
import { IncomingCall } from '@/components/incoming-call'
import { PushSubscribe } from '@/components/push-subscribe'
import { measured } from '@/lib/observe'
import { WalletProvider } from '@/components/wallet/provider'
import { WelcomePopup } from '@/components/welcome-popup'
import { CarbonPassPopup } from '@/components/carbon-pass-popup'
import { WELCOME_GRANT } from '@miro/config'
import { getT } from '@/lib/i18n/server'
import { AccountProfileProvider } from '@/components/account-profile-provider'
import { FeedbackButton } from '@/components/feedback-button'
import { SUPPORT_HOURS, supportOpen } from '@/lib/support'
import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import { db, supportMessages } from '@miro/db'

const IDS: OAuthProviderId[] = ['google', 'kakao', 'twitter']

/** 모바일: 하단 내비 + 페이지. 데스크톱: 왼쪽 내비 + 메인. 장면 화면(chat/live/call)에서는 내비가 스스로 사라진다. */
export default async function MainLayout({ children }: { children: React.ReactNode }) {
  // 비로그인 사용자에게는 로그인을 화면 이동 대신 시트로 묻는다. 보던 화면을 잃지 않게 한다.
  const user = await measured('nav.layout_auth', () => currentUser())
  // 11/8: 가입 단계(동의·본인인증)를 마치지 않은 회원은 어느 화면에서든 그 단계로 — 성인 서비스라 인증 전에는 콘텐츠를 보이지 않는다.
  if (user) { const step = await consentRedirect(user.id); if (step) redirect(step) }
  const t = await getT()
  // 12/12 문의 채팅 — 모든 화면의 말풍선 버튼. 아직 안 읽은 답장 수(빨간 점), 지금 운영 시간인지, 자주 묻는 질문 다섯 개.
  const supportUnread = user ? (await db.select({ n: sql<number>`count(*)::int` }).from(supportMessages).where(and(eq(supportMessages.userId, user.id), ne(supportMessages.sender, 'user'), isNull(supportMessages.readAt))))[0]?.n ?? 0 : 0
  const [unveil, profile] = user ? await Promise.all([homeUnveilEnabled(user.id), accountProfile(user)]) : [false, null]
  const providers = user ? [] : IDS.filter(id => resolveOAuth(id)).map(id => ({ id, label: OAUTH_LABEL[id] }))
  return (
    <LoginSheetProvider providers={providers}>
      <AccountProfileProvider key={user?.id ?? 'guest'} userId={user?.id ?? null}><WalletProvider userId={user?.id ?? null}><div className="app-shell" data-light>
        {/* 캐릭터가 거는 전화는 어느 화면에서든 울린다. */}
        {user && <IncomingCall userId={user.id} />}
        {/* 온보딩을 마치고 가입 보상을 받은 직후 한 번 — 알림 시트가 먼저 끝난 뒤에 가운데 팝업으로 뜬다. */}
        {user && <WelcomePopup units={WELCOME_GRANT.units} validDays={WELCOME_GRANT.validDays} />}
        {/* 12/28 사용자: 작품을 공개해 Carbon 7일 무료권을 받으면 토스트 대신 팝업 — 공개 직후 화면이 넘어가도 남도록 여기에 건다. */}
        {user && <CarbonPassPopup />}
        {/* 로그인에 성공한 직후 한 번 알림을 켜자고 묻는다 — 그냥 들어왔을 때는 띄우지 않는다(11/13). */}
        {user && <PushSubscribe autoPrompt vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null} />}
        {/* 11/21 사용자: 첫 접속에 반쯤 그려진 화면 대신 점만 — 화면이 살아나면 걷힌다. */}
        <HydrationCover />
        <FeedbackButton signedIn={!!user} unread={supportUnread} open={supportOpen()} hours={t('평일 {from}~{to}시', { from: SUPPORT_HOURS.from, to: SUPPORT_HOURS.to })} />
        <Nav signedIn={!!user} providers={providers} />
        <div style={{ minWidth: 0 }}><MobileHeader><HomeHeader signedIn={!!user} unveil={unveil} profile={profile} /></MobileHeader><NavigationFeedback>{children}</NavigationFeedback></div>
      </div></WalletProvider></AccountProfileProvider>
    </LoginSheetProvider>
  )
}
