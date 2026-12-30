import type { AgencyState, CompiledCharacter, StateTransitionRecord } from '@miro/domain'
import { addDelta, applyRelationshipDelta, bondingCurveOf, companionshipDelta, contactBoundaryDirective, detectSemanticEvents, momentHint, moodFromAffect, nextRelationshipStage, requestedContactBoundary, storyCalendarDirective } from '@miro/domain'
import { AIBudgetDeniedError, AIContentBlockedError, type LLMProvider } from '@miro/providers'
import { POLICY, feature, productionRuntime } from '@miro/config'
import { asUserData, buildContext, castNames, estimateTokens, LEGACY_STATE_CONTRACT, replyLengthRule, type SimulationSnapshot } from './context'
import { AGENCY_DIALOGUE_RESPONSE_SCHEMA, AGENCY_DIALOGUE_TEXT_SCHEMA, SimulationProposal } from './proposal.schema'
import { validateProposal } from './validator'
import { UnsafeContentError } from './safety'
import { buildAgencyDecisionDirective, planAgencyDecision, verifyAgencyRealization, needsCommunicationPreferenceReview, type AgencyPlanningContext, type AgencyRealizationCheck, type AgencyRealizationInput } from './agency'
import { agencyProviderTrace } from './agency/provider'
import type { TurnResult } from './orchestrator'
import type { TurnPolicy } from './policy'
import { extendLongReply } from './long-reply'
import { approveTransition } from './transition'
import { blockStream, type TurnStream } from './stream-blocks'
import { terms } from '@miro/domain'
import { agencyCommunicationPreferences } from './communication-preferences'
import { snapshotUserGrounding, USER_GROUNDING_RULE } from './conversation-grounding'
import { conversationVariationDirective, repeatedConversationBlock, repeatedEnding, repeatedQuestion, repeatedRefusal } from './conversation-repetition'

/** 먼저 말하는 턴의 대사 지시 — 계획의 결정이 아직 없다. 이 인물이 스스로 고르되, 확정되지 않은 일을 일어난 일로 쓰지 않는다. */
/** 11/3 실측(Gemini): 대화가 길어지며 말투가 설정보다 거칠어졌다(설정에 없는 비하·한심해하는 속마음). 세기는 설정이 정한다 — 맨 끝에 한 번 더 둔다. */
const PERSONA_TONE_RULE = '말투의 세기는 캐릭터 설정이 정합니다: 설정에 적힌 차가움·잔소리·명령·다정함은 그대로 지키고, 설정에 없는 경멸·비하나 사용자를 한심하게 여기는 속마음은 더하지 않습니다. 앞선 턴보다 점점 거칠어지거나 길게 훈계하지 말고, 대사 한 줄의 길이는 설정의 말수에 맞춥니다(응답 전체 분량은 아래 분량 지시를 따릅니다).'
/** 11/3: 기분·표현 수치(energy 70, stress 19…)를 문장으로. 보통 범위는 아무것도 싣지 않는다. */
function affectLine(a: { valence: number; arousal: number; stress: number; energy: number }, e: { openness: number; directness: number }): string {
  return [
    a.valence <= -30 ? '기분이 가라앉아 있다' : a.valence >= 30 ? '기분이 좋다' : null,
    a.stress >= 60 ? '긴장이 쌓여 날이 서 있다' : null,
    a.energy <= 30 ? '지쳐 있다' : null,
    a.arousal >= 70 ? '감정이 들끓고 있다' : null,
    e.openness <= 30 ? '속을 잘 내보이지 않는다' : e.openness >= 70 ? '마음을 꽤 열어 둔 상태다' : null,
    e.directness >= 70 ? '말을 돌리지 않고 곧장 한다' : e.directness <= 30 ? '할 말을 돌려서 한다' : null,
  ].filter(Boolean).join(', ')
}

