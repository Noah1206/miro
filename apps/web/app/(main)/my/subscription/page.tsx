import { redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { walletSnapshot } from '@/lib/wallet/service'
import { usageHistory } from '@/lib/wallet/usage-history'
import { myReferral } from '@/lib/referral'
import { Page, PageHeader } from '@/components/ui'
import { getT } from '@/lib/i18n/server'
import { CouponCard } from '../coupon-card'
import { UsageHistoryView } from './usage-history'
import styles from '../my.module.css'

/**
 * 사용 내역 — 프로필의 잔액 카드를 누르면 온다. 12/22 사용자: 쓴 것만(알파·베타) 날짜별로, 대화방마다 한 줄.
 * 잔액·충전은 프로필 카드에 있어 여기서는 뺐다. 받은 것·주문은 아래 '충전·지급 내역', 쿠폰·추천인 코드 칸(11/19)도 그 아래. ?coupon= 이면 칸이 채워진 채로.
 */
export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<{ coupon?: string }> }) {
  const user = await currentUser()
  const coupon = (await searchParams).coupon?.trim().slice(0, 40) || null
  if (!user) redirect(`/login?next=${encodeURIComponent(`/my/subscription${coupon ? `?coupon=${encodeURIComponent(coupon)}` : ''}`)}`)
  const [wallet, usage, referral, t] = await Promise.all([walletSnapshot(user.id), usageHistory(user.id), myReferral(user.id), getT()])
  return <Page wide>
    <PageHeader back="/my" title={t('사용 내역')} />
    <div className="pc-cols" style={{ '--pc-cols': 'minmax(0, 1fr) minmax(340px, 40%)' } as React.CSSProperties}>
    <UsageHistoryView initial={usage} beta={!!wallet.beta} earnings={wallet.earnings ?? 0} />
    <div className={`${styles.tokenVars} ${styles.flat}`} style={{ marginTop: 20 }}><CouponCard referral={referral} initialCode={coupon} /></div>
    </div>
  </Page>
}
