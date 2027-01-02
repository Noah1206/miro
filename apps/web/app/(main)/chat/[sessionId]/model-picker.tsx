'use client'
import { createContext, useContext, useEffect, useState, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from '@/components/ui/sheet'
import { StepSlider } from '@/app/(main)/create/settings-controls'
import type { ChatModelChoice } from '@/lib/ai/chat-models'
import type { WalletSnapshot } from '@/lib/wallet/types'
import { useWallet } from '@/components/wallet/provider'
import sheet from './model-picker.module.css'
import { useT, useLanguage } from '@/lib/i18n/client'
import { INTL_LOCALE } from '@/lib/i18n'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ease, spring } from '@/lib/motion/tokens'
import { Outfit } from 'next/font/google'
import { RoomControlsProvider, useRoomControls } from '@/components/room-controls'
import { ModelBrandIcon } from '@/components/model-brand-icon'
import { chatModelFamily, modelPresentation, selectedChatChoice, TURN_INCLUDED_OUTPUT } from '@/lib/ai/model-presentation'
import { useToast } from '@/components/ui'

/** 11/21 사용자: 모델 버튼을 누르면 먼저 보이는 추천 모델. */
const RECOMMENDED = ['Claude Sonnet 5.5', 'Gemini 3.8 Flash', 'Claude Opus 5.6', 'Claude Fable 5.2']
/** Model identity stays separate from the reply-length setting. */
const brand = Outfit({ subsets: ['latin'], weight: ['500'], display: 'swap' })

const Selection = createContext({ model: 'miro', setModel: (_model: string) => {} })
/** initialWallet 은 선택 — 대화방·문자방은 렌더를 늦추지 않으려 넘기지 않고 레이아웃이 읽은 잔액을 쓴다(10/27). */
export function ChatModelProvider({ children, initialWallet, initialModel = 'miro', storageKey, modelChoices, lengthFor, capTo }: { children: ReactNode; initialWallet?: WalletSnapshot; initialModel?: string; storageKey?: string; modelChoices?: string[]; /** 12/8 제작자가 정한 모델별 권장 출력량 { 모델 키: 길이 } */ lengthFor?: Record<string, string>; /** 12/26 카본 무료권으로 못 쓰는 출력량 { 선택지 id: 대신 쓸 선택지 id } */ capTo?: Record<string, string> }) {
  const { seed } = useWallet()
  useEffect(() => { if (initialWallet) seed(initialWallet) }, [initialWallet, seed])
  const t = useT(), toast = useToast()
  const [model, setModel] = useState(capTo?.[initialModel] ?? initialModel)
  useEffect(() => {
    if (!storageKey) return
    try { const saved = localStorage.getItem(storageKey); if (saved && modelChoices?.includes(saved)) setModel(capTo?.[saved] ?? saved) }
    catch { /* The current selection still works if device storage is unavailable. */ }
  }, [storageKey, modelChoices, capTo])
  const select = (picked: string) => {
    // 12/8 다른 모델로 바꾸면 그 모델의 권장 출력량으로(제작자가 정해 둔 경우).
    const key = (id: string) => id.replace(/^model:/, '').replace(/:[a-z]+$/, '')
    const want = lengthFor?.[decodeURIComponent(key(picked))]
    const wanted = want && key(picked) !== key(model) && modelChoices?.includes(`model:${key(picked)}:${want}`) ? `model:${key(picked)}:${want}` : picked
    // 12/26 사용자: 카본 무료권은 '조금 길게'까지 — 더 긴 출력량을 고르면 거기까지만 고르고, 막힌 동작 토스트(빨간 아이콘, 11/18)로 알린다.
    const value = capTo?.[wanted] ?? wanted
    if (value !== wanted) toast(t("무료 이용권은 답변 길이를 '{length}'까지만 고를 수 있어요", { length: ({ short: t('짧게'), scene: t('기본'), plus: t('조금 길게'), long: t('길게'), saga: t('아주 길게') } as Record<string, string>)[value.split(':').pop() ?? ''] ?? '' }), 'error')
    setModel(value)
    if (storageKey) try { localStorage.setItem(storageKey, value) } catch { /* Keep the in-memory choice. */ }
  }
  return <RoomControlsProvider><Selection.Provider value={{ model, setModel: select }}>{children}</Selection.Provider></RoomControlsProvider>
}
export const useChatModel = () => useContext(Selection)
/** Shared selected-model identity for DM headers and the composer. */
export function CurrentChatModel({ choices, className }: { choices: ChatModelChoice[]; className?: string }) {
  const t = useT()
  const { model } = useChatModel()
  const selected = selectedChatChoice(choices, model)
  const presentation = selected ? modelPresentation(selected) : null
  return <span className={`${brand.className} ${sheet.current} ${className ?? ''}`} aria-label={`${t('AI 모델')}: ${presentation?.label ?? t('준비 중')}`} aria-live="polite" aria-atomic="true" data-current-chat-model={selected?.id} data-model-brand={presentation?.icon ?? 'other'}>
    {presentation && <ModelBrandIcon brand={presentation.icon} className={sheet.icon}/>}{presentation?.label ?? t('준비 중')}
  </span>
}

