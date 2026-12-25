'use server'
import { requireUser } from '@/lib/auth'
import { cancelBankOrder, createBankOrder, OrderPendingError } from '@/lib/payments/bank-transfer'
import { walletHistory, walletSnapshot } from '@/lib/wallet/service'
import { usageHistory } from '@/lib/wallet/usage-history'
import { observe } from '@/lib/observe'
import { msg } from '@/lib/i18n'
import { isMinor } from '@/lib/payments/minor'
import { requestBankDeposit } from '@/lib/payments/telegram'
import { walletRealtimeChannel } from '@/lib/wallet/realtime'
import { isUuid } from '@/lib/uuid'


/** The caller cannot choose a different user's topic. Cookie auth is mandatory. */
export async function openWalletChannel() {
  const user = await requireUser()
  return walletRealtimeChannel(user.id)
}

export async function readWallet(orderId?: string) {
  const user = await requireUser()
  return walletSnapshot(user.id, isUuid(orderId) ? orderId : undefined)
}

export async function readWalletHistory(cursor?: string) {
  const user = await requireUser()
  // 12/25 틀린 커서(브라우저가 고친 값)는 서버 오류 대신 첫 쪽으로.
  return walletHistory(user.id, typeof cursor === 'string' ? cursor : undefined).catch(e => { if ((e as Error)?.message === 'INVALID_CURSOR') return walletHistory(user.id); throw e })
}

/** 12/22 사용 내역(쓴 것만, 대화방마다) — 재화 고르기와 '더 보기'. 값 검사는 usageHistory 가 한다. */
export async function readUsageHistory(currency?: 'alpha' | 'beta', before?: string) {
  const user = await requireUser()
  return usageHistory(user.id, { currency: currency === 'alpha' || currency === 'beta' ? currency : undefined, before: typeof before === 'string' && /^\d{4}-\d\d-\d\d$/.test(before) ? before : undefined })
}

export async function requestDepositConfirmation(orderId:string, requestId:string) {
  const user=await requireUser()
  if (!isUuid(orderId) || !isUuid(requestId)) return {ok:false as const,error:msg('주문 정보를 확인해 주세요.')}
  try {
    const result=await requestBankDeposit(user.id,orderId,requestId)
    return {ok:true as const,sent:result.sent,wallet:await walletSnapshot(user.id,orderId)}
  } catch { return {ok:false as const,error:msg('입금 확인 요청을 보내지 못했어요. 다시 시도해 주세요.')} }
}

/** 대기 주문을 취소하고 금액을 다시 고른다(11/3). 입금 확인을 요청한 주문은 바꿀 수 없다. */
export async function cancelPendingOrder(orderId: string) {
  const user = await requireUser()
  if (!isUuid(orderId)) return { ok: false as const, error: msg('주문 정보를 확인해 주세요.') }
  const result = await cancelBankOrder(user.id, orderId)
  if (result === 'requested') return { ok: false as const, error: msg('입금 확인을 요청한 주문은 바꿀 수 없어요. 운영자 확인을 기다려 주세요.') }
  return { ok: true as const, wallet: await walletSnapshot(user.id) }
}

/** Browser supplies identity only. Catalog prices and settlement remain server-owned. */
export async function purchaseCredits(selection: string, requestId: string, guardianConsent = false) {
  const user = await requireUser()
  if (!isUuid(requestId) || typeof selection !== 'string' || !selection.startsWith('recharge:')) return { ok: false as const, error: msg('주문 정보를 확인해 주세요.') }
  // 11/12 미성년(만 19세 미만)은 법정대리인 동의를 확인한 뒤에만 주문한다(민법 제5조).
  // 미성년 여부는 서버가 생년월일로 정한다. 동의는 본인 체크(자기 확인)라 미성년이 체크한 주문은 기록을 남겨 취소 요청 때 대조한다.
  if (await isMinor(user.id)) {
    if (guardianConsent !== true) return { ok: false as const, error: msg('법정대리인(부모님) 동의를 확인해 주세요.') }
    observe('wallet.guardian_consent', { userId: user.id, requestId, selection, at: new Date().toISOString() })
  }
  try {
    const order = await createBankOrder({ userId: user.id, kind: 'recharge',
      productId: selection.slice('recharge:'.length), requestId })
    return { ok: true as const, wallet: await walletSnapshot(user.id, order.id) }
  } catch (e) {
    if (e instanceof OrderPendingError) return { ok: true as const, wallet: await walletSnapshot(user.id) }
    observe('wallet.order_failed', { userId: user.id, error: (e as Error).message })
    return { ok: false as const, error: msg('주문을 확인하지 못했어요. 다시 확인해도 같은 주문으로 처리해요.') }
  }
}
