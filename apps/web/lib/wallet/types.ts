import type { BankAccount, RechargeProduct } from '@miro/config'

export type WalletOrder = {
  id: string; kind: 'pass' | 'recharge'; status: 'awaiting' | 'approved' | 'rejected' | 'expired'
  amountMinor: number; currency: string; units: number | null; depositName: string
  expiresAt: string; settledAt: string | null
}
export type WalletEntry = {
  id: string; at: string; label: string; amount: number | null; detail: string; status: string
}
export type WalletHistory = { entries: WalletEntry[]; cursor: string | null }
export type WalletSnapshot = {
  /** Server read identity/time keep cached route props from replacing a newer balance. */
  userId: string; observedAt: number
  rechargeRemaining: number; monthlyRemaining: number; available: number
  /** 수익 지갑(창작 보상·응원) — available 에 들어가지 않는다. 화면용이라 없을 수 있다(잔액 새로고침 응답). */
  earnings?: number
  plan: 'free' | 'pro'; resetsAt: string | null
  /** 11/12 민법상 미성년 — 충전 전에 법정대리인 동의를 확인한다. */
  minor?: boolean
  account: BankAccount | null; products: RechargeProduct[]
  /** 11/13 카드 결제(포트원 상점 id·결제 채널 키) — 설정이 없으면 null(계좌이체만). */
  card?: { storeId: string; channelKey: string; name: string; email: string } | null
  /** 12/22 베타(음성 전용 재화, 1 베타 = 1분) — 베타 상품을 팔 때만 있다. paused = 음성 서버가 멈춘 동안(충전 시트가 미리 알린다). */
  beta?: { minutes: number; products: RechargeProduct[]; paused?: boolean; /** 12/27 음성 무료 시간 — 지금은 베타가 줄지 않는다. */ free?: boolean } | null
  order: WalletOrder | null; history: WalletHistory
}
export type BalanceActionResult =
  | { status: 'success' }
  | { status: 'insufficient' }
  | { status: 'failed'; error: string }
export type PayState = 'idle' | 'loading' | 'success' | 'failed' | 'cancelled'
