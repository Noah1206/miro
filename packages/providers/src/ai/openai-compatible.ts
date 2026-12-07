import type { AIProvider, GenerationRequest, GenerationResult } from './types'
import { flatPrompt } from './types'
import { longCacheModel } from './model-registry'
import type { ProviderInfo } from '../types'

type Usage = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } }
type CompletionChunk = { model?: string; usage?: Usage; error?: unknown;
  choices?: Array<{ index?: number; finish_reason?: string | null; delta?: { content?: string | null; refusal?: string | null } }> }
/** SSE framing is independent of TCP chunks, UTF-8 boundaries and empty usage-only events. */
async function streamCompletion(response: Response, req: GenerationRequest, provider: string, requestedModel: string, start: number): Promise<GenerationResult> {
  if (!response.body) throw new Error('provider_stream_incomplete')
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '', data: string[] = [], text = '', model = requestedModel, finish: string | null = null, blocked = false, blockReason: string | undefined, ended = false
  let usage: Usage | undefined
  const dispatch = () => {
    if (!data.length) return
    const event = data.join('\n'); data = []
    if (event.trim() === '[DONE]') { ended = true; return }
    const chunk = JSON.parse(event) as CompletionChunk
    if (chunk.error) throw new Error('provider_stream_error')
    if (chunk.model) model = chunk.model
    if (chunk.usage) usage = chunk.usage
    const choice = chunk.choices?.find(c => c.index === undefined || c.index === 0)
    if (choice?.finish_reason) finish = choice.finish_reason
    if (choice?.delta?.refusal || finish === 'content_filter') { blocked = true; blockReason = choice?.delta?.refusal ? 'refusal' : 'content_filter' }
    const delta = choice?.delta?.content
    if (delta && !blocked) { text += delta; req.onText!(text) }
  }
  try {
    while (!ended) {
      const { value, done } = await reader.read()
      buffer += value ?? ''
      let newline: number
      while ((newline = buffer.indexOf('\n')) >= 0 && !ended) {
        const line = buffer.slice(0, newline).replace(/\r$/, ''); buffer = buffer.slice(newline + 1)
        if (!line) dispatch()
        // OpenRouter 는 생각하는 동안 ': OPENROUTER PROCESSING' 을 보낸다 — 살아 있다는 표시라 조용한 시간 한도를 다시 잰다(전체 한도는 그대로).
        else if (line.startsWith(':')) { if (provider === 'openrouter') req.onText!(text) }
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
      }
      if (done) { if (buffer.startsWith('data:')) data.push(buffer.slice(5).trim()); dispatch(); break }
    }
    // Never accept a proxy disconnect as a finished answer, even if the partial JSON happens to parse.
    if (!ended || !finish) throw new Error('provider_stream_incomplete')
    return { text: text.trim(), provider, model, inputTokens: usage?.prompt_tokens ?? null, outputTokens: usage?.completion_tokens ?? null,
      cachedInputTokens: usage?.prompt_tokens_details?.cached_tokens ?? 0, cacheWriteInputTokens: usage?.prompt_tokens_details?.cache_write_tokens ?? 0, latencyMs: Date.now() - start, blocked, blockReason, truncated: finish === 'length' }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
}

/**
 * OpenAI 호환 chat/completions — OpenAI(강한 일의 예비 GPT-5.4 mini), Vercel AI Gateway(모델은 "provider/model"), 로컬 서버(Ollama 등).
 * 실패는 Gemini 와 같은 모양(provider_http_<상태>)으로 던진다 — 오케스트레이터의 재시도·429 대기·예비 전환이 공급자와 무관하게 돈다(10/2).
 */
export class OpenAICompatibleProvider implements AIProvider {
  readonly info: ProviderInfo
  constructor(
    private readonly name: string,
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl: string,
    /** 공급자별 추가 본문(OpenRouter 의 provider 라우팅 등). */
    private readonly extra: Record<string, unknown> = {},
  ) {
    this.info = { mode: 'live', name: `${name}/${model}`, notice: null }
  }

  async healthCheck(): Promise<boolean> { try { return (await fetch(`${this.baseUrl}/models`, { headers: { Authorization: `Bearer ${this.apiKey}` }, signal: AbortSignal.timeout(5000) })).ok } catch { return false } }

  async generate(req: GenerationRequest): Promise<GenerationResult> {
    const t0 = Date.now()
    // GPT-5/6 계열은 max_tokens·temperature 를 받지 않는다(400). 생각은 reasoning_effort 로 — 기본 none, 필수 추론 모델은 low.
    const modernGPT = /^(openai\/)?gpt-[56](?:[.-]|$)/.test(this.model)
    const anthropicViaRouter = this.name === 'openrouter' && /^~?anthropic\//.test(this.model)
    // 11/26 Opus·Fable 은 1시간 캐시(직결과 같게) — OpenRouter 가 Anthropic 에 그대로 넘긴다.
    const cache = longCacheModel(this.model) ? { type: 'ephemeral', ttl: '1h' } : { type: 'ephemeral' }
    const requiresReasoning = /^(openai\/)?gpt-(6-astra|6\.1-sol)(?:-|$)/.test(this.model)
    // 11/16 OpenRouter 의 Claude 중 생각을 끌 수 있는 모델(실측: none 을 받는다)은 끈다 — low 로 두면 첫 글자가 늦다(Haiku 5.5 4.0초 → 0.8초, Opus 5 2.7 → 1.6초, Opus 4.6 2.3 → 1.7초).
    // Sonnet 5.5·Opus 5.5·Fable 은 none 을 400 으로 거절한다(필수 생각) — 목록에 없는 모델은 예전처럼 low.
    const optionalReasoning = /^~?anthropic\/claude-(haiku-5\.5|opus-5|opus-4\.\d+)$/.test(this.model)
    // GPT-5 는 생각 토큰이 max_completion_tokens 를 같이 먹는다 — medium 생각이면 4096 을 생각만으로 다 써 답이 비었다
    // (10/4 성격표 예비 호출 전부 max_tokens). 생각을 켠 요청은 답 몫의 3배를 준다. ponytail: 모델 상한은 레지스트리가 알지만 여기선 모른다 — 16k 안이면 된다.
    // 11/12: OpenRouter(언베일 방)도 받는 대로 — 한 번에 받으면 출력량 '아주 길게'가 글 없는 60초 한도에 끊겨 예비까지 실패했다.
    const streaming = (this.name === 'openai' || this.name === 'openrouter') && !!req.onText
    const completionCap = (req.maxTokens ?? 1024) * (req.thinking && !req.hardTokenCap ? 3 : 1)
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
      signal: req.signal,
      body: JSON.stringify({
        model: this.model,
        // 11/11 OpenRouter 의 Anthropic 모델(언베일 방의 Sonnet 짝)은 생각을 끌 수 없고(none 거절) 생각 중엔 temperature 를 못 바꾼다 —
        // require_parameters 와 함께 '맞는 서버 없음(404)'이 나 매번 예비(Grok)로 넘어갔다. 그 모델은 temperature 를 빼고 생각은 최소 low.
        // JSON 모드는 지시문에 JSON 이라는 말이 있어야 받는다(없으면 400).
        // 11/16 OpenRouter 의 Claude 도 지시문 앞부분을 캐시한다(직결 Anthropic 과 같은 자리) — 안 하면 턴마다 2만 토큰을 새로 읽어 첫 글자가 늦고 입력 값을 전부 낸다.
        messages: [{ role: 'system', content: anthropicViaRouter && req.cacheSystemPrefix && req.cacheSystemPrefix > 0 && req.cacheSystemPrefix <= req.system.length
          ? [{ type: 'text', text: req.system.slice(0, req.cacheSystemPrefix), cache_control: cache }, { type: 'text', text: req.system.slice(req.cacheSystemPrefix) + (req.json ? '\nReturn only a JSON object.' : '') }]
          : req.system + (req.json ? '\nReturn only a JSON object.' : '') },
          // 11/16 최근 대화 덩이 — OpenRouter 의 Claude 는 끝 덩이에 캐시 표시, 나머지는 한 글로(앞부분이 같으면 공급자가 자동 캐시).
          { role: 'user', content: anthropicViaRouter && req.promptPrefix?.length
            ? [...req.promptPrefix.map((text, i, all) => ({ type: 'text', text, ...(i === all.length - 1 ? { cache_control: cache } : {}) })), { type: 'text', text: req.prompt }]
            : flatPrompt(req) }],
        ...(modernGPT ? { max_completion_tokens: completionCap, reasoning_effort: (req.thinking === 'max' ? 'xhigh' : req.thinking) ?? (requiresReasoning ? 'low' : 'none') }
          : { max_tokens: anthropicViaRouter ? completionCap : req.maxTokens ?? 1024, ...(anthropicViaRouter ? {} : { temperature: req.temperature ?? 0.9 }) }), // 11/16 OpenRouter 의 Claude 도 생각이 답 몫을 먹는다 — 직결과 같이 3배
        // OpenRouter 도 생각은 reasoning 으로 — 없으면 none. 생각 토큰도 max_tokens 를 먹는다(10/2 성인 모드 실측: Kimi·Seed 가 생각하다 2048 을 다 써 대사가 잘렸다).
        // ponytail: 생각을 끌 수 없는 모델(필수 생각)은 none 을 무시한다 — 그런 모델은 비교에서 거른다.
        // GPT 는 위의 reasoning_effort 하나만 보낸다 — 둘을 같이 보내 값이 다르면 400(conflicting values).
        ...(this.name === 'openrouter' && !modernGPT ? { reasoning: { effort: (req.thinking === 'xhigh' || req.thinking === 'max' ? 'high' : req.thinking) ?? ((anthropicViaRouter && !optionalReasoning) || requiresReasoning || /^google\/gemini-[34]/.test(this.model) ? 'low' : 'none'), exclude: true } } : {}), // 11/15: Gemini 3·gpt-6.1-sol 도 none 이면 400("Reasoning is mandatory")
        // 스키마는 디코딩 안내로만 준다(strict 아님) — strict 는 선택 필드가 있는 우리 스키마를 400 으로 거절한다. 검증은 오케스트레이터가 zod 로 한다.
        // ponytail: 예비가 스키마를 자주 어기면 선택 필드를 nullable 로 바꾼 strict 스키마로 올린다.
        // 12/7 Groq 는 스키마 모드에서 gpt-oss 가 따옴표 하나만 빠뜨려도 400(json_validate_failed)으로 통째로 거절한다(실측 0/4, json_object 4/4) — Groq 엔 JSON 모드만.
        ...(req.json ? { response_format: req.responseSchema && this.name !== 'groq'
          ? { type: 'json_schema', json_schema: { name: 'output', schema: req.responseSchema, strict: false } }
          : { type: 'json_object' } } : {}),
        ...this.extra,
        ...(this.name === 'openrouter' && req.sessionKey ? { session_id: req.sessionKey } : {}),
        ...(streaming ? { stream: true, stream_options: { include_usage: true } } : {}),
      }),
    })
    if (!res.ok) { await res.body?.cancel(); throw new Error(`provider_http_${res.status}`) }
    if (streaming) return streamCompletion(res, req, this.name, this.model, t0)
    const body = (await res.json()) as {
      model?: string
      choices?: Array<{ finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }>
      usage?: Usage
    }
    const choice = body.choices?.[0]
    const refused = !!choice?.message?.refusal, filtered = choice?.finish_reason === 'content_filter'
    return {
      // 공급자 필터·거절. 언베일 방이면 다른 언베일 모델로 그 턴만 폴백(adult-fallback.ts) — 같은 모델을 우회하지는 않는다.
      blocked: filtered || refused,
      blockReason: refused ? 'refusal' : filtered ? 'content_filter' : undefined,
      text: (choice?.message?.content ?? '').trim(),
      provider: this.name, model: body.model ?? this.model,
      inputTokens: body.usage?.prompt_tokens ?? null,
      outputTokens: body.usage?.completion_tokens ?? null,
      cachedInputTokens: body.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      cacheWriteInputTokens: body.usage?.prompt_tokens_details?.cache_write_tokens ?? 0,
      latencyMs: Date.now() - t0,
      truncated: choice?.finish_reason === undefined ? undefined : choice.finish_reason === 'length',
    }
  }
}
