import type { NextConfig } from 'next'
const config: NextConfig = {
  // 12/24 운영 배포가 서비스 중이 아닌 쪽 폴더(.next-a ↔ .next-b)에 빌드하게 — 웹(apps/web/next.config.ts)과 같다. 없으면 그대로 .next.
  ...(process.env.MIRO_DIST_DIR ? { distDir: process.env.MIRO_DIST_DIR } : {}),
  transpilePackages: ['@miro/domain', '@miro/db', '@miro/config'],
  poweredByHeader: false,
  // 타입 검사는 build 스크립트가 next build 바로 뒤에 TypeScript 7 로 한다(웹 14초 → 1~2초). next build 만 따로 부르면 타입을 보지 않는다.
  typescript: { ignoreBuildErrors: true },
  async headers() {
    return [{ source: '/(.*)', headers: [
      { key: 'X-Frame-Options', value: 'DENY' }, { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'no-referrer' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ] }]
  },
}
export default config
