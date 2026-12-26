import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Home from '../../page'

// 홈은 여러 번 다시 짜였다(11/25 배너·랭킹·탐색 격자) — 예전 '미로 오리지널 줄·언베일 토글' 테스트 대신 지금 화면의 배너 규칙을 본다.
type Viewer = { id: string; adultVerifiedAt: Date | null; displayName: null; email: null }
const h = vi.hoisted(() => ({ user: null as Viewer | null, minor: false }))
const card = (id: string, over: object = {}) => ({ id, slug: id, name: id, isPublic: true, isOfficial: false, adultOnly: false, coverExplicit: false, veiled: true, plays: 1, relationshipKeywords: [], images: [], ...over })

vi.mock('@/lib/auth', () => ({ currentUser: async () => h.user }))
vi.mock('@/lib/home', () => ({
  // 언베일을 안 켠 사람: 목록(all)에는 일반 작품만, 성인 전용은 hiddenAdult 로 따로 온다.
  homeSections: async () => ({ all: [card('safe')], hiddenAdult: [card('adult', { adultOnly: true }), card('explicit-cover', { adultOnly: true, coverExplicit: true })] }),
  hotCounts: async () => new Map(),
  interleaveAudience: (list: unknown[]) => list,
  pinnedFirst: (list: unknown[]) => list,
}))
vi.mock('@/lib/home-mode', () => ({ homeUnveilEnabled: async () => false }))
vi.mock('@/lib/payments/minor', () => ({ knownMinor: async () => h.minor }))
vi.mock('@/lib/account-profile', () => ({ accountProfile: async () => null }))
vi.mock('@/lib/observe', () => ({ measured: (_: string, task: () => unknown) => task() }))
vi.mock('@/lib/i18n/server', () => ({ getT: async () => (key: string) => key, getLanguage: async () => 'ko' }))
vi.mock('@/components/ui', () => ({
  Page: ({ children }: { children: React.ReactNode }) => React.createElement('main', null, children),
  LogoMark: () => null,
  TransitionLink: ({ children, href }: { children: React.ReactNode; href: string }) => React.createElement('a', { href }, children),
}))
vi.mock('@/components/site-footer', () => ({ SiteFooter: () => null }))
vi.mock('@/components/chat-side', () => ({ ChatSide: () => null }))
vi.mock('@/components/character-card', () => ({ CharacterCard: () => null }))
vi.mock('../home-chrome', () => ({ HeaderTools: () => null }))
vi.mock('../view-beacon', () => ({ HomeViewBeacon: () => null, HomeVoiceWake: () => null }))
vi.mock('../voice-soon-sheet', () => ({ VoiceSoonSheet: () => null }))
vi.mock('../hot-ranking', () => ({ HotRanking: ({ lists }: { lists: { month: Array<{ id: string }> } }) => React.createElement('section', { 'data-ranking': lists.month.map(c => c.id).join(',') }) }))
vi.mock('../banner-slider', () => ({ BannerSlider: ({ events }: { events: Array<{ href: string }> }) =>
  React.createElement('section', { 'data-banner': events.map(e => e.href).join(',') }) }))

const member = (adultVerifiedAt: Date | null = null): Viewer => ({ id: 'home-viewer', adultVerifiedAt, displayName: null, email: null })
const render = async () => renderToStaticMarkup(await Home({ searchParams: Promise.resolve({}) }))

beforeEach(() => { vi.stubGlobal('React', React); h.user = null; h.minor = false })
afterEach(() => vi.unstubAllGlobals())

describe('home banner', () => {
  // 12/23 사용자: 배너는 그림 한 장씩(이벤트 + 일반 작품 4 + 19 작품 4) — 19 작품 그림은 노출 없이 잘라 19 토글과 상관없이 넣는다.
  it.each([['a visitor', null], ['a member whose age is unknown', member()]])('shows the adult work pictures to %s', async (_who, user) => {
    h.user = user
    const html = await render()
    expect(html).toContain('/character/official-m-frustrated-madam')
    expect(html).toContain('/character/official-m-store-girl')
    expect(html).toContain('data-ranking="safe"')
  })

  // 12/19 사용자: 미성년으로 확인된 회원에게는 배너의 성인 작품을 뺀다(행사·일반 작품 배너만) — 랭킹·목록은 그대로.
  it('leaves out the adult work pictures for a member known to be a minor', async () => {
    h.user = member(); h.minor = true
    const html = await render()
    expect(html).not.toContain('official-m-frustrated-madam')
    expect(html).toContain('/character/official-m-store-girl')
    expect(html).toContain('data-ranking="safe"')
  })

  it('does not consult the minor check for a member whose adult verification is valid', async () => {
    h.user = member(new Date()); h.minor = true
    expect(await render()).toContain('/character/official-m-frustrated-madam')
  })
})
