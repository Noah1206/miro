/**
 * 기능 플래그 — Alpha 와 Production 은 같은 엔진을 쓰고, 켜는 기능과 한도만 다르다.
 * MIRO_MODE=alpha 면 돈 드는 기능(이미지·통화·Live Scene)을 끄고, 관계·기억·사건·리얼리티는 그대로 켠다.
 * 개별 플래그는 MIRO_FEATURE_<NAME>=1|0 으로 덮어쓸 수 있다.
 */
import { productionRuntime } from './runtime'

export type FeatureName =
  | 'imageGeneration' | 'voiceCall' | 'videoCall' | 'liveScene'
  /** 캐릭터 TTS는 학습·실음성 검증 후 다시 연다. 리얼리티 문자 기능과 별개다. */
  | 'characterVoice'
  /** 통화의 실시간 음성 전송(Gemini Live). 꺼져 있으면 통화는 문자 통화로 진행된다 — 2026-09-29 운영은 문자 통화만 연다. */
  | 'voiceCallAudio'
  | 'relationshipEngine' | 'memoryEngine' | 'eventEngine' | 'realityMessage'
  /** 리얼리티 메시지를 크론을 기다리지 않고 턴 직후 바로 보낸다 (알파의 즉시 후속 메시지). */
  | 'inlineReality'
  /** 의미 이벤트 분류에 LLM 을 보조로 매 턴 쓴다 (비용 발생). 규칙 분류는 항상 켜져 있다. */
  | 'llmSemanticAnalysis'
  /** 최근 대화를 주기적으로 요약해 단기 기억으로 남긴다 (비용 발생). */
  | 'memorySummaries' | 'memoryExtraction'
  /** 미로 캐릭터의 '자기 삶' — 대화가 없는 동안 생활 리듬대로 하루를 살고 그 일을 기억한다(자율성 live 세션만, 비용 발생, 2026-10-02). */
  | 'characterLife'
  | 'messengerPhotos'
  /** 오리지널 스토리 연락석의 외부 푸시(10/15). 수신 동의·휴식 시간·인물별 허용을 발송 직전 다시 확인한다. */
  | 'storyPush'
  /** Experimental inline source ledger. Kept off until false rejections are resolved. */
  | 'strictConversationReview'
  /** 대화 화면 턴에서 계획을 기다리지 않고 대사를 먼저 시작한다(10/17 속도). 기준표 통과 전까지 끔. */
  | 'speakFirst'

export type Mode = 'alpha' | 'production'

const PRESET: Record<Mode, Record<FeatureName, boolean>> = {
  alpha: {
    characterVoice: false,
    messengerPhotos: true, strictConversationReview: false, speakFirst: false,
    imageGeneration: false, voiceCall: false, videoCall: false, liveScene: false, voiceCallAudio: false,
    relationshipEngine: true, memoryEngine: true, eventEngine: true, realityMessage: true,
    inlineReality: true, llmSemanticAnalysis: false, memorySummaries: true, memoryExtraction: true, characterLife: true, storyPush: true,
  },
  production: {
    characterVoice: false,
    messengerPhotos: true, strictConversationReview: false, speakFirst: false,
    imageGeneration: true, voiceCall: true, videoCall: true, liveScene: true, voiceCallAudio: true,
    relationshipEngine: true, memoryEngine: true, eventEngine: true, realityMessage: true,
    // 2026-09-24: 관계가 표현 규칙에만 걸려 움직이지 않았다 — AI 분류를 매 턴 붙인다(턴 원가 약 +10%).
    inlineReality: false, llmSemanticAnalysis: true, memorySummaries: true, memoryExtraction: true, characterLife: true, storyPush: true,
  },
}

/** 음성 서버가 멈춰 있어 음성을 '곧 열림' 으로 보여 주는 동안(운영 env MIRO_VOICE_PAUSED=1). 다시 열 때는 이 값을 지우고 재배포. */
export const voicePaused = (): boolean => process.env.MIRO_VOICE_PAUSED === '1'

/**
 * 12/27 사용자: 음성 무료 시간 — 운영 env MIRO_VOICE_FREE="시작,끝"(ISO 시각, 예 2026-12-27T23:00:00+09:00,2026-12-28T01:00:00+09:00).
 * 끝나기 전이면 그 시간대를 돌려준다(open = 지금 무료). 시작 전에는 홈 공지만 뜨고, 끝나면 저절로 평소대로(베타 차감) — 값은 지우지 않아도 된다.
 * 값이 없거나 틀리면 null(무료 없음).
 */
