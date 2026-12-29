'use client'
import { useState } from 'react'
import type { RechargeProduct } from '@miro/config'
import { Button, TransitionLink } from '@/components/ui'
import { useLanguage, useT } from '@/lib/i18n/client'
import { INTL_LOCALE, msg } from '@/lib/i18n'
import styles from './recharge-catalog.module.css'

/**
 * 충전 금액 목록(11/3) — 금액이 클수록 그림이 풍성해지고(토큰 → 쌓인 토큰 → 가방 → 가방·선물), 금액 버튼을 누르면 바로 주문으로 넘어간다.
 * '다음으로' 단계는 없다.
 */
export type Buyer = { name: string; phone: string; email: string }
export type PayChoice = { method: 'card'; buyer: Buyer } | { method: 'bank' }
const PHONE_KEY = 'miro:buyer-phone'
const phoneOk = (v: string) => /^01[016789]\d{7,8}$/.test(v.replace(/\D/g, ''))
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())

export function RechargeCatalog({ available, products, onPick, onClose, busy = false, picking = null, minor = false, card = null, bank = true, preferBank = false, beta = null, betaFirst = false }: {
  /** 12/22 베타(음성 전용 재화, 1 베타 = 1분) — 있으면 알파 아래에 베타 섹션을 따로 그린다(사용자: 섹션별로). paused = 음성 서버가 멈춘 동안. */
  beta?: { minutes: number; products: RechargeProduct[]; paused?: boolean } | null
  /** 음성 모드에서 연 충전 시트 — 베타 섹션을 위에. */
  betaFirst?: boolean
  available: number; products: RechargeProduct[]; onPick: (id: string, pay: PayChoice) => void; onClose: () => void; busy?: boolean; picking?: string | null
  /** 11/12 만 19세 미만 — 법정대리인 동의 칸에 체크해야 금액 버튼이 눌린다(서버도 같은 확인). */
  minor?: boolean
  /** 11/13 카드 결제(포트원·NHN KCP) — 있으면 결제 수단을 고른다. 이름·이메일은 계정 값으로 미리 채운다. */
  card?: { name: string; email: string } | null
  /** 계좌이체를 받는지(운영 계좌가 설정됐는지). */
  bank?: boolean
  /** 12/15 카드 결제가 실패한 뒤 — 처음부터 계좌이체를 골라 둔다(바뀌면 부모가 key 로 다시 그린다). */
  preferBank?: boolean
}) {
  const t = useT(), locale = INTL_LOCALE[useLanguage()]
  const [guardian, setGuardian] = useState(false)
  const [method, setMethod] = useState<'card' | 'bank'>(card && !preferBank ? 'card' : 'bank')
  // 휴대폰 번호는 이 기기에만 기억한다(다음 결제 편의) — 서버엔 보내지 않고 결제창으로만 넘긴다.
  const [buyer, setBuyer] = useState<Buyer>(() => {
    let phone = ''
    try { phone = localStorage.getItem(PHONE_KEY) ?? '' } catch { /* 저장소를 못 쓰면 빈 칸 */ }
    return { name: card?.name ?? '', phone, email: card?.email ?? '' }
  })
  const buyerReady = buyer.name.trim().length > 0 && phoneOk(buyer.phone) && emailOk(buyer.email)
  const blocked = (minor && !guardian) || (method === 'card' && !buyerReady)
  const need = method === 'card' && !buyerReady
    ? !buyer.name.trim() ? { id: 'buyer-name', text: msg('이름을 적으면 결제할 수 있어요') }
      : !phoneOk(buyer.phone) ? { id: 'buyer-phone', text: buyer.phone ? msg('휴대폰 번호를 다시 확인해 주세요') : msg('휴대폰 번호를 적으면 결제할 수 있어요') }
      : { id: 'buyer-email', text: msg('이메일을 확인해 주세요') }
    : minor && !guardian ? { id: 'buyer-guardian', text: msg('위의 동의를 체크하면 결제할 수 있어요') } : null
  const pick = (id: string) => {
    if (method === 'bank') return onPick(id, { method: 'bank' })
    try { localStorage.setItem(PHONE_KEY, buyer.phone) } catch { /* 무시 */ }
    onPick(id, { method: 'card', buyer: { name: buyer.name.trim(), phone: buyer.phone.replace(/\D/g, ''), email: buyer.email.trim() } })
  }
  const field = { minHeight: 40, padding: '0 12px', borderRadius: 10, border: '1px solid var(--color-border)', background: 'var(--color-surface-1)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 14, minWidth: 0 } as const
  const chip = (on: boolean) => ({ flex: 1, minHeight: 38, borderRadius: 999, border: on ? '1.5px solid var(--color-text-primary)' : '1px solid var(--color-border)', background: on ? 'var(--color-surface-2)' : 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', font: 'inherit', fontSize: 14, fontWeight: on ? 600 : 400 }) as const
  const number = (n: number) => n.toLocaleString(locale)
  // 12/22 사용자: 섹션별로 — 알파(대화·사진)와 베타(음성)를 한 시트에 섹션으로 나눠 보인다. 결제 수단·구매자 정보는 위에서 한 번만.
  const rows = (list: RechargeProduct[], isBeta: boolean) => {
    const last = Math.max(1, list.length - 1)
    return <ul className={styles.options} aria-label={isBeta ? t('충전할 베타') : t('충전할 금액')}>
      {list.map((p, i) => {
        const id = `recharge:${p.id}`
        return <li key={p.id} className={styles.option}>
          {isBeta ? <BetaArt /> : <TokenArt tier={list.length === 1 ? 0 : Math.round(i * 4 / last)} />}
          <span className={styles.quantity}><strong>{number(p.units)}</strong><small>{isBeta ? t('분') : t('알파')}</small>
            {/* 11/12 첫 구매 할인이 걸린 상품에 할인율 태그 */}
            {p.firstPriceMinor && <><i className={styles.break} aria-hidden /><em className={styles.tag}>{t('{n}% 할인', { n: Math.round((1 - p.firstPriceMinor / p.priceMinor) * 100) })}</em><s className={styles.was}>{t('{n}원', { n: number(p.priceMinor) })}</s></>}</span>
          <button type="button" className={styles.price} value={id} disabled={busy || blocked} aria-busy={picking === id} onClick={() => pick(id)}
            aria-label={isBeta ? t('베타 {units}분을 {price}에 충전', { units: number(p.units), price: t('{n}원', { n: number(p.priceMinor) }) })
              : t('{units} 알파를 {price}에 충전', { units: number(p.units), price: t('{n}원', { n: number(p.firstPriceMinor ?? p.priceMinor) }) })}>
            {picking === id ? <span className={styles.spinner} aria-hidden /> : t('{n}원', { n: number(p.firstPriceMinor ?? p.priceMinor) })}
          </button>
        </li>
      })}
      {!list.length && <li><p>{isBeta ? t('판매 중인 베타 상품이 없어요.') : t('판매 중인 알파 상품이 없어요.')}</p></li>}
    </ul>
  }
  const alphaSection = <section key="alpha" className={styles.section} data-recharge-section="alpha">
    <div className={styles.balance}>
      <span><b className={styles.name}>{t('알파')}</b>{t('대화·사진에 써요')}</span>
      <strong><img src="/miro-token.svg" alt="" width={20} height={20} />{number(available)}<small>{t('알파')}</small></strong>
    </div>
    {rows(products, false)}
  </section>
  const betaSection = beta && <section key="beta" className={styles.section} data-recharge-section="beta">
    <div className={styles.balance}>
      <span><b className={styles.name}>{t('베타')}</b>{t('음성 모드에 써요')}</span>
      <strong><img src="/beta-token.png" alt="" width={20} height={20} />{number(beta.minutes)}<small>{t('분')}</small></strong>
    </div>
    {/* 음성 서버가 멈춘 동안에도 살 수는 있다 — 지금은 못 쓴다는 것을 사기 전에 알린다. */}
    {beta.paused && <p className={styles.note} role="note">{t('음성 모드는 지금 점검 중이에요. 충전한 베타는 다시 열리면 바로 쓸 수 있어요.')}</p>}
    {rows(beta.products, true)}
  </section>
  return <div className={styles.catalog}>
    {minor && <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: '0 0 12px', padding: 12, borderRadius: 12, background: 'var(--color-surface-2)', fontSize: 13, lineHeight: 1.5, cursor: 'pointer' }}>
      <input id="buyer-guardian" type="checkbox" checked={guardian} onChange={e => setGuardian(e.target.checked)} style={{ marginTop: 3, accentColor: 'var(--color-lavender-500)' }} />
      {/* 11/14 사용자: 생년월일을 받지 않아 나이를 모르는 사람(성인 인증 전)에게 띄운다 — 성인도 체크할 수 있는 문장으로. */}
      <span><strong>{t('만 19세 이상이거나, 법정대리인(부모님)의 동의를 받았어요')}</strong><br />
        <span style={{ color: 'var(--color-text-secondary)' }}>{t('만 19세 미만은 법정대리인 동의가 필요해요. 동의 없이 결제한 경우 본인이나 법정대리인이 결제를 취소할 수 있어요.')}</span></span>
    </label>}
    {card && <div style={{ display: 'grid', gap: 10, margin: '0 0 12px' }}>
      {bank && <div role="radiogroup" aria-label={t('결제 수단')} style={{ display: 'flex', gap: 8 }}>
        <button type="button" role="radio" aria-checked={method === 'card'} onClick={() => setMethod('card')} style={chip(method === 'card')}>{t('카드 결제')}</button>
        <button type="button" role="radio" aria-checked={method === 'bank'} onClick={() => setMethod('bank')} style={chip(method === 'bank')}>{t('계좌이체')}</button>
      </div>}
      {method === 'card' && <div style={{ display: 'grid', gap: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{t('결제창에 필요한 구매자 정보예요. 결제대행사(KG이니시스)로만 전달돼요.')}</span>
        <input id="buyer-name" value={buyer.name} onChange={e => setBuyer(b => ({ ...b, name: e.target.value }))} maxLength={30} autoComplete="name" placeholder={t('이름')} aria-label={t('구매자 이름')} style={field} />
        <input id="buyer-phone" value={buyer.phone} onChange={e => setBuyer(b => ({ ...b, phone: e.target.value }))} maxLength={13} inputMode="tel" autoComplete="tel" placeholder={t('휴대폰 번호 (- 없이)')} aria-label={t('구매자 휴대폰 번호')} aria-invalid={!!buyer.phone && !phoneOk(buyer.phone)} style={field} />
        <input id="buyer-email" value={buyer.email} onChange={e => setBuyer(b => ({ ...b, email: e.target.value }))} maxLength={100} type="email" autoComplete="email" placeholder={t('이메일')} aria-label={t('구매자 이메일')} aria-invalid={!!buyer.email && !emailOk(buyer.email)} style={field} />
      </div>}
    </div>}
    {/* 12/29 금액 버튼이 왜 잠겼는지 — 전에는 말없이 흐렸다. 누르면 비어 있는 칸으로 간다. */}
    {need && <button type="button" className={styles.need} role="status" onClick={() => document.getElementById(need.id)?.focus()}>{t(need.text)}</button>}
    {betaFirst ? [betaSection, alphaSection] : [alphaSection, betaSection]}
    <p className={styles.note} data-refund-notice>{t('결제하면 바로 알파가 지갑에 들어와요(배송·교환 없음). 충전한 날부터 7일 안에는 쓰지 않은 알파를 환불받을 수 있어요. 이미 쓴 알파는 환불되지 않아요.')}
      {beta && <><br />{t('베타는 음성 모드 전용이에요. 음성을 켜 둔 1분마다 1분씩 줄어요. 결제하면 바로 들어오고(배송·교환 없음), 충전한 날부터 7일 안에는 쓰지 않은 베타를 환불받을 수 있어요. 이미 쓴 베타는 환불되지 않아요.')}</>}
      {' '}<TransitionLink href="/terms/refund">{t('취소·환불 규정')}</TransitionLink></p>
    <div className={styles.footer}>
      <Button full variant="ghost" size="sm" onClick={onClose} style={{ minHeight: 36, padding: '4px 12px', fontSize: 13 }}>{t('나중에')}</Button>
    </div>
  </div>
}

/** 베타(음성) 상품 줄의 그림 — 12/22 사용자: 베타 토큰은 알파 토큰(라벤더 하트)과 같은 그림의 청록색(public/beta-token.png, 원본의 색만 돌렸다). */
function BetaArt() {
  return <img className={styles.art} src="/beta-token.png" alt="" aria-hidden width={64} height={64} decoding="async" />
}

/** 금액 단계별 그림(11/3 힉스필드 GPT Image 2.5로 한 장에 5단계를 그려 잘랐다 — 같은 배율·바닥 맞춤이라 금액이 클수록 커 보인다). */
function TokenArt({ tier }: { tier: number }) {
  return <img className={styles.art} src={`/recharge/pack-${Math.min(4, Math.max(0, tier)) + 1}.png`} alt="" aria-hidden width={64} height={64} decoding="async" />
}
