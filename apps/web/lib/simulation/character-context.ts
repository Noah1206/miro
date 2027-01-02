import { staticLore, staticSetting } from '@miro/domain'
import { clipIntro } from '@/lib/intro-dialogue'
import type { characters, characterVisualIdentities, messages } from '@miro/db'
import { bondingCurveOf, localIso, LOOK_RESET, LOOK_TAG, SCENE_TAG, parseRelationshipProfile, type CharacterCore, type UiTag } from '@miro/domain'
import { freshSettingDigest, type RecentMessage } from '@miro/engine'
import { officialAi, officialSamples, officialStartingContext } from '@/lib/editorial/official-copy'
import { photoMessageText } from '@/lib/messenger/photo-context'
import { dropImageCodes } from '@/lib/image-codes'
import { parseLooks, parseStage } from '@/lib/ui-screens'

const DIGEST_NOTE = '(아래는 긴 설정을 간추린 핵심이다. 자세한 원문은 관련된 장면에서 따로 제공된다.)'
const OPEN_PARTS = '(작품 페이지에 싣지 않은 설정이다. 이 가운데 외모·직업·말투·관계처럼 만나면 아는 것은 평소대로 드러내고, 비밀·속마음·숨은 사연으로 적힌 것만 숨긴다.)'

function uiOf(list: typeof characters.$inferSelect['uiComponents'] | null): { ui?: CharacterCore['worldRole']['ui'] } {
  const shown = (list ?? []).filter(u => u.kind === 'jsx' && u.tag && u.when && u.when !== 'button')
  const looks = parseLooks(list?.find(u => u.kind === 'looks')?.code).filter(l => l.when === 'ai')
  const tags: UiTag[] = shown.flatMap(u => u.when === 'always' || u.when === 'keyword' ? [{ tag: u.tag!, when: u.when, keywords: u.keywords ?? [], guide: u.guide ?? '', props: u.props ?? [], ...(u.place && u.place !== 'reply' ? { place: u.place } : {}) }] : [])
  // 대화방 모습도 태그 하나로 — 이름을 골라 부르면 색과 배경이 바뀐다.
  if (looks.length) tags.push({ tag: LOOK_TAG, when: 'always', keywords: [], guide: `장면의 때·장소·분위기가 바뀌는 순간 한 번만 넣는다. 대화방의 색과 배경이 그 모습으로 바뀌어 다음에 바꿀 때까지 이어진다. 모습 이름: ${looks.map(l => l.name).join(', ')}, ${LOOK_RESET}(원래대로)`,
    props: [{ name: 'name', type: 'string', def: `'${looks[0]!.name.replace(/'/g, '')}'`, desc: [...looks.map(l => `${l.name}: ${l.guide || '이름에 어울리는 장면'}`), `${LOOK_RESET}: 그 장면이 끝나 원래 모습으로`].join(' / ') }] })
  // 장면 배경 — 장소를 바꾸고 인물을 세운다. 이름은 만든 사람이 올린 것만.
  const stage = parseStage(list?.find(u => u.kind === 'stage')?.code)
  if (stage) {
    const people = [...new Set(stage.cast.map(c => c.who))].map(who => `${who}(${stage.cast.filter(c => c.who === who).map(c => c.mood).join('·')})`)
    // 이번 턴 지시에는 앞 200자만 다시 실린다 — 이 작품의 이름으로 쓴 예시를 맨 앞에.
    const art = stage.cast.at(-1), eg = [...(stage.places.length ? [`장소가 바뀌면 <${SCENE_TAG} place='${stage.places.at(-1)!.name}' />`] : []), ...(art ? [`인물이 나타나거나 표정이 바뀌면 그 대사 바로 앞에 <${SCENE_TAG} who='${art.who}' mood='${art.mood}' />`, `자리를 떠나면 떠나는 글을 다 쓴 바로 뒤에 <${SCENE_TAG} out='${art.who}' />`] : [])]
    tags.push({ tag: SCENE_TAG, when: 'always', keywords: [], guide: `${eg.join(', ')}. 화면 뒤의 그림을 바꾸는 태그라 한 답에 여러 번 넣어도 되고, 그대로면 넣지 않는다.`,
      props: [...(stage.places.length ? [{ name: 'place', type: 'string', def: art ? '' : `'${stage.places.at(-1)!.name}'`, desc: `장소 — 이 가운데 하나: ${stage.places.map(p => p.name).join(', ')}` }] : []),
        ...(people.length ? [{ name: 'who', type: 'string', def: `'${art!.who}'`, desc: `인물과 고를 수 있는 표정 — ${people.join(', ')}` }, { name: 'mood', type: 'string', def: `'${art!.mood}'`, desc: '그 인물의 표정' }, { name: 'out', type: 'string', def: '', desc: '자리를 떠난 인물' }] : [])] })
  }
  return tags.length || shown.length ? { ui: { names: [...shown.map(u => u.tag!), ...(looks.length ? [LOOK_TAG] : []), ...(stage ? [SCENE_TAG] : [])], tags } } : {}
}

