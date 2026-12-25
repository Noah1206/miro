import { and, eq, inArray, isNull, lt } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { POLICY, callAllowedFor, feature, voiceCallTesters, type CharacterMedia } from '@miro/config'
import { db, callSessions, characters, contactProfiles, messages, realityContacts, relationships, roleplaySessions, userSettings, users } from '@miro/db'
import { contactBoundaryActive } from '@miro/domain'
import type { CallChannel } from '@miro/domain'
import { resolveCallMedia } from '@miro/providers'
import { commit, reserve, rollback, UsageExceededError } from '@/lib/usage/guard'
import { track } from '@/lib/analytics/track'
import { observe } from '@/lib/observe'
import { characterAvailability } from '@/lib/reality/routine'
import { isUuid } from '@/lib/uuid'

export { UsageExceededError }

const usageKind = (c: CallChannel): 'voiceCallPerMinute' | 'videoCallPerMinute' =>
  c === 'voice' ? 'voiceCallPerMinute' : 'videoCallPerMinute'

/**
 * 사용자가 거는 통화. 캐릭터가 지금 받을 수 있으면(생활 리듬이 free) 바로 연결하고 1분을 먼저 예약한다.
 * 근무·수면 중이면 받지 않는다 — 기록만 남고 사용량은 없다. 성격에 따라 나중에 "못 받아서 미안" 문자가 예약된다.
 */
/** 이 방의 캐릭터 유형(대화만/음성/음성+영상). 통화 문을 여닫는 기준(10/19). 모르는 방이면 text. */
export async function sessionMedia(sessionId: string, userId: string): Promise<CharacterMedia> {
  if (!isUuid(sessionId)) return 'text'
  const [row] = await db.select({ presentation: contactProfiles.presentation })
    .from(roleplaySessions).innerJoin(contactProfiles, eq(contactProfiles.characterId, roleplaySessions.characterId))
    .where(and(eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, userId))).limit(1)
  return row?.presentation.media ?? 'text'
}

export async function startOutgoingCall(userId: string, sessionId: string, channel: CallChannel, now = new Date(), requestId: string = randomUUID()) {
  if (!isUuid(sessionId)) throw new Error('SESSION_NOT_FOUND')
  const [session] = await db.select({ id: roleplaySessions.id, experienceType: characters.experienceType, character: characters, timeZone: userSettings.timeZone, pendingIntent: roleplaySessions.pendingRealityIntent, turnCount: roleplaySessions.turnCount, presentation: contactProfiles.presentation })
    .from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .leftJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
    .leftJoin(userSettings, eq(userSettings.userId, roleplaySessions.userId)).where(and(
    eq(roleplaySessions.id, sessionId), eq(roleplaySessions.userId, userId), isNull(roleplaySessions.deletedAt), isNull(roleplaySessions.restrictedAt))).limit(1)
  if (!session) throw new Error('SESSION_NOT_FOUND')
  // 통화는 미로 캐릭터와, 그리고 음성·영상 유형(또는 플래그가 연 환경)에서만 한다. 사용량 예약보다 먼저 거절해 차감이 생기지 않게 한다.
  if (session.experienceType !== 'reality' || !callAllowedFor(userId, session.presentation?.media, channel)) throw new Error('CALL_NOT_AVAILABLE')
  const previous = await owned(userId, requestId)
  if (previous) {
    if (previous.sessionId !== sessionId || previous.channel !== channel || previous.direction !== 'outgoing') throw new Error('CALL_REQUEST_MISMATCH')
    return previous.id
  }

  const availability = await characterAvailability(session.character.id, now, session.timeZone ?? POLICY.reality.defaultTimeZone)
  if (availability.availability !== 'free') {
    const c = session.character
    const [call] = await db.transaction(async (tx) => {
      const inserted = await tx.insert(callSessions).values({
        id: requestId,
        sessionId, channel, direction: 'outgoing', status: 'unanswered', reason: availability.label, endedAt: now, result: 'unanswered',
      }).onConflictDoNothing().returning({ id: callSessions.id })
      if (!inserted.length) {
        const [replay] = await tx.select().from(callSessions).where(and(eq(callSessions.id, requestId), eq(callSessions.sessionId, sessionId), eq(callSessions.channel, channel)))
        if (!replay) throw new Error('CALL_REQUEST_MISMATCH')
        return [{ id: replay.id }]
      }
      await tx.insert(messages).values({
        sessionId, role: 'system', kind: 'call_record',
        content: `${label(channel)} 연결 안 됨 — ${availability.label} 중`,
        blocks: [{ type: 'call', callId: inserted[0]!.id, channel, result: 'unanswered', busy: availability.label }],
        turnIndex: session.turnCount,
      })
      // 후속은 성격이 정한다: 표현이 많거나 먼저 나서는 성격은 사과 문자를, 아니면 아무 말 없이 지나간다. 이미 계획된 연락은 밀어내지 않는다.
      if (!session.pendingIntent && (c.emotionalExpression >= 40 || c.initiative >= 50)) {
        const notBefore = new Date(now.getTime() + ((availability.minutesUntilFree ?? 30) + 10) * 60_000).toISOString()
        await tx.update(roleplaySessions).set({ pendingRealityIntent: {
          channel: 'message', urgency: 0.75, notBefore, answers: 'call',
          reason: `아까 사용자의 전화를 못 받았다(${availability.label} 중이었다) — 미안하다고 하고 무슨 일이었는지 묻는다`,
        } }).where(eq(roleplaySessions.id, sessionId))
      }
      return inserted
    })
    void track(userId, 'call_unanswered', { sessionId, channel, busy: availability.label })
    return call!.id
  }
  const r = await reserve({
    userId, kind: usageKind(channel), units: 1,
    idempotencyKey: `call:out:${sessionId}:${requestId}`,
  })
  if (r.reused) {
    const previous = await owned(userId, requestId)
    if (previous) return previous.id
    throw new Error('CALL_START_PENDING')
  }
  try {
  const [call] = await db.insert(callSessions).values({
    id: requestId,
    sessionId, channel, direction: 'outgoing', status: 'active',
    startedAt: new Date(), usageReservationId: r.reservationId,
  }).returning({ id: callSessions.id })
  void track(userId, 'call_started', { sessionId, channel, direction: 'outgoing' })
  return call!.id
  } catch (e) { await rollback(r.reservationId); throw e }
}

