import { SETTING_LIMITS, UI_PLACES, UI_WHEN, componentShape, normalizeConds } from '@miro/domain'
import { parseLooks, parseStage } from '@/lib/ui-screens'
import type { CastProfile } from '@miro/domain'
import { parseIntroDialogue } from '@/lib/intro-dialogue'
import { isStoredImageUrl, normalizeSituationImages } from '@/lib/situation-images'
import { normalizeBgm, type Bgm } from '@/lib/bgm'
import { normalizeCustomScenes } from '@/lib/photo-scenes'
import { normalizePresetPersonas, type CharacterEnding, type CharacterStat } from '@miro/domain'
import { CHARACTER_MEDIA, type CharacterMedia } from '@miro/config'
import { BONDING_CURVES, loreLimit, normalizeLore, parseRelationshipProfile } from '@miro/domain'
import type { ArchiveDoc, CharacterCommand, SceneExtra, UiComponent } from '@miro/db'
import { searchNeedle } from '@/lib/search-params'
import { isOwnImageUrl } from '@/lib/storage/own-url'
import { dropImageCodes, pullImageCodes } from '@/lib/image-codes'
export { MOODS } from '@/lib/genres'
import { RELATIONS } from '@/lib/genres'
/** 생각 5단계(10/28) 중 기본(low)보다 깊은 것만 저장한다. */
const THINK = ['medium', 'high', 'xhigh', 'max']

/** 등록 전 테스트 채팅의 턴 수 — 한 초안에서 사용자가 보낼 수 있는 메시지 수(assist.ts·test-chat.tsx). */
export const TEST_CHAT_LIMIT = 10
/** 11/13 성적 설정 글자 수. */
export const INTIMACY_LIMIT = 1500
/** 명령어 한도(10/19) — 캐릭터당 개수, 이름·설명·지시 글자 수. 라이브러리(commands.ts)도 같은 값을 쓴다. */
export const COMMAND_LIMITS = { count: 20, name: 12, hint: 40, prompt: 400 } as const
/** 명령어 목록 JSON 을 한도 안으로 읽는다. 모양이 이상하면 빈 목록. */
export function parseCommands(raw: string): CharacterCommand[] {
  let items: unknown
  try { items = JSON.parse(raw || '[]') } catch { return [] }
  if (!Array.isArray(items)) return []
  const seen = new Set<string>()
  return items.flatMap((item): CharacterCommand[] => {
    if (!item || typeof item !== 'object') return []
    const { name, hint, prompt, sourceId } = item as Record<string, unknown>
    if (typeof name !== 'string' || typeof prompt !== 'string') return []
    const cleanName = name.trim().replace(/^\//, '').replace(/\s+/g, '').slice(0, COMMAND_LIMITS.name)
    const cleanPrompt = prompt.trim().slice(0, COMMAND_LIMITS.prompt)
    if (!cleanName || !cleanPrompt || seen.has(cleanName)) return []
    seen.add(cleanName)
    return [{ name: cleanName, hint: typeof hint === 'string' ? hint.trim().slice(0, COMMAND_LIMITS.hint) : '', prompt: cleanPrompt,
      ...(typeof sourceId === 'string' && /^[0-9a-f-]{36}$/i.test(sourceId) ? { sourceId } : {}) }]
  }).slice(0, COMMAND_LIMITS.count)
}
export const STAGES = ['stranger', 'acquaintance', 'professional', 'friend', 'ambiguous', 'flirting', 'rivalry', 'distrust', 'conflict', 'dating', 'lover'] as const
export const CHANNELS = ['message', 'photo', 'voice_message', 'voice_call'] as const
export type ParsedCharacter = ReturnType<typeof parseCharacterForm>

/** 언베일 전용 명령어 표시(turn.ts 가 이 접두로 언베일 방에서만 실행한다). */
export const isUnveilCommand = (c: { hint: string }) => c.hint.startsWith('[언베일]')

/** 11/20 성인 인증 전(또는 미성년)은 언베일·성인 설정을 저장하지 않는다 — 만들기·편집 저장이 같이 쓴다. */
export function stripAdult(p: ParsedCharacter) {
  const c = p.character
  p.ensembleCast = p.ensembleCast.map(({ intimacy: _i, ...m }) => m)
  c.adultOnly = false
  c.intimacy = ''
  c.commands = c.commands.filter(x => !isUnveilCommand(x))
  // 12/4 보안: 언베일 표시만 떼면 그 사진·장면이 일반 방에 그대로 뜬다 — 표시가 붙은 항목은 버린다.
  c.situationImages = c.situationImages.filter(e => !e.adult)
  c.photoScenes = c.photoScenes.filter(s => !s.unveil)
}

/**
 * 만들기·편집이 같은 폼을 쓰므로 읽는 법도 하나다.
 * 비워 둔 칸은 스키마 기본값이 메운다 — 빈칸 때문에 저장이 막히면 안 된다.
 */
/** 12/19 사용자가 고칠 수 있는 저장 실패 — 운영에서는 던진 오류의 글이 가려져 화면이 원인을 몰랐다. 폼용 저장 액션이 이 코드로 돌려준다. */
export const SAVE_ERRORS = ['CHARACTER_FIELD_TOO_LONG', 'INTRO_INVALID', 'INTRO_TOO_LONG', 'IMAGE_UPLOAD_FAILED', 'NAME_REQUIRED', 'TITLE_REQUIRED', 'STARTING_CONTEXT_REQUIRED', 'PERSONALITY_REQUIRED'] as const
export type SaveError = (typeof SAVE_ERRORS)[number]
export const saveErrorOf = (e: unknown): SaveError | null => {
  const code = e instanceof Error ? e.message.split(':')[0]! : ''
  return (SAVE_ERRORS as readonly string[]).includes(code) ? code as SaveError : null
}

/** 12/26 비밀설정(characters.secret) 한도 — 소개와 같게. 다른 곳에서 옮겨온 긴 원고가 여기로 들어온다. */
export const SECRET_LIMIT = SETTING_LIMITS.secret, WORLD_LIMIT = SETTING_LIMITS.world   // 1/1 10,000·4,000 → 120,000자
/** 공식 작품이 쓰는 제목([여러 인물]·[히로인] 등)은 엔진이 인물 이름·진행 규칙으로 읽고, 그 이름이 말풍선·알림에 나간다. 유저가 같은 제목을 쓰면 괄호 모양만 바꿔 보통 글로 둔다(글자 수는 그대로). */
const plainSecret = (v: string): string =>
  v.replace(/\[((?:여러 인물|히로인|숨긴 사정|이야기 흐름|결말 갈래)[^\]\n]*)(\]?)/g, (_, title: string, close: string) => `【${title}${close && '】'}`)

