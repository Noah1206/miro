'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { motion } from 'motion/react'
import { Button, ButtonLink, Card, Notice, Sheet } from '@/components/ui'
import { readWalletHistory } from '@/app/(main)/recharge/wallet-actions'
import { tween } from '@/lib/motion/tokens'
import { COPY } from '@/lib/copy'
import type { WalletEntry, WalletSnapshot } from '@/lib/wallet/types'
import { HelpToggle, useWallet } from './provider'
import styles from './wallet.module.css'
import { INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'

export function Wallet({ initial, children, showOrder = false, cardFailed = false }: { initial: WalletSnapshot; children?: ReactNode; showOrder?: boolean; cardFailed?: boolean }) {
  const { wallet, seed, openRecharge, openBeta, busy, cardFailed: failCard } = useWallet()
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  const [historyOpen, setHistoryOpen] = useState(false)
  const [entries, setEntries] = useState<WalletEntry[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [help, setHelp] = useState(false)
  useEffect(() => { seed(initial) }, [initial, seed])
  // Legacy server actions can still return to /recharge?order=created.
  useEffect(() => { if (cardFailed) failCard(); else if (showOrder) openRecharge() }, [])   // 12/15 모바일 결제창에서 실패로 돌아옴 → 실패 토스트 + 계좌이체 시트
  const value = wallet ?? initial

  async function loadHistory(more = false) {
    if (loading) return
    setLoading(true); setError(false); setHistoryOpen(true)
    try {
      const next = await readWalletHistory(more ? cursor ?? undefined : undefined)
      setEntries(previous => more ? [...previous, ...next.entries] : next.entries); setCursor(next.cursor)
    } catch { setError(true) }
    finally { setLoading(false) }
  }
  return <div className={`${styles.stack} pc-cols`}>
    <div className={styles.stack}>
    {/* 잔액 카드는 안쪽 여백을 한 단계 줄여 라벨·?·버튼이 모서리 가까이 붙는다. */}
    <Card style={{ padding: 'var(--space-4)' }}>
      <div className={styles.balanceLine}><p className={`t-caption ${styles.muted}`}>{t('보유 알파')}</p><HelpToggle open={help} onToggle={() => setHelp(v => !v)} controls="wallet-help" /></div>
      <motion.p key={value.available} className={`t-title-1 ${styles.amount}`} data-recharge-balance={value.rechargeRemaining} data-token-balance={value.available}
        initial={{ opacity: 0.6 }} animate={{ opacity: 1 }} transition={tween.fast} aria-live="polite" aria-atomic>
        {value.available.toLocaleString(locale)} <span className="t-body">{t('알파')}</span>
      </motion.p>
      <Button full variant="primary" onClick={openRecharge} status={busy ? 'loading' : 'idle'} style={{ marginTop: 'var(--space-5)' }}>{t('충전하기')}</Button>
      {help && <div id="wallet-help" className={styles.help} style={{ marginTop: 'var(--space-3)' }}>
        <p className={`t-caption ${styles.muted}`}>{t('남은 제공 알파를 먼저 쓰고, 부족한 만큼 충전 알파에서 사용해요. 입금이 확인되면 알파가 지급돼요.')}</p>
        <ul className={styles.terms} data-refund-terms>{[COPY.refund.recharge, COPY.refund.failure, COPY.refund.how].map(line => <li key={line}>{t(line)}</li>)}</ul>
      </div>}
    </Card>
    {/* 11/11 수익 지갑 — 창작 보상·받은 응원은 여기 따로 쌓이고, 지갑으로 옮기거나 출금한다. */}
    <Card style={{ padding: 'var(--space-4)' }} data-earnings={initial.earnings ?? 0}>
      <div className={styles.balanceLine}>
        <div><p className={`t-caption ${styles.muted}`}>{t('수익')}</p><p className="t-title-3">{(initial.earnings ?? 0).toLocaleString(locale)} <span className="t-body">{t('알파')}</span></p></div>
        <div style={{ display: 'flex', gap: 6 }}>
          <ButtonLink href="/earnings/transfer" size="sm" variant="primary">{t('지갑으로 옮기기')}</ButtonLink>
          <ButtonLink href="/earnings" size="sm">{t('자세히')}</ButtonLink>
        </div>
      </div>
    </Card>
    {/* 12/22 베타 — 음성 모드 전용 재화(1 베타 = 1분). 베타 상품을 팔 때만 보인다. */}
    {value.beta && <Card style={{ padding: 'var(--space-4)' }} data-beta-minutes={value.beta.minutes}>
      <div className={styles.balanceLine}>
        <div><p className={`t-caption ${styles.muted}`}>{t('음성 베타')}</p><p className="t-title-3" style={{ display: 'flex', alignItems: 'center', gap: 6 }}><img src="/beta-token.png" alt="" width={22} height={22} />{value.beta.minutes.toLocaleString(locale)} <span className="t-body">{t('분')}</span></p></div>
        <Button size="sm" variant="primary" onClick={openBeta}>{t('충전하기')}</Button>
      </div>
    </Card>}
    {value.monthlyRemaining > 0 && <div className={styles.balanceLine}>
      <span data-usage-remaining={value.monthlyRemaining}>{t('남은 제공 알파 · {n}', { n: value.monthlyRemaining.toLocaleString(locale) })}</span>
    </div>}
    {value.available === 0 && <Notice data-usage-spent>{t('알파를 충전하면 대화를 이어갈 수 있어요.')}</Notice>}
    {value.order && !value.order.settledAt && ['awaiting', 'approved'].includes(value.order.status) && <Button full onClick={openRecharge}>
      {value.order.status === 'approved' ? t('입금 확인 · 지급 대기') : t('입금 대기 중')} · {t('안내 보기')}
    </Button>}
    </div>
    <section aria-labelledby="wallet-history-title" className={styles.list}>
      <div className={styles.balanceLine}>
        <h2 id="wallet-history-title" className="t-title-3">{t('최근 내역')}</h2>
        <Button variant="ghost" size="sm" onClick={() => void loadHistory()}>{t('전체 내역')}</Button>
      </div>
      <HistoryRows entries={value.history.entries} />
    </section>
    {children}
    <Sheet open={historyOpen} onClose={() => setHistoryOpen(false)} title={t('Miro Pay 전체 내역')}>
      {error && <Notice tone="danger" role="alert">{t('내역을 불러오지 못했어요. 다시 시도해 주세요.')}</Notice>}
      <HistoryRows entries={entries} />
      {(cursor || error || loading) && <Button full onClick={() => void loadHistory(entries.length > 0)} status={loading ? 'loading' : 'idle'}>
        {error ? t('다시 불러오기') : t('더 보기')}
      </Button>}
    </Sheet>
  </div>
}

export function HistoryRows({ entries }: { entries: WalletEntry[] }) {
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  if (!entries.length) return <p className={`t-body ${styles.muted}`} style={{ padding: 'var(--space-5) 0' }}>{t('아직 내역이 없어요.')}</p>
  return <div data-wallet-history>{entries.map(item => <div key={item.id} className={styles.historyRow}>
    <div><p className="t-body">{t(item.label)}</p><small>{new Date(item.at).toLocaleString(locale, { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' })} · {t(item.status)}</small>{item.detail && <small>{item.detail}</small>}</div>
    {item.amount !== null && <strong className="t-body">{item.amount > 0 ? '+' : ''}{item.amount.toLocaleString(locale)}</strong>}
  </div>)}</div>
}
