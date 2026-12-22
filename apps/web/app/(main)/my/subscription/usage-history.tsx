'use client'
import { useRef, useState } from 'react'
import { Button, Notice, Sheet, TransitionLink } from '@/components/ui'
import { CharacterPhoto } from '@/components/character-visual'
import { HistoryRows } from '@/components/wallet/wallet'
import { readUsageHistory, readWalletHistory } from '@/app/(main)/recharge/wallet-actions'
import { coverTitle } from '@/lib/editorial/cover-title'
import { INTL_LOCALE } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'
import type { UsageHistory, UsageRow } from '@/lib/wallet/usage-history'
import type { WalletEntry } from '@/lib/wallet/types'
import { ProfileIcon } from '../profile-icon'
import styles from './history.module.css'

type Tab = 'all' | 'alpha' | 'beta'

/** 12/22 사용자: 사용 내역은 쓴 것만(알파·베타) — 날짜별로, 대화방마다 한 줄. 받은 것·주문은 아래 '충전·지급 내역'에서. */
export function UsageHistoryView({ initial, beta, earnings }: { initial: UsageHistory; beta: boolean; earnings: number }) {
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  const [tab, setTab] = useState<Tab>('all')
  const [data, setData] = useState(initial)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const turn = useRef(0)   // 탭을 빨리 바꿔도 마지막에 고른 것만 화면에 남게

  async function load(next: Tab, before?: string) {
    const mine = ++turn.current
    setLoading(true); setError(false)
    try {
      const page = await readUsageHistory(next === 'all' ? undefined : next, before)
      if (mine !== turn.current) return
      setData(prev => before ? { rows: [...prev.rows, ...page.rows], cursor: page.cursor } : page)
    } catch { if (mine === turn.current) setError(true) }
    finally { if (mine === turn.current) setLoading(false) }
  }
  const pick = (next: Tab) => { if (next === tab) return; setTab(next); setData({ rows: [], cursor: null }); void load(next) }

  // 받은 것·주문까지 다 나오는 예전 내역(시트).
  const [ledgerOpen, setLedgerOpen] = useState(false)
  const [entries, setEntries] = useState<WalletEntry[]>([])
  const [ledgerCursor, setLedgerCursor] = useState<string | null>(null)
  const [ledgerLoading, setLedgerLoading] = useState(false)
  const [ledgerError, setLedgerError] = useState(false)
  async function loadLedger(more = false) {
    if (ledgerLoading) return
    setLedgerLoading(true); setLedgerError(false); setLedgerOpen(true)
    try {
      const next = await readWalletHistory(more ? ledgerCursor ?? undefined : undefined)
      setEntries(prev => more ? [...prev, ...next.entries] : next.entries); setLedgerCursor(next.cursor)
    } catch { setLedgerError(true) }
    finally { setLedgerLoading(false) }
  }

  const days: { day: string; rows: UsageRow[] }[] = []
  for (const r of data.rows) { if (days.at(-1)?.day === r.day) days.at(-1)!.rows.push(r); else days.push({ day: r.day, rows: [r] }) }

  return <div>
    {beta && <div className={styles.tabs} role="group" aria-label={t('사용 내역')}>
      {([['all', t('전체')], ['alpha', t('알파')], ['beta', t('베타')]] as const).map(([key, label]) =>
        <button key={key} type="button" className={styles.tab} aria-pressed={tab === key} onClick={() => pick(key)}>{label}</button>)}
    </div>}
    <div data-usage-history aria-busy={loading}>
      {days.map(({ day, rows }) => <section key={day}>
        <h2 className={styles.day}>{new Date(`${day}T00:00:00+09:00`).toLocaleDateString(locale, { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'long' })}</h2>
        <ul className={styles.list}>{rows.map(r => <li key={r.id}><UsageLine row={r} /></li>)}</ul>
      </section>)}
      {!days.length && !loading && !error && <p className={styles.empty}>{t('아직 사용한 내역이 없어요.')}</p>}
    </div>
    {error && <Notice tone="danger" role="alert">{t('내역을 불러오지 못했어요. 다시 시도해 주세요.')}</Notice>}
    {(data.cursor || error || loading) && <div className={styles.more}>
      <Button full onClick={() => void load(tab, error ? data.rows.at(-1)?.day : data.cursor ?? undefined)} status={loading ? 'loading' : 'idle'}>{error ? t('다시 불러오기') : t('더 보기')}</Button>
    </div>}
    <nav className={styles.links}>
      <button type="button" className={styles.link} onClick={() => void loadLedger()}><span>{t('충전·지급 내역')}</span><ProfileIcon name="chevron" size={16} /></button>
      <TransitionLink href="/earnings" className={styles.link} data-earnings={earnings}>
        <span>{t('수익')}</span><span className={styles.end}>{t('{n} 알파', { n: earnings.toLocaleString(locale) })}</span><ProfileIcon name="chevron" size={16} />
      </TransitionLink>
    </nav>
    <Sheet open={ledgerOpen} onClose={() => setLedgerOpen(false)} title={t('충전·지급 내역')}>
      {ledgerError && <Notice tone="danger" role="alert">{t('내역을 불러오지 못했어요. 다시 시도해 주세요.')}</Notice>}
      <HistoryRows entries={entries} />
      {(ledgerCursor || ledgerError || ledgerLoading) && <Button full onClick={() => void loadLedger(entries.length > 0)} status={ledgerLoading ? 'loading' : 'idle'}>
        {ledgerError ? t('다시 불러오기') : t('더 보기')}
      </Button>}
    </Sheet>
  </div>
}

function UsageLine({ row }: { row: UsageRow }) {
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  const title = row.name ? coverTitle({ slug: row.slug, name: row.name }) : row.sessionId ? t('삭제된 대화') : t(row.label)
  const time = new Date(row.at).toLocaleTimeString(locale, { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' })
  // 방이 있으면 '대화 12회 · 오후 3:12', 방이 없으면 제목이 곧 종류라 횟수만.
  const sub = [row.currency === 'beta' ? t(row.label) : `${row.name || row.sessionId ? `${t(row.label)} ` : ''}${t('{n}회', { n: row.count.toLocaleString(locale) })}`, time].join(' · ')
  const inner = <>
    <span className={styles.avatar} aria-hidden>
      {row.image ? <CharacterPhoto src={row.image} alt="" size="avatar" sizes="48px" width={48} height={48} />
        : row.name ? <span style={{ color: row.accent ?? undefined }}>{title.slice(0, 1)}</span>
        : <img src={row.currency === 'beta' ? '/beta-token.png' : '/miro-token.svg'} alt="" style={{ width: 26, height: 26 }} />}
    </span>
    <span className={styles.copy}><span className={styles.title}>{title}</span><span className={styles.sub}>{sub}</span></span>
    <span className={styles.amount} data-usage-amount={row.amount} data-usage-currency={row.currency}>
      −{row.amount.toLocaleString(locale)}{row.currency === 'beta' && <small>{t('분')}</small>}
      <img src={row.currency === 'beta' ? '/beta-token.png' : '/miro-token.svg'} alt="" width={18} height={18} />
      <span className="sr-only">{row.currency === 'beta' ? t('베타') : t('알파')}</span>
    </span>
  </>
  return row.open && row.sessionId
    ? <TransitionLink href={`/chat/${row.sessionId}`} className={styles.row}>{inner}</TransitionLink>
    : <div className={styles.row}>{inner}</div>
}
