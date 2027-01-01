import { and, eq, sql } from 'drizzle-orm'
import { conversationRequests, db, roleplaySessions } from '@miro/db'

/** 초안 무료 대화에 쓰는 모델 — 공개 이벤트 무료권(creator-reward PASS_MODEL, 1/1 부터 Opus)과 따로다. */
export const DRAFT_MODEL = 'gemini-carbon'
/** 12/26 초안으로 대화해 보기 — 카본으로 작품마다 2턴(12/26 사용자: 10 → 2), 한 사람이 하루 30턴까지 무료. 끝난 턴만 세므로 실패한 턴은 줄지 않는다. */
export const DRAFT_FREE = { perWork: 2, perDay: 30 } as const
export async function draftTurnsLeft(userId: string, characterId: string): Promise<number> {
  const [r] = await db.select({
    work: sql<number>`(count(*) filter (where ${roleplaySessions.characterId} = ${characterId}))::int`,
    day: sql<number>`(count(*) filter (where ${conversationRequests.createdAt} > now() - interval '1 day'))::int`,
  }).from(conversationRequests).innerJoin(roleplaySessions, eq(roleplaySessions.id, conversationRequests.sessionId))
    .where(and(eq(roleplaySessions.userId, userId), eq(roleplaySessions.draft, true), eq(conversationRequests.status, 'completed')))
  return Math.max(0, Math.min(DRAFT_FREE.perWork - (r?.work ?? 0), DRAFT_FREE.perDay - (r?.day ?? 0)))
}
