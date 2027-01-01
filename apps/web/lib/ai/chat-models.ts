import { adultRegistry, registryFromEnv, providerFromEnv, type ModelDefinition } from '@miro/providers'
import { POLICY, tokenPricing, tokenQuote, tokenRates, tokensForCost, productionRuntime } from '@miro/config'
import { db, users } from '@miro/db'
import { eq } from 'drizzle-orm'
import { PASS_MODEL, carbonPassActive } from '@/lib/usage/creator-reward'
import { DRAFT_MODEL } from '@/lib/usage/draft-turns'
import { TURN_INCLUDED_OUTPUT } from './model-presentation'
export { TURN_INCLUDED_OUTPUT }

export type ChatModel = string
/** 11/19 사용자: 오픈 이벤트 — 11/20~11/26(KST) 채팅방 Haiku 대화는 토큰을 깎지 않는다(음성 턴은 평소대로). ponytail: 날짜 고정, 다음 이벤트 때 env 로. */
const FREE_CHAT = { modelId: 'claude-haiku', from: Date.parse('2026-11-20T00:00:00+09:00'), until: Date.parse('2026-11-27T00:00:00+09:00') }
/** 12/31 사용자: 음성 무료 시간(MIRO_VOICE_FREE)에 음성을 켠 대화는 이 모델(운영 기본 모델)만 알파도 무료 — 비싼 모델은 평소대로 받아 비용이 커지지 않게. 언베일 방도 고른 모델 키가 같다. */
export const voiceFreeModel = (key: string) => key === process.env.MIRO_CHAT_MODEL_ID
export const freeChatTurn = (modelId: string, now = Date.now()) => modelId === FREE_CHAT.modelId && now >= FREE_CHAT.from && now < FREE_CHAT.until
/**
 * 한 턴 최소 차감 = 그 모델·길이의 자기 견적(검증 모델 몫을 뺀 것) × 이 비율.
 * 11/16: 예전엔 검증 모델(Sonnet 급)이 낀 견적의 0.125 였다 — 싼 모델도 최소 11토큰이라 원가의 5~10배가 빠졌다(운영 10일: Luna 원가 8원에 73원, Haiku 9.2배, DeepSeek 4.9배).
 * 자기 견적 기준으로 바꿔 싼 모델은 실제 원가를 따르게 하고(커뮤니티 조사: '내 캐릭터를 싸게'), Sonnet 은 142 × 0.16 = 23 그대로.
 */
export const MIN_TURN_SHARE = 0.16
/** 보통 한 턴에 빠지는 양(안내용) = 자기 견적 × 이 비율 — 운영 10일 Sonnet 평균 27/142. */
const TYPICAL_TURN_SHARE = 0.19
/**
 * 11/18 사용자: 한 자리 수로 보이던 싼 모델도 한 턴 20토큰보다 많게, 그러나 모두 같은 값이 아니라 모델마다 다르게.
 * 21 + 원래 값 × 0.35 로 아래쪽만 들어 올린다 — 원가 순서는 그대로(Haiku 22 · Gemma 23 · DeepSeek 24 · Gemini 3 Flash 26 · 3.8 Flash 27 · Terra 29),
 * 원래 값이 약 32 이상인 모델(Sonnet 등)은 그대로. 최소 차감과 '보통' 안내에 같이 쓴다.
 */
export const liftTurnTokens = (raw: number) => Math.ceil(Math.max(raw, 21 + raw * 0.35))
/** 11/18 사용자: 원가가 똑같은 쌍도 값이 달라야 한다 — 상위·최신 쪽을 1 높게(Luna 21 < Haiku 22, 3.7 Flash 27 < 3.8 Flash 28). */
const TURN_TOKEN_NUDGE: Array<[RegExp, number]> = [[/gpt-6-luna$/, -1], [/gemini-3\.8-flash$/, 1]]
const nudge = (providerModelId: string) => TURN_TOKEN_NUDGE.find(([re]) => re.test(providerModelId))?.[1] ?? 0
/**
 * 11/21 사용자: 한 턴 토큰을 다른 플랫폼의 모델별 최소값을 기준으로 올린다 — '보통 장면'의 최소 차감이 이 값이 되고,
 * 다른 길이·'보통' 안내는 같은 배수로 함께 오른다. 그 플랫폼 목록에 있는 모델은 그 값 그대로(3.8 Flash 는 3.7 보다 1 높게),
 * 없는 모델은 원가가 비슷한 모델 값에 맞췄다. 표에 없는 새 모델은 예전 계산 그대로.
 */