/** The drawer and popover show the same ready models and server-calculated ceilings. */
export function ChatModelOptions({ choices, onSelect }: { choices: ChatModelChoice[]; onSelect?: () => void }) {
  const t = useT()
  const locale = INTL_LOCALE[useLanguage()]
  const { model, setModel } = useChatModel()
  const selected = selectedChatChoice(choices, model)
  const length = selected?.length ?? 'scene'
  const families = [...new Set(choices.map(chatModelFamily))]
  const rows = families.map(family => choices.find(c => chatModelFamily(c) === family && c.length === length) ?? choices.find(c => chatModelFamily(c) === family)!)
  const providers = [...new Set(rows.map(c => modelPresentation(c).provider))]
  const [more, setMore] = useState(false)
  const reduce = useReducedMotion()
  // 추천 = 정해 둔 모델들(있는 것만) + 지금 고른 모델이 거기 없으면 맨 앞에.
  const recommended = (() => {
    const picks = RECOMMENDED.flatMap(name => rows.filter(c => c.name.replace(/ · .*$/, '') === name))
    const current = rows.find(c => c.id === selected?.id)
    return current && !picks.includes(current) ? [current, ...picks] : picks.length ? picks : rows.slice(0, 4)
  })()
  return <div className={sheet.options}>
    {selected && (() => {
      const lengths = ['short', 'scene', 'plus', 'long', 'saga'] as const
      // 11/21 사용자: 메뉴(☰)의 '출력량 설정'과 같은 이름으로(값은 원래 같은 저장소) — 긴 이름이 겹쳐 보이던 것도 같이 풀린다.
      const label = (value: typeof lengths[number]) => ({ short: t('짧게'), scene: t('기본'), plus: t('조금 길게'), long: t('길게'), saga: t('아주 길게') })[value]
      const pick = (value: typeof lengths[number]) => { const choice = choices.find(c => chatModelFamily(c) === chatModelFamily(selected) && c.length === value); if (choice) setModel(choice.id) }
      // 11/3: 만들기 화면의 단계 슬라이더와 같은 모양.
      return <div className={sheet.lengths}>
        <StepSlider label={t('답변 길이')} steps={lengths.map(value => ({ value, label: label(value) }))} value={length} onChange={value => pick(value as typeof lengths[number])} />
      </div>
    })()}
    {/* 11/21 사용자: 처음엔 추천 모델만, '더 많은 모델 보러가기'를 누르면 옆으로 넘어가며 전체 목록(회사별). */}
    <AnimatePresence mode="wait" initial={false} custom={more}>
      <motion.div key={more ? 'all' : 'rec'} custom={more}
        initial={reduce ? false : { opacity: 0, x: more ? 36 : -36 }} animate={{ opacity: 1, x: 0 }} exit={reduce ? undefined : { opacity: 0, x: more ? -36 : 36 }}
        transition={{ duration: reduce ? 0 : .2, ease: ease.standard }}>
        {more && <button type="button" className={sheet.back} onClick={() => setMore(false)}>‹ {t('추천 모델')}</button>}
        {(more ? providers : [null]).map(provider => <section key={provider ?? 'rec'} className={sheet.group} aria-label={provider ?? t('추천 모델')}>
          <h3>{provider ?? t('추천 모델')}</h3>
          {(provider ? rows.filter(c => modelPresentation(c).provider === provider) : recommended).map(choice => {
            const presentation = modelPresentation(choice)
            return <button type="button" key={choice.id} className={sheet.option} aria-pressed={selected?.id === choice.id} onClick={() => { setModel(choice.id); onSelect?.() }}>
              {/* 11/21 사용자(시안 B): 이름은 굵게·아래 옅은 흰 소개, 값은 오른쪽 세로 칸 — 한 턴 토큰(흰색), 할인 모델은 그 아래 '−20%'·옅은 정가(줄 그음). */}
              <span className={sheet.copy}><span className={sheet.heading} data-model-brand={presentation.icon ?? 'other'}><ModelBrandIcon brand={presentation.icon} className={sheet.icon}/><strong>{choice.name}</strong>{selected?.id === choice.id && <span className={sheet.check} aria-hidden="true">✓</span>}</span>
                <span className={sheet.description}>{t(presentation.description)}</span></span>
              <span className={sheet.side} aria-label={choice.baseTokens != null ? t('{base} 알파부터, 답이 길면 더 들어요', { base: choice.baseTokens.toLocaleString(locale) }) : choice.listTokens ? t('보통 {typical} 알파/턴, 정가 {list}에서 {rate}% 할인', { typical: choice.typicalTokens.toLocaleString(locale), list: choice.listTokens.toLocaleString(locale), rate: Math.round((choice.discountRate ?? 0) * 100) }) : t('보통 {typical} 알파/턴', { typical: choice.typicalTokens.toLocaleString(locale) })}>
                {/* 11/26 사용자: 한 줄 — [20% 딱지] 줄 그은 정가 · 토큰 아이콘 · 할인가 */}
                <span className={sheet.sidePrice}>{choice.listTokens && <><span className={sheet.sideOff} aria-hidden="true">{Math.round((choice.discountRate ?? 0) * 100)}%</span><s className={sheet.sideList}>{choice.listTokens.toLocaleString(locale)}</s></>}<img src="/miro-token.svg" alt="" aria-hidden="true" width={16} height={16} decoding="async"/>{choice.baseTokens != null ? t('{n}부터', { n: choice.baseTokens.toLocaleString(locale) }) : choice.typicalTokens.toLocaleString(locale)}</span>
              </span>
            </button>
          })}
        </section>)}
        {!more && rows.length > recommended.length && <button type="button" className={sheet.more} onClick={() => setMore(true)}>{t('더 많은 모델 보러가기')} ›</button>}
      </motion.div>
    </AnimatePresence>
    {/* 12/19 사용자: '20%'·줄 그은 정가만 보이면 무슨 할인인지 알 수 없다 — 조건(가입 후 1년)과 그 뒤 값을 적는다. */}
    {choices.some(c => c.listTokens) && <p className={sheet.description}>{t('가입 후 1년 동안 {n}% 할인된 값이에요. 그 뒤에는 줄 그은 정가가 적용돼요.', { n: Math.round((choices.find(c => c.discountRate)?.discountRate ?? 0) * 100) })}</p>}
    {/* 12/30 '부터'가 무슨 뜻인지 — 기본값에 든 답 길이와, 길면 더 든다는 것. */}
    {choices.some(c => c.baseTokens != null) && <p className={sheet.description}>{t('값은 답 {n}토큰(한글 약 700자)까지예요. 답이 더 길면 그만큼 알파가 더 들어요. 대화가 아주 길어지면 최대 20% 더 들 수 있어요.', { n: TURN_INCLUDED_OUTPUT.toLocaleString(locale) })}</p>}
    {!choices.length && <p className={sheet.description}>{t('준비 중')}</p>}
  </div>
}