export function parseCharacterForm(form: FormData, expectedType?: 'chat' | 'reality') {
  // 12/19 브라우저는 폼을 보낼 때 줄바꿈을 \r\n 으로 바꾼다 — 화면 카운터(1자)와 달리 2자로 세어, 줄바꿈 많은 긴 글이 저장 실패하거나 끝이 잘렸다.
  const s = (k: string): string => String(form.get(k) ?? '').replace(/\r\n?/g, '\n').trim()
  const orNull = (v: string): string | null => (v.length > 0 ? v : null)
  const clamp = (k: string, fallback: number): number => {
    if (!s(k)) return fallback
    const n = Number(s(k)); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback
  }
  const tags = (k: string, max: number, len: number): string[] =>
    s(k).split(',').map((t) => t.trim().slice(0, len)).filter(Boolean).slice(0, max)
  const oneOf = <T extends string>(k: string, allowed: readonly T[], fallback: T): T =>
    (allowed as readonly string[]).includes(s(k)) ? (s(k) as T) : fallback

  const publish = s('intent') !== 'draft'
  const rawType = s('experienceType')
  if (rawType !== 'chat' && rawType !== 'reality') throw new Error('INVALID_CHARACTER_TYPE')
  const experienceType: 'chat' | 'reality' = rawType
  if (expectedType && experienceType !== expectedType) throw new Error('CHARACTER_TYPE_IMMUTABLE')
  if (experienceType === 'chat' && [
    'contactEnabled', 'contactToggle', 'contactChanged', 'contactFrequency', 'initiativeLevel',
    'replyDelayMinutes', 'preferredChannel', 'callProbability', 'videoCallProbability',
    'photoProbability', 'voiceMessageProbability', 'activeHoursStart', 'activeHoursEnd', 'senderLabel',
    'stage', 'trust', 'attraction', 'relJealousy', 'protectiveness', 'emotionalDistance',
    'attachment', 'bonding', 'jealousy', 'initiative', 'emotionalExpression', 'agencyExplicitField',
    'relationshipProfile', 'relationshipProfileChanged',
  ].some(key => form.has(key))) throw new Error('CHARACTER_TYPE_SETTINGS_INVALID')

  const name = s('name')
  if (!name) throw new Error('NAME_REQUIRED')
  // 11/18 바베챗 수준으로: 이름 10→20자, 첫 장면 600→1,000자.
  if (name.length > 20 || s('title').length > 40 || s('personality').length > 10000 || s('startingContext').length > 1000) throw new Error('CHARACTER_FIELD_TOO_LONG')
  if (publish && !s('title')) throw new Error('TITLE_REQUIRED')
  if (publish && !s('startingContext')) throw new Error('STARTING_CONTEXT_REQUIRED')
  const personality = s('personality') || (publish ? '' : `${name}에 대한 설명은 아직 적히지 않았다.`)
  if (publish && !personality) throw new Error('PERSONALITY_REQUIRED')

  // 나이는 숫자로 제한하지 않는다 — "추정불가", "1000살" 처럼 캐릭터마다 다를 수 있다.
  // 12/29 '성인 이용자만'으로 고른 작품은 나이 칸(화면에 없다)이 비어 있으면 성인으로 적는다 — 비어 있으면 언베일 관문(만 19세 이상 캐릭터)을 못 지난다. 적힌 나이는 그대로 둔다.
  const age = orNull(s('age').slice(0, 20)) ?? (s('adultOnly') === '1' ? '만 19세 이상' : null)


  // 상황 예시 — DialogueEditor 가 JSON 으로 싣는다. 모양이 이상하면 버린다.
  let sampleDialogue: Array<{ role: 'character' | 'user' | 'narrator'; text: string }> = []
  try {
    const raw = JSON.parse(s('sampleDialogue') || '[]') as unknown
    if (Array.isArray(raw)) {
      sampleDialogue = raw
        .filter((t): t is { role: string; text: string } => typeof t === 'object' && t !== null && typeof (t as { text?: unknown }).text === 'string')
        .filter((t) => t.role === 'character' || t.role === 'user' || t.role === 'narrator')
        .map((t) => ({ role: t.role as 'character' | 'user' | 'narrator', text: t.text.trim().slice(0, 500) }))
        .filter((t) => t.text).slice(0, 20)
    }
  } catch { /* 빈 배열 */ }

  // 로어북 — LoreEditor 가 JSON 으로 싣는다. 모양이 이상하면 버린다(상황 예시와 같은 규칙).
  let lore: ReturnType<typeof normalizeLore> = []
  try { lore = normalizeLore(JSON.parse(s('lore') || '[]')) } catch { /* 빈 배열 */ }

  // 분류·설정 탭(10/28) — 카테고리 하나 + 해시태그(최대 10). 해시태그 중 관계 태그 목록에 있는 것은 관계 태그 칸으로,
  // 나머지(장르·직접 입력)는 카테고리 뒤에 붙여 장르 칸으로 — 홈 장르·관계 필터와 카드 해시태그가 예전 칸을 그대로 읽는다.
  const hashtags = tags('hashtags', 10, 20)
  const relationSet = new Set<string>(RELATIONS)
  const relationshipKeywords = hashtags.filter(h => relationSet.has(h))
  const moodSource = [s('category').slice(0, 20), ...hashtags.filter(h => !relationSet.has(h))].filter(Boolean).join(',')

  let situationImages: ReturnType<typeof normalizeSituationImages> = []
  try { situationImages = normalizeSituationImages(JSON.parse(s('situationImages') || '[]')) } catch { /* 빈 배열 */ }
  let bgm: Bgm[] = []
  try { bgm = normalizeBgm(JSON.parse(s('bgm') || '[]')) } catch { /* 빈 배열 */ }
  let photoScenes: ReturnType<typeof normalizeCustomScenes> = []
  try { photoScenes = normalizeCustomScenes(JSON.parse(s('photoScenes') || '[]')) } catch { /* 빈 배열 */ }
  let presetPersonas: ReturnType<typeof normalizePresetPersonas> = []
  try { presetPersonas = normalizePresetPersonas(JSON.parse(s('presetPersonas') || '[]')) } catch { /* 빈 배열 */ }
  // 상태창·스탯(11/10) — 스탯은 최대 7개, 이름 있는 것만, 최소 ≤ 기본 ≤ 최대로 맞춘다.
  let endings: CharacterEnding[] = []
  try { endings = normalizeEndings(JSON.parse(s('endings') || '[]')) } catch { /* 빈 배열 */ }
  let archive: ArchiveDoc[] = []
  try { archive = normalizeArchive(JSON.parse(s('archive') || '[]')) } catch { /* 빈 배열 */ }
  let stats: CharacterStat[] = []
  try { stats = normalizeStats(JSON.parse(s('stats') || '[]')) } catch { /* 빈 배열 */ }

  const startingTime = orNull(s('startingTime').slice(0, 60))
  const initialRelationship = {
    stage: oneOf('stage', STAGES, 'stranger'),
    trust: clamp('trust', 30),
    attraction: clamp('attraction', 10),
    jealousy: clamp('relJealousy', 0),
    protectiveness: clamp('protectiveness', 20),
    emotionalDistance: clamp('emotionalDistance', 60),
    attachment: clamp('attachment', 10),
    // 작성자가 고른 친해지는 곡선만 남긴다. '자동'이면 비워 두고 실행할 때 성향값으로 정한다.
    ...((BONDING_CURVES as readonly string[]).includes(s('bonding')) ? { bonding: s('bonding') } : {}),
  }

  // 관계 성격표 — 작성자가 편집기에서 고쳤을 때만 싣는다. 안 고쳤으면 저장된 표(뒤에서 AI 가 만든 것일 수 있다)를 건드리지 않는다.
  // 값은 선택지 안으로만 들어온다(parseRelationshipProfile). 모양이 틀리면 고치지 않은 것으로 본다.
  let relationshipProfile: ReturnType<typeof parseRelationshipProfile> = null
  if (form.get('relationshipProfileChanged') === 'on') {
    try { relationshipProfile = parseRelationshipProfile(JSON.parse(s('relationshipProfile') || 'null')) } catch { /* 고치지 않은 것으로 본다 */ }
  }

  const character = {
    name,
    statusFormat: s('statusFormat').slice(0, 2000),
    stats,
    endings,
    archive,
    // 12/8 다른 플랫폼 이식 칸.
    rules: s('rules').slice(0, 5000),
    creatorComment: s('creatorComment').slice(0, 1000),
    commentsEnabled: form.get('commentsEnabled') !== '0',
    sceneExtras: sceneExtras(form),
    promptStyle: s('promptStyle') === 'strict' || s('promptStyle') === 'core' ? s('promptStyle') : 'standard',
    promptTemplate: ['roleplay', 'simulation', 'custom'].includes(s('promptTemplate')) ? s('promptTemplate') : '',
    profileDetails: s('profileDetails').slice(0, 2000),
    audienceAll: s('audienceAll') === '1',
    uiComponents: (() => { try { return normalizeUi(JSON.parse(s('uiComponents') || '[]')) } catch { return [] } })(),
    // 12/8 기록관 사이트 id — 형식만 여기서, 본인이 올린 것인지는 저장(actions)에서 ownedSite 로.
    archiveSite: /^[a-z0-9]{12}$/.test(s('archiveSite')) ? s('archiveSite') : null,
    // 12/8 공식 사이트 링크 — https 만.
    // 12/19 'mysite.com'·'http://…' 처럼 적어도 받는다(https 로 맞춤) — 전에는 말없이 버렸다.
    archiveLink: (() => { const v = s('archiveLink').replace(/^http:\/\//i, 'https://'); const u = v && !/^https:\/\//i.test(v) ? `https://${v}` : v; return /^https:\/\/[^\s]{4,300}$/.test(u) ? u : null })(),
    playGuide: s('playGuide').slice(0, 500),
    firstReplies: form.getAll('firstReplies').map(v => String(v).trim().slice(0, 200)).filter(Boolean).slice(0, 3),
    tagline: orNull(s('title')),
    age,
    nationality: orNull(s('nationality').slice(0, 60)),
    occupation: orNull(s('occupation').slice(0, 60)),
    mbti: orNull(s('mbti').toUpperCase().slice(0, 4)),
    personality,
    // 칸이 없는 폼(공식 작품, 배포 전에 열어 둔 화면)은 저장된 값을 건드리지 않는다.
    ...(form.has('secret') ? { secret: orNull(plainSecret(s('secret').slice(0, SECRET_LIMIT))) } : {}),
    hobbies: tags('hobbies', 6, 30),
    dislikes: tags('dislikes', 6, 30),
    jealousy: clamp('jealousy', 50),
    initiative: clamp('initiative', 50),
    emotionalExpression: clamp('emotionalExpression', 50),
    relationshipKeywords,
    startingContext: orNull(s('startingContext')),
    ...(startingTime ? { startingTime } : {}),
    // 11/12 인트로 상태창은 기본 도입부 첫 줄에 싣는다(새 칸 없이 같은 JSON).
    // 12/8 옮겨 온 인트로 속 이미지 코드({{img::x}} 등)는 저장할 때 그 줄의 사진으로 바꾼다(12/29 사진이 아직 없는 코드는 글에 그대로 둔다).
    // 12/29 코드만 있던 줄이 빠질 수 있어서, 상태창·장면 정보는 코드를 바꾼 뒤의 첫 줄에 붙인다(빠지는 줄에 붙으면 같이 사라진다).
    sampleDialogue: [...introImageCodes(sampleDialogue, situationImages), ...introImageCodes(parseIntroDialogue(s('introDialogue') || '[]'), situationImages).map((e, n) => (n === 0 && s('introStatus').trim() ? { ...e, status: s('introStatus').trim().slice(0, 2000) } : e)), ...extraScenes(form, situationImages)],
    lore, loreLimit: loreLimit(Number(s('loreLimit') || NaN)),
    situationImages,
    bgm,
    photoScenes,
    presetPersonas,
    personaGuide: s('personaGuide').slice(0, 300),
    personaRequired: s('personaRequired') === '1',
    adultOnly: s('adultOnly') === '1',
    // 11/13 성적 설정 — 언베일 방의 AI 지시문에만(화면 비공개).
    intimacy: s('intimacy').trim().slice(0, INTIMACY_LIMIT),
    // 권장 대화 설정(10/28) — 모델을 비우면 저장하지 않는다(서버 기본).
    // 생각(10/28) — 낮음은 지금 기본과 같아서 싣지 않는다. 모델을 비워도 생각만 고를 수 있다.
    // 12/19 출력량만 바꿔도 저장한다 — 모델·생각이 기본이면 통째로 버려 다시 열면 '보통 장면'이었다.
    recommendedChat: s('recommendedModel') || THINK.includes(s('recommendedThinking')) || s('recommendedPerModel').length > 2 || ['short', 'plus', 'long', 'saga'].includes(s('recommendedLength')) ? {
      model: s('recommendedModel').slice(0, 120), length: (['short', 'plus', 'long', 'saga'].includes(s('recommendedLength')) ? s('recommendedLength') : 'scene') as 'short' | 'scene' | 'plus' | 'long' | 'saga',
      ...(THINK.includes(s('recommendedThinking')) ? { thinking: s('recommendedThinking') as 'medium' | 'high' | 'xhigh' | 'max' } : {}),
      // 12/8 모델별 권장 출력량(베이비챗 개별 설정) — { 모델: 길이 }.
      ...(() => { try { const raw = JSON.parse(s('recommendedPerModel') || '{}') as Record<string, unknown>; const per = Object.fromEntries(Object.entries(raw).filter(([k, v]) => k.length <= 120 && typeof v === 'string' && ['short', 'scene', 'plus', 'long', 'saga'].includes(v)).slice(0, 30)) as Record<string, 'short' | 'scene' | 'plus' | 'long' | 'saga'>; return Object.keys(per).length ? { perModel: per } : {} } catch { return {} } })(),
    } : null,
    commands: parseCommands(s('commands')),
    // 홈 남성향/여성향(10/20). 기본 남성향(11/8).
    audience: (s('audience') === 'female' ? 'female' : 'male') as 'male' | 'female',
    initialRelationship,
    ...(relationshipProfile ? { relationshipProfile } : {}),
  }

  const moodByNeedle = new Map<string, string>()
  for (const value of moodSource.split(/[,·]/).map(value => value.trim().slice(0, 20)).filter(Boolean)) {
    const needle = searchNeedle(value)
    if (!moodByNeedle.has(needle)) moodByNeedle.set(needle, value)
    if (moodByNeedle.size === 11) break
  }
  const mood = [...moodByNeedle.values()]
  const world = { era: null, location: orNull(s('worldLocation').slice(0, 60)), genre: mood.length > 0 ? mood.join(' · ') : null, worldSetting: orNull(s('worldSetting').slice(0, WORLD_LIMIT)) }

  // 연락 성향. 스위치가 꺼지면 enabled=false — 엔진이 어떤 이유로도 먼저 연락하지 않는다.
  const delayN = Number(s('replyDelayMinutes'))
  // 캐릭터 유형(10/19): 대화만 / 몰입 모드(음성) / 몰입 모드(음성+영상). 통화 확률과는 무관하다(전화가 아니다).
  const media: CharacterMedia = oneOf('media', CHARACTER_MEDIA, 'text')
  const contact = {
    enabled: experienceType === 'reality' && form.get('contactEnabled') === 'on',
    contactFrequency: clamp('contactFrequency', 50),
    initiativeLevel: clamp('initiativeLevel', 50),
    replyDelayMinutes: Number.isInteger(delayN) && delayN >= 0 && delayN <= 1440 ? delayN : 5,
    preferredChannel: oneOf('preferredChannel', CHANNELS, 'message'),
    callProbability: clamp('callProbability', 30),
    videoCallProbability: clamp('videoCallProbability', 10),
    photoProbability: clamp('photoProbability', 20),
    voiceMessageProbability: clamp('voiceMessageProbability', 20),
    activeHoursStart: /^\d{2}:\d{2}$/.test(s('activeHoursStart')) ? s('activeHoursStart') : '08:00',
    activeHoursEnd: /^\d{2}:\d{2}$/.test(s('activeHoursEnd')) ? s('activeHoursEnd') : '23:00',
    presentation: { ...(orNull(s('senderLabel')) ? { senderLabel: s('senderLabel').slice(0, 30) } : {}), media },
  }

  // 외형. 사진이 이 값으로 같은 사람을 그린다.
  const face = (k: 'eyes' | 'nose' | 'jaw' | 'skin' | 'distinctive') => orNull(s(k).slice(0, 200))
  const visual = {
    baseFace: { eyes: face('eyes'), nose: face('nose'), jaw: face('jaw'), skin: face('skin'), distinctive: face('distinctive') },
    hair: { color: orNull(s('hairColor').slice(0, 200)), length: orNull(s('hairLength').slice(0, 200)), style: orNull(s('hairStyle').slice(0, 200)) },
    // 11/12 성별·체형 칸 삭제 — 비워 두면 사진을 처음 그릴 때 소개 글을 읽어 외형을 한 번 정한다(inferAppearance).
    bodyProfile: {},
    styleTags: tags('styleTags', 5, 40),
    expressionTendency: orNull(s('expression').slice(0, 200)),
  }

  return {
    experienceType,
    publish,
    // Only deliberate choices carry numeric authorship; hidden default values alone do not.
    agencyExplicitFields: [...new Set(form.getAll('agencyExplicitField').filter((field): field is string =>
      typeof field === 'string' && ['personality.jealousy', 'personality.initiative', 'personality.emotionalExpression'].includes(field)))],
    // 공식 목소리 ID. 지금 고를 수 있는 것인지는 저장할 때 서버가 DB 로 다시 본다(lib/voice.ts).
    voiceId: orNull(s('voiceId').slice(0, 40)),
    // 다인 작품(11/10) 등장인물별 목소리 — 이름 20자·20명까지. 목소리 id 는 저장할 때 서버가 다시 본다(lib/voice selectableEnsemble).
    ensembleVoices: parseEnsemble(s('ensembleVoices')),
    // 11/10 인물별 프로필 사진 — 우리 저장소에 올린 사진 URL 만.
    ensemblePhotos: Object.fromEntries(Object.entries(parseEnsemble(s('ensemblePhotos'), 500)).filter(([, v]) => isOwnImageUrl(v))),
    // 11/11 인물별 설정 — 소개 1000자·20명까지, 성향은 0~100 정수.
    ensembleCast: parseCast(s('ensembleCast')),
    startingTime,
    character, world, contact, visual, initialRelationship,
  }
}

/** 만들기 화면의 스탯 칸(JSON) → 저장할 스탯. 모양이 틀린 줄은 버리고, 범위를 바로잡는다. */
export function normalizeStats(raw: unknown): CharacterStat[] {
  if (!Array.isArray(raw)) return []
  const out: CharacterStat[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 20) : ''
    if (!name || out.some(x => x.name === name)) continue
    const n = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-99999, Math.min(99999, Math.round(v))) : d)
    let min = n(o.min, 0), max = n(o.max, 100)
    if (min > max) [min, max] = [max, min]
    const def = Math.min(max, Math.max(min, n(o.default, min)))
    const unit = typeof o.unit === 'string' && o.unit.trim() ? o.unit.trim().slice(0, 3) : undefined
    // 11/13 숨은 수치·구간별 행동 — 구간은 범위 안 from 으로, 최대 6개, 같은 from 은 하나만.
    const stages = (Array.isArray(o.stages) ? o.stages : []).flatMap((g: unknown) => {
      const x = (g ?? {}) as Record<string, unknown>
      const behavior = typeof x.behavior === 'string' ? x.behavior.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
      return behavior ? [{ from: Math.min(max, Math.max(min, n(x.from, min))), behavior }] : []
    }).filter((g, i, a) => a.findIndex(y => y.from === g.from) === i).sort((x, y) => x.from - y.from).slice(0, 6)
    const icon = typeof o.icon === 'string' ? [...o.icon.trim()].slice(0, 2).join('') : ''
    const color = typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : ''
    out.push({ name, min, max, default: def, ...(unit ? { unit } : {}), description: typeof o.description === 'string' ? o.description.trim().slice(0, 500) : '',
      ...(o.hidden === true ? { hidden: true as const } : {}), ...(stages.length ? { stages } : {}), ...(icon ? { icon } : {}), ...(color ? { color } : {}), ...(typeof o.scene === 'string' && o.scene.trim() ? { scene: o.scene.trim().slice(0, 12) } : {}) })
    if (out.length === 7) break
  }
  return out
}

