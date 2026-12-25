'use server'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { confirmGuardian } from '@/lib/guardian'
import { getT } from '@/lib/i18n/server'

/** PC: PortOne 창이 닫힌 뒤 결과 확인. 개발(Mock): 보호자 생년월일. */
export async function confirmGuardianAction(input: { identityVerificationId?: string; birthDate?: string }): Promise<{ error: string } | never> {
  const user = await requireUser()
  // 12/25 받은 값에서 쓰는 칸 둘만, 문자열일 때만 넘긴다 — 통째로 넘겨 다른 칸까지 인증 요청에 실렸고, 문자열이 아니면 서버 오류였다.
  const r = await confirmGuardian(user.id, { identityVerificationId: typeof input?.identityVerificationId === 'string' ? input.identityVerificationId : undefined, birthDate: typeof input?.birthDate === 'string' ? input.birthDate : undefined })
  if (!r.ok) return { error: (await getT())(r.reason) }
  redirect('/')
}
