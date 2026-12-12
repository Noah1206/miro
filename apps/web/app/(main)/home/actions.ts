'use server'
import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { setHomeUnveilFor } from '@/lib/home-mode'

export async function setHomeUnveil(enabled: boolean, agreed = false) {
  const user = await requireUser()
  const result = await setHomeUnveilFor(user.id, enabled === true, agreed === true)
  if (!result.ok && result.reason === 'verification') {
    const jar = await cookies()
    jar.set('miro_home_verify', user.id, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 600 })
  }
  if (result.ok) { (await cookies()).delete('miro_home_verify'); revalidatePath('/home'); revalidatePath('/archive') }
  return result
}

export type SupportLine = { id: string; from: 'me' | 'miro'; text: string; at: string }

/**
 * 12/12 사용자: 문의 채팅(외부 상담 서비스 없이 직접) — 홈 오른쪽 아래 말풍선 버튼.
 * 구조는 공개 상담 도구들이 공통으로 쓰는 가장 작은 모양: 대화 = 회원 한 명, 메시지 = 보낸 쪽·글·시각·읽은 시각.
 * 실시간은 창이 열려 있는 동안 몇 초마다 다시 읽는 방식(소켓 없음). 운영자는 관리자 콘솔 '문의'에서 답한다.
 */
export async function supportLoad(): Promise<SupportLine[]> {
  const user = await requireUser()
  const { and, asc, eq, isNull } = await import('drizzle-orm')
  const { db, supportMessages } = await import('@miro/db')
  // 창을 열어 읽은 것으로 — 운영자 답장의 '안 읽음' 표시를 지운다.
  await db.update(supportMessages).set({ readAt: new Date() }).where(and(eq(supportMessages.userId, user.id), eq(supportMessages.sender, 'operator'), isNull(supportMessages.readAt)))
  const rows = await db.select().from(supportMessages).where(eq(supportMessages.userId, user.id)).orderBy(asc(supportMessages.createdAt)).limit(300)
  return rows.map(r => ({ id: r.id, from: r.sender === 'user' ? 'me' as const : 'miro' as const, text: r.body, at: r.createdAt.toISOString() }))
}

/** 메시지 하나 보내기 — 저장하고 운영자 채널에 알린다(알림 실패는 저장을 막지 않는다). 하루 30건. */
export async function supportSend(text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  const body = String(text ?? '').trim().slice(0, 1000)
  if (body.length < 2) return { ok: false, error: '내용을 조금 더 적어 주세요.' }
  const { takeUserQuota } = await import('@/lib/usage/user-quota')
  if (!(await takeUserQuota(user.id, 'feedback', [{ ms: 86_400_000, max: 30 }]))) return { ok: false, error: '오늘은 더 보낼 수 없어요. 내일 다시 보내 주세요.' }
  const { db, supportMessages } = await import('@miro/db')
  await db.insert(supportMessages).values({ userId: user.id, sender: 'user', body })
  const { postOperatorNote } = await import('@/lib/ops/alerts')
  void postOperatorNote(`[문의] ${user.displayName ?? '이름 없음'} · ${user.email ?? '이메일 없음'}\n${body}\n답장: 관리자 콘솔 › 문의`).catch(() => {})
  return { ok: true }
}
