import { z } from 'zod'
import { VOICE_EMOTIONS, VOICE_TONES, VOICE_PACES, VOICE_INTENSITIES, voiceDelivery } from '@miro/config'

export const VoiceDeliverySchema = z.object({
  emotion: z.enum(VOICE_EMOTIONS).optional(), tone: z.enum(VOICE_TONES).optional(),
  pace: z.enum(VOICE_PACES).optional(), intensity: z.enum(VOICE_INTENSITIES).optional(),
  pauseAfterMs: z.number().int().min(0).max(1500).optional(),
}).transform(value => voiceDelivery(value))

/**
 * 한 번의 Structured Generation 으로 받는 전체 제안.
 *
 * 기본 대화는 1회 생성. 선택적 분석 작업은 별도 task와 모델로 실행하고 여기서 검증한다.
 * 이것은 제안일 뿐이며, Validator 를 통과하기 전에는 어떤 상태도 바뀌지 않는다.
 */

const RP_BLOCK_TYPES = ['dialogue', 'action', 'narrative', 'npc', 'world', 'thought'] as const

/** 12/15 웹툰 보기: 블록 글 속 신음·몸 소리의 종류(글자는 블록 text 그대로 — 화면·음성·기억은 이 칸을 읽지 않는다). 12/16 사용자: 판타지 효과음은 뺐다. */
export const SFX_KINDS = ['body', 'moan', 'other'] as const
export type SfxKind = (typeof SFX_KINDS)[number]

/**
 * 실측(2026-09-26, gemini-3.8-flash): 지시가 길어지면 블록을 `{"action":"토마스","text":"…"}` 처럼 종류 이름을 키로,
 * 화자를 값으로 쓴다. 내용은 멀쩡한데 모든 블록이 떨어져 턴이 실패했다. 종류 키가 정확히 하나일 때만 원래 모양으로 옮긴다.
 */
function normalizeBlock(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v) || 'type' in v) return v
  const o = v as Record<string, unknown>
  const keys = RP_BLOCK_TYPES.filter((t) => t in o)
  if (keys.length !== 1) return v
  const speaker = o[keys[0]!]
  return { type: keys[0], speaker: typeof speaker === 'string' ? speaker : null, text: o.text, delivery: o.delivery, speech: o.speech, photo: o.photo, sfx: o.sfx }
}

/** 대사 글에 섞여 나온 영어 괄호 태그([moaning softly]·[breathing heavily] 등). */
const INLINE_TAG = /\[[a-z][a-z ]{2,30}\]/i

