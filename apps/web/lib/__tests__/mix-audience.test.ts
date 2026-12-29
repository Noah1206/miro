import { expect, it } from 'vitest'
import { mixAudience } from '../mix-audience'

it('spreads the smaller audience over the whole list and keeps the order inside each audience', () => {
  const list = [...Array.from({ length: 38 }, (_, i) => ({ id: i, audience: 'male' as const })), ...Array.from({ length: 8 }, (_, i) => ({ id: i, audience: 'female' as const }))]
  const out = mixAudience(list), at = out.flatMap((c, i) => c.audience === 'female' ? [i] : [])
  expect(out[0]).toEqual({ id: 0, audience: 'male' })
  for (const side of ['male', 'female']) expect(out.filter(c => c.audience === side)).toEqual(list.filter(c => c.audience === side))
  at.slice(1).forEach((p, i) => { expect(p - at[i]!).toBeGreaterThan(3); expect(p - at[i]!).toBeLessThan(8) })
  expect(mixAudience([])).toEqual([])
})