/** One authored identity projection for reply and proactive paths. No inferred demographic traits. */
export function characterContext(
  c: typeof characters.$inferSelect,
  visual?: typeof characterVisualIdentities.$inferSelect | null,
  /** 1/1 대화 턴만 true — 엔진이 대화에 맞춰 골라 싣는다. 나머지(문자·성격 규칙 정리·하루 일과)는 긴 설정의 앞부분만 받는다. */
  full = false,
): CharacterCore {
  // 11/6 남성향: 화면용으로 줄인 소개·말투·첫 장면 대신 작성한 원본 설정을 읽는다(없으면 DB 그대로).
  const ai = officialAi(c)
  // 12/26 유저 작품의 '비밀설정'에는 비밀뿐 아니라 옮겨온 원고 전체도 들어온다 — 외모·직업까지 숨기지 않게 무엇을 숨길지 알려 준다(엔진은 이 칸을 '유저는 모른다'로 싣는다).
  const whole = ai?.secret ?? (c.secret && !c.slug ? `${OPEN_PARTS}\n${c.secret}` : c.secret)
  const secret = full ? whole : staticSetting(whole, 'secret')
  // 1/2 긴 비밀설정의 핵심 요약 — 대화 턴에서, 지금 글로 만든 요약일 때만(공식 작품은 시드 원문을 읽으므로 쓰지 않는다).
  const digest = full && !ai?.secret && !c.slug ? freshSettingDigest(c.secret, c.secretDigest, c.secretDigestHash) : null
  return {
    id: c.id, ownerId: c.ownerId, isOfficial: c.isOfficial,
    identity: { name: c.name, age: c.age, nationality: c.nationality, occupation: c.occupation, mbti: c.mbti },
    personality: {
      personality: ai?.personality ?? c.personality, secret, ...(digest ? { secretDigest: `${OPEN_PARTS}\n${DIGEST_NOTE}\n${digest}` } : {}), values: ai?.values ?? c.values, speechStyle: ai?.speechStyle ?? c.speechStyle,
      userNickname: c.userNickname, hobbies: c.hobbies, dislikes: c.dislikes,
      jealousy: c.jealousy, initiative: c.initiative, emotionalExpression: c.emotionalExpression,
      bonding: bondingCurveOf(c, c.initialRelationship.bonding),
      relationshipProfile: parseRelationshipProfile(c.relationshipProfile),
    },
    worldRole: {
      socialPosition: c.socialPosition, startingContext: ai?.startingContext ?? officialStartingContext(c),
      // 12/29 사진을 아직 안 올린 이미지 코드는 저장 글에 남아 있다(만들기 저장) — 말투 예시로 AI 에게 줄 때는 지운다(글이 빈 줄은 엔진이 뺀다).
      sampleDialogue: officialSamples(c, c.sampleDialogue).map(t => ({ ...t, text: dropImageCodes(t.text) })), lore: full ? c.lore : staticLore(c.lore), loreLimit: c.loreLimit,
      ...(c.statusFormat ? { statusFormat: c.statusFormat } : {}), ...(c.stats.length ? { stats: c.stats } : {}), ...(c.ensembleCast?.length ? { cast: c.ensembleCast } : {}),
      ...(c.intimacy?.trim() ? { intimacy: c.intimacy } : {}),
      ...(c.rules?.trim() ? { rules: c.rules } : {}),
      ...(c.promptStyle === 'strict' || c.promptStyle === 'core' ? { promptStyle: c.promptStyle } : {}),
      ...(c.promptTemplate === 'roleplay' || c.promptTemplate === 'simulation' || c.promptTemplate === 'custom' ? { promptTemplate: c.promptTemplate } : {}),
      // 1/2 답 안에 그리는 화면 — 대화 턴에만(문자·성격 규칙 정리에는 싣지 않는다).
      ...(full ? uiOf(c.uiComponents) : {}),
      // 11/18 상황별 사진은 답을 쓰는 AI 가 직접 고른다(바베챗식) — 설명(없으면 키워드)과 언베일 전용 여부만, 주소는 싣지 않는다.
      ...(c.situationImages?.length ? { situationImages: c.situationImages.map(e => ({ situation: (e.situation || e.keywords.join(', ') || (e.tags ?? []).join(', ')).slice(0, 120), ...(e.adult ? { adult: true } : {}), ...(e.tags?.length ? { tags: e.tags } : {}), ...(e.outfit ? { outfit: e.outfit } : {}) })) } : {}),
    },
    visualIdentityId: visual?.id ?? null, contactProfileId: null,
    ...(visual ? { appearance: {
      baseFace: visual.baseFace, bodyProfile: visual.bodyProfile, hair: visual.hair,
      styleTags: visual.styleTags, expressionTendency: visual.expressionTendency, outfitProfile: visual.outfitProfile,
    } } : {}),
  }
}

/**
 * System/moderated messages are never dialogue evidence; narrator knowledge stays separate.
 * timeZone 을 주면 기록 시각을 사용자 현지 시각(오프셋 포함)으로 쓴다 — 프롬프트의 '지금' 과 같은 날짜 기준이 된다.
 */
export function conversationContext(rows: Array<typeof messages.$inferSelect>, timeZone?: string): RecentMessage[] {
  // 1/1 긴 인트로(turnIndex < 0)는 AI 가 읽을 만큼만.
  return clipIntro(rows.filter(m => m.role !== 'system' && !m.hiddenAt), m => m.turnIndex < 0 && m.kind === 'text').map(m => {
    const blocks = m.blocks.filter((b): b is { type: string; speaker?: string | null; text: string } =>
      ['dialogue', 'action', 'narrative', 'npc', 'world', 'thought', 'component'].includes(String(b.type)) && typeof b.text === 'string')
    const speaker = blocks.find(b => b.type === 'npc' && typeof b.speaker === 'string')?.speaker
    return {
      id: m.id, role: m.role as RecentMessage['role'], kind: m.kind,
      content: photoMessageText(m), at: timeZone ? localIso(m.createdAt, timeZone) : m.createdAt.toISOString(),
      knowledgeScope: m.role === 'narrator' ? 'omniscient' : 'participant',
      ...(speaker ? { npcName: speaker } : {}),
      ...(blocks.length ? { blocks } : {}),
    }
  })
}
