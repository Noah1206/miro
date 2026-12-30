import { redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { Back, Page } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { myPayouts, PAYOUT_KRW_PER_TOKEN, PAYOUT_MIN_KRW, payoutClosed, payoutOpen, withdrawableTokens } from '@/lib/usage/creator-payout'
import { PayoutForm } from './form'
import styles from '../earnings.module.css'

const STATUS: Record<string, string> = { requested: '송금 대기', paid: '송금 완료', rejected: '반려' }

/** 11/11 창작 보상 출금 신청 — 내 캐릭터 화면의 창작 보상 칸에서 들어온다. */
export default async function PayoutPage() {
  const user = await currentUser()
  if (!user) redirect('/login')
  const t = await getT()
  const [withdrawable, history] = await Promise.all([withdrawableTokens(user.id), myPayouts(user.id)])
  const won = (n: number) => t('{n}원', { n: n.toLocaleString('ko-KR') })
  return (
    <Page wide>
      <header className={styles.header}><Back href="/earnings" /><h1>{t('출금 신청')}</h1></header>
      <div className="pc-cols">
      <div>
      <section style={{ padding: '16px', borderRadius: 'var(--radius-lg)', background: 'var(--color-surface-1)', border: '1px solid var(--color-border)', marginBottom: 16 }}>
        <span className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('수익 잔액')}</span>
        <strong style={{ display: 'block', fontSize: 22, margin: '2px 0' }}>{withdrawable.toLocaleString('ko-KR')} <small style={{ fontSize: 14, fontWeight: 500 }}>≈ {won(withdrawable * PAYOUT_KRW_PER_TOKEN)}</small></strong>
        <p className="t-caption" style={{ color: 'var(--color-text-secondary)', margin: '6px 0 0', lineHeight: 1.6 }}>
          {t('1알파 = {rate}원 · {min} 이상부터 신청할 수 있어요.', { rate: PAYOUT_KRW_PER_TOKEN, min: won(PAYOUT_MIN_KRW) })}<br />
          
          {t('사업소득 3.3%(소득세 3%·지방소득세 0.3%)를 원천징수한 뒤 보내 드려요.')}
        </p>
      </section>
      </div>
      <div>
      {payoutClosed() ? <p className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('출금 신청은 2027년 1월 30일에 끝났어요. 수익은 지갑으로 옮겨서 쓸 수 있어요.')}</p>
        : !payoutOpen() ? <p className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('출금 신청은 12월 22일부터 받아요(약관 개정 시행일).')}</p> : <><p className="t-caption" style={{ color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>{t('출금 신청은 2027년 1월 30일까지 받아요. 그 뒤에는 수익을 지갑으로 옮겨서 쓸 수 있어요.')}</p><PayoutForm withdrawable={withdrawable} krwPerToken={PAYOUT_KRW_PER_TOKEN} minTokens={Math.ceil(PAYOUT_MIN_KRW / PAYOUT_KRW_PER_TOKEN)} /></>}
      {history.length > 0 && (
        <section aria-label={t('신청 내역')} style={{ marginTop: 24 }}>
          <strong className="t-caption" style={{ display: 'block', color: 'var(--color-text-secondary)', marginBottom: 8 }}>{t('신청 내역')}</strong>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {history.map(h => (
              <li key={h.id} style={{ display: 'flex', gap: 12, alignItems: 'baseline', fontSize: 14 }}>
                <span className="t-caption" style={{ color: 'var(--color-text-secondary)', minWidth: 76 }}>{h.createdAt.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' })}</span>
                <span style={{ flex: 1 }}>{t('{n} 알파', { n: h.tokens.toLocaleString('ko-KR') })} · {won(h.netKRW)}{h.status === 'rejected' && h.note ? ` — ${h.note}` : ''}</span>
                <strong style={{ fontSize: 13 }}>{t(STATUS[h.status] ?? h.status)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>
      </div>
    </Page>
  )
}
