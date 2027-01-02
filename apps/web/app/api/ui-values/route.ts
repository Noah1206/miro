import { and, eq, isNull } from 'drizzle-orm'
import { db, characters } from '@miro/db'
import { currentUser } from '@/lib/auth'
import { isUuid } from '@/lib/uuid'
import { saveUiValues } from '@/lib/ui-values'
import { takeUserQuota } from '@/lib/usage/user-quota'

/** 1/2 대화방의 제작자 화면이 저장한 값을 계정에 남긴다(components/ui-inline 이 0.4초 모아 보낸다). 로그인한 사람의 자기 값만. */
export async function POST(req: Request) {
  const user = await currentUser()
  if (!user) return new Response(null, { status: 401 })
  const text = await req.text()
  if (text.length > 70_000) return new Response(null, { status: 413 })
  let body: { workId?: unknown; set?: unknown }
  try { body = JSON.parse(text) } catch { return new Response(null, { status: 400 }) }
  if (!body || !isUuid(body.workId) || !body.set || typeof body.set !== 'object' || Array.isArray(body.set)) return new Response(null, { status: 400 })
  if (!(await takeUserQuota(user.id, 'ui_values', [{ ms: 60_000, max: 90 }, { ms: 86_400_000, max: 5000 }]))) return new Response(null, { status: 429 })
  const [work] = await db.select({ id: characters.id }).from(characters).where(and(eq(characters.id, body.workId), isNull(characters.deletedAt))).limit(1)
  if (!work) return new Response(null, { status: 404 })
  return new Response(null, { status: await saveUiValues(user.id, work.id, body.set as Record<string, unknown>) ? 204 : 413 })
}
