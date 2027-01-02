import { and, eq, isNull } from 'drizzle-orm'
import { db, roleplaySessions } from '@miro/db'

/** 이 작품으로 진행 중인 대화방이 있는지 — 있으면 소개 페이지가 '처음부터 다시 하기'(다회차)를 보인다. */
export async function hasActiveRun(characterId: string, userId: string): Promise<boolean> {
  const [row] = await db.select({ id: roleplaySessions.id }).from(roleplaySessions)
    .where(and(eq(roleplaySessions.userId, userId), eq(roleplaySessions.characterId, characterId), eq(roleplaySessions.status, 'active'), isNull(roleplaySessions.deletedAt)))
    .limit(1)
  return !!row
}
