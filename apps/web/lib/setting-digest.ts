import { randomUUID } from 'node:crypto'
import { and, eq, isNull } from 'drizzle-orm'
import { db, characters } from '@miro/db'
import { compileSettingDigest, needsSettingDigest, settingDigestHash } from '@miro/engine'
import { createAI } from '@miro/providers'
import { afterResponse } from '@/lib/defer'
import { inLine } from './in-line'
import { observe } from '@/lib/observe'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { takeUserQuota } from '@/lib/usage/user-quota'

/** 작성자 한 명이 하루에 만들 수 있는 요약 수 — 12만 자 글은 한 번에 몇백 원이 든다(글이 그대로면 세지 않는다). */
const DAILY_PER_OWNER = 6
/** 만들지 못한 작품(거절·장애·하루 한도)은 대화방을 열 때마다 다시 부르지 않는다. 작성자가 저장하면 바로 다시 해 본다. */
const RETRY_MS = 6 * 3_600_000
// 서버 액션·화면·API 는 서로 다른 묶음이라 모듈 변수는 묶음마다 따로 생긴다 — 1/2 운영에서 대화방을 열자 저장 액션·대화 화면·API 가 같은 요약을 세 번 불렀다.
// 프로세스 전체가 같이 보는 자리(globalThis)에 둔다. ponytail: 프로세스 메모리(운영은 맥 한 대) — 서버가 여러 대가 되면 characters 에 시도 시각 칸을 둔다.
const { running, heldAt } = ((globalThis as { __miroSettingDigest?: { running: Set<string>; heldAt: Map<string, number> } }).__miroSettingDigest ??= { running: new Set(), heldAt: new Map() })

/**
 * 긴 비밀설정(12,000자 초과)의 핵심 요약을 만든다(engine setting-digest). 지금 글로 만든 요약이 이미 있으면 모델을 부르지 않는다.
 * 모델이 도는 사이 글이 바뀌었으면 쓰지 않는다 — 그 저장이 자기 몫을 다시 만든다. 요약이 없는 동안 대화는 예전처럼 글 앞부분을 싣는다.
 */
export async function refreshSettingDigest(characterId: string): Promise<'fresh' | 'updated' | 'skipped'> {
  const [row] = await db.select({ ownerId: characters.ownerId, slug: characters.slug, secret: characters.secret, hash: characters.secretDigestHash })
    .from(characters).where(and(eq(characters.id, characterId), isNull(characters.deletedAt))).limit(1)
  // 공식 작품(slug)의 대화는 시드 원문(official-ai)을 읽는다 — 이 칸의 요약은 쓰이지 않는다.
  if (!row || row.slug || !row.ownerId || !needsSettingDigest(row.secret)) return 'skipped'
  const hash = settingDigestHash(row.secret)
  if (row.hash === hash) return 'fresh'
  if (!(await takeUserQuota(row.ownerId, 'setting-digest', [{ ms: 86_400_000, max: DAILY_PER_OWNER }]))) return 'skipped'
  installAIUsageSink()
  // 서비스가 치르는 준비 비용이다 — 작성자의 사용량·월 예산에 얹지 않는다(userId 없이). 글 전체를 한 번에 읽히므로 시간을 넉넉히(뒤 작업은 3배 = 3분).
  const llm = createAI({ mock: () => ({ lines: [] }), timeoutMs: 60_000, context: { requestId: randomUUID(), workload: 'background', usageUnits: 0, origin: 'character:setting-digest' } })
  const digest = await compileSettingDigest(llm, row.secret)
  if (!digest) throw new Error('empty_digest')
  const written = await db.update(characters).set({ secretDigest: digest, secretDigestHash: hash })
    .where(and(eq(characters.id, characterId), eq(characters.secret, row.secret))).returning({ id: characters.id })
  return written.length ? 'updated' : 'skipped'
}

/**
 * 응답 뒤에 돌린다 — 저장·대화는 모델을 기다리지 않는다. saved: 작성자가 방금 저장했다(쉬는 중이어도 다시 해 본다).
 * 대화방을 열 때(loadSession)도 요약이 없으면 부른다 — 저장 때 실패했거나, 이 기능 전에 저장된 작품.
 */
export async function scheduleSettingDigest(characterId: string, saved = false): Promise<void> {
  if (running.has(characterId) || (!saved && Date.now() - (heldAt.get(characterId) ?? 0) < RETRY_MS)) return
  running.add(characterId)
  await afterResponse(async () => {
    try {
      const result = await inLine(() => refreshSettingDigest(characterId))
      if (result === 'skipped') heldAt.set(characterId, Date.now()); else heldAt.delete(characterId)
      if (result === 'updated') observe('setting_digest.updated', { characterId })
    } catch (e) {
      heldAt.set(characterId, Date.now())
      observe('setting_digest.failed', { characterId, error: (e as Error).message.slice(0, 200) })
    } finally { running.delete(characterId) }
  })
}
