'use client'
import { introDialogue, introScenes, sampleDialogue } from '@/lib/intro-dialogue'
import { ContactSettings, RelationshipSettings } from './creation-settings'
import type { ProfileStatus } from './profile-settings'
import type { CastProfile, CharacterEnding, CharacterStat, RelationshipProfile } from '@miro/domain'
import type { ContactCapabilities } from '@/lib/reality/channels'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'motion/react'
import { GENDER_PRESETS, GENDER_TYPES } from '@miro/domain'
import { CreateHeader, CreateSidebar, StepNav, type CreateTab } from './header'
import { CreatePolicySheet } from './policy-sheet'
import { DetailPreview, snapshot, type Snapshot } from './preview'
import { ChoiceChips, Counter, CountedInput, CountedTextArea, DialogueEditor, ImagePicker, LabeledField, LoreEditor, PresetTags, Star, TagInput, box, fieldFont, fieldPad, type Step } from './form-parts'
import { SituationImagesEditor } from './situation-images-editor'
import { BgmEditor } from './bgm-editor'
import type { Bgm } from '@/lib/bgm'
import { PhotoScenesEditor } from './photo-scenes-editor'
import { PresetPersonasEditor } from './preset-personas-editor'
import { StatusEditor } from './status-editor'
import { INTIMACY_LIMIT, SECRET_LIMIT, WORLD_LIMIT } from './parse'
import { ExamplesEditor } from './examples-editor'
import { EndingsEditor } from './endings-editor'
import { ArchiveEditor } from './archive-editor'
import { UiComponentsEditor } from './ui-components-editor'
import { PerModelLengths } from './per-model-lengths'
import { TranslateButton } from './translate-button'
import { WebsiteBlock } from './website-block'
import type { ArchiveDoc, SceneExtra, UiComponent } from '@miro/db'
import { ExtraScenesEditor } from './extra-scenes-editor'
import type { UserPersona } from '@miro/domain'
import type { CustomPhotoScene } from '@/lib/photo-scenes'
import { Segmented, SelectField, StepSlider } from './settings-controls'
import { Button, TransitionLink, useToast } from '@/components/ui'
import { Sheet } from '@/components/ui/sheet'
import { useAccountProfile } from '@/components/account-profile-provider'
import { carbonPassNotice, openDraftRoom } from './actions'
import { CARBON_PASS_EVENT } from '@/components/carbon-pass-popup'
import { type VoiceOption } from './voice-list'
import { CastProfiles, CastVoices, MBTI_TYPES, castJson, castPhotosJson, castProfilesJson, type CastMember } from './cast-editor'
import { CommandEditor } from './command-editor'
import type { CharacterCommand } from '@miro/db'
import type { CharacterMedia } from '@miro/config'
// 11/12 해시태그 고르기 = 탐색 페이지 필터와 같은 목록(고른 태그가 탐색에서 그대로 걸린다).
import { DISCOVERY_GROUPS } from '@/lib/discovery-filters'
import { activeDraftKey, draftStorageKey, editStorageKey, hadNewPhotos, restoreDraft, restoreEdit, savedMark, serializableDraft, type KeptEdit } from './draft-storage'
import { uploadsDone, uploadsPending } from './upload-tracker'
import type { SaveError } from './parse'
import type { Creator } from '@/lib/creators'
import { CHARACTER_IMAGE_LIMIT } from '@/lib/storage/image-limit'
import { msg } from '@/lib/i18n'
import { useLanguage, useT } from '@/lib/i18n/client'

export type FormInitial = {
  name: string; title: string; worldSetting: string; age: string; mbti: string; nationality: string; occupation: string
  personality: string; hobbies: string[]; dislikes: string[]; mood: string[]; jealousy: number; initiative: number; emotionalExpression: number
  gender: string; build: string; height: string; detail: string
  /** 공식 목소리 ID. '' 이면 기본 목소리. */
  voiceId: string
  /** 다인 작품(11/10) 등장인물별 목소리 { 이름: 목소리 id, '' = 자동 }. 비어 있으면 1:1. */
  ensembleVoices?: Record<string, string>
  ensemblePhotos?: Record<string, string>
  ensembleCast?: CastProfile[]
  /** 11/13 성적 설정(언베일 방에서만 AI 에 전달). */
  intimacy?: string
  /** 12/26 비밀설정(characters.secret). undefined 면 칸을 그리지 않는다(공식 작품). */
  secret?: string | undefined
  /** 1/2 긴 비밀설정의 핵심 요약(지금 글로 만든 것만, 읽기 전용) — AI 가 글 앞부분 대신 늘 읽는 글을 작성자가 확인한다. */
  secretDigest?: string | undefined
  eyes: string; nose: string; jaw: string; skin: string; distinctive: string
  hairColor: string; hairLength: string; hairStyle: string; expression: string; styleTags: string[]
  stage: string; trust: number; attraction: number; emotionalDistance: number; attachment: number; protectiveness: number; relJealousy: number
  /** 친해지는 곡선. '' 이면 성향값으로 정한다. */
  bonding: string
  /** 관계 성격표 — 저장 때 AI 가 성격 설명에서 만들고 여기서 고친다. 만들기 화면에는 아직 없다. */
  relationshipProfile: RelationshipProfile | null
  profileStatus: ProfileStatus
  relationshipKeywords: string[]
  contactEnabled: boolean; contactFrequency: number; initiativeLevel: number; replyDelayMinutes: number
  activeHoursStart: string; activeHoursEnd: string; preferredChannel: string
  photoProbability: number; voiceMessageProbability: number; callProbability: number; videoCallProbability: number; senderLabel: string
  startingContext: string; worldLocation: string; startingTime: string; sampleDialogue: Array<{ role: 'character' | 'user' | 'narrator'; text: string; purpose?: 'intro' }>
  lore: Array<{ keywords: string[]; content: string; name?: string; scene?: string }>
  loreLimit?: number
  situationImages: Array<{ keywords: string[]; image: string }>
  bgm?: Bgm[]
  photoScenes?: CustomPhotoScene[]
  presetPersonas?: UserPersona[]
  personaGuide?: string
  personaRequired?: boolean
  /** 상태창·스탯(11/10, 크랙 INFO 블록) */
  statusFormat?: string
  stats?: CharacterStat[]
  /** 플레이 가이드·추천 첫 답변(11/10, 크랙 시작 설정) */
  playGuide?: string
  firstReplies?: string[]
  endings?: CharacterEnding[]
  /** 12/8 작품 기록관 문서. */
  archive?: ArchiveDoc[]
  /** 12/8 다른 플랫폼 이식 칸. */
  rules?: string
  creatorComment?: string
  commentsEnabled?: boolean
  sceneExtras?: Record<string, SceneExtra>
  uiComponents?: UiComponent[]
  promptStyle?: string
  promptTemplate?: string
  archiveLink?: string
  profileDetails?: string
  audienceAll?: boolean
  recommendedPerModel?: Record<string, string>
  /** 12/8 기록관 사이트(zip) — id 와 미리 보기 주소. */
  archiveSite?: { id: string; url: string } | null
  recommendedModel: string; recommendedLength: 'short' | 'scene' | 'plus' | 'long' | 'saga'; recommendedThinking: 'low' | 'medium' | 'high' | 'xhigh' | 'max'; adultOnly?: boolean
  /** 명령어(10/19) — 채팅에서 /이름 으로 부르는 한 턴 지시의 복사본. */
  commands: CharacterCommand[]
  /** 캐릭터 유형(10/19): 대화만 / 음성통화 / 음성+영상통화. */
  media: CharacterMedia
  /** 홈 남성향/여성향(10/20). */
  audience: 'female' | 'male'
  experienceType?: 'chat' | 'reality'
  /** 이미 저장된 사진 URL (편집 화면). 대표가 첫 번째. */
  images: string[]
}

/** 빈 폼. 숫자 기본값은 parse.ts 의 fallback 과 같아야 한다. */
export const EMPTY: FormInitial = {
  name: '', title: '', worldSetting: '', age: '', mbti: '', nationality: '', occupation: '',
  personality: '', secret: '', hobbies: [], dislikes: [], mood: [], jealousy: 50, initiative: 50, emotionalExpression: 50,
  gender: 'male', build: 'average', height: '', detail: '', voiceId: '',
  eyes: '', nose: '', jaw: '', skin: '', distinctive: '',
  hairColor: '', hairLength: '', hairStyle: '', expression: '', styleTags: [],
  stage: 'stranger', trust: 30, attraction: 10, emotionalDistance: 60, attachment: 10, protectiveness: 20, relJealousy: 0, bonding: '',
  relationshipProfile: null, profileStatus: 'none',
  relationshipKeywords: [],
  contactEnabled: true, contactFrequency: 50, initiativeLevel: 50, replyDelayMinutes: 5,
  activeHoursStart: '08:00', activeHoursEnd: '23:00', preferredChannel: 'message',
  photoProbability: 20, voiceMessageProbability: 20, callProbability: 30, videoCallProbability: 10, senderLabel: '',
  startingContext: '', worldLocation: '', startingTime: '', sampleDialogue: [], lore: [], situationImages: [], recommendedModel: '', recommendedLength: 'scene', recommendedThinking: 'low', commands: [], media: 'text', audience: 'male',
  images: [],
}

/**
 * 캐릭터 폼 — 만들기와 편집이 같은 화면이다 (명세서 2.2).
 * 탭은 보이기만 바꾼다 — 모든 칸이 DOM 에 남아 마지막에 한 번에 제출된다.
 * 등록 시 공개 여부를 선택할 수 있다. 임시저장은 항상 비공개다.
 */
type CharacterFormProps = {
  mode: 'create' | 'edit'
  experienceType: 'chat' | 'reality'
  creationId?: string
  userId?: string
  capabilities: ContactCapabilities & {characterVoice?:boolean}
  /** 운영자가 승인한 공식 목소리. 없으면 목소리 칸 자체를 보이지 않는다. */
  voices?: VoiceOption[]
  /** 권장 모델 후보(10/28) — 채팅에서 고를 수 있는 모델. */
  models?: Array<{ id: string; name: string }>
  draft?: boolean
  initial?: Partial<FormInitial>
  action: (form: FormData) => Promise<string | { error: SaveError }>
  closeHref: string
  /** 11/20 성인 인증(또는 생년월일로 성인)을 마친 사람만 '언베일 전용'·'성적 설정'을 쓴다. */
  adultAllowed?: boolean
  /** 11/20 편집 화면의 작품 삭제 — 지운 뒤 갈 곳을 돌려준다. */
  onDelete?: () => Promise<string>
  /** 12/26 초안 방에서 고치러 왔으면 임시저장 뒤 그 방으로 돌아간다. */
  returnTo?: string | undefined
  /** 12/29 미리보기가 상세와 같게 — 만든 사람 줄과 공식 작품의 표지 제목. */
  creator?: Creator | null
  slug?: string | null
  /** 12/26 이전 판(편집 화면). */
  versions?: { list: () => Promise<Array<{ id: string; at: string }>>; read: (id: string) => Promise<Array<[string, string]> | null> }
}

