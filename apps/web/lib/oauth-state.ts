import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { isInternalPath } from './onboarding-options'

const COOKIE = 'miro_oauth'
const NEXT = 'miro_next'
export type OAuthState = { state: string; verifier: string; provider: string }

/** CSRF 상태 + PKCE 검증자를 httpOnly 쿠키에 10분간 보관한다. */
export async function beginOAuthState(provider: string): Promise<OAuthState & { challenge: string }> {
  const state = randomBytes(16).toString('hex'), verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  ;(await cookies()).set(COOKIE, JSON.stringify({ state, verifier, provider }), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 600 })
  return { state, verifier, provider, challenge }
}
export async function takeOAuthState(): Promise<OAuthState | null> {
  const jar = await cookies(); const raw = jar.get(COOKIE)?.value
  jar.delete(COOKIE)
  try { return raw ? (JSON.parse(raw) as OAuthState) : null } catch { return null }
}
/**
 * 로그인 후 돌아갈 곳. 비로그인 상태로 보던 화면으로 되돌리기 위한 것이라
 * 앱 내부 경로만 받는다 — `//evil.com` 같은 값은 외부로 튕겨 보내는 통로가 된다.
 */
export async function rememberNext(path: string): Promise<void> {
  if (!isInternalPath(path)) return
  ;(await cookies()).set(NEXT, path, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 3600 })   // 11/13 10분→1시간: 가입 단계(동의·알림·본인인증)가 10분을 넘기면 돌아갈 곳을 잃었다
}
export async function takeNext(): Promise<string | null> {
  const jar = await cookies(); const v = jar.get(NEXT)?.value ?? null
  if (v) jar.delete(NEXT)
  return v && isInternalPath(v) ? v : null
}

export function isProvider(p: string): p is 'google' | 'kakao' | 'twitter' { return p === 'google' || p === 'kakao' || p === 'twitter' }
