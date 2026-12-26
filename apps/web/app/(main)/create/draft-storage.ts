import type { FormInitial } from './character-form'
import { parseCharacterForm } from './parse'

export { activeDraftKey } from '@/lib/create-character-types'
export const draftStorageKey = (userId: string, type: 'chat' | 'reality', draftId: string) =>
  `miro:create:draft:${userId}:${type}:${draftId}`

/** Text settings are local until explicitly saved. File inputs cannot be serialized. */
export function serializableDraft(form: HTMLFormElement): Array<[string, string]> {
  const entries: Array<[string, string]> = []
  new FormData(form).forEach((value, key) => { if (typeof value === 'string') entries.push([key, value]) })
  return entries
}

export function restoreDraft(entries: Array<[string, string]>, type: 'chat' | 'reality'): Partial<FormInitial> {
  const form = new FormData()
  for (const [key, value] of entries) form.append(key, value)
  form.set('experienceType', type)
  form.set('intent', 'draft')
  const name = String(form.get('name') ?? '')
  const personality = String(form.get('personality') ?? '')
  if (!name.trim()) form.set('name', '임시 이름')
  const p = parseCharacterForm(form, type)
  const c = p.character, r = p.initialRelationship, v = p.visual, contact = p.contact
  return {
    name, title: c.tagline ?? '', personality, secret: c.secret ?? '', voiceId: p.voiceId ?? '', ensembleVoices: p.ensembleVoices, ensemblePhotos: p.ensemblePhotos, ensembleCast: p.ensembleCast, audience: c.audience,
    age: c.age ?? '', mbti: c.mbti ?? '', nationality: c.nationality ?? '', occupation: c.occupation ?? '',
    hobbies: c.hobbies, dislikes: c.dislikes, mood: p.world.genre?.split(' · ') ?? [],
    jealousy: c.jealousy, initiative: c.initiative, emotionalExpression: c.emotionalExpression,
    relationshipKeywords: c.relationshipKeywords, startingContext: c.startingContext ?? '', startingTime: p.startingTime ?? '',
    worldSetting: p.world.worldSetting ?? '', worldLocation: p.world.location ?? '', sampleDialogue: c.sampleDialogue, lore: c.lore, situationImages: c.situationImages, bgm: c.bgm, photoScenes: c.photoScenes ?? [], presetPersonas: c.presetPersonas ?? [], personaGuide: c.personaGuide ?? '', personaRequired: c.personaRequired, recommendedModel: c.recommendedChat?.model ?? '', recommendedLength: c.recommendedChat?.length ?? 'scene', recommendedThinking: c.recommendedChat?.thinking ?? 'low', adultOnly: c.adultOnly,
    // 12/19 새로고침·탭 복원 때 아래 칸들이 빠져 비워졌다(다음 입력에서 로컬 초안까지 덮였다) — 편집 화면(my/characters/[id]/edit)이 채우는 것과 같게.
    loreLimit: c.loreLimit, statusFormat: c.statusFormat, stats: c.stats, playGuide: c.playGuide, firstReplies: c.firstReplies, endings: c.endings, archive: c.archive, rules: c.rules,
    creatorComment: c.creatorComment, commentsEnabled: c.commentsEnabled, sceneExtras: c.sceneExtras, uiComponents: c.uiComponents, promptStyle: c.promptStyle, promptTemplate: c.promptTemplate,
    profileDetails: c.profileDetails, audienceAll: c.audienceAll, recommendedPerModel: c.recommendedChat?.perModel ?? {}, archiveLink: c.archiveLink ?? '',
    archiveSite: c.archiveSite ? { id: c.archiveSite, url: process.env.NODE_ENV === 'production' ? `https://w-${c.archiveSite}.miroapp.app/` : `/work-site/${c.archiveSite}/` /* lib/work-site siteUrl 과 같다(그 파일은 서버 전용이라 여기서 못 부른다) */ } : null, intimacy: c.intimacy ?? '', linkShared: p.linkSharedOn,
    commands: c.commands, media: contact.presentation.media ?? 'text',
    stage: r.stage, trust: r.trust, attraction: r.attraction, relJealousy: r.jealousy,
    protectiveness: r.protectiveness, emotionalDistance: r.emotionalDistance, attachment: r.attachment,
    bonding: r.bonding ?? '',
    gender: 'male', build: 'average', height: '', detail: '',   // 11/12 성별·체형 칸 삭제 — 폼 초기값 모양만 맞춘다
    eyes: v.baseFace.eyes ?? '', nose: v.baseFace.nose ?? '', jaw: v.baseFace.jaw ?? '', skin: v.baseFace.skin ?? '', distinctive: v.baseFace.distinctive ?? '',
    hairColor: v.hair.color ?? '', hairLength: v.hair.length ?? '', hairStyle: v.hair.style ?? '', expression: v.expressionTendency ?? '', styleTags: v.styleTags,
    contactEnabled: contact.enabled, contactFrequency: contact.contactFrequency, initiativeLevel: contact.initiativeLevel,
    replyDelayMinutes: contact.replyDelayMinutes, activeHoursStart: contact.activeHoursStart, activeHoursEnd: contact.activeHoursEnd,
    preferredChannel: contact.preferredChannel, photoProbability: contact.photoProbability, voiceMessageProbability: contact.voiceMessageProbability,
    callProbability: contact.callProbability, videoCallProbability: contact.videoCallProbability, senderLabel: contact.presentation.senderLabel ?? '',
    isPublic: p.isPublicOn, images: [],
  }
}
