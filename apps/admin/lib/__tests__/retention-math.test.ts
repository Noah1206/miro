import { expect, it } from 'vitest'
import { actives, cohorts, dayN, dropDepth, monthly, stateOf, trend, weekOf, type Person } from '../retention-math'

const p = (id: string, joined: string, days: string[], turns = 0): Person => ({ id, joined, days, turns })
const today = '2026-12-31'
const list = [
  p('a', '2026-12-01', ['2026-12-01', '2026-12-02', '2026-12-08', '2026-12-31'], 40),   // 계속 옴
  p('b', '2026-12-01', ['2026-12-01'], 1),                                              // 첫날뿐
  p('c', '2026-11-20', ['2026-11-20', '2026-11-25'], 3),                                // 11월에 떠남
  p('d', '2026-12-30', ['2026-12-30', '2026-12-31'], 2),                                // 갓 가입
  p('e', '2026-12-10', []),                                                             // 활동 없음
]
it('counts active people over rolling windows', () => {
  expect([actives(list, today, 1), actives(list, today, 7), actives(list, today, 30)]).toEqual([2, 2, 2])
  expect(actives(list, '2026-12-30', 30)).toBe(3)   // 12/1 이 창 안에 드는 마지막 날
  expect(trend(list, today, 2).map(t => t.dau)).toEqual([1, 2])
})
it('leaves people out of a day-N base until that whole day has passed', () => {
  const [d1, , d7, , d30] = dayN(list, today)
  expect(d1).toEqual({ n: 1, base: 4, exact: 1, after: 2 })   // d 의 1일째는 오늘이라 아직 뺀다
  expect(d7).toEqual({ n: 7, base: 4, exact: 1, after: 1 })
  expect(d30).toEqual({ n: 30, base: 1, exact: 0, after: 0 })
})
it('keeps unfinished cohort weeks blank instead of showing them as zero', () => {
  expect(weekOf('2026-12-31')).toBe('2026-12-28')   // 목요일 → 월요일
  const c = cohorts(list, today, 5)
  expect(c.map(x => [x.week, x.size])).toEqual([['2026-12-28', 1], ['2026-12-07', 1], ['2026-11-30', 2], ['2026-11-16', 1]])
  expect(c[0]!.cells).toEqual([null, null, null, null, null])
  expect(c[2]!.cells).toEqual([2, 1, 0, 0, null])
})
it('splits each month into new, kept, returning and lost, and marks the running month', () => {
  expect(monthly(list, today)).toEqual([
    { m: '2026-12', mau: 3, fresh: 3, kept: 0, back: 0, last: 1, lost: 1, open: true },
    { m: '2026-11', mau: 1, fresh: 1, kept: 0, back: 0, last: 0, lost: 0, open: false }])
})
it('sorts people by how long they have been away and where they stopped', () => {
  expect(list.map(x => stateOf(x, today))).toEqual([0, 2, 3, 0, 4])
  expect(dropDepth(list, today).filter(d => d.n).map(d => [d.k, d.n])).toEqual([['대화 안 함', 1], ['1턴', 1], ['2~4턴', 1]])
})
