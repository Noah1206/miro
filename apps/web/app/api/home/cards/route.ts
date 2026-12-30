import { NextRequest, NextResponse } from 'next/server'
import { homeCatalog, popularHomeCards, type HomeSort } from '@/lib/home'
import { currentUser } from '@/lib/auth'
import { measured, metric } from '@/lib/observe'
import { discoveryTags } from '@/lib/discovery-filters'
import { homeUnveilEnabled } from '@/lib/home-mode'
import { isPeriod, type Period } from '@/lib/period-order'

export async function GET(request: NextRequest) {
  const startedAt = performance.now()
  const params = request.nextUrl.searchParams
  const popular = params.get('sort') === 'popular'
  const sortValue = params.get('sort') ?? 'latest'
  // 홈 칩(2026-09-30) — genre·relation 을 여러 번 보내면 그 종류 안에서는 하나라도, 두 종류는 둘 다 맞는 캐릭터.
  const genres = params.getAll('genre')
  // 11/8 로그인 전엔 빈 목록이었는데, 11/12 부터 탐색은 로그인 전에도 열려 있다(표지는 흐림) — 12/4 탐색 필터가 로그인 전에 '결과 0개'가 되어 막지 않는다.
  try {
    if (!['latest', 'ranking', 'reviews', 'popular'].includes(sortValue)) throw new Error('INVALID_SORT')
    const period = params.get('period') ?? undefined
    if (period && !isPeriod(period)) throw new Error('INVALID_PERIOD')
    const tags = discoveryTags(params.getAll('tag'))
    if (!tags) throw new Error('INVALID_TAG')
    const data = popular && !tags.length
      ? await measured('api.home_popular_data', async () => popularHomeCards(genres, !(await homeUnveilEnabled((await currentUser())?.id ?? null))))
      : await measured('api.home_page_data', async () => homeCatalog((await currentUser())?.id ?? null, { genres, relations: params.getAll('relation'), tags, query: params.get('q') ?? '', period: period as Period | undefined, /* 정렬이 없으면('전체') 비워 둔다 — 기간이 같을 때 최신순이 아니라 누적 순 */ sort: (popular ? 'ranking' : params.has('sort') ? sortValue : undefined) as HomeSort | undefined }))
    const elapsedMs = metric(popular ? 'api.home_popular_total' : 'api.home_page_total', startedAt)
    return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store', 'Server-Timing': `app;dur=${elapsedMs}` } })
  } catch (error) {
    metric(popular ? 'api.home_popular_total' : 'api.home_page_total', startedAt, false)
    const invalid = error instanceof Error && ['INVALID_CURSOR', 'INVALID_GENRE', 'INVALID_SORT', 'INVALID_TAG', 'INVALID_PERIOD'].includes(error.message)
    return NextResponse.json({ error: invalid ? error.message.toLowerCase() : 'unavailable' }, { status: invalid ? 400 : 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