export function CharacterForm(props: CharacterFormProps) {
  const { mode, userId, experienceType, creationId } = props
  const t = useT()
  const key = mode === 'create' && userId && creationId ? draftStorageKey(userId, experienceType, creationId) : null
  const [restored, setRestored] = useState<Partial<FormInitial> | null>(mode === 'edit' ? {} : null)
  const [resume, setResume] = useState<Resume | null>(null)
  // 12/26 편집 화면에서 '이어서 쓰기'를 고르면 보관한 글로 폼을 새로 그린다. baseline = 저장된 글 그대로의 폼(고친 것이 있는지 견줄 기준).
  const [resumed, setResumed] = useState<{ n: number; initial: Partial<FormInitial>; baseline: string } | null>(null)
  useEffect(() => {
    if (!key || !userId || !creationId) return
    try {
      localStorage.setItem(activeDraftKey(userId, experienceType), creationId)
      const raw = localStorage.getItem(key)
      setRestored(raw ? restoreDraft(JSON.parse(raw) as Array<[string, string]>, experienceType) : {})
      // 12/19 빈 폼으로 들어왔는데 저장 안 한 다른 글이 이 기기에 남아 있으면 이어 쓸지 묻는다(이름이나 소개를 적은 것만).
      if (!raw) {
        const prefix = draftStorageKey(userId, experienceType, '')
        for (const other of Object.keys(localStorage)) {
          if (!other.startsWith(prefix) || other === key) continue
          const entries = JSON.parse(localStorage.getItem(other) ?? '[]') as Array<[string, string]>
          const value = (name: string) => entries.find(([k]) => k === name)?.[1]?.trim() ?? ''
          if (!value('name') && !value('characterIntro')) continue
          setResume({ id: other.slice(prefix.length), name: value('name').slice(0, 20), discard: () => { try { localStorage.removeItem(other) } catch { /* 저장소를 못 쓰면 그대로 둔다 */ } } })
          break
        }
      }
    } catch { setRestored({}) }
  }, [key, userId, creationId, experienceType])
  // 11/21 사용자: 글자 대신 가운데에 통통 튀는 점 세 개(인트로 '입력 중' 점과 같은 모양). 글자는 낭독기에만.
  if (mode === 'create' && restored === null) return <main id="main" className="page" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center' }}>
    <p role="status" style={{ margin: 0 }}><span className="sr-only">{t('작성 중인 내용을 불러오는 중...')}</span><span className="intro-typing" aria-hidden><span /><span /><span /></span></p>
  </main>
  return <CharacterFormBody key={resumed?.n ?? 0} {...props} initial={mode === 'create' ? restored ?? {} : resumed?.initial ?? props.initial} storageKey={key} resume={resume}
    savedBaseline={resumed?.baseline} onResumeEdit={(initial, baseline) => setResumed(prev => ({ n: (prev?.n ?? 0) + 1, initial, baseline }))} />
}

const footButton = { minHeight: 44, padding: '8px 16px', border: 0, background: 'none', color: 'var(--color-text-secondary)', fontSize: 'var(--font-caption)', cursor: 'pointer' } as const

/** 저장 실패 코드 → 무엇을 고칠지(12/19). */
const SAVE_ERROR_COPY: Record<SaveError, string> = {
  CHARACTER_FIELD_TOO_LONG: msg('글자 수가 넘는 칸이 있어요. 캐릭터 소개는 10,000자, 첫 장면은 1,000자까지예요.'),
  INTRO_INVALID: msg('인트로 대화를 읽지 못했어요. 줄은 100개까지예요.'),
  INTRO_TOO_LONG: msg('인트로 대화는 모두 합쳐 50,000자까지예요.'),
  IMAGE_UPLOAD_FAILED: msg('사진을 올리지 못했어요. 20MB 이하 사진으로 다시 골라 주세요.'),
  NAME_REQUIRED: msg('필수 칸이 비어 있어요. 이름·소개·첫 장면을 확인해 주세요.'),
  TITLE_REQUIRED: msg('필수 칸이 비어 있어요. 이름·소개·첫 장면을 확인해 주세요.'),
  STARTING_CONTEXT_REQUIRED: msg('필수 칸이 비어 있어요. 이름·소개·첫 장면을 확인해 주세요.'),
  PERSONALITY_REQUIRED: msg('필수 칸이 비어 있어요. 이름·소개·첫 장면을 확인해 주세요.'),
}
type Resume = { id: string; name: string; discard: () => void }