/** 사용자 입력에 시간이 흘렀다는 말이 있는지 — 있을 때만 장면 시각을 바꾼다. */
const TIME_CUE = /아침|점심|저녁|밤|새벽|낮|오전|오후|정오|자정|다음\s*날|이튿날|내일|어제|며칠|몇\s*시간|한참|시간이\s*(?:흐|지)|해가|날이\s*(?:밝|저)|\d+\s*시|\d+\s*분\s*(?:뒤|후)|morning|noon|evening|night|tomorrow|later|hours?/i
const OWN_CHOICE_DIRECTIVE = `\n## 이번 턴의 선택\n이 인물이 작성된 설정·경계·지금 감정 안에서 스스로 고릅니다: 대답, 질문, 거절, 미루기, 화제 돌리기 중 이 사람다운 반응. 내부 판단을 대사로 설명하지 않습니다.
약속·연락·이동·구매 같은 일을 이미 한 일처럼 쓰지 않습니다(하려는 마음이나 제안으로만). 사용자의 동의나 행동을 대신 쓰지 않습니다. 속마음은 말하지 않은 반응이지 약속이나 새 사실이 아닙니다.
worldDelta/sceneDelta 에는 사용자가 이번 입력에서 옮긴 장소·시간만 적고, 사건 완료/NPC 등장/realityIntent 는 null 이나 빈 값으로 둡니다.\n`

export type AgencyTurnInput = {
  mode: 'shadow' | 'live'
  compiled: CompiledCharacter
  state: AgencyState
  context: AgencyPlanningContext
}

/** 표현 검증이 거부한 뒤 같은 요청 예산 안에서 다시 쓰는 횟수(§3.3). */
// 2: 거부 사유와 문제 문장을 받은 다시 쓰기를 한 번 더(10/3 실측: 막연한 사유만 받고 같은 완료 주장을 되풀이해 '멈춰요' 턴이 실패).
const REGENERATIONS = 2

/** 판단이 필요한 말 — 약속·부탁·제안·감정·관계·사과·비밀. 이런 말이 있으면 일상 턴이 아니다. */
const NEEDS_PLAN = /약속|연락|부탁|취소|미안|사과|사랑|좋아해|좋아하|헤어|싫어|화나|화났|짜증|서운|섭섭|비밀|거짓|같이|만나|갈래|올래|줄래|해줘|해 줘|할래|될까|돼\?|가자|기억|잊|결혼|사귀|고백|울|죽|아파|힘들|외로|보고 ?싶/

/**
 * 일상 턴인가(10/9 속도) — 짧고, 판단할 거리(약속·감정·관계·일정)가 없고, 곧 해야 할 약속도 없는 말. 그런 턴은 계획 모델을 부르지 않는다.
 * 세 턴에 한 번과 대화 첫 두 턴은 늘 계획한다 — 그 사이에도 관계·기분이 이번 대화를 따라 움직이게.
 * ponytail: 낱말 목록이라 놓치는 말이 있다 — 놓치면 그 턴은 감정 평가 없이 평소처럼만 대답한다. 잦으면 싼 모델 분류로 바꾼다.
 */
export function routineTurn(input: string, turnCount: number, state: AgencyState, now: Date, narrativeNow?: string): boolean {
  const text = input.trim()
  if (!text || text.length > 40 || turnCount < 2 || (turnCount + 1) % 3 === 0) return false
  if (momentHint(text) || NEEDS_PLAN.test(text)) return false
  if (requestedContactBoundary(text, now, 'UTC', 'classification')) return false
  return !state.goals.some(goal => {
    const clock = goal.clock === 'narrative' ? (narrativeNow ? Date.parse(narrativeNow) : null) : now.getTime()
    return goal.status === 'active' && goal.dueAt && clock !== null && Date.parse(goal.dueAt) - clock < 2 * 3_600_000
  })
}

/**
 * 자율성 경로(§3.3): 계획 → 상태 전이 승인 → (승인된 결정·세계 사실을 넣은) 맥락 → 대사 → 승인 범위 검증 → 결과.
 * 승인되지 않은 세계 변경은 제안에서 걷어 내고 원장에 거부로 남긴다. 텍스트가 승인 밖 완료(도착·발송)를 말하면 한 번 다시 쓴다.
 * 기존 사건 템플릿은 검증된 선택을 덮지 못한다 — 별도 경로인 이유는 그대로다.
 */
