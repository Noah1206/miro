/**
 * 확정된 가격과 제공량 안내 — 2026-09-16 사용자 결정.
 *
 * 11/22 사용자: 1미로 = 1원(기본) — 지급량을 28/3배로(2,800원 = 2,800미로), 큰 상품 보너스 비율은 그대로. 안내용이며
 * 실제 판매는 여전히 MIRO_RECHARGE_PRODUCTS 가 채워져야 열린다(운영 값도 같은 배수로 바꿨다). 기존 잔액은 숫자 그대로 둔다(사용자 결정).
 */
// 12/30 사용자: 가장 싸게 팔 때도 30% 남게 — 큰 상품 보너스를 없애고 모두 1알파 = 1원(그 전엔 46,500원에 70,000알파라 1알파가 0.66원, 첫 구매면 0.57원).
export const PLANNED_RECHARGE_TIERS = [
  { priceKRW: 2800, units: 2800 },
  { priceKRW: 6500, units: 6500 },
  { priceKRW: 13000, units: 13000 },
  { priceKRW: 28000, units: 28000 },
  { priceKRW: 46500, units: 46500 },
] as const

/** 가입 보상 — 2026-10-16: 첫 가입 설정을 마치면 1,000토큰, 7일 뒤 소멸. 계정당 한 번. */
export const WELCOME_GRANT = { units: 1500, validDays: 7 } as const
/** 11/10 사용자: 출석 체크(프로필 버튼)로 하루 1,500토큰(그날 KST 자정에 소멸), 7일 연속 출석마다 1,500 추가(7일 유효).
 *  11/14 사용자: 둘 다 1,500→500(쌀먹 비용) — 최소 잔액 MIN_TURN_BALANCE 보다 많아 출석만으로도 대화를 시작할 수 있다. */
export const ATTENDANCE_GRANT = { daily: 500, weeklyBonus: 500, streakDays: 7, dailyValidDays: 7, bonusValidDays: 7 } as const
/** 11/18 사용자: 추천인 코드 — 친구는 코드를 넣으면 바로 1,000, 추천인은 친구가 대화 3턴을 하면 2,000(상한 없음). 가입 7일 안의 계정만 코드를 넣을 수 있다. */
export const REFERRAL_GRANT = { referee: 1000, referrer: 2000, afterTurns: 3, validDays: 7, joinWindowDays: 7 } as const
/** 대화를 시작하려면 잔액이 이만큼 있어야 한다(11/18 사용자: 1,000 으로 올렸다가 같은 날 500 으로 되돌림).
 *  12/31 사용자: 500 → 200 — 출석 500 만 받은 첫날 한 턴 쓰면 340 이 남는데도 막혔다. 한 턴 예상 값이 200 을 넘는 모델·길이는 그 값이 있어야 한다(turn.ts needTokens). */
export const MIN_TURN_BALANCE = 200

/**
 * 충전 상품 카탈로그. 가격·제공량·유효기간은 Product Decision 이라 코드에 박지 않는다.
 *
 * 기본값은 빈 목록 — 아무것도 팔지 않는 상태다. 운영에서 MIRO_RECHARGE_PRODUCTS 로
 * 상품을 넣어야 비로소 판매가 열린다. 잘못된 설정은 fail closed 로 막는다
 * (usagePolicy 와 같은 방침): 값이 의심스러우면 파는 대신 멈춘다.
 */
export type RechargeProduct = {
  /** 서버가 아는 상품 식별자. 브라우저는 이 id 만 보내고 가격은 보내지 않는다. */
  id: string
  /** 사용자에게 보이는 이름. */
  name: string
  /** 지급할 사용량. usage weights 와 같은 단위다. */
  units: number
  /** 최소 화폐 단위 (KRW 는 원). 정수만 — 부동소수 금액을 만들지 않는다. */
  priceMinor: number
  currency: string
  /** 지급 후 유효기간(일). 생략하면 만료 없음 — 정책 확정 전 기본값이다. */
  validDays?: number
  /** 11/12 이 사용자가 이 상품을 처음 살 때의 할인가(서버가 지갑 화면용으로 붙인다). 없으면 정가. */
  firstPriceMinor?: number
}

/** 11/12 사용자 결정: 상품마다 첫 구매 한 번은 정가의 6/7(2,800→2,400원, 약 14.3% 할인), 100원 단위(6,500→5,600 · 13,000→11,100 · 28,000→24,000 · 46,500→39,900).
 *  12/30 사용자: 할인 끝 — 정가 그대로 돌려준다(할인가가 정가와 같으면 화면도 할인 표시를 하지 않는다). 다시 열려면 여기만 바꾼다. */
