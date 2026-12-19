import { afterEach, describe, expect, it, vi } from 'vitest'
import { feature } from '@miro/config'
import type { LLMProvider } from '@miro/providers'
import { needsUserGroundingReview } from '../conversation-grounding'
import { verifyCommunicationPreferences } from '../agency/realization'

afterEach(() => vi.unstubAllEnvs())

describe('experimental conversation review rollout', () => {
  it('keeps the unvalidated source ledger off by default in production and alpha', () => {
    vi.stubEnv('MIRO_FEATURE_STRICT_CONVERSATION_REVIEW', undefined)
    for (const mode of ['production', 'alpha']) {
      vi.stubEnv('MIRO_MODE', mode)
      expect(feature('strictConversationReview')).toBe(false)
      expect(needsUserGroundingReview([{ type: 'dialogue', text: '평범한 대화' }])).toBe(false)
    }
  })

  // 11/26 사용자: 대사 검사를 껐다(검사 함수가 모델을 부르지 않고 늘 통과) — 검사를 다시 켜면 이 테스트를 되살린다.
  it.skip('retains the deployed small explicit-preference check while the ledger is off', async () => {
    vi.stubEnv('MIRO_FEATURE_STRICT_CONVERSATION_REVIEW', '0')
    const llm: LLMProvider = { info: { mode: 'mock', name: 'rollout-contract', notice: '' }, async generateStructured(request) {
      expect(request.promptVersion).toBe('agency-communication-check:v3')
      expect(request.maxTokens).toBe(192)
      const data = JSON.parse(request.prompt)
      expect(data.preferenceEvidence[0].text).toBe('과한 별명 대신 민이라고 불러 줘.')
      expect(data).not.toHaveProperty('groundingEvidence')
      return request.schema.parse({ acceptable: false, blockIndex: 0 })
    } }
    const result = await verifyCommunicationPreferences(llm, {
      evidence: [{ sourceId: 'user', text: '과한 별명 대신 민이라고 불러 줘.', kind: 'user_quote', occurredAt: null }],
      recentUserMessages: [], groundingEvidence: [], blocks: [{ text: '우리 아기 왔어?', type: 'dialogue', speaker: '캐릭터' }],
    })
    expect(result).toMatchObject({ acceptable: false, reason: 'violates_boundary', claimsChecked: 0 })
  })

  // 11/26 사용자: 대사 검사는 하지 않는다(턴마다 모델 호출이 늘어 느리고 비쌌다) — 모델을 부르지 않고 늘 통과시킨다.
  it('never calls the model for the communication check and always accepts', async () => {
    let calls = 0
    const llm = { info: { mode: 'mock', name: 'review-off', notice: '' }, async generateStructured() { calls++; throw new Error('must not be called') } } as unknown as LLMProvider
    const result = await verifyCommunicationPreferences(llm, { evidence: [], recentUserMessages: [{ text: '자기야라고 부르지 마.' }],
      blocks: [{ type: 'dialogue', speaker: '토마스', text: '자기야, 왔어?' }] })
    expect(result).toMatchObject({ acceptable: true, blocksChecked: 1 })
    expect(calls).toBe(0)
  })

  it('requires an explicit opt-in to run the full source review', () => {
    vi.stubEnv('MIRO_FEATURE_STRICT_CONVERSATION_REVIEW', '1')
    expect(needsUserGroundingReview([{ type: 'dialogue', text: '평범한 대화' }])).toBe(true)
  })

  it('accepts a deployment value saved with a trailing newline', () => {
    vi.stubEnv('MIRO_MODE', 'production')
    vi.stubEnv('MIRO_FEATURE_STRICT_CONVERSATION_REVIEW', '1\n')
    expect(feature('strictConversationReview')).toBe(true)
  })
})
