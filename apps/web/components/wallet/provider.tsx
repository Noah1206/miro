'use client'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { Button, Notice, Sheet, TransitionLink, useToast } from '@/components/ui'
import { readWallet, purchaseCredits, requestDepositConfirmation, cancelPendingOrder } from '@/app/(main)/recharge/wallet-actions'
import { TransferActions } from '@/app/(main)/recharge/transfer-actions'
import type { BalanceActionResult, PayState, WalletSnapshot } from '@/lib/wallet/types'
import styles from './wallet.module.css'
import { RechargeCatalog, type Buyer, type PayChoice } from './recharge-catalog'
import { confirmCardPayment, startCardPayment } from '@/app/(main)/recharge/card-actions'
import { portOne } from '@/lib/portone-sdk'
import { msg, INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'
import { useWalletBalance } from './use-wallet-balance'

type Pending = { cost: number; label: string; action: () => Promise<BalanceActionResult> }
type WalletContext = {
  wallet: WalletSnapshot | null; state: PayState; busy: boolean
  live: 'connecting' | 'connected' | 'unavailable'
  sync: (wallet: WalletSnapshot) => void; seed: (wallet: WalletSnapshot) => void
  refreshBalance: (force?: boolean) => Promise<WalletSnapshot | null>; openRecharge: () => void
  /** 12/22 충전 시트를 베타(음성 전용 재화) 섹션이 위로 오게 연다 — 베타 상품을 안 팔면 알파만 보인다. */
  openBeta: () => void
  /** 12/15 모바일 결제창에서 실패로 돌아왔을 때(충전 페이지) — 실패 토스트 + 계좌이체를 골라 둔 충전 시트. */
  cardFailed: () => void
  requireBalance: (cost: number, action: Pending['action'], label?: string) => Promise<void>
}
const Context = createContext<WalletContext | null>(null)

/** 11/14 Google Ads 구매 전환(gtag 는 layout 의 초기화 스크립트가 만든다). 같은 주문을 다시 보내도 transaction_id 로 한 번만 집계된다. */
function adsPurchase(id: string, krw: number) {
  (window as { gtag?: (...args: unknown[]) => void }).gtag?.('event', 'conversion', { send_to: 'AW-18512422714/vlkxCJap_rcdELrOtPtE', value: krw, currency: 'KRW', transaction_id: id })
}

export function useWallet() {
  const context = useContext(Context)
  if (!context) throw new Error('WalletProvider missing')
  return context
}

/** A quote improves UX; only the existing server reservation can authorize spending. */
export function WalletProvider({ children, userId = null }: { children: ReactNode; userId?: string | null }) {
  const toast = useToast()
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  const pathname = usePathname()
  const { wallet, seed, sync, refreshBalance, live } = useWalletBalance(userId)
  const [state, setState] = useState<PayState>('idle')
  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<'insufficient' | 'catalog'>('catalog')
  const [error, setError] = useState<string | null>(null)
  const [needed, setNeeded] = useState<{ cost: number; label: string } | null>(null)
  const [selected, setSelected] = useState('')
  const [checking, setChecking] = useState(false)
  const [cardDone, setCardDone] = useState(false)
  const [preferBank, setPreferBank] = useState(false)
  const [beta, setBeta] = useState(false)
  const pending = useRef<Pending | null>(null)
  const epoch = useRef(0)
  const locked = useRef(false)
  const refreshing = useRef(false)
  const executing = useRef(false)
  /** paymentId: 결제창은 마쳤는데 결과를 아직 모르는 카드 결제(확인 중·연결 끊김). */
  const purchase = useRef<{ productId: string; requestId: string; paymentId?: string } | null>(null)
  const depositRequest=useRef<{orderId:string;requestId:string}|null>(null)
  const settledSeen = useRef<string | null>(null)
  // 1/3 결제하기는 시트 아래에 붙어 있어, 위에 뜨는 오류 안내가 스크롤 밖이면 눌러도 아무 일이 없는 것처럼 보인다.
  const alert = useRef<HTMLDivElement>(null)
  useEffect(() => { if (error) alert.current?.scrollIntoView({ block: 'nearest' }) }, [error])

  // 11/26 사용자: 닫으면 고른 금액(입금 확인 요청 전 주문)을 풀어서, 다시 충전을 누르면 금액부터 고르게 한다.
  const live_ = useRef({ order: wallet?.order, sync }); live_.current = { order: wallet?.order, sync }
  const cancel = useCallback(() => {
    if (executing.current) return
    epoch.current++; pending.current = null; locked.current = false
    setOpen(false); setState('cancelled'); setError(null); setNeeded(null); setCardDone(false); setPreferBank(false)
    const { order, sync: apply } = live_.current
    if (order?.status === 'awaiting') void cancelPendingOrder(order.id).then(r => { if (r.ok) { purchase.current = null; depositRequest.current = null; apply(r.wallet); setStage('catalog') } }).catch(() => {})
  }, [])
  useEffect(() => {
    epoch.current++; pending.current = null; locked.current = false
    setOpen(false); setState('idle'); setError(null); setNeeded(null)
  }, [pathname])
  useEffect(() => () => { epoch.current++; pending.current = null }, [])

  async function execute(request: Pending, token: number) {
    if (token !== epoch.current || executing.current) return
    executing.current = true; locked.current = true; setState('loading'); setError(null)
    try {
      const result = await request.action()
      if (token !== epoch.current) return
      if (result.status === 'insufficient') {
        // Another tab may have used the quote. Preserve the action and refresh before asking again.
        const fresh = await readWallet()
        if (token !== epoch.current) return
        sync(fresh); pending.current = request; setNeeded(request)
        setStage('insufficient'); setState('idle'); setOpen(true)
      } else if (result.status === 'failed') {
        pending.current = request; setNeeded(request); setError(result.error); setState('failed'); setOpen(true)
      } else {
        pending.current = null; setNeeded(null); setState('success'); setOpen(false)
      }
    } catch {
      if (token === epoch.current) {
        pending.current = request; setNeeded(request); setError(msg('연결을 확인하지 못했어요. 다시 시도해 주세요.')); setState('failed'); setOpen(true)
      }
    } finally {
      executing.current = false; if (token === epoch.current) locked.current = false
      // Includes failed actions: the server may have released a reservation.
      void refreshBalance(true)
    }
  }

  async function requireBalance(cost: number, action: Pending['action'], label = msg('이용하기')) {
    if (locked.current || pending.current || open) return
    if (!Number.isSafeInteger(cost) || cost < 0) throw new Error('Invalid balance quote')
    const token = ++epoch.current
    const request = { cost, action, label }
    setBeta(false)
    locked.current = true; pending.current = request; setNeeded(request); setState('loading'); setError(null)
    try {
      const fresh = await readWallet()
      if (token !== epoch.current) return
      sync(fresh)
      if (fresh.available >= cost) await execute(request, token)
      else { setStage('insufficient'); setOpen(true); setState('idle') }
    } catch {
      if (token === epoch.current) { setError(msg('잔액을 불러오지 못했어요. 다시 확인해 주세요.')); setState('failed'); setOpen(true) }
    } finally { if (token === epoch.current) locked.current = false }
  }

  /** 12/15 모바일 결제창에서 실패로 돌아왔을 때 — 고른 금액을 이 화면은 모르므로, 실패 토스트 + 결제 수단을 계좌이체로 골라 둔 충전 시트. (PC 는 cardCheckout 의 toBank 가 같은 금액으로 바로 주문한다) */
  function failCard() { toast(t('결제에 실패하였습니다.'), 'error'); setPreferBank(true) }

  async function openRecharge(forBeta = false) {
    if (locked.current || open) return
    const token = ++epoch.current
    setBeta(forBeta)
    pending.current = null; setNeeded(null); setStage('catalog'); setOpen(true); setError(null); setCardDone(false); setState('loading'); locked.current = true
    try { const fresh = await readWallet(); if (token === epoch.current) { sync(fresh); setState('idle') } }
    catch { if (token === epoch.current) { setError(msg('잔액을 불러오지 못했어요. 다시 확인해 주세요.')); setState('failed') } }
    finally { if (token === epoch.current) locked.current = false }
  }

  async function reflect(fresh: WalletSnapshot, token: number) {
    if (token !== epoch.current) return
    sync(fresh); setError(null)
    const order = fresh.order
    if (order?.settledAt && settledSeen.current !== order.id) {
      settledSeen.current = order.id; purchase.current = null
      setState('success'); toast(t('충전이 반영됐어요'))
      adsPurchase(order.id, order.amountMinor)
      const request = pending.current
      if (request && fresh.available >= request.cost) await execute(request, token)
      else if (request) { setStage('insufficient'); setState('idle') }
    } else if (order && ['expired', 'rejected'].includes(order.status)) {
      purchase.current = null; setState('failed'); setError(order.status === 'expired' ? msg('입금 기한이 지났어요. 새 주문으로 다시 시작해 주세요.') : msg('주문이 취소됐어요. 내역을 확인하거나 다시 시작해 주세요.'))
    } else if (!pending.current) setState('idle')
  }

  const refresh = useCallback(async () => {
    if (refreshing.current || locked.current) return
    refreshing.current = true; setChecking(true)
    const token = epoch.current
    try {
      const fresh = await refreshBalance()
      if (!fresh) throw new Error('balance_unavailable')
      await reflect(fresh, token)
    } catch { if (token === epoch.current) setError(msg('반영 상태를 확인하지 못했어요. 잔액은 바뀌지 않았어요. 다시 확인해 주세요.')) }
    finally { refreshing.current = false; setChecking(false) }
  }, [refreshBalance, toast, t, sync])

  // A balance display in another part of the app may see settlement first.
  useEffect(() => {
    if (wallet?.order?.settledAt || (wallet?.order && ['expired', 'rejected'].includes(wallet.order.status))) void reflect(wallet, epoch.current)
  }, [wallet?.order?.id, wallet?.order?.status, wallet?.order?.settledAt])

  /**
   * 11/13 카드 결제(포트원·NHN KCP) — 서버가 금액을 정한 주문 → 포트원 결제창 → 서버가 포트원에 다시 조회해 지급.
   * PC 는 창이 닫히면 여기서 확인하고, 모바일은 결제창이 /recharge/card/return 으로 돌려보낸다(웹훅도 같은 확인을 한다).
   */
  async function cardCheckout(choice: string, buyer: Buyer) {
    if (locked.current || !choice) return
    setSelected(choice)
    const token = epoch.current
    locked.current = true; setState('loading'); setError(null)
    const key = `card:${choice}`
    // 12/12 사용자: 카드로 워든을 받지 못했으면 계좌이체로 안내한다 — 돈이 나가지 않은 것이 분명한 경우만(주문 실패·결제창 실패·결제 미완료·결제 실패/취소 확정).
    // '확인 중'·'알 수 없음'이거나 상태를 못 읽은 경우는 카드에서 돈이 나갔을 수 있어 넘기지 않는다(두 번 내게 하면 안 된다).
    let toBank = false
    if (!purchase.current || purchase.current.productId !== key) purchase.current = { productId: key, requestId: crypto.randomUUID() }
    const attempt = purchase.current
    try {
      // 12/24 결과를 아직 모르는 결제가 있으면 창을 또 열지 않고 그 결제부터 확인한다 — 이미 낸 결제 번호로 창을 또 열면 포트원이 거절하고, 그다음에 누르면 새 결제가 됐다(두 번 내게 됨).
      if (!attempt.paymentId) {
        const started = await startCardPayment(choice, attempt.requestId, !!wallet?.minor)
        if (token !== epoch.current) return
        if (!started.ok) { setError(started.error); setState('failed'); toBank = true; return }
        const { storeId, channelKey, paymentId, orderName, totalAmount } = started.payment
        let res
        try {
          res = await (await portOne()).requestPayment({ storeId, channelKey, paymentId, orderName, totalAmount, currency: 'CURRENCY_KRW', payMethod: 'CARD',
            customer: { customerId: started.customerId, fullName: buyer.name, phoneNumber: buyer.phone, email: buyer.email },
            redirectUrl: `${location.origin}/recharge/card/return`,
            // 12/24 이니시스는 1,000원 미만 카드 결제를 기본으로 막는다 — 결제 확인용 1원 상품에만 푸는 옵션(PC·모바일 이름이 다르다).
            ...(totalAmount < 1000 ? { bypass: { inicis_v2: { acceptmethod: ['below1000'], P_RESERVED: ['below1000=Y'] } } } : {}) })
        } catch { if (token === epoch.current) { setError(msg('결제창을 열지 못했어요. 잠시 후 다시 시도해 주세요.')); setState('failed'); toBank = true }; return }
        if (res && !res.code) attempt.paymentId = paymentId   // 창을 마쳤다 — 화면을 옮겼어도 남겨 둔다
        if (token !== epoch.current) return
        // 창을 닫았거나 카드사·PG 오류 — 다음 시도는 새 주문으로(같은 결제 건을 다시 쓰지 않는다).
        if (!attempt.paymentId) { purchase.current = null; setError(res?.message || msg('결제를 마치지 않았어요.')); setState('idle'); toBank = true; return }
      }
      const confirmed = await confirmCardPayment(attempt.paymentId)
      if (token !== epoch.current) return
      sync(confirmed.wallet)
      if (confirmed.status === 'paid') {
        purchase.current = null; setCardDone(true); setState('success'); toast(t('충전이 반영됐어요'))
        const request = pending.current
        if (request && confirmed.wallet.available >= request.cost) await execute(request, token)
      } else if (confirmed.status === 'pending') { setError(msg('결제를 확인하고 있어요. 잠시 후 잔액에 반영돼요.')); setState('idle') }
      else { purchase.current = null; setError(msg('결제가 완료되지 않았어요. 카드에서 빠져나간 금액이 있으면 자동으로 취소돼요.')); setState('failed'); toBank = confirmed.status === 'failed' || confirmed.status === 'cancelled' }
    } catch { if (token === epoch.current) { setError(msg('결제 상태를 확인하지 못했어요. 잠시 후 잔액을 확인해 주세요.')); setState('failed') } }
    finally {
      if (token === epoch.current) locked.current = false
      // 12/15 사용자: 실패는 위에서 내려오는 실패 토스트로 알리고, 같은 금액의 계좌이체 주문을 바로 연다. (위에서 return 해도 지나도록 finally 안에 둔다 — 12/24 전에는 밖에 있어 창을 닫거나 열지 못했을 때 넘어가지 않았다)
      if (toBank && token === epoch.current) { toast(t('결제에 실패하였습니다.'), 'error'); await checkout(choice) }
    }
  }

  async function checkout(choice = selected) {
    if (locked.current || !choice) return
    const selected = choice
    setSelected(choice)
    const token = epoch.current
    locked.current = true; setState('loading'); setError(null)
    // A timed-out POST is retried with exactly the same order ID, never a new purchase.
    if (!purchase.current || purchase.current.productId !== selected) purchase.current = { productId: selected, requestId: crypto.randomUUID() }
    try {
      const result = await purchaseCredits(selected, purchase.current.requestId, !!wallet?.minor)  // 미성년은 시트의 동의 칸을 거쳐야 여기 온다
      if (token !== epoch.current) return
      if (result.ok) { setState('idle'); await reflect(result.wallet, token) }
      else { setError(result.error); setState('failed') }
    } catch { if (token === epoch.current) { setError(msg('주문 상태를 확인하지 못했어요. 다시 눌러 확인해 주세요.')); setState('failed') } }
    finally { if (token === epoch.current) locked.current = false }
  }

  async function requestDeposit() {
    const order=wallet?.order
    if (!order || locked.current) return
    const token=epoch.current
    locked.current=true; setChecking(true);setError(null)
    if (!depositRequest.current || depositRequest.current.orderId!==order.id) depositRequest.current={orderId:order.id,requestId:crypto.randomUUID()}
    try {
      const result=await requestDepositConfirmation(order.id,depositRequest.current.requestId)
      if (token!==epoch.current) return
      if (result.ok) {
        if(result.sent) depositRequest.current=null
        toast(t(result.sent?'입금 확인 요청을 보냈어요. 확인 후 알파가 지급돼요.':'입금 확인 요청을 접수했어요. 알림 전송을 다시 시도하고 있어요.'))
        await reflect(result.wallet,token)
      } else setError(result.error)
    } catch {if(token===epoch.current)setError(msg('입금 확인 요청을 보내지 못했어요. 다시 시도해 주세요.'))}
    finally {if(token===epoch.current){locked.current=false;setChecking(false)}}
  }

  /** 11/3: 대기 주문을 취소하고 금액 고르기로 돌아간다 — 고른 금액을 바꿀 길이 없었다. */
  async function chooseAgain() {
    const order = wallet?.order
    if (!order || locked.current) return
    const token = epoch.current
    locked.current = true; setState('loading'); setError(null)
    try {
      const result = await cancelPendingOrder(order.id)
      if (token !== epoch.current) return
      if (result.ok) { purchase.current = null; depositRequest.current = null; sync(result.wallet); setStage('catalog'); setState('idle') }
      else { setError(result.error); setState('idle') }
    } catch { if (token === epoch.current) { setError(msg('주문을 바꾸지 못했어요. 다시 시도해 주세요.')); setState('idle') } }
    finally { if (token === epoch.current) locked.current = false }
  }

  async function retryAction() {
    if (locked.current) return
    const request = pending.current
    if (!request) { await refresh(); return }
    const token = epoch.current
    locked.current = true; setState('loading')
    try {
      const fresh = await readWallet()
      if (token !== epoch.current) return
      sync(fresh); setError(null)
      if (fresh.available >= request.cost) await execute(request, token)
      else { setStage('insufficient'); setState('idle') }
    } catch { if (token === epoch.current) { setError(msg('잔액을 확인하지 못했어요. 다시 시도해 주세요.')); setState('failed') } }
    finally { if (token === epoch.current) locked.current = false }
  }

  const order = wallet?.order
  const waiting = order && !order.settledAt && ['awaiting', 'approved'].includes(order.status)
  const done = (!!order?.settledAt || cardDone) && !pending.current
  const insufficient = stage === 'insufficient' && !waiting && state !== 'failed'
  const krw = (n: number) => t('{n}원', { n: n.toLocaleString(locale) })
  return <Context.Provider value={{ wallet, state, live, busy: state === 'loading', sync, seed, refreshBalance, openRecharge: () => { void openRecharge() }, openBeta: () => { void openRecharge(true) }, cardFailed: () => { failCard(); void openRecharge() }, requireBalance }}>
    {children}
    {/* 잔액 부족은 제목을 아이콘과 함께 본문 가운데에 그린다 — 시트 머리에는 닫기만 남는다. */}
    <Sheet open={open} onClose={cancel} title={insufficient ? undefined : t('충전')} label={insufficient ? t('알파가 부족해요') : undefined}>
      <div className={styles.stack} data-pay-state={state}>
        {error && <div ref={alert}><Notice tone="danger" role="alert">{t(error)}</Notice></div>}
        {state === 'failed' && pending.current && <Button onClick={() => void retryAction()}>{t('다시 확인하기')}</Button>}
        {insufficient ? <div className={styles.stack} data-balance-required={needed?.cost}>
          {/* 세로 리듬: 아이콘–제목 12, 제목–버튼 24, 버튼–버튼 8, 아래 여백은 시트의 24. */}
          <div className={styles.center}>
            <svg className={styles.dangerIcon} aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>
            <h2 className="t-title-2">{t('알파가 부족해요')}</h2>
          </div>
          <div className={styles.actions}>
            <Button variant="primary" full onClick={() => setStage('catalog')}>{t('충전하고 이어가기')}</Button>
            <Button variant="ghost" full onClick={cancel} style={{ color: 'var(--color-text-primary)' }}>{t('나중에')}</Button>
          </div>
        </div> : waiting ? <section className={styles.stack} data-bank-order={order.status}>
          {order.status === 'approved' && <h3 className="t-title-3">{t('입금 확인 · 지급 대기')}</h3>}
          {order.status === 'awaiting' && wallet?.account && <>
            <div>
              <p className={`t-caption ${styles.muted}`}>{t('보낼 금액')}</p>
              <p className={`t-title-1 ${styles.amount}`} style={{ margin: 'var(--space-1) 0 0' }} data-order-amount={order.amountMinor}>{krw(order.amountMinor)}</p>
            </div>
            <TransferActions bank={wallet.account.bank} accountNumber={wallet.account.number} amount={order.amountMinor} />
          </>}
          {order.status === 'approved' && <p className="t-body">{t('입금이 확인됐어요. 잔액 반영까지 최대 15분 정도 걸릴 수 있어요.')}</p>}
          {/* 전자상거래법 제13조 ②: 취소·환불 조건을 결제 전에. 입금 전엔 청구가 없고 72시간 뒤 자동 취소(약관 제10조 ③). */}
          {order.status === 'awaiting' && <p className={`t-caption ${styles.muted}`}>
            {t('입금하지 않으면 72시간 뒤 주문이 자동으로 취소되고, 아무것도 청구되지 않아요.')}{' '}
            <TransitionLink href="/terms/refund" className="hit" style={{ textDecoration: 'underline', color: 'var(--color-text-secondary)' }}>{t('취소·환불 규정')}</TransitionLink>
          </p>}
          {/* 직접 은행 앱으로 송금한 사용자도 입금 확인을 요청할 수 있다. */}
          <div className={styles.actions}>
            <Button variant="primary" full data-confirm-deposit onClick={() => order.status==='awaiting'?void requestDeposit():void refresh()} status={state === 'loading' || checking ? 'loading' : 'idle'}
              disabled={state==='loading'||checking}>{t(order.status==='awaiting'?'입금 확인 요청':'입금 확인하기')}</Button>
            {order.status === 'awaiting' && <Button full variant="ghost" size="sm" data-choose-again onClick={() => void chooseAgain()} disabled={state==='loading'||checking} style={{ color: 'var(--color-text-primary)' }}>{t('다른 금액 고르기')}</Button>}
          </div>
        </section> : done ? <>
          <Notice>{t('지급이 완료됐어요. 잔액에 반영했습니다.')}</Notice>
          <Button full variant="primary" onClick={cancel}>{t('확인')}</Button>
        </> : <>
          {wallet && !wallet.account && !wallet.card && <Notice>{t('지금은 충전을 받지 않고 있어요.')}</Notice>}
          {(wallet?.account || wallet?.card) && <RechargeCatalog key={preferBank ? 'bank' : 'card'} preferBank={preferBank && !!wallet.account} beta={wallet.beta ?? null} betaFirst={beta} available={wallet.available} products={wallet.products} card={wallet.card ?? null} bank={!!wallet.account}
            onPick={(id: string, pay: PayChoice) => void (pay.method === 'card' ? cardCheckout(id, pay.buyer) : checkout(id))} busy={state === 'loading'} picking={state === 'loading' ? selected : null} minor={!!wallet.minor} />}
          {!wallet && <Button onClick={() => void refresh()} status={checking ? 'loading' : 'idle'} full>{t('잔액 다시 불러오기')}</Button>}
        </>}
      </div>
    </Sheet>
  </Context.Provider>
}

/** 둥근 ? — 누르면 설명이 펼쳐진다. */
export function HelpToggle({ open, onToggle, controls }: { open: boolean; onToggle: () => void; controls: string }) {
  const t = useT()
  return <button type="button" className={styles.helpButton} aria-label={t('도움말')} aria-expanded={open} aria-controls={controls} onClick={onToggle}><span className={styles.helpDot} aria-hidden>?</span></button>
}