const SCENE_TURN_TOKENS: Record<string, number> = {
  'GPT 6.1 Sol': 214, 'GPT 6.1 Terra': 70, 'GPT 6 Astra': 330,
}
const sceneTokens = (name: string): number | undefined => SCENE_TURN_TOKENS[name]
/**
 * 12/30 밤 사용자: 한 턴 알파 = 기본값 + 답이 길어진 만큼 — 기본값에 출력 1,000토큰(한글 약 700자)까지 들어 있고, 넘으면 100토큰마다 더 받는다.
 * 답이 길수록 더 남는다. 값은 충전이 모두 1알파 = 1원일 때 약 1,700토큰 답에서 30% 남게 잡았다(입력 약 21,800토큰 + 보조 작업 16원, 12/8~30 운영 평균).
 * 넘는 값은 출력 100토큰 원가의 약 4.4배. 3.8 Flash 는 1/1 두 배가 되는 단가로 미리 셈했다. Claude 는 원가 기록이 적어 전과 같은 수준(약 1,700토큰에서 210·490·1,470)으로 형식만 맞췄다.
 * 출력 토큰에는 생각 토큰과 답의 형식(JSON) 글자가 들어 있다. 공지(lib/notices alpha-2026-12-30)의 표와 같아야 한다(chat-models.test.ts 가 맞춰 본다).
 * ponytail: 손으로 정한 표 — 1/12 구글 캐시 보장 뒤 실제 원가를 재서 고친다. 더 싼 충전 상품이 생기면 그만큼 저절로 오른다(turnRate 의 scale).
 */
const TURN_RATES: Record<string, [base: number, per100: number]> = {
  'Gemini 3.8 Flash': [85, 5], 'Gemini 3.7 Flash': [51, 3], 'Gemini 4 Hydrogen': [86, 5], 'Gemini 4 Neon': [148, 10], 'Gemini 4 Carbon': [192, 13], 'Gemini 4 Argon': [192, 13],
  'Claude Sonnet 5.5': [161, 7], 'Claude Opus 5.6': [399, 13], 'Claude Opus 5.5': [399, 13], 'Claude Fable 5.2': [1288, 26],
}
/** 화면의 '보통'과 보낼 수 있는 최소 잔액에 쓰는 길이별 예상 출력 토큰(운영 평균), 길이별 이어 쓰기 횟수(engine long-reply 와 같게). */
const EXPECTED_OUTPUT: Record<ChatLength, number> = { short: 2000, scene: 2500, plus: 4500, long: 5500, saga: 8000 }
const EXTRA_CALLS: Partial<Record<ChatLength, number>> = { plus: 1, long: 1, saga: 2 }
export type TurnRate = { base: number; per100: number; included: number; /** 가입 1년 뒤 정가 배수 × 가장 싼 충전 상품의 알파 값 보정 */ scale: number }
export const turnAlpha = (rate: TurnRate, outputTokens: number) => Math.round((rate.base + rate.per100 * Math.max(0, Math.ceil((outputTokens - rate.included) / 100))) * rate.scale)
/**
 * 12/30 밤 사용자: 턴마다 마진 30% — 실제 원가(받은 대사·이어 쓴 부분·분석)가 답 길이 값으로 모자란 턴은 원가 ÷ 0.7 까지 올려 받는다.
 * 다만 답에 견줘 많이 빠졌다는 느낌이 들지 않게 답 길이 값의 20% 를 넘기지 않는다(지난 118턴에 대 보면 10% 의 턴이 평균 8% 더 낸다).
 * 그래서 입력이 아주 큰 턴은 30% 에 못 미칠 수 있다 — 관리자 /live/margin 에서 턴마다 본다.
 */
export const TURN_MARGIN = 0.3, TURN_TOPUP_MAX = 0.2
export function guardedTurnAlpha(rate: TurnRate, outputTokens: number, costUSD: number, pricing: Pick<ReturnType<typeof tokenPricing>, 'fxKRWPerUSD' | 'revenueKRWPerToken'>) {
  const byLength = turnAlpha(rate, outputTokens)
  const needed = Math.ceil(costUSD * pricing.fxKRWPerUSD / (pricing.revenueKRWPerToken * (1 - TURN_MARGIN)))
  return Math.min(Math.max(byLength, needed), Math.ceil(byLength * (1 + TURN_TOPUP_MAX)))
}
/**
 * 1/1 고른 Gemini 가 장애라 Claude 가 대신 쓴 턴의 알파 — 고른 모델 값과 실제로 쓴 모델 값 중 싼 쪽. 원가 보충(TURN_TOPUP_MAX)은 붙이지 않는다(우리 쪽 장애).
 */
export const backupTurnAlpha = (chosen: TurnRate, served: TurnRate | undefined, outputTokens: number) =>
  Math.min(turnAlpha(chosen, outputTokens), served ? turnAlpha(served, outputTokens) : Infinity)