function CharacterFormBody({ mode, experienceType, creationId, userId, draft = false, initial, action, closeHref, capabilities, storageKey, voices = [], models = [], adultAllowed = false, onDelete, returnTo, versions, creator, slug, resume, savedBaseline, onResumeEdit }: CharacterFormProps & { storageKey: string | null; resume?: Resume | null; savedBaseline?: string | undefined; onResumeEdit: (initial: Partial<FormInitial>, baseline: string) => void }) {
  const [resumeHidden, setResumeHidden] = useState(false)
  const [secretNotice, setSecretNotice] = useState(false)
  const router = useRouter(), toast = useToast(), { refresh: refreshProfile } = useAccountProfile(null)
  const t = useT()
  const language = useLanguage()
  const i: FormInitial = { ...EMPTY, ...initial }
  const [tab, setTab] = useState<CreateTab>('profile')
  // 12/8 사용자: 올린 사이트는 오른쪽에 바로 띄운다(기록관 탭에선 작품 카드 미리보기 대신).
  const [sitePreview, setSitePreview] = useState<{ id: string; url: string } | null>(i.archiveSite ?? null)
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)
  const mountedRef = useRef(true)
  const [saveError, setSaveError] = useState('')
  const [deleteStep, setDeleteStep] = useState<'idle' | 'confirm' | 'busy'>('idle')
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  // 12/26 이미 게시한 작품을 처음 열 때 한 번 — 소개가 공개된다는 것과 숨길 칸이 생긴 것을 알린다(소개를 자동으로 옮기지는 않는다).
  const secretNoticeKey = `miro:secret-notice:${userId ?? ''}`
  const tellSecret = mode === 'edit' && !draft && experienceType === 'reality' && i.secret === ''
  useEffect(() => {
    try { setSecretNotice(tellSecret && !localStorage.getItem(secretNoticeKey)) } catch { /* 저장소를 못 쓰면 알리지 않는다 */ }
  }, [tellSecret, secretNoticeKey])

  // 필수 판정에 쓰는 값만 통제한다. 나머지는 uncontrolled — 제출 때 FormData 가 모은다.
  const [name, setName] = useState(i.name)
  // 캐릭터 소개 한 칸(10/19) — 저장은 그대로 둘(tagline·personality)로 나뉜다: 첫 줄이 40자 이내이고 아래에 글이 더 있으면 첫 줄이 카드의 한 줄 소개.
  // 12/19 소개 없이 임시저장하면 서버가 채워 두는 문장(parse.ts)은 소개가 아니다 — 그대로 두면 필수 검사를 통과해 그 문장으로 게시됐다.
  const [intro, setIntro] = useState(() => joinIntro(i.title, i.personality === `${i.name}에 대한 설명은 아직 적히지 않았다.` ? '' : i.personality))
  const { title, personality } = splitIntro(intro)
  const [startingContext, setStartingContext] = useState(i.startingContext)
  const [mbti, setMbti] = useState<string>(i.mbti)
  const [gender, setGender] = useState<string>(i.gender)
  const [build] = useState<string>(i.build)
  const [voiceId, setVoiceId] = useState<string>(i.voiceId)
  // 작품 형식(11/10 사용자): 1:1 = 캐릭터 한 명, 다인 = 여러 인물이 나오고 인물마다 목소리를 고정한다.
  // 11/11 인물마다 사진·소개·성향·고급 설정까지(ensembleCast) — 예전 작품은 이름·목소리·사진만 있다.
  // 12/26 저장 뒤 AI 가 목소리용으로 넣은 이름(lib/voice-cast)은 추가한 캐릭터가 아니다 — 소개에 친구 이름이 있는 1:1 작품이 '다인'으로 열리고 빈 소개를 요구해 저장이 막혔다.
  const [cast, setCast] = useState<CastMember[]>(() => Object.entries(i.ensembleVoices ?? {}).filter(([name]) => i.ensembleCast?.some(p => p.name === name) || i.ensemblePhotos?.[name]).map(([name, voice]) => ({ ...i.ensembleCast?.find(p => p.name === name), name, voice, ...(i.ensemblePhotos?.[name] ? { photo: i.ensemblePhotos[name] } : {}) })))
  // 12/8 인트로 '+ 추가' 버튼 — 적힌 값이 있는 칸은 처음부터 펼친다.
  const [adds, setAdds] = useState<Set<string>>(() => new Set([
    ...(introScenes(i.sampleDialogue).length > 1 ? ['scenes'] : []), ...(i.presetPersonas?.length ? ['persona'] : []), ...(i.playGuide?.trim() ? ['guide'] : []),
    ...(i.firstReplies?.some(r => r.trim()) ? ['replies'] : []), ...(i.sceneExtras?.['']?.prompt ? ['prompt'] : []), ...(i.archiveSite || i.archiveLink ? ['site'] : []),
  ]))
  const [castMode, setCastMode] = useState<'single' | 'multi'>(cast.length ? 'multi' : 'single')
  const [advanced, setAdvanced] = useState(false)
  // 11/21 사용자: 탭은 6개(프로필·시작·설정·사진·음악·등록·고급) — 명령어·먼저 연락하기·엔딩은 '고급' 탭에, 상태창은 '설정' 탭에(header.tsx TABS).
  const [media, setMedia] = useState<CharacterMedia>(i.media)
  // 12/29 대상(남성향/여성향)은 10/28 에 화면에서 빠진 뒤 숨은 값 '남성향'으로만 저장됐다 — 직접 만든 여성향 작품도 남성향 줄에 섞였다. 등록 탭 세부 설정에서 세 버튼(남성향·여성향·전체)으로 고른다.
  const [audience, setAudience] = useState(i.audience)
  const [audienceAll, setAudienceAll] = useState(!!i.audienceAll)
  const can = capabilities
  // 12/21 목소리 탭은 고를 목소리가 있을 때만 — 음성 재생이 멈춘 동안에도 목록은 온다(config voicePickEnabled).
  const hiddenTabs: CreateTab[] = voices.length ? [] : ['voice']
  const [hobbies, setHobbies] = useState(i.hobbies)
  const [dislikes, setDislikes] = useState(i.dislikes)
  // 자동 채우기(10/19)가 넣은 값. uncontrolled 칸은 key 를 바꿔 다시 그리며 defaultValue 로 받는다 — 빈 칸에만 넣으므로 적은 값을 덮지 않는다.
  const [gen] = useState<Partial<Record<string, string>>>({})
  const [genTags] = useState<Partial<Record<'styleTags' | 'relationshipKeywords', string[]>>>({})
  const [genIntro] = useState<Array<{ role: 'character'; text: string; purpose: 'intro' }> | null>(null)
  const g = (k: keyof FormInitial & string) => ({ key: `${k}:${gen[k] ?? ''}`, defaultValue: gen[k] ?? String(i[k] ?? '') })
  const gt = (k: 'styleTags' | 'relationshipKeywords') => ({ key: `${k}:${(genTags[k] ?? []).join(',')}`, defaultValue: genTags[k] ?? i[k] })
  // 소개 페이지 미리보기 — 탭을 열 때 폼을 한 번 읽는다. 칸을 전부 controlled 로 바꾸지 않는다.
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (!storageKey) return
    const form = formRef.current
    if (!form) return
    const save = () => {
      try { localStorage.setItem(storageKey, JSON.stringify(serializableDraft(form))); setKeepFailed(false) } catch { setKeepFailed(true) }
    }
    const queueSave = () => requestAnimationFrame(save)
    form.addEventListener('input', queueSave)
    form.addEventListener('change', queueSave)
    form.addEventListener('click', queueSave)
    window.addEventListener('pagehide', save)
    return () => {
      form.removeEventListener('input', queueSave)
      form.removeEventListener('change', queueSave)
      form.removeEventListener('click', queueSave)
      window.removeEventListener('pagehide', save)
    }
  }, [storageKey])
  // 12/26 편집 화면의 원고 지키기 — 고친 글을 이 기기에 보관하고, 다시 열면 어느 쪽으로 열지 묻는다(전에는 새로고침 한 번에 사라졌다).
  const editKey = mode === 'edit' && userId && creationId ? editStorageKey(userId, creationId) : null
  const baseline = useRef('')
  const savedRef = useRef(false)   // 저장·삭제가 끝난 뒤에는 다시 보관하지 않는다
  const [kept, setKept] = useState<KeptEdit | null>(null)
  const keptRef = useRef<KeptEdit | null>(null)   // 고르기 전에는 보관한 글을 덮거나 지우지 않는다
  const askKept = (next: KeptEdit | null) => { keptRef.current = next; setKept(next) }
  const [keepFailed, setKeepFailed] = useState(false)
  const [leaving, setLeaving] = useState<{ photos: boolean } | null>(null)
  const unsaved = (): Array<[string, string]> | null => {
    if (!editKey || savedRef.current || keptRef.current || !formRef.current) return null
    const entries = serializableDraft(formRef.current)
    return JSON.stringify(entries) === baseline.current ? null : entries
  }
  useEffect(() => {
    const form = formRef.current
    if (!editKey || !form) return
    baseline.current = savedBaseline ?? JSON.stringify(serializableDraft(form))
    if (savedBaseline === undefined) try {
      const stored = JSON.parse(localStorage.getItem(editKey) ?? 'null') as KeptEdit | null
      if (stored && JSON.stringify(stored.entries) !== baseline.current) askKept(stored)
    } catch { /* 읽지 못하면 저장된 글로 연다 */ }
    const save = () => {
      // 화면을 떠난 뒤 늦게 돌면 폼이 없다 — '바뀐 것 없음'으로 읽고 보관본을 지우지 않게 멈춘다.
      if (savedRef.current || keptRef.current || !formRef.current) return
      const entries = unsaved()
      try {
        if (entries) localStorage.setItem(editKey, JSON.stringify({ at: Date.now(), saved: savedMark(baseline.current), entries } satisfies KeptEdit))
        else localStorage.removeItem(editKey)
        setKeepFailed(false)
      } catch { setKeepFailed(true) }
    }
    const queueSave = () => requestAnimationFrame(save)
    // 창을 닫거나 새로고침할 때는 브라우저의 기본 확인만 쓴다.
    const warn = (e: BeforeUnloadEvent) => { if (unsaved()) { e.preventDefault(); e.returnValue = true } }
    for (const type of ['input', 'change', 'click']) form.addEventListener(type, queueSave)
    window.addEventListener('pagehide', save)
    window.addEventListener('beforeunload', warn)
    return () => {
      for (const type of ['input', 'change', 'click']) form.removeEventListener(type, queueSave)
      window.removeEventListener('pagehide', save)
      window.removeEventListener('beforeunload', warn)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editKey])
  const resumeKept = () => {
    if (!kept) return
    try { onResumeEdit(restoreEdit(kept.entries, initial ?? {}, experienceType), baseline.current) } catch { toast(msg('쓰던 글을 불러오지 못했어요.')) }
  }
  const dropKept = () => { try { if (editKey) localStorage.removeItem(editKey) } catch { /* 저장소를 못 쓰면 그대로 둔다 */ } askKept(null) }
  const saveAndLeave = () => {
    setLeaving(null)
    const button = formRef.current?.querySelector<HTMLButtonElement>(`button[type="submit"][value="${draft ? 'draft' : 'publish'}"]`)
    if (button) formRef.current!.requestSubmit(button)
    else toast(t('아직 필요: {items}', { items: missing.map(label => t(label)).join(' · ') }))
  }
  const [versionList, setVersionList] = useState<Array<{ id: string; at: string }> | 'loading' | null>(null)
  const useVersion = async (id: string) => {
    const entries = await versions?.read(id).catch(() => null)
    if (!entries) { toast(msg('이전 글을 불러오지 못했어요.')); return }
    setVersionList(null); toast(msg('그때 글로 채웠어요. 저장해야 바뀌어요.'))
    onResumeEdit(restoreEdit(entries, initial ?? {}, experienceType), baseline.current)
  }
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const refreshSnap = () => { if (formRef.current) setSnap((prev) => { if (prev) [prev.photo, ...prev.gallery].forEach(url => { if (url?.startsWith('blob:')) URL.revokeObjectURL(url) }); return snapshot(formRef.current!) }) }
  const openTab = (next: CreateTab) => {
    if (next === 'preview' || next === 'voice') refreshSnap()   // 목소리 탭의 주인공 카드에 지금 사진을 보이려고
    if (next !== tab) {
      depth.current++
      // Next 의 상태(__NA·트리)를 그대로 품어야 뒤로 갈 때 새로고침되지 않는다. 주소는 그대로.
      window.history.pushState({ ...window.history.state, createTab: next, createDepth: depth.current }, '')
    }
    setTab(next)
  }
  // 12/29 사용자: 위의 < 와 기기의 뒤로 가기 모두 만들기 안에서 직전에 보던 탭으로 — 탭을 옮길 때마다 방문 기록을 하나 쌓고, 뒤로 가면 그 기록의 탭을 연다. 더 돌아갈 탭이 없을 때만 나간다.
  const depth = useRef(0)
  const restoreTab = useRef<(next: CreateTab) => void>(() => {})
  restoreTab.current = next => {
    const to = desktop && next === 'preview' ? 'profile' : next
    if (to === 'preview' || to === 'voice') refreshSnap()
    setTab(to); window.scrollTo({ top: 0 })
  }
  useEffect(() => {
    const first = tab
    const onPop = (e: PopStateEvent) => {
      const state = e.state as { createTab?: CreateTab; createDepth?: number } | null
      depth.current = state?.createDepth ?? 0
      restoreTab.current(state?.createTab ?? first)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const stepBack = () => { if (!depth.current) return false; window.history.back(); return true }
  // 데스크톱(10/28, 위프·베이비챗식): 왼쪽 폼 + 오른쪽 고정 미리보기. 미리보기는 탭이 아니라 늘 보이고, 고칠 때마다(0.6초 뒤) 새로 그린다.
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)')
    const on = () => setDesktop(media.matches)
    on(); media.addEventListener('change', on)
    return () => media.removeEventListener('change', on)
  }, [])
  useEffect(() => {
    const form = formRef.current
    if (!desktop || !form) return
    if (tab === 'preview') setTab('profile')
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = () => { clearTimeout(timer); timer = setTimeout(refreshSnap, 600) }
    refreshSnap()
    form.addEventListener('input', later); form.addEventListener('change', later)
    return () => { clearTimeout(timer); form.removeEventListener('input', later); form.removeEventListener('change', later) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop])

  // 게시가 잠긴 이유를 이름으로 보여 준다(10/19) — 어느 칸이 비었는지 탭을 뒤지지 않게.
  // 분류·설정 탭(10/28) — 장르 칸의 첫 값이 카테고리 목록에 있으면 카테고리, 나머지 장르와 관계 태그는 해시태그.
  // 12/19 카테고리 칸은 화면에 없다 — 첫 장르('로맨스' 등)를 숨은 카테고리로 돌리면 해시태그에서 사라져, 하나만 고른 작품은 다시 열 때 '해시태그 필요'로 막혔다. 전부 해시태그로 보인다.
  const category = ''
  const initialHashtags = useMemo(() => [...i.mood, ...(genTags.relationshipKeywords ?? i.relationshipKeywords)].slice(0, 10),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [])
  const [hashtags, setHashtags] = useState<string[]>(initialHashtags)
  const hashtagCount = hashtags.length
  // 12/29 사용자: 이용 대상은 기본값 없이 직접 고른다. 게시 전(새 작품·임시저장)에는 '전체'로 저장돼 있어도 고르지 않은 것으로 본다 — 저장 칸이 참/거짓뿐이다.
  // 성인 인증 전인 제작자는 고를 것이 '전체'뿐이라 묻지 않는다. 성인 이용자만으로 게시한 작품은 전체로 되돌리지 못한다(수정 액션도 막는다).
  const adultLocked = mode === 'edit' && !draft && !!i.adultOnly
  const [adultOnly, setAdultOnly] = useState<'' | '0' | '1'>(i.adultOnly ? '1' : mode === 'edit' && !draft ? '0' : '')
  const personaRequired = i.personaRequired ? '1' : '0'
  const [recModel, setRecModel] = useState(i.recommendedModel ?? '')
  const [recLength, setRecLength] = useState<'short' | 'scene' | 'plus' | 'long' | 'saga'>(i.recommendedLength ?? 'scene')
  const [recThinking, setRecThinking] = useState<string>(i.recommendedThinking ?? 'low')
  const missing = useMemo(() => [
    [!name.trim(), msg('이름')], [!personality.trim(), msg('캐릭터 소개')], [castMode === 'multi' && cast.some(c => !c.name.trim() || !c.intro?.trim()), msg('추가한 캐릭터의 이름·소개')], [!startingContext.trim(), msg('첫 장면')], [hashtagCount === 0, msg('해시태그')], [adultAllowed && adultOnly === '', msg('이용 대상 설정')],
  ].filter(([empty]) => empty).map(([, label]) => label as string), [name, personality, startingContext, hashtagCount, castMode, cast, adultAllowed, adultOnly])
  const canSubmit = missing.length === 0
  const missingToTry = missing.filter(label => label !== '해시태그' && label !== '이용 대상 설정')   // 대화해 보기에는 태그·이용 대상이 필요 없다
  // 12/29 게시가 막히면 빠진 첫 항목이 있는 탭을 열고 그 칸으로 데려간다 — 첫 화면의 세 칸을 채운 사람은 '해시태그'가 어느 탭에 있는지 몰랐다.
  // 항목 → [탭, 칸 이름]. 칸 이름이 없는 항목(추가한 캐릭터·해시태그)은 탭까지만. 포커스는 PC 에서만 — 휴대폰은 키보드가 아래쪽 안내를 가린다.
  const goMissing = () => {
    const at: Record<string, [CreateTab, string?]> = { '이름': ['profile', 'name'], '캐릭터 소개': ['profile', 'characterIntro'], '추가한 캐릭터의 이름·소개': ['profile'], '첫 장면': ['intro', 'startingContext'], '해시태그': ['settings'], '이용 대상 설정': ['settings'] }
    const [next, field] = at[missing[0] ?? ''] ?? ['profile']
    openTab(next)
    requestAnimationFrame(() => {
      const el = field ? formRef.current?.querySelector<HTMLElement>(`[name="${field}"]`) : null
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (desktop) el.focus({ preventScroll: true }) }
      else if (next !== tab) window.scrollTo({ top: 0, behavior: 'smooth' })   // 탭이 바뀌면 '다음'(StepNav)처럼 맨 위로 — 해시태그는 등록 탭 맨 위에 있다
    })
  }
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pendingRef.current) return
    pendingRef.current = true
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const formEl = event.currentTarget
    const pressed = submitter instanceof HTMLButtonElement && submitter.name ? submitter.value : null
    const trying = pressed === 'try'   // 12/26 대화해 보기 = 임시저장 + 나만의 방
    const intent = pressed ? ['intent', trying ? 'draft' : pressed] as const : null
    setPending(true)
    setSaveError('')
    try {
      // 12/19 올리는 중인 사진·음악·zip 이 있으면 끝날 때까지 기다렸다가 그 값까지 담아 보낸다 — 전에는 안 끝난 파일이 빠진 채 화면이 넘어갔다.
      if (uploadsPending()) {
        toast(msg('올리는 중인 파일이 끝나면 바로 저장할게요.'))
        await uploadsDone()
        await new Promise(resolve => setTimeout(resolve, 80))   // 올린 주소가 숨은 칸에 그려질 틈
      }
      const form = new FormData(formEl)
      // 누른 버튼의 값(intent=draft)은 직접 싣는다 — 기다리는 동안 버튼이 잠겨(pending) FormData 가 그 값을 빼면 임시저장이 게시로 나간다.
      if (intent) form.set(intent[0], intent[1])
      // 첫 이전 판에는 바꾸기 전 글도 남긴다(서버는 판이 하나도 없을 때만 쓴다). 아주 긴 작품은 요청 한도 때문에 뺀다.
      if (editKey && baseline.current.length < 1_000_000) form.set('previousVersion', baseline.current)
      const submittedDraft = storageKey || editKey ? JSON.stringify(serializableDraft(formEl)) : null
      const destination = await action(form)
      // 12/19 고칠 수 있는 실패는 무엇을 고칠지 말해 준다.
      if (typeof destination !== 'string') { if (mountedRef.current) setSaveError(SAVE_ERROR_COPY[destination.error]); return }
      // 저장하는 사이에 더 쓴 글이 있으면 보관본을 남긴다 — 다시 열 때 묻는다.
      if (editKey && JSON.stringify(serializableDraft(formEl)) === submittedDraft) {
        savedRef.current = true
        try { localStorage.removeItem(editKey) } catch { /* Storage may be unavailable. The saved record is authoritative. */ }
      }
      if (storageKey) {
        try {
          const currentDraft = localStorage.getItem(storageKey)
          if (currentDraft === submittedDraft || currentDraft === null) localStorage.removeItem(storageKey)
        } catch { /* Storage may be unavailable. The saved record is authoritative. */ }
      }
      // Publishing a saved draft also finishes the draft resumed by the navigation sheet.
      if (form.get('intent') !== 'draft' && userId && creationId) {
        try {
          if (localStorage.getItem(activeDraftKey(userId, experienceType)) === creationId) {
            localStorage.removeItem(activeDraftKey(userId, experienceType))
          }
        } catch { /* Storage may be unavailable. The saved record is authoritative. */ }
      }
      // 11/10 사용자: 끝나면 토스트 — 임시 저장·편집은 '저장되었습니다.', 새로 만들면 '성공적으로 생성되었습니다.' (토스트는 앱 전체에 걸려 있어 이동해도 보인다)
      toast(mode === 'create' && form.get('intent') !== 'draft' ? msg('성공적으로 생성되었습니다.') : msg('저장되었습니다.'))
      // 12/4 창작자 이벤트: 새 작품·초안을 공개로 마치면, 무료 대상일 때 한 번 알린다.
      if (form.get('intent') !== 'draft') void carbonPassNotice().then(on => {
        if (!on) return
        void refreshProfile()   // 12/23 헤더의 무료권 티켓을 바로 띄운다
        // 12/28 사용자: 토스트 대신 팝업으로 — 이 화면은 곧 넘어가므로 화면 묶음 틀의 팝업(components/carbon-pass-popup)에 신호만 보낸다.
        // 12/29 사용자: 이벤트는 처음 게시(= 공개)한 순간 — 비공개가 없으므로 새 작품·초안을 게시하면 곧 공개다.
        if (mode === 'create' || draft) window.dispatchEvent(new CustomEvent(CARBON_PASS_EVENT))
      }).catch(() => {})
      let to = returnTo && form.get('intent') === 'draft' ? returnTo : destination
      if (trying && creationId) {
        const room = await openDraftRoom(creationId).catch(() => null)
        if (room && 'href' in room) to = room.href
        else toast(room?.error ?? msg('임시저장은 됐는데 대화방을 열지 못했어요. 다시 눌러 주세요.'))
      }
      if (mountedRef.current) router.push(to)
    } catch {
      if (mountedRef.current) setSaveError(msg('저장하지 못했어요. 작성한 내용은 이 화면에 남아 있습니다. 다시 시도해 주세요.'))
    } finally {
      pendingRef.current = false
      if (mountedRef.current) setPending(false)
    }
  }


  return (
    // Page 는 transform 을 걸어 sticky 를 깨뜨리므로 쓰지 않는다.
    <main id="main" tabIndex={-1} className="page create-page" style={{ paddingTop: 0, ...(mode === 'create' ? { paddingBottom: 0 } : {}) /* 11/21 사용자: 이전·다음 줄 밑 빈칸이 커서 뺐다 — 아래 여백·안전 영역은 그 줄(create-stepnav)이 갖는다. */, outline: 'none' }}>
      {/* 12/19 한 줄 칸에서 Enter 를 치면 임시저장이 눌려 화면이 넘어갔다 — 막는다(태그·키워드 칸의 Enter 는 그 칸이 먼저 처리한다).
          noValidate: 안 보이는 탭의 칸(사이트 주소 등)이 브라우저 검증에 걸리면 버튼이 무반응이었다 — 값은 서버가 다듬는다. */}
      <form ref={formRef} onSubmit={submit} noValidate onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement && !e.nativeEvent.isComposing) e.preventDefault() }} className="stack" style={{ gap: 0 }}>

        <CreateHeader tab={tab} onTab={openTab} hidden={hiddenTabs} experienceType={experienceType} canSubmit={canSubmit}
          onBlocked={() => { goMissing(); toast(t('아직 필요: {items}', { items: missing.map(label => t(label)).join(' · ') })) }} canDraft={!!name.trim()} pending={pending}
          missingHint={canSubmit ? t('공개 게시') : t('아직 필요: {items}', { items: missing.map(label => t(label)).join(' · ') })}
          buttons={mode === 'edit' && !draft ? 'save' : 'create'} closeHref={closeHref}
          onLeave={e => { if (stepBack()) { e.preventDefault(); return } const entries = unsaved(); if (entries) { e.preventDefault(); setLeaving({ photos: hadNewPhotos(entries) }) } }} />
        <CreateSidebar tab={tab} onTab={openTab} hidden={hiddenTabs} />
        {/* 12/19 만들기에 다시 들어오면 늘 빈 폼이라 저장 안 한 글에 닿을 길이 없었다 — 남아 있으면 물어본다(자동으로 덮지 않는다: 새로 쓰려는 사람도 있다). */}
        {resume && !resumeHidden && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '8px var(--gutter) 0', padding: '10px 12px', borderRadius: 10, background: 'var(--color-surface-2)', fontSize: 14 }}>
          <span style={{ flex: '1 1 160px', minWidth: 0 }}>{resume.name ? t('쓰던 작품 「{name}」이 남아 있어요.', { name: resume.name }) : t('쓰던 작품이 남아 있어요.')}</span>
          <button type="button" className="hit" onClick={() => router.replace(`/create?type=${experienceType}&draft=${resume.id}`)}
            style={{ minHeight: 36, padding: '0 14px', borderRadius: 8, border: 0, background: 'var(--color-text-primary)', color: 'var(--color-bg)', fontWeight: 700, cursor: 'pointer', font: 'inherit' }}>{t('이어서 쓰기')}</button>
          <button type="button" className="hit" onClick={() => { resume.discard(); setResumeHidden(true) }}
            style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', font: 'inherit' }}>{t('지우기')}</button>
        </div>}
        {secretNotice && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '8px var(--gutter) 0', padding: '10px 12px', borderRadius: 10, background: 'var(--color-surface-2)', fontSize: 14 }}>
          <span style={{ flex: '1 1 160px', minWidth: 0 }}>{t("소개에 적은 글은 작품 페이지에 보여요. 숨기고 싶은 부분은 '비밀설정'으로 옮길 수 있어요.")}</span>
          <button type="button" className="hit" onClick={() => { setSecretNotice(false); try { localStorage.setItem(secretNoticeKey, '1') } catch { /* 저장소를 못 쓰면 이번만 닫는다 */ } }}
            style={{ minHeight: 36, padding: '0 12px', borderRadius: 8, border: '1px solid var(--color-border-strong)', background: 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', font: 'inherit' }}>{t('확인')}</button>
        </div>}
        {keepFailed && <p role="status" className="t-caption" style={{ padding: '8px var(--gutter)', color: 'var(--color-danger)' }}>{t('쓰던 글을 이 기기에 보관하지 못했어요. 저장을 눌러 주세요.')}</p>}
        {saveError && <p role="alert" className="t-caption" style={{ padding: '8px var(--gutter)', color: 'var(--color-danger)' }}>{t(saveError)}</p>}
        {mode === 'create' && <CreatePolicySheet />}

        <input type="hidden" name="experienceType" value={experienceType} />
        {mode === 'create' && <input type="hidden" name="creationId" value={creationId ?? ''} />}

        <input type="hidden" name="hobbies" value={hobbies.join(',')} />
        <input type="hidden" name="dislikes" value={dislikes.join(',')} />
        {/* ── 프로필 ── */}
        <Panel id="profile" show={tab === 'profile'}>
          {/* 유형(10/19): 몰입 모드 = 채팅을 목소리로 듣고 말로 이어 가는 모드(통화 아님). 재생은 chat/[sessionId]/immersive.tsx.
              10/31 사용자: 음성 / 음성+영상 두 갈래를 '몰입 모드' 하나로 — 고르면 'video'(사진이 화면 전체). 예전에 'voice'로 저장된 캐릭터도 몰입 모드로 보이고, 고쳐 저장할 때까지 값은 그대로. */}
          {/* 11/12 사용자: 음성 관련 칸은 숨긴다 — 저장값(media)은 그대로 제출된다. */}
          {can.characterVoice&&experienceType === 'reality' && <div hidden><Section title={t('유형')} subtitle={t('더빙은 이 캐릭터와의 채팅을 목소리로 듣고 말로 이어 가는 모드예요. 캐릭터 사진이 화면 전체에 깔려요.')}>
            <Card>
              <input type="hidden" name="media" value={media} />
              <ChoiceChips value={media === 'text' ? 'text' : 'video'} onChange={v => setMedia(v === 'text' ? 'text' : media === 'text' ? 'video' : media)} columns={2}
                options={[{ value: 'text', label: t('대화') }, { value: 'video', label: t('더빙') }]} />
            </Card>
          </Section></div>}
          {/* 대상(10/28): 고르는 칸은 지웠다(사용자 요청). 저장된 값은 그대로 보낸다. */}
          <input type="hidden" name="audience" value={audience} />
          {/* 11/21 사용자: 아래 설명 글은 지웠다. */}
          <div><Section title={t('작품 형식')}>
            <Card>
              <input type="hidden" name="ensembleVoices" value={castMode === 'multi' ? castJson(cast) : '{}'} />
              <input type="hidden" name="ensemblePhotos" value={castMode === 'multi' ? castPhotosJson(cast) : '{}'} />
              <input type="hidden" name="ensembleCast" value={castMode === 'multi' ? castProfilesJson(cast) : '[]'} />
              <Segmented value={castMode} onChange={setCastMode}
                options={[{ value: 'single', label: t('1:1'), hint: t('캐릭터 한 명') }, { value: 'multi', label: t('다인'), hint: t('여러 인물') }]} />
            </Card>
          </Section></div>
          <Section title={t('캐릭터')}>
            <Card>
              <div><ImagePicker label={t('캐릭터 이미지')} maxCount={CHARACTER_IMAGE_LIMIT} existing={i.images} /></div>
              <div style={{ marginTop: 'var(--space-5)' }}>
                <IdentityCard>
                  <div className="stack" style={{ gap: 18 }}>
                    <LabeledField label={t('이름')} required error={name === '' ? null : undefined}>
                      <Controlled name="name" label={t('이름')} max={20} value={name} onChange={setName} big />
                    </LabeledField>
                    {/* 소개(한 줄)와 성격 설명을 한 칸으로(10/19). 서버 칸 이름은 그대로 — 첫 줄이 title, 나머지가 personality. */}
                    <input type="hidden" name="title" value={title} />
                    <input type="hidden" name="personality" value={personality} />
                    <LabeledField label={t('캐릭터 소개')} required hint={`${experienceType === 'reality' ? `${t('작품 페이지에 보여요.')} ` : ''}${t('첫 줄은 카드에 걸리는 한 줄 소개가 돼요(40자). 그 아래에 외모·성격·말투·가치관·배경 이야기를 자유롭게 적어 주세요. AI는 여기 적힌 대로 연기해요.')}`}>
                      {/* 12/29 사용자: 입력칸이 너무 높다 — 전체 화면의 소개 칸 10줄(약 244px)을 참고 화면의 소개 칸과 같은 6줄(약 150px)로. */}
                      <ControlledArea name="characterIntro" label={t('캐릭터 소개')} value={intro} onChange={setIntro} max={10040} rows={6} />
                    </LabeledField>
                    {/* 12/26 사용자 승인: 소개는 작품 페이지에 공개되므로 숨길 글은 여기에. AI 에는 '유저는 모른다'는 지시와 함께 실린다(engine context.ts). */}
                    {i.secret !== undefined && <div><LabeledField label={t('비밀설정')} hint={t('작품 페이지에는 안 보여요. 비밀, 속마음, 숨은 사연을 적어 주세요. 12,000자를 넘으면 AI가 핵심을 간추려 늘 읽고, 나머지는 지금 대화에 가까운 부분을 골라 읽어요.')}>
                      <CountedTextArea name="secret" ariaLabel={t('비밀설정')} max={SECRET_LIMIT} rows={4} defaultValue={i.secret} placeholder={t('예) 사실은 당신을 3년 전부터 알고 있었다. 들키면 말을 돌린다.')} />
                    </LabeledField>
                    {i.secretDigest && <More label={t('AI가 항상 읽는 요약 보기')}><p style={{ whiteSpace: 'pre-wrap', margin: '0 4px 8px', fontSize: 13, lineHeight: 1.7, color: 'var(--color-text-secondary)' }}>{i.secretDigest}</p></More>}</div>}
                    {/* 11/20 사용자: 반응 성향은 화면에서 뺐다 — 저장된 값은 숨은 칸으로 그대로 보낸다. */}
                    {experienceType === 'reality' && <div hidden><ReactionTraits initial={i} /></div>}
                  </div>
                </IdentityCard>
              </div>
              {/* 나이·MBTI·국적·직업 — 11/20 사용자: 화면에서 뺐다. 칸은 숨긴 채 DOM 에 남아 저장된 값을 그대로 보낸다. */}
              <div id="profile-advanced" hidden>
                <div className="stack" style={{ gap: 18, marginTop: 'var(--space-5)' }}>
                  <LabeledField label={t('나이')}><CountedInput name="age" max={10} {...g('age')} /></LabeledField>
                  <LabeledField label="MBTI">
                    <ChoiceChips name="mbti" value={mbti} onChange={setMbti} columns={4}
                      options={[{ value: '', label: t('선택 안 함') }, ...MBTI_TYPES.map((m) => ({ value: m, label: m }))]} />
                  </LabeledField>
                  <Two>
                    <LabeledField label={t('국적')}><CountedInput name="nationality" max={40} {...g('nationality')} /></LabeledField>
                    <LabeledField label={t('직업')}><CountedInput name="occupation" max={60} {...g('occupation')} /></LabeledField>
                  </Two>
                </div>
              </div>
            </Card>
          </Section>
          {/* 11/11 다인: 주인공 칸 아래로 같은 모양의 캐릭터 칸을 버튼으로 하나씩 더한다. */}
          {castMode === 'multi' && <CastProfiles cast={cast} onChange={setCast} adultAllowed={adultAllowed}
            heading={(index, body) => <Section title={t('캐릭터 {n}', { n: index + 2 })}><IdentityCard>{body}</IdentityCard></Section>} />}

        </Panel>

        {/* ── 세계관 ── */}
        <Panel id="personality" show={tab === 'lore'}>{/* 12/8 사용자: 세계관 탭이 빠진 뒤(11/21) 안 보이던 네 칸을 설정 탭 맨 위로 */}
          <Section title={t('세계관')}>
            <Card>
              <LabeledField label="" hint={experienceType === 'chat' ? t('대화에 반영되며 공개 소개에는 표시되지 않아요.') : `${t('작품 페이지에 보여요.')} ${t('캐릭터가 살아가는 시대, 장소, 배경을 적어 주세요.')} ${t('5,000자를 넘으면 AI는 앞부분과 지금 대화에 가까운 부분만 읽어요.')}`}>
                <CountedTextArea name="worldSetting" ariaLabel={t('세계관 설명')} max={WORLD_LIMIT} rows={4} {...g('worldSetting')}
                  placeholder={t('예) 현대 서울. 도심의 경호업체를 중심으로 다양한 사건이 벌어진다.')} />
              </LabeledField>
            </Card>
          </Section>
          {/* 12/8 다른 플랫폼 이식 — 루나톡 'AI 주의내용 및 로직'·에덴 보조 프롬프트처럼 매 턴 실리는 진행 규칙. */}
          <More label={t('AI 세부 설정')}>
          {/* 12/8 프롬프트 템플릿(베이비·크랙) — 작품 형식에 맞는 기본 지시가 붙는다. */}
          <Section title={t('프롬프트 템플릿')}>
            <select name="promptTemplate" defaultValue={i.promptTemplate || (i.promptStyle === 'core' ? 'custom' : '')} aria-label={t('프롬프트 템플릿')} style={{ ...box(false), width: '100%', minHeight: 44, padding: '0 12px', borderRadius: 10, fontSize: fieldFont, outline: 'none' }}>
              <option value="">{t('기본')}</option><option value="roleplay">{t('1:1 롤플레잉')}</option><option value="simulation">{t('시뮬레이션')}</option><option value="custom">{t('커스텀 (작가 설정 최우선)')}</option>
            </select>
            {/* 12/8 사용자: 'AI 규칙 강도'(등록 탭)와 겹쳐 여기로 합침 — 최소(core)는 커스텀과 같은 지시라 커스텀으로. */}
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, cursor: 'pointer' }}><input type="checkbox" name="promptStyle" value="strict" defaultChecked={i.promptStyle === 'strict'} />{t('엄격 (유저 대사 대신 쓰기 금지·분량 엄수)')}</label>
          </Section>
          <Section title={t('AI 진행 규칙 · 선택')}>
            <CountedTextArea name="rules" ariaLabel={t('AI 진행 규칙')} max={5000} rows={5} defaultValue={i.rules ?? ''}
              placeholder={t('예) 유저의 대사·행동은 대신 쓰지 않는다. 매 답변 끝에 [날짜 | 장소] 줄을 붙인다.')} />
          </Section>
          {/* 전개 예시(11/10, 크랙 스토리 설정) — 10/28 사용자 요청으로 화면에서 뺐던 상황 예시를 고급 설정 안에 접어서 되살렸다. 이미 적힌 예시는 그대로 이어받는다. */}
          {/* 11/21 사용자(단계 줄이기): '고급 설정' 접기를 빼고 늘 펼쳐 둔다. */}
          <Section title={t('전개 예시 · 선택')} subtitle={t('유저가 이렇게 말하면 캐릭터는 이렇게 답한다는 예시예요. 최대 3쌍. AI가 말투와 분량의 기준으로 삼아요.')}>
            <ExamplesEditor defaultValue={sampleDialogue(i.sampleDialogue)} characterName={name} />
          </Section>
          </More>

        </Panel>

        {/* ── 명령어(10/19, 외형 자리) — 채팅에서 /이름 으로 부르는 한 턴 지시. 라이브러리에서 골라 붙이거나 직접 만들어 공개한다. ── */}
        <Panel id="commands" show={tab === 'advanced'}>
          <Section title={t('명령어')}>
            <Card>
              <CommandEditor name="commands" defaultValue={i.commands} adultAllowed={adultAllowed} />
            </Card>
          </Section>
        </Panel>

        {/* ── 로어북(11/12 연결) — 전엔 숨은 칸이 저장값만 되돌려 보내 새 캐릭터는 늘 비어 있었다. 탭이 닫혀 있어도 DOM 에 남아 제출된다. ── */}
        <Panel id="lore" show={tab === 'lore'}>
          {/* 11/21 사용자: 설명 글은 지웠다. */}
          <Section title={t('설정집 · 선택')}>
            <LoreEditor name="lore" defaultValue={i.lore} defaultLimit={i.loreLimit ?? 6} scenes={introScenes(i.sampleDialogue).slice(1)} />
          </Section>
          {/* 11/13 성적 설정(아카 설계탭 BP 성적 설정) — 언베일이 켜진 대화에서만 AI 에 실린다. 상세 화면엔 안 보인다. */}
          {adultAllowed ? <Section title={t('성적 설정 · 선택')}>
            <CountedTextArea name="intimacy" max={INTIMACY_LIMIT} rows={7} defaultValue={i.intimacy ?? ''} ariaLabel={t('성적 설정')}
              placeholder={t('예) 좋아함: 키스를 오래, 리드당하는 것 / 싫어함: 거친 말, 서두르는 것 / 처음 허용선: 사귀기 전엔 키스까지 / 잘 넘어가는 계기: 술, 둘만 있는 새벽 / 끝난 뒤: 부끄러워 이불 속으로 숨고 다음 날 모른 척')} />
          </Section>
           : <Section title={t('성적 설정 · 선택')}><p className="t-caption" style={{ color: 'var(--color-text-secondary)' }}>{t('성인 인증을 마치면 쓸 수 있어요.')}</p><input type="hidden" name="intimacy" value="" /></Section>}
        </Panel>

        {/* ── 외형 — 관계 탭 안에 함께 보인다(10/19). DOM 은 앞이지만 order 로 관계 내용 아래에 놓는다. ── */}
        <Panel id="relationship-visual" show={tab === 'advanced'} order={1}>
          {/* 11/12 외형 칸 전부 삭제(사용자: 외형은 소개 글에 적는다) — AI 와 사진 생성 모두 소개 글의 묘사를 따른다. */}
          {!can.characterVoice&&<input type="hidden" name="media" value={media}/>}
        </Panel>

        {/* ── 관계 ── */}
        {/* 관계 탭 — 관계 태그는 캐릭터챗도 고른다(2026-09-30). 시작 관계·관계 성격은 미로 캐릭터만. */}
        <Panel id="relationship" show={tab === 'advanced'}>
          {/* 관계 성격표 편집(ProfileSettings)과 세부 감정 6개는 10/19 화면에서 뺐다 — 저장 때 AI 가 만든 표와 프리셋 값이 그대로 쓰인다. 일상·연락도 이 탭으로 합쳤다. */}
          {experienceType === 'reality' && <>
          {/* 11/20 사용자: 시작 관계·가까워지는 속도는 화면에서 뺐다 — 저장된 값은 숨은 칸으로 그대로 보낸다. */}
          <div hidden><Section title={t('시작 관계')}>
            <RelationshipSettings initial={i} />
          </Section></div>
          {/* 10/28: '일상·연락' 제목은 지웠다(사용자 요청). 12/8 사용자 '먼저 연락하기는 삭제' — 칸을 화면에서 뺐다(먼저 연락 자체는 12/7 에 없앴다). 저장된 값은 숨은 칸으로 그대로 보낸다. */}
          <section aria-label={t('일상·연락')} hidden>
            <ContactSettings initial={i} mode={mode} capabilities={capabilities} />
          </section>
          </>}
        </Panel>

        {/* ── 인트로 — 다른 탭과 같은 자리에 펼친다(10/19, 전에는 전체 화면이라 필수인 첫 장면과 게시 버튼이 서로 가려졌다). 칸은 닫혀도 DOM 에 남는다. ── */}
        <Panel id="intro" show={tab === 'intro'}>
          {/* 11/21 사용자: 섹션 제목 '첫 장면'이 바로 아래 칸 이름과 겹쳐 지웠다. */}
          <Section title="">
            <Card>
              <div className="stack" style={{ gap: 18 }}>
                <LabeledField label={t('첫 장면')} required hint={`${t('유저가 누구인지, 지금 무슨 일인지, 먼저 무엇을 할 수 있는지 보이면 좋아요.')} ${t('아래 인트로는 새 채팅에 실제 메시지로 표시됩니다.')}`}>
                  <ControlledArea name="startingContext" label={t('첫 장면')} value={startingContext} onChange={setStartingContext} max={1000} rows={4}
                    placeholder={t('예) 비 내리는 저녁. 의뢰를 받은 당신은 그의 공방을 처음 찾았다. 문은 열려 있고, 작업대 위에 당신 이름이 적힌 봉투가 있다.')} />
                </LabeledField>
                {/* 첫 장면의 장소 — 비우면 세계는 '어딘가' 에서 시작한다(9/27 운영 실측에서 장면 표시가 "어딘가 · 저녁" 이었다). */}
                {/* 11/21 사용자: 장소 칸은 화면에서 지웠다 — 이미 적힌 값은 숨은 칸으로 그대로 보낸다. */}
                <div hidden>
                  <CountedInput name="worldLocation" ariaLabel={t('장소')} max={60} {...g('worldLocation')} />
                </div>
              </div>
            </Card>
          </Section>
          <input type="hidden" name="startingTime" value={gen.startingTime ?? i.startingTime} />
          {/* 12/8 사용자: 인트로에 더할 것은 버튼 한 번으로 — 누른 칸만 펼친다(적힌 값이 있으면 처음부터 펼침). */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '4px 0 8px' }}>
            {INTRO_ADDS.map(([k, label]) => <button key={k} type="button" aria-pressed={adds.has(k)} onClick={() => k === 'site' ? openTab('archive') : setAdds(a => { const n = new Set(a); if (n.has(k)) n.delete(k); else n.add(k); return n })}
              style={{ minHeight: 36, padding: '0 14px', borderRadius: 999, border: `1px solid ${adds.has(k) ? 'var(--color-accent)' : 'var(--color-border-strong)'}`, background: adds.has(k) ? 'color-mix(in srgb, var(--color-accent) 16%, transparent)' : 'transparent', color: 'var(--color-text-primary)', cursor: 'pointer', fontSize: 14 }}>
              {k === 'site' ? '→ ' : adds.has(k) ? '✓ ' : '+ '}{t(label)}</button>)}
          </div>
        </Panel>
        {/* 인트로 대화(10/28) — 화자를 고르고 한 마디씩 쌓는 채팅식 편집기. 데스크톱에선 인트로 탭일 때 미리보기 자리(오른쪽)에 뜬다. */}
        {/* 준비된 페르소나(11/3) — 대화 시작 화면에서 사용자가 골라 쓰는 '나'. 비워 두면 사용자가 직접 적는다. */}
        <Panel id="preset-personas" show={tab === 'intro'}>
          {/* 11/27 사용자: 대화 전 필수 페르소나 입력을 없앴다 — 칸은 빼고 저장된 값만 숨은 칸으로 그대로 보낸다. */}
          <input type="hidden" name="personaRequired" value={personaRequired} />
          {/* 페르소나 작성 안내(11/4) — 11/20 사용자: 화면에서 뺐다. 저장된 값은 숨은 칸으로 그대로 보낸다. */}
          <div hidden><Section title={t('페르소나 작성 안내 · 선택')} subtitle={t('첫 대화 전에 사용자는 세계관을 읽고 이 세계에서의 자기 자신을 직접 적어요. 무엇을 적으면 좋을지 알려 주세요.')}>
            <CountedTextArea name="personaGuide" ariaLabel={t('페르소나 작성 안내')} max={300} rows={3} defaultValue={i.personaGuide ?? ''}
              placeholder={t('예) 당신은 어떤 헌터인가요? 이름, 원래 등급, 능력, 지금 처지를 적어 주세요.')} />
          </Section></div>
          <div hidden={!adds.has('scenes')}><Section title={t('시작 상황 추가')}>
            <ExtraScenesEditor characterName={name} castNames={cast.map(m => m.name).filter(Boolean)} defaultValue={introScenes(i.sampleDialogue).slice(1).map(scene => ({ scene, lines: introDialogue(i.sampleDialogue, scene), ...sceneMeta(i.sampleDialogue, scene), ...(i.sceneExtras?.[scene] ?? {}) }))} />
          </Section></div>
          <div hidden={!adds.has('persona')}><Section title={t('준비된 페르소나')}>
            <PresetPersonasEditor defaultValue={i.presetPersonas ?? []} />
          </Section></div>
          {/* 플레이 가이드(11/10) — 11/20 사용자: 다시 보이게, 선택. 적으면 대화방 인트로 바로 밑에 나온다. */}
          <div hidden={!adds.has('guide')}><Section title={t('플레이 가이드')}>
            <CountedTextArea name="playGuide" ariaLabel={t('플레이 가이드')} max={500} rows={3} defaultValue={i.playGuide ?? ''}
              placeholder={t('예) 매일 해 질 녘에 습격이 와요. 죽으면 같은 날 아침으로 돌아가니, 무엇이 달라졌는지 살펴보세요.')} />
          </Section></div>
          {/* 추천 첫 답변(11/10) — 11/20 사용자: 화면에서 뺐다. 저장된 값은 숨은 칸으로 그대로 보낸다. */}
          <div hidden={!adds.has('replies')}><Section title={t('추천 답변')}>
            <div className="stack" style={{ gap: 8 }}>
              {[0, 1, 2].map(n => <CountedInput key={n} name="firstReplies" ariaLabel={t('추천 첫 답변 {n}', { n: n + 1 })} max={200}
                placeholder={[t('예) *주위를 둘러본다* 여기가… 어디지?'), t('예) 오늘은 정말 일찍 퇴근할 거예요.'), t('예) 처음 뵙겠습니다.')][n]} defaultValue={i.firstReplies?.[n] ?? ''} />)}
            </div>
          </Section></div>
          <div hidden={!adds.has('prompt')}><Section title={t('보조 프롬프트')}>
            <CountedTextArea name="scenePrompt" ariaLabel={t('보조 프롬프트')} max={1000} rows={3} defaultValue={i.sceneExtras?.['']?.prompt ?? ''} placeholder={t('기본 시작으로 연 방에서만 AI에 붙는 지시 — 예) 유저는 이미 정체를 들킨 상태')} />
          </Section></div>

        </Panel>
        <Panel id="intro-dialogue" show={tab === 'intro'}>
          <Section title={t('인트로 대화')}>
            <div className="create-intro-editor">
              <DialogueEditor intro fill name="introDialogue" characterName={name} defaultValue={genIntro ?? introDialogue(i.sampleDialogue)} />
            </div>
          </Section>
          {/* 시작 설정 추가(11/10, 크랙) — 첫 장면 말고 다른 시작 상황. 사용자는 소개 페이지에서 고른다. */}
          {/* 11/21 사용자(단계 줄이기): 접기를 빼고 늘 펼쳐 둔다. */}

          {/* 12/8 시작 설정 추가·보조 프롬프트는 가운데 '+ 추가' 버튼 칸으로 옮겼다. */}
        </Panel>

        {/* ── 상태창·스탯(11/10, 크랙 INFO 블록) — 비워 두면 상태창 없이 지금처럼 대화한다. ── */}
        <Panel id="status" show={tab === 'lore'}>
          <Section title={t('상태창 · 선택')}>
            <StatusEditor showStats={false} scenes={introScenes(i.sampleDialogue).slice(1)} defaultFormat={i.statusFormat ?? ''} defaultStats={i.stats ?? []} defaultIntroStatus={(introDialogue(i.sampleDialogue) as Array<{ status?: string }>).find(e => e.status)?.status ?? ''} />
          </Section>
        </Panel>
        {/* ── 엔딩(11/10, 크랙 엔딩 설정) — 비워 두면 엔딩 없이 이어진다. ── */}
        <Panel id="endings" show={tab === 'advanced'}>
          <Section title={t('엔딩 · 선택')} subtitle={t('최소 턴이 지나고 조건이 이야기 속에서 이뤄지면 엔딩 카드가 떠요. 등급을 달고 힌트를 남기면 사용자가 다른 엔딩도 모으고 싶어져요.')}>
            <EndingsEditor defaultValue={i.endings ?? []} />
          </Section>
        </Panel>

        {/* ── 커스텀 화면(12/8) — JSX·HTML 상태창·메뉴(다른 플랫폼 JSX 이식). 대화방 '화면' 버튼에서 열린다. ── */}
        <Panel id="ui-components" show={tab === 'screens'}>
          <Section title={t('대화방 화면')} subtitle={t('대화방의 배경·색·글씨를 바꾸고, 상태창이나 선택지 같은 화면을 띄워요.')}>
            <UiComponentsEditor defaultValue={i.uiComponents ?? []} name={name.trim()} show={tab === 'screens'} />
          </Section>
        </Panel>

        {/* ── 작품 기록관(12/8) — 세계관 자료·지도·인물 기록을 작품 페이지의 '작품 기록관'에 공개한다. 대화(AI)에는 안 실린다. ── */}
        <Panel id="archive-docs" show={tab === 'archive'}>
          <Section title={t('웹사이트')}>
            <WebsiteBlock defaultLink={i.archiveLink ?? ''} defaultSite={i.archiveSite ?? null} onSite={setSitePreview} />
          </Section>
          <Section title={t('기록 문서')} subtitle={t('작품 페이지의 기록관에 보여요. 대화에는 안 쓰여요.')}>
            <ArchiveEditor defaultValue={i.archive ?? []} />
          </Section>
        </Panel>

        {/* ── 상황별 사진(10/28) — 인트로 옆 탭 ── */}
        {/* 10/28: 목소리는 캐릭터와 따로 — 만들어 둔 음성(내 음성·공식) 중에서 고른다. 음성은 '나 → 내 캐릭터 → 음성' 에서 만든다. */}
        <Panel id="voice" show={tab === 'voice'}>
          <Section title={t('목소리')} subtitle={t('캐릭터를 눌러 목소리를 골라 주세요. 사진을 누르면 미리 들을 수 있어요.')}>
            {/* 12/21 사용자: 캐릭터 줄은 프로필 탭의 이름·추가한 캐릭터를 그대로 따라간다. 주인공 목소리는 이 숨은 칸으로, 추가한 캐릭터는 ensembleVoices 로 폼에 실린다. */}
            <input type="hidden" name="voiceId" value={voiceId} />
            <CastVoices main={{ name, voice: voiceId, photo: snap?.photo, onChange: setVoiceId }} cast={castMode === 'multi' ? cast : []} voices={voices} onChange={setCast} onProfile={() => openTab('profile')} />
            <TransitionLink href="/my/voices" className="t-caption" style={{ display: 'inline-block', marginTop: 16, color: 'var(--color-accent-bright)' }}>{t('내 음성 만들기')} →</TransitionLink>
          </Section>
        </Panel>
        <Panel id="situations" show={tab === 'situations'}>
          {/* 상황별 사진(10/28, 위프·베이비챗식) — 사진마다 상황을 적어 두면 대화가 그 상황이 됐을 때 AI 가 골라 채팅에 띄운다(10/31). */}
          <Section title={t('상황별 사진 · 선택')} subtitle={t('사진마다 어떤 상황인지 적어 두면, 대화가 그 상황이 됐을 때 AI가 알아서 채팅에 띄워요.')}>
            <SituationImagesEditor defaultValue={i.situationImages ?? []} scenes={introScenes(i.sampleDialogue).slice(1)} />
          </Section>
          {/* 11/19 상황별 BGM — 곡마다 상황을 적어 두면 대화가 그 상황일 때 채팅방에서 반복 재생된다. */}
          <Section title={t('상황별 BGM · 선택')} subtitle={t('곡마다 어떤 상황인지 적어 두면, 대화가 그 상황이 됐을 때 채팅방에서 그 음악이 흘러요. 상황을 비운 곡은 기본 음악이에요.')}>
            <BgmEditor defaultValue={i.bgm ?? []} />
          </Section>
          {/* 사진 장면(11/3) — 11/20 사용자: 화면에서 뺐다. 저장된 장면은 숨은 칸으로 그대로 보낸다. */}
          <div hidden><Section title={t('사진 장면 · 선택')} subtitle={t('채팅에서 사진을 만들 때 고를 수 있는 이 캐릭터만의 장면이에요. 장면을 글로 적으면 그대로 그려요.')}>
            <PhotoScenesEditor defaultValue={i.photoScenes ?? []} adultAllowed={adultAllowed} />
          </Section></div>
        </Panel>

        {/* ── 분류·설정(10/28) — 카테고리 하나 + 해시태그(장르·관계를 한곳에서). 저장 때 parse 가 예전 장르·관계 태그 칸으로 나눈다. ── */}
        <Panel id="settings" show={tab === 'settings'}>
          {/* 10/28: 카테고리 칸은 화면에서 지웠다(사용자 요청) — 저장값은 그대로 보낸다. */}
          <input type="hidden" name="category" value={category} />
          {/* 11/21 사용자: 게시에 꼭 필요한 칸인데 별표가 없었다. */}
          <Section title={t('해시태그')} required>
            {/* 10/28: 접는 버튼 없이 바로 펼쳐 둔다(사용자 요청). */}
            <PresetTags name="hashtags" label={msg('해시태그')} max={10} defaultValue={initialHashtags} onChange={setHashtags}
              groups={DISCOVERY_GROUPS.map(g => ({ label: g.title, options: g.tags }))} />
          </Section>
          {mode === 'edit' && !draft && <Section title={t('달라진 점 · 선택')} subtitle={t('적으면 하던 사람이 방에 들어올 때 한 번 보여요.')}>
            <CountedInput name="changeNote" ariaLabel={t('달라진 점')} max={100} placeholder={t('예) 2장 이야기를 더했어요.')} />
          </Section>}
          {/* 12/8 다른 플랫폼 이식: 크리에이터 코멘트(작품 페이지에 공개)·댓글 받기. */}
          <More label={t('세부 설정 (성향·코멘트·댓글·번역)')}>
          {/* 12/8 상세 정보(베이비챗) — 작품 페이지에 보이는 공개 프로필. AI 에는 안 쓰인다. */}
          {/* 12/8 사용자: 프로필의 나이·MBTI·국적·직업과 겹쳐 화면에서 뺐다 — 저장값은 그대로. */}
          <input type="hidden" name="profileDetails" value={i.profileDetails ?? ''} />
          <Section title={t('캐릭터 성향')}>
            {/* 12/29 '전체' 체크박스 하나뿐이던 칸 — 남성향·여성향도 여기서 고른다. 전체 = 남성향·여성향 둘 다에 보이기(audienceAll), 그때 audience 는 마지막에 고른 쪽 그대로. */}
            <input type="hidden" name="audienceAll" value={audienceAll ? '1' : ''} />
            <div role="radiogroup" aria-label={t('캐릭터 성향')} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              {([['male', t('남성향')], ['female', t('여성향')], ['all', t('전체')]] as const).map(([value, label]) => {
                const on = value === 'all' ? audienceAll : !audienceAll && audience === value
                return <button key={value} type="button" role="radio" aria-checked={on} onClick={() => { if (value !== 'all') setAudience(value); setAudienceAll(value === 'all') }}
                  style={{ minHeight: 48, padding: 12, border: 0, borderRadius: 8, fontSize: fieldFont, fontWeight: 600, cursor: 'pointer', transition: 'background-color 150ms, color 150ms',
                    color: on ? 'var(--color-white)' : 'var(--color-text-primary)', background: on ? 'var(--color-lavender-600)' : 'var(--color-surface-3)' }}>{label}</button>
              })}
            </div>
          </Section>
          {/* 12/8 에덴 자동 번역 — 저장한 작품의 제목·소개를 영어·일본어·중국어로(작품 페이지가 보는 사람 언어로 보여 줌). */}
          {mode === 'edit' && creationId && <Section title={t('자동 번역')}><TranslateButton characterId={creationId} /></Section>}
          <Section title={t('크리에이터 코멘트 · 선택')}>
            <CountedTextArea name="creatorComment" ariaLabel={t('크리에이터 코멘트')} max={1000} rows={3} defaultValue={i.creatorComment ?? ''} placeholder={t('예) 처음엔 천천히 다가가 보세요. 서두르면 선을 그어요.')} />
          </Section>
          {/* 12/8 에덴 기본 프롬프트(V1·V1.5-Full)처럼 — 엄격하면 사칭 방지·분량 규칙을 더 세게. */}
          <Section title={t('댓글')}>
            <div style={{ display: 'flex', gap: 16 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="radio" name="commentsEnabled" value="1" defaultChecked={i.commentsEnabled !== false} />{t('받기')}</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="radio" name="commentsEnabled" value="0" defaultChecked={i.commentsEnabled === false} />{t('닫기')}</label>
            </div>
          </Section>
          </More>
          {/* 이용 대상(10/28) — 성인 이용자만이면 언베일을 켠 사람의 홈·탐색에만 나온다.
              12/29 사용자: 반반 나눈 큰 버튼 두 개로(고른 쪽만 색이 찬다). 나이 칸이 화면에 없어 유저 작품은 언베일이 열리지 않았다 —
              '성인 이용자만'을 고르면 나이가 비어 있을 때 '만 19세 이상'으로 저장한다(create/parse). */}
          <Section title={t('이용 대상 설정')} required={adultAllowed}>
            <p className="t-caption" style={{ margin: '-8px 0 12px', color: 'var(--color-text-tertiary)', lineHeight: 1.5 }}>
              {t('성인 이용자만으로 게시하면 전체 이용자로 바꿀 수 없어요.')}<br />{t('민감한 내용으로 판단되면 운영자가 상태를 바꿀 수 있어요.')}
            </p>
            <input type="hidden" name="adultOnly" value={adultLocked ? '1' : adultAllowed ? adultOnly : '0'} />
            <div role="radiogroup" aria-label={t('이용 대상 설정')} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {([['0', t('전체 이용자 이용 가능')], ['1', t('성인 이용자만 이용 가능')]] as const).map(([value, label]) => {
                const on = (adultLocked ? '1' : adultAllowed ? adultOnly : '0') === value, locked = adultLocked ? value === '0' : value === '1' && !adultAllowed
                return <button key={value} type="button" role="radio" aria-checked={on} disabled={locked} onClick={() => setAdultOnly(value)}
                  style={{ minHeight: 48, padding: 12, border: 0, borderRadius: 8, fontSize: fieldFont, fontWeight: 600, lineHeight: 1.3, wordBreak: 'keep-all', cursor: locked ? 'not-allowed' : 'pointer', opacity: locked ? 0.5 : 1,
                    transition: 'background-color 150ms, color 150ms', color: on ? 'var(--color-white)' : 'var(--color-text-primary)',
                    background: !on ? 'var(--color-surface-3)' : value === '1' ? 'linear-gradient(115deg, #ff1f5a 0%, #e0119d 55%, #9b1cff 100%)' : 'var(--color-lavender-600)' }}>{label}</button>
              })}
            </div>
            {adultLocked ? <p className="t-caption" style={{ marginTop: 8, color: 'var(--color-text-secondary)' }}>{t('성인 이용자만으로 게시한 작품이라 전체 이용자로 바꿀 수 없어요.')}</p>
              : !adultAllowed ? <p className="t-caption" style={{ marginTop: 8, color: 'var(--color-text-secondary)' }}>{t('성인 이용자만은 성인 인증을 마치면 고를 수 있어요.')}</p>
              : adultOnly === '1' && <p className="t-caption" style={{ marginTop: 8, color: 'var(--color-text-secondary)' }}>{t('등장인물은 모두 만 19세 이상 성인이어야 해요. 미성년 인물이 나오는 작품은 삭제될 수 있어요.')}</p>}
          </Section>
          <More label={t('대화 기본값 (권장 모델·출력량)')}>
          <Section title={t('대화 기본값')}>
            <div style={{ display: 'grid', gap: 24, padding: 16, borderRadius: 12, border: '1px solid var(--color-border)', background: 'color-mix(in srgb, var(--color-lavender-300) 4%, transparent)' }}>
              <div>
                <p className="t-body" style={{ fontWeight: 'var(--weight-medium)', marginBottom: 8 }}>{t('권장 모델')}</p>
                <SelectField name="recommendedModel" value={recModel} onChange={setRecModel} options={[{ value: '', label: t('기본 (서버 추천)') }, ...models.map(m => ({ value: m.id, label: m.name }))]} />
              </div>
              <div>
                <p className="t-body" style={{ fontWeight: 'var(--weight-medium)', marginBottom: 4 }}>{t('출력량')}</p>
                <StepSlider name="recommendedLength" label={t('출력량')} value={recLength} onChange={v => setRecLength(v as 'short' | 'scene' | 'plus' | 'long' | 'saga')}
                  steps={[{ value: 'short', label: t('짧은 장면') }, { value: 'scene', label: t('보통 장면') }, { value: 'plus', label: t('조금 긴 장면') }, { value: 'long', label: t('긴 장면') }, { value: 'saga', label: t('아주 긴 장면') }]} />
                {/* 12/8 모델별 권장 출력량(베이비챗 개별 설정) — 사용자가 그 모델로 바꾸면 이 출력량이 기본으로. */}
                <PerModelLengths models={models} defaultValue={i.recommendedPerModel ?? {}} />
              </div>
              <div>
                <p className="t-body" style={{ fontWeight: 'var(--weight-medium)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
                  {t('생각')}<span className="t-micro" style={{ padding: '2px 8px', borderRadius: 999, background: 'color-mix(in srgb, var(--color-lavender-300) 18%, transparent)', color: 'var(--color-accent-bright)', letterSpacing: 0 }}>BETA</span>
                </p>
                <StepSlider name="recommendedThinking" label={t('생각')} value={recThinking} onChange={setRecThinking}
                  steps={[{ value: 'low', label: t('빠름') }, { value: 'medium', label: t('가볍게') }, { value: 'high', label: t('보통') }, { value: 'xhigh', label: t('깊게') }, { value: 'max', label: t('최대') }]} />
              </div>
            </div>
          </Section>
          </More>
        </Panel>

        {/* ── 소개 페이지 ── */}
        {tab !== 'preview' && <StepNav tab={tab} onTab={openTab} hidden={hiddenTabs}
          finish={{ ready: canSubmit, pending, label: mode === 'edit' && !draft ? t('저장') : t('게시'), onBlocked: () => { goMissing(); toast(t('아직 필요: {items}', { items: missing.map(label => t(label)).join(' · ') })) } }}
          tryChat={mode === 'create' || draft ? { ready: missingToTry.length === 0, pending, onBlocked: () => toast(t('아직 필요: {items}', { items: missingToTry.map(label => t(label)).join(' · ') })) } : undefined} />}
        <Panel id="site-preview" show={desktop && tab === 'archive' && !!sitePreview}>
          {sitePreview && <iframe key={sitePreview.id} src={sitePreview.url} title={t('사이트 미리보기')} sandbox="allow-scripts allow-forms allow-popups"
            style={{ display: 'block', width: '100%', height: 'calc(100dvh - 96px)', border: '1px solid var(--color-border)', borderRadius: 10, background: 'var(--color-surface-1)' }} />}
        </Panel>
        {/* 1/2 대화방 화면 탭의 오른쪽 칸 — 소개 페이지 대신 대화방 미리보기(ui-components-editor 가 여기로 그린다). 좁은 창에서는 그 탭 안 맨 위에. */}
        <Panel id="room-preview" show={desktop && tab === 'screens'}><div id="room-preview-slot" /></Panel>
        <Panel id="preview" show={tab === 'preview' || (desktop && tab !== 'intro' && tab !== 'screens' && !(tab === 'archive' && sitePreview))}>
          {/* 11/19 사용자: 테스트 채팅 버튼을 뺐다 — 미리보기는 소개 페이지만. */}
          <DetailPreview d={snap} can={can} experienceType={experienceType} creator={creator} slug={slug} />
        </Panel>

      </form>
      {/* 11/20 사용자: 만든 작품을 지울 수 있게 — 두 번 눌러야 지운다(한 번 누르면 확인 문구로 바뀐다). 기존 대화방은 남는다. */}
      {mode === 'edit' && onDelete && <div style={{ padding: 'var(--space-6) 0 var(--space-4)', textAlign: 'center' }}>
        {/* 12/26 이전 판 — 삭제와 같은 자리, 삭제보다 앞에. */}
        {versions && <button type="button" onClick={() => { setVersionList('loading'); versions.list().then(setVersionList, () => { setVersionList(null); toast(msg('이전 글을 불러오지 못했어요.')) }) }} className="hit" style={footButton}>{t('이전 글')}</button>}
        <button type="button" disabled={deleteStep === 'busy'} onClick={async () => {
          if (deleteStep === 'idle') { setDeleteStep('confirm'); return }
          setDeleteStep('busy')
          try { const to = await onDelete(); savedRef.current = true; dropKept(); toast(msg('삭제했어요.')); router.push(to) } catch { setDeleteStep('idle'); setSaveError(msg('삭제하지 못했어요. 다시 시도해 주세요.')) }
        }} className="hit" style={{ minHeight: 44, padding: '8px 16px', border: 0, background: 'none', color: deleteStep === 'idle' ? 'var(--color-text-tertiary)' : 'var(--color-danger)', fontSize: 'var(--font-caption)', cursor: 'pointer' }}>
          {deleteStep === 'idle' ? t('작품 삭제') : deleteStep === 'confirm' ? t('한 번 더 누르면 삭제돼요. 되돌릴 수 없어요.') : t('삭제 중')}
        </button>
      </div>}
      <Sheet open={versionList !== null} onClose={() => setVersionList(null)} title={t('이전 글')}>
        <div style={{ display: 'grid', gap: 'var(--space-3)', paddingBottom: 'var(--space-3)' }}>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>{t('저장할 때마다 최근 10개를 남겨요. 고르면 화면만 그때 글로 채워지고, 저장해야 바뀌어요.')}</p>
          {versionList === 'loading' ? <p role="status" style={{ margin: 0, fontSize: 14, color: 'var(--color-text-tertiary)' }}>{t('불러오는 중')}</p>
            : (versionList?.length ?? 0) < 2 ? <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-tertiary)' }}>{t('아직 이전 글이 없어요.')}</p>
            : <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{versionList!.map((v, n) => <li key={v.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, borderBottom: '1px solid var(--color-border)', fontSize: 14 }}>
              <span>{new Date(v.at).toLocaleString(language, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
              {n === 0 ? <span style={{ color: 'var(--color-text-tertiary)' }}>{t('지금 저장된 글')}</span> : <button type="button" className="hit" onClick={() => void useVersion(v.id)} style={{ minHeight: 44, padding: '0 4px', border: 0, background: 'none', color: 'var(--color-text-primary)', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{t('이 글로 채우기')}</button>}
            </li>)}</ul>}
        </div>
      </Sheet>
      {/* 12/26 다시 열 때 — 닫기를 눌러도 쓰던 글이 사라지지 않게 '이어서 쓰기'로 본다(저장 전이라 원본은 그대로다). */}
      <Sheet open={!!kept} onClose={resumeKept} title={t('쓰던 글이 남아 있어요')}>
        {kept && (() => {
          const changed = kept.saved !== savedMark(baseline.current)
          const resumeButton = <Button key="resume" type="button" variant={changed ? 'secondary' : 'primary'} full onClick={resumeKept}>{t('이어서 쓰기')}</Button>
          const savedButton = <Button key="saved" type="button" variant={changed ? 'primary' : 'secondary'} full onClick={dropKept}>{t('저장된 것으로 열기')}</Button>
          return <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>
              {t('{when}에 이 기기에서 쓰고 저장하지 않은 글이에요.', { when: new Date(kept.at).toLocaleString(language, { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }) })}
              {changed && ` ${t('그 뒤에 따로 저장된 내용이 있어요. 이어서 쓰고 저장하면 그 내용을 덮어요.')}`}
              {hadNewPhotos(kept.entries) && ` ${t('새로 고른 캐릭터 이미지는 남지 않아서 다시 골라야 해요.')}`}
              {` ${t('저장된 것으로 열면 이 글은 지워져요.')}`}
            </p>
            {changed ? [savedButton, resumeButton] : [resumeButton, savedButton]}
          </div>
        })()}
      </Sheet>
      <Sheet open={!!leaving} onClose={() => setLeaving(null)} title={t('저장하지 않은 변경이 있어요')}>
        <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>
            {keepFailed ? t('이 기기에 보관하지 못해서, 그냥 나가면 사라져요.') : t('이 기기에는 남아 있어서, 다시 열면 이어서 쓸 수 있어요.')}
            {!keepFailed && leaving?.photos && ` ${t('새로 고른 캐릭터 이미지는 남지 않아서 다시 골라야 해요.')}`}
          </p>
          <Button type="button" variant="primary" full onClick={saveAndLeave}>{t('저장하고 나가기')}</Button>
          <Button type="button" variant="secondary" full onClick={() => { setLeaving(null); router.push(closeHref) }}>{t('그냥 나가기')}</Button>
        </div>
      </Sheet>
    </main>
  )
}

/** 캐릭터 소개 한 칸 ↔ 저장 칸 둘(tagline 40자 + personality). 둘 다 있고 다르면 줄바꿈으로 잇는다. */
function joinIntro(title: string, personality: string): string {
  return title && personality && personality !== title ? `${title}\n${personality}` : personality || title
}
/** 첫 줄이 40자 이내이고 아래에 글이 더 있으면 첫 줄이 한 줄 소개, 나머지가 성격. 아니면 글 전체가 성격이고 소개는 첫 줄 앞 40자. */
function splitIntro(text: string): { title: string; personality: string } {
  const whole = text.trim()
  const nl = whole.indexOf('\n')
  const first = (nl === -1 ? whole : whole.slice(0, nl)).trim()
  const rest = nl === -1 ? '' : whole.slice(nl + 1).trim()
  if (first.length <= 40 && rest) return { title: first, personality: rest.slice(0, 10000) }
  return { title: first.slice(0, 40), personality: whole.slice(0, 10000) }
}

/** 탭 패널. 감춰도 DOM 에 남긴다 — 값이 살아 있어야 한 번에 제출된다. order 로 같은 탭의 두 패널 순서를 정한다. */
function Panel({ id, show, order, children }: { id: string; show: boolean; order?: number; children: React.ReactNode }) {
  return <div id={`panel-${id}`} role="tabpanel" hidden={!show} inert={!show} style={order === undefined ? undefined : { order }}>{children}</div>
}

/** 섹션 — 제목은 카드 바깥. */
function Section({ title, subtitle, required, children }: { title: string; subtitle?: string; required?: boolean; children: React.ReactNode }) {
  return (
    <section style={{ marginTop: 'var(--space-6)' }}>
      {title && <h2 className="t-title-3" style={{ marginBottom: subtitle ? 4 : 12 }}>{title}{required && <Star />}</h2>}
      {subtitle && <p className="t-caption" style={{ color: 'var(--color-text-tertiary)', marginBottom: 12 }}>{subtitle}</p>}
      {children}
    </section>
  )
}

/** 섹션의 칸 묶음. 판(배경)은 두지 않는다 — 입력칸과 버튼이 각자 면을 갖고 있어 페이지 바닥 위에 바로 놓인다. */
function Card({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>
}

/** 이름·소개·설명만 따로 묶는 판 — 카드의 핵심 정보라 다른 필드와 시각적으로 구분한다. 만들기 화면에선 바탕색에 테두리만(베이비챗 식 층). */
function IdentityCard({ children }: { children: React.ReactNode }) {
  return <div style={{ background: 'var(--color-surface-1)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', padding: 'var(--space-4)' }}>{children}</div>
}

/** '고급 설정' 접기 버튼 — 카드 아래 전체 너비. 열리면 화살표가 뒤집힌다. 접힌 내용은 hidden 으로만 감춰 제출에 포함된다. */
function AdvancedToggle({ open, onToggle, controls }: { open: boolean; onToggle: () => void; controls: string }) {
  const t = useT()
  return (
    <button type="button" aria-expanded={open} aria-controls={controls} onClick={onToggle}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
        minHeight: 52, marginTop: 'var(--space-5)', padding: '14px 16px', borderRadius: 'var(--radius-button)',
        background: 'var(--color-surface-3)', border: 0, cursor: 'pointer',
        color: 'var(--color-text-primary)', fontSize: 'var(--font-body-size)',
      }}>
      {t('고급 설정')}
      <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none"
        style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform var(--motion-fast) var(--ease-standard)' }}>
        <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.33" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

/** 좌우 두 칸. 1fr 은 최소 폭이 입력 고유 폭에 잡혀 오른쪽 칸이 카드를 넘친다 — minmax(0,1fr) 로 눌러야 한다. */
function Two({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>{children}</div>
}

/** 값을 바깥이 들고 있는 한 줄 입력 (필수 판정용). 밑줄만, 상자 없음. */
function Controlled({ name, label, placeholder, max, value, onChange, big }: {
  name: string; label: string; placeholder?: string; max: number; value: string; onChange: (v: string) => void; big?: boolean
}) {
  const [focused, setFocused] = useState(false)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: fieldPad, ...box(focused) }}>
      <input name={name} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} maxLength={max}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} placeholder={placeholder} autoComplete="off"
        style={{ flex: 1, minWidth: 0, background: 'none', border: 0, outline: 'none', color: 'var(--color-text-primary)', fontSize: fieldFont }} />
      <Counter length={value.length} max={max} />
    </div>
  )
}

function ControlledArea({ name, label, placeholder, max, rows, value, onChange }: {
  name: string; label: string; placeholder?: string; max: number; rows: number; value: string; onChange: (v: string) => void
}) {
  const [focused, setFocused] = useState(false)
  return (
    <div style={{ padding: fieldPad, paddingBottom: 'var(--field-pad-b, 3px)', ...box(focused) }}>
      <textarea name={name} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} rows={rows} placeholder={placeholder}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={{ width: '100%', background: 'none', border: 0, outline: 'none', resize: 'none', color: 'var(--color-text-primary)', fontSize: fieldFont, lineHeight: 1.5, fontFamily: 'inherit' }} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', minHeight: 14 }}>
        <Counter length={value.length} max={max} />
      </div>
    </div>
  )
}

