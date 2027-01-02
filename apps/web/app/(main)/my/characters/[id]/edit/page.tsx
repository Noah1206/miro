import { features, voicePickEnabled } from '@miro/config'
import { recommendableModels } from '@/lib/ai/chat-models'
import { notFound, redirect } from 'next/navigation'
import { currentUser } from '@/lib/auth'
import { getOwnedCharacter } from '@/lib/owned'
import { genreValues } from '@/lib/genres'
import { voiceOptions } from '@/lib/voice'
import { CharacterForm, type FormInitial } from '@/app/(main)/create/character-form'
import { deleteCharacter, listVersions, readVersion, updateCharacterForm } from './actions'
import { creatorKeyOf, creatorOf } from '@/lib/creators'
import { isMinor } from '@/lib/payments/minor'
import { profileStatus } from '@/lib/relationship-profile'
import { freshSettingDigest } from '@miro/engine'
import { siteUrl } from '@/lib/work-site'
import { isUuid } from '@/lib/uuid'

/** 편집 = 만들기와 같은 폼에 저장된 값을 채운 것. 항목·모양이 다르면 두 화면이 서로 거짓말을 한다. */
export default async function EditCharacter({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ room?: string }> }) {
  const user = await currentUser()
  if (!user) redirect('/login')
  const { id } = await params
  // 12/26 초안 방의 '설정 고치기'로 왔으면 저장한 뒤 그 방으로 돌아간다.
  const { room } = await searchParams, back = isUuid(room ?? '') ? `/chat/${room}` : undefined
  const owned = await getOwnedCharacter(id, user.id)
  if (!owned) notFound()
  const { character: c, world, contact, visual } = owned
  const rel = c.initialRelationship as Record<string, number | string>
  const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback)
  const table = profileStatus(c)

  const initial: Partial<FormInitial> = {
    experienceType: c.experienceType, audience: c.audience,
    name: c.name, title: c.tagline ?? '', worldSetting: world?.worldSetting ?? '', worldLocation: world?.location ?? '',
    age: c.age ?? '', mbti: c.mbti ?? '', nationality: c.nationality ?? '', occupation: c.occupation ?? '',
    // 12/26 공식 작품(slug 있음)의 비공개 설정은 시드가 넣은 긴 글이라 여기서 고치지 않는다 — undefined 면 칸이 없고 저장된 값이 남는다.
    personality: c.personality, secret: c.slug ? undefined : c.secret ?? '', secretDigest: c.slug ? undefined : freshSettingDigest(c.secret, c.secretDigest, c.secretDigestHash) ?? undefined, hobbies: c.hobbies, dislikes: c.dislikes,
    mood: genreValues(world?.genre ?? null),
    jealousy: c.jealousy, initiative: c.initiative, emotionalExpression: c.emotionalExpression,
    gender: visual?.bodyProfile?.gender ?? 'male', build: visual?.bodyProfile?.build ?? 'average', voiceId: c.voiceId ?? '', ensembleVoices: c.ensembleVoices ?? {}, ensemblePhotos: c.ensemblePhotos ?? {}, ensembleCast: c.ensembleCast ?? [],
    height: visual?.bodyProfile?.height ?? '', detail: visual?.bodyProfile?.detail ?? '',
    eyes: visual?.baseFace?.eyes ?? '', nose: visual?.baseFace?.nose ?? '', jaw: visual?.baseFace?.jaw ?? '',
    skin: visual?.baseFace?.skin ?? '', distinctive: visual?.baseFace?.distinctive ?? '',
    hairColor: visual?.hair?.color ?? '', hairLength: visual?.hair?.length ?? '', hairStyle: visual?.hair?.style ?? '',
    expression: visual?.expressionTendency ?? '', styleTags: visual?.styleTags ?? [],
    stage: typeof rel.stage === 'string' ? rel.stage : 'stranger',
    trust: num(rel.trust, 30), attraction: num(rel.attraction, 10), emotionalDistance: num(rel.emotionalDistance, 60),
    attachment: num(rel.attachment, 10), protectiveness: num(rel.protectiveness, 20), relJealousy: num(rel.jealousy, 0),
    bonding: typeof rel.bonding === 'string' ? rel.bonding : '',
    relationshipProfile: table.profile, profileStatus: table.status,
    relationshipKeywords: c.relationshipKeywords,
    contactEnabled: contact?.enabled ?? true,
    contactFrequency: contact?.contactFrequency ?? 50, initiativeLevel: contact?.initiativeLevel ?? 50,
    replyDelayMinutes: contact?.replyDelayMinutes ?? 5,
    activeHoursStart: contact?.activeHoursStart ?? '08:00', activeHoursEnd: contact?.activeHoursEnd ?? '23:00',
    preferredChannel: contact?.preferredChannel ?? 'message',
    photoProbability: contact?.photoProbability ?? 20, voiceMessageProbability: contact?.voiceMessageProbability ?? 20,
    callProbability: contact?.callProbability ?? 30, videoCallProbability: contact?.videoCallProbability ?? 10,
    senderLabel: contact?.presentation?.senderLabel ?? '',
    startingContext: c.startingContext ?? '', startingTime: c.startingTime, sampleDialogue: c.sampleDialogue, lore: c.lore, loreLimit: c.loreLimit, situationImages: c.situationImages, bgm: c.bgm, photoScenes: c.photoScenes ?? [], presetPersonas: c.presetPersonas ?? [], personaGuide: c.personaGuide ?? '', personaRequired: c.personaRequired, statusFormat: c.statusFormat, stats: c.stats, playGuide: c.playGuide, firstReplies: c.firstReplies, endings: c.endings, archive: c.archive, rules: c.rules, creatorComment: c.creatorComment, commentsEnabled: c.commentsEnabled, sceneExtras: c.sceneExtras, uiComponents: c.uiComponents, promptStyle: c.promptStyle, promptTemplate: c.promptTemplate, profileDetails: c.profileDetails, audienceAll: c.audienceAll, recommendedPerModel: c.recommendedChat?.perModel ?? {}, archiveLink: c.archiveLink ?? '', archiveSite: c.archiveSite ? { id: c.archiveSite, url: siteUrl(c.archiveSite) } : null, recommendedModel: c.recommendedChat?.model ?? '', recommendedLength: c.recommendedChat?.length ?? 'scene', recommendedThinking: c.recommendedChat?.thinking ?? 'low', adultOnly: c.adultOnly,
    commands: c.commands, media: contact?.presentation?.media ?? 'text', intimacy: c.intimacy ?? '',
    images: c.images,
  }

  return (
    <CharacterForm mode="edit" experienceType={c.experienceType} creationId={id} userId={user.id} capabilities={features()} voices={voicePickEnabled()?await voiceOptions(user.id):[]} models={await recommendableModels(user.id)} adultAllowed={!(await isMinor(user.id))} onDelete={deleteCharacter.bind(null, id)} draft={c.isDraft} creator={await creatorOf(creatorKeyOf(c) ?? user.id, user.id)} slug={c.slug} initial={initial} action={updateCharacterForm.bind(null, id)}
      returnTo={back} closeHref={back ?? (c.isDraft ? '/my/characters?filter=draft' : `/character/${id}`)}
      versions={{ list: listVersions.bind(null, id), read: readVersion.bind(null, id) }} />
  )
}