function turnRate(model: ModelDefinition, discounted: boolean): TurnRate | undefined {
  const listed = TURN_RATES[displayName(model.providerModelId)]
  return listed && { base: listed[0], per100: listed[1], included: TURN_INCLUDED_OUTPUT, scale: promoScale(discounted) / tokenPricing().revenueKRWPerToken }
}
/** 11/21 사용자: 그 플랫폼보다 낮게, 거부감 들지 않게 — 표 값의 70%.
 *  11/22 1미로 = 1원 개편: 표 값(그 플랫폼의 원 단위)이 이제 미로와 같은 단위라 그대로 최소 차감이 된다. 예전 계산이 9배 커졌으므로 '예전 값보다 낮으면 예전 값' 하한은 없앴다.
 *  실제 차감 = max(원가 기반, 이 최소) 라 원가 보호는 그대로다. */
const TURN_TOKEN_RATIO = 0.7
/**
 * 11/29 사용자("너무 비싸다 → 그 플랫폼보다 조금 싸게"): 한 턴 차감의 상한 = 표 값의 90%(같은 길이·같은 할인 기준). 실제 차감은 원가 기반 값을 이 사이(70~90%)로 자른다.
 * 그 전에는 상한이 없어 실제 차감이 표 값의 2~3배였다(운영 7일: 3.8 Flash 평균 183 · 그 플랫폼 64). 생각 강도를 올리면 상한도 같은 배수로 오른다(turn.ts).
 * ponytail: 표에 없는 모델은 상한 없음(원가 기반 그대로). 긴 맥락 턴은 원가가 상한을 넘을 수 있다 — 손해가 보이면 이 비율을 올리거나 입력 맥락을 줄인다.
 */
const TURN_CAP_RATIO = 0.9
const turnCap = (model: ModelDefinition, floorTokens: number) => sceneTokens(displayName(model.providerModelId)) ? Math.round(floorTokens * TURN_CAP_RATIO / TURN_TOKEN_RATIO) : Infinity
/** 한 턴의 최소·상한·예상 — 표(TURN_RATES)에 있는 모델은 답 길이로, 나머지는 예전처럼 원가 기반 값을 최소~상한 사이로. */
function turnRange(model: ModelDefinition, length: ChatLength, output: number, pricing: ReturnType<typeof tokenPricing>, discounted: boolean, named = model) {
  const rate = turnRate(model, discounted)
  if (rate) return { rate, floor: turnAlpha(rate, 0), cap: turnAlpha(rate, output * (1 + (EXTRA_CALLS[length] ?? 0))), expect: turnAlpha(rate, EXPECTED_OUTPUT[length]) }
  const floor = Math.round((liftTurnTokens(tokenQuote(model, output, pricing).maximumTokens * MIN_TURN_SHARE) + nudge(named.providerModelId)) * turnScale(model, pricing) * promoScale(discounted))
  return { floor, cap: turnCap(model, floor) }
}
/** 예전 계산의 '보통 장면' 최소 차감 대비 표 값(× 비율)의 배수 — 표에 없으면 1. */
function turnScale(model: ModelDefinition, pricing: ReturnType<typeof tokenPricing>) {
  const name = displayName(model.providerModelId)
  const listed = sceneTokens(name)
  if (!listed) return 1
  const target = Math.round(listed * TURN_TOKEN_RATIO)
  const scene = liftTurnTokens(tokenQuote(model, POLICY.chatTier.miro.maxOutputTokens, pricing).maximumTokens * MIN_TURN_SHARE) + nudge(model.providerModelId)
  return target / scene
}
/**
 * 11/21 사용자: 비싼 모델은 기간 한정 20% 할인 — 지금 값이 할인가, 정가 = 할인가 ÷ 0.8. 2026-12-31(KST)이 지나면 정가가 자동으로 적용된다.
 * 화면은 기간 안에만 정가(줄 그음)·할인가·'20% 할인'을 보여 준다(실제로 그 기간에만 깎아 주는 할인).
 */
export const TURN_PROMO = { rate: 0.2, until: Date.parse('2027-01-01T00:00:00+09:00'), models: ['Claude Fable 5.2', 'GPT 6 Astra', 'GPT 6.1 Sol', 'Claude Opus 5.6', 'Claude Opus 5.5'] }
const promoModel = (model: ModelDefinition) => TURN_PROMO.models.includes(displayName(model.providerModelId))
/**
 * 11/26 사용자: 가입 1년 할인(전 모델 20%) — 가입한 날부터 365일 동안은 할인가, 지나면 정가를 실제로 받는다.
 * 할인가 = 바꾸기 전 가격(누구도 오르지 않는다). 정가 = 할인가 ÷ 0.8 — 위 TURN_PROMO 모델은 원래 정가가 그 값이라 그대로, 나머지는 정가만 올렸다.
 * 로그인 전(방문자)은 가입하면 받을 값(할인가)을 보여 준다.
 */
