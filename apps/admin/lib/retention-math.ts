/**
 * 12/31 사용자: MAU·이탈·리텐션(관리자 /retention) — 계산만. 읽기는 retention.ts.
 * 날짜는 모두 한국 날짜 글자('YYYY-MM-DD'). 하루 = 그 사람이 활동한 날 한 칸.
 */
export type Person = { id: string; joined: string; days: string[]; turns: number; name?: string }

const DAY = 86400_000
const num = (d: string) => Date.parse(`${d}T00:00:00Z`) / DAY
const str = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
export const shift = (d: string, n: number) => str(num(d) + n)
export const between = (a: string, b: string) => num(b) - num(a)
/** 그 주의 월요일. */
export const weekOf = (d: string) => { const n = num(d); return str(n - ((n + 3) % 7)) }

/** end 까지(포함) len 일 동안 하루라도 활동한 사람 수. */
export const actives = (people: Person[], end: string, len: number) => {
  const from = shift(end, 1 - len)
  return people.filter(p => p.days.some(d => d >= from && d <= end)).length
}
/** 날마다 DAU · 그날까지 7일(WAU) · 30일(MAU). */
export const trend = (people: Person[], today: string, days: number) => Array.from({ length: days }, (_, i) => {
  const d = shift(today, i + 1 - days)
  return { d, dau: actives(people, d, 1), wau: actives(people, d, 7), mau: actives(people, d, 30) }
})

/**
 * 가입 N일 뒤에 다시 온 사람. base = N일째가 온전히 지난 사람만(아직 그날이 안 온 사람을 넣으면 낮게 나온다).
 * exact = 바로 그날 활동 · after = 그날 이후 하루라도 활동(사람이 적을 때는 이쪽이 덜 흔들린다).
 */
export const dayN = (people: Person[], today: string, marks = [1, 3, 7, 14, 30]) => marks.map(n => {
  const base = people.filter(p => shift(p.joined, n) < today)
  return { n, base: base.length,
    exact: base.filter(p => p.days.includes(shift(p.joined, n))).length,
    after: base.filter(p => p.days.some(d => d >= shift(p.joined, n))).length }
})

/** 가입 주별 코호트 — 가입일에서 7일씩 끊은 k번째 주에 활동한 사람. 그 주가 아직 끝나지 않은 사람이 있으면 null(진행 중). */
export const cohorts = (people: Person[], today: string, weeks = 8) => {
  const by = new Map<string, Person[]>()
  for (const p of people) by.set(weekOf(p.joined), [...(by.get(weekOf(p.joined)) ?? []), p])
  return [...by].sort(([a], [b]) => b.localeCompare(a)).map(([week, list]) => ({ week, size: list.length,
    cells: Array.from({ length: weeks }, (_, k) => list.some(p => shift(p.joined, k * 7 + 6) >= today) ? null
      : list.filter(p => p.days.some(d => { const n = between(p.joined, d); return n >= k * 7 && n < k * 7 + 7 })).length) }))
}

/** 달마다 신규·유지·복귀·이탈. 이탈 = 지난달 활동했는데 이번 달 안 온 사람 — 이번 달은 끝나지 않아 아직 '안 온 사람'일 뿐이다(open). */
export const monthly = (people: Person[], today: string) => {
  const now = today.slice(0, 7), months = [...new Set(people.flatMap(p => p.days.map(d => d.slice(0, 7))))].sort()
  const prevOf = (m: string) => shift(`${m}-01`, -1).slice(0, 7)
  return months.map(m => {
    const on = (p: Person, x: string) => p.days.some(d => d.startsWith(x)), act = people.filter(p => on(p, m)), last = people.filter(p => on(p, prevOf(m)))
    const fresh = act.filter(p => !p.days.some(d => d < `${m}-01`)).length, kept = last.filter(p => on(p, m)).length
    return { m, mau: act.length, fresh, kept, back: act.length - fresh - kept, last: last.length, lost: last.length - kept, open: m === now }
  }).reverse()
}

export const STATES = ['활성 (7일 안)', '이탈 위험 (8~14일)', '휴면 (15~30일)', '이탈 (30일 넘음)', '가입만 하고 활동 없음'] as const
export const stateOf = (p: Person, today: string) => {
  const last = p.days.at(-1)
  if (!last) return 4
  const gap = between(last, today)
  return gap <= 7 ? 0 : gap <= 14 ? 1 : gap <= 30 ? 2 : 3
}
export const DEPTHS = [['대화 안 함', 0, 0], ['1턴', 1, 1], ['2~4턴', 2, 4], ['5~9턴', 5, 9], ['10~29턴', 10, 29], ['30턴 이상', 30, Infinity]] as const
/** 14일 넘게 안 온 사람이 모두 몇 턴에서 멈췄나. */
export const dropDepth = (people: Person[], today: string) => {
  const gone = people.filter(p => between(p.days.at(-1) ?? p.joined, today) > 14)
  return DEPTHS.map(([k, a, b]) => ({ k, n: gone.filter(p => p.turns >= a && p.turns <= b).length }))
}
