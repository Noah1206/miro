import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { DB_TESTS } from '../vitest.config'

/** DB 가 없으면 건너뛰는 테스트가 '동시에' 묶음에 있으면 CI 에서도 조용히 안 돈다 — DB_TESTS 에 적게 한다. */
it('DB 가 있어야 도는 테스트는 모두 DB 묶음에 있다', () => {
  const files = execFileSync('git', ['ls-files', '*.test.ts'], { encoding: 'utf8' }).trim().split('\n')
  const missed = files.filter(f => !f.includes('.integration.') && !DB_TESTS.includes(f)
    && /(skipIf|runIf)\([^)\n]*DATABASE_URL/.test(readFileSync(f, 'utf8')))
  expect(missed).toEqual([])
})
