import { and, eq, isNull } from 'drizzle-orm'
import { db, characters, roleplaySessions } from '@miro/db'
import { currentUser } from '@/lib/auth'
import { kitKey, roomKit } from '@/lib/ui-kit'
import { isUuid } from '@/lib/uuid'

/**
 * 1/2 대화방이 그릴 제작자 화면 코드 — 페이지에 싣지 않고 따로 받는다. 대화방은 답이 올 때마다 페이지를 다시 받아서, 코드가 길면 매번 같은 것을 내려받았다.
 * 주소의 v 는 코드의 지문이라 코드가 바뀌면 주소도 바뀐다. 그 방의 주인만.
 */
export async function GET(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params, user = await currentUser()
  if (!user || !isUuid(sessionId)) return new Response(null, { status: 404 })
  const [row] = await db.select({ ui: characters.uiComponents }).from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, user.id), isNull(roleplaySessions.deletedAt))).limit(1)
  const kit = row ? await roomKit(row.ui) : null
  if (!kit) return new Response(null, { status: 404 })
  const same = new URL(req.url).searchParams.get('v') === kitKey(row!.ui)
  return Response.json(kit, { headers: { 'cache-control': same ? 'private, max-age=31536000, immutable' : 'no-store' } })
}
