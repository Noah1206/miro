/**
 * 성인 인증은 1년 동안 유효하다(12/19 사용자) — 청소년 유해 매체물은 나이·본인 확인을 연 1회 이상 다시 해야 한다.
 * 지나면 언베일이 꺼진 것으로 보고, 다시 인증하면 켜진다. 결제의 미성년 판정(payments/minor)은 그대로 — 한 번 인증한 성인은 계속 성인이다.
 */
export const ADULT_VERIFY_DAYS = 365
export const adultVerified = (at: Date | string | null | undefined, now = Date.now()): boolean =>
  !!at && now - new Date(at).getTime() < ADULT_VERIFY_DAYS * 86_400_000
