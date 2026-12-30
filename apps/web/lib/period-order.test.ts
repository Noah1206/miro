import { expect, it } from 'vitest'
import { isPeriod, orderByPeriod, periodList } from './period-order'

it('그 기간 대화 인원 순, 같으면 누적(신작은 최신) 순 — 기록이 없는 작품도 뒤에 남는다', () => {
  const items = [{ id: 'old', plays: 9, createdAt: '2026-11-01' }, { id: 'new', plays: 1, createdAt: '2026-12-01' }, { id: 'hot', plays: 2, createdAt: '2026-11-15' }]
  const counts = { hot: { live: 0, day: 3, week: 3, month: 3 } }
  const ids = (period: 'live' | 'day', latest = false) => orderByPeriod(items, counts, period, latest).map(c => c.id)
  expect(ids('day')).toEqual(['hot', 'old', 'new'])
  expect(ids('day', true)).toEqual(['hot', 'new', 'old'])
  expect(ids('live')).toEqual(['old', 'hot', 'new'])
  expect(periodList(items.map(c => ({ ...c, slug: c.id })), counts, 'day', { pins: ['new'] }).map(c => c.id)).toEqual(['new', 'hot', 'old'])
  expect([isPeriod('day'), isPeriod('year'), isPeriod(null)]).toEqual([true, false, false])
})
