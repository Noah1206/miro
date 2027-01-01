'use server'

import { attendanceStatus } from '@/lib/attendance'
import { createRoleplaySession } from '@/lib/simulation/start'
import { revalidatePath } from 'next/cache'
import { and, eq, isNull, ne, sql } from 'drizzle-orm'
import { characters, db, messages, roleplaySessions } from '@miro/db'
import { requireUser } from '@/lib/auth'
import { msg } from '@/lib/i18n'
import { changeStoryDate, type StoryDateResult } from '@/lib/simulation/story-date'
import { undoLastTurn } from '@/lib/simulation/reroll'
import { isUuid } from '@/lib/uuid'
import { track } from '@/lib/analytics/track'
import { mayUseTaste } from '@/lib/taste'
import { asUndoReason } from '@/lib/undo-reasons'

// 캐릭터챗 한 턴은 스트리밍 경로(/api/turn)로 간다(10/9) — 서버 액션은 답을 받는 대로 보낼 수 없다.

/**
 * 11/19 사용자: 마지막 턴 되돌리기 — 그 답과 보낸 말을 지우고(세계·관계·기억도 그 턴 전으로) 보낸 말은 입력창에 돌려준다.
 * 다시 받기와 달리 차감은 돌려주지 않는다.
 * 1/1 되돌린 사실을 기록한다(turn_undos 는 방마다 마지막 턴뿐이라 셀 수 없다). 이유는 처리방침 개정 시행일부터.
 */
export async function undoTurn(sessionId: string, replyId: string, reason?: string): Promise<{ ok: true; input: string; messageIds: string[] } | { ok: false; error: string }> {
  const user = await requireUser()
  const r = await undoLastTurn(user.id, sessionId, replyId, { refund: false })
  if (r.ok) void recordUndo(user.id, sessionId, asUndoReason(reason)).catch(() => {})
  return r.ok ? { ok: true, input: r.input, messageIds: r.messageIds } : { ok: false, error: msg('이 답은 지금 되돌릴 수 없어요.') }
}

async function recordUndo(userId: string, sessionId: string, reason: string | null) {
  const [s] = await db.select({ characterId: roleplaySessions.characterId, turn: roleplaySessions.turnCount, adultSince: roleplaySessions.adultSince, adultOnly: characters.adultOnly })
    .from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId)).where(eq(roleplaySessions.id, sessionId)).limit(1)
  if (!s) return
  if (s.adultSince || s.adultOnly) return track(userId, 'reply_undone', { turn: s.turn + 1, unveil: true })
  await track(userId, 'reply_undone', { turn: s.turn + 1, sessionId, characterId: s.characterId, ...(reason && await mayUseTaste(userId) ? { reason } : {}) })
}

/** 12/29 알파가 모자랄 때 — 오늘 출석을 아직 안 했는지(출석 안내를 먼저 보여 준다). */
export async function canAttendToday(): Promise<boolean> {
  const user = await requireUser()
  return !(await attendanceStatus(user.id)).checkedToday
}

export async function setStoryDate(sessionId: string, date: string, expectedDate: string | null): Promise<StoryDateResult> {
  const user = await requireUser()
  const result = await changeStoryDate(sessionId, user.id, date, expectedDate)
  if (result.ok) revalidatePath(`/chat/${sessionId}`)
  return result
}

/**
 * 갤러리(11/8) — 만든 사람이 넣은 상황별 사진(characters.situation_images) 중 이 사용자가 이 캐릭터와의 대화에서 본 것(해금)만 사진을 준다.
 * 해금 = 어느 대화방이든 그 사진이 채팅에 떴던 기록(messages kind=photo). 사진 주소의 ?v= 는 다시 올리면 바뀌어서 떼고 비교한다.
 * 언베일 전용 사진은 언베일 방에서만 선명하게(blurred) — 일반 방에선 흐리게 보인다.
 */
export async function roomGallery(sessionId: string): Promise<{ items: Array<{ image: string | null; blurred: boolean }> }> {
  const user = await requireUser()
  if (!isUuid(sessionId)) return { items: [] }
  const [s] = await db.select({ characterId: roleplaySessions.characterId, adultSince: roleplaySessions.adultSince, images: characters.situationImages })
    .from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, user.id), isNull(roleplaySessions.deletedAt))).limit(1)
  if (!s?.images.length) return { items: [] }
  const base = (u: string) => u.split('?')[0]!
  const shown = new Set((await db.select({ content: messages.content }).from(messages)
    .innerJoin(roleplaySessions, eq(roleplaySessions.id, messages.sessionId))
    .where(and(eq(roleplaySessions.userId, user.id), eq(roleplaySessions.characterId, s.characterId), eq(messages.kind, 'photo'), isNull(messages.hiddenAt))))
    .map(m => base(m.content)))
  return { items: s.images.map(e => shown.has(base(e.image)) ? { image: e.image, blurred: !!e.adult && !s.adultSince } : { image: null, blurred: false }) }
}