export const voiceFreeWindow = (now = Date.now()): { from: number; until: number; open: boolean } | null => {
  const [from = NaN, until = NaN] = (process.env.MIRO_VOICE_FREE ?? '').split(',').map(s => Date.parse(s.trim()))
  return from < until && now < until ? { from, until, open: now >= from } : null
}
export const voiceFreeNow = (now = Date.now()): boolean => !!voiceFreeWindow(now)?.open
/** 무료 시간 15분 전부터 끝까지 — 이동안 음성 서버를 켜 둔다(lib/speech/keep-on). */
export const voiceKeepOn = (now = Date.now()): boolean => { const w = voiceFreeWindow(now); return !!w && now >= w.from - 15 * 60_000 }

export function currentMode(): Mode {
  return process.env.MIRO_MODE === 'alpha' ? 'alpha' : 'production'
}

export function feature(name: FeatureName): boolean {
  // Media transports are not production-verified yet. A production env override must not expose them.
  // 2026-10-01 베타: 전화(voiceCall)도 운영에서 닫는다 — 사용자 화면에서 전화·영상통화를 아예 없앴다(사용자 요청, 9/29 문자 통화 공개를 되돌림).
  // 캐릭터가 걸려던 전화는 문자로 간다(deliverableChannel). 다시 열 때는 이 목록에서 'voiceCall' 을 뺀다.
  if (productionRuntime() && ['voiceCall', 'voiceCallAudio', 'videoCall', 'liveScene'].includes(name)) return false
  if (productionRuntime() && name==='imageGeneration' && process.env.MIRO_SCENE_IMAGES_ENABLED!=='1') return false
  // 11/12 음성 서버(Modal)가 멈춘 동안 — 음성에 관한 화면·요청을 한 곳에서 끈다. 화면은 '곧 열림' 으로 알린다(voicePaused).
  if (name === 'characterVoice' && voicePaused()) return false
  const override = process.env[`MIRO_FEATURE_${name.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`]?.trim()
  if (override === '1') return true
  if (override === '0') return false
  return PRESET[currentMode()][name]
}

/**
 * 12/21 목소리 고르기(만들기 목소리 탭·견본 듣기)는 음성 재생이 멈춘 동안(voicePaused)에도 된다 — 견본은 서버 디스크의 파일이라 음성 서버를 부르지 않는다.
 * 재생·합성은 그대로 feature('characterVoice') 를 본다(멈춘 동안 꺼짐).
 */
export function voicePickEnabled(): boolean {
  const override = process.env.MIRO_FEATURE_CHARACTER_VOICE?.trim()
  return override === '1' || (override !== '0' && PRESET[currentMode()].characterVoice)
}

/**
 * 통화 허용. voiceCall 플래그가 켜져 있으면 누구나 걸 수 있고, 꺼져 있으면 MIRO_VOICE_CALL_USERS(쉼표 구분 사용자 ID)에
 * 적힌 계정만 건다. 단 운영 베타(2026-10-01~)는 테스터도 막는다 — 사용자 눈에 전화가 아예 없게. 테스터 목록은 운영 밖(로컬·미리보기)에서만 쓴다.
 */
export function voiceCallAllowed(userId: string | null | undefined): boolean {
  if (feature('voiceCall')) return true
  if (productionRuntime()) return false
  return !!userId && voiceCallTesters().includes(userId)
}
/**
 * 캐릭터 유형(10/19): text=대화만, voice=몰입 모드(음성), video=몰입 모드(음성+영상). contact_profiles.presentation.media 에 저장한다.
 * 몰입 모드는 채팅방을 목소리로 듣고 말로 이어 가는 모드다 — 전화·영상통화가 아니다(10/19 저녁 정정). 통화 문은 여전히 전역 플래그만 연다.
 */
export type CharacterMedia = 'text' | 'voice' | 'video'
export const CHARACTER_MEDIA: readonly CharacterMedia[] = ['text', 'voice', 'video']
/** 통화 허용 — 플래그 그대로다. media 는 몰입 모드 등급이라 통화를 열지 않는다(한때 열었던 것을 되돌림, 10/19). */
export function callAllowedFor(userId: string | null | undefined, _media: CharacterMedia | null | undefined, channel: 'voice' | 'video'): boolean {
  return channel === 'video' ? feature('videoCall') : voiceCallAllowed(userId)
}
export function voiceCallTesters(): string[] {
  return (process.env.MIRO_VOICE_CALL_USERS ?? '').split(',').map((id) => id.trim()).filter(Boolean)
}

export function features(): Record<FeatureName, boolean> {
  const out = {} as Record<FeatureName, boolean>
  for (const k of Object.keys(PRESET.production) as FeatureName[]) out[k] = feature(k)
  return out
}
