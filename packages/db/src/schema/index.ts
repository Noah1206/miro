import { sql } from 'drizzle-orm'
import {
  customType, bigint, bigserial, boolean, date, index, integer, jsonb, numeric, pgTable, primaryKey, real, text, timestamp, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core'
import type { BaseFace, BodyProfile, HairProfile, CharacterCore, CharacterStat, CharacterEnding, CastProfile, AuthoredDocument, CompiledCharacter, AgencyState, AgencyDecision, ContactBoundary, NarrativeCalendar, UserPersona } from '@miro/domain'

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** 소셜 제공자가 이메일을 주지 않을 수 있다 (카카오·네이버 선택 동의). 있으면 계정 연결 키로 쓴다. */
  email: text('email').unique(),
  displayName: text('display_name'),
  /** 프로필 사진 공개 URL('나' 화면 편집, 2026-09-30). 없으면 MIRO 마크. */
  avatarUrl: text('avatar_url'),
  /** 11/20 크리에이터 페이지 소개글(본인만 고친다, 최대 300자). */
  creatorBio: text('creator_bio').notNull().default(''),
  allowTraining: boolean('allow_training').notNull().default(false),
  allowEvaluation: boolean('allow_evaluation').notNull().default(false),
  aiConsentVersion: text('ai_consent_version'),
  aiConsentAt: timestamp('ai_consent_at', { withTimezone: true }),
  /** 로그인 없이 시작한 체험 계정(Closed Alpha). 이메일이 없고, 나중에 소셜 로그인으로 이어붙일 수 있다. */
  isGuest: boolean('is_guest').notNull().default(false),

  /** Free/Pro 자격. 결제(Phase 13) 이전에는 dev 토글/Admin 이 이 값을 쓴다. */
  plan: text('plan', { enum: ['free', 'pro'] }).notNull().default('free'),

  adultVerifiedAt: timestamp('adult_verified_at', { withTimezone: true }),
  adultVerifyFailedAt: timestamp('adult_verify_failed_at', { withTimezone: true }),
  /** 본인인증 DI 의 해시('sha256:'+hex, 10/6). 한 사람(DI)은 한 계정만 성인 인증 — 계정을 지우면 비운다. */
  adultVerifyDi: text('adult_verify_di').unique(),
  /** 11/20 가입 때 '만 14세 미만'을 고른 회원 — 보호자 본인인증(guardianConsentAt)을 마쳐야 서비스를 쓴다. */
  under14: boolean('under14').notNull().default(false),
  guardianConsentAt: timestamp('guardian_consent_at', { withTimezone: true }),
  /** 동의한 보호자 DI 의 해시('sha256:'+hex). 같은 보호자가 여러 자녀에게 동의할 수 있어 고유하지 않다. */
  guardianConsentDi: text('guardian_consent_di'),
  /** 성인 콘텐츠 사용 정책 동의. 인증과 별개로 요구된다 (명세서 정책 2). */
  maturePolicyAgreedAt: timestamp('mature_policy_agreed_at', { withTimezone: true }),
  /** 첫 로그인 온보딩에서 받는다(선택). 'YYYY-MM-DD'. */
  birthDate: date('birth_date'),
  /** 좋아하는 관계 취향(온보딩). 추천에 쓰기 전까지는 저장만 한다. */
  tastes: text('tastes').array().$type<Array<'bl' | 'hl' | 'gl'>>().notNull().default(sql`'{}'`),

  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 계정 삭제 후 동일 계정 로그인 및 보관함 접근 차단 (명세서 12.1). */
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
})

/**
 * 사용자 페르소나 — 채팅을 처음 진행할 때 만드는 사용자의 자기 설정(2026-09-29 결정). 캐릭터가 부를 이름과 소개.
 * 사용자당 하나. 계정 삭제 때 지운다(users 는 표시만 하는 삭제라 cascade 가 돌지 않는다).
 */
export const userPersonas = pgTable('user_personas', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  gender: text('gender', { enum: ['female', 'male'] }),
  description: text('description'),
  // 11/21 나이(비워도 됨)
  age: text('age'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(),
  providerAccountId: text('provider_account_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  providerIdx: index('accounts_provider_idx').on(t.provider, t.providerAccountId),
}))

export const authSessions = pgTable('auth_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (t) => ({ userIdx: index('auth_sessions_user_idx').on(t.userId) }))

export const termsConsents = pgTable('terms_consents', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  termsVersion: text('terms_version').notNull(),
  privacyVersion: text('privacy_version').notNull(),
  /** 개인정보 국외 이전 별도 동의(처리방침 버전, 10/5). null 이면 아직 따로 동의하지 않은 회원 — /onboarding/transfer 로 보낸다. */
  transferVersion: text('transfer_version'),
  agreedAt: timestamp('agreed_at', { withTimezone: true }).notNull().defaultNow(),
})

/** 알림·통화·야간 연락 설정. Reality Activation 이 발송 전 반드시 참조한다. */
export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  /**
   * pushEnabled 는 외부 알림 발송 직전에 읽는다. 사용자가 대화에서 요청한 연락 경계는 세션에 별도로 저장한다.
   * 나머지 통화·야간 설정은 기존 경로에서 아직 사용하지 않는다.
   */
  pushEnabled: boolean('push_enabled').notNull().default(true),
  voiceCallEnabled: boolean('voice_call_enabled').notNull().default(true),
  videoCallEnabled: boolean('video_call_enabled').notNull().default(true),
  quietHoursEnabled: boolean('quiet_hours_enabled').notNull().default(true),
  quietHoursStart: text('quiet_hours_start').notNull().default('23:00'),
  quietHoursEnd: text('quiet_hours_end').notNull().default('08:00'),
  /** 캐릭터의 활동 시간은 사용자 현지 시각 기준이다. 대화방에서 알림을 구독할 때 기기 시간대로 맞춘다. */
  timeZone: text('time_zone').notNull().default('Asia/Seoul'),
  /** 기기 권한은 명시적 동의 후에만 사용한다 (명세서 7.1). 동의 시각을 남긴다. */
  cameraConsentAt: timestamp('camera_consent_at', { withTimezone: true }),
  micConsentAt: timestamp('mic_consent_at', { withTimezone: true }),
  imageUploadConsentAt: timestamp('image_upload_consent_at', { withTimezone: true }),
  /** 선택 동의(온보딩): 광고성 정보 수신, 야간(21시~다음날 8시) 광고성 알림 수신. null = 동의 안 함. */
  marketingConsentAt: timestamp('marketing_consent_at', { withTimezone: true }),
  nightMarketingConsentAt: timestamp('night_marketing_consent_at', { withTimezone: true }),
  /** 홈에서 고른 일반/언베일. 인증·정책 동의는 users의 영구 기록을 매번 다시 검사한다. */
  unveilEnabled: boolean('unveil_enabled').notNull().default(false),
  /** 12/7 언베일 수위(은은하게/직접적/아주 노골적), 기본 max. */
  unveilLevel: text('unveil_level', { enum: ['soft', 'direct', 'max'] }).notNull().default('max'),
  /** 앱 화면과 캐릭터의 말이 따르는 언어(domain LANGUAGES). */
  language: text('language', { enum: ['ko', 'en', 'ja', 'zh'] }).notNull().default('ko'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Web Push 구독. 기기마다 하나이며 endpoint 로 식별한다. */
export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 발송 실패(410 등) 시 기록. 반복 실패 구독은 정리 대상. */
  failedAt: timestamp('failed_at', { withTimezone: true }),
  /** 11/10 같은 기기 표시(알림 서비스 + 기기 종류) — 새 구독이 오면 같은 기기의 옛 구독을 멈춰 알림이 두 번 오지 않게 한다. */
  device: text('device'),
}, (t) => ({ userIdx: index('push_subscriptions_user_idx').on(t.userId) }))

/**
 * 공식 보이스 라이브러리. 운영자가 녹음을 등록하고 미리 듣기로 승인한 목소리만 들어온다
 * (등록·미리 듣기는 tooling/voice — 운영자 PC 에서 로컬 Chatterbox 로 하고, 여기엔 승인된 결과만 온다).
 * 캐릭터는 id(미로 내부 ID)만 참조한다. 엔진 쪽 목소리 파일은 저장소·화면 어디에도 올리지 않는다 — 화면에는 이름만 간다.
 * 10/31부터 회원도 직접 읽은 녹음으로 목소리를 만든다(ownerId, apps/web/lib/voice.ts). ownerId 가 null 이면 공식 목소리.
 */
export const officialVoices = pgTable('official_voices', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  provider: text('provider', { enum: ['chatterbox', 'gpt-sovits', 'drama3'] }).notNull(),
  /** 만든 회원. null = 운영자가 등록한 공식 목소리(모두가 고를 수 있다). */
  ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
  /** 회원 목소리를 다른 회원도 캐릭터에 고를 수 있는지(만든 사람의 선택 동의). */
  shared: boolean('shared').notNull().default(false),
  /** 언베일 대화방에서도 이 목소리로 읽는지(만든 사람의 선택 동의). 공식 목소리는 true. */
  adultAllowed: boolean('adult_allowed').notNull().default(true),
  /** 목소리 프로필 사진(공개 URL). 없으면 화면이 이름 첫 글자 + 색으로 그린다. */
  imageUrl: text('image_url'),
  /** 엔진이 만든 목소리 파일의 sha256 — chatterbox 는 Conditionals, gpt-sovits 는 sovits.pth(없으면 ref.wav)이자 음성 서버의 목소리 폴더 이름. 대사를 읽을 때 이 파일만 쓰고 녹음은 다시 읽지 않는다. */
  providerVoiceId: text('provider_voice_id').notNull().unique(),
  /** pending 은 녹음만 올리고 미리 듣기·등록 전. retired 는 더 고를 수 없고, 이미 고른 캐릭터도 목소리 없이 글로만 보인다. */
  status: text('status', { enum: ['pending', 'active', 'retired'] }).notNull(),
  /** 등록에 쓴 원본 녹음 — 운영자 PC 의 경로와 해시. 파일 자체는 저장소·화면 어디에도 올리지 않는다. */
  samples: jsonb('samples').$type<Array<{ path: string; sha256: string; durationSec: number }>>().notNull(),
  /** 복제·서비스 사용 권한 확인 기록. */
  rights: jsonb('rights').$type<Record<string, unknown>>().notNull(),
  /** 누가 언제 어떤 미리 듣기(엔진·모델 리비전 포함)를 듣고 승인했는지. */
  approval: jsonb('approval').$type<Record<string, unknown>>().notNull(),
  activatedAt: timestamp('activated_at', { withTimezone: true }).notNull().defaultNow(),
  retiredAt: timestamp('retired_at', { withTimezone: true }),
}).enableRLS()

