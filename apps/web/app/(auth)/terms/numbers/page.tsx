import type { Metadata } from 'next'
import { ATTENDANCE_GRANT, POLICY, WELCOME_GRANT, rechargeCatalog } from '@miro/config'
import { LegalShell } from '../legal-shell'
import styles from '../legal.module.css'
import { TURN_INCLUDED_OUTPUT, TURN_PROMO, WELCOME_DISCOUNT_DAYS, chatModelOptions } from '@/lib/ai/chat-models'
import { CREATOR_REWARD_RATES, creatorRewardRate } from '@/lib/usage/creator-reward'
import { payoutClosed } from '@/lib/usage/creator-payout'
import { getT } from '@/lib/i18n/server'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t('운영 숫자') } }

/**
 * 12/4 사용자(커뮤니티 불만 1위 '공지 없는 변경'): 지금 적용 중인 숫자를 코드의 설정값에서 그대로 읽어 보여 준다 — 값을 바꾸면 이 화면도 같이 바뀐다.
 * 12/4 사용자: 변경 기록 같은 세부는 뺀다 — 지금 숫자만.
 */
export default async function NumbersPage() {
  const t = await getT()
  const n = (v: number) => v.toLocaleString('ko-KR')
  // 방문자 기준(= 가입하면 받는 할인가)과 정가. 기본 길이(장면 하나)만.
  const models = (await chatModelOptions('')).choices.filter(c => c.length === 'scene')
  const rows: Array<[string, string]> = [
    [t('가입 선물'), t('{n} 알파 · 받은 날부터 {d}일', { n: n(WELCOME_GRANT.units), d: WELCOME_GRANT.validDays })],
    [t('출석'), t('매일 {n} 알파 · 받은 날부터 {d}일', { n: n(ATTENDANCE_GRANT.daily), d: ATTENDANCE_GRANT.dailyValidDays })],
    [t('연속 출석'), t('{s}일 연속마다 {n} 알파 더 · 받은 날부터 {d}일', { s: ATTENDANCE_GRANT.streakDays, n: n(ATTENDANCE_GRANT.weeklyBonus), d: ATTENDANCE_GRANT.bonusValidDays })],
    [t('기억'), t('최근 대화 {n}턴은 원문 그대로 읽어요', { n: POLICY.context.recentMessageCount / 2 })],
    [t('창작 보상'), t('내 작품과의 대화에 쓰인 알파의 {n}%', { n: Math.round(creatorRewardRate() * 100) }) + (payoutClosed() ? '' : ' · ' + t('창작 보상은 2027년 1월 31일 대화부터 {n}%로 바뀌고, 현금 출금은 1월 30일 신청분까지 받아요.', { n: Math.round(CREATOR_REWARD_RATES.after * 100) }))],
    [t('가입 할인'), t('가입한 날부터 {d}일 동안 모든 모델 {n}% 할인', { d: WELCOME_DISCOUNT_DAYS, n: Math.round(TURN_PROMO.rate * 100) })],
    [t('실패한 답'), t('답을 만들지 못한 턴은 알파를 깎지 않아요')],
  ]
  // 12/10 PG 입점 심사: 로그인 없이 판매 상품·가격·내용이 보여야 한다 — 실제 판매 카탈로그(MIRO_RECHARGE_PRODUCTS)를 그대로.
  let products: ReturnType<typeof rechargeCatalog>['products'] = []
  try { products = rechargeCatalog().products.filter(p => p.currency === 'KRW') } catch { /* 설정 오류면 표를 비운다 */ }
  return (
    <LegalShell current="numbers" title={t('운영 숫자')} back="/"
      toc={[{ id: 'recharge', title: t('충전 상품') }, { id: 'now', title: t('지금 적용 중인 숫자') }, { id: 'price', title: t('모델별 한 턴 가격') }]}>
      <p className={styles.lead}>{t('이 화면의 숫자는 서비스가 실제로 쓰는 설정값을 그대로 읽어 보여 줘요. 값을 바꾸면 이 화면도 같이 바뀌어요.')}</p>
      <section>
        <h2 id="recharge">{t('충전 상품')}</h2>
        <p>{t('알파는 미로에서 AI 캐릭터와 대화하고 사진을 받을 때 쓰는 디지털 이용권이에요. 결제하면 바로 계정에 들어오고, 유효기간 없이 쓸 수 있어요. 모든 상품이 1알파 = 1원이에요.')}</p>
        <div className={styles.tableWrap}>
          <table style={{ minWidth: 360 }}>
            <thead><tr>{[t('상품'), t('제공량'), t('가격')].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {products.map(p => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{t('{n} 알파', { n: n(p.units) })}</td>
                  <td style={{ color: 'var(--color-text-primary)' }}>{t('{n}원', { n: n(p.priceMinor) })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>{t('결제 수단: 신용카드·계좌이체. 배송 없이 결제가 끝나면 바로 내 지갑에 알파가 들어와요(디지털 재화, 교환 없음). 쓰지 않은 알파는 충전한 날부터 7일 안에 환불받을 수 있어요. 자세한 기준은 취소·환불 규정을 봐 주세요.')} <a href="/terms/refund" className="hit">{t('취소·환불 규정')}</a></p>
      </section>
      <section>
        <h2 id="now">{t('지금 적용 중인 숫자')}</h2>
        <dl style={{ margin: '24px 0 0', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px' }}>
          {rows.flatMap(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={`${k}-v`} style={{ margin: 0, color: 'var(--color-text-primary)' }}>{v}</dd>])}
        </dl>
      </section>
      <section>
        <h2 id="price">{t('모델별 한 턴 가격')}</h2>
        <p>{t('한 턴 알파는 기본값에 답이 길어진 만큼 더해져요. 기본값에는 답 {n}토큰(한글 약 700자)까지 들어 있고, 그보다 길면 100토큰마다 아래 값이 더해져요. 대화가 아주 길어져 AI 사용료가 더 든 턴은 최대 20% 더 들 수 있어요. 가입 후 1년 동안의 값이에요. 대화방에서 답을 길게 누르면 그 답에 빠진 알파를 볼 수 있어요.', { n: n(TURN_INCLUDED_OUTPUT) })}</p>
        <div className={styles.tableWrap}>
          <table style={{ minWidth: 360 }}>
            <thead><tr>{[t('모델'), t('기본 알파'), t('넘는 100토큰마다')].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {models.map(m => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td style={{ color: 'var(--color-text-primary)' }}>{n(m.baseTokens ?? m.typicalTokens)}</td>
                  <td>{m.per100Tokens != null ? `+${n(m.per100Tokens)}` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </LegalShell>
  )
}
