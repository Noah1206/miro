import { and, eq, sql } from 'drizzle-orm'
import { db, userUiValues } from '@miro/db'
import { UI_KEY } from '@miro/domain'

/** 1/2 제작자 JSX 화면이 저장한 값(useUserValue) — 사람 × 작품마다 50개, 합쳐 64KB 까지. */
const KEYS = 50, BYTES = 64_000
export async function loadUiValues(userId: string, characterId: string): Promise<Record<string, unknown>> {
  const [row] = await db.select({ values: userUiValues.values }).from(userUiValues).where(and(eq(userUiValues.userId, userId), eq(userUiValues.characterId, characterId))).limit(1)
  return row?.values ?? {}
}
/** set 의 키만 바꾼다(null = 지움) — 두 기기가 서로 다른 키를 저장해도 지워지지 않는다. 한도를 넘으면 아무것도 바꾸지 않고 false. */
export async function saveUiValues(userId: string, characterId: string, set: Record<string, unknown>): Promise<boolean> {
  const entries = Object.entries(set)
  if (!entries.length || entries.length > KEYS || entries.some(([k]) => !UI_KEY.test(k))) return false
  return db.transaction(async tx => {
    await tx.insert(userUiValues).values({ userId, characterId }).onConflictDoNothing()
    const at = and(eq(userUiValues.userId, userId), eq(userUiValues.characterId, characterId))
    const [row] = await tx.select({ values: userUiValues.values }).from(userUiValues).where(at).for('update')
    const next = { ...row?.values }
    for (const [k, v] of entries) if (v === null || v === undefined) delete next[k]; else next[k] = v
    if (Object.keys(next).length > KEYS || Buffer.byteLength(JSON.stringify(next)) > BYTES) return false
    await tx.update(userUiValues).set({ values: next, updatedAt: sql`now()` }).where(at)
    return true
  })
}
