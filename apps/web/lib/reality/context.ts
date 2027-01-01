import { staticSetting } from '@miro/domain'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { POLICY } from '@miro/config'
import { authoredCharacter, languageRule, localIso, personaLines } from '@miro/domain'
import { db, characters, characterVisualIdentities, messages, roleplaySessions, users, userSettings, worlds } from '@miro/db'
import { memoryRetriever } from '@/lib/ai/memory'
import { characterContext, conversationContext } from '@/lib/simulation/character-context'
import { getConversationPersona } from '@/lib/persona'
import { characterCanSeeMessage } from '@/lib/messenger/inbox'
import type { UserGroundingEvidence } from '@miro/engine'

/** Only visible, owned conversation data may ground a proactive message. */
export async function loadRealityContext(sessionId: string, userId: string, reason: string) {
  const [owner] = await db.select({ id: roleplaySessions.id, character: characters, worldSetting: worlds.worldSetting, worldGenre: worlds.genre, language: userSettings.language, timeZone: userSettings.timeZone }).from(roleplaySessions)
    .innerJoin(users, eq(users.id, roleplaySessions.userId))
    .leftJoin(userSettings, eq(userSettings.userId, roleplaySessions.userId))
    .innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .leftJoin(worlds, eq(worlds.id, roleplaySessions.worldId))
    .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, userId),
      isNull(roleplaySessions.deletedAt), isNull(roleplaySessions.restrictedAt), isNull(users.deletedAt), isNull(characters.deletedAt))).limit(1)
  if (!owner) return null
  const [recent, memories, visual, persona] = await Promise.all([
    db.select().from(messages)
      .where(and(eq(messages.sessionId, sessionId), isNull(messages.hiddenAt), characterCanSeeMessage, inArray(messages.role, ['user', 'character', 'narrator', 'npc'])))
      .orderBy(desc(messages.turnIndex), desc(messages.createdAt), desc(messages.id)).limit(12),
    memoryRetriever.retrieve({ sessionId, userId, query: reason, limit: 8 }),
    db.select().from(characterVisualIdentities)
      .where(and(eq(characterVisualIdentities.characterId, owner.character.id), eq(characterVisualIdentities.isActive, true)))
      .orderBy(desc(characterVisualIdentities.version), desc(characterVisualIdentities.createdAt), desc(characterVisualIdentities.id)).limit(1),
    getConversationPersona(userId, sessionId),
  ])
  // 먼저 연락 문장에는 작성자가 쓴 설정만 — 관계 성격표는 규칙이 읽는 파생 값이다.
  const { identity, personality, worldRole, appearance } = authoredCharacter(characterContext(owner.character, visual[0]))
  // 기록 시각은 '지금'(currentTime, 현지)과 같은 기준으로 — UTC 면 한국 오전 대화가 '어제'로 읽혔다.
  const timeZone = owner.timeZone ?? POLICY.reality.defaultTimeZone
  return {
    authoredCharacter: { identity, personality, worldRole, ...(appearance ? { appearance } : {}) },
    worldSetting: staticSetting(owner.worldSetting, 'world'),
    worldGenre: owner.worldGenre,
    // 문자는 상대를 이름으로 부른다 — 사용자가 정한 페르소나(없으면 줄이 없다).
    userPersona: persona ? personaLines(persona) : null,
    // 사용자가 고른 언어로 쓴다(한국어면 줄이 없다).
    languageRule: languageRule(owner.language),
    groundingEvidence: [
      ...memories.filter(m => m.sourceMessageId && m.sourceText).map(m => ({ id: m.sourceMessageId!, kind: m.sourceRole === 'character' ? 'character_words' as const : 'user_statement' as const, text: m.sourceText!, occurredAt: m.sourceOccurredAt?.toISOString() })),
      ...recent.filter(m => m.role === 'user').map(m => ({ id: m.id, kind: 'user_statement' as const, text: m.content, occurredAt: m.createdAt.toISOString() })),
      ...(worldRole.startingContext ? [{ id: 'authored:starting-context', kind: 'authored_context' as const, text: worldRole.startingContext }] : []),
    ] as UserGroundingEvidence[],
    recentMessages: conversationContext(recent.reverse(), timeZone).map(m => ({ ...m, content: m.content.slice(0, 1000),
      blocks: m.blocks?.map(b => ({ ...b, text: b.text.slice(0, 1000) })) })),
    memories: memories.map(m => ({ id: m.id, type: m.type, content: m.content.slice(0, 600), sourceMessageId: m.sourceMessageId, at: localIso(m.createdAt, timeZone) })),
  }
}