export const RpBlock = z.preprocess(normalizeBlock, z.object({
  type: z.enum(RP_BLOCK_TYPES),
  /** dialogue/npc 는 화자가 필요하다. narrative/action/world 는 null. 모델은 null 대신 생략을 잘 한다 — 검증기가 처리한다. */
  speaker: z.string().max(40).nullable().default(null),
  text: z.string().min(1).max(2000).refine(text => !/(?:질투|신뢰|호감도|애착)\s*(?:수치|점수)\s*(?:가|는|:)?\s*\d|토큰\s*\d/i.test(text), 'internal state disclosure'),
  delivery: VoiceDeliverySchema.optional().catch(undefined),
  /** 언베일 대사의 음성용 글(신음 태그 포함). 화면엔 text 만 — 태그만 더한 같은 대사인지는 읽을 때 taggedSpeech 가 확인한다. */
  speech: z.string().max(2400).optional().catch(undefined),
  /** 11/24 이 블록 뒤에 띄울 사진의 태그(또는 코드) — 블록 글을 다 쓴 뒤에 정한다(글을 쓰기 전에 고르던 최상위 images 는 실제로 쓴 내용과 어긋났다). 화면엔 안 보인다. */
  photo: z.string().max(40).optional().catch(undefined),
  /** 12/15 이 블록 글에 든 효과음·신음(글에 쓴 그대로) + 종류 — 웹툰 보기만 읽는다. 모양이 틀려도 답은 버리지 않는다. */
  sfx: z.array(z.object({ text: z.string().min(1).max(24), kind: z.enum(SFX_KINDS).catch('other') })).max(8).optional().catch(undefined),
}).transform(block => {
  // A malformed optional direction must never discard an otherwise valid reply.
  if (block.type !== 'dialogue') { delete block.delivery; delete block.speech }
  // 11/16 음성 태그([moaning] 등)를 숨은 speech 칸이 아니라 대사 글에 그대로 쓰는 모델(Grok)이 있다 — 화면엔 태그 없는 글, 음성엔 태그 든 글.
  if (INLINE_TAG.test(block.text)) {
    const shown = block.text.replace(new RegExp(INLINE_TAG.source, 'gi'), ' ').replace(/\s+/g, ' ').replace(/\s+([.,!?~"”])/g, '$1').trim()
    if (shown) { if (block.type === 'dialogue') block.speech ??= block.text; block.text = shown }
  }
  // 1/2 'component'(답 안의 화면)는 모델이 내는 종류가 아니다 — 글 속의 태그를 검증기(validateBlocks)가 떼어 내 만든다.
  return block as Omit<typeof block, 'type'> & { type: (typeof RP_BLOCK_TYPES)[number] | 'component' }
}))

/** 관계는 절대값이 아니라 delta 로만 제안할 수 있다 — AI 가 상태를 덮어쓰지 못하게. */
const delta = z.number().int().min(-100).max(100)

export const RelationshipDeltaProposal = z.object({
  trust: delta.optional(),
  attraction: delta.optional(),
  jealousy: delta.optional(),
  protectiveness: delta.optional(),
  emotionalDistance: delta.optional(),
  attachment: delta.optional(),
  stage: z.enum([
    'stranger', 'acquaintance', 'professional', 'friend', 'rivalry',
    'distrust', 'ambiguous', 'conflict', 'flirting', 'dating', 'lover',
  ]).optional(),
  /** 왜 이 변화가 일어났는지. 검증과 로깅에 사용한다. */
  reason: z.string().max(200).optional(),
})

export const WorldDeltaProposal = z.object({
  currentLocation: z.string().max(80).optional(),
  currentTime: z.string().max(40).optional(),
  worldStatus: z.string().max(200).optional(),
})

export const SceneDeltaProposal = z.object({
  location: z.string().max(80).optional(),
  time: z.string().max(40).optional(),
  mood: z.string().max(40).optional(),
  weather: z.string().max(40).optional(),
})

export const MemoryCandidateProposal = z.object({
  replaces: z.string().uuid().optional(),
  type: z.enum(['user_fact', 'promise', 'shared_event', 'relationship_change', 'preference', 'conflict', 'short_term_summary', 'world_fact']),
  content: z.string().min(2).max(300),
  importance: z.number().min(0).max(1),
  persistence: z.number().min(0).max(1),
  confidence: z.number().min(0).max(1),
  /**
   * 기억 그래프의 엣지. 없으면 content 에서 뽑는다.
   * 모델이 배열 대신 "성수동, 이사" 같은 문자열을 주는 일이 잦다 — 태그 하나 때문에
   * 턴 전체를 버리지 않도록 받아서 쪼갠다.
   */
  tags: z.preprocess(
    (v) => typeof v === 'string' ? v.split(/[,·]/).map((t) => t.trim()).filter(Boolean) : v,
    z.array(z.string().min(1).max(24)).max(5).catch([]),
  ).default([]),
})

export const EventCandidateProposal = z.object({
  type: z.enum([
    'conflict', 'jealousy', 'business_trip', 'crisis', 'rival', 'scandal',
    'injury', 'npc_arrival', 'location_change', 'work', 'promise',
    'misunderstanding', 'reconciliation',
  ]),
  summary: z.string().min(2).max(300),
  /** 현재 서사 맥락 적합도 */
  relevance: z.number().min(0).max(1),
  /** 감정적 압력 */
  salience: z.number().min(0).max(1),
  participantNpcIds: z.array(z.string()).max(3).default([]),
})

/** 새 NPC 등장 제안. Validator 가 중복/한도를 검사한다. */
export const NpcIntroductionProposal = z.object({
  name: z.string().min(1).max(40),
  role: z.string().min(1).max(60),
  /** 등장 시점에 이 NPC 가 아는 것. 이후 행동의 경계가 된다. */
  knows: z.array(z.string().max(80)).max(5).default([]),
  relationshipToCharacter: z.string().max(60).default(''),
  relationshipToUser: z.string().max(60).default(''),
})

/** 진행 중인 사건의 상태 변화 제안. */
export const EventUpdateProposal = z.object({
  eventId: z.string(),
  status: z.enum(['active', 'escalated', 'resolved', 'cancelled']),
  /** 사건이 남긴 지속 상태. resolved 가 아니면 다음 턴에도 유지된다. */
  continuationState: z.record(z.string(), z.unknown()).optional(),
  consequence: z.string().max(200).optional(),
})

export const NpcActionProposal = z.object({
  npcId: z.string(),
  action: z.string().min(1).max(300),
  /** NPC 가 실제로 아는 정보만 근거가 될 수 있다. Validator 가 대조한다. */
  basedOn: z.array(z.string().max(80)).max(5).default([]),
})

export const RealityIntentProposal = z.object({
  channel: z.enum([
    'message', 'push', 'photo', 'voice_message',
    'status', 'missed_call', 'voice_call', 'video_call',
  ]),
  reason: z.string().max(120),
  urgency: z.number().min(0).max(1),
})

/**
 * 제안 목록은 항목 단위로 받는다. 한 항목이 어긋났다고 대사까지 버리면
 * 유저는 부가 정보 하나 때문에 답을 못 받는다. 어긋난 항목만 떨어뜨리고 상한을 자른다.
 * 무엇이 떨어졌는지는 검증기 issues 가 아니라 여기서 사라지므로, 대사 품질 신호는 usage 의 ok 로 본다.
 */
export function lenientArray<T extends z.ZodTypeAny>(item: T, max: number) {
  return z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((x) => item.safeParse(x).success).slice(0, max) : []),
    z.array(item).max(max),
  ).default([])
}

/**
 * 실측(2026-09-26, gemini-3.8-flash): 모델이 rp 를 닫는 괄호를 빠뜨리면 뒤의 키(worldDelta, memoryCandidates …)가 rp 안에 들어간다.
 * 괄호는 extractJson 이 채우고, 여기서는 rp 안에 들어간 최상위 키를 제자리로 옮긴다. 이미 최상위에 있는 키는 건드리지 않는다.
 */
const ROOT_KEYS = ['emotion', 'intent', 'worldDelta', 'relationshipDelta', 'sceneDelta', 'memoryCandidates', 'eventCandidates',
  'eventUpdates', 'npcIntroductions', 'npcActions', 'realityIntent', 'status', 'statValues', 'images'] as const
/**
 * 11/24 속도: 모델이 뿌리 모양만 어긋나게 쓴 답(rp 없이 blocks 를 뿌리에, 한 겹 더 감쌈, 한 칸짜리 배열, rp 를 배열로)도 블록이 온전하면 받아 준다.
 * 운영에서 40~55초 걸려 다 쓴 답이 'rp 없음'으로 통째로 버려지고 처음부터 다시 받았다(5일 7건) — 화면에 흐르던 글이 지워지고 한 번 더 기다렸다.
 */
function adoptRp(v: unknown): unknown {
  if (Array.isArray(v) && v.length === 1) v = v[0]
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  const root = v as Record<string, unknown>
  if (Array.isArray(root.rp)) return { ...root, rp: { blocks: root.rp } }
  if (root.rp && typeof root.rp === 'object') return root
  if (Array.isArray(root.blocks)) { const { blocks, ...rest } = root; return { ...rest, rp: { blocks } } }
  const wrapped = Object.values(root).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x) && ('rp' in x || Array.isArray((x as Record<string, unknown>).blocks)))
  return wrapped.length === 1 ? adoptRp(wrapped[0]) : root
}
function hoistFromRp(v: unknown): unknown {
  v = adoptRp(v)
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  const root = v as Record<string, unknown>
  const rp = root.rp
  if (!rp || typeof rp !== 'object' || Array.isArray(rp)) return v
  const inner = { ...(rp as Record<string, unknown>) }
  const moved: Record<string, unknown> = {}
  for (const key of ROOT_KEYS) if (key in inner && !(key in root)) { moved[key] = inner[key]; delete inner[key] }
  return Object.keys(moved).length ? { ...root, ...moved, rp: inner } : v
}

