import type { Metadata } from 'next'
import { ATTENDANCE_GRANT, POLICY, WELCOME_GRANT } from '@miro/config'
import { LegalShell } from '../legal-shell'
import styles from '../legal.module.css'
import { TURN_PROMO, WELCOME_DISCOUNT_DAYS, chatModelOptions } from '@/lib/ai/chat-models'
import { CREATOR_REWARD_RATE } from '@/lib/usage/creator-reward'
import { NUMBER_CHANGES } from '@/lib/legal/changelog'
import { getT } from '@/lib/i18n/server'

export const dynamic = 'force-dynamic'
export async function generateMetadata(): Promise<Metadata> { const t = await getT(); return { title: t('운영 숫자와 변경 기록') } }

/**
 * 12/4 사용자(커뮤니티 불만 1위 '공지 없는 변경'): 지금 적용 중인 숫자를 코드의 설정값에서 그대로 읽어 보여 준다 — 값을 바꾸면 이 화면도 같이 바뀐다.
 * 아래 변경 기록은 lib/legal/changelog.ts(숫자를 바꿀 때 한 줄씩 적는다).
 */
export default async function NumbersPage() {
  const t = await getT()
  const n = (v: number) => v.toLocaleString('ko-KR')
  // 방문자 기준(= 가입하면 받는 할인가)과 정가. 기본 길이(장면 하나)만.
  const models = (await chatModelOptions('')).choices.filter(c => c.length === 'scene')
  const rows: Array<[string, string]> = [
    [t('가입 선물'), t('{n} 워든 · 받은 날부터 {d}일', { n: n(WELCOME_GRANT.units), d: WELCOME_GRANT.validDays })],
    [t('출석'), t('매일 {n} 워든 · 받은 날부터 {d}일', { n: n(ATTENDANCE_GRANT.daily), d: ATTENDANCE_GRANT.dailyValidDays })],
    [t('연속 출석'), t('{s}일 연속마다 {n} 워든 더 · 받은 날부터 {d}일', { s: ATTENDANCE_GRANT.streakDays, n: n(ATTENDANCE_GRANT.weeklyBonus), d: ATTENDANCE_GRANT.bonusValidDays })],
    [t('기억'), t('최근 대화 {n}턴은 원문 그대로 읽어요', { n: POLICY.context.recentMessageCount / 2 })],
    [t('창작 보상'), t('내 작품과의 대화에 쓰인 워든의 {n}%', { n: Math.round(CREATOR_REWARD_RATE * 100) })],
    [t('가입 할인'), t('가입한 날부터 {d}일 동안 모든 모델 {n}% 할인', { d: WELCOME_DISCOUNT_DAYS, n: Math.round(TURN_PROMO.rate * 100) })],
    [t('실패한 답'), t('답을 만들지 못한 턴은 워든을 깎지 않아요')],
  ]
  return (
    <LegalShell current="numbers" title={t('운영 숫자와 변경 기록')} back="/home"
      toc={[{ id: 'now', title: t('지금 적용 중인 숫자') }, { id: 'price', title: t('모델별 한 턴 가격') }, { id: 'log', title: t('변경 기록') }]}>
      <p className={styles.lead}>{t('이 화면의 숫자는 서비스가 실제로 쓰는 설정값을 그대로 읽어 보여 줘요. 값을 바꾸면 이 화면도 같이 바뀌고, 바꾼 내용은 아래 변경 기록에 남겨요.')}</p>
      <section>
        <h2 id="now">{t('지금 적용 중인 숫자')}</h2>
        <dl style={{ margin: '24px 0 0', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '8px 16px' }}>
          {rows.flatMap(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={`${k}-v`} style={{ margin: 0, color: 'var(--color-text-primary)' }}>{v}</dd>])}
        </dl>
      </section>
      <section>
        <h2 id="price">{t('모델별 한 턴 가격')}</h2>
        <p>{t('보통 길이의 답 하나에 보통 빠지는 워든이에요. 실제 차감은 답마다 다르고, 대화방에서 답을 길게 누르면 그 답에 빠진 워든을 볼 수 있어요.')}</p>
        <div className={styles.tableWrap}>
          <table style={{ minWidth: 360 }}>
            <thead><tr>{[t('모델'), t('가입 할인가'), t('정가')].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {models.map(m => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td style={{ color: 'var(--color-text-primary)' }}>{n(m.typicalTokens)}</td>
                  <td>{n(m.listTokens ?? m.typicalTokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2 id="log">{t('변경 기록')}</h2>
        <div lang="ko" className={styles.tableWrap}>
          <table style={{ minWidth: 560 }}>
            <thead><tr>{[t('날짜'), t('무엇을'), t('바뀌기 전'), t('바뀐 뒤'), t('이유')].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>
              {NUMBER_CHANGES.map(c => (
                <tr key={`${c.date}-${c.what}`}>
                  <td style={{ whiteSpace: 'nowrap' }}>{c.date}</td>
                  <td>{c.what}</td>
                  <td>{c.before}</td>
                  <td style={{ color: 'var(--color-text-primary)' }}>{c.after}</td>
                  <td>{c.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </LegalShell>
  )
}
