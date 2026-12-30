import { mixAudience } from './mix-audience'

/** 12/30 사용자: 탐색의 신작·전체·랭킹 밑에서 고르는 기간 — 실시간 6시간·일간 1일·주간 7일·월간 30일(lib/home 의 hotCounts 와 같은 이름). */
export const PERIODS = ['live', 'day', 'week', 'month'] as const
export type Period = (typeof PERIODS)[number]
export const isPeriod = (v: string | null | undefined): v is Period => (PERIODS as readonly string[]).includes(v ?? '')

/** 작품 id → 기간별 대화한 사람 수(기록이 있는 작품만). */
export type PeriodCounts = Record<string, Record<Period, number>>

/** 그 기간에 대화한 사람이 많은 순. 같으면(기록이 없는 작품끼리도) 신작은 최신순, 나머지는 누적 순 — 홈 순위처럼 기록이 없는 작품도 뒤에 채운다. */
export function orderByPeriod<T extends { id: string; plays: number; createdAt?: string }>(items: T[], counts: PeriodCounts, period: Period, latest = false): T[] {
  const n = (c: T) => counts[c.id]?.[period] ?? 0
  return [...items].sort((a, b) => n(b) - n(a) || (latest ? 0 : b.plays - a.plays) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
}

/** 화면에 보일 기간 목록 — 서버(lib/home)와 화면(search/screen)이 같이 쓴다. pins = 랭킹에서 맨 앞에 둘 작품. */
export function periodList<T extends { id: string; slug: string; plays: number; createdAt?: string; audience?: 'male' | 'female' | null }>(items: T[], counts: PeriodCounts, period: Period, { latest = false, pins = [] }: { latest?: boolean; pins?: string[] } = {}): T[] {
  const at = (c: T) => { const i = pins.indexOf(c.slug); return i < 0 ? pins.length : i }
  return mixAudience(orderByPeriod(items, counts, period, latest)).sort((a, b) => at(a) - at(b))
}