export const SimulationProposal = z.preprocess(hoistFromRp, z.object({
  /** 대사만이 이 응답의 필수 부분이다. 블록 하나가 어긋나면 그 블록만 버리되, 남는 것이 없으면 실패다. */
  rp: z.object({
    // 11/11 12 → 30: 응답 형식은 '최대 30개'인데 서버가 앞 12개만 남겨 긴 장면의 뒷부분(마지막 대사)이 잘렸다 — 실측에서 블록 수가 늘 정확히 12였다.
    blocks: lenientArray(RpBlock, 30).pipe(z.array(RpBlock).min(1) as unknown as z.ZodType<RpBlock[], RpBlock[]>), // zod 4: 변환 있는 블록의 입력 타입이 파이프 앞 출력과 안 맞아 타입만 맞춘다(동작은 같다)
  }),
  /** 이 응답에서 캐릭터가 느끼는 감정 (표시·로그용, 상태를 바꾸지 않는다). 모르는 값은 없는 것으로. */
  emotion: z.enum(['neutral', 'happy', 'curious', 'hurt', 'jealous', 'angry', 'anxious']).optional().catch(undefined),
  /** 이 응답의 의도 한 줄 (예: '떠보기', '화제 돌리기'). */
  intent: z.string().max(80).optional().catch(undefined),
  worldDelta: WorldDeltaProposal.nullable().default(null).catch(null),
  /** 어긋난 delta 는 적용되지 않는다 — null 이면 엔진의 규칙 delta 만 남는다. 스키마가 턴을 버릴 이유는 아니다. */
  relationshipDelta: RelationshipDeltaProposal.nullable().default(null).catch(null),
  sceneDelta: SceneDeltaProposal.nullable().default(null).catch(null),
  memoryCandidates: lenientArray(MemoryCandidateProposal, 3),
  eventCandidates: lenientArray(EventCandidateProposal, 2),
  eventUpdates: lenientArray(EventUpdateProposal, 3),
  npcIntroductions: lenientArray(NpcIntroductionProposal, 2),
  npcActions: lenientArray(NpcActionProposal, 3),
  realityIntent: RealityIntentProposal.nullable().default(null).catch(null),
  /** 11/10 상태창 — 작품의 상태창 형식을 채운 글(형식이 없는 작품은 비운다). 화면엔 접히는 카드로만 나온다. */
  status: z.string().max(2000).optional().catch(undefined),
  /** 11/10 스탯 새 값 { 이름: 값 } — 서버가 작품 스탯 정의·범위로 자른다. */
  statValues: z.record(z.string(), z.number()).optional().catch(undefined),
  // 11/18 바베챗식 사진 — 상황별 사진 코드(p1…), 답 중간에 넣을 땐 'p3:2'(2번째 블록 뒤).
  // 11/24 한 항목 12자·8개까지만 받아서, 태그가 길거나("여러 명+후배위:12") 개수가 넘으면 사진 선택 전체가 버려지고 서버가 엉뚱한 사진으로 대신 채웠다 — 넘는 항목만 빼고 받는다.
  images: z.array(z.unknown()).optional().catch(undefined).transform(v => v?.filter((x): x is string => typeof x === 'string' && x.length <= 40).slice(0, 12)).optional(),
}))