/** 유튜브 링크 → 데이터셋 → 파인튜닝 → official_voices 등록을 맥북 워커(tooling/voice/worker.ts)가 돌리는 작업(10/20). 관리자 콘솔 /voices 가 만든다. */
export const voiceJobs = pgTable('voice_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** 끝나면 official_voices.id 가 되는 값(소문자·숫자·하이픈). */
  voiceId: text('voice_id').notNull().unique(),
  label: text('label').notNull(),
  sourceUrls: jsonb('source_urls').$type<string[]>().notNull(),
  rights: jsonb('rights').$type<{ basis: string; holder: string; evidence: string }>().notNull().default({ basis: 'unverified', holder: '', evidence: '' }),
  requestedBy: text('requested_by').notNull(),
  status: text('status', { enum: ['queued', 'running', 'done', 'failed'] }).notNull().default('queued'),
  stage: text('stage').notNull().default(''),
  log: text('log').notNull().default(''),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp('started_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}).enableRLS()

/**
 * Character Core — 안정적으로 유지되는 정체성.
 * Dynamic State(감정/관계/세계 위치)는 여기 저장하지 않는다.
 */
export const characters = pgTable('characters', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** null = 공식 캐릭터 (토마스/강태윤/히사시) */
  ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
  isOfficial: boolean('is_official').notNull().default(false),

  /** 공식 캐릭터 식별용 안정 키. 재시드 시 중복 생성을 막는다. */
  slug: text('slug').unique(),

  name: text('name').notNull(),
  /** 자유 텍스트 — 숫자만이 아니라 '추정불가', '1000' 같은 값도 그대로 담는다. */
  age: text('age'),
  nationality: text('nationality'),
  occupation: text('occupation'),
  mbti: text('mbti'),

  personality: text('personality').notNull(),
  /**
   * 비공개 설정(2026-10-04) — 속마음·숨긴 사정·행동 규칙처럼 대화로만 드러나야 하는 것. 프롬프트와 성격표에만 실리고
   * 상세 화면에는 절대 보이지 않는다(personality 는 공개 소개다). 공식 캐릭터는 시드가, 제작자는 편집기가 채운다.
   */
  secret: text('secret'),
  values: text('values'),
  speechStyle: text('speech_style'),
  userNickname: text('user_nickname'),
  hobbies: jsonb('hobbies').$type<string[]>().notNull().default([]),
  dislikes: jsonb('dislikes').$type<string[]>().notNull().default([]),

  /** 0-100. 같은 사용자 행동에도 캐릭터마다 다른 반응을 만드는 성향값. */
  jealousy: integer('jealousy').notNull().default(50),
  initiative: integer('initiative').notNull().default(50),
  emotionalExpression: integer('emotional_expression').notNull().default(50),

  socialPosition: text('social_position'),
  startingContext: text('starting_context'),

  /** 카드/상세 화면 표시용. 긴 설정집을 강제하지 않는다 (명세서 2.1). */
  role: text('role'),
  /** 카드에 얹는 한 줄. 캐릭터가 직접 하는 말이다 — 서술문인 startingContext 와 다르다. */
  tagline: text('tagline'),
  /**
   * 상세의 '상황 예시' — 이 캐릭터와의 대화가 어떤 느낌인지 보여주는 짧은 주고받음.
   * purpose가 없는 기존 항목은 소개용. purpose='intro' 항목은 새 세션에만 첫 메시지로 복사한다.
   */
  sampleDialogue: jsonb('sample_dialogue').$type<Array<{ role: 'character' | 'user' | 'narrator'; text: string; purpose?: 'intro'; image?: string; scene?: string; context?: string; time?: string; location?: string; status?: string }>>().notNull().default([]),
  /** 로어북 — 유저 입력에 키워드가 뜨면 그 항목만 프롬프트에 실린다. */
  lore: jsonb('lore').$type<Array<{ keywords: string[]; content: string; name?: string; scene?: string }>>().notNull().default([]),
  /** 11/12 한 턴에 싣는 설정집 항목 수(1~20). */
  loreLimit: integer('lore_limit').notNull().default(6),
  /** 상황별 사진(10/28) — 대화 중 키워드가 나오면 그 사진을 채팅에 한 번 띄운다. */
  /** 만든 사람이 정한 사진 장면(11/3) — 채팅 사진 시트의 기본 장면 뒤에 붙는다. 설명은 한국어, 그릴 때 태그로 바뀐다. */
  photoScenes: jsonb('photo_scenes').$type<Array<{ label: string; description: string; unveil?: true; couple?: true }>>().notNull().default([]),
  /** 만든 사람이 준비한 페르소나(11/3) — 대화 시작 화면에서 사용자가 골라 쓴다. */
  presetPersonas: jsonb('preset_personas').$type<Array<{ name: string; gender: 'female' | 'male' | null; description: string | null }>>().notNull().default([]),
  /** 페르소나 작성 안내(11/4) — 첫 대화 전 세계관 카드의 '이 세계에서의 나' 칸 안내문. 비우면 기본 문구. */
  personaGuide: text('persona_guide').notNull().default(''),
  /** 첫 대화 전 페르소나 필수(11/6) — 만든 사람이 정한다. 꺼져 있으면 세계관 카드 없이 바로 시작. */
  personaRequired: boolean('persona_required').notNull().default(false),
  /** 상태창 형식(11/10, 크랙 INFO 블록) — 매 답변 끝에 AI 가 이 틀을 채워 붙인다. 비우면 상태창 없음. */
  statusFormat: text('status_format').notNull().default(''),
  /** 스탯(11/10) — 대화방마다 값이 움직이는 수치 최대 7개. AI 가 매 턴 새 값을 내고 서버가 범위로 자른다. */
  stats: jsonb('stats').$type<CharacterStat[]>().notNull().default([]),
  /** 11/13 성적 설정 — 좋아함·싫어함·처음 허용선·잘 넘어가는 계기·끝난 뒤 반응. 언베일 방의 AI 지시문에만 싣고 화면엔 안 보인다. */
  intimacy: text('intimacy').notNull().default(''),
  /** 플레이 가이드(11/10, 크랙) — 첫 화면에 사용자에게만 보이는 안내. AI 에는 보내지 않는다. */
  playGuide: text('play_guide').notNull().default(''),
  /** 추천 첫 답변(11/10, 크랙) — 첫 턴에 입력창 위에 미리 띄우는 사용자 쪽 대사 최대 3개. *별표* 는 행동. */
  firstReplies: jsonb('first_replies').$type<string[]>().notNull().default([]),
  /** 엔딩(11/10, 크랙 엔딩 설정) — 이름·등급·최소 턴·조건·에필로그·힌트. 조건이 충족되면 AI 가 결말 표식을 남긴다. */
  endings: jsonb('endings').$type<CharacterEnding[]>().notNull().default([]),
  /** 언베일 썸네일(11/4) — 대표 사진 노출이 커서, 언베일을 안 켠 사람의 홈·상세에선 흐리게 + 언베일 표시. */
  coverUnveil: boolean('cover_unveil').notNull().default(false),
  /** 여러 인물 카드의 히로인별 목소리(11/4) — { 히로인 이름: official_voices.id }. 같은 목소리 공유 가능. 없는 히로인은 voiceId. */
  ensembleVoices: jsonb('ensemble_voices').$type<Record<string, string>>().notNull().default({}),
  /** 11/10 다인 작품 인물별 프로필 사진 { 이름: 사진 URL } — 대화방 말풍선 아바타. 없으면 작품 사진 순서로 대신한다. */
  ensemblePhotos: jsonb('ensemble_photos').$type<Record<string, string>>().notNull().default({}),
  /** 11/11 다인 작품 인물별 설정(만들기에서 주인공 아래로 추가한 캐릭터) — AI 지시문의 '함께 나오는 인물'. 이름은 ensemble_voices 키와 같다. */
  ensembleCast: jsonb('ensemble_cast').$type<CastProfile[]>().notNull().default([]),
  /** 11/19 상황별 BGM — 만든 사람이 곡마다 상황을 적어 두면 대화가 그 상황일 때 채팅방에서 반복 재생(lib/bgm). 상황이 빈 곡은 기본 곡. */
  bgm: jsonb('bgm').$type<Array<{ url: string; situation: string; name?: string }>>().notNull().default([]),
  situationImages: jsonb('situation_images').$type<Array<{ keywords: string[]; image: string; situation?: string; adult?: true; tags?: string[]; outfit?: 'dressed' | 'bare' }>>().notNull().default([]),
  /** 권장 대화 설정(10/28, 분류·설정 탭) — 새 채팅을 열 때 처음 골라져 있는 모델·출력량. 사용자는 채팅방에서 바꿀 수 있다. */
  /** 이용 대상(10/28) — true 면 언베일(성인 인증·켬)을 연 사람에게만 보인다. */
  adultOnly: boolean('adult_only').notNull().default(false),
  recommendedChat: jsonb('recommended_chat').$type<{ model: string; length: 'short' | 'scene' | 'plus' | 'long' | 'saga'; thinking?: 'medium' | 'high' | 'xhigh' | 'max' }>(),
  /** 명령어(10/19) — 채팅에서 `/이름` 으로 부르는 한 턴 지시의 복사본. 라이브러리(command_book)에서 골랐거나 제작자가 적은 것. */
  commands: jsonb('commands').$type<Array<{ name: string; hint: string; prompt: string; sourceId?: string }>>().notNull().default([]),
  relationshipKeywords: jsonb('relationship_keywords').$type<string[]>().notNull().default([]),
  /** 대표 사진(첫 번째)과 추가 사진. Supabase Storage 의 공개 URL. */
  images: jsonb('images').$type<string[]>().notNull().default([]),
  accentA: text('accent_a'),
  accentB: text('accent_b'),

  /**
   * 시작 관계. 캐릭터마다 다른 출발점을 갖는다 (태윤=professional, 히사시=보호성향 높음).
   * 세션 생성 시 relationships 행의 초기값으로 복사된다.
   */
  initialRelationship: jsonb('initial_relationship')
    .$type<Record<string, number | string>>().notNull().default({}),

  /**
   * 관계 성격표(domain/relationship/profile) — 사건 반응·단계·기분 표현·화해·먼저 연락이 캐릭터마다 다르다.
   * 저장 때 AI 가 만들고(sourceHash 로 설정 변경을 안다) 작성자가 편집기에서 고친다. null 이면 기본 규칙.
   */
  relationshipProfile: jsonb('relationship_profile').$type<Record<string, unknown>>(),

  /** 시작 시각 표현. 세션의 최초 world_state 에 복사된다. */
  startingTime: text('starting_time').notNull().default('저녁'),

  /** Quick Create 초안 자동 임시저장 (명세서 2.2 예외). */
  isDraft: boolean('is_draft').notNull().default(false),
  /** 다른 사람에게 보이는가. 공식이 아닌 캐릭터는 이 값이 켜져야 홈·검색·상세에 노출된다. 초안은 절대 공개되지 않는다. */
  isPublic: boolean('is_public').notNull().default(false),
  /** 11/18 링크 공개 — 공개가 꺼져 있어도 링크를 아는 사람은 상세를 보고 대화를 시작할 수 있다. 홈·검색 목록에는 안 뜬다(목록은 isPublic 만 본다). */
  linkShared: boolean('link_shared').notNull().default(false),

  /**
   * 경험 유형. `chat` 은 홈의 일반 캐릭터챗 — 말투·기억·관계는 이어지지만 먼저 연락하지 않는다.
   * `reality` 는 미로 전용 — 대화·관계·시간을 근거로 선연락과 사진·통화가 열린다.
   *
   * 유형은 캐릭터 한 곳에서만 정한다. 세션은 characterId 를 따라가고, 폼·URL 로는 바꿀 수 없다.
   * isOfficial(제작 주체)이나 contact_profiles.enabled(연락 스위치)로 대신하지 않는다 —
   * 둘 다 기본값이 기존 캐릭터를 잘못 편입시킨다. 지정은 운영 콘솔에서만 한다.
   */
  /** 앱은 미로(reality) 캐릭터만 만든다(2026-09-29). chat 은 옛 캐릭터용으로만 남는다. */
  experienceType: text('experience_type', { enum: ['chat', 'reality'] }).notNull().default('reality'),
  /** 홈 남성향/여성향 고르기(10/20). 기본 여성향(BL). */
  audience: text('audience', { enum: ['female', 'male'] }).notNull().default('female'),

  /** 공식 보이스(미로 내부 ID). null 이면 기본 목소리. 제작자는 공식 보이스 중에서만 고른다. */
  voiceId: text('voice_id').references(() => officialVoices.id, { onDelete: 'set null' }),

  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  ownerIdx: index('characters_owner_idx').on(t.ownerId),
  officialIdx: index('characters_official_idx').on(t.isOfficial),
  publicIdx: index('characters_public_idx').on(t.isPublic),
  experienceIdx: index('characters_experience_idx').on(t.experienceType),
  visibleRecentIdx: index('characters_visible_recent_idx').on(t.createdAt.desc(), t.id.desc())
    .where(sql`${t.deletedAt} IS NULL AND ${t.isDraft} = false`),
}))

/**
 * Visual Identity — Profile / AI Photo / Dynamic Scene / Live Scene / Video Call
 * 전부가 동일한 이 레코드를 기준으로 삼는다. 기능마다 다른 외형을 만들지 않는다.
 */
export const characterVisualIdentities = pgTable('character_visual_identities', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(1),

  baseFace: jsonb('base_face').$type<Partial<BaseFace>>().notNull().default({}),
  bodyProfile: jsonb('body_profile').$type<Partial<BodyProfile>>().notNull().default({}),
  hair: jsonb('hair').$type<Partial<HairProfile>>().notNull().default({}),
  styleTags: jsonb('style_tags').$type<string[]>().notNull().default([]),
  expressionTendency: text('expression_tendency'),
  outfitProfile: jsonb('outfit_profile').$type<Record<string, unknown>>().notNull().default({}),

  referenceSource: text('reference_source', {
    enum: ['text', 'ai_generated', 'user_upload', 'reference_image'],
  }).notNull().default('text'),
  /** 실존 인물 기반 성적 비주얼 제한 판정에 사용 (명세서 정책 2). */
  hasRealPersonReference: boolean('has_real_person_reference').notNull().default(false),

  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ charIdx: index('cvi_character_idx').on(t.characterId) }))

