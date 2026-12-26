import { fileURLToPath } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import { testDatabaseUrl } from './tooling/test-database'

const database = testDatabaseUrl(process.env.TEST_DATABASE_URL ?? (process.env.CI ? process.env.DATABASE_URL : undefined))

/** MIRO_TESTS=unit: DB 를 안 쓰는 테스트만, 파일을 동시에. MIRO_TESTS=db: DB 를 함께 쓰는 DB_TESTS 만, 한 파일씩. 없으면 전부 한 파일씩(예전 그대로). */
const only = process.env.MIRO_TESTS
// 이름이 .integration. 이 아닌데 DB 를 쓰는 파일은 여기 적는다 — 빠뜨리면 unit 에서 조용히 건너뛰므로 tooling/test-groups.test.ts 가 잡는다.
export const DB_TESTS = ['**/*.integration.test.ts', 'tooling/voice/import.test.ts']
const all = ['packages/**/*.test.ts', 'apps/web/**/*.test.ts', 'apps/admin/**/*.test.ts', 'tooling/**/*.test.ts']

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./apps/web', import.meta.url)) },
  },
  test: {
    // Legacy fixtures explicitly test the previous policy. Rollout tests opt into the new product default.
    // unit 에서는 DB 주소를 비운다 — DB 를 쓰는 테스트가 섞여 들어와 동시에 같은 표를 건드리지 못하게.
    env: { DATABASE_URL: only === 'unit' ? '' : database ?? '', MIRO_CHARACTER_AGENCY_MODE: 'off', MIRO_AGENCY_DEFAULT_POLICY: 'legacy:v1',
      MIRO_FEATURE_STRICT_CONVERSATION_REVIEW: '1' },
    include: only === 'db' ? DB_TESTS : all,
    exclude: [...configDefaults.exclude, ...(only === 'unit' ? DB_TESTS : [])],
    fileParallelism: only === 'unit',
    ...(only === 'unit' ? { maxWorkers: 4, minWorkers: 1 } : {}),
    environment: 'node',
  },
})
