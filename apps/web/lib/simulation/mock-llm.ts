import { createAI, createSuggestAI, type AIContext, type LLMProvider } from '@miro/providers'
import { buildMockProposal } from '@miro/engine'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { createAIWithAdultFallback, withAdultDialogueFallback } from '@/lib/ai/adult-fallback'

/** adultFallback: 안전 필터에 막히면 그 호출만 성인 허용 모델로 한 번 더(뒤에서 도는 캐릭터 작업용, adult-fallback.ts). */
export function resolveRpLLM(characterName: string, context?: AIContext, adultFallback = false) {
  installAIUsageSink()
  const opts = { mock: (req: { task: string; prompt: string; system: string }) => req.task === 'semantic_event' ? { events: [] } : req.task.startsWith('memory_') ? { memories: [] } : buildMockProposal(req.prompt, { characterName, system: req.system }), context }
  const ai = (adultFallback ? createAIWithAdultFallback : createAI)(opts)
  // 11/22 언베일 방: 고른 모델이 장면을 거절하면 다른 언베일 모델로 그 턴만 조용히 다시 받는다(adult-fallback.ts). 언베일 방이 아니면 그대로.
  return withAdultDialogueFallback(ai, opts)
}
/** Analysis is included in a successful chat turn; provider dollars are still budgeted per attempt. */
export function auxiliaryLLM(characterName: string, context: AIContext & { userId: string; requestId: string }): LLMProvider {
  return resolveRpLLM(characterName, { ...context, usageUnits: 0 })
}
/**
 * 12/7 사용자: 추천 답변은 Groq(무료). 1/2 사용자: 추천 답변에는 돈을 쓰지 않는다 — Groq 가 실패하면(한도·거절·장애) 유료 보조 모델로 넘기지 않고
 * 실패로 알린다(부르는 쪽이 "다시 눌러 주세요"를 띄운다). GROQ_API_KEY 가 없을 때도 같다.
 */
export function suggestLLM(context: AIContext & { userId: string | null; requestId: string }): LLMProvider {
  installAIUsageSink()
  return createSuggestAI({ ...context, usageUnits: 0 }) ?? { info: { mode: 'live', name: 'suggest-off', notice: null }, generateStructured: () => Promise.reject(new Error('suggest_unavailable')) }
}