/** 만들기 화면의 엔딩 칸(JSON) → 저장할 엔딩. 이름·조건이 있는 것만, 최대 10개, 최소 턴은 10 이상(크랙과 같다). */
export function normalizeEndings(raw: unknown): CharacterEnding[] {
  if (!Array.isArray(raw)) return []
  const out: CharacterEnding[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
    const name = str(o.name, 20), condition = str(o.condition, 500)
    if (!name || !condition || out.some(x => x.name === name)) continue
    const grade = (['N', 'R', 'SR', 'SSR'] as const).find(g => g === o.grade) ?? 'N'
    const minTurns = Math.max(10, Math.min(9999, Math.round(typeof o.minTurns === 'number' && Number.isFinite(o.minTurns) ? o.minTurns : 10)))
    const epilogue = str(o.epilogue, 1000), hint = str(o.hint, 20), image = str(o.image, 500)
    const statRules = (Array.isArray(o.statRules) ? o.statRules : []).flatMap((x: unknown) => {
      const r = (x ?? {}) as Record<string, unknown>
      const stat = typeof r.stat === 'string' ? r.stat.trim().slice(0, 20) : '', op = (['>=', '<=', '='] as const).find(v => v === r.op)
      return stat && op && typeof r.value === 'number' && Number.isFinite(r.value) ? [{ stat, op, value: r.value }] : []
    }).slice(0, 7)
    out.push({ name, grade, minTurns, condition, ...(epilogue ? { epilogue } : {}), ...(hint ? { hint } : {}), ...(image && isOwnImageUrl(image) ? { image } : {}),
      ...(statRules.length ? { statRules, statLogic: o.statLogic === 'or' ? 'or' as const : 'and' as const } : {}) })
    if (out.length === 10) break
  }
  return out
}

