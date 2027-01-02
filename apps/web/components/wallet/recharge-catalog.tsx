'use client'
import { useId, useState } from 'react'
import type { RechargeProduct } from '@miro/config'
import { Button, ButtonLink, Tabs, TransitionLink } from '@/components/ui'
import { useLanguage, useT } from '@/lib/i18n/client'
import { INTL_LOCALE, msg } from '@/lib/i18n'
import styles from './recharge-catalog.module.css'

/**
 * 충전 화면 — 1/3 사용자: 보유량 → 알파·베타 탭 → 고르는 상품 카드 → 결제 수단 → 결제하기 → 환불 안내 순서로.
 * 전에는 금액 버튼을 누르면 바로 주문으로 넘어갔다(11/3). 이제 고른 뒤 '결제하기'를 눌러야 주문된다.
 * 금액이 클수록 그림이 풍성해진다(토큰 → 쌓인 토큰 → 가방 → 가방·선물).
 */
export type Buyer = { name: string; phone: string; email: string }
export type PayChoice = { method: 'card'; buyer: Buyer } | { method: 'bank' }
const PHONE_KEY = 'miro:buyer-phone'
const phoneOk = (v: string) => /^01[016789]\d{7,8}$/.test(v.replace(/\D/g, ''))
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())

export function RechargeCatalog({ available, products, onPick, busy = false, picking = null, minor = false, card = null, bank = true, preferBank = false, beta = null, betaFirst = false }: {
  /** 12/22 베타(음성 전용 재화, 1 베타 = 1분) — 있으면 알파와 탭으로 나눈다. paused = 음성 서버가 멈춘 동안. */
  beta?: { minutes: number; products: RechargeProduct[]; paused?: boolean } | null
  /** 음성 모드에서 연 충전 시트 — 베타 탭부터. */
  betaFirst?: boolean
  available: number; products: RechargeProduct[]; onPick: (id: string, pay: PayChoice) => void; busy?: boolean; picking?: string | null
  /** 11/12 만 19세 미만 — 법정대리인 동의 칸에 체크해야 결제할 수 있다(서버도 같은 확인). */
  minor?: boolean
  /** 11/13 카드 결제(포트원·NHN KCP) — 있으면 결제 수단을 고른다. 이름·이메일은 계정 값으로 미리 채운다. */
  card?: { name: string; email: string } | null
  /** 계좌이체를 받는지(운영 계좌가 설정됐는지). */
  bank?: boolean
  /** 12/15 카드 결제가 실패한 뒤 — 처음부터 계좌이체를 골라 둔다(바뀌면 부모가 key 로 다시 그린다). */
  preferBank?: boolean
}) {
  const t = useT(), locale = INTL_LOCALE[useLanguage()], name = useId()
  const [guardian, setGuardian] = useState(false)
  const [method, setMethod] = useState<'card' | 'bank'>(card && !preferBank ? 'card' : 'bank')
  const [tab, setTab] = useState<'alpha' | 'beta'>(beta && betaFirst ? 'beta' : 'alpha')
  const [picked, setPicked] = useState('')
  // 휴대폰 번호는 이 기기에만 기억한다(다음 결제 편의) — 서버엔 보내지 않고 결제창으로만 넘긴다.
  const [buyer, setBuyer] = useState<Buyer>(() => {
    let phone = ''
    try { phone = localStorage.getItem(PHONE_KEY) ?? '' } catch { /* 저장소를 못 쓰면 빈 칸 */ }
    return { name: card?.name ?? '', phone, email: card?.email ?? '' }
  })
  const voice = tab === 'beta' && beta ? beta : null
  const list = voice ? voice.products : products
  // 가운데 상품을 추천으로 골라 둔다 — 탭을 바꾸면 그 탭의 추천으로 돌아간다.
  const best = list[Math.floor(list.length / 2)]
  const product = list.find(p => p.id === picked) ?? best
  const need = method === 'card' && !buyer.name.trim() ? { id: 'buyer-name', text: msg('이름을 적으면 결제할 수 있어요') }
    : method === 'card' && !phoneOk(buyer.phone) ? { id: 'buyer-phone', text: buyer.phone ? msg('휴대폰 번호를 다시 확인해 주세요') : msg('휴대폰 번호를 적으면 결제할 수 있어요') }
    : method === 'card' && !emailOk(buyer.email) ? { id: 'buyer-email', text: msg('이메일을 확인해 주세요') }
    : minor && !guardian ? { id: 'buyer-guardian', text: msg('동의에 체크하면 결제할 수 있어요') } : null
  const pay = () => {
    if (!product) return
    // 12/29 왜 못 누르는지 — 비어 있는 칸으로 데려간다(아래 붙박이 버튼에 가리지 않게 가운데로).
    if (need) { const el = document.getElementById(need.id); el?.scrollIntoView({ block: 'center' }); el?.focus({ preventScroll: true }); return }
    const id = `recharge:${product.id}`   // 서버는 이 앞말이 있는 것만 받는다(wallet-actions.ts·card-actions.ts)
    if (method === 'bank') return onPick(id, { method: 'bank' })
    try { localStorage.setItem(PHONE_KEY, buyer.phone) } catch { /* 무시 */ }
    onPick(id, { method: 'card', buyer: { name: buyer.name.trim(), phone: buyer.phone.replace(/\D/g, ''), email: buyer.email.trim() } })
  }
  const number = (n: number) => n.toLocaleString(locale)
  const won = (n: number) => t('{n}원', { n: number(n) })
  const unit = voice ? t('분') : t('알파')
  const last = Math.max(1, list.length - 1)
  const notice = voice
    ? [msg('베타는 음성 모드 전용이에요. 음성을 켜 둔 1분마다 1분씩 줄어요.'), msg('결제하면 바로 베타가 들어와요(배송·교환 없음).'), msg('충전한 날부터 7일 안에는 쓰지 않은 베타를 환불받을 수 있어요. 이미 쓴 베타는 환불되지 않아요.')]
    : [msg('결제하면 바로 알파가 지갑에 들어와요(배송·교환 없음).'), msg('충전한 날부터 7일 안에는 쓰지 않은 알파를 환불받을 수 있어요. 이미 쓴 알파는 환불되지 않아요.')]
  return <div className={styles.catalog} data-recharge-section={tab}>
    <div className={styles.balance}>
      <div>
        <p>{voice ? t('보유 베타') : t('보유 알파')}</p>
        <strong><img src={voice ? '/beta-token.png' : '/miro-token.svg'} alt="" width={24} height={24} />{number(voice ? voice.minutes : available)}<small>{unit}</small></strong>
      </div>
      <ButtonLink href="/my/subscription" size="sm">{t('전체 내역')}</ButtonLink>
    </div>
    {beta && <Tabs id="recharge-tabs" active={tab} onChange={k => setTab(k as 'alpha' | 'beta')} tabs={[{ key: 'alpha', label: t('알파 충전') }, { key: 'beta', label: t('베타 충전') }]} />}
    {/* 음성 서버가 멈춘 동안에도 살 수는 있다 — 지금은 못 쓴다는 것을 사기 전에 알린다. */}
    {voice?.paused && <p className={styles.paused} role="note">{t('음성 모드는 지금 점검 중이에요. 충전한 베타는 다시 열리면 바로 쓸 수 있어요.')}</p>}
    <section className={styles.section}>
      <h3>{voice ? t('충전할 베타') : t('충전할 금액')}</h3>
      <ul className={styles.options} aria-label={voice ? t('충전할 베타') : t('충전할 금액')}>
        {list.map((p, i) => <li key={p.id}>
          <label className={styles.option}>
            {p === best && list.length > 2 && <em className={styles.best}>{t('추천')}</em>}
            <input type="radio" className={styles.radio} name={`${name}product`} value={`recharge:${p.id}`} checked={p === product} disabled={busy} onChange={() => setPicked(p.id)} />
            <span className={styles.goods}>
              {voice ? <BetaArt /> : <TokenArt tier={list.length === 1 ? 0 : Math.round(i * 4 / last)} />}
              <span className={styles.quantity}><strong>{number(p.units)}</strong><small>{unit}</small></span>
            </span>
            <span className={styles.price}>
              {/* 11/12 첫 구매 할인이 걸린 상품에 할인율과 원래 가격 */}
              {p.firstPriceMinor && <small><em>{t('{n}% 할인', { n: Math.round((1 - p.firstPriceMinor / p.priceMinor) * 100) })}</em> <s>{won(p.priceMinor)}</s></small>}
              {won(p.firstPriceMinor ?? p.priceMinor)}
            </span>
          </label>
        </li>)}
        {!list.length && <li>{voice ? t('판매 중인 베타 상품이 없어요.') : t('판매 중인 알파 상품이 없어요.')}</li>}
      </ul>
    </section>
    <section className={styles.section}>
      <h3>{t('결제 수단')}</h3>
      <div role="radiogroup" aria-label={t('결제 수단')}>
        {card && <label className={styles.method}><input type="radio" className={styles.radio} name={`${name}method`} checked={method === 'card'} disabled={busy} onChange={() => setMethod('card')} />{t('카드 결제')}</label>}
        {card && method === 'card' && <div className={styles.buyer}>
          <p>{t('결제창에 필요한 구매자 정보예요. 결제대행사(KG이니시스)로만 전달돼요.')}</p>
          <input id="buyer-name" value={buyer.name} onChange={e => setBuyer(b => ({ ...b, name: e.target.value }))} maxLength={30} autoComplete="name" placeholder={t('이름')} aria-label={t('구매자 이름')} />
          <input id="buyer-phone" value={buyer.phone} onChange={e => setBuyer(b => ({ ...b, phone: e.target.value }))} maxLength={13} inputMode="tel" autoComplete="tel" placeholder={t('휴대폰 번호 (- 없이)')} aria-label={t('구매자 휴대폰 번호')} aria-invalid={!!buyer.phone && !phoneOk(buyer.phone)} />
          <input id="buyer-email" value={buyer.email} onChange={e => setBuyer(b => ({ ...b, email: e.target.value }))} maxLength={100} type="email" autoComplete="email" placeholder={t('이메일')} aria-label={t('구매자 이메일')} aria-invalid={!!buyer.email && !emailOk(buyer.email)} />
        </div>}
        {bank && <label className={styles.method}><input type="radio" className={styles.radio} name={`${name}method`} checked={method === 'bank'} disabled={busy} onChange={() => setMethod('bank')} />{t('계좌이체')}</label>}
      </div>
    </section>
    {minor && <label className={styles.guardian}>
      <input id="buyer-guardian" type="checkbox" checked={guardian} onChange={e => setGuardian(e.target.checked)} />
      {/* 11/14 사용자: 생년월일을 받지 않아 나이를 모르는 사람(성인 인증 전)에게 띄운다 — 성인도 체크할 수 있는 문장으로. */}
      <span><strong>{t('만 19세 이상이거나, 법정대리인(부모님)의 동의를 받았어요')}</strong>
        <small>{t('만 19세 미만은 법정대리인 동의가 필요해요. 동의 없이 결제한 경우 본인이나 법정대리인이 결제를 취소할 수 있어요.')}</small></span>
    </label>}
    <div className={styles.footer}>
      {need && <p role="status">{t(need.text)}</p>}
      <Button full variant="primary" data-pay aria-disabled={!!need} disabled={busy || !product} status={picking ? 'loading' : 'idle'} onClick={pay}>
        {product ? t('{n}원 결제하기', { n: number(product.firstPriceMinor ?? product.priceMinor) }) : t('결제하기')}
      </Button>
    </div>
    <div className={styles.notice} data-refund-notice>
      <h3>{voice ? t('환불 정책 및 베타 이용 안내') : t('환불 정책 및 알파 이용 안내')}</h3>
      <ul>{notice.map(line => <li key={line}>{t(line)}</li>)}<li><TransitionLink href="/terms/refund">{t('취소·환불 규정')}</TransitionLink></li></ul>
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