/** Contact Style — 선연락 판단의 캐릭터별 baseline. */
export const contactProfiles = pgTable('contact_profiles', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().unique()
    .references(() => characters.id, { onDelete: 'cascade' }),

  /**
   * 앱 밖에서 먼저 연락하는 기능 자체의 on/off. 빈도 0 은 '3일에 한 번' 이지 '안 함' 이 아니라서
   * 별도 스위치가 필요하다 — 사용자가 끄면 사건이 있어도 연락하지 않는다.
   */
  enabled: boolean('enabled').notNull().default(true),

  contactFrequency: integer('contact_frequency').notNull().default(50),
  replyDelayMinutes: integer('reply_delay_minutes').notNull().default(5),
  preferredChannel: text('preferred_channel').notNull().default('message'),
  callProbability: integer('call_probability').notNull().default(30),
  videoCallProbability: integer('video_call_probability').notNull().default(10),
  photoProbability: integer('photo_probability').notNull().default(20),
  voiceMessageProbability: integer('voice_message_probability').notNull().default(20),
  activeHoursStart: text('active_hours_start').notNull().default('08:00'),
  activeHoursEnd: text('active_hours_end').notNull().default('23:00'),
  /** 생활 리듬(domain Routine). 없으면 활동 시간 밖을 자는 것으로 본다. 캐릭터 설정에서 한 번 만들어 둔다. */
  routine: jsonb('routine').$type<Record<string, unknown>>(),
  initiativeLevel: integer('initiative_level').notNull().default(50),

  /**
   * World Translation — 같은 기능도 세계관에 맞게 다르게 보인다 (명세서 5.1).
   * 예: 히사시는 '알 수 없는 번호', 토마스는 '편지'. 코드 분기가 아니라 데이터다.
   */
  presentation: jsonb('presentation').$type<{
    senderLabel?: string
    channelLabels?: Record<string, string>
    /** 캐릭터 유형(10/19) — 없으면 text(대화만). voice·video 인 방에서만 통화가 열린다(config callAllowedFor). */
    media?: 'text' | 'voice' | 'video'
  }>().notNull().default({}),
})

/**
 * 명령어 북(10/19) — 채팅에서 `/이름` 으로 부르는 한 턴짜리 지시(크랙의 단축어). 누구나 공개할 수 있고, 제작자는 만들 때 골라 캐릭터에 붙인다.
 * 캐릭터에는 복사본(characters.commands)이 붙는다 — 원본이 지워지거나 바뀌어도 캐릭터는 그대로다.
 */
export const commandBook = pgTable('command_book', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: uuid('owner_id').references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  hint: text('hint').notNull().default(''),
  prompt: text('prompt').notNull(),
  isPublic: boolean('is_public').notNull().default(false),
  /** 캐릭터에 붙인 횟수 — 라이브러리 정렬용. */
  uses: integer('uses').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  publicIdx: index('command_book_public_idx').on(t.isPublic, t.uses.desc()).where(sql`${t.deletedAt} IS NULL`),
  ownerIdx: index('command_book_owner_idx').on(t.ownerId),
}))
export type CharacterCommand = { name: string; hint: string; prompt: string; sourceId?: string }

export const worlds = pgTable('worlds', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  era: text('era'),
  location: text('location'),
  genre: text('genre'),
  worldSetting: text('world_setting'),
})

/**
 * Roleplay Session — Simulation 의 컨테이너.
 * 같은 캐릭터라도 사용자마다 별도 세션이므로 서로 다른 관계가 형성된다 (지시서 §0-D).
 */
export const roleplaySessions = pgTable('roleplay_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  worldId: uuid('world_id').notNull().references(() => worlds.id),

  /**
   * Legacy (2026-09-18 폐지, 명세서 §3). 출력 스타일은 이제 엔진이 인터랙션·맥락으로
   * 턴마다 결정한다 (`packages/engine/src/context.ts` styleDirective). 이 컬럼은 읽지도
   * 쓰지도 않으며, 파괴적 마이그레이션을 피하기 위해 남겨 둔다.
   */
  outputStyle: text('output_style', { enum: ['messenger', 'balanced', 'narrative'] })
    .notNull().default('balanced'),

  /** Event cooldown 계산의 기준. 스토리 진행 트리거로는 사용하지 않는다. */
  turnCount: integer('turn_count').notNull().default(0),
  /** 세션의 정책 버전(agency-core-transition-plan §6). legacy:v1 | agency:v1. 코호트 env 와 별개의 제품 기본값. */
  policyVersion: text('policy_version', { enum: ['legacy:v1', 'agency:v1'] }).notNull().default('legacy:v1'),
  /** 성인 모드(2026-10-02, 대화방마다 사용자가 켜고 끔). 켜져 있으면 대사 지시가 성인 기준으로 바뀐다. */
  adultMode: boolean('adult_mode').notNull().default(false),
  /** 처음 켠 시각. 한 번 켠 방은 꺼도 성인 전용 모델로만 간다 — 이전 대화가 미로 메인 키로 가지 않게. */
  adultSince: timestamp('adult_since', { withTimezone: true }),
  /** 고른 시작 상황(10/6, 인트로 줄의 scene). NULL = 기본 도입부. AI 의 첫 장면 설명을 그 장면 것으로 바꾼다. */
  openingScene: text('opening_scene'),
  /** 이 방에서 확인한 사용자 설정. NULL이면 입장 시 공용 페르소나를 기본값으로 제안한다. */
  userPersona: jsonb('user_persona').$type<UserPersona>(),
  /** 11/8 이 방에서 사용자가 고른 목소리 { 화자: official_voices.id } — '' = 카드 주인공, 그 밖은 ensemble_voices 의 히로인 이름. 없으면 자동(카드 목소리 → 자동 배정). */
  voiceOverrides: jsonb('voice_overrides').$type<Record<string, string>>().notNull().default({}),
  /** 11/10 이 방의 지금 스탯 값 { 스탯 이름: 값 } — 없는 스탯은 characters.stats 의 기본값. */
  statValues: jsonb('stat_values').$type<Record<string, number>>().notNull().default({}),
  /** 11/10 유저노트 — 캐릭터가 반드시 기억하길 바라는 사용자의 글(최대 1000자). 매 턴 프롬프트 끝(최근 대화 뒤)에 실린다. */
  userNote: text('user_note').notNull().default(''),
  /** 11/17 기억 페이지의 '나에 대한 생각' — 캐릭터가 기억을 보고 쓴 글. key 가 지금 기억과 같으면 다시 쓰지 않는다. */
  memoryReflection: jsonb('memory_reflection').$type<{ key: string; oneLine: string; thought: string; wonder: string[]; at: string }>(),
  /** 11/18 기억 노트 '떠올린 기억' — 턴마다 이번 입력과 맞아 떠올린 기억 id(최근 30턴, 새것이 앞). 다시 받기로 없어진 턴은 화면에서 turn > turnCount 로 거른다. */
  memoryRecalls: jsonb('memory_recalls').$type<Array<{ turn: number; at: string; input: string; ids: string[] }>>().notNull().default([]),

  status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
  lastInteractionAt: timestamp('last_interaction_at', { withTimezone: true }).notNull().defaultNow(),

  /** RP 턴에서 AI 가 제안한 "나중에 연락하고 싶은 이유". 스케줄러가 우선 참고한다. */
  pendingRealityIntent: jsonb('pending_reality_intent')
    // deferredSince·failures: 막히거나 실패한 예약 의도를 언제 버릴지, rule: 사건 규칙이 만든 의도(2026-10-02), promise: 첫 대화의 '이따 문자할게' 약속(10-19). JSON 안이라 열 구조는 그대로다.
    .$type<{ channel: string; reason: string; urgency: number; notBefore?: string; answers?: 'user_message' | 'call'; rule?: string; deferredSince?: string; failures?: number; promise?: boolean }>(),
  /** User-requested space is enforced before generation, persistence and external delivery. */
  contactBoundary: jsonb('contact_boundary').$type<ContactBoundary>(),
  /** 턴마다 변하는 캐릭터 상태(기분·스트레스·목표·발동한 규칙). 프로필(characters)과 분리한다. */
  characterState: jsonb('character_state').$type<Record<string, unknown>>().notNull().default({}),
  /** 스케줄러가 마지막으로 이 세션의 선연락을 판단한 시각. */
  realityCheckedAt: timestamp('reality_checked_at', { withTimezone: true }),
  /** 캐릭터 상태 한 줄 ('status' 채널). Chats 목록과 헤더에 표시. */
  characterStatus: text('character_status'),
  /** 상태 메시지가 마지막으로 바뀐 시각(자기 삶이 바꾼다, 2026-10-09). */
  characterStatusAt: timestamp('character_status_at', { withTimezone: true }),
  /** 운영 제한 조치. 설정되면 새 턴/미디어 생성을 거부한다 (명세서 9.2). */
  restrictedAt: timestamp('restricted_at', { withTimezone: true }),
  restrictedReason: text('restricted_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 삭제 확정 후 일정 기간 복구 가능하게 보관 (명세서 8.1 결과). */
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (t) => ({
  userIdx: index('sessions_user_idx').on(t.userId, t.status),
  modeLookup: index('roleplay_sessions_mode_lookup_idx').on(t.userId, t.characterId, t.adultSince).where(sql`${t.deletedAt} is null and ${t.status} = 'active'`),
  lastIdx: index('sessions_last_interaction_idx').on(t.lastInteractionAt),
}))

/**
 * World State — 턴마다 초기화되지 않는다.
 * Chat / Photo / Call / Background / Reality 가 전부 이 하나를 참조한다.
 */
export const worldStates = pgTable('world_states', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().unique()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  /** optimistic lock. 동시 RP 요청이 이전 상태를 덮어쓰는 것을 막는다. */
  version: integer('version').notNull().default(1),

  currentLocation: text('current_location').notNull(),
  currentTime: text('current_time').notNull(),
  /** Header date picker controls only the story's day, independently of real contact time. */
  narrativeCalendar: jsonb('narrative_calendar').$type<NarrativeCalendar>(),
  currentSceneId: uuid('current_scene_id'),
  worldStatus: text('world_status'),
  activeEventIds: jsonb('active_event_ids').$type<string[]>().notNull().default([]),
  activeNpcIds: jsonb('active_npc_ids').$type<string[]>().notNull().default([]),
  unresolvedWorldEvents: jsonb('unresolved_world_events').$type<string[]>().notNull().default([]),

  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Relationship State — 다차원. 선형 Progress Bar 가 아니며 후퇴할 수 있다.
 * 모든 수치는 내부용이며 UI 에 노출하지 않는다 (명세서 4장 수용기준 4).
 */
export const relationships = pgTable('relationships', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().unique()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  version: integer('version').notNull().default(1),

  trust: integer('trust').notNull().default(30),
  attraction: integer('attraction').notNull().default(10),
  jealousy: integer('jealousy').notNull().default(0),
  protectiveness: integer('protectiveness').notNull().default(20),
  emotionalDistance: integer('emotional_distance').notNull().default(60),
  attachment: integer('attachment').notNull().default(10),

  /** 관계를 설명하는 Semantic State. 기능 unlock 조건으로 쓰지 않는다. */
  stage: text('stage', {
    enum: ['stranger', 'acquaintance', 'professional', 'friend', 'rivalry',
           'distrust', 'ambiguous', 'conflict', 'flirting', 'dating', 'lover'],
  }).notNull().default('stranger'),

  unresolvedEventIds: jsonb('unresolved_event_ids').$type<string[]>().notNull().default([]),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  role: text('role', { enum: ['user', 'character', 'narrator', 'npc', 'system'] }).notNull(),
  kind: text('kind', {
    // messenger = 사용자가 문자로 보낸 것. 캐릭터의 문자는 선연락과 같은 reality_message.
    enum: ['text', 'photo', 'voice_message', 'event_card', 'call_record', 'live_scene', 'reality_message', 'messenger'],
  }).notNull().default('text'),

  content: text('content').notNull(),
  /** dialogue / action / narrative / npc / world 블록. 자유 RP 출력의 구조. */
  blocks: jsonb('blocks').$type<Array<Record<string, unknown>>>().notNull().default([]),
  mediaId: uuid('media_id'),
  turnIndex: integer('turn_index').notNull(),
  /** 운영 조치로 숨김. 원문은 검토용으로 남고 사용자에게는 표시하지 않는다. */
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  /** 언베일 모델이 쓴 원문. 화면에는 그대로, 상용 모델로 가는 기록에서는 요약으로 치환(inline-mirror.ts). */
  isExplicit: boolean('is_explicit').notNull().default(false),

  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  // 한 턴에 캐릭터/NPC/서술 메시지가 여러 개 나올 수 있으므로 unique 제약을 두지 않는다.
  sessionIdx: index('messages_session_idx').on(t.sessionId, t.turnIndex),
  archivePreviewIdx: index('messages_archive_preview_idx')
    .on(t.sessionId, t.createdAt.desc(), t.id.desc())
    .where(sql`${t.hiddenAt} IS NULL`),
}))