/** 12/8 작품 기록관 칸(JSON) → 저장할 문서. 제목·본문이 있는 것만, 최대 20개. 그림은 우리 저장소 주소만. */
export const ARCHIVE_LIMIT = 20
export function normalizeArchive(raw: unknown): ArchiveDoc[] {
  if (!Array.isArray(raw)) return []
  const out: ArchiveDoc[] = []
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
    const title = str(o.title, 40), body = str(o.body, 4000), image = str(o.image, 500)
    if (!title || !body) continue
    out.push({ title, body, ...(image && isOwnImageUrl(image) ? { image } : {}), ...(o.spoiler === true ? { spoiler: true as const } : {}) })
    if (out.length === ARCHIVE_LIMIT) break
  }
  return out
}

/** 화면 수와 코드 길이. 답 안에 그리는 JSX 는 20만 자, 버튼으로 여는 HTML 은 10만 자. */
// ponytail: 한 화면 100만 자, 작품 전체 300만 자 — 작품 행(characters)에 같이 실려 턴마다 읽힌다. 더 키우려면 코드를 따로 둔 표로.
export const UI_LIMITS = { items: 30, jsx: 1_000_000, html: 100_000, total: 3_000_000, guide: 1000, desc: 200, keywords: 8, looks: 12, css: 60_000 } as const
/** 12/8 커스텀 화면. 1/2 JSX 는 답 안에 그린다 — 태그 이름과 값은 보낸 것을 믿지 않고 코드에서 다시 읽는다(설명만 받는다). */
export function normalizeUi(raw: unknown): UiComponent[] {
  if (!Array.isArray(raw)) return []
  let total = 0
  const once = new Set<string>()
  let screens = 0   // 개수 한도는 화면에만 — 30개를 다 쓴 작품은 뒤에 붙는 모습과 공용 코드가 잘려 나갔다
  return raw.slice(0, UI_LIMITS.items + 20).flatMap((r): UiComponent[] => {
    const o = (r ?? {}) as Record<string, unknown>
    const kind = (['jsx', 'site', 'shared', 'strings', 'looks', 'stage', 'css'] as const).find(k => k === o.kind) ?? 'html' as const
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 30) : '', code = typeof o.code === 'string' ? o.code.slice(0, kind === 'html' ? UI_LIMITS.html : UI_LIMITS.jsx) : ''
    if (kind === 'site' && !/^[a-z0-9]{12}$/.test(code)) return []
    if (!code.trim() || (total += code.length) > UI_LIMITS.total) return []
    if (kind === 'looks') {
      if (once.has(kind)) return []
      once.add(kind)
      const looks = parseLooks(code)
      return looks.length ? [{ name: kind, kind, code: JSON.stringify(looks) }] : []
    }
    if (kind === 'stage') {
      const stage = once.has(kind) ? null : parseStage(code)
      once.add(kind)
      return stage ? [{ name: kind, kind, code: JSON.stringify(stage) }] : []
    }
    if (kind === 'css') { if (once.has(kind)) return []; once.add(kind); return [{ name: kind, kind, code: code.slice(0, UI_LIMITS.css) }] }
    if (kind === 'shared' || kind === 'strings') { if (once.has(kind)) return []; once.add(kind); return [{ name: kind, kind, code }] }
    if (kind === 'jsx') {
      const shape = componentShape(code)
      const desc = new Map((Array.isArray(o.props) ? o.props as Array<{ name?: unknown; desc?: unknown }> : []).flatMap(p => (p && typeof p.name === 'string' && typeof p.desc === 'string' && p.desc.trim() ? [[p.name, p.desc.trim().slice(0, UI_LIMITS.desc)] as const] : [])))
      const when = UI_WHEN.find(w => w === o.when) ?? 'button'
      const keywords = (Array.isArray(o.keywords) ? o.keywords : []).filter((k): k is string => typeof k === 'string').map(k => k.trim().slice(0, 30)).filter(Boolean).slice(0, UI_LIMITS.keywords)
      const place = UI_PLACES.find(p => p === o.place), conds = when === 'cond' ? normalizeConds(o.conds) : []
      return [{ name: name || shape?.tag || 'JSX', kind, code, when, ...(place && place !== 'reply' ? { place, ...(o.pin === true && when !== 'button' ? { pin: true as const } : {}) } : {}), ...(conds.length ? { conds } : {}), ...(shape ? { tag: shape.tag, props: shape.props.map(p => ({ ...p, ...(desc.has(p.name) ? { desc: desc.get(p.name)! } : {}) })) } : {}),
        ...(keywords.length ? { keywords } : {}), ...(typeof o.guide === 'string' && o.guide.trim() ? { guide: o.guide.trim().slice(0, UI_LIMITS.guide) } : {}) }]
    }
    const t = (o.tpl ?? null) as { type?: unknown; lines?: unknown; image?: unknown } | null
    const tpl: UiComponent['tpl'] | null = t && (t.type === 'choices' || t.type === 'card') && Array.isArray(t.lines) ? { type: t.type as 'choices' | 'card', lines: t.lines.filter((x): x is string => typeof x === 'string').map(x => x.slice(0, 200)).slice(0, 30) }
      : t && t.type === 'image' && typeof t.image === 'string' && isOwnImageUrl(t.image) ? { type: 'image' as const, image: t.image } : null
    return name ? [{ name, kind, code, ...(tpl ? { tpl } : {}) }] : []
  }).filter(u => once.has(u.kind) || ++screens <= UI_LIMITS.items)
}

