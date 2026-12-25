'use server'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { listSessions, softDelete, type ArchiveCursor, type ArchiveChannel } from '@/lib/ops/archive'
import { track } from '@/lib/analytics/track'

/** 대화 목록 다음 페이지. 이름 검색 입력칸은 없앴다(2026-09-30 요청). */
export async function loadArchivePage(cursor?: ArchiveCursor, channel:ArchiveChannel='chat') {
  const user = await requireUser()
  const ch = channel === 'dm' ? 'dm' : 'chat'
  // 12/25 틀린 커서(브라우저가 고친 값)는 서버 오류 대신 첫 쪽으로.
  return listSessions(user.id, { cursor, channel: ch }).catch(e => { if ((e as Error)?.message === 'Invalid archive cursor') return listSessions(user.id, { channel: ch }); throw e })
}

/** n50 — 삭제 확정. 동일 요청 반복은 이미 처리된 상태로 응답한다. */
export async function confirmDelete(sessionId: string) {
  const u = await requireUser()
  const r = await softDelete(u.id, sessionId)
  if (r === 'deleted') void track(u.id, 'session_deleted', { sessionId })
  revalidatePath('/archive')
  redirect('/archive?deleted=1')
}