/** 리롤(10/27): 마지막 장면 턴이 바꾸기 전 값과 그 턴이 만든 것. 되돌릴 때 앞의 것으로 덮고 뒤의 것은 지운다. */
export type TurnUndoBefore = {
  /** 이 턴 직후의 버전. 되돌릴 때 그대로여야 한다 — 그 사이 다른 변경(선연락·이야기 날짜 등)이 있었으면 되돌리지 않는다. */
  versions: { world: number; relationship: number; runtime: number | null }
  world: { currentLocation: string; currentTime: string; worldStatus: string | null; activeEventIds: string[]; activeNpcIds: string[]; currentSceneId: string | null }
  relationship: Pick<typeof relationships.$inferSelect, 'trust' | 'attraction' | 'jealousy' | 'protectiveness' | 'emotionalDistance' | 'attachment' | 'stage'>
  session: { turnCount: number; lastInteractionAt: string; pendingRealityIntent: unknown; characterState: Record<string, unknown>; statValues?: Record<string, number> }
  runtime: { state: AgencyState; nextWakeAt: string | null } | null
  /** 다시 보낼 때 같은 명령어를 붙인다. */
  command: { name: string | null; sourceId: string | null }
  /** 이 턴의 사용량 원장. 리롤은 무료라 되돌릴 때 이 차감을 돌려준다(이 칸이 생기기 전 기록은 없음). */
  ledgerId?: string | null
  /** 11/16 사용자: 음성 모드로 받은 턴은 다시 받기(차감 환불) 불가 — 합성 비용이 이미 나갔다. */
  voice?: boolean
  events: { created: string[]; updated: Array<Pick<typeof events.$inferSelect, 'id' | 'status' | 'continuationState' | 'consequences' | 'cooldownUntilTurn' | 'resolvedAtTurn'>> }
  npcs: string[]
  /** 이 턴이 취소한 사용자 일정 — 되돌리면 다시 active. 이 턴이 만든 일정은 출처 메시지로 찾는다. */
  moments: string[]
  memories: { inserted: string[]; deleted: Array<Omit<typeof memories.$inferSelect, 'createdAt'> & { createdAt: string }> }
}

export const turnUndos = pgTable('turn_undos', {
  sessionId: uuid('session_id').primaryKey().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  turnIndex: integer('turn_index').notNull(),
  messageIds: uuid('message_ids').array().notNull(),
  input: text('input').notNull(),
  before: jsonb('before').$type<TurnUndoBefore>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

/** 웹소설 한 화(11/9). throughTurn = 이 화가 다룬 마지막 턴. */
/** turns(11/21): 유저가 이 화에 골라 넣은 대화 턴 번호 — 있으면 유저가 엮은 화(본문 = 그 턴들의 대화 원문). */
export type NovelChapter = { n: number; title: string; text: string; throughTurn: number; turns?: number[] }

/** 11/9 웹소설: 대화방의 결말(처음 한 번만)과 화 단위로 쓴 웹소설. */
export const sessionNovels = pgTable('session_novels', {
  sessionId: uuid('session_id').primaryKey().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endingTitle: text('ending_title'),
  endingTurn: integer('ending_turn'),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  chapters: jsonb('chapters').$type<NovelChapter[]>().notNull().default([]),
  /** 결말 난 방의 첫 웹소설 한 번은 무료 — 그 한 벌을 다 쓰면 켠다. */
  freeUsed: boolean('free_used').notNull().default(false),
  status: text('status', { enum: ['idle', 'writing', 'done'] }).notNull().default('idle'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()


/* ─────────────── Simulation state (M2) ─────────────── */

export const events = pgTable('events', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),

  type: text('type').notNull(),
  status: text('status', {
    enum: ['created', 'active', 'escalated', 'resolved', 'expired', 'cancelled'],
  }).notNull().default('active'),

  context: jsonb('context').$type<Record<string, unknown>>().notNull().default({}),
  participantNpcIds: jsonb('participant_npc_ids').$type<string[]>().notNull().default([]),
  /** 사건이 남긴 지속 상태. 다음 턴에 이유 없이 사라지지 않게 하는 근거. */
  continuationState: jsonb('continuation_state').$type<Record<string, unknown>>().notNull().default({}),
  consequences: jsonb('consequences').$type<string[]>().notNull().default([]),

  /** 이 턴 이전에는 동일 유형이 재발생할 수 없다. */
  cooldownUntilTurn: integer('cooldown_until_turn').notNull().default(0),
  createdAtTurn: integer('created_at_turn').notNull(),
  resolvedAtTurn: integer('resolved_at_turn'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  sessionIdx: index('events_session_status_idx').on(t.sessionId, t.status),
  resolvedRecentIdx: index('events_resolved_recent_idx')
    .on(t.sessionId, t.resolvedAtTurn.desc().nullsLast(), t.id.desc())
    .where(sql`${t.status} = 'resolved'`),
  resolvedCooldownIdx: index('events_resolved_cooldown_idx')
    .on(t.sessionId, t.cooldownUntilTurn.desc(), t.type, t.id.desc())
    .where(sql`${t.status} = 'resolved'`),
}))

export const npcs = pgTable('npcs', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  role: text('role').notNull(),
  /** NPC Knowledge Boundary — 알 수 없는 정보로 행동하지 못하게 한다. */
  knows: jsonb('knows').$type<string[]>().notNull().default([]),
  relationshipToCharacter: text('relationship_to_character').notNull().default(''),
  relationshipToUser: text('relationship_to_user').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => ({ sessionIdx: index('npcs_session_idx').on(t.sessionId, t.isActive) }))

/**
 * 장기 기억. sessionId 로 격리되며 다른 캐릭터/세션에 노출되지 않는다.
 * 대화 원문이 아니라 요약된 중요 정보만 담는다.
 */
export const memories = pgTable('memories', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull()
    .references(() => characters.id, { onDelete: 'cascade' }),

  type: text('type').notNull(),
  content: text('content').notNull(),
  importance: integer('importance').notNull(),     // 0-100 (0-1 을 정수로 저장)
  persistence: integer('persistence').notNull(),
  confidence: integer('confidence').notNull(),
  sourceMessageId: uuid('source_message_id'),
  /** 기억 그래프의 엣지. 태그를 공유하는 기억끼리 연결된다. */
  tags: text('tags').array().notNull().default([]),
  /** 기억 노트(11/3): 사용자가 고정한 기억 / 사용자가 직접 적은 기억. */
  pinned: boolean('pinned').notNull().default(false),
  byUser: boolean('by_user').notNull().default(false),
  /** 의미 검색용 임베딩(11/3, Gemini 256차원). 비어 있으면 검색할 때 채운다. 내용을 고치면 비운다. */
  embedding: real('embedding').array(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  sessionIdx: index('memories_session_idx').on(t.sessionId, t.importance),
  tagsIdx: index('memories_tags_idx').using('gin', t.tags),
}))

export const scenes = pgTable('scenes', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  location: text('location').notNull(),
  time: text('time').notNull(),
  mood: text('mood').notNull().default(''),
  weather: text('weather').notNull().default(''),
  /** 동일 조건이면 같은 키 → 기존 asset 재사용 → 새 생성 usage 미소비. */
  sceneKey: text('scene_key').notNull(),
  backgroundAssetId: uuid('background_asset_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  keyIdx: index('scenes_session_key_idx').on(t.sessionId, t.sceneKey),
}))


/* ─────────────── Generated media (M2) ─────────────── */

/**
 * 생성된 미디어. sceneKey / promptKey 로 캐시되어 같은 조건이면 재사용한다.
 * 재사용은 새 생성이 아니므로 Usage 를 소비하지 않는다.
 */
export const generatedMedia = pgTable('generated_media', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id')
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull()
    .references(() => characters.id, { onDelete: 'cascade' }),

  kind: text('kind', {
    enum: ['photo', 'background', 'live_scene', 'face_cast'],
  }).notNull(),

  url: text('url').notNull(),
  /** 동일 조건 재생성을 막는 캐시 키. */
  cacheKey: text('cache_key').notNull(),
  prompt: text('prompt').notNull().default(''),

  /** 어떤 Visual Identity 판으로 만들었는지. 일관성 추적에 사용한다. */
  visualIdentityId: uuid('visual_identity_id')
    .references(() => characterVisualIdentities.id, { onDelete: 'set null' }),
  visualIdentityVersion: integer('visual_identity_version'),

  providerMetadata: jsonb('provider_metadata').$type<Record<string, unknown>>()
    .notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  cacheIdx: index('media_cache_idx').on(t.characterId, t.kind, t.cacheKey),
  sessionIdx: index('media_session_idx').on(t.sessionId, t.createdAt),
}))


/* ─────────────── Reality Activation (M2) ─────────────── */

/**
 * 캐릭터 선연락 기록.
 * (session_id, dedupe_key) UNIQUE 로 같은 사유의 반복 발송을 DB 레벨에서 막는다.
 */
export const realityContacts = pgTable('reality_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  channel: text('channel').notNull(),
  dedupeKey: text('dedupe_key').notNull(),
  reason: text('reason').notNull().default(''),
  /** 발송된 내용. 채널에 따라 text / mediaId 등. */
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status', { enum: ['pending', 'sent', 'opened', 'suppressed'] }).notNull(),
  suppressedReason: text('suppressed_reason'),
  messageId: uuid('message_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  openedAt: timestamp('opened_at', { withTimezone: true }),
}, (t) => ({
  dedupeUniq: uniqueIndex('reality_contacts_session_dedupe_uniq').on(t.sessionId, t.dedupeKey),
  sessionIdx: index('reality_contacts_session_status_idx').on(t.sessionId, t.status, t.sentAt),
}))


/** Inbound messages persist before the character reads or decides whether to reply. */
export const messengerInbox = pgTable('messenger_inbox', {
  attentionState: text('attention_state', { enum: ['pending', 'deferred', 'left'] }).notNull().default('pending'),
  attentionContextKey: text('attention_context_key'),
  attentionDecision: jsonb('attention_decision').$type<Record<string, unknown>>(),
  messageId: uuid('message_id').primaryKey().references(() => messages.id, { onDelete: 'cascade' }),
  /** Validated user-selected reply model/tier; retained through delayed delivery and retries. */
  chatModel: text('chat_model'),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['unread', 'read', 'replied', 'left'] }).notNull().default('unread'),
  readAt: timestamp('read_at', { withTimezone: true }),
  nextReviewAt: timestamp('next_review_at', { withTimezone: true }).notNull(),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  leaseToken: uuid('lease_token'),
  contactId: uuid('contact_id').references(() => realityContacts.id, { onDelete: 'set null' }),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ sessionIdx: index('messenger_inbox_session_idx').on(t.sessionId),
  dueIdx: index('messenger_inbox_due_idx').on(t.nextReviewAt, t.sessionId).where(sql`${t.status} IN ('unread','read')`) }))

/* ─────────────── Usage & entitlement (M3) ─────────────── */

/**
 * Asia/Seoul 달력 월 기준 공통 사용량. 기존 5시간 창은 legacy 기록으로 보존한다.
 * Free/Pro 는 같은 기능에 접근하고 limit 만 다르다.
 */