export function ModelPicker({ choices = [], place, disabled = false }: { freeReady: boolean; proReady: boolean; choices?: ChatModelChoice[]; place?: 'up'; disabled?: boolean }) {
  const t = useT()
  const reduce = useReducedMotion()
  const locale = INTL_LOCALE[useLanguage()]
  const { model } = useChatModel()
  const { wallet, openRecharge } = useWallet()
  const { pickerOpen: open, setPickerOpen } = useRoomControls()
  const selected = selectedChatChoice(choices, model)
  const presentation = selected ? modelPresentation(selected) : null
  const trigger = useRef<HTMLButtonElement>(null)
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const close = () => { setPickerOpen(false); trigger.current?.focus() }
  // 11/22 사용자: 입력창에 붙은 드롭다운 대신 바닥 시트 팝업. 입력창은 위로 스크롤하면 숨는데(transform), 그 안에 두면 같이 사라지고
  // fixed 도 입력창 기준이 된다 — 그래서 body 에 직접 그린다(포털).
  return <div className={sheet.root} data-place={place} data-coach="model">
    <motion.button ref={trigger} whileTap={reduce ? undefined : { scale: .95 }} transition={spring.quick} type="button" data-part="model" className={sheet.trigger} data-model-brand={presentation?.icon ?? 'other'} disabled={disabled} title={selected?.name} aria-label={`${t('AI 모델 선택')}${selected ? `: ${selected.name}` : ''}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setPickerOpen(!open)}>
      {presentation && <ModelBrandIcon brand={presentation.icon} className={sheet.icon}/>}<span className={`${brand.className} ${sheet.brand}`}>{presentation?.label ?? t('준비 중')}</span>
      <motion.svg animate={{ rotate: open ? 180 : 0 }} transition={{ duration: reduce ? 0 : .18, ease: ease.standard }} aria-hidden width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m6 9 6 6 6-6" /></motion.svg>
    </motion.button>
    {mounted && createPortal(<Sheet open={open} onClose={close} title={t('AI 모델')}>
      <ChatModelOptions choices={choices} onSelect={close}/>
      <div className={sheet.wallet}><span>{t('남은 알파')} <strong>{wallet ? wallet.available.toLocaleString(locale) : '—'}</strong></span><button type="button" onClick={() => { setPickerOpen(false); openRecharge() }}>{t('충전')} ＋</button></div>
    </Sheet>, document.body)}
  </div>
}