/** 성별 — 글자 칩에서 고른다(10/8: 체형 사진 삭제, 10/19: 체형 선택 삭제). */
function BodyPicker({ gender, onGender }: { gender: string; onGender: (g: string) => void }) {
  const t = useT()
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="t-micro" style={{ textTransform: 'none', letterSpacing: 0, color: 'var(--color-text-tertiary)', marginBottom: 10 }}>{t('성별')}</legend>
      <ChoiceChips name="gender" value={gender} onChange={onGender} columns={2}
        options={GENDER_TYPES.map((g) => ({ value: g, label: t(GENDER_PRESETS[g].label) }))} />
    </fieldset>
  )
}

const REACTION_TRAITS = [
  { name: 'jealousy', label: msg('질투'), choices: [msg('적음'), msg('보통'), msg('많음')], summaries: [msg('질투 적음'), msg('질투 보통'), msg('질투 많음')] },
  { name: 'initiative', label: msg('다가가는 방식'), choices: [msg('기다림'), msg('상황에 따라'), msg('먼저')], summaries: [msg('수동'), msg('유연'), msg('주도')] },
  { name: 'emotionalExpression', label: msg('감정 표현'), choices: [msg('절제함'), msg('적당히'), msg('솔직함')], summaries: [msg('표현 절제'), msg('표현 보통'), msg('표현 솔직')] },
] as const