export const usageWindows = pgTable('usage_windows', {
  period: text('period').notNull().default('monthly'),
  policyVersion: text('policy_version').notNull().default('monthly-v1-dev'),
  continuityConsumed: integer('continuity_consumed').notNull().default(0),
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  plan: text('plan', { enum: ['free', 'pro'] }).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  consumed: integer('consumed').notNull().default(0),
  limit: integer('limit').notNull(),
}, (t) => ({ userIdx: index('usage_windows_user_ends_idx').on(t.userId, t.endsAt), monthlyUniq: uniqueIndex('usage_windows_monthly_uniq').on(t.userId, t.startedAt).where(sql`${t.period} = 'monthly'`) }))

/** 차감 원장. idempotency_key UNIQUE 가 이중 차감을 DB 레벨에서 막는다. */
export const usageLedger = pgTable('usage_ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  windowId: uuid('window_id').notNull().references(() => usageWindows.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  continuity: boolean('continuity').notNull().default(false),
  units: integer('units').notNull().default(1),
  amount: integer('amount').notNull(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  status: text('status', { enum: ['reserved', 'committed', 'rolled_back'] }).notNull().default('reserved'),
  /** 이 예약이 충전 잔액에서 쓴 양. 월간에서 쓴 양은 amount - fromGrants. 복구가 출처를 가리는 근거다. */
  fromGrants: integer('from_grants').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ windowIdx: index('usage_ledger_window_idx').on(t.windowId) }))

/**
 * 충전 잔액. 월간 창과 분리돼 있어 월초 초기화의 영향을 받지 않는다.
 * 남은 양 = amount - consumed - refunded. 유효기간 정책은 미확정이라 expiresAt 은 null 을 허용한다.
 */
export const rechargeGrants = pgTable('recharge_grants', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  amount: integer('amount').notNull(),
  consumed: integer('consumed').notNull().default(0),
  refunded: integer('refunded').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  source: text('source', { enum: ['purchase', 'grant', 'refund_reversal'] }).notNull(),
  /** 검증된 서버 결제 결과만 채운다. (provider, externalRef) UNIQUE 가 이중 지급을 막는다. */
  provider: text('provider'),
  externalRef: text('external_ref'),
  status: text('status', { enum: ['active', 'revoked'] }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ activeIdx: index('recharge_grants_user_active_idx').on(t.userId, t.expiresAt, t.createdAt) }))

/** 11/18 이벤트 쿠폰 — 코드(대문자)를 넣으면 units 를 valid_days 동안 준다. 지급은 recharge_grants(provider 'coupon', '사용자:코드')라 계정당 한 번. */
export const coupons = pgTable('coupons', {
  code: text('code').primaryKey(),
  units: integer('units').notNull(),
  validDays: integer('valid_days').notNull().default(7),
  /** 선착순 상한. 비우면 무제한. */
  maxUses: integer('max_uses'),
  uses: integer('uses').notNull().default(0),
  /** 이 시각 뒤로는 받을 수 없다. 비우면 마감 없음. */
  endsAt: timestamp('ends_at', { withTimezone: true }),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** 11/18 추천인 코드 — 회원마다 하나(처음 볼 때 만든다). */
export const referralCodes = pgTable('referral_codes', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** 11/18 누가 누구를 추천했나 — 계정당 한 번(referee 가 키). rewardedAt = 추천인 보상을 준 때(친구가 대화 3턴). */
export const referrals = pgTable('referrals', {
  refereeId: uuid('referee_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  referrerId: uuid('referrer_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  rewardedAt: timestamp('rewarded_at', { withTimezone: true }),
}, (t) => ({ referrerIdx: index('referrals_referrer_idx').on(t.referrerId) }))

/** 예약 한 건이 어느 잔액에서 얼마를 썼는지. 한 예약이 여러 잔액에 걸칠 수 있다. */
export const rechargeLedger = pgTable('recharge_ledger', {
  id: uuid('id').primaryKey().defaultRandom(),
  ledgerId: uuid('ledger_id').notNull().references(() => usageLedger.id, { onDelete: 'cascade' }),
  grantId: uuid('grant_id').notNull().references(() => rechargeGrants.id, { onDelete: 'restrict' }),
  amount: integer('amount').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ ledgerIdx: index('recharge_ledger_ledger_idx').on(t.ledgerId) }))

/**
 * 구독 자격. 결제(P13)는 이 행을 쓰는 주체일 뿐이며 Usage Guard 는 여기와 users.plan 만 읽는다.
 * 해지 후에도 current_period_end 까지 Pro 자격을 유지한다 (명세서 10.3).
 */
export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  plan: text('plan', { enum: ['pro'] }).notNull().default('pro'),
  status: text('status', { enum: ['active', 'cancelled', 'expired'] }).notNull(),
  renewalStatus: text('renewal_status', { enum: ['auto', 'cancelled'] }).notNull().default('auto'),
  currentPeriodStart: timestamp('current_period_start', { withTimezone: true }).notNull(),
  currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }).notNull(),
  /** 외부 결제 거래/구독 식별자. 복원(restore) 시 계정과 연결한다. */
  externalRef: text('external_ref').unique(),
  provider: text('provider'),
  /**
   * 마지막으로 보낸 만료 안내. 자동 갱신이 없으므로 끝나기 전에 알려야 이어서 쓸 수 있다.
   * null → 'soon'(3일 전) → 'ended'(당일). 행에 남겨 15분마다 도는 cron 의 중복 발송을 막는다.
   */
  expiryNotice: text('expiry_notice', { enum: ['soon', 'ended'] }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})


/* ─────────────── Calls (M2) ─────────────── */

/**
 * 통화 세션. 수락 전에 사용자는 voice/video 를 알아야 하므로 channel 은 생성 시 확정된다.
 * 세션당 ringing 은 하나뿐 (partial UNIQUE) — 중복 수신을 막는다.
 */
export const callSessions = pgTable('call_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull()
    .references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  channel: text('channel', { enum: ['voice', 'video'] }).notNull(),
  direction: text('direction', { enum: ['incoming', 'outgoing'] }).notNull(),
  // unanswered = 사용자가 걸었지만 캐릭터가 (생활 리듬상) 받지 않음. missed 는 그 반대 — 캐릭터가 걸었는데 사용자가 안 받음.
  status: text('status', { enum: ['ringing', 'active', 'ended', 'missed', 'declined', 'unanswered'] }).notNull(),
  reason: text('reason'),
  startedAt: timestamp('started_at', { withTimezone: true }),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  durationSec: integer('duration_sec'),
  result: text('result'),
  /** 통화 시작 시 1분 예약, 종료 시 실제 분으로 보정. */
  usageReservationId: uuid('usage_reservation_id'),
  providerMetadata: jsonb('provider_metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  ringingUniq: uniqueIndex('call_sessions_one_ringing_per_session')
    .on(t.sessionId).where(sql`${t.status} = 'ringing'`),
  sessionIdx: index('call_sessions_session_idx').on(t.sessionId, t.createdAt),
}))


/* ─────────────── Reporting & account (M3) ─────────────── */

/**
 * 콘텐츠 신고. 대상은 개별 메시지/사진/Live Scene 이다.
 * (reporter, target) UNIQUE 로 중복 신고를 막고, 신고 당시 내용을 스냅샷으로 남겨
 * 대상이 삭제돼도 검토 범위를 유지한다 (명세서 9.1 예외).
 */
export const reports = pgTable('reports', {
  id: uuid('id').primaryKey().defaultRandom(),
  reporterId: uuid('reporter_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  targetType: text('target_type', { enum: ['message', 'photo', 'live_scene', 'character'] }).notNull(),   // 11/10 character = 작품 자체 신고(text 라 DB 변경 없음)
  targetId: uuid('target_id').notNull(),
  reason: text('reason', { enum: ['safety', 'rights', 'harassment', 'inappropriate', 'other'] }).notNull(),
  detail: text('detail').notNull().default(''),
  characterId: uuid('character_id').references(() => characters.id, { onDelete: 'set null' }),
  sessionId: uuid('session_id').references(() => roleplaySessions.id, { onDelete: 'set null' }),
  targetSnapshot: jsonb('target_snapshot').$type<Record<string, unknown>>().notNull().default({}),

  status: text('status', { enum: ['pending', 'reviewing', 'resolved', 'dismissed'] }).notNull().default('pending'),
  /** 운영자 동시 처리 방지 (명세서 9.2 예외). */
  version: integer('version').notNull().default(1),
  reviewedBy: uuid('reviewed_by'),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  resolution: text('resolution'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  dupUniq: uniqueIndex('reports_reporter_target_uniq').on(t.reporterId, t.targetType, t.targetId),
  statusIdx: index('reports_status_idx').on(t.status, t.createdAt),
}))

/** 계정 삭제 요청. 확정 전 영향 정보를 보여주고, 확정 후 접근을 차단한다 (명세서 12.1). */
export const accountDeletions = pgTable('account_deletions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['requested', 'completed', 'failed'] }).notNull().default('requested'),
  impact: jsonb('impact').$type<Record<string, unknown>>().notNull().default({}),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
})


/* ─────────────── Admin (M3) — 사용자 앱과 완전히 분리된 인증 ─────────────── */

export const adminUsers = pgTable('admin_users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: text('role', { enum: ['viewer', 'reviewer', 'superadmin'] }).notNull().default('viewer'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  disabledAt: timestamp('disabled_at', { withTimezone: true }),
})

export const adminSessions = pgTable('admin_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  adminId: uuid('admin_id').notNull().references(() => adminUsers.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
})