/**
 * 12/8 인트로 줄의 이미지 코드 → 그 줄의 사진(image). 줄에 이미 사진이 있으면 코드만 지운다.
 * 12/29 코드만 있던 줄: 인트로 줄이고 사진을 찾았으면 사진만 있는 줄(글 '')로 남기고, 아니면 버린다 — 전엔 글 ' ' 로 저장해 다음 저장이 INTRO_INVALID 로 막혔다.
 * 12/29 사진을 못 찾은 코드는 지우지 않고 그 줄에 둔다 — 옮겨온 작품은 사진을 올리기 전에 먼저 저장돼 코드가 전부 지워졌고, 나중에 그 코드로 사진을 올려도 이어질 자리가 없었다.
 *   같은 코드의 사진을 올리고 다시 저장하면 여기서 사진으로 바뀐다. 남아 있는 코드는 보여 줄 때·AI 에게 줄 때 지운다(lib/image-codes dropImageCodes).
 */
function introImageCodes<T extends { text: string; image?: string; purpose?: 'intro' }>(lines: T[], images: Array<{ image: string; code?: string; keywords?: string[]; situation?: string }>): T[] {
  return lines.flatMap(l => {
    const p = pullImageCodes(l.text, images, true)
    if (p.text === l.text) return [l]
    if (!p.text && !(l.purpose === 'intro' && isStoredImageUrl(l.image || p.urls[0]))) return []
    // 글이 코드뿐인 줄(남겨 둔 코드 포함)에는 우리 저장소의 사진만 붙인다 — 못 찾은 코드가 글에 남게 되면서 '외부 주소 코드 + 못 찾은 코드'만 적은 줄이 위의 주소 검사를 지나갔다.
    return [{ ...l, text: p.text, ...(!l.image && p.urls[0] && (dropImageCodes(p.text) || isStoredImageUrl(p.urls[0])) ? { image: p.urls[0] } : {}) }]
  })
}

