import { modelCost, type ModelDefinition } from './model-registry'
import type { GenerationRequest, AIUsageRecord } from './types'

/** A byte upper bound also covers structured-output/tool schemas sent by adapters. */
export function generationInputCeiling(request: GenerationRequest): number {
  // 11/10: 바이트 대신 글자 수 — 한국어 1글자는 3바이트지만 토큰은 약 1개 이하라, 바이트 셈이 긴 맥락을 실제의 3분의 1에서 막았다. 실제 사용량은 정산에서 다시 잰다.
  return (request.system + request.prompt).length + (request.promptPrefix?.reduce((n, p) => n + p.length, 0) ?? 0)
    + (request.responseSchema ? JSON.stringify(request.responseSchema).length : 0) + 512
}

/** One shared envelope covers dialogue, analyses, retries and fallbacks before settlement. */
export class TurnMeter {
  private reserved = 0
  private settled = 0
  customerCostUSD = 0
  /** 11/26 사용자: 다시 받은 대사·검사 호출은 미로 부담 — 사용자에게는 마지막으로 받은 대사(이어 쓴 '+cont' 포함)와 나머지 분석만 매긴다. */
  private dialogueUSD = 0
  /** 12/30 같은 범위(마지막으로 받은 대사 + 이어 쓴 부분)의 출력 토큰 — 답 길이에 따라 알파를 매기는 모델이 쓴다(생각 토큰 포함). 사용량을 못 받은 호출은 0. */
  dialogueOutputTokens = 0
  private otherUSD = 0
  missingSuccessfulUsage = false
  closed = false
  /** 마지막으로 받은 대사를 쓴 모델(레지스트리 id) — 고른 모델과 다르면 장애로 대신 쓴 턴이다. */
  dialogueModelId: string | null = null
  private limitScale = 1
  constructor(readonly limitUSD: number, readonly maxInputTokens: number, readonly maxOutputTokens: number) {
    if (!Number.isFinite(limitUSD) || limitUSD < 0 || !Number.isSafeInteger(maxInputTokens) || maxInputTokens <= 0
      || !Number.isSafeInteger(maxOutputTokens) || maxOutputTokens <= 0) throw new Error('invalid turn envelope')
  }
  /** 장애로 다른 모델이 대신할 때: 원가 한도를 두 모델의 값 차이만큼 넓힌다(좁히지는 않는다). */
  widen(request: GenerationRequest, from: ModelDefinition, to: ModelDefinition): void {
    const cost = (m: ModelDefinition) => modelCost(m, generationInputCeiling(request), request.maxTokens ?? m.maxOutputTokens) ?? 0
    if (cost(from) > 0) this.limitScale = Math.max(this.limitScale, cost(to) / cost(from))
  }
  reserve(request: GenerationRequest, model: ModelDefinition): { estimate: number; release(): void; settle(record: AIUsageRecord): void } | null {
    const input = generationInputCeiling(request)
    const estimate = modelCost(model, input, request.maxTokens ?? model.maxOutputTokens)
    if (this.closed || input > this.maxInputTokens || estimate === null || estimate < 0 || !Number.isFinite(estimate)
      || this.reserved + this.settled + estimate > this.limitUSD * this.limitScale + 1e-10) return null
    this.reserved += estimate
    let done = false
    const release = () => { if (!done) { done = true; this.reserved -= estimate } }
    return { estimate, release, settle: record => {
      if (done) return
      release()
      const cost = record.estimatedCost
      const known = cost !== null && cost !== undefined && Number.isFinite(cost) && cost >= 0
      // Missing usage on failures remains in the service budget, but is never billed as measured customer usage.
      // The service BudgetGuard retains unknown failed-call estimates. They are
      // not measured customer usage and must not consume the reply's recovery room.
      this.settled += known ? cost : record.ok ? estimate : 0
      if (known) {
        const task = request.task ?? 'dialogue'
        if (task === 'dialogue') { if (record.ok) this.dialogueModelId = model.id; if (!/\+cont$/.test(request.promptVersion ?? '')) { this.dialogueUSD = 0; this.dialogueOutputTokens = 0 } this.dialogueUSD += cost; this.dialogueOutputTokens += record.outputTokens ?? 0 }
        else if (task !== 'agency_verify') this.otherUSD += cost
        this.customerCostUSD = this.dialogueUSD + this.otherUSD
      }
      else if (record.ok) this.missingSuccessfulUsage = true
    } }
  }
}
