import { currentUser } from '@/lib/auth'
import { visitorConsent } from '@/lib/visitor-consent'
import { VisitorConsent } from '@/components/visitor-consent'
import type { Metadata, Viewport } from 'next'
import { voicePaused } from '@miro/config'
import Script from 'next/script'
import './globals.css'
import { Providers } from '@/components/ui/providers'
import { LanguageProvider } from '@/lib/i18n/client'
import { getLanguage, getT, messagesFor } from '@/lib/i18n/server'
import { translate, type T } from '@/lib/i18n'
import { headers } from 'next/headers'
import { PresenceBeacon } from '@/components/presence-beacon'
import { Snow } from '@/components/snow'

export async function generateMetadata(): Promise<Metadata> {
  // 11/28 검색 결과 제목이 영어로 잡혔다(봇이 Accept-Language: en 으로 긁음) — 검색·미리보기 봇에게는 언제나 한국어 제목을 준다.
  const bot = /bot|crawl|spider|slurp|yeti|daum|facebookexternalhit|kakaotalk|preview/i.test((await headers()).get('user-agent') ?? '')
  const language = bot ? 'ko' : await getLanguage()
  const t: T = (text, params) => translate(messagesFor(language), text, params)
  // 탭 제목은 어느 화면에서나 이 한 줄로 고정한다(2026-09-30 요청). template 에 %s 가 없어 각 화면이 정한 제목은 쓰이지 않는다.
  // 11/28 사용자: 검색 결과에 깔끔하게 — 이름(MIRO) - 문장. 12/24 사용자: 탭 제목은 '미로(MIRO) - 다양한 목소리로 듣는 AI 채팅'(음성 공개 뒤).
  const title = `${language === 'ko' ? '미로(MIRO)' : 'MIRO'} - ${t('다양한 목소리로 듣는 AI 채팅')}`
  // 11/12 링크 미리보기 그림 — 미로 시그니처 캐릭터 8명(미로·가린·문자 요정·서하·채이·다온·하진·수아), 짙은 라벤더 단색 배경·흰 굵은 MIRO(사용자 선택 A안, 힉스필드 생성 + 글씨는 직접 얹음, output/share-image). 파일 이름을 바꿔야 메신저 캐시가 새로 받는다.
  const shareImage = { url: '/miro-share-v3.png', width: 1200, height: 630, alt: 'MIRO' }
  // 11/13 검색(SEO·AEO): 검색 결과·AI 답변에 쓰이는 한 줄 설명.
  // 11/13 사용자: 검색 이름은 '미로 AI 캐릭터챗'(이름+서비스) — 제목·og:site_name·h1·구조화 데이터를 같은 이름으로(Google 사이트 이름 규칙).
  // '음성 캐릭터챗'은 음성 서버가 멈춘 동안 '곧 열려요'로(되는 것처럼 쓰지 않는다).
  // 12/24 사용자: 설명도 탭 제목('미로(MIRO) - 다양한 목소리로 듣는 AI 채팅')과 비슷하게.
  const description = voicePaused()
    ? '미로(MIRO)에서 성격과 세계관을 가진 AI 캐릭터와 1:1로 대화하고, 문자를 주고받고, 나만의 캐릭터를 직접 만들어 보세요. 다양한 목소리로 듣는 음성 채팅도 곧 열려요.'
    : '미로(MIRO)에서 다양한 목소리로 듣는 AI 채팅을 즐겨 보세요. 성격과 세계관을 가진 캐릭터와 1:1로 대화하고, 문자를 주고받고, 나만의 캐릭터를 직접 만들 수 있어요.'
  return {
    metadataBase: new URL('https://miroapp.app'),
    title: { default: title, template: title }, manifest: '/manifest.json',
    description,
    applicationName: 'MIRO',
    appleWebApp: { capable: true, title: 'MIRO', statusBarStyle: 'black-translucent' },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
    openGraph: {
      type: 'website', siteName: '미로 AI 캐릭터챗', title, description, url: '/', locale: 'ko_KR', images: [shareImage],
    },
    twitter: {
      card: 'summary_large_image', title, description, images: [shareImage],
    },
    // 탭은 현재 로고 + 차콜 타일. v5로 기존 브라우저 캐시를 갱신한다.
    icons: {
      icon: [
        { url: '/favicon.ico?v=5', sizes: '16x16 32x32 48x48' },
        { url: '/favicon-16.png?v=5', sizes: '16x16', type: 'image/png' },
        { url: '/favicon-32.png?v=5', sizes: '32x32', type: 'image/png' },
        { url: '/favicon.svg?v=5', sizes: 'any', type: 'image/svg+xml' },
      ],
      apple: '/icon-180.png?v=4',
    },
  }
}
// 11/20 interactiveWidget: 키보드가 떠도 화면 배치(fixed 기준)는 그대로 두고 보이는 영역만 줄인다 — 크롬 기본값이지만 삼성 인터넷·파이어폭스는 배치까지 줄여 하단 탭이 키보드 위로 올라온다. 채팅방은 보이는 영역(visualViewport)에 맞춘다.
export const viewport: Viewport = { themeColor: '#1c1c1c', width: 'device-width', initialScale: 1, viewportFit: 'cover', interactiveWidget: 'resizes-visual' }

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const needsConsent = !(await currentUser()) && !(await visitorConsent())
  const language = await getLanguage()
  const t = await getT()
  return (
    <html lang={language === 'zh' ? 'zh-CN' : language}>
      <head>
        {/* 11/27 라이트 모드: 첫 그리기 전에 기억한 테마를 건다(깜빡임 방지). */}
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('miro:theme')==='light')document.documentElement.dataset.theme='light'}catch(e){}" }} />
        <Script id="google-ads-init" strategy="beforeInteractive">{`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', 'AW-18512422714');
          // 11/14 Google Ads 가입 전환 — 로그인 콜백이 새 사용자에게만 남긴 miro_ads 쿠키를 한 번 보내고 지운다.
          if (/(?:^|; )miro_ads=signup/.test(document.cookie)) {
            document.cookie = 'miro_ads=; path=/; max-age=0';
            gtag('event', 'conversion', { send_to: 'AW-18512422714/esZMCJOp_rcdELrOtPtE' });
          }
        `}</Script>
        {/* 스크립트 본체는 화면이 반응하기 시작한 뒤에(10/27) — beforeInteractive 면 첫 화면이 이 외부 스크립트를 기다렸다. 위 초기화가 그 사이 기록을 줄 세운다. */}
        <Script src="https://www.googletagmanager.com/gtag/js?id=AW-18512422714" strategy="afterInteractive" />
        {/* 서체는 HTML 에서 바로 잇는다. globals.css 의 @import 였을 때는 CSS 를 받은 뒤에야 요청이 시작됐다. */}
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body>
        <LanguageProvider language={language} messages={messagesFor(language)}>
          <a href="#main" className="skip-link">{t('본문으로 건너뛰기')}</a><Providers>{children}<VisitorConsent needed={needsConsent} /></Providers>
        </LanguageProvider>
        {/* 11/13 운영자 현황용 '지금 접속 중' 신호(화면엔 아무것도 그리지 않음). */}
        <PresenceBeacon />
        <Snow />
      </body>
    </html>
  )
}
