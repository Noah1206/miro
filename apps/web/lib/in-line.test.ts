import { describe, expect, it } from 'vitest'
import { inLine } from './in-line'

describe('inLine', () => {
  it('runs jobs one at a time, retries only an overloaded provider, and keeps the line moving after a failure', async () => {
    const log: string[] = []
    let busy = 0, tries = 0
    const job = (name: string, fail?: string) => async () => {
      if (++busy > 1) log.push('overlap')
      await new Promise(r => setTimeout(r, 2))
      busy--
      if (fail && tries++ < 1) throw new Error(fail)
      log.push(name)
      return name
    }
    const results = await Promise.allSettled([
      inLine(job('a')),
      inLine(job('b', 'ai unavailable after 0 attempts: provider_overloaded'), [1]),
      inLine(async () => { throw new Error('invalid_schema') }, [1]),
      inLine(job('d')),
    ])
    expect(log).toEqual(['a', 'b', 'd'])
    expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled', 'rejected', 'fulfilled'])
  })
})