export type SimulationProposal = z.infer<typeof SimulationProposal>
export type RpBlock = z.infer<typeof RpBlock>

const text = (description?: string) => ({ type: 'string', ...(description ? { description } : {}) })
/**
 * 자율성 경로의 대사가 실제로 쓰는 칸만 공급자에게 강제한다(Gemini responseJsonSchema). 나머지 칸(사건·NPC·선연락·기억)은 그 경로가 어차피
 * 걷어 내므로 받지 않는다. 10/17 기준표: 형식 오류($:invalid_type·rp.blocks:too_small)가 대사 호출의 약 9% — 다시 쓰느라 그 턴이 늦었다.
 * 11/3: 블록 설명의 분량 하한(650자·서술 80자)은 뺐다 — 사용자 결정(하한 없음).
 * 칸 순서가 출력 순서다 — rp 가 먼저 와야 첫 블록이 바로 화면에 나간다(10/17 직접 측정: 순서 유지, 첫 조각 시간 차이 없음). 11/20 예외: 짧은 images 칸만 rp 앞(아래).
 */
export const AGENCY_DIALOGUE_RESPONSE_SCHEMA: Record<string, unknown> = { type: 'object', properties: {
  // 11/20 사용자: 사진은 글이 그 자리에 왔을 때 바로 — 사진 코드를 rp 보다 먼저 쓰게 맨 앞 칸(스트리밍이 자리를 미리 안다). 코드 몇 개라 첫 글자가 늦는 건 아주 조금.
  images: { type: 'array', description: 'Write this FIRST, before rp. Only when the prompt lists scene photos or photo tags: plan the scene, then give the listed photo codes or tags that fit it, each as "code:N" or "tag:N" = shown right after rp block N (1-based) — then write rp so block N is that moment, e.g. "p3:4" or "입으로:4". Follow the count and rules in the photo section of the prompt. Otherwise [].', items: { type: 'string' } },
  rp: { type: 'object', properties: { blocks: { type: 'array', description: 'Follow the length rule (분량) in the system prompt: a standard scene is about 12 to 18 items; short replies only when that rule says so. Up to 30 items.', items: { type: 'object', properties: {
    type: { type: 'string', enum: [...RP_BLOCK_TYPES] }, speaker: text('name of the person speaking or acting for dialogue/action/thought (in a multi-heroine card, that heroine — never the card title); omit for narrative'),
    text: text('narrative: 2-4 sentences. action: 1-3 sentences. dialogue: 1-4 sentences. thought: one or two short colloquial lines.'),
    delivery: { type: 'object', description: 'Hidden delivery for dialogue only; never include in text.', properties: {
      emotion: { type: 'string', enum: [...VOICE_EMOTIONS] }, tone: { type: 'string', enum: [...VOICE_TONES] },
      pace: { type: 'string', enum: [...VOICE_PACES] }, intensity: { type: 'string', enum: [...VOICE_INTENSITIES] },
      pauseAfterMs: { type: 'integer', minimum: 0, maximum: 1500 },
    } },
    speech: text('Adult scenes only, dialogue only: same text with vocal tags and muffled sound syllables inserted; omit otherwise. Never shown.'),
    photo: text('Only when the prompt tells you to choose photos per block: the photo tag for this block, decided after writing its text and written as the last key of the block; omit when this block gets no photo. Never shown.') },
    required: ['type', 'text'] } } }, required: ['blocks'] },
  emotion: { type: 'string', enum: ['neutral', 'happy', 'curious', 'hurt', 'jealous', 'angry', 'anxious'] },
  intent: text('at most 80 characters'),
  worldDelta: { type: 'object', properties: { currentLocation: text('only a place the user moved to in this input'), currentTime: text(), worldStatus: text() } },
  sceneDelta: { type: 'object', properties: { location: text('only a place the user moved to in this input'), time: text(), mood: text(), weather: text() } },
  status: text('Only when the card defines a status window format: that format filled in for this scene. Otherwise omit.'),
  statValues: { type: 'object', description: 'Only when the card defines stats: { stat name: new number } for every stat. Otherwise omit.', additionalProperties: { type: 'number' } },
}, required: ['rp'] }

/** 11/11 음성 모드가 꺼진 방 — 대사 블록에 숨은 음성 칸(delivery·speech)이 없는 같은 스키마. 그 출력이 답 분량(토큰)을 깎았다. */
export const AGENCY_DIALOGUE_TEXT_SCHEMA: Record<string, unknown> = (() => {
  const copy = structuredClone(AGENCY_DIALOGUE_RESPONSE_SCHEMA) as { properties: { rp: { properties: { blocks: { items: { properties: Record<string, unknown> } } } } } }
  const block = copy.properties.rp.properties.blocks.items.properties
  delete block.delivery; delete block.speech
  return copy
})()
