import { isNull } from 'drizzle-orm'
import { db, sessionNovels } from '@miro/db'

// 12/15 사용자: 웹소설로 만들기 기능 삭제 — 화면·API 를 지웠다. 결말 기록(엔딩 카드·엔딩 모음)만 남는다.

/** 대화방이 처음 결말에 닿았을 때만 남긴다 — 처음 결말이 이긴다. 새로 남겼으면 true. */
export async function recordEnding(sessionId: string, userId: string, title: string, turnIndex: number): Promise<boolean> {
  const rows = await db.insert(sessionNovels).values({ sessionId, userId, endingTitle: title, endingTurn: turnIndex, endedAt: new Date() })
    .onConflictDoUpdate({ target: sessionNovels.sessionId, set: { endingTitle: title, endingTurn: turnIndex, endedAt: new Date(), updatedAt: new Date() },
      where: isNull(sessionNovels.endingTitle) })
    .returning({ id: sessionNovels.sessionId })
  return rows.length > 0
}