/** 감사 로그. 누가 어떤 신고에 무엇을 했는지 — 되돌릴 수 없는 append-only. */
export const adminActions = pgTable('admin_actions', {
  id: uuid('id').primaryKey().defaultRandom(),
  adminId: uuid('admin_id').notNull().references(() => adminUsers.id),
  reportId: uuid('report_id').references(() => reports.id, { onDelete: 'set null' }),
  action: text('action', {
    enum: ['start_review', 'hide_content', 'restrict_session', 'resolve_no_action', 'dismiss', 'reopen',
      'bank_order_approve', 'bank_order_reject',
      'character_set_reality', 'character_set_chat', 'payout_paid', 'payout_reject'],
  }).notNull(),
  previousStatus: text('previous_status'),
  newStatus: text('new_status'),
  note: text('note').notNull().default(''),
  /** 계좌이체 승인·거절도 같은 감사 로그를 쓴다. */
  bankOrderId: uuid('bank_order_id'),
  /** 캐릭터 경험 유형 지정도 여기 남긴다 — 누가 언제 어느 캐릭터를 미로에 넣었는지. */
  characterId: uuid('character_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ reportIdx: index('admin_actions_report_idx').on(t.reportId, t.createdAt) }))


/**
 * 계좌이체 주문. 사용자가 입금하겠다고 선언하면 한 줄이 생기고, 운영자가 실제 입금을
 * 확인해 승인해야 지급된다. **주문 생성은 지급이 아니다.**
 *
 * 승인은 payment_events 를 거쳐 지급하므로 이중 지급을 막는 지점은 그쪽 UNIQUE 하나뿐이다.
 * 금액·지급량은 주문 시점에 서버 카탈로그에서 확정해 여기 박는다 — 카탈로그가 나중에
 * 바뀌어도 접수된 주문은 접수 당시 조건으로 처리된다.
 */
export const bankTransferOrders = pgTable('bank_transfer_orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind', { enum: ['pass', 'recharge'] }).notNull(),
  /** 충전이면 서버 카탈로그의 상품 id, 이용권이면 null. */
  productId: text('product_id'),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  units: integer('units'),
  /** 입금자명 — 같은 금액의 주문이 여럿일 때 어느 입금인지 가르는 단서. */
  depositorName: text('depositor_name').notNull(),
  /** 사용자에게 보여 주는 대조 코드. 입금자명 뒤에 붙이도록 안내한다. */
  referenceCode: text('reference_code').notNull().unique(),
  status: text('status', { enum: ['awaiting', 'approved', 'rejected', 'expired'] }).notNull().default('awaiting'),
  decidedBy: uuid('decided_by').references(() => adminUsers.id),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  note: text('note').notNull().default(''),
  /** 지급이 끝난 시각. 승인(운영 앱)과 지급(web cron)이 나뉘어 있어 그 사이를 이 값이 가른다. */
  settledAt: timestamp('settled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** 지나도 입금이 없으면 만료. 무기한 대기 주문을 남기지 않는다. */
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}, (t) => ({
  statusIdx: index('bank_transfer_orders_status_idx').on(t.status, t.createdAt),
  userIdx: index('bank_transfer_orders_user_idx').on(t.userId, t.createdAt),
}))

/**
 * 카드 결제 주문(11/13, 포트원 V2 · KG이니시스). id = 포트원 paymentId. 금액·지급량은 주문 시점에 서버 카탈로그로 확정해 두고,
 * 결제 결과는 포트원 API 로 다시 조회해 이 금액과 같을 때만 지급한다(브라우저·웹훅이 보낸 금액은 믿지 않는다).
 * 지급 자체는 payment_events UNIQUE(provider, externalEventId) 가 한 번만 일어나게 한다.
 */
export const cardPaymentOrders = pgTable('card_payment_orders', {
  id: text('id').primaryKey(),
  /** 같은 버튼 재시도(타임아웃 등)는 같은 주문으로 — 브라우저가 만든 요청 id. */
  requestId: uuid('request_id').notNull().unique(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  productId: text('product_id').notNull(),
  amountMinor: integer('amount_minor').notNull(),
  currency: text('currency').notNull(),
  units: integer('units').notNull(),
  status: text('status', { enum: ['pending', 'paid', 'failed', 'cancelled'] }).notNull().default('pending'),
  pgTxId: text('pg_tx_id'),
  failureReason: text('failure_reason'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  userIdx: index('card_payment_orders_user_idx').on(t.userId, t.createdAt),
}))

/** Each intentional deposit request is durable before any Telegram network request. */
export const bankTelegramRequests = pgTable('bank_telegram_requests', {
  id: uuid('id').primaryKey(),
  orderId: uuid('order_id').notNull().references(() => bankTransferOrders.id, { onDelete:'cascade' }),
  createdAt: timestamp('created_at', { withTimezone:true }).notNull().defaultNow(),
  sentAt: timestamp('sent_at', { withTimezone:true }),
  leaseUntil: timestamp('lease_until', { withTimezone:true }),
  attempts: integer('attempts').notNull().default(0),
  messageId: integer('message_id'),
}, t => ({ pendingIdx:index('bank_telegram_requests_pending_idx').on(t.sentAt,t.createdAt) }))

/* ─────────────── Analytics (P12) ─────────────── */

/**
 * 제품 퍼널 이벤트. 관계 내부 수치는 절대 싣지 않는다 (sanitize 로 강제).
 * 사용자 삭제 시 함께 지워진다.
 */
export const analyticsEvents = pgTable('analytics_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
  event: text('event').notNull(),
  props: jsonb('props').$type<Record<string, string | number | boolean | null>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ eventIdx: index('analytics_event_time_idx').on(t.event, t.createdAt) }))


/* ─────────────── Payments (P13) ─────────────── */

/**
 * 결제 이벤트 원장. (provider, external_event_id) UNIQUE 로 같은 webhook 이 두 번 와도 한 번만 적용된다.
 * 구독 자격(subscriptions)은 이 원장을 적용한 결과다.
 */
export const paymentEvents = pgTable('payment_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  provider: text('provider').notNull(),
  externalEventId: text('external_event_id').notNull(),
  /** 구독/거래 식별자. 복원(restore) 시 계정과 다시 연결하는 열쇠. */
  externalRef: text('external_ref').notNull(),
  type: text('type', { enum: ['purchase', 'renewal', 'cancel', 'refund', 'failed'] }).notNull(),
  periodEnd: timestamp('period_end', { withTimezone: true }),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  idemUniq: uniqueIndex('payment_events_provider_event_uniq').on(t.provider, t.externalEventId),
  refIdx: index('payment_events_ref_idx').on(t.externalRef),
}))

/**
 * 캐릭터 댓글. 사용자가 남기는 공개 글이라 신고·숨김 대상이 된다 (명세서 9).
 * parentId 가 있으면 답글 — 1단계만 허용한다 (답글의 답글은 부모 댓글에 묶는다, 레퍼런스 UI와 동일).
 */
export const characterComments: any = pgTable('character_comments', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  parentId: uuid('parent_id').references((): any => characterComments.id, { onDelete: 'cascade' }),
  body: text('body').notNull(),
  /** 운영자가 숨기면 목록에서 빠진다. 원문은 남겨 검토 이력을 지킨다. */
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  charIdx: index('character_comments_char_idx').on(t.characterId, t.createdAt),
  parentIdx: index('character_comments_parent_idx').on(t.parentId),
}))

/** 댓글 좋아요. 한 사용자가 같은 댓글을 두 번 좋아요할 수 없다. */
export const characterCommentLikes = pgTable('character_comment_likes', {
  id: uuid('id').primaryKey().defaultRandom(),
  commentId: uuid('comment_id').notNull().references(() => characterComments.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex('character_comment_likes_uniq').on(t.userId, t.commentId),
  commentIdx: index('character_comment_likes_comment_idx').on(t.commentId),
}))

/** 북마크. 한 사용자가 같은 캐릭터를 두 번 담을 수 없다. */
export const characterBookmarks = pgTable('character_bookmarks', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  uniq: uniqueIndex('character_bookmarks_uniq').on(t.userId, t.characterId),
  userIdx: index('character_bookmarks_user_idx').on(t.userId, t.createdAt),
}))

/**
 * AI 호출 한 번 = 한 줄 (성공·실패 모두). Usage Manager 가 쓰고 Budget Guard 가 읽는다.
 * 원가 기록은 이 표에, 호출 전 원자적 한도 예약은 ai_budget_counters에 저장한다.
 */
export const aiUsage = pgTable('ai_usage', {
  attemptId: uuid('attempt_id').unique(),
  traceId: uuid('trace_id'), requestId: uuid('request_id'),
  modelId: text('model_id'), modelVersion: text('model_version'), promptVersion: text('prompt_version'),
  usageUnits: integer('usage_units').notNull().default(0),
  actualCost: numeric('actual_cost', { precision: 12, scale: 8 }),
  reservedCost: numeric('reserved_cost', { precision: 12, scale: 8 }).notNull().default('0'),
  budgetKeys: jsonb('budget_keys').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('completed'),
  fallbackUsed: boolean('fallback_used').notNull().default(false),
  shadow: boolean('shadow').notNull().default(false),
  /** 호출이 나온 경로(turn-policy origin: turn:legacy:reality:echo:scene 등). 경로별 원가·지연 비교의 축. */
  origin: text('origin'),

  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  sessionId: uuid('session_id'),
  ip: text('ip'),
  task: text('task').notNull(),
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  inputTokens: integer('input_tokens'),
  outputTokens: integer('output_tokens'),
  /** 달러. 무료 등급 모델은 0. */
  estimatedCost: numeric('estimated_cost', { precision: 12, scale: 8 }),
  latencyMs: integer('latency_ms').notNull(),
  ok: boolean('ok').notNull(),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  traceIdx: index('ai_usage_trace_idx').on(t.traceId),
  modelIdx: index('ai_usage_model_time_idx').on(t.modelId, t.createdAt),
  createdIdx: index('ai_usage_created_idx').on(t.createdAt),
  userIdx: index('ai_usage_user_idx').on(t.userId, t.createdAt),
  ipIdx: index('ai_usage_ip_idx').on(t.ip, t.createdAt),
})).enableRLS()

/** Closed Alpha 웨이트리스트 — 체험(게스트 계정) 뒤에 남기는 이메일. */
export const alphaWaitlist = pgTable('alpha_waitlist', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** Atomic counters; reserve before inference. Failed/unknown calls retain their conservative cost reservation. */
export const aiBudgetCounters = pgTable('ai_budget_counters', {
  key: text('key').primaryKey(), requests: integer('requests').notNull().default(0),
  cost: numeric('cost', { precision: 16, scale: 8 }).notNull().default('0'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}).enableRLS()

/** Request deduplication stores IDs and output only as application data, never as training data. */
export const conversationRequests = pgTable('conversation_requests', {
  id: uuid('id').primaryKey(), userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  inputHash: text('input_hash').notNull(), status: text('status').notNull().default('pending'),
  result: jsonb('result'), leaseUntil: timestamp('lease_until', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ sessionIdx: index('conversation_requests_session_idx').on(t.sessionId, t.status), userIdx: index('conversation_requests_user_idx').on(t.userId) })).enableRLS()

/** Consent-gated signals, no conversation body in operational telemetry. */
export const aiFeedback = pgTable('ai_feedback', {
  id: uuid('id').primaryKey().defaultRandom(), userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull().references(() => conversationRequests.id, { onDelete: 'cascade' }),
  signal: text('signal').notNull(), consentVersion: text('consent_version').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ userIdx: index('ai_feedback_user_idx').on(t.userId), requestIdx: index('ai_feedback_request_idx').on(t.requestId) })).enableRLS()

export const aiEvaluationSamples = pgTable('ai_evaluation_samples', {
  id: uuid('id').primaryKey().defaultRandom(), userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id').notNull().references(() => conversationRequests.id, { onDelete: 'cascade' }),
  consentVersion: text('consent_version').notNull(), content: jsonb('content').notNull(),
  reviewStatus: text('review_status').notNull().default('pending'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ userIdx: index('ai_evaluation_samples_user_idx').on(t.userId), requestIdx: uniqueIndex('ai_evaluation_samples_request_idx').on(t.requestId) })).enableRLS()

export const characterLikes = pgTable('character_likes', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ uniq: uniqueIndex('character_likes_uniq').on(t.characterId, t.userId) }))

/** 11/12 크리에이터 팔로우 — creator_key 는 회원 id(uuid) 또는 운영 작품 필명('pen:달무리', lib/creator-name). 자기 자신은 서버가 막는다. */
export const creatorFollows = pgTable('creator_follows', {
  followerId: uuid('follower_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  creatorKey: text('creator_key').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.followerId, t.creatorKey] }), byCreator: index('creator_follows_creator_idx').on(t.creatorKey) }))

/** 11/17 유저노트 보관함 — 회원이 저장해 둔 노트들. 대화방에 적용하면 roleplay_sessions.user_note 로 복사된다. */
export const userNotePresets = pgTable('user_note_presets', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  content: text('content').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ byUser: index('user_note_presets_user_idx').on(t.userId, t.updatedAt) }))

/** Server-only durable Web Push work, created in the message transaction. */
export const realityPushJobs = pgTable('reality_push_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  contactId: uuid('contact_id').notNull().references(() => realityContacts.id, { onDelete: 'cascade' }),
  subscriptionId: uuid('subscription_id').notNull().references(() => pushSubscriptions.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['pending', 'sending', 'sent', 'cancelled', 'failed'] }).notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  leaseToken: uuid('lease_token'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  uniqueDelivery: uniqueIndex('reality_push_jobs_delivery_uniq').on(t.contactId, t.subscriptionId),
  due: index('reality_push_jobs_due_idx').on(t.nextAttemptAt).where(sql`${t.status} in ('pending', 'sending')`),
  subscription: index('reality_push_jobs_subscription_idx').on(t.subscriptionId),
}))

/** Private authored revisions: public characters never expose these via the Data API. */
export const characterRevisions = pgTable('character_revisions', {
  id: uuid('id').primaryKey().defaultRandom(),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  sourceHash: text('source_hash').notNull(),
  authored: jsonb('authored').$type<AuthoredDocument>().notNull(),
  profile: jsonb('profile').$type<{ character: CharacterCore; worldSetting: string | null; worldGenre?: string | null }>().notNull(),
  compiled: jsonb('compiled').$type<CompiledCharacter>(),
  status: text('status', { enum: ['pending', 'compiling', 'ready', 'failed'] }).notNull().default('pending'),
  compilerVersion: text('compiler_version').notNull().default('agency-compiler:v1'),
  providerMode: text('provider_mode'),
  attempts: integer('attempts').notNull().default(0),
  leaseToken: uuid('lease_token'),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  errorCode: text('error_code'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ hash: uniqueIndex('character_revisions_hash_uniq').on(t.characterId, t.sourceHash) })).enableRLS()

export const characterRuntimeStates = pgTable('character_runtime_states', {
  sessionId: uuid('session_id').primaryKey().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').notNull().references(() => characterRevisions.id, { onDelete: 'cascade' }),
  mode: text('mode', { enum: ['shadow', 'live'] }).notNull(),
  state: jsonb('state').$type<AgencyState>().notNull(),
  version: integer('version').notNull().default(0),
  nextWakeAt: timestamp('next_wake_at', { withTimezone: true }),
  /** 자기 삶(character_life_events)을 여기까지 살았다 — 다음 되짚기의 시작. 대화 중이던 시간은 따로 뺀다. */
  lifeUntil: timestamp('life_until', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ due: index('character_runtime_states_due_idx').on(t.nextWakeAt).where(sql`${t.nextWakeAt} IS NOT NULL`) })).enableRLS()