/**
 * 11/24 사용자: 같은 캐릭터로 새 대화방 — 지금 방은 지우지 않고 대화 목록에 남긴 채(보관) 처음부터 새 방을 연다.
 * 캐릭터 상세의 '새로 대화'와 같은 길(createRoleplaySession fresh). 언베일 여부는 방이 아니라 턴마다 정하므로 여기서 가리지 않는다.
 */
export async function startNewRoom(sessionId: string): Promise<{ sessionId: string } | { error: string }> {
  const user = await requireUser()
  if (!isUuid(sessionId)) return { error: msg('대화방을 찾을 수 없어요.') }
  const [room] = await db.select({ characterId: roleplaySessions.characterId }).from(roleplaySessions)
    .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, user.id), isNull(roleplaySessions.deletedAt))).limit(1)
  if (!room) return { error: msg('대화방을 찾을 수 없어요.') }
  if (await (await import('@/lib/consent-gate')).consentRedirect(user.id)) return { error: msg('지금은 새 대화방을 열 수 없어요. 잠시 뒤 다시 시도해 주세요.') }   // 12/4 보안: 가입 동의 전에는 방을 열지 않는다
  try {
    const started = await createRoleplaySession(user.id, room.characterId, { fresh: true, unveil: false })
    return { sessionId: started.sessionId }
  } catch { return { error: msg('지금은 새 대화방을 열 수 없어요. 잠시 뒤 다시 시도해 주세요.') } }
}

export type CharacterRoom = { id: string; createdAt: string; lastAt: string; turns: number; preview: string | null; current: boolean }
/** 11/26 사용자: 같은 캐릭터의 대화방들 — 대화 목록에는 캐릭터당 한 줄만 두고, 채팅방 메뉴에서 이 목록으로 오간다. */
export async function listCharacterRooms(sessionId: string): Promise<CharacterRoom[]> {
  const user = await requireUser()
  if (!isUuid(sessionId)) return []
  const [room] = await db.select({ characterId: roleplaySessions.characterId }).from(roleplaySessions)
    .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, user.id), isNull(roleplaySessions.deletedAt))).limit(1)
  if (!room) return []
  const rows = await db.execute<{ id: string; created_at: string; last_at: string; turns: number; preview: string | null }>(sql`
    SELECT r.id, r.created_at, r.last_interaction_at AS last_at, r.turn_count AS turns,
      (SELECT left(m.content, 80) FROM messages m WHERE m.session_id = r.id AND m.hidden_at IS NULL AND m.kind = 'text' ORDER BY m.created_at DESC LIMIT 1) AS preview
    FROM roleplay_sessions r WHERE r.user_id = ${user.id}::uuid AND r.character_id = ${room.characterId}::uuid AND r.deleted_at IS NULL
    ORDER BY r.last_interaction_at DESC LIMIT 30`)
  return [...rows].map(r => ({ id: r.id, createdAt: new Date(r.created_at).toISOString(), lastAt: new Date(r.last_at).toISOString(), turns: r.turns, preview: r.preview, current: r.id === sessionId }))
}

/** 11/26 다른 대화방으로 옮길 때 — 그 방을 진행 중으로, 같은 캐릭터의 다른 방은 보관으로(대화 목록엔 진행 중인 방 한 줄). */
export async function openCharacterRoom(fromSessionId: string, toSessionId: string): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser()
  if (![fromSessionId, toSessionId].every(isUuid)) return { error: msg('대화방을 찾을 수 없어요.') }
  const rows = await db.select({ id: roleplaySessions.id, characterId: roleplaySessions.characterId }).from(roleplaySessions)
    .where(and(eq(roleplaySessions.userId, user.id), isNull(roleplaySessions.deletedAt), sql`${roleplaySessions.id} in (${fromSessionId}::uuid, ${toSessionId}::uuid)`))
  const target = rows.find(r => r.id === toSessionId), from = rows.find(r => r.id === fromSessionId)
  if (!target || !from || target.characterId !== from.characterId) return { error: msg('대화방을 찾을 수 없어요.') }
  await db.update(roleplaySessions).set({ status: 'archived' }).where(and(eq(roleplaySessions.userId, user.id), eq(roleplaySessions.characterId, target.characterId), ne(roleplaySessions.id, toSessionId), isNull(roleplaySessions.deletedAt)))
  await db.update(roleplaySessions).set({ status: 'active', lastInteractionAt: new Date() }).where(eq(roleplaySessions.id, toSessionId))
  return { ok: true }
}