/** 12/8 시작 상황별 보조 프롬프트·플레이 가이드·추천 첫 답변 — 기본 시작('')은 scenePrompt 칸, 추가 시작 설정은 extraScene* 칸 순서대로. 빈 값은 싣지 않는다. */
function sceneExtras(form: FormData): Record<string, SceneExtra> {
  const one = (prompt: string, guide: string, replies: string, cast = ''): SceneExtra | null => {
    const r = replies.split('\n').map(x => x.trim().slice(0, 200)).filter(Boolean).slice(0, 3)
    const people = cast.split(',').map(x => x.trim().slice(0, 20)).filter(Boolean).slice(0, 20)
    const v = { ...(prompt.trim() ? { prompt: prompt.trim().slice(0, 1000) } : {}), ...(guide.trim() ? { guide: guide.trim().slice(0, 500) } : {}), ...(r.length ? { replies: r } : {}), ...(people.length ? { cast: people } : {}) }
    return Object.keys(v).length ? v : null
  }
  const out: Record<string, SceneExtra> = {}
  const main = one(String(form.get('scenePrompt') ?? ''), '', '')
  if (main) out[''] = main
  const names = form.getAll('extraScene').map(v => String(v).trim().slice(0, 12))
  const at = (key: string, n: number) => String(form.getAll(key)[n] ?? '')
  names.forEach((name, n) => { const v = name && one(at('extraScenePrompt', n), at('extraSceneGuide', n), at('extraSceneReplies', n), at('extraSceneCast', n)); if (v) out[name] = v })
  return out
}