export async function runAgencyTurn(opts: {
  llm: LLMProvider; snapshot: SimulationSnapshot; userInput: string; agency: AgencyTurnInput; policy: TurnPolicy
  maxOutputTokens?: number; contextScale?: number; stream?: TurnStream
}): Promise<TurnResult> {
  const { llm, agency, snapshot, policy } = opts
  const actor = snapshot.character.id
  const scene = !snapshot.mode || snapshot.mode === 'chat'
  const calendarChanged = scene && snapshot.world.narrativeCalendar?.changedAtTurn === snapshot.turnCount
  const routine = !calendarChanged && routineTurn(opts.userInput, snapshot.turnCount, agency.state, new Date(agency.context.clock.now), agency.context.clock.narrativeNow)
  const calendar = scene ? storyCalendarDirective(snapshot.world.narrativeCalendar, snapshot.turnCount) : ''
  const planning = planAgencyDecision(llm, agency.compiled, agency.state, { ...agency.context,
    input: calendar ? `${opts.userInput}\n\n[Server-confirmed scene calendar]\n${calendar}` : opts.userInput }, { routine, adultScene: !!snapshot.adultMode })
    .then(result => { if (productionRuntime() && result.providerMode !== 'live') throw new Error('agency_planner_not_live'); return result })
  planning.catch(() => {}) // 대사가 먼저 실패해도 처리되지 않은 거부로 남지 않게. 실제 오류는 아래 await 가 던진다.
  // 말하면서 생각하기(10/17, docs/speed-restructure-2026-10-17.md): 대화 화면 턴은 계획을 기다리지 않고 턴 시작 상태로 대사를 시작한다.
  // 계획은 동시에 돌고, 검증·관계·상태는 계획이 끝난 뒤 지금과 같이 적용한다. 달력이 바뀌는 턴과 대화 방식 검토 턴은 계획을 먼저 기다린다.
  const speakFirst = scene && !calendarChanged && feature('speakFirst')
  let plan = speakFirst ? null : await planning
  const early = { context: { ...agency.context, compiled: agency.compiled, goals: agency.state.goals, sequence: agency.state.sequence + 1, evidence: agency.context.evidence.filter(e => e.sessionId === agency.context.sessionId && e.knownTo.includes(agency.context.actor)) }, state: agency.state }
  const view = plan ?? early
  const communicationPreferences = agencyCommunicationPreferences(view.context, view.state.beliefs, snapshot.memories)
  const communicationPreference = needsCommunicationPreferenceReview(opts.userInput, snapshot.recentMessages, communicationPreferences)
  if (!plan && communicationPreference) plan = await planning

  // ── 승인 (표현 전) ──────────────────────────────────────────────────────────────────────────────
  // 사건에 대한 수치 변화는 계획(평가)이 정하고, 함께 보낸 시간만큼의 성장은 성격의 곡선이 더한다(10/16 — 빠져 있어 새 방의 관계가 멈춰 있었다).
  const table = snapshot.character.personality.relationshipProfile
  const semanticEvents = detectSemanticEvents(opts.userInput)
  const companionship = companionshipDelta({
    curve: snapshot.character.personality.bonding ?? bondingCurveOf(snapshot.character.personality), relationship: snapshot.relationship,
    events: semanticEvents, turn: snapshot.turnCount + 1, userInput: opts.userInput, profile: table })
  const settle = (p: typeof plan) => {
    const relationshipDelta = p ? addDelta(p.relationshipDelta, companionship) : companionship
    const projected = applyRelationshipDelta(snapshot.relationship, relationshipDelta)
    const stage = nextRelationshipStage(snapshot.relationship.stage, projected, semanticEvents, snapshot.turnCount + 1, table)
    projected.stage = stage
    const mood = moodFromAffect((p ?? early).state.affect, projected)
    const move = p?.decision.action === 'move' ? p.decision.candidate.destination ?? null : null
    return { relationshipDelta, projected, stage, mood, move }
  }
  let settled = settle(plan)

  // ── 맥락 (§4 우선순위: 경계·설정 → 입력·승인된 결정 → 현재 장소/사건·목표 → 최근 대화 → 출처 있는 기억 → 보조) ──
  const evidence = new Set(view.context.evidence.map(e => e.id))
  const own = new Set([snapshot.character.identity.name, ...castNames(snapshot.character)])
  const evidenceMessages = snapshot.recentMessages.filter(m => m.id && evidence.has(m.id)).map(m => {
    const proof = view.context.evidence.find(e => e.id === m.id)!
    // Keep the character's own earlier gestures/inner voice for scene continuity, separately
    // labelled by buildContext. They are not message evidence or facts known to the user.
    // 여러 인물 카드(11/6)는 이 카드가 연기한 히로인의 블록도 자기 것이다 — 빠지면 히로인이 방금 한 말을 잊는다.
    const ownBlocks = m.role === 'character' && m.kind !== 'reality_message' ? m.blocks?.filter(b =>
      b.type === 'dialogue' && (!b.speaker || own.has(b.speaker))
      || ['action', 'thought'].includes(b.type) && !!b.speaker && own.has(b.speaker)) : undefined
    return { ...m, content: proof.quote, blocks: ownBlocks?.length ? ownBlocks : undefined }
  })
  // 출처(원문 메시지)가 남아 있는 기억만 기억으로 싣는다. 나머지는 불확실한 과거 기록으로 따로 — 관측 사실로 승격하지 않는다.
  // 사용자가 직접 적은 기억(11/3)은 원문이 없어도 확인된 기억이다.
  const sourced = snapshot.memories.filter(m => m.sourceMessageId || m.byUser)
  let uncertain = snapshot.memories.filter(m => !m.sourceMessageId && !m.byUser).map(m => m.content)
  const build = (recent: typeof evidenceMessages, memories: typeof sourced, unsure: string[]) => {
    const { projected, mood, move } = settled, v = plan ?? early
    const context = buildContext({ ...snapshot, relationship: projected, characterState: { ...(snapshot.characterState ?? { stress: 20, energy: 70, currentGoals: [], currentThoughts: [], firedRules: [] }), mood },
      // 사건·NPC 는 결정이 아니면 바뀌지 않는다 — 렌더러가 '마무리' 를 제안하지 않게 아예 싣지 않는다(§3.3).
      semanticEvents: [], memories, recentMessages: recent, activeNpcs: [], activeEvents: [], recentlyResolvedEvents: [], userInput: opts.userInput, communicationPreferences,
    }, opts.contextScale, false, policy.generation.replyLength)
    // 11/3 프롬프트 줄이기: 이 경로가 버리는 칸(기억·사건·NPC·선연락) 설명은 지시문에서 뺀다.
    context.system = context.system.replace(LEGACY_STATE_CONTRACT, '')
    context.system += plan ? buildAgencyDecisionDirective(plan.decision) : OWN_CHOICE_DIRECTIVE
    context.system += '\n' + USER_GROUNDING_RULE
    context.system += '\n' + PERSONA_TONE_RULE
    context.system += conversationVariationDirective(snapshot.recentMessages, snapshot.character.identity.name)
    context.system += '\n' + contactBoundaryDirective(snapshot.contactBoundary, new Date(agency.context.clock.now))
    context.system += '\n장면의 연속성: 최근 자기 행동과 소품 상태를 이어 갑니다. 이미 끈 담배를 다시 끄거나, 놓아 둔 잔을 다시 준비하는 식으로 장면을 초기화하지 않습니다. 새 반응에 필요하지 않은 같은 몸짓·돌봄 제안은 반복하지 않습니다. 과거 속마음은 소리 내어 한 말이 아니며, 내레이터나 다른 인물의 비공개 사실은 자기 지식으로 쓰지 않습니다.'
    // 11/10: 뒤에 붙는 지시가 많아 분량 지시가 묻혔다(운영 답 416·497자) — 끝에서 한 번 더.
    if (policy.generation.replyLength !== 'brief') context.system += `\n## 분량(반드시 지킴)\n${replyLengthRule(policy.generation.replyLength)}.`
    context.system += `\n## 승인된 세계 상태(데이터)\n${JSON.stringify({ location: snapshot.world.currentLocation, time: snapshot.world.currentTime, status: snapshot.world.worldStatus,
      moveIntent: move, rule: move ? '이동을 시작하거나 준비하는 것은 쓸 수 있지만, 도착했거나 장소가 바뀌었다고 쓰지 않는다.' : '사용자가 이번 입력에서 옮긴 경우가 아니면 장소는 바뀌지 않는다. 캐릭터 혼자 새 장소·도착·사건 완료를 서술하지 않는다.' })}\n`
    // 11/3 프롬프트 줄이기: 메시지 근거는 위 '최근 대화'와 같은 글이라 다시 싣지 않는다(사건 같은 메시지 밖 근거만). 기분 수치는 문장으로.
    context.prompt += `\n## 검증된 근거와 캐릭터 상태 (데이터)\n${JSON.stringify({ evidence: v.context.evidence.filter(e => e.kind !== 'message'),
      beliefs: v.state.beliefs.filter(b => b.status === 'active' && b.evidenceIds.every(id => evidence.has(id))),
      goals: v.state.goals.filter(g => g.status === 'active') })}`
    const feeling = affectLine(v.state.affect, v.state.expression)
    if (feeling) context.prompt += `\n지금 몸과 마음(드러내 말하지 말고 태도로): ${feeling}`
    if (unsure.length) context.prompt += `\n## 불확실한 과거 기록 (출처 없음 — 사실로 단정하지 말 것)\n${unsure.map(u => `- ${u}`).join('\n')}`
    return context
  }
  // 결정·근거를 붙인 뒤의 전체 프롬프트까지 예산을 다시 본다(§4). 넘치면 불확실한 기록 → 오래된 근거 순으로 뺀다.
  let recent = evidenceMessages
  const fit = () => {
    let built = build(recent, sourced, uncertain)
    for (let guard = 0; guard < 8 && estimateTokens(built.system + built.prompt) > POLICY.context.maxTokens; guard++) {
      if (uncertain.length) uncertain = []
      else if (recent.length > 2) recent = recent.slice(Math.ceil(recent.length / 2))
      else break
      built = build(recent, sourced, uncertain)
    }
    return built
  }
  let context = fit()

  // ── 대사 → 승인 범위 검증 (거부되면 한 번 다시) ──────────────────────────────────────────────────
  const records: StateTransitionRecord[] = []
  let verification: AgencyRealizationCheck | null = null
  let review: AgencyRealizationInput | undefined
  let transition: ReturnType<typeof validateProposal> | null = null
  let renderer = agencyProviderTrace(llm, 'agency-dialogue:v8')
  let feedback = ''
  // 검토할 것이 없는 턴은 초안을 만드는 대로 보낸다 — 대사 전체를 기다리던 몇 초가 첫 글자까지의 시간이었다(10/17 사용자: 너무 느리다).
  // 검토가 있는 턴은 거부된 초안이 잠깐이라도 보이지 않게 그대로 모아 둔다. 다시 쓰게 되면 보여 준 블록은 지운다.
  const draftStream = opts.stream && !communicationPreference && !feature('strictConversationReview') ? blockStream(snapshot, opts.stream, { dropWorld: true }) : undefined
  // A generated factual claim cannot be classified until its text exists. Buffer every draft;
  // the UI still types the approved blocks, but a rejected history/action never flashes first.
  // 다시 쓴 뒤에 턴 한도가 다 차면 사용자의 입력 길이 문제가 아니다 — 거부된 생성으로 돌려 '입력을 줄이라'는 안내가 나가지 않게 한다(10/16 운영 실측).
  try {
    for (let attempt = 0; attempt <= REGENERATIONS; attempt++) {
      // 공급자 필터는 높은 위험만(relaxed) — 같은 입력이 기존 경로에선 통과하는데 이 경로의 근거·상태 자료 때문에 대사가 막혔다(9/29 실측 3건).
      // 그래도 막히면 기존 경로처럼 안전 거부로 돌려준다 — 이름 없는 생성 실패('other')로 숨기지 않는다.
      const proposal = await llm.generateStructured({ schema: SimulationProposal, task: 'dialogue',
        promptVersion: 'agency-dialogue:v8', system: context.system, safety: 'relaxed', responseSchema: snapshot.voiceOut ? AGENCY_DIALOGUE_RESPONSE_SCHEMA : AGENCY_DIALOGUE_TEXT_SCHEMA,
        prompt: `${context.prompt}${feedback}\n\n사용자 입력: ${asUserData(opts.userInput)}`, maxTokens: opts.maxOutputTokens, ...draftStream })
        .catch((e: unknown) => { throw e instanceof AIContentBlockedError ? new UnsafeContentError() : e })
      // A later check call must not erase the renderer's provenance.
      renderer = agencyProviderTrace(llm, 'agency-dialogue:v8')
      Object.assign(proposal, await extendLongReply(llm, proposal, policy.generation.replyLength, () => ({ task: 'dialogue', promptVersion: 'agency-dialogue:v8', system: context.system, safety: 'relaxed',
        responseSchema: snapshot.voiceOut ? AGENCY_DIALOGUE_RESPONSE_SCHEMA : AGENCY_DIALOGUE_TEXT_SCHEMA, maxTokens: opts.maxOutputTokens, prompt: `${context.prompt}${feedback}\n\n사용자 입력: ${asUserData(opts.userInput)}` })))
      if (productionRuntime() && renderer.providerMode !== 'live') throw new Error('agency_renderer_not_live')
      // 먼저 말한 턴: 여기서 계획을 받아 검증·관계에 쓴다. 다시 쓰게 되면 그때는 계획의 결정을 넣은 맥락으로 쓴다.
      if (!plan) { plan = await planning; settled = settle(plan); context = fit() }
      // 승인 범위 밖의 변경은 걷어 낸다(거부로 기록). 렌더러는 말과 장면의 공기만 바꿀 수 있다 — 새 사건·NPC·선연락은 결정이 아니다.
      // 장소는 사용자가 이번 입력에서 옮긴 곳만 받는다(11/3 실측: 전부 거부하니 사용자가 이끈 이동도 "그런 적 없다"가 됐다).
      // ponytail: 낱말 겹침 판정 — "거기로 가요"처럼 장소 이름 없는 이동은 놓친다. 잦으면 계획 단계에서 이동을 판단하게.
      const rejected: string[] = []
      const userTerms = new Set(terms(opts.userInput))
      const fromUser = (place?: string) => !!place && terms(place).some(t => userTerms.has(t))
      if (proposal.worldDelta?.currentLocation && !fromUser(proposal.worldDelta.currentLocation)) { rejected.push('worldDelta.currentLocation'); proposal.worldDelta = { ...proposal.worldDelta, currentLocation: undefined } }
      // 11/3: 시간도 사용자가 넘긴 때만 바꾼다 — 사용자 말 없이 밤→아침으로 건너뛰던 것.
      if (proposal.worldDelta?.currentTime && !fromUser(proposal.worldDelta.currentTime) && !TIME_CUE.test(opts.userInput)) { rejected.push('worldDelta.currentTime'); proposal.worldDelta = { ...proposal.worldDelta, currentTime: undefined } }
      // 12/19: 장소만 남은 변화도 살린다 — 11/3 에 사용자가 옮긴 장소를 받게 하고도 이 줄이 시간·상태만 봐서, 장소만 옮긴 턴은 통째로 버려졌다(테스트는 그때부터 실패).
      if (proposal.worldDelta && !proposal.worldDelta.currentLocation && !proposal.worldDelta.currentTime && !proposal.worldDelta.worldStatus) proposal.worldDelta = null
      if (proposal.sceneDelta?.location && !fromUser(proposal.sceneDelta.location)) { rejected.push('sceneDelta.location'); proposal.sceneDelta = { ...proposal.sceneDelta, location: undefined } }
      if (proposal.eventCandidates.length) { rejected.push('eventCandidates'); proposal.eventCandidates = [] }
      if (proposal.eventUpdates.length) { rejected.push('eventUpdates'); proposal.eventUpdates = [] }
      if (proposal.npcIntroductions.length) { rejected.push('npcIntroductions'); proposal.npcIntroductions = [] }
      if (proposal.npcActions.length) { rejected.push('npcActions'); proposal.npcActions = [] }
      if (proposal.realityIntent) { rejected.push('realityIntent'); proposal.realityIntent = null }
      const spoken = proposal.rp.blocks.filter(b => b.type !== 'npc' && b.type !== 'world')
      if (spoken.length !== proposal.rp.blocks.length) { rejected.push('rp.blocks'); proposal.rp.blocks = spoken }
      // 원장에는 채택된 시도의 거부만 남긴다 — 버려진 첫 시도의 제안은 승인 대상이 아니었다.
      const attemptRecords: StateTransitionRecord[] = rejected.map(field => ({ field, rule: 'unapproved_mutation', status: 'rejected', clock: 'narrative', actor, decisionId: plan!.decision.id }))

      const validated = validateProposal(proposal, snapshot)
      const repeated = repeatedConversationBlock(validated.blocks, snapshot.recentMessages, opts.userInput, snapshot.character.identity.name)
      if (repeated !== null) {
        if (attempt === REGENERATIONS) throw new Error('agency_realization_rejected repeated_response')
        feedback = `\n이전 대사와 반복되는 블록 ${repeated}을 다시 쓰세요. 같은 뜻의 빈말이나 같은 소품 동작으로 바꾸지 말고, 지금 사용자가 한 말에 답하며 장면을 한 걸음 이어가세요. 반복 문장(데이터): ${JSON.stringify(validated.blocks[repeated]?.text)}`
        continue
      }
      const refusal = attempt < REGENERATIONS && snapshot.adultMode ? repeatedRefusal(validated.blocks, snapshot.recentMessages, snapshot.character.identity.name) : null
      if (refusal !== null) { feedback = `\n언베일 장면에서 직전 답에 이어 또 막는 대사(블록 ${refusal})를 썼습니다. 같은 거부를 되풀이하지 말고, 사용자가 이끄는 행동을 받아 몸의 반응·감각·흔들리는 마음으로 장면을 한 단계 더 진행하세요(말로 하는 망설임은 짧은 한마디까지). 반복된 거부(데이터): ${JSON.stringify(validated.blocks[refusal]?.text)}`; continue }
      const ending = attempt < REGENERATIONS ? repeatedEnding(validated.blocks, snapshot.recentMessages, snapshot.character.identity.name) : null
      if (ending !== null) {
        feedback = `\n마지막 대사(블록 ${ending})가 최근 답변들의 마무리와 같은 당부입니다. 같은 당부·작별로 끝내지 말고 이번 입력에 맞는 다른 행동이나 말로 끝내세요. 반복 마무리(데이터): ${JSON.stringify(validated.blocks[ending]?.text)}`
        continue
      }
      const asked = attempt < REGENERATIONS ? repeatedQuestion(validated.blocks, snapshot.recentMessages, snapshot.character.identity.name) : null
      if (asked !== null) {
        feedback = `\n블록 ${asked}의 질문은 최근 답변에서 이미 물은 것과 같은 내용입니다(벌점 [-2]). 다시 묻거나 재촉하지 말고, 이 인물답게 스스로 정해 버리거나 직접 확인하러 움직이거나 다른 화제로 넘어가 장면을 이어 가세요. 반복 질문(데이터): ${JSON.stringify(validated.blocks[asked]?.text)}`
        continue
      }
      validated.relationshipDelta ={ ...settled.relationshipDelta, ...(settled.stage !== snapshot.relationship.stage ? { stage: settled.stage } : {}) }
      validated.memories = [] // Beliefs/goals carry exact evidence, not unsourced model memories.
      // Check user facts and boundaries before delivery with a compact request. Return the broader
      // canon/action audit for background review, avoiding that entire context on the critical path.
      // 이 턴에 약속이 생기거나 취소되면 말과 약속이 맞는지 의미 검토를 한다(realizationRisk).
      const commitmentChanges = (plan.transition.goals ?? []).filter(change => change.kind === 'add' ? change.goal.status === 'active' : ['cancel', 'abandon', 'suspend'].includes(change.kind)).length
      const realization: AgencyRealizationInput = { decision: plan.decision, context: plan.context, state: plan.state, blocks: validated.blocks, commitmentChanges, strippedMutations: rejected.length, communicationPreference,
        communicationPreferenceSourceIds: communicationPreferences.map(item => item.sourceId),
        userGroundingEvidence: snapshotUserGrounding(snapshot, opts.userInput) }
      verification = await verifyAgencyRealization(llm, realization, { review: false })
      if (productionRuntime() && verification.providerMode !== 'live') throw new Error('agency_verifier_not_live')
      if (verification.ok && validated.blocks.length) {
        transition = validated; records.push(...attemptRecords)
        // Inline source/preference checks already ran. Deferred canon/action review must not
        // charge for or reinterpret the same user check a second time.
        // 11/26 사용자: 뒤에서 도는 실현 검토(모델 호출)도 하지 않는다.
        break
      }
      // Issue reasons are fixed codes (never text), so the turn log can say which check rejected the reply.
      const reasons = [...new Set(verification.issues.map(i => i.reason))]
      if (attempt === REGENERATIONS) throw new Error(['agency_realization_rejected', ...reasons].join(' '))
      // 문제가 된 문장을 그대로 보여 준다 — 사유 코드만 주면 렌더러가 무엇을 고칠지 몰라 같은 말을 되풀이했다.
      const quotes = [...new Set(verification.issues.flatMap(issue => {
        const claim = /^claims\.(\d+)$/.exec(issue.field), block = /^blocks\.(\d+)$/.exec(issue.field)
        return claim ? [verification!.claims[Number(claim[1])]?.quote] : block ? [validated.blocks[Number(block[1])]?.text.slice(0, 120)] : []
      }).filter((q): q is string => !!q))].slice(0, 4)
      feedback = `\n\n## 이전 응답이 거부된 이유(코드): ${reasons.join(', ')}\n${quotes.length ? `문제가 된 문장: ${quotes.map(q => `"${q}"`).join(' / ')}\n` : ''}승인된 선택과 세계 상태 안에서만 다시 쓰세요. ${USER_GROUNDING_RULE} 완료되지 않은 행동·확인·도착·발송을 이미 한 일처럼 쓰지 말고, 아직 하지 않은 일은 '할게요·하려고 해요'처럼 앞으로의 일로 쓰세요.${communicationPreference ? ' 사용자가 실제로 정정한 말투·호칭·응원 방식과 요청한 피드백을 존중하세요. 원하지 않은 과찬을 다른 과찬으로 바꾸지 말고, 자기 성격에 맞는 솔직하고 구체적인 반응을 쓰세요.' : ''}`
    }
  } catch (error) {
    if (feedback && error instanceof AIBudgetDeniedError && error.reason === 'turn_tokens') throw new Error('agency_realization_rejected turn_budget')
    throw error
  }
  plan = plan!
  const { mood, move } = settled
  if (move) records.unshift({ field: 'world.currentLocation', before: snapshot.world.currentLocation, after: move, rule: 'move_intent_held', status: 'held', clock: 'narrative', actor, decisionId: plan.decision.id })
  const approved = approveTransition(transition!, snapshot, policy, { relationshipOwner: 'appraisal', decisionId: plan.decision.id })
  // A rejected preference-breaking draft must never flash in the user's chat.
  opts.stream?.onBlocks(approved.transition.blocks)
  records.push(...approved.records)
  if (plan.transition.affectDelta) records.push({ field: 'agency.affect', before: agency.state.affect, after: plan.state.affect, rule: 'affect_appraisal', status: 'applied', clock: 'real', actor, decisionId: plan.decision.id })
  if (mood !== (snapshot.characterState?.mood ?? 'neutral')) records.push({ field: 'character.mood', before: snapshot.characterState?.mood ?? 'neutral', after: mood, rule: 'mood_derived', status: 'applied', clock: 'real', actor, decisionId: plan.decision.id })
  for (const change of plan.transition.goals ?? []) records.push({ field: `agency.goal.${change.kind === 'add' ? change.goal.id : change.goalId}`, after: change.kind, rule: 'goal_change', status: 'applied', clock: 'real', actor, decisionId: plan.decision.id })

  const characterState = { mood, stress: plan.state.affect.stress, energy: plan.state.affect.energy,
    currentGoals: plan.state.goals.filter(g => g.status === 'active').map(g => g.description),
    currentThoughts: [], firedRules: snapshot.characterState?.firedRules ?? [] }
  const providerMode = [plan.providerMode, renderer.providerMode, verification!.providerMode].includes('mock') ? 'mock' : 'live'
  return { transition: approved.transition, context, providerMode, semanticEvents, characterState, firedRules: [],
    agency: { plan, verification: verification!, ...(review ? { review } : {}) }, policy, records }
}