/**
 * 캐릭터가 거는 수신 통화. ringing 으로 만들고 사용자가 받기를 기다린다.
 * 세션당 ringing 하나 (partial UNIQUE) — 이미 울리는 중이면 null.
 */
export async function startIncomingCall(sessionId: string, channel: CallChannel, reason: string) {
  return db.transaction(async tx => {
    const [row] = await tx.select({ session: roleplaySessions, character: characters, profile: contactProfiles, user: users })
      .from(roleplaySessions)
      .innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
      .innerJoin(contactProfiles, eq(contactProfiles.characterId, characters.id))
      .innerJoin(users, eq(users.id, roleplaySessions.userId))
      .where(eq(roleplaySessions.id, sessionId)).limit(1).for('update', { of: roleplaySessions })
    if (!row || row.session.deletedAt || row.session.restrictedAt || row.session.status !== 'active'
      || row.character.deletedAt || row.character.experienceType !== 'reality' || row.user.deletedAt
      || contactBoundaryActive(row.session.contactBoundary, new Date())) return null
    // Serialize the last check with creator contact edits before opening a ringing call.
    const [profile] = await tx.select().from(contactProfiles).where(eq(contactProfiles.characterId, row.character.id)).limit(1).for('share')
    // 통화 문은 캐릭터 유형(음성·영상)이 연다(10/19) — 대화만인 캐릭터는 전역 플래그가 열린 환경에서만 전화를 건다.
    if (!profile?.enabled || !callAllowedFor(row.session.userId, profile.presentation.media, channel)) return null
    const [call] = await tx.insert(callSessions).values({ sessionId, channel, direction: 'incoming', status: 'ringing', reason })
      .onConflictDoNothing().returning({ id: callSessions.id })
    return call?.id ?? null
  })
}

/** 수락. 이 시점에 사용량을 예약한다 — 받지 않은 통화에 사용량을 물리지 않는다. */
export async function acceptCall(userId: string, callId: string) {
  const call = await owned(userId, callId)
  if (!call || call.status !== 'ringing') return null
  if (!callAllowedFor(userId, await sessionMedia(call.sessionId, userId), call.channel)) return null
  const r = await reserve({
    userId, kind: usageKind(call.channel), units: 1, idempotencyKey: `call:accept:${callId}`,
  })
  await db.update(callSessions)
    .set({ status: 'active', startedAt: new Date(), usageReservationId: r.reservationId })
    .where(and(eq(callSessions.id, callId), eq(callSessions.status, 'ringing')))
  void track(userId, 'call_started', { sessionId: call.sessionId, channel: call.channel, direction: 'incoming' })
  return call
}

/**
 * 거절. 부재중/캐릭터 반응으로 이어질 수 있도록 기록을 남긴다 (명세서 5.2).
 * reason='usage' 는 사용자가 받으려 했지만 통화 제공량이 없어 못 받은 경우 — 거절이 아니므로 캐릭터가 서운해하지 않는다.
 */
