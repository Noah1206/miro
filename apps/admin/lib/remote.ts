/**
 * 12/31 사용자: 관리자 통계를 휴대폰에서도 — admin.miroapp.app(Cloudflare 터널)으로 들어온 요청은 '외부'로 본다.
 * 외부에서는 (1) 로그인 생략이 없고 (2) 통계 화면만 열리고(middleware) (3) 입금 승인·출금·신고 처리 같은 조치는 모두 거절한다(auth requireAdmin).
 * 맥에서 127.0.0.1:3200 으로 여는 콘솔은 전과 같다.
 */
type Head = { get(name: string): string | null }
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/
/** 주소가 이 맥이 아니거나, 터널이 붙이는 머리글이 있으면 외부. Vercel 배포(배포 보호 뒤)는 예전 그대로. */
export const isRemote = (h: Head) => !process.env.VERCEL && (!LOCAL.test(h.get('host') ?? '') || !!h.get('cf-connecting-ip') || !!h.get('cf-ray'))
const PATHS = ['/retention', '/visitors', '/funnel', '/login']
export const openRemotely = (path: string) => PATHS.includes(path.replace(/\/$/, ''))

/** 비밀번호 대입 막기 — 같은 IP 5번, 모두 합쳐 50번 틀리면 15분 동안 로그인을 받지 않는다. ponytail: 이 프로세스 메모리(맥 한 대), 다시 켜면 비워진다. */
const WINDOW = 15 * 60_000, fails = new Map<string, number[]>()
const recent = (key: string, now: number) => (fails.get(key) ?? []).filter(t => now - t < WINDOW)
export const loginBlocked = (ip: string, now = Date.now()) => recent(`ip:${ip}`, now).length >= 5 || recent('all', now).length >= 50
export function loginFailed(ip: string, now = Date.now()) {
  for (const [k, v] of fails) if (!v.some(t => now - t < WINDOW)) fails.delete(k)
  for (const k of [`ip:${ip}`, 'all']) fails.set(k, [...recent(k, now), now])
}
export const loginPassed = (ip: string) => { fails.delete(`ip:${ip}`) }
