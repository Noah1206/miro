import type { Metadata } from 'next'
import { SiteChrome } from '@/app/(main)/home/home-chrome'
import { getT } from '@/lib/i18n/server'
import { getCharacterByKey } from '@/lib/characters'
import { currentUser } from '@/lib/auth'
import { pinnedBlocked } from '@/lib/home'
import { coverTitle } from '@/lib/editorial/cover-title'
import { isUnveilPhoto } from '@/lib/unveil-photo'

/**
 * 11/13 검색 노출(베이비챗식): 탭 제목 고정 규칙(9/30)의 예외 — 캐릭터 상세만 '작품 제목 | MIRO'.
 * 성인 전용 작품은 Google 권장대로 rating=adult 를 붙여 나머지 페이지가 세이프서치에 같이 걸리지 않게 한다.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const c = await getCharacterByKey(slug, null)
  // 12/28 사용자: 19 인증 전에 막는 작품은 탭 제목·공유 미리보기에도 제목·표지를 싣지 않는다(화면은 인증 안내만 나온다).
  if (!c || await pinnedBlocked(c, (await currentUser())?.id ?? null)) { const t = await getT(); return { title: t('캐릭터') } }
  const title = `${coverTitle(c)} | 미로 AI 캐릭터챗`
  // 11/25: 공유 미리보기에 언베일 표지가 실리지 않게 — 언베일 아닌 첫 사진(언베일 표지 작품이면 없음).
  const og = c.coverUnveil ? undefined : c.images.find(src => src && !isUnveilPhoto(src))
  return {
    title: { absolute: title },
    alternates: { canonical: `/character/${slug}` },
    openGraph: { title, url: `/character/${slug}`, siteName: '미로 AI 캐릭터챗', locale: 'ko_KR', ...(og ? { images: [og] } : {}) },
    ...(c.adultOnly ? { other: { rating: 'adult' } } : {}),
  }
}
/** 12/22 작품 상세·댓글·기록관도 헤더가 있는 화면 — 홈과 같은 PC 머리. */
export default function L({ children }: { children: React.ReactNode }) { return <SiteChrome>{children}</SiteChrome> }
