import { usagePolicy } from './ai-policy'
/**
 * MIRO Policy Configuration
 *
 * 모든 TBD 정책값의 단일 출처. Domain 코드에 수치를 하드코딩하지 않는다.
 * DEV_DEFAULT 로 표기된 값은 원가 측정 / 기술 검증 후 확정한다 (Product Decision).
 */

/** 확정되지 않은 개발용 임시값 표기. 런타임 동작은 항등함수. */
export function DEV_DEFAULT<T>(value: T): T {
  return value
}

export type Plan = 'free' | 'pro'

export const POLICY = {
  usage: {
    period: 'monthly' as const,
    get limits() { return usagePolicy().monthly },
    get weights() { return usagePolicy().weights },
    chargeRealityContact: DEV_DEFAULT(false),
  },

  relationship: {
    /** 한 턴에 허용되는 차원별 최대 변화량. AI 가 비정상 delta 를 반환해도 이 범위로 clamp. */
    deltaClampPerTurn: DEV_DEFAULT(15),
    /** 각 차원의 값 범위 */
    dimensionMin: 0,
    dimensionMax: 100,
  },

  event: {
    /** 동시에 활성일 수 있는 사건 수. 초과 시 신규 사건 발생 억제. */
    maxActive: DEV_DEFAULT(2),
    /** 동일 유형 사건 재발생까지 최소 턴 간격. */
    cooldownTurns: DEV_DEFAULT(8),
    /** 사건 후보가 실제 발생으로 선택되기 위한 최소 점수. */
    minSelectionScore: DEV_DEFAULT(0.55),
  },

  npc: {
    /** 동시에 활성일 수 있는 NPC 수. NPC 가 메인 캐릭터보다 맥락을 많이 차지하지 않게 한다. */
    maxActive: DEV_DEFAULT(4),
  },

  memory: {
    /** 장기 기억으로 승격되기 위한 최소 중요도. */
    minImportance: DEV_DEFAULT(0.4),
    /** 한 턴에 수집 가능한 기억 후보 최대 수. */
    maxCandidatesPerTurn: 3,
    /** 세션당 보존하는 장기 기억 최대 수. 초과 시 중요도 낮은 것부터 정리한다. */
    maxPerSession: DEV_DEFAULT(120),
  },

  reality: {
    /** 동일 세션에 대한 선연락 최소 간격(분). */
    minGapMinutes: DEV_DEFAULT(90),
    /** 사용자가 확인하지 않은 채 쌓일 수 있는 선연락 최대 수. */
    maxPending: DEV_DEFAULT(2),
    /**
     * 사용자의 마지막 상호작용 후 이 시간이 지나야 선연락 판단 대상이 된다.
     * 대화 중인 사용자에게 먼저 연락하지 않기 위해서다.
     */
    idleMinutesBeforeContact: DEV_DEFAULT(60),
    /** 한 세션을 다시 판단하기까지의 최소 간격(분). 스케줄러 부하 제어용. */
    recheckMinutes: DEV_DEFAULT(30),
    /** 스케줄러 1회 실행당 판단할 세션 수. */
    batchSize: DEV_DEFAULT(200),
    /** 사용자 timezone 미설정 시 기본값. Quiet Hours/Active Hours 판정에 쓴다. */
    defaultTimeZone: DEV_DEFAULT('Asia/Seoul'),
    /**
     * 연락 동기 임계값 (0-1). 낮출수록 캐릭터가 더 자주 먼저 연락한다.
     * 침묵만으로 연락이 가려면 적극적 캐릭터 + 가까운 관계가 필요하도록 맞춰져 있다 (Product feel, TBD).
     */
    motivationThreshold: DEV_DEFAULT(0.5),
  },

  /** 캐릭터의 '자기 삶'(2026-10-02) — 대화가 없는 동안 보낸 시간. 비용을 묶는 값들이다. */
  life: {
    /** 마지막 대화·마지막으로 하루를 되짚은 뒤 이만큼(시간) 지나야 다음 일을 만든다. 12/7: 3 → 6(방에 돌아올 때만 부른다). */
    stepHours: DEV_DEFAULT(6),
    /** 한 번에 되짚는 최대 시간 — 오래 비운 방은 최근 하루만 산다. */
    maxWindowHours: DEV_DEFAULT(24),
    /** 한 번에 생기는 일의 최대 수. 평범한 시간이 더 많으므로 0 도 정답이다. */
    maxEvents: DEV_DEFAULT(2),
    /** 대화·판단에 싣는 최근 일의 범위(시간)와 개수. */
    contextHours: DEV_DEFAULT(36),
    contextEvents: DEV_DEFAULT(8),
  },

  call: {
    /** 수신 통화가 이 시간 안에 수락되지 않으면 부재중으로 기록한다. */
    ringingTimeoutMinutes: DEV_DEFAULT(2),
    /** 한 통화의 최대 길이(분). 초과 시 서버가 종료한다. */
    maxMinutes: DEV_DEFAULT(30),
    /** 캐릭터가 메시지 대신 전화를 택하는 urgency 하한. profile.callProbability 와 함께 본다. */
    voiceUrgencyFloor: DEV_DEFAULT(0.8),
    videoUrgencyFloor: DEV_DEFAULT(0.9),
  },

  adultVerification: {
    /** 명세서 7.1 예외: 인증 실패 시 재시도 대기 시간. */
    retryAfterHours: 24,
    /** 성인 기준 연령 (만). 인증 Provider 확정 후 그쪽 판정을 따른다. */
    minimumAge: DEV_DEFAULT(19),
  },

  subscription: {
    /** 결제 기간(일). 실제 PG 의 주기를 따르게 되며, Mock 은 이 값을 쓴다. */
    periodDays: DEV_DEFAULT(30),
    /** 2026-09-15 사용자 확정. 가격 표시가 판매 활성화를 의미하지 않는다. */
    priceLabel: '9,900원',
    priceKRW: 9900,
  },

  retention: {
    /** 삭제 확정된 역할극을 복구 가능하게 보관하는 기간(일). 법적 정책 확정 전 임시값. */
    deletedSessionDays: DEV_DEFAULT(30),
    /** 계정 삭제 후 운영 검토용 최소 보존(일). 명세서 12장: 세부 기간은 초기 범위 밖 → TBD. */
    deletedAccountDays: DEV_DEFAULT(30),
  },

  context: {
    /** ContextBuilder 가 조립할 수 있는 최대 토큰(근사). 초과 시 우선순위 낮은 항목부터 제외. */
    /** 9/26: 캐릭터챗 답이 장면 하나(500~1300자)로 길어져 8000 이면 긴 말투 예시와 함께 최근 대화가 반으로 잘렸다. dialogue 모델 맥락은 131072. */
    /**
     * 11/10 긴 맥락 기준(크랙 대비, docs/LONG_CONTEXT_STANDARD.md): 단위는 글자(UTF-16) — 공급자 입력 상한 검사(generationInputCeiling)와 같은 셈이다.
     * 예전 12000(글자/2.2)은 실제로는 바이트 셈의 입력 상한(64000 바이트 ≈ 2만 1천 자)에 먼저 걸렸다. 64000(요금 견적의 입력 상한)에서 사용자 입력(2000)·응답 스키마·반복 방지 지시·재작성 여유분을 뺀 값.
     */
    maxTokens: DEV_DEFAULT(46000),
    /** 최근 대화 원문 12개(6턴, 캐시 닻까지 최대 약 10턴) — 요약(5턴째 처음, 이후 6턴마다)이 창에서 빠지는 대화를 늘 덮는다.
     *  12/8 사용자: "베이비챗처럼" — 30개(15턴) → 12개, 모든 모델. 원가를 줄이고 요약(2,000자)으로 보완. */
    recentMessageCount: DEV_DEFAULT(12),
    relevantMemoryCount: DEV_DEFAULT(16),
  },

  /**
   * 대화 등급. MIRO 와 ECHO 는 **같은 모델**을 쓴다 — 다른 건 한 턴에 얼마나 들이느냐다.
   * 사용량을 더 쓰는 대신 맥락을 더 넣고, 더 길게 답하고, 보조 분석을 더 돌린다.
   * 배수는 원가 측정 후 확정한다.
   */
  chatTier: {
    /** 짧게(11/10 5단계) — 약 600자. */
    short: {
      contextScale: DEV_DEFAULT(1),
      maxOutputTokens: DEV_DEFAULT(4096),   // 11/11 베이비챗 분량에 맞춰 3072 → 4096
      replyLength: 'short' as const,
      auxiliary: 'planned' as const,
    },
    miro: {
      contextScale: DEV_DEFAULT(1),
      /**
       * 캐릭터챗 한 응답은 장면 하나(500~900자, 긴장된 장면 1300자)다 (2026-09-26). JSON 과 기억 후보까지 이 안에 들어야 하고,
       * 잘리면 JSON 이 깨져 턴 전체가 실패한다. 운영 dialogue 모델(gemini-flash)의 상한도 2048 이다.
       */
      // 11/10 사용자: 기본 분량을 베이비챗(1.25x)·크랙 평균(약 1,000자)으로 — 본문만 3배라 JSON 까지 2048 을 넘는다(실측 330자 답이 ~1000 토큰).
      maxOutputTokens: DEV_DEFAULT(6144),   // 11/11 베이비챗 한 턴(약 1,500~2,500자)에 맞춰 4096 → 6144
      /** 캐릭터챗 한 응답의 길이 — scene: 장면 하나(약 1,000자, 11/10). */
      replyLength: 'scene' as const,
      /** 보조 분석(기억 추출·의미 이벤트)을 규칙이 요구할 때만 돌린다. */
      auxiliary: 'planned' as const,
    },
    /** 조금 길게(11/10 5단계) — 기본과 길게 사이, 약 1,400자. */
    plus: {
      contextScale: DEV_DEFAULT(2),
      maxOutputTokens: DEV_DEFAULT(7168),   // 11/11 5120 → 7168
      replyLength: 'plus' as const,
      auxiliary: 'always' as const,
    },
    echo: {
      /** 최근 대화·기억을 이 배수만큼 더 넣는다. maxTokens 예산 안에서만 늘어난다. */
      contextScale: DEV_DEFAULT(2),
      /**
       * 더 길게 답한다. 실제 상한은 모델의 maxOutputTokens 로 한 번 더 잘리므로,
       * 이 값을 올리려면 MIRO_MODEL_REGISTRY 의 해당 모델도 같이 올려야 한다.
       */
      // 11/14 사용자: '길게'가 '조금 길게'(7168)보다 상한이 낮아 더 싸던 순서를 바로잡음 — 조금 길게(7168) < 길게(7680) < 아주 길게(8192).
      maxOutputTokens: DEV_DEFAULT(7680),
      /**
       * long:더 긴 장면(900~1500자, 2026-09-26). 상한만 올리면 모델은 지시대로 500~900자에 멈춘다 — 길이는 지시가 정한다.
       * 긴 장면은 JSON 까지 2048 토큰을 넘을 수 있어 MIRO_MODEL_REGISTRY 의 dialogue 모델 상한도 4096 이어야 한다.
       */
      replyLength: 'long' as const,
      /** 기억·관계 보조 분석을 매 턴 돌린다. */
      auxiliary: 'always' as const,
    },
    /**
     * 아주 긴 대화(10/28) — 장면 하나를 1600~2600자로. 상한 8192 는 레지스트리 모델 상한(지금 4096)에 한 번 더 잘린다 —
     * 4096 안에서도 JSON 까지 들어가게 분량을 잡았다. 더 길게 하려면 MIRO_MODEL_REGISTRY 의 maxOutputTokens 를 올린다.
     */
    saga: {
      contextScale: DEV_DEFAULT(2),
      maxOutputTokens: DEV_DEFAULT(8192),
      replyLength: 'saga' as const,
      auxiliary: 'always' as const,
    },
  },

  generation: {
    /** Structured Output 검증 실패 시 재시도 횟수. 무한 재시도 금지. */
    maxRetries: 1,
  },
} as const
export * from './features'

export * from './ai-policy'
export * from './recharge-policy'
export * from './token-pricing'
export * from './bank-transfer'
export * from './runtime'
export * from './character-agency'
export * from './voice-delivery'
export * from './photo-tags'
