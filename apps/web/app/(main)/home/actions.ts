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

/**
 * 12/12 사용자: 문의·의견 보내기 — 홈 오른쪽 아래 말풍선 버튼. 따로 저장하지 않고 운영자 채널(텔레그램·디스코드)로 바로 보낸다.
 * 답장할 수 있게 계정 이메일과 id 를 같이 적는다. 하루 30건까지(채팅처럼 한 줄씩 보낸다).
 */
export async function sendFeedback(text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser()
  const body = String(text ?? '').trim().slice(0, 1000)
  if (body.length < 2) return { ok: false, error: '내용을 조금 더 적어 주세요.' }
  const { takeUserQuota } = await import('@/lib/usage/user-quota')
  if (!(await takeUserQuota(user.id, 'feedback', [{ ms: 86_400_000, max: 30 }]))) return { ok: false, error: '오늘은 더 보낼 수 없어요. 내일 다시 보내 주세요.' }   // 12/12 채팅처럼 짧게 여러 번 보내서 5 → 30건
  const { postOperatorNote } = await import('@/lib/ops/alerts')
  const sent = await postOperatorNote(`[문의·의견] ${user.displayName ?? '이름 없음'} · ${user.email ?? '이메일 없음'} · ${user.id}\n${body}`)
  return sent ? { ok: true } : { ok: false, error: '지금은 보내지 못했어요. 잠시 후 다시 해 주세요.' }
}