export async function declineCall(userId: string, callId: string, reason: 'user' | 'usage' = 'user') {
  const call = await owned(userId, callId)
  if (!call || call.status !== 'ringing') return
  const now = new Date()
  await db.transaction(async (tx) => {
    const updated = await tx.update(callSessions).set({ status: 'declined', endedAt: now, result: reason === 'usage' ? 'usage_limit' : 'declined' })
      .where(and(eq(callSessions.id, callId), eq(callSessions.status, 'ringing'))).returning({ id: callSessions.id })
    if (!updated.length) return
    await tx.insert(messages).values({
      sessionId: call.sessionId, role: 'system', kind: 'call_record',
      content: reason === 'usage' ? `${label(call.channel)} — 통화 제공량이 없어 받지 못함` : `${label(call.channel)} 거절`,
      blocks: [{ type: 'call', callId, channel: call.channel, result: reason === 'usage' ? 'usage_limit' : 'declined' }],
      turnIndex: await turnOf(call.sessionId, tx),
    })
    if (reason === 'user') await scheduleMissedCallFollowUp(tx, call.sessionId, 'declined', now)
  })
}

/**
 * 캐릭터가 걸었는데 사용자가 안 받았을 때(거절·부재중)의 후속. 성격과 관계가 정한다 —
 * 질투가 큰 캐릭터는 서운해하고, 애착이 큰 캐릭터는 걱정하고, 그 밖에는 아무 말 없이 지나간다.
 * 이미 계획된 연락이 있으면 그것을 밀어내지 않는다.
 */
async function scheduleMissedCallFollowUp(tx: Pick<typeof db, 'select' | 'update'>, sessionId: string, how: 'declined' | 'missed', now: Date) {
  const [row] = await tx.select({ pending: roleplaySessions.pendingRealityIntent, jealousy: characters.jealousy, expression: characters.emotionalExpression, attachment: relationships.attachment })
    .from(roleplaySessions).innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .innerJoin(relationships, eq(relationships.sessionId, roleplaySessions.id))
    .where(eq(roleplaySessions.id, sessionId)).limit(1)
  if (!row || row.pending) return
  const what = how === 'declined' ? '내 전화를 끊었다' : '내 전화를 받지 않았다'
  const intent = row.jealousy >= 60
    ? { reason: `사용자가 ${what} — 서운하고 신경 쓰인다. 왜 못 받았는지 묻는다(질투가 조금 섞인다)`, urgency: 0.7, minutes: 30 }
    : row.attachment >= 50 || row.expression >= 50
      ? { reason: `사용자가 ${what} — 무슨 일 있나 걱정돼서 괜찮은지 묻는다`, urgency: 0.6, minutes: 45 }
      : null
  if (!intent) return
  await tx.update(roleplaySessions).set({ pendingRealityIntent: {
    channel: 'message', reason: intent.reason, urgency: intent.urgency, answers: 'call',
    notBefore: new Date(now.getTime() + intent.minutes * 60_000).toISOString(),
  } }).where(eq(roleplaySessions.id, sessionId))
}

/** 종료. 길이를 기록하고 실제 분으로 사용량을 확정한다. 통화 기록은 Chat 타임라인에 남는다. */
export async function endCall(userId: string, callId: string, result = 'completed') {
  const call = await owned(userId, callId)
  if (!call || call.status !== 'active') return null
  const endedAt = new Date()
  const durationSec = Math.max(0, Math.round((endedAt.getTime() - (call.startedAt ?? endedAt).getTime()) / 1000))
  const minutes = Math.max(1, Math.ceil(durationSec / 60))

  await db.transaction(async (tx) => {
    await tx.update(callSessions).set({ status: 'ended', endedAt, durationSec, result })
      .where(eq(callSessions.id, callId))
    await tx.insert(messages).values({
      sessionId: call.sessionId, role: 'system', kind: 'call_record',
      content: `${label(call.channel)} ${fmt(durationSec)}`,
      blocks: [{
        type: 'call', callId, channel: call.channel, result,
        startedAt: call.startedAt?.toISOString() ?? null, endedAt: endedAt.toISOString(), durationSec,
      }],
      turnIndex: await turnOf(call.sessionId, tx),
    })
    await tx.update(roleplaySessions).set({ lastInteractionAt: endedAt })
      .where(eq(roleplaySessions.id, call.sessionId))
  })
  if (call.usageReservationId) await commit(call.usageReservationId, minutes)
  await resolveCallMedia(call.channel).endSession({ callId }).catch(() => observe('call.cleanup_failed', { callId, channel: call.channel }))
  void track(userId, 'call_completed', { sessionId: call.sessionId, channel: call.channel, minutes, result })
  return { durationSec, minutes }
}