/** 시작 설정 추가(11/10) — 이름과 인트로가 둘 다 있는 장면만. 장면 이름이 그 줄들의 scene 이 된다(소개 페이지의 시작 장면 고르기가 읽는다). */
function extraScenes(form: FormData, images: ReturnType<typeof normalizeSituationImages>) {
  const names = form.getAll('extraScene').map(v => String(v).trim().slice(0, 12))
  const dialogs = form.getAll('extraSceneDialogue').map(v => String(v))
  const field = (key: string, n: number, max: number) => String(form.getAll(key)[n] ?? '').trim().slice(0, max)
  return names.flatMap((scene, n) => {
    if (!scene || !dialogs[n]) return []
    const lines = introImageCodes(parseIntroDialogue(dialogs[n]!), images)
    // 장면 정보는 그 장면 첫 줄에 붙인다 — sceneOpening 이 거기서 읽는다.
    const context = field('extraSceneContext', n, 600), location = field('extraSceneLocation', n, 60), time = field('extraSceneTime', n, 20), status = field('extraSceneStatus', n, 2000)
    const meta = { ...(context ? { context } : {}), ...(location ? { location } : {}), ...(time ? { time } : {}), ...(status ? { status } : {}) }
    return lines.map((l, k) => ({ ...l, scene, ...(k === 0 ? meta : {}) }))
  }).slice(0, 300)
}

