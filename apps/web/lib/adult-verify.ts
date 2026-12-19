import { createHash } from 'node:crypto'
import { and, eq, ne } from 'drizzle-orm'
import { db, users, userSettings } from '@miro/db'
import { canRetryVerification, verifyRetryAt } from '@miro/domain'
import { resolveAdultVerification } from '@miro/providers'
import { msg } from '@/lib/i18n'
import { adultVerified } from '@/lib/adult-valid'

const DI_TAKEN = msg('이미 다른 계정에서 본인인증에 쓰인 정보예요. 한 사람은 한 계정에서만 성인 인증을 할 수 있어요.')
const diHash = (di: string) => 'sha256:' + createHash('sha256').update(di).digest('hex')

/** 본인인증 건 id 는 계정에 묶는다 — 한 사람의 인증 건을 다른 계정이 가져다 쓰지 못하게(브라우저가 이 접두어로 만들고 서버가 확인한다). */
// KCP는 영숫자 40자 이하만 허용한다. 계정에 묶인 26자 접두어 + 8자 난수로 요청한다.
export const verificationPrefix = (userId: string) => `iv${createHash('sha256').update(userId).digest('hex').slice(0, 24)}`

export type AdultVerifyOutcome = { ok: true } | { ok: false; reason: string | null; lockedUntil: Date | null }

/**
 * 성인 인증 한 번 — 생년월일 폼(Mock)·PortOne 창(PC)·PortOne 되돌아오기(모바일)가 모두 이 길로 온다.
 * 미성년 결과는 24시간 잠그고(명세서 7.1), 창을 닫았거나 공급자 장애면 잠그지 않는다. 성공하면 정책 동의도 함께 기록한다.
 */
export async function confirmAdult(userId: string, req: { birthDate?: string; identityVerificationId?: string }, now = new Date()): Promise<AdultVerifyOutcome> {
  const [u] = await db.select({ failedAt: users.adultVerifyFailedAt, verifiedAt: users.adultVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1)
  if (adultVerified(u?.verifiedAt, now.getTime())) return { ok: true }   // 1년이 지났으면 다시 인증한다
  if (!canRetryVerification(u?.failedAt ?? null, now)) return { ok: false, reason: null, lockedUntil: verifyRetryAt(u!.failedAt) }
  if (req.identityVerificationId && !req.identityVerificationId.startsWith(verificationPrefix(userId))) {
    return { ok: false, reason: '본인인증 결과를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.', lockedUntil: null }
  }
  const result = await resolveAdultVerification().verify({ userId, ...req })
  if (!result.verified) {
    if (result.lock) await db.update(users).set({ adultVerifyFailedAt: now }).where(eq(users.id, userId))
    return { ok: false, reason: result.reason, lockedUntil: result.lock ? verifyRetryAt(now) : null }
  }
  // 한 사람(DI)은 한 계정만 — 인증을 빌려주거나 계정을 여러 개 만들어 돌려 쓰지 못하게(10/6). 원래 DI 는 저장하지 않고 해시만.
  const di = result.di ? diHash(result.di) : null
  if (di) {
    const [taken] = await db.select({ id: users.id }).from(users).where(and(eq(users.adultVerifyDi, di), ne(users.id, userId))).limit(1)
    if (taken) return { ok: false, reason: DI_TAKEN, lockedUntil: null }
  }
  try {
    await db.update(users).set({ adultVerifiedAt: now, maturePolicyAgreedAt: now, adultVerifyFailedAt: null, ...(di ? { adultVerifyDi: di } : {}) }).where(eq(users.id, userId))
    // 11/13 사용자: 인증을 마치면 언베일도 켠다 — 예전엔 인증 뒤 '대화하기' 첫 탭이 언베일만 켜서 한 번 더 눌러야 대화가 열렸다.
    await db.insert(userSettings).values({ userId, unveilEnabled: true }).onConflictDoUpdate({ target: userSettings.userId, set: { unveilEnabled: true, updatedAt: now } })
  } catch (e) {
    // 같은 DI 로 두 계정이 동시에 인증한 경우 — 고유 색인이 막는다.
    const err = e as { code?: string; cause?: { code?: string } }
    if ((err.code ?? err.cause?.code) === '23505') return { ok: false, reason: DI_TAKEN, lockedUntil: null }
    throw e
  }
  return { ok: true }
}