/** 연결이 끊긴 통화(active 가 너무 오래) 와 받지 않은 통화(ringing 만료)를 정리한다. Cron 에서 호출. */
export async function expireCalls(now = new Date()) {
  if (!feature('voiceCall') && !feature('videoCall') && voiceCallTesters().length === 0) return { missed: 0, timedOut: 0 }
  const ringingBefore = new Date(now.getTime() - POLICY.call.ringingTimeoutMinutes * 60_000)
  const missed = await db.select().from(callSessions)
    .where(and(eq(callSessions.status, 'ringing'), lt(callSessions.createdAt, ringingBefore)))
  for (const c of missed) {
    await db.transaction(async (tx) => {
      // 고른 뒤 사용자가 받았을 수 있다 — 실제로 ringing 에서 바뀐 행만 부재중으로 남긴다.
      const updated = await tx.update(callSessions).set({ status: 'missed', endedAt: now, result: 'missed' })
        .where(and(eq(callSessions.id, c.id), eq(callSessions.status, 'ringing'))).returning({ id: callSessions.id })
      if (!updated.length) return
      await tx.insert(messages).values({
        sessionId: c.sessionId, role: 'system', kind: 'call_record',
        content: `부재중 ${label(c.channel)}`,
        blocks: [{ type: 'call', callId: c.id, channel: c.channel, result: 'missed' }],
        turnIndex: await turnOf(c.sessionId, tx),
      })
      await scheduleMissedCallFollowUp(tx, c.sessionId, 'missed', now)
    })
  }

  const activeBefore = new Date(now.getTime() - POLICY.call.maxMinutes * 60_000)
  const stale = await db.select().from(callSessions)
    .where(and(eq(callSessions.status, 'active'), lt(callSessions.startedAt, activeBefore)))
  for (const c of stale) {
    // 종료 신호를 끝내 못 받은 통화다. 실제 길이를 모르니 예약해 둔 첫 1분만 청구한다 — 30분을 물리지 않는다.
    // (실시간 음성은 Google 세션이 15분이면 끝나 우리 쪽 비용도 거기서 멈춘다.)
    await db.update(callSessions).set({ status: 'ended', endedAt: now, durationSec: null, result: 'timeout' })
      .where(and(eq(callSessions.id, c.id), eq(callSessions.status, 'active')))
    if (c.usageReservationId) await commit(c.usageReservationId, 1)
  }
  return { missed: missed.length, timedOut: stale.length }
}

/** 사용자의 세션에서 지금 울리고 있는 통화. 수신 화면 표시용. */
export async function ringingFor(userId: string) {
  if (!feature('voiceCall') && !feature('videoCall')) return null
  const rows = await db.select({
    id: callSessions.id, channel: callSessions.channel, sessionId: callSessions.sessionId,
    reason: callSessions.reason, createdAt: callSessions.createdAt, characterName: characters.name,
  })
    .from(callSessions)
    .innerJoin(roleplaySessions, eq(roleplaySessions.id, callSessions.sessionId))
    .innerJoin(characters, eq(characters.id, roleplaySessions.characterId))
    .where(and(
      eq(roleplaySessions.userId, userId), isNull(roleplaySessions.deletedAt), isNull(roleplaySessions.restrictedAt),
      eq(callSessions.status, 'ringing'),
    ))
    .limit(1)
  return rows[0] ?? null
}

export async function owned(userId: string, callId: string) {
  if (!isUuid(callId)) return null
  const rows = await db.select({ call: callSessions })
    .from(callSessions)
    .innerJoin(roleplaySessions, eq(roleplaySessions.id, callSessions.sessionId))
    .where(and(eq(callSessions.id, callId), eq(roleplaySessions.userId, userId), isNull(roleplaySessions.deletedAt), isNull(roleplaySessions.restrictedAt)))
    .limit(1)
  return rows[0]?.call ?? null
}

/** 통화 실패 시 예약을 되돌린다 (통화 연결 실패 → 텍스트 RP 로 전환 제안). */
export async function abortCall(userId: string, callId: string) {
  const call = await owned(userId, callId)
  if (!call) return
  await db.update(callSessions).set({ status: 'ended', endedAt: new Date(), result: 'failed' })
    .where(eq(callSessions.id, callId))
  if (call.usageReservationId) await rollback(call.usageReservationId)
}

/**
 * 트랜잭션 안에서 부를 때는 그 tx 를 넘긴다 — 전역 `db` 로 읽으면 커넥션을 하나 더
 * 요구하는데, 바깥 트랜잭션이 풀을 점유한 상태라 풀이 작으면 서로를 기다리다 멈춘다.
 */
async function turnOf(sessionId: string, reader: Pick<typeof db, 'select'> = db) {
  const [s] = await reader.select({ t: roleplaySessions.turnCount }).from(roleplaySessions)
    .where(eq(roleplaySessions.id, sessionId)).limit(1)
  return s?.t ?? 0
}
const label = (c: CallChannel) => (c === 'voice' ? '음성통화' : '영상통화')
const fmt = (sec: number) => `${Math.floor(sec / 60)}분 ${sec % 60}초`
export { inArray, realityContacts }
