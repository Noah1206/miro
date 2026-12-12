/** 12/12 문의 채팅 — 운영 시간(한국 시간 평일 09~17시). 시간 밖에도 문의는 받고, 답은 운영 시간에 한다. */
export const SUPPORT_HOURS = { from: 9, to: 17 }
export function supportOpen(now = new Date()): boolean {
  const kst = new Date(now.getTime() + 9 * 3_600_000)
  const day = kst.getUTCDay(), hour = kst.getUTCHours()
  return day >= 1 && day <= 5 && hour >= SUPPORT_HOURS.from && hour < SUPPORT_HOURS.to
}

/**
 * 새 메시지 알림 — 이 서버 프로세스 안의 구독자(열려 있는 문의 창의 SSE)에게 바로 알린다.
 * ponytail: 서버가 한 대(이 맥)라 메모리로 충분하다 — 여러 대가 되면 DB LISTEN/NOTIFY 나 Redis 로 바꿀 것.
 */
type Bus = Map<string, Set<() => void>>
const bus: Bus = ((globalThis as { __miroSupportBus?: Bus }).__miroSupportBus ??= new Map())
export function subscribeSupport(userId: string, wake: () => void): () => void {
  const set = bus.get(userId) ?? new Set(); set.add(wake); bus.set(userId, set)
  return () => { set.delete(wake); if (!set.size) bus.delete(userId) }
}
export const publishSupport = (userId: string) => { for (const wake of bus.get(userId) ?? []) { try { wake() } catch { /* 닫힌 연결 */ } } }