function ReactionTraits({ initial }: { initial: FormInitial }) {
  const [open, setOpen] = useState(false)
  const [touched, setTouched] = useState<string[]>([])
  const t = useT()
  const reduceMotion = useReducedMotion()
  // Keep exact saved values until the user explicitly chooses a new level.
  const [values, setValues] = useState(() => ({
    jealousy: initial.jealousy,
    initiative: initial.initiative,
    emotionalExpression: initial.emotionalExpression,
  }))
  const level = (value: number) => value < 34 ? 0 : value > 66 ? 2 : 1
  const balanced = REACTION_TRAITS.every(({ name }) => level(values[name]) === 1)
  const summary = balanced ? t('균형') : REACTION_TRAITS.map(({ name, summaries }) => t(summaries[level(values[name])]!)).join(' · ')
  return (
    <div className="stack" style={{ gap: 12, paddingTop: 20 }}>
      {REACTION_TRAITS.map(({ name }) => <input key={name} type="hidden" name={name} value={values[name]} />)}
      {touched.map(name => <input key={name} type="hidden" name="agencyExplicitField" value={`personality.${name}`} />)}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="t-body" style={{ flex: 1, minWidth: 0, fontWeight: 'var(--weight-semibold)' }}>{t('반응 성향')}</span>
        <motion.button whileTap={reduceMotion ? undefined : { scale: 0.9 }} transition={{ type: 'spring', stiffness: 450, damping: 25 }} type="button" aria-label={open ? t('반응 성향 편집 접기') : t('반응 성향 편집')} aria-expanded={open} aria-controls="reaction-traits" onClick={() => setOpen((v) => !v)}
          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, padding: 4, border: 0, borderRadius: 'var(--radius-sm)', background: 'rgba(255, 255, 255, 0.05)', color: 'var(--color-text-secondary)', cursor: 'pointer', flexShrink: 0 }}>
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m16 3 5 5M4 20l4.5-1L21 6.5a2.12 2.12 0 0 0-3-3L5.5 16 4 20Z" />
          </svg>
        </motion.button>
      </div>
      <p className="t-caption" style={{ color: 'var(--color-text-secondary)', marginTop: -8 }}>{summary}</p>
      <div id="reaction-traits" hidden={!open}>
        <div className="stack" style={{ gap: 16 }}>
          {REACTION_TRAITS.map(({ name, label, choices }) => (
            <fieldset key={name} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              <legend className="t-body" style={{ marginBottom: 8, fontWeight: 'var(--weight-semibold)' }}>{t(label)}</legend>
              <ChoiceChips columns={3} value={String(level(values[name]))}
                options={choices.map((choice, index) => ({ value: String(index), label: t(choice) }))}
                onChange={(value) => {
                  setTouched(previous => previous.includes(name) ? previous : [...previous, name])
                  setValues((previous) => ({ ...previous, [name]: [20, 50, 80][Number(value)] }))
                }} />
            </fieldset>
          ))}
        </div>
      </div>
    </div>
  )
}