/**
 * 캐릭터의 '자기 삶'(2026-10-02) — 대화가 없는 동안 캐릭터가 겪은 일. 세션마다(그 사용자와의 세계에서 보낸 하루).
 * 모델 제안 중 서버가 거른 것만 남는다(domain/character/life). 사용자 대화 원문은 없다.
 */
export const characterLifeEvents = pgTable('character_life_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  block: text('block_label').notNull(),
  kind: text('kind', { enum: ['work', 'errand', 'social', 'hobby', 'rest', 'incident', 'thought'] }).notNull(),
  summary: text('summary').notNull(),
  valence: real('valence').notNull(),
  intensity: real('intensity').notNull(),
  shareable: boolean('shareable').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ session: index('character_life_events_session_idx').on(t.sessionId, t.occurredAt) })).enableRLS()

/**
 * 사용자가 말한 자기 일정(2026-10-09) — "금요일에 면접" 같은 것. 기억 추출 작업이 뽑고 서버가 거른 것만 남는다.
 * cheer_at(전에 응원)·ask_at(끝난 뒤 "어땠어?")에 스케줄러가 먼저 연락할 기회로 쓴다. 보냈거나 판단을 마치면 cheered_at/asked_at 이 찍힌다.
 */
export const userMoments = pgTable('user_moments', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  sourceMessageId: uuid('source_message_id'),
  about: text('about').notNull(),
  eventAt: timestamp('event_at', { withTimezone: true }).notNull(),
  hasTime: boolean('has_time').notNull().default(false),
  cheerAt: timestamp('cheer_at', { withTimezone: true }),
  askAt: timestamp('ask_at', { withTimezone: true }).notNull(),
  cheeredAt: timestamp('cheered_at', { withTimezone: true }),
  askedAt: timestamp('asked_at', { withTimezone: true }),
  status: text('status', { enum: ['active', 'cancelled'] }).notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  uniq: uniqueIndex('user_moments_session_id_about_event_at_key').on(t.sessionId, t.about, t.eventAt),
  session: index('user_moments_session_idx').on(t.sessionId, t.eventAt).where(sql`${t.status} = 'active'`),
})).enableRLS()

export const characterDecisions = pgTable('character_decisions', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  revisionId: uuid('revision_id').notNull().references(() => characterRevisions.id, { onDelete: 'cascade' }),
  triggerKey: text('trigger_key').notNull(),
  mode: text('mode', { enum: ['shadow', 'live'] }).notNull(),
  decision: jsonb('decision').$type<AgencyDecision>().notNull(),
  providerMode: text('provider_mode').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ trigger: uniqueIndex('character_decisions_trigger_uniq').on(t.sessionId, t.triggerKey) })).enableRLS()

/** 상태 전이 원장(agency-core-transition-plan §3.4) — 서버가 승인·거부·보류한 변경 한 행. 대화 원문은 없다. */
export const stateTransitions = pgTable('state_transitions', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  triggerKey: text('trigger_key').notNull(),
  seq: integer('seq').notNull(),
  policyVersion: text('policy_version').notNull(),
  engine: text('engine', { enum: ['legacy', 'agency'] }).notNull(),
  revisionId: uuid('revision_id').references(() => characterRevisions.id, { onDelete: 'set null' }),
  decisionId: text('decision_id'),
  causeMessageId: uuid('cause_message_id'),
  actor: text('actor').notNull(),
  target: text('target'),
  field: text('field').notNull(),
  before: jsonb('before'),
  after: jsonb('after'),
  rule: text('rule').notNull(),
  status: text('status', { enum: ['applied', 'rejected', 'held'] }).notNull(),
  clock: text('clock', { enum: ['real', 'narrative'] }).notNull(),
  worldVersion: integer('world_version'),
  relationshipVersion: integer('relationship_version'),
  runtimeVersion: integer('runtime_version'),
  outcomeRef: text('outcome_ref'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  trigger: uniqueIndex('state_transitions_trigger_uniq').on(t.sessionId, t.triggerKey, t.seq),
  session: index('state_transitions_session_idx').on(t.sessionId, t.createdAt.desc()),
})).enableRLS()

/** 기억 후처리 작업(§3.5) — 응답 트랜잭션에 남고 워커가 세션 안 순서대로 처리한다. */
export const memoryJobs = pgTable('memory_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id, { onDelete: 'cascade' }),
  characterId: uuid('character_id').notNull().references(() => characters.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  requestId: uuid('request_id'),
  messageId: uuid('message_id').notNull(),
  throughTurn: integer('through_turn').notNull(),
  kind: text('kind', { enum: ['memory_extraction', 'memory_summary'] }).notNull(),
  version: text('version').notNull().default('memory-job:v1'),
  status: text('status', { enum: ['pending', 'running', 'done', 'failed', 'cancelled', 'superseded'] }).notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  leaseToken: uuid('lease_token'),
  errorCode: text('error_code'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}, t => ({
  message: uniqueIndex('memory_jobs_message_uniq').on(t.sessionId, t.messageId, t.kind),
  due: index('memory_jobs_due_idx').on(t.nextAttemptAt).where(sql`${t.status} in ('pending', 'running')`),
  session: index('memory_jobs_session_idx').on(t.sessionId, t.throughTurn, t.createdAt),
})).enableRLS()

/** 운영자 알림 상태 — 같은 알림을 몇 시간 안에 다시 보내지 않기 위한 마지막 발송 시각(lib/ops/alerts). */
export const opsAlerts = pgTable('ops_alerts', {
  key: text('key').primaryKey(),
  lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull(),
  detail: text('detail'),
}).enableRLS()

/** 정기 백업 기록 — 복원 검증을 통과한 백업마다 한 줄(packages/db/backup.ts). 36시간 넘게 없으면 운영자 알림. */
/** 크론 작업이 마지막으로 끝난 시각(10/3). /api/health 가 오래되면 실패로 알린다. */
export const opsHeartbeats = pgTable('ops_heartbeats', {
  name: text('name').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
})

export const opsBackupRuns = pgTable('ops_backup_runs', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  finishedAt: timestamp('finished_at', { withTimezone: true }).notNull().defaultNow(),
  snapshotAt: timestamp('snapshot_at', { withTimezone: true }).notNull(),
  dbTables: integer('db_tables').notNull(),
  dbRows: integer('db_rows').notNull(),
  dbBytes: integer('db_bytes').notNull(),
  files: integer('files').notNull(),
  fileBytes: bigint('file_bytes', { mode: 'number' }).notNull(),
}).enableRLS()

/**
 * 오리지널 스토리(10/15). 여러 인물·사건 6개·분기·연락석이 있는 작품 — 캐릭터 1명 대화방(roleplay_sessions)과 따로 산다.
 * stories 는 공개 정보만, story_private 는 서버만 읽는 정의(지시문·제작자 진실·조건)다. 공개 조회는 story_private 를 읽지 않는다.
 * seeded_hash = 시드가 마지막으로 쓴 내용의 해시. 지금 내용의 해시와 다르면 운영자가 직접 고친 것 — 시드가 덮어쓰지 않는다.
 */
export const stories = pgTable('stories', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  audience: text('audience', { enum: ['reverse_harem', 'bl'] }).notNull(),
  title: text('title').notNull(),
  public: jsonb('public').notNull(),
  /** 유저 공개 여부. 기본 비공개 — 공개는 운영자 확인 뒤. */
  isPublished: boolean('is_published').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  seededHash: text('seeded_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

export const storyPrivate = pgTable('story_private', {
  storyId: uuid('story_id').primaryKey().references(() => stories.id, { onDelete: 'cascade' }),
  definition: jsonb('definition').notNull(),
  seededHash: text('seeded_hash'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

/** 사용자 × 작품 × 회차. 새 회차를 시작하면 이전 회차는 archived(지우지 않음). 기억·상태는 회차 밖으로 새지 않는다. */
export const storyRuns = pgTable('story_runs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  storyId: uuid('story_id').notNull().references(() => stories.id, { onDelete: 'cascade' }),
  runNo: integer('run_no').notNull(),
  status: text('status', { enum: ['active', 'ended', 'archived'] }).notNull().default('active'),
  definitionVersion: integer('definition_version').notNull(),
  protagonist: jsonb('protagonist').notNull(),
  state: jsonb('state').notNull(),
  /** 낙관적 잠금 — 상태를 쓸 때마다 +1, 읽은 버전과 다르면 쓰지 않는다. */
  version: integer('version').notNull().default(0),
  lastSceneInputAt: timestamp('last_scene_input_at', { withTimezone: true }),
  /** 언베일이 이 회차에서 처음 켜진 시각 — 한 번 켜진 회차는 꺼도 성인 전용 모델로 이어진다. */
  adultSince: timestamp('adult_since', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  runNo: uniqueIndex('story_runs_no_uniq').on(t.userId, t.storyId, t.runNo),
  user: index('story_runs_user_idx').on(t.userId),
  live: uniqueIndex('story_runs_live_uniq').on(t.userId, t.storyId, sql`(${t.adultSince} is not null)`).where(sql`${t.status} <> 'archived'`),
})).enableRLS()

/** 턴 = 유저 입력 하나. client_turn_id 로 재시도·새로고침 중복을 막고, 회차당 진행 중 턴은 하나(동시 요청 차단). */
export const storyTurns = pgTable('story_turns', {
  id: uuid('id').primaryKey().defaultRandom(),
  runId: uuid('run_id').notNull().references(() => storyRuns.id, { onDelete: 'cascade' }),
  clientTurnId: text('client_turn_id').notNull(),
  channel: text('channel', { enum: ['scene', 'dm'] }).notNull(),
  thread: text('thread'),
  inputHash: text('input_hash').notNull(),
  status: text('status', { enum: ['running', 'done', 'failed'] }).notNull().default('running'),
  baseVersion: integer('base_version').notNull(),
  result: jsonb('result'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
}, t => ({
  client: uniqueIndex('story_turns_client_uniq').on(t.runId, t.clientTurnId),
  running: uniqueIndex('story_turns_running_uniq').on(t.runId).where(sql`${t.status} = 'running'`),
})).enableRLS()

export const storyMessages = pgTable('story_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  runId: uuid('run_id').notNull().references(() => storyRuns.id, { onDelete: 'cascade' }),
  turnId: uuid('turn_id').references(() => storyTurns.id, { onDelete: 'set null' }),
  channel: text('channel', { enum: ['scene', 'dm'] }).notNull(),
  /** 연락석 대화면 인물 키 */
  thread: text('thread'),
  role: text('role', { enum: ['user', 'scene', 'character', 'system'] }).notNull(),
  speaker: text('speaker'),
  content: text('content').notNull(),
  blocks: jsonb('blocks'),
  contactId: uuid('contact_id'),
  readAt: timestamp('read_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  run: index('story_messages_run_idx').on(t.runId, t.createdAt),
  thread: index('story_messages_thread_idx').on(t.runId, t.thread, t.createdAt.desc(), t.id.desc()).where(sql`${t.channel} = 'dm'`),
})).enableRLS()

/** 상태 변경 원장 — 모든 변경·거부에 원인 턴·메시지가 붙는다. */
export const storyChanges = pgTable('story_changes', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  runId: uuid('run_id').notNull().references(() => storyRuns.id, { onDelete: 'cascade' }),
  turnId: uuid('turn_id').references(() => storyTurns.id, { onDelete: 'set null' }),
  messageId: uuid('message_id'),
  kind: text('kind').notNull(),
  detail: jsonb('detail').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ run: index('story_changes_run_idx').on(t.runId, t.id) })).enableRLS()

/** 연락석 예약. (run, key) 고유 — 같은 규칙은 회차에 한 번. 발송 직전에 게이트를 다시 본다. */
export const storyContacts = pgTable('story_contacts', {
  id: uuid('id').primaryKey().defaultRandom(),
  runId: uuid('run_id').notNull().references(() => storyRuns.id, { onDelete: 'cascade' }),
  ruleId: text('rule_id').notNull(),
  key: text('key').notNull(),
  speaker: text('speaker').notNull(),
  status: text('status', { enum: ['pending', 'sent', 'cancelled'] }).notNull().default('pending'),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  scheduledScene: integer('scheduled_scene').notNull(),
  causeTurnId: uuid('cause_turn_id'),
  reason: text('reason'),
  messageId: uuid('message_id'),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  key: uniqueIndex('story_contacts_key_uniq').on(t.runId, t.key),
  due: index('story_contacts_due_idx').on(t.dueAt).where(sql`${t.status} = 'pending'`),
})).enableRLS()

/** 스토리 외부 알림. 메시지 저장과 같은 트랜잭션에서 구독별로 적재한다. */
export const storyPushJobs = pgTable('story_push_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  contactId: uuid('contact_id').notNull().references(() => storyContacts.id, { onDelete: 'cascade' }),
  subscriptionId: uuid('subscription_id').notNull().references(() => pushSubscriptions.id, { onDelete: 'cascade' }),
  status: text('status', { enum: ['pending', 'sending', 'sent', 'cancelled', 'failed'] }).notNull().default('pending'),
  attempts: integer('attempts').notNull().default(0),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
  leaseUntil: timestamp('lease_until', { withTimezone: true }),
  leaseToken: uuid('lease_token'),
  errorCode: text('error_code'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  subscription: index('story_push_jobs_subscription_idx').on(t.subscriptionId),
  contactSubscription: uniqueIndex('story_push_jobs_contact_subscription_uniq').on(t.contactId, t.subscriptionId),
  due: index('story_push_jobs_due_idx').on(t.nextAttemptAt).where(sql`${t.status} in ('pending', 'sending')`),
})).enableRLS()

