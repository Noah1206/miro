import { and, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm'
import { analyticsEvents, characterBookmarks, characterLikes, characters, db, roleplaySessions, userSettings, users } from '@miro/db'
import { revisionEffective } from '@/lib/legal/revisions'
import { interest, recommend, tasteDirective, type Past, type TasteCard } from './taste-score'
import { asUndoReason, type UndoReason } from './undo-reasons'

/**
 * 1/1 사용자: 취향 맞춤(작품 추천·답변) — 켜는 버튼 없이 저절로 된다. 처리방침 개정 시행일부터, 만 14세 미만과 설정에서 끈 사람은 빼고.
 * 대화 내용은 읽지 않는다. 언베일을 켠 방과 성인 전용 작품의 기록은 세지 않는다(privacy.ts 1항과 같아야 한다).
 */
export const TASTE_FROM = '2027-01-31'
export const tasteLive = (now = new Date()) => revisionEffective('privacy', TASTE_FROM, now)

export async function tasteSetting(userId: string): Promise<{ on: boolean; child: boolean }> {
  const [u] = await db.select({ child: users.under14, on: userSettings.tasteEnabled }).from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id)).where(eq(users.id, userId)).limit(1)
  return { on: u?.on ?? true, child: u?.child ?? true }
}
export async function mayUseTaste(userId: string): Promise<boolean> {
  if (!tasteLive()) return false
  const s = await tasteSetting(userId)
  return s.on && !s.child
}
/** 끄면 그동안 고른 이유도 바로 지운다. */
export async function setTaste(userId: string, on: boolean): Promise<void> {
  await db.transaction(async tx => {
    await tx.insert(userSettings).values({ userId, tasteEnabled: on }).onConflictDoUpdate({ target: userSettings.userId, set: { tasteEnabled: on } })
    if (!on) await tx.update(analyticsEvents).set({ props: sql`${analyticsEvents.props} - 'reason'` })
      .where(and(eq(analyticsEvents.userId, userId), eq(analyticsEvents.event, 'reply_undone')))
  })
}

const day = sql`(${analyticsEvents.createdAt} at time zone 'Asia/Seoul')::date`
/** 언베일을 켠 적 없는 방 + 성인 전용이 아닌 작품 + 초안이 아닌 방만. */
const countable = and(isNull(roleplaySessions.adultSince), eq(roleplaySessions.draft, false), isNull(roleplaySessions.deletedAt), eq(characters.adultOnly, false))

async function history(userId: string): Promise<Past[]> {
  const [rooms, days, undone, likes, saves] = await Promise.all([
    db.select({ id: roleplaySessions.characterId, turns: sql<number>`sum(${roleplaySessions.turnCount})::int`, last: sql<string>`max(${roleplaySessions.lastInteractionAt})` })
      .from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
      .where(and(eq(roleplaySessions.userId, userId), countable)).groupBy(roleplaySessions.characterId),
    db.select({ id: roleplaySessions.characterId, n: sql<number>`count(distinct ${day})::int` }).from(analyticsEvents)
      .innerJoin(roleplaySessions, sql`${roleplaySessions.id}::text = ${analyticsEvents.props}->>'sessionId'`).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
      .where(and(eq(analyticsEvents.userId, userId), eq(analyticsEvents.event, 'rp_message_sent'), eq(roleplaySessions.userId, userId), countable)).groupBy(roleplaySessions.characterId),
    db.select({ id: sql<string>`${analyticsEvents.props}->>'characterId'`, n: sql<number>`count(*)::int` }).from(analyticsEvents)
      .where(and(eq(analyticsEvents.userId, userId), eq(analyticsEvents.event, 'reply_undone'))).groupBy(sql`1`),
    db.select({ id: characterLikes.characterId }).from(characterLikes).innerJoin(characters, eq(characters.id, characterLikes.characterId)).where(and(eq(characterLikes.userId, userId), eq(characters.adultOnly, false))),
    db.select({ id: characterBookmarks.characterId }).from(characterBookmarks).innerJoin(characters, eq(characters.id, characterBookmarks.characterId)).where(and(eq(characterBookmarks.userId, userId), eq(characters.adultOnly, false))),
  ])
  const past = new Map<string, Past>()
  const at = (id: string) => past.get(id) ?? past.set(id, { characterId: id, turns: 0, days: 0, liked: false, saved: false, undone: 0, stale: false }).get(id)!
  for (const r of rooms) Object.assign(at(r.id), { turns: r.turns, stale: Date.now() - new Date(r.last).getTime() > 86_400_000 })
  for (const r of days) at(r.id).days = r.n
  for (const r of undone) if (r.id && past.has(r.id)) at(r.id).undone = r.n
  for (const r of likes) at(r.id).liked = true
  for (const r of saves) at(r.id).saved = true
  return [...past.values()]
}

/** 내가 좋아한 작품을 10턴 넘게 한 다른 회원들이 10턴 넘게 한 작품 → 사람 수. 한두 사람의 취향이 비치지 않게 세 명부터 센다. */
async function playedTogether(userId: string, liked: string[]): Promise<Map<string, number>> {
  if (!liked.length) return new Map()
  const fans = db.selectDistinct({ id: roleplaySessions.userId }).from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .innerJoin(users, eq(users.id, roleplaySessions.userId)).leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(inArray(roleplaySessions.characterId, liked), ne(roleplaySessions.userId, userId), gt(roleplaySessions.turnCount, 10), countable,
      eq(users.under14, false), isNull(users.deletedAt), sql`coalesce(${userSettings.tasteEnabled}, true)`))
  const n = sql<number>`count(distinct ${roleplaySessions.userId})::int`
  const rows = await db.select({ id: roleplaySessions.characterId, n }).from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .where(and(inArray(roleplaySessions.userId, fans), gt(roleplaySessions.turnCount, 10), countable)).groupBy(roleplaySessions.characterId).having(sql`${n} >= 3`)
  return new Map(rows.map(r => [r.id, r.n]))
}

/** 홈 탐색 격자의 순서. null = 아직 취향을 모르거나 쓰면 안 되는 사람(지금까지의 순서 그대로). */
export async function recommendFor<T extends TasteCard>(userId: string, cards: T[], audience: 'male' | 'female'): Promise<T[] | null> {
  if (!(await mayUseTaste(userId))) return null
  const past = await history(userId)
  const same = new Set(cards.filter(c => !c.audience || c.audience === audience).map(c => c.id))
  const liked = past.filter(p => same.has(p.characterId) && interest(p) > 1).sort((a, b) => interest(b) - interest(a)).slice(0, 10).map(p => p.characterId)
  return recommend(cards, past, await playedTogether(userId, liked), audience)
}

/** 최근 90일 동안 되돌리며 고른 이유로 만든 답변 지시. 없으면 빈 글. */
export async function tasteLine(userId: string, pace?: string): Promise<string> {
  if (!(await mayUseTaste(userId))) return ''
  const reason = sql<string>`${analyticsEvents.props}->>'reason'`
  const rows = await db.select({ reason, n: sql<number>`count(*)::int` }).from(analyticsEvents)
    .where(and(eq(analyticsEvents.userId, userId), eq(analyticsEvents.event, 'reply_undone'), gt(analyticsEvents.createdAt, new Date(Date.now() - 90 * 86_400_000)), sql`${analyticsEvents.props} ? 'reason'`))
    .groupBy(sql`1`)
  const counts: Partial<Record<UndoReason, number>> = {}
  for (const r of rows) { const id = asUndoReason(r.reason); if (id) counts[id] = r.n }
  return tasteDirective(counts, pace)
}
