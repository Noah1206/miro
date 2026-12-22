import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db, sql, users, eq } from '@miro/db'
import { betaMinutes, betaReference, grantBeta, revokeBeta, spendBetaMinute } from '../speech/beta'
import { testDatabaseUrl } from '../../../../tooling/test-database'

/** 12/22 베타(음성 전용 재화) — 무료 체험 없음, 결제 한 건 한 번, 1분에 한 번만 차감, 환불은 안 쓴 분만. */
const suite = process.env.DATABASE_URL ? describe : describe.skip
const u = randomUUID()
suite('beta voice minutes', () => {
  beforeAll(async () => { testDatabaseUrl(process.env.DATABASE_URL); await db.insert(users).values({ id: u, email: `${u}@example.test` }) })
  afterAll(async () => { await db.delete(users).where(eq(users.id, u)) })

  it('starts at zero, charges each minute once, and refunds only unused minutes', async () => {
    expect(await betaMinutes(u)).toBe(0)   // 체험 없음 — 읽어도 생기지 않는다
    expect(await spendBetaMinute(u, 1)).toBe(false)

    const ref = betaReference('test', `pay-${u}`)
    expect((await grantBeta(u, ref, 10)).granted).toBe(true)
    expect((await grantBeta(u, ref, 10)).granted).toBe(false)   // 같은 결제는 한 번만
    expect(await betaMinutes(u)).toBe(10)

    expect(await spendBetaMinute(u, 100)).toBe(true)
    expect(await spendBetaMinute(u, 100)).toBe(true)   // 같은 분은 두 번 빼지 않는다
    expect(await betaMinutes(u)).toBe(9)

    expect((await revokeBeta(ref)).revoked).toBe(9)   // 쓴 1분은 남기고 9분만 거둔다
    expect(await betaMinutes(u)).toBe(0)
    expect(await spendBetaMinute(u, 999)).toBe(false)   // 모자라면 false
    const [row] = await db.execute<{ n: string }>(sql`SELECT sum(charged)::text n FROM speech_credit_allocations WHERE user_id=${u}`)
    expect(Number(row?.n)).toBe(60)
  })
})