/** Private short-utterance queue/cache. Only backend DB access; no Data API grants. */
const speechBytes = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' })
export const speechSynthesisJobs = pgTable('speech_synthesis_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id,{onDelete:'cascade'}),
  sessionId: uuid('session_id').notNull().references(() => roleplaySessions.id,{onDelete:'cascade'}),
  messageId: uuid('message_id').notNull().references(() => messages.id,{onDelete:'cascade'}),
  cacheKey: text('cache_key').notNull().unique(), part: integer('part').notNull(),
  modelVersion:text('model_version').notNull(), referenceVersion:text('reference_version').notNull(),
  payload:jsonb('payload').notNull(), state:text('state',{enum:['queued','running','done','failed','uncertain']}).notNull().default('queued'),
  reservationMicroUsd:bigint('reservation_micro_usd',{mode:'number'}).notNull(),
  leaseToken:uuid('lease_token'),leaseUntil:timestamp('lease_until',{withTimezone:true}),
  audio:speechBytes('audio'),contentType:text('content_type'),errorCode:text('error_code'),
  createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),finishedAt:timestamp('finished_at',{withTimezone:true}),
},t=>({due:index('speech_jobs_due_idx').on(t.createdAt).where(sql`${t.state}='queued'`),usage:index('speech_jobs_usage_idx').on(t.userId,t.createdAt),daily:index('speech_jobs_daily_idx').on(t.createdAt),session:index('speech_jobs_session_idx').on(t.sessionId),message:index('speech_jobs_message_idx').on(t.messageId)})).enableRLS()

/** No cascading FK: content deletion cannot clear spend or an in-flight GPU lease. */
export const speechSynthesisUsage = pgTable('speech_synthesis_usage', {
  jobId:uuid('job_id').primaryKey(),userKey:text('user_key').notNull(),
  reservationMicroUsd:bigint('reservation_micro_usd',{mode:'number'}).notNull(),
  state:text('state',{enum:['queued','running','uncertain','finished']}).notNull().default('queued'),
  leaseToken:uuid('lease_token'),leaseUntil:timestamp('lease_until',{withTimezone:true}),
  createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
},t=>({user:index('speech_usage_user_idx').on(t.userKey,t.createdAt),daily:index('speech_usage_daily_idx').on(t.createdAt),active:index('speech_usage_active_idx').on(t.state).where(sql`${t.state} in ('running','uncertain')`)})).enableRLS()

/**
 * 11/11 창작 보상 출금 신청(3단계). 신청하는 순간 그만큼의 창작 보상 토큰을 지갑에서 빼고(ledgerId — 거절하면 되돌린다),
 * 운영자가 직접 송금한 뒤 paid 로 표시한다. 금액은 신청 때의 환율·세율로 고정한다.
 * 주민등록번호는 원천징수(지급명세서) 때문에 받으며 rrnSealed 에 암호화해서만 둔다(@miro/db sealPii).
 */
export const creatorPayouts = pgTable('creator_payouts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  tokens: integer('tokens').notNull(),
  grossKRW: integer('gross_krw').notNull(),
  /** 원천징수 — 소득세(3%)와 지방소득세(0.3%)를 따로 둔다: 신고서와 납부처가 다르다(국세청·지방자치단체). */
  incomeTaxKRW: integer('income_tax_krw').notNull(),
  localTaxKRW: integer('local_tax_krw').notNull(),
  netKRW: integer('net_krw').notNull(),
  realName: text('real_name').notNull(),
  rrnSealed: text('rrn_sealed').notNull(),
  bank: text('bank').notNull(),
  accountNumber: text('account_number').notNull(),
  ledgerId: uuid('ledger_id').notNull().references(() => usageLedger.id),
  status: text('status', { enum: ['requested', 'paid', 'rejected'] }).notNull().default('requested'),
  note: text('note').notNull().default(''),
  decidedBy: uuid('decided_by').references(() => adminUsers.id),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ userIdx: index('creator_payouts_user_idx').on(t.userId, t.createdAt) }))

/* ── 12/5 월드챗: 캐릭터챗과 별개 제품. 미로는 개념 없는 기본 단위만 알고, 의미는 제작자 폴더(files)에만 있다. ── */
export const wcWorlds = pgTable('wc_worlds', {
  id: uuid('id').primaryKey().defaultRandom(),
  creatorId: uuid('creator_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  adult: boolean('adult').notNull().default(false),
  status: text('status', { enum: ['draft', 'public', 'hidden'] }).notNull().default('draft'),
  currentVersionId: uuid('current_version_id'),
  /** 전역 변수(state.json global 범위) — 이 월드의 모든 플레이어가 함께 쓴다. 쓸 때는 행 잠금 후 효과를 다시 적용한다. */
  global: jsonb('global').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

/** 월드 폴더 한 벌(텍스트 파일 경로 → 내용)과 역할별 화면 번들(종류 → JS). */
export const wcVersions = pgTable('wc_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  worldId: uuid('world_id').notNull().references(() => wcWorlds.id, { onDelete: 'cascade' }),
  version: text('version').notNull(),
  files: jsonb('files').$type<Record<string, string>>().notNull(),
  bundles: jsonb('bundles').$type<Record<string, string>>().notNull().default({}),
  checkReport: jsonb('check_report'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ ver: uniqueIndex('wc_versions_world_id_version_key').on(t.worldId, t.version) })).enableRLS()

/** 삶 = 세이브 하나. 죽으면 ended 로 남고 새 삶을 연다(되돌리기 없음). life = 엔진 Life 그대로. */
export const wcLives = pgTable('wc_lives', {
  id: uuid('id').primaryKey().defaultRandom(),
  worldId: uuid('world_id').notNull().references(() => wcWorlds.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  versionId: uuid('version_id').notNull().references(() => wcVersions.id),
  life: jsonb('life').notNull(),
  status: text('status', { enum: ['alive', 'ended'] }).notNull().default('alive'),
  /** 낙관적 잠금 — 쓸 때마다 +1. */
  version: integer('version').notNull().default(0),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp('ended_at', { withTimezone: true }),
  /** 다른 유저가 참여자로 들어오는 것을 허용(플레이어가 켠다). */
  participantsOpen: boolean('participants_open').notNull().default(false),
  /** 지원·자동 매칭을 묻지 않고 받는다. */
  autoAccept: boolean('auto_accept').notNull().default(false),
  /** 마지막으로 기억을 뽑은 시각 — 그 뒤 턴이 쌓이면 다시 뽑는다. */
  memoryAt: timestamp('memory_at', { withTimezone: true }),
  /** 공유 세계 인스턴스(여러 플레이어가 함께 사는 삶). user_id 는 제작자. */
  shared: boolean('shared').notNull().default(false),
}, t => ({
  alive: uniqueIndex('wc_lives_alive_uniq').on(t.userId, t.worldId).where(sql`${t.status} = 'alive' and not ${t.shared}`),
  sharedAlive: index('wc_lives_shared_idx').on(t.worldId).where(sql`${t.status} = 'alive' and ${t.shared}`),
})).enableRLS()

/** 한 묶음(채팅 턴·화면 조작·돌아옴 계산). client_turn_id 로 재시도 중복을 막는다. */
export const wcTurns = pgTable('wc_turns', {
  id: uuid('id').primaryKey().defaultRandom(),
  lifeId: uuid('life_id').notNull().references(() => wcLives.id, { onDelete: 'cascade' }),
  clientTurnId: text('client_turn_id').notNull(),
  actor: text('actor').notNull(),
  input: text('input'),
  aiText: text('ai_text'),
  result: jsonb('result'),
  warden: integer('warden').notNull().default(0),
  status: text('status', { enum: ['running', 'done', 'failed'] }).notNull().default('running'),
  error: text('error'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({
  client: uniqueIndex('wc_turns_life_id_client_turn_id_key').on(t.lifeId, t.clientTurnId),
  running: uniqueIndex('wc_turns_running_uniq').on(t.lifeId, t.actor).where(sql`${t.status} = 'running'`),
  life: index('wc_turns_life_idx').on(t.lifeId, t.createdAt),
})).enableRLS()

/** 참여자 = 다른 유저가 그 월드의 참여자 종류로 플레이어의 삶에 들어온 자리. 들어오는 쪽·받는 쪽 모두 동의해야 active. */
export const wcParticipants = pgTable('wc_participants', {
  id: uuid('id').primaryKey().defaultRandom(),
  lifeId: uuid('life_id').notNull().references(() => wcLives.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  nickname: text('nickname').notNull(),
  profile: text('profile').notNull().default(''),
  status: text('status', { enum: ['pending', 'active', 'declined', 'left', 'kicked', 'ended'] }).notNull().default('pending'),
  via: text('via', { enum: ['invite', 'apply', 'auto_match', 'creator_pick', 'shared'] }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  joinedAt: timestamp('joined_at', { withTimezone: true }),
  lastActiveAt: timestamp('last_active_at', { withTimezone: true }).notNull().defaultNow(),
  lastProxyAt: timestamp('last_proxy_at', { withTimezone: true }),
}, t => ({
  live: uniqueIndex('wc_participants_live_uniq').on(t.lifeId, t.userId).where(sql`${t.status} in ('pending', 'active')`),
  user: index('wc_participants_user_idx').on(t.userId, t.status),
})).enableRLS()

export const wcInvites = pgTable('wc_invites', {
  token: text('token').primaryKey(),
  lifeId: uuid('life_id').notNull().references(() => wcLives.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}).enableRLS()

export const wcInviteBlocks = pgTable('wc_invite_blocks', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()

/** 월드챗 기억 — owner 'world' = 이 삶의 사실, 주민 id = 그 주민이 아는 것(소문은 share_memory 로 옮겨진다). */
export const wcMemories = pgTable('wc_memories', {
  id: uuid('id').primaryKey().defaultRandom(),
  lifeId: uuid('life_id').notNull().references(() => wcLives.id, { onDelete: 'cascade' }),
  owner: text('owner').notNull(),
  type: text('type').notNull(),
  content: text('content').notNull(),
  importance: real('importance').notNull().default(0.5),
  persistence: real('persistence').notNull().default(0.5),
  tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
  embedding: real('embedding').array(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ life: index('wc_memories_life_idx').on(t.lifeId, t.owner, t.createdAt) })).enableRLS()

/** 제작자 배치(creator_pick) 링크와 배치 인원. */
export const wcPoolLinks = pgTable('wc_pool_links', {
  token: text('token').primaryKey(),
  worldId: uuid('world_id').notNull().references(() => wcWorlds.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
}).enableRLS()
export const wcPool = pgTable('wc_pool', {
  worldId: uuid('world_id').notNull().references(() => wcWorlds.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  nickname: text('nickname').notNull(),
  profile: text('profile').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, t => ({ pk: primaryKey({ columns: [t.worldId, t.userId, t.kind] }) })).enableRLS()
