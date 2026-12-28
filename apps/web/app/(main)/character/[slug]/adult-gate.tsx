import { Back, LoginButton, Page } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { StartWithUnveil } from './start-button'

/**
 * 12/28 사용자: 19 인증을 하지 않은 사람에게는 작품 화면도 막는다(lib/home 의 pinnedBlocked) — 제목·소개·사진 없이 안내와 인증 버튼만.
 * 로그인 전에는 로그인 시트(로그인하면 이 화면으로 돌아와 인증 버튼), 로그인했으면 바로 본인인증. 인증하면 새로고침되어 작품 화면이 열린다.
 */
export async function AdultGate({ slug, signedIn }: { slug: string; signedIn: boolean }) {
  const t = await getT()
  return (
    <Page>
      <div style={{ padding: 'calc(env(safe-area-inset-top) + var(--space-2)) var(--gutter) 0' }}><Back href="/" /></div>
      <div style={{ display: 'grid', justifyItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-8) var(--gutter)', textAlign: 'center' }}>
        {/* 홈 머리 스위치·표지와 같은 청소년유해표시(빨간 테두리 원, 흰 바탕, 검은 19 — 정해진 색이라 토큰이 아니다). */}
        <svg aria-hidden viewBox="0 0 40 40" width={56} height={56}>
          <circle cx="20" cy="20" r="17.5" fill="#fff" stroke="#e60012" strokeWidth="4" />
          <text x="20" y="26.5" textAnchor="middle" fontSize="18" fontWeight="900" fill="#000" style={{ fontFamily: 'Pretendard, system-ui, sans-serif', letterSpacing: '-0.5px' }}>19</text>
        </svg>
        <h1 style={{ margin: 0, fontSize: 'var(--font-title-2)', color: 'var(--color-text-primary)' }}>{t('성인 인증 후 볼 수 있는 작품이에요')}</h1>
        <p style={{ margin: 0, color: 'var(--color-text-secondary)' }}>{t('만 19세 이상 본인인증을 마치면 열려요.')}</p>
        <div style={{ width: '100%', maxWidth: 320, marginTop: 'var(--space-3)' }}>
          {/* 12/28 사용자: 로그인 전 버튼도 라벤더로 채운다(로그인 후 버튼과 같은 모양) — 라이트 모드에서 흰 버튼이 바탕에 묻혔다. */}
          {signedIn ? <StartWithUnveil returnTo={`/character/${slug}`} label={t('성인 인증하기')} />
            : <LoginButton next={`/character/${slug}`} variant="primary" full style={{ background: 'var(--color-lavender-600)', border: '1px solid var(--color-lavender-600)', color: 'var(--color-white)', borderRadius: 'var(--radius-lg)' }}>{t('로그인하고 인증하기')}</LoginButton>}
        </div>
      </div>
    </Page>
  )
}
