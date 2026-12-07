import { AIContentBlockedError, responseJsonSchema, type LLMProvider } from '@miro/providers'
import type { ZodType, ZodTypeAny, ZodTypeDef } from 'zod'
import { UnsafeContentError } from '../safety'

export type AgencyProviderTrace = {
  providerMode: 'live' | 'mock'
  providerName: string
  modelId: string | null
  promptVersion: string
}

/**
 * Capture immediately after generation; a later call can change orchestrator metadata.
 * 예비 모델(GPT-5.4 mini)이 답해도 live 다 — 강한 일의 정식 예비다(10/2 결정). 어느 모델이 답했는지는 modelId 가 남긴다.
 */
export function agencyProviderTrace(llm: LLMProvider, promptVersion: string): AgencyProviderTrace {
  const metadata = llm as LLMProvider & { lastModelId?: string | null }
  return {
    providerMode: llm.info.mode === 'mock' ? 'mock' : 'live',
    providerName: llm.info.name,
    modelId: metadata.lastModelId ?? null,
    promptVersion,
  }
}

// 12/7 공용으로 옮김 — 오케스트레이터가 언베일 보조 작업에 스키마를 자동으로 붙일 때도 같은 변환을 쓴다.
export { responseJsonSchema }

/** No fabricated fallback or swallowed budget failure. At most one bounded retry (plan §6), never a loop. */
export async function generateAgencyStructured<T>(llm: LLMProvider, opts: {
  /** 계획·검사·컴파일·자기 삶은 작업 이름이 따로다 — 역할마다 모델을 따로 줄 수 있게(10/2). */
  task: 'agency_plan' | 'agency_verify' | 'agency_compile' | 'agency_life'
  /** 받는 모양(Input)은 전처리로 넓을 수 있다 — 돌려주는 것은 검증된 T 다. */
  schema: ZodType<T, ZodTypeDef, unknown>
  system: string
  prompt: string
  promptVersion: string
  maxTokens: number
  /** 생각 수준(없으면 모델의 최소). 원문을 글자 그대로 옮겨야 하는 일회성 정리처럼 정확도가 지연보다 중요할 때만. */
  thinking?: 'low' | 'medium' | 'high'
  /** 공급자에게 보낼 더 좁은 출력 형식. 검증은 여전히 schema 로 한다. */
  responseSchema?: Record<string, unknown>
}): Promise<T> {
  try {
    // 계획·검사·컴파일은 사용자 글을 자료로 읽고 출력은 보이지 않는다 — 공급자 필터는 높은 위험만 막는다.
    // 11/22 지시문(일마다 고정)을 캐시한다 — 계획·컴파일·자기 삶이 Sonnet 원가의 약 2/3 인데 캐시 표시가 없어 매번 정가였다(Claude 는 표시가 있어야 캐시).
    const result = await llm.generateStructured({ ...opts, cacheSystemPrefix: opts.system.length, maxRetries: 1, responseSchema: opts.responseSchema ?? responseJsonSchema(opts.schema), safety: 'relaxed' })
    // The boundary is validated even for injected providers used by replay/integration adapters.
    return opts.schema.parse(result)
  } catch (error) {
    if (error instanceof AIContentBlockedError) throw new UnsafeContentError()
    throw error
  }
}