export const WELCOME_DISCOUNT_DAYS = 365
export async function welcomeDiscount(userId: string | null | undefined, now = Date.now()): Promise<boolean> {
  if (!userId) return true
  const [u] = await db.select({ createdAt: users.createdAt }).from(users).where(eq(users.id, userId)).limit(1).catch(() => [])
  return !u || now - u.createdAt.getTime() < WELCOME_DISCOUNT_DAYS * 86_400_000
}
/** 최소 차감 배수 — 할인 받는 사람은 1, 1년이 지난 사람은 정가 배수(1/0.8). */
const promoScale = (discounted: boolean) => discounted ? 1 : 1 / (1 - TURN_PROMO.rate)
/** 11/18 사용자: 고르는 목록에서 뺀 모델(예비 역할 gpt-5.4-mini 는 그대로 — 목록에만 안 뜬다). */
// 11/21 사용자: 겹쳐 보이는 모델은 같은 계열의 최신 하나만 — Opus 5.5(5·4.6 뺌), GPT 6.1 Sol·Terra(6 Sol·5.6 Sol·5.6 Terra 뺌), GPT-5.5(5.4 뺌).
// GPT 6 Luna·Gemma 4·DeepSeek 도 뺀다. 예전에 골라 둔 방은 기본 모델로 이어진다.
// 11/21 사용자: Haiku 도 사용자가 고르지 못하게 뺀다(일반·언베일 방 모두). 전에 Haiku 를 골라 둔 방은 기본 모델로 이어진다.
const HIDDEN_CHAT_MODELS = /(^|\/)(gpt-(5\.4(-(mini|nano))?|5\.6-(luna|sol|terra)|6-luna|6-sol)$|claude-opus-(4[.-]6|5)$|claude-haiku-|gemma-4-|deepseek-)/
export type ChatTier = (typeof POLICY.chatTier)[keyof typeof POLICY.chatTier]
export type ChatLength = 'short' | 'scene' | 'plus' | 'long' | 'saga'
/** 답 길이 → 등급(10/28 saga: 아주 긴 대화). */
const TIER_OF = { short: 'short', scene: 'miro', plus: 'plus', long: 'echo', saga: 'saga' } as const
const LENGTHS = ['short', 'scene', 'plus', 'long', 'saga'] as const
export type ChatModelChoice = { id: string; name: string; provider?: string; providerLabel?: string; length: ChatLength; maximumTokens: number; typicalTokens: number; maxOutputTokens: number; /** 12/30 답 길이로 매기는 모델: 기본값(출력 TURN_INCLUDED_OUTPUT 토큰까지)과 넘는 100토큰마다의 값. 이때 typicalTokens 는 그 길이의 예상 값. */ baseTokens?: number; per100Tokens?: number; thinking?: boolean; free?: boolean
  /** 11/21 기간 한정 할인 중이면 정가(보통 한 턴)와 할인율. */
  listTokens?: number; discountRate?: number
  /** 12/26 카본 무료권으로는 못 쓰는 출력량('길게'·'아주 길게') — 화면이 이 선택지(조금 길게)로 바꾸고 안내한다. 서버도 같은 기준으로 낮춘다(turn.ts). */
  capTo?: string
  /** 음성 무료 시간에 음성을 켜면 알파도 무료인 모델(12/31). */
  voiceFree?: boolean }
/** 11/16 생각 강도가 실제로 먹는 모델만 — Claude·GPT 5/6·Gemini 3/4(3.5 Flash 는 생각을 끈 모델). DeepSeek·Grok·Gemma 는 화면에서 막대를 숨기고 서버도 무시한다. */
export const modelThinks = (providerModelId: string) => /(^|\/)(claude-|gpt-[56]|gemini-(3-|3\.[1678]|4-))/.test(providerModelId)
function availableModels(adult: boolean) {
  const registry = adult ? adultRegistry() : registryFromEnv(() => '').registry
  // 11/7 사용자: GPT 도 고르는 목록에 다시 연다(11/3 '목록에서 뺀다'를 뒤집음 — 예비 역할은 그대로).
  const candidates = registry?.models.filter(m => m.enabled && m.chatSelectable !== false && m.capabilities.includes('dialogue')
    && m.inputCost !== undefined && m.outputCost !== undefined && !HIDDEN_CHAT_MODELS.test(m.providerModelId)
    && (!productionRuntime() || !!providerFromEnv(m.provider, m.providerModelId))) ?? []
  // A ready backup remains selectable when no primary is available.
  // Otherwise backups keep their existing role and never displace a primary model.
  const regular = candidates.filter(model => !model.fallback || model.chatSelectable === true)
  // 같은 모델이 두 항목(직결·OpenRouter 공유 등)으로 있으면 앞의 것만 목록에 — 11/3 모델 목록 확장.
  const models = (regular.length ? regular : candidates).filter((m, i, all) => all.findIndex(o => displayName(o.providerModelId) === displayName(m.providerModelId)) === i)
  const pinned = adult ? undefined : process.env.MIRO_CHAT_MODEL_ID
  return pinned ? models.sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned)) : models
}
/**
 * 11/3: 일반·언베일 방의 고르는 목록을 같게 — 목록과 고른 값(choice id)은 일반 레지스트리 기준이고,
 * 언베일 방에서는 같은 모델의 언베일 쪽 짝(OpenRouter 경유 shared-*, 또는 언베일 자체 모델)으로 보낸다.
 * key = 화면·저장에 쓰는 id(두 방이 같다), model = 실제로 부를 모델.
 */
