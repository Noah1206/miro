import { MOODS } from './genres'

export const searchNeedle = (value: string) => value.trim().slice(0, 40).replace(/\s+/g, '').toLowerCase()

/** 12/29 한글로 적은 장르 줄임말 — 작품에는 영문 태그로만 적혀 있어 '네토'가 0개였다. */
const ALIASES: Record<string, string> = { 네토: 'ntr', 네토라레: 'ntr', 엔티알: 'ntr', 네토리: 'ntl', 엔티엘: 'ntl', 밀프물: '밀프', 하렘물: '하렘' }
/** 검색어로 찾을 글자들 — 적은 그대로와, 있으면 같은 뜻의 태그. 빈 검색어면 빈 목록. */
export const searchNeedles = (query: string): string[] => {
  const needle = searchNeedle(query)
  return needle ? [needle, ...(ALIASES[needle] ? [ALIASES[needle]!] : [])] : []
}

export function searchGenres(values: string[]): string[] | null {
  if (values.length > 20) return null
  const unique = new Map<string, string>()
  for (const raw of values) {
    const value = raw.trim()
    if (!value || value.length > 20 || value.includes('·')) return null
    const needle = searchNeedle(value)
    if (!unique.has(needle)) unique.set(needle, MOODS.find(mood => searchNeedle(mood) === needle) ?? needle)
  }
  return [...unique.values()].sort((left, right) => searchNeedle(left) < searchNeedle(right) ? -1 : searchNeedle(left) > searchNeedle(right) ? 1 : 0)
}