/** 다인 작품 등장인물 칸(JSON) → { 이름: 목소리 id }. 모양이 틀리면 빈 값(1:1). */
export function parseCast(raw: string): CastProfile[] {
  let o: unknown
  try { o = JSON.parse(raw || '[]') } catch { return [] }
  if (!Array.isArray(o)) return []
  const str = (v: unknown, n: number) => typeof v === 'string' ? v.trim().slice(0, n) : ''
  const pct = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 50
  const seen = new Set<string>()
  return o.slice(0, 20).flatMap((p: Record<string, unknown>) => {
    const name = str(p?.name, 20)
    if (!name || seen.has(name)) return []
    seen.add(name)
    return [{ name, intro: str(p.intro, 1000), age: str(p.age, 10), mbti: str(p.mbti, 4), nationality: str(p.nationality, 40), occupation: str(p.occupation, 60),
      jealousy: pct(p.jealousy), initiative: pct(p.initiative), emotionalExpression: pct(p.emotionalExpression),
      ...(str(p.intimacy, 800) ? { intimacy: str(p.intimacy, 800) } : {}) }]
  })
}

export function parseEnsemble(raw: string, max = 40): Record<string, string> {
  let o: unknown
  try { o = JSON.parse(raw || '{}') } catch { return {} }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(o as Record<string, unknown>).slice(0, 20)) {
    const name = k.trim().slice(0, 20)
    if (name && !(name in out)) out[name] = typeof v === 'string' ? v.slice(0, max) : ''
  }
  return out
}