function choiceModels(adult: boolean): Array<{ key: string; model: ModelDefinition }> {
  const main = availableModels(false)
  if (!adult) return main.map(model => ({ key: model.id, model }))
  const own = availableModels(true)
  const byId = new Map(own.map(m => [m.id, m]))
  const paired = main.flatMap(m => {
    const twin = m.id.startsWith('shared-') ? byId.get(m.id.slice('shared-'.length)) : byId.get(`shared-${m.id}`)
    return twin ? [{ key: m.id, model: twin }] : []
  })
  // 일반 목록에 짝이 없는 언베일 모델(예비 제외)은 뒤에 — 일반 키가 없으면 그 모델 id 그대로.
  const covered = new Set(paired.map(p => p.model.id))
  const rest = own.filter(m => !covered.has(m.id) && !paired.some(p => displayName(p.model.providerModelId) === displayName(m.providerModelId))).map(model => ({ key: model.id, model }))
  return paired.length ? [...paired, ...rest] : rest
}
function choiceId(id: string, length: ChatLength) { return `model:${encodeURIComponent(id)}:${length}` }
/** 화면에 보이는 모델 이름('Gemini 3.8 Flash') — 지갑 내역도 같은 이름을 쓴다. */
export const modelName = (id: string) => displayName(id)
function displayName(id: string) {
  // OpenRouter 이름(언베일 방, 11/3): anthropic/claude-sonnet-5.5 · google/gemini-3.8-flash → 직결 이름과 같게.
  id = id.replace(/^(anthropic|google|openai)\//, '')
  // claude-opus-4-6 · claude-opus-4.6 · claude-opus-5 · claude-sonnet-5-5 → Claude Opus 4.6 / Opus 5 / Sonnet 5.5
  const claude = /^claude-(haiku|sonnet|opus)-(\d+)(?:[.-](\d+))?$/.exec(id)
  if (claude) return `Claude ${claude[1]![0]!.toUpperCase()}${claude[1]!.slice(1)} ${claude[2]}${claude[3] ? `.${claude[3]}` : ''}`
  if (id === 'gemini-3-flash-preview') return 'Gemini 3 Flash'
  if (id === 'gemini-3.1-pro-preview') return 'Gemini 3.1 Pro'
  if (id === 'claude-fable-5') return 'Claude Fable 5'
  if (id === 'claude-fable-5-1') return 'Claude Fable 5.1'
  if (/^claude-fable-5[.-]2$/.test(id)) return 'Claude Fable 5.2'
  // google/gemma-4-31b-it → Gemma 4 31B
  const gemma = /^gemma-(\d+)-(\d+)b(?:-.*)?$/.exec(id)
  if (gemma) return `Gemma ${gemma[1]} ${gemma[2]}B`
  const gemini4 = /^gemini-4-(argon|carbon|hydrogen|neon)$/.exec(id)
  if (gemini4) return `Gemini 4 ${gemini4[1]![0]!.toUpperCase()}${gemini4[1]!.slice(1)}`
  // 11/10 GPT 추가: 5.6 시리즈(Luna/Terra/Sol)·5.5·5.4(mini/nano)도 같은 이름 규칙으로.
  const gpt = /^gpt-(\d+(?:\.\d+)?)-(luna|terra|sol|astra)$/.exec(id)
  if (gpt) return `GPT ${gpt[1]} ${gpt[2]![0]!.toUpperCase()}${gpt[2]!.slice(1)}`
  const plain = /^gpt-(\d+(?:\.\d+)?)(?:-(mini|nano))?$/.exec(id)
  if (plain) return `GPT-${plain[1]}${plain[2] ? ` ${plain[2]}` : ''}`
  if (id === 'gemini-3.5-flash-lite') return 'Gemini 3.5 Flash-Lite'
  if (id === 'gemini-3.6-flash') return 'Gemini 3.6 Flash'
  const deepseek = /^deepseek\/deepseek-(.+)$/.exec(id)
  if (deepseek) return `DeepSeek ${deepseek[1]!.replace(/-/g, ' ').replace(/\b[a-z]/g, c => c.toUpperCase())}`
  if (id === 'gemini-3.7-flash') return 'Gemini 3.7 Flash'
  if (id === 'gemini-3.8-flash') return 'Gemini 3.8 Flash'
  return id
}
/**
 * 11/16 사용자: Fable·Opus 는 한 턴에 토큰을 1.5배 더 받는다(Fable 5.1 약 190 → 290, Opus 5.5 약 56 → 84) — 출석 500토큰으로 Fable 을 2.6턴 쓸 수 있었다.
 * 원가 비중을 그만큼 낮춰 견적·예약·차감·최소 차감이 한 값으로 같이 움직인다. 직결(claude-opus-5-5)과 OpenRouter(anthropic/claude-opus-5.5) 이름 모두.
 */
export const PREMIUM_CHARGE = 1   // 11/26 사용자: 1.5 → 1(할증 없앰) — Opus·Fable 이 다른 플랫폼의 3배였다
const pricingFor = (model: ModelDefinition, discounted: boolean, base = tokenPricing()) => {
  let costShare = base.costShare
  if (/claude-(fable|opus)-/.test(model.providerModelId)) costShare /= PREMIUM_CHARGE
  // 11/26 정가: TURN_PROMO 밖 모델은 지금 값 ÷ 0.8 이 정가(원가 비중 × 0.8 = 차감 1.25배).
  if (!promoModel(model)) costShare *= 1 - TURN_PROMO.rate
  // 11/22 1미로 = 1원: 원가 기반 차감에도 같은 할인(최소 차감은 turnScale·promoScale 이 맞춘다).
  if (discounted) costShare /= 1 - TURN_PROMO.rate
  return costShare === base.costShare ? base : { ...base, costShare }
}
/**
 * 11/22 1미로 = 1원: 실제 차감 = max(원가 기반, 최소 차감) 인데 원가 기반이 최소보다 커져, 화면 '보통 한 턴'도 원가 기준 추정으로 보여 준다.
 * 운영 7일 실측(11/15~22): 한 턴 원가 ≈ 대화 호출 원가(입력은 캐시 할인 없이 계산됨), 일반 방 입력 약 1.6만·언베일 약 3만 토큰, 출력은 길이별.
 * ponytail: 고정 추정치 — 캐시가 제대로 먹거나 대화 길이 분포가 바뀌면 다시 재서 고친다.
 */
const TYPICAL_INPUT = { normal: 16_000, adult: 30_000 }
const TYPICAL_OUTPUT: Record<ChatLength, number> = { short: 1700, scene: 2000, plus: 2500, long: 2800, saga: 3000 }
/** 11/26 '보통 한 턴'은 모델별 캐시 적중(cacheHitShare)만큼 입력을 캐시 단가로 본다(11/26 실측: 같은 방 다음 턴 원가가 첫 턴의 절반). 실제 차감은 실제 원가. */
const LONG_CACHE_HIT = 0.7
/**
 * 11/26 목록 가격의 캐시 적중 가정(실호출로 확인한 것만): Claude 전체·GPT(OpenAI 자동 캐시, 두 번째 요청 99.9%) 70%,
 * Gemini(자동 캐시, 두 번째 요청부터 입력의 약 55%) 50%. 나머지는 캐시 없이.
 */
function cacheHitShare(providerModelId: string) {
  if (/(^|\/)(claude-|gpt-)/.test(providerModelId)) return LONG_CACHE_HIT
  if (/(^|\/)gemini-/.test(providerModelId)) return 0.5
  return 0
}
function typicalCostTokens(model: ModelDefinition, length: ChatLength, pricing: ReturnType<typeof tokenPricing>, adult: boolean) {
  const input = adult ? TYPICAL_INPUT.adult : TYPICAL_INPUT.normal
  const rates = tokenRates(model, input)
  const hit = rates.cachedInputCost === undefined ? 0 : cacheHitShare(model.providerModelId)
  const inputUSD = input * ((1 - hit) * rates.inputCost + hit * (rates.cachedInputCost ?? rates.inputCost))
  return tokensForCost((inputUSD + TYPICAL_OUTPUT[length] * rates.outputCost) / 1e6, pricing)
}
/** A cheap renderer still shares its envelope with the server-pinned verifier. */
function chatQuote(model: ModelDefinition, output: number, pricing: ReturnType<typeof tokenPricing>, adult: boolean) {
  const quote = tokenQuote(model, output, pricing)
  const verifierId = !adult && process.env.MIRO_AGENCY_VERIFY_MODEL_ID?.trim()
  if (!verifierId) return quote
  const verifier = registryFromEnv(() => '').registry.get(verifierId)
  const verification = tokenQuote(verifier, output, { ...pricing, turnAllowance: 1 })
  const maximumUSD = quote.maximumUSD + Math.max(0, verification.maximumUSD - quote.maximumUSD / pricing.turnAllowance)
  return { ...quote, maximumUSD, maximumTokens: tokensForCost(maximumUSD, pricing) }
}
export async function chatModelOptions(userId: string, adult = false, draftFree = false) {
  try {
    const base = tokenPricing()
    const discounted = await welcomeDiscount(userId)
    // 12/25 카본 무료권 — 서버는 알파가 없어도 받는데 화면이 무료인 줄 몰라 보내기를 막았다. 방문자(빈 id)는 없음, 조회가 실패하면 평소대로 알파로.
    // 12/26 초안 방의 무료 턴도 같은 길 — 카본만, 출력량은 '조금 길게'까지.
    const pass = !!userId && await carbonPassActive(userId).catch(() => false)
    const passed = (key: string) => pass && key === PASS_MODEL || draftFree && key === DRAFT_MODEL
    const choices: ChatModelChoice[] = choiceModels(adult).flatMap(({ key, model }) => LENGTHS.map(length => {
      const pricing = pricingFor(model, discounted, base)
      const tier = POLICY.chatTier[TIER_OF[length]]
      const quote = chatQuote(model, tier.maxOutputTokens, pricing, adult)
      const floorTypical = Math.round(Math.round((liftTurnTokens(tokenQuote(model, tier.maxOutputTokens, pricing).maximumTokens * TYPICAL_TURN_SHARE) + nudge(model.providerModelId)) * turnScale(model, pricing)) * promoScale(discounted))
      const { floor, cap, expect, rate } = turnRange(model, length, tier.maxOutputTokens, pricing, discounted)
      const typical = expect ?? Math.min(quote.maximumTokens, cap, Math.max(Number.isFinite(cap) ? floor : floorTypical, typicalCostTokens(model, length, pricing, adult)))
      return { id: choiceId(key, length), name: displayName(model.providerModelId) + (freeChatTurn(model.id) ? ' · 무료' : ''), provider: model.provider, length: tier.replyLength,
        maximumTokens: quote.maximumTokens, typicalTokens: typical, maxOutputTokens: quote.maxOutputTokens, thinking: modelThinks(model.providerModelId), free: freeChatTurn(model.id) || passed(key), ...(voiceFreeModel(key) ? { voiceFree: true } : {}),
        ...(rate ? { baseTokens: floor, per100Tokens: Math.round(rate.per100 * rate.scale * 100) / 100 } : {}),
        ...(discounted ? { listTokens: Math.round((rate ? floor : typical) / (1 - TURN_PROMO.rate)), discountRate: TURN_PROMO.rate } : {}),
        ...(passed(key) && (length === 'long' || length === 'saga') ? { capTo: choiceId(key, 'plus') } : {}) }
    }))
    return { freeReady: choices.length > 0, proReady: choices.length > 0, choices }
  } catch { return { freeReady: false, proReady: false, choices: [] as ChatModelChoice[] } }
}
/** Legacy product ids still resolve, but all dialogue now draws from the token wallet. */
export async function resolveChatModel(userId: string, choice: string, adult = false) {
  const models = choiceModels(adult)
  // 기본 모델: 일반 턴은 MIRO_CHAT_MODEL_ID. 언베일로 가는 턴은 MIRO_ADULT_CHAT_MODEL_ID 가 있으면 그 모델(12/26, 아래 firstChoice) — 없으면 11/3 처럼 일반과 같다.
  const pinned = (adult && process.env.MIRO_ADULT_CHAT_MODEL_ID) || process.env.MIRO_CHAT_MODEL_ID
  const firstEntry = (pinned ? models.find(m => m.key === pinned) : undefined) ?? models[0]
  let model = firstEntry?.model, key = firstEntry?.key, length: ChatLength = choice === 'pro' ? 'long' : 'scene'
  if (choice !== 'miro' && choice !== 'pro') {
    const match = models.flatMap(m => LENGTHS.map(l => ({ m: m.model, k: m.key, l, id: choiceId(m.key, l) }))).find(c => c.id === choice)
    // 11/18 목록에서 뺀 모델을 전에 골라 둔 방은 기본 모델로(같은 길이) — 실패시키지 않는다.
    const staleLength = LENGTHS.find(l => choice.endsWith(`:${l}`))
    if (!match && !(choice.startsWith('model:') && staleLength)) throw new Error('invalid chat model')
    if (match) { model = match.m; key = match.k; length = match.l } else length = staleLength!
  }
  if (!model) throw new Error('chat model unavailable')
  const tierName = TIER_OF[length]
  const tier = POLICY.chatTier[tierName]
  const discounted = await welcomeDiscount(userId)
  const pricing = pricingFor(model, discounted)
  const quote = chatQuote(model, tier.maxOutputTokens, pricing, adult)
  // 11/14 사용자: 한 턴 최소 차감은 모델별로 — 일반 방 견적(검증 포함)의 MIN_TURN_SHARE. 언베일 방도 같은 모델이면 같은 최소를 받는다.
  const main = adult ? availableModels(false).find(m => m.id === key) : model
  const { floor: floorTokens, cap: capTokens, expect: expectTokens, rate } = turnRange(main ?? model, length, tier.maxOutputTokens, pricing, discounted, model)
  // thinking 은 선택 칸으로 — 이 반환형을 흉내 내는 시험 자료를 깨지 않는다.
  return Object.assign({ modelId: model.id, metered: true, tier, tierName, pricing, quote, floorTokens }, { thinking: modelThinks(model.providerModelId), capTokens, expectTokens, rate, choiceKey: key } as { thinking?: boolean; capTokens?: number; /** 답 길이로 매기는 모델만 — 값 규칙과 그 길이의 예상 값(보내려면 이만큼은 있어야 한다). */ rate?: TurnRate; expectTokens?: number; /** 고른 모델(일반 목록의 id) — 언베일 턴에서도 같다. modelId 는 실제로 부르는 쪽(언베일 턴이면 짝 모델). */ choiceKey?: string })
}

/**
 * 이 턴에 쓸 수 있는 공급 원가 한도. 잔액이 적으면 그만큼만 — 단, 차감은 상한(capTokens)에서 멈추므로 잔액이 그 상한을 넘으면 잔액에 묶지 않는다.
 * 12/27: 원가가 두 배가 되면 91알파만 빠지는 턴도 잔액 600 이 없으면 시작에서 거절됐다(출석 500 으로 시작할 수 있어야 한다 — MIN_TURN_BALANCE).
 */
export function turnBudgetUSD(model: Pick<Awaited<ReturnType<typeof resolveChatModel>>, 'quote' | 'pricing' | 'capTokens' | 'expectTokens'>, maximumTokens: number, thinkScale = 1): number {
  const full = model.quote.maximumUSD * thinkScale
  // 12/30 답 길이로 매기는 모델은 그 길이의 예상 값만큼 있으면 한도를 다 준다 — 상한(가장 긴 답)까지 요구하면 '아주 길게'는 1,000알파가 넘게 있어야 시작했다.
  if (maximumTokens >= (model.expectTokens ?? (model.capTokens ?? Infinity) * thinkScale)) return full
  return Math.min(full, maximumTokens * model.pricing.revenueKRWPerToken * model.pricing.costShare / model.pricing.fxKRWPerUSD)
}

/** 만들기의 권장 모델 후보(10/28) — 채팅에서 고를 수 있는 모델 하나씩. */
export async function recommendableModels(userId: string): Promise<Array<{ id: string; name: string }>> {
  const { choices } = await chatModelOptions(userId)
  return choices.filter(c => c.id.endsWith(':scene')).map(c => ({ id: decodeURIComponent(c.id.split(':')[1] ?? ''), name: c.name }))
}

/** 캐릭터의 권장 설정을 채팅 첫 선택값으로(10/28). 후보에 없으면 null — 서버 기본(첫 모델)을 쓴다. */
/** 12/30 사용자: 채팅방에 들어왔을 때 기본 출력량은 '기본'(scene) — 11/21부터는 '조금 길게'(plus)였는데, 짧으면 한 번 더 불러 원가가 1.6배였다. 같은 모델의 scene 선택지로, 없으면 그대로. 사용자가 고른 값(저장소)이 있으면 그쪽이 이긴다. */
export function defaultLength(choices: ChatModelChoice[], id: string | undefined): string | undefined {
  const scene = id?.replace(/:[a-z]+$/, ':scene')
  return scene && choices.some(c => c.id === scene) ? scene : id
}
export function recommendedChoice(choices: ChatModelChoice[], rec: { model: string; length: ChatLength } | null | undefined): string | null {
  if (!rec) return null
  const id = choiceId(rec.model, rec.length)
  return choices.some(c => c.id === id) ? id : null
}
/**
 * 12/26 사용자: 언베일로 가는 방의 처음 모델은 따로 둔다 — MIRO_ADULT_CHAT_MODEL_ID(일반 목록의 모델 id). 일반 기본(Carbon)은 언베일 경로에서 답을 내지 못했다
 * (12/7~12/25 운영: 요청 3번 모두 실패 — 출력 한도에 잘림 2 · 거절 1, 같은 기간 3.8 Flash 는 76번 중 71번 답함).
 * 아무것도 고르지 않은 방의 첫 값만 바꾼다: 사용자가 고른 모델(기기 저장)·제작자 권장 모델이 있으면 그쪽이 이긴다. 비우거나 목록에 없는 id 면 예전처럼 목록의 첫 모델.
 */
export function firstChoice(choices: ChatModelChoice[], adult: boolean): string | undefined {
  const key = adult ? process.env.MIRO_ADULT_CHAT_MODEL_ID : undefined
  // 무료로 보낼 수 있는 모델(카본 무료권)이 있는 회원은 그 모델이 먼저다 — 무료권은 언베일 방에서도 통한다(12/26).
  return choices.find(c => c.free)?.id ?? (key ? choices.find(c => c.id === choiceId(key, LENGTHS[0])) : undefined)?.id ?? choices[0]?.id
}