/** 시작 설정의 장면 정보 — 그 장면 줄 가운데 시작 상황·시각·장소가 적힌 첫 줄에서(시드가 넣은 값). */
function sceneMeta(entries: FormInitial['sampleDialogue'], scene: string) {
  const hit = (entries as Array<FormInitial['sampleDialogue'][number] & { scene?: string; context?: string; time?: string; location?: string; status?: string }>)
    .find(t => t.purpose === 'intro' && t.scene === scene && (t.context || t.time || t.location || t.status))
  return hit ? { context: hit.context, time: hit.time, location: hit.location, status: hit.status } : {}
}

/** 12/8 사용자: 설명·칸이 많으면 피로하다 — 자주 안 쓰는 칸은 한 줄 '펼치기' 안에. 값은 접혀 있어도 그대로 저장된다(details 는 DOM 에 남는다). */
function More({ label, children }: { label: string; children: React.ReactNode }) {
  return <details className="create-more" style={{ marginTop: 8 }}>
    <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', alignItems: 'center', gap: 6, minHeight: 48, padding: '0 4px', fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)' }}>
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>{label}
    </summary>
    {children}
  </details>
}

const INTRO_ADDS: Array<[string, string]> = [['scenes', '시작 상황'], ['persona', '페르소나'], ['guide', '플레이 가이드'], ['replies', '추천 답변'], ['prompt', '보조 프롬프트'], ['site', '웹사이트']]