export const firstPurchasePrice = (priceMinor: number) => priceMinor

export type RechargeCatalog = { products: RechargeProduct[] }

/** 12/22 사용자: 재화 이름 — 대화·사진 등에 쓰는 기본 재화는 '알파'(11/29~12/22 '워든', 그 전 '미로'·'토큰' — 옛 주석에는 그 이름이 남아 있다), 음성 전용 재화는 '베타'. */
/**
 * 12/22 사용자: 베타 = 음성 전용 재화(1 베타 = 음성 1분), 돈으로만 산다. 같은 충전 상품 목록(MIRO_RECHARGE_PRODUCTS)에 넣되
 * id 가 'beta-' 로 시작하면 베타 상품이고 units 는 분이다 — 주문 표에는 상품 id 만 남으므로 id 로 가린다(카탈로그가 바뀌어도 지급 종류가 안 바뀐다).
 * 첫 구매 할인은 없다(사용자: 값 그대로).
 */
export const isBetaProduct = (id: string | null | undefined) => !!id?.startsWith('beta-')
/** 운영자 알림·주문명에 쓰는 지급량 글. */
export const unitsLabel = (productId: string | null | undefined, units: number) =>
  isBetaProduct(productId) ? `베타 ${units.toLocaleString('ko-KR')}분` : `${units.toLocaleString('ko-KR')} 알파`

const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/
const CURRENCY = /^[A-Z]{3}$/

/** 12/24 onlyUsers(사용자 id 목록)를 적은 상품은 그 사람에게만 보이고 팔린다 — 누구인지 모르면(공개 가격표) 숨긴다. 운영자가 실제 카드로 확인하는 1원 상품에 쓴다. */
function allProducts(userId?: string): RechargeProduct[] {
  const raw = process.env.MIRO_RECHARGE_PRODUCTS
  if (!raw) return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { throw new Error('invalid recharge catalog') }
  const list = Array.isArray(parsed) ? parsed : (parsed as { products?: unknown })?.products
  if (!Array.isArray(list)) throw new Error('invalid recharge catalog')

  const products: RechargeProduct[] = []
  const seen = new Set<string>()
  for (const item of list) {
    const p = item as Partial<RechargeProduct> & { onlyUsers?: unknown[] }
    if (typeof p.id !== 'string' || !ID.test(p.id) || seen.has(p.id)) throw new Error('invalid recharge catalog')
    if (typeof p.name !== 'string' || p.name.trim() === '' || p.name.length > 60) throw new Error('invalid recharge catalog')
    if (!Number.isSafeInteger(p.units) || (p.units as number) <= 0) throw new Error('invalid recharge catalog')
    // 베타 한 묶음은 60분까지(잔액 표 한 줄이 3,600초까지).
    if (isBetaProduct(p.id) && (p.units as number) > 60) throw new Error('invalid recharge catalog')
    // 0 원 상품은 결제 없이 잔액을 지급하게 되므로 받지 않는다.
    if (!Number.isSafeInteger(p.priceMinor) || (p.priceMinor as number) <= 0) throw new Error('invalid recharge catalog')
    if (typeof p.currency !== 'string' || !CURRENCY.test(p.currency)) throw new Error('invalid recharge catalog')
    if (p.validDays !== undefined && (!Number.isSafeInteger(p.validDays) || p.validDays <= 0)) throw new Error('invalid recharge catalog')
    if (p.onlyUsers !== undefined && !Array.isArray(p.onlyUsers)) throw new Error('invalid recharge catalog')
    seen.add(p.id)
    if (p.onlyUsers && !(userId && p.onlyUsers.includes(userId))) continue
    products.push({ id: p.id, name: p.name, units: p.units as number, priceMinor: p.priceMinor as number, currency: p.currency, ...(p.validDays === undefined ? {} : { validDays: p.validDays }) })
  }
  return products
}

/** 알파 충전 상품만 — 베타 상품은 betaProducts(). */
export function rechargeCatalog(userId?: string): RechargeCatalog {
  return { products: allProducts(userId).filter(p => !isBetaProduct(p.id)) }
}
export function betaProducts(userId?: string): RechargeProduct[] {
  return allProducts(userId).filter(p => isBetaProduct(p.id))
}

/** 판매 중인 상품만 서버가 인정한다(알파·베타 모두). 브라우저가 보낸 id 는 반드시 여기를 통과해야 한다. */
export function rechargeProduct(id: string, userId?: string): RechargeProduct | null {
  return allProducts(userId).find(p => p.id === id) ?? null
}
