import { asc, eq, sql } from 'drizzle-orm'
import { db, supportMessages, users } from '@miro/db'

/** 12/12 문의 채팅 — 회원별 대화 목록. 답이 필요한 대화(마지막 말이 회원)가 위로, 그 안에서는 최근 순. */
export async function listSupportThreads() {
  const rows = await db.execute<{ user_id: string; email: string | null; name: string | null; last_body: string; last_sender: string; last_at: Date; waiting: number }>(sql`
    select m.user_id, u.email, u.display_name as name, l.body as last_body, l.sender as last_sender, l.created_at as last_at,
      (select count(*)::int from support_messages w where w.user_id = m.user_id and w.sender = 'user'
        and w.created_at > coalesce((select max(o.created_at) from support_messages o where o.user_id = m.user_id and o.sender = 'operator'), 'epoch')) as waiting
    from (select distinct user_id from support_messages) m
    join users u on u.id = m.user_id
    join lateral (select body, sender, created_at from support_messages s where s.user_id = m.user_id order by created_at desc limit 1) l on true
    order by (l.sender <> 'operator') desc, l.created_at desc limit 200`)
  return [...rows]
}

export async function supportThread(userId: string) {
  const [user] = await db.select({ id: users.id, email: users.email, name: users.displayName, createdAt: users.createdAt }).from(users).where(eq(users.id, userId)).limit(1)
  if (!user) return null
  const messages = await db.select().from(supportMessages).where(eq(supportMessages.userId, userId)).orderBy(asc(supportMessages.createdAt)).limit(500)
  return { user, messages }
}

/** 운영자 답장 저장 + 회원 기기 알림(운영 웹 서버에 부탁 — 실패해도 답장은 남는다). */
export async function replySupport(userId: string, body: string) {
  await db.insert(supportMessages).values({ userId, sender: 'operator', body })
  const secret = process.env.CRON_SECRET
  if (!secret) return
  const url = (process.env.MIRO_PRESENCE_URL ?? 'http://127.0.0.1:3100/api/presence').replace('/api/presence', '/api/support/notify')
  await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: JSON.stringify({ userId, text: body }), signal: AbortSignal.timeout(4000) }).catch(() => {})
}
