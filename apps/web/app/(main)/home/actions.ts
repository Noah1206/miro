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

export type SupportLine = { id: string; from: 'me' | 'miro' | 'bot'; text: string; image: string | null; at: string }

/**
 * 12/12 사용자: 문의 채팅(외부 상담 서비스 없이 직접) — 화면 오른쪽 아래 말풍선 버튼.
 * 구조는 공개 상담 도구들이 공통으로 쓰는 가장 작은 모양: 대화 = 회원 한 명, 메시지 = 보낸 쪽·글·사진·시각·읽은 시각.
 * 새 답장은 SSE(/api/support/stream)로 바로 알린다. 운영자는 관리자 콘솔 '문의'에서 답한다.
 */
export async function supportLoad(): Promise<SupportLine[]> {
  const user = await requireUser()
  const { and, asc, eq, isNull, ne } = await import('drizzle-orm')
  const { db, supportMessages } = await import('@miro/db')
  // 창을 열어 읽은 것으로 — 운영자·자동 답변의 '안 읽음' 표시를 지운다.
  await db.update(supportMessages).set({ readAt: new Date() }).where(and(eq(supportMessages.userId, user.id), ne(supportMessages.sender, 'user'), isNull(supportMessages.readAt)))
  const rows = await db.select().from(supportMessages).where(eq(supportMessages.userId, user.id)).orderBy(asc(supportMessages.createdAt)).limit(300)
  return rows.map(r => ({ id: r.id, from: r.sender === 'user' ? 'me' as const : r.sender === 'bot' ? 'bot' as const : 'miro' as const, text: r.body, image: r.image, at: r.createdAt.toISOString() }))
}

/** 메시지 하나 보내기(글, 또는 사진과 글) — 저장하고 운영자 채널에 알린다. 자주 묻는 질문이면 자동 답변이 먼저 답한다. 하루 30건. */
export async function supportSend(text: string, image: string | null = null): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  const body = String(text ?? '').trim().slice(0, 1000)
  const { isOwnImageUrl } = await import('@/lib/storage/own-url')
  const photo = typeof image === 'string' && isOwnImageUrl(image) ? image : null
  if (body.length < 2 && !photo) return { ok: false, error: '내용을 조금 더 적어 주세요.' }
  const { takeUserQuota } = await import('@/lib/usage/user-quota')
  if (!(await takeUserQuota(user.id, 'feedback', [{ ms: 86_400_000, max: 30 }]))) return { ok: false, error: '오늘은 더 보낼 수 없어요. 내일 다시 보내 주세요.' }
  const { db, supportMessages } = await import('@miro/db')
  await db.insert(supportMessages).values({ userId: user.id, sender: 'user', body, image: photo })
  const [{ postOperatorNote }, { autoReply }, { afterResponse }] = await Promise.all([import('@/lib/ops/alerts'), import('@/lib/support'), import('@/lib/defer')])
  void postOperatorNote(`[문의] ${user.displayName ?? '이름 없음'} · ${user.email ?? '이메일 없음'}\n${body || '(사진)'}${photo ? '\n(사진 첨부)' : ''}\n답장: 관리자 콘솔 › 문의`).catch(() => {})
  if (body.length >= 2) void afterResponse(() => autoReply(user.id, body))
  return { ok: true }
}

/** 문의에 붙일 사진 올리기 — 캐릭터 사진과 같은 검증(형식·5MB·하루 한도). */
export async function supportUpload(form: FormData): Promise<{ url: string } | { error: string }> {
  const user = await requireUser()
  const file = form.get('file')
  if (!(file instanceof File)) return { error: '사진을 골라 주세요.' }
  const { uploadCharacterImage } = await import('@/lib/storage/images')
  const result = await uploadCharacterImage(file, user.id)
  return result.ok ? { url: result.url } : { error: result.error }
}

/** 내 문의 기록 지우기(설정 탭) — 되돌릴 수 없다. */
export async function supportClear(): Promise<void> {
  const user = await requireUser()
  const { eq } = await import('drizzle-orm')
  const { db, supportMessages } = await import('@miro/db')
  await db.delete(supportMessages).where(eq(supportMessages.userId, user.id))
}
