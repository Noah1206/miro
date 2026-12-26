import type { NextConfig } from 'next'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

// Workspace scripts run in apps/web; load the repository .env without overriding deployment variables.
const rootEnv = resolve(__dirname, '../../.env')
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv)

const SITE_HOST_RE = 'w-[a-z0-9]{12}\\.miroapp\\.app'
const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // 통화 기능에서만 마이크/카메라. 동의 후 해당 화면에서 브라우저가 묻는다.
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
  // HSTS — Vercel 기본값(2년)에 하위 도메인까지(10/6). preload 는 목록 등록을 신청할 때 붙인다.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Content-Security-Policy', value: csp() },
]

/**
 * CSP(10/6). Next.js 가 넣는 인라인 스크립트 때문에 script 는 'unsafe-inline' — nonce 로 바꾸면 모든 페이지가 동적 렌더가 된다.
 * 그래도 외부 스크립트 출처·프레임 삽입·base/object 를 막는다. 외부: 글꼴 CSS(toss·jsdelivr), 본인인증 SDK(portone), 사진(https 어디든 — 캐릭터 사진·소셜 프로필).
 * ponytail: 'unsafe-inline' 이 남아 XSS 방어는 반쯤 — 인라인 스크립트를 없애거나 nonce 로 옮길 때 뺀다.
 */
function csp() {
  const dev = process.env.NODE_ENV !== 'production'
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' https://cdn.portone.io https://www.googletagmanager.com https://www.googleadservices.com${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline' https://static.toss.im https://cdn.jsdelivr.net",
    "font-src 'self' data: https://static.toss.im https://cdn.jsdelivr.net",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob: https:",
    // 본인인증 창(PortOne → PG사)과 음성 통화 연결(wss).
    "connect-src 'self' https: wss:",
    'frame-src https:',
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ')
}

const config: NextConfig = {
  // 검증용 두 번째 dev 서버(테스트 DB)가 같은 .next 를 덮어쓰지 않게 — 기본은 그대로 .next.
  ...(process.env.MIRO_DIST_DIR ? { distDir: process.env.MIRO_DIST_DIR } : {}),
  transpilePackages: ['@miro/domain', '@miro/db', '@miro/config', '@miro/providers', '@miro/engine'],
  poweredByHeader: false,
  // 타입 검사는 build 스크립트가 next build 바로 뒤에 TypeScript 7 로 한다(웹 14초 → 1~2초). next build 만 따로 부르면 타입을 보지 않는다.
  typescript: { ignoreBuildErrors: true },
  // 11/16 캐릭터 사진 크기 변환(components/character-visual 의 IMAGE_WIDTHS 와 같은 폭만) — 파일이 바뀌지 않으므로 변환본을 1년 둔다.
  images: { imageSizes: [96, 192, 320], deviceSizes: [640, 720, 1080], qualities: [80], minimumCacheTTL: 31536000,
    // 12/4 보안: 변환본 디스크 캐시는 2GB 까지 — 기본은 '여유 디스크의 절반'이라 주소의 ?v= 만 바꿔 불러 디스크(운영 DB 와 같은 디스크)를 채울 수 있었다.
    maximumDiskCacheSize: 2 * 1024 ** 3,
    localPatterns: [{ pathname: '/media/character-images/**' }] },
  // Vercel 함수는 요청 본문을 4.5MB 까지만 받는다 — 26mb 는 운영에서 의미가 없었다(10/6). 사진은 브라우저에서 줄여 보낸다(lib/shrink-image).
  experimental: { serverActions: { bodySizeLimit: '32mb' } },
  // 12/8 작품 기록관 사이트(w-<id>.miroapp.app)는 제 라우트(app/work-site)가 샌드박스 CSP 를 직접 낸다 — 미로 보안 헤더(프레임 금지 등)는 그 주소엔 붙이지 않는다.
  async headers() { return [{ source: '/(.*)', missing: [{ type: 'host', value: SITE_HOST_RE }], headers: securityHeaders }] },
  async rewrites() { return { beforeFiles: [{ source: '/:path*', has: [{ type: 'host', value: `w-(?<site>[a-z0-9]{12})\\.miroapp\\.app` }], destination: '/work-site/:site/:path*' }], afterFiles: [], fallback: [] } },
  // 없어진 페이지의 예전 주소 — 발견·검색은 홈의 장르 칩으로 합쳤다(2026-09-30).
  // 예전 주소 — 설정 페이지는 '나' 화면 아래 메뉴로 옮겼다(2026-10-01).
  async redirects() {
    return [
      // 정식 도메인 miroapp.app(10/5 구매). 예전 vercel.app 주소로 온 요청(로그인 콜백의 ?code&state 포함)은 경로 그대로 새 도메인으로 — 세션 쿠키가 새 도메인에 놓인다.
      // www ↔ apex 는 Vercel 도메인 설정(Primary)이 맡는다 — 여기서 www 를 건드리면 플랫폼 리다이렉트와 맞물려 돈다.
      // /api/cron 은 제외 — pg_cron(Supabase)이 옛 주소로 부르는데 308 을 따라가지 않아 크론이 멈췄다(10/5 21:30~).
      { source: '/:path((?!api/cron).*)', has: [{ type: 'host', value: 'miro-web-ashen.vercel.app' }], destination: 'https://miroapp.app/:path', permanent: true },
      ...['/discover', '/home/search'].map(source => ({ source, destination: '/', permanent: false })),
      // 12/8 하위 주소 전체(*.miroapp.app)가 터널로 온다 — 기록관 사이트(w-<id>)와 www 말고는 본 주소로.
      { source: '/:path*', has: [{ type: 'host', value: '(?!www\\.|w-[a-z0-9]{12}\\.)[^.]+\\.miroapp\\.app' }], destination: 'https://miroapp.app/:path*', permanent: false },
    ]
  },
}

export default config
