// 월드챗 기억 — 최근 12턴 밖의 일을 잊지 않게. 고르는 규칙은 캐릭터챗 기억 엔진과 같은 것(@miro/domain retrieveMemories)을 쓴다.
// owner 'world' = 이 삶에서 확정된 사실, 주민 id = 그 주민이 직접 보거나 들어서 아는 것. 소문(share_memory)은 주민 사이로 기억을 옮긴다.
import { z } from 'zod'
import { and, asc, eq, gt, ilike, inArray, or, sql } from 'drizzle-orm'
import { db, wcLives, wcMemories, wcTurns } from '@miro/db'
import { retrieveMemories, type MemoryType } from '@miro/domain'
import { createAI } from '@miro/providers'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import type { World } from './engine'
import { cosine, embeddable, embedTexts } from '@/lib/ai/embeddings'

const TYPES = ['user_fact', 'promise', 'shared_event', 'relationship_change', 'preference', 'conflict', 'world_fact'] as const
const EXTRACT_EVERY = 4            // AI 턴 4번마다 한 번 뽑는다
const PER_LIFE_MAX = 400            // 삶 하나의 기억 상한(넘으면 덜 중요한 것부터 지운다)

export type Recalled = { world: string[]; chars: Record<string, string[]> }

/** 이번 입력에 맞는 기억: 세계 12개 + 등장한 주민마다 6개. */
export async function recall(lifeId: string, input: string, presentChars: string[]): Promise<Recalled> {
  const rows = await db.select().from(wcMemories).where(eq(wcMemories.lifeId, lifeId)).orderBy(asc(wcMemories.createdAt)).limit(PER_LIFE_MAX)
  if (!rows.length) return { world: [], chars: {} }
  const items = rows.map(r => ({ id: r.id, sessionId: r.owner, importance: r.importance, persistence: r.persistence, content: r.content, type: r.type as MemoryType, tags: r.tags, createdAt: r.createdAt,
    embedding: r.embedding, similarity: undefined as number | undefined }))
  await attachSimilarity(items, input).catch(() => undefined)
  const out: Recalled = { world: retrieveMemories(items, 'world', 12, input).map(m => m.content), chars: {} }
  for (const id of presentChars) { const got = retrieveMemories(items, id, 6, input).map(m => m.content); if (got.length) out.chars[id] = got }
  return out
}

const Extracted = z.object({ memories: z.array(z.object({
  owner: z.string().max(80), type: z.string().max(40), content: z.string().min(2).max(300),
  importance: z.number().min(0).max(1), persistence: z.number().min(0).max(1), tags: z.array(z.string().max(30)).max(6).default([]),
})).max(8) })

/** 마지막으로 뽑은 뒤 AI 턴이 EXTRACT_EVERY 번 쌓였으면 가장 싼 모델로 기억을 뽑는다(턴이 끝난 뒤 뒤에서, 미로 부담). */
export async function maybeExtract(lifeId: string, w: World, adult: boolean) {
  const [life] = await db.select({ memoryAt: wcLives.memoryAt }).from(wcLives).where(eq(wcLives.id, lifeId))
  if (!life) return
  const turns = await db.select({ input: wcTurns.input, text: wcTurns.aiText, at: wcTurns.createdAt }).from(wcTurns)
    .where(and(eq(wcTurns.lifeId, lifeId), eq(wcTurns.status, 'done'), sql`${wcTurns.aiText} <> ''`, life.memoryAt ? gt(wcTurns.createdAt, life.memoryAt) : undefined))
    .orderBy(asc(wcTurns.createdAt)).limit(20)
  if (turns.length < EXTRACT_EVERY) return
  // 먼저 표시해 둔다 — 동시에 두 번 뽑지 않게.
  const [claimed] = await db.update(wcLives).set({ memoryAt: turns.at(-1)!.at })
    .where(and(eq(wcLives.id, lifeId), life.memoryAt ? eq(wcLives.memoryAt, life.memoryAt) : sql`${wcLives.memoryAt} is null`)).returning({ id: wcLives.id })
  if (!claimed) return
  const chars = w.characterIds.map(id => ({ id, name: w.ais[id]?.name ?? id }))
  installAIUsageSink()
  const llm = createAI({ mock: () => ({ memories: [] }), context: { workload: 'background', origin: 'worldchat:memory', adult } })
  const out = Extracted.parse(await llm.generateStructured({
    task: 'memory_extraction', schema: Extracted, maxTokens: 900, promptVersion: 'worldchat-memory:v1',
    system: [
      `'${w.world.title ?? ''}' 세계의 이야기 기록에서 나중에도 기억해야 할 사실만 뽑는다. 추측·꾸밈 금지, 기록에 실제로 나온 것만.`,
      `owner: 'world'(누구나 아는 확정된 사실) 또는 그 장면에 있던 주민 id(그 주민이 직접 보고 들은 것). 주민: ${chars.map(c => `${c.id}(${c.name})`).join(', ') || '없음'}`,
      `type: ${TYPES.join(' | ')}. 약속·갈등·관계 변화·플레이어에 대한 사실을 우선. importance·persistence 는 0~1.`,
      '이미 변수로 관리되는 숫자(체력·돈 같은 값)는 뽑지 않는다. 최대 8개, 없으면 빈 배열.',
    ].join('\n'),
    prompt: turns.map(t => [t.input ? `▶ ${t.input}` : '', t.text].filter(Boolean).join('\n')).join('\n\n'),
  }))
  const owners = new Set(['world', ...w.characterIds])
  const rows = out.memories.filter(m => owners.has(m.owner) && m.importance >= 0.3)
    .map(m => ({ lifeId, owner: m.owner, type: (TYPES as readonly string[]).includes(m.type) ? m.type : 'shared_event', content: m.content.trim(), importance: m.importance, persistence: m.persistence, tags: m.tags }))
  if (rows.length) await db.insert(wcMemories).values(rows)
  await prune(lifeId)
}

async function prune(lifeId: string) {
  await db.execute(sql`delete from ${wcMemories} where id in (
    select id from ${wcMemories} where life_id = ${lifeId} order by importance * persistence desc, created_at desc offset ${PER_LIFE_MAX})`)
}

/** share_memory(from, to, about): from 주민이 아는 것 중 about 이 들어간 기억을 to 주민에게도(소문). 내용·태그로 찾는다. */
export async function applyShares(lifeId: string, entries: { from?: unknown; to?: unknown; about?: unknown }[]) {
  for (const e of entries.slice(0, 5)) {
    const from = String(e.from ?? ''), to = String(e.to ?? ''), about = String(e.about ?? '').trim()
    if (!from || !to || from === to || !about) continue
    const like = `%${about.replace(/[%_\\]/g, m => `\\${m}`).slice(0, 60)}%`
    const src = await db.select().from(wcMemories).where(and(eq(wcMemories.lifeId, lifeId), inArray(wcMemories.owner, [from, 'world']),
      or(ilike(wcMemories.content, like), sql`exists (select 1 from unnest(${wcMemories.tags}) t where t ilike ${like})`))).limit(5)
    // 출처가 없으면 '들었다'는 사실 자체를 남긴다 — 무엇에 대한 소문인지는 about 이 말한다.
    const rows = src.length ? src.map(m => ({ lifeId, owner: to, type: m.type, content: `(${from}에게 들음) ${m.content}`, importance: m.importance * 0.9, persistence: m.persistence, tags: m.tags }))
      : [{ lifeId, owner: to, type: 'shared_event', content: `(${from}에게 들음) ${about}`, importance: 0.5, persistence: 0.5, tags: [] as string[] }]
    await db.insert(wcMemories).values(rows)
  }
}

/** 의미 검색 — 캐릭터챗 기억과 같은 임베딩(embedTexts)·코사인. 기억이 적으면(다 실리는 양) 건너뛴다. 없는 벡터는 만들어 저장한다(다음엔 다시 안 만든다). */
async function attachSimilarity(items: { id: string; content: string; embedding: number[] | null; similarity?: number }[], query: string) {
  const text = query.trim()
  if (items.length <= 18 || !text || !embeddable(text)) return
  const missing = items.filter(m => !m.embedding?.length && embeddable(m.content)).slice(0, 40)
  const [q, docs] = await Promise.all([embedTexts([text], 'RETRIEVAL_QUERY'), missing.length ? embedTexts(missing.map(m => m.content), 'RETRIEVAL_DOCUMENT') : Promise.resolve([])])
  if (docs?.length) {
    missing.forEach((m, i) => { m.embedding = docs[i] ?? null })
    void Promise.all(missing.map((m, i) => docs[i] ? db.update(wcMemories).set({ embedding: docs[i] }).where(eq(wcMemories.id, m.id)) : null)).catch(() => undefined)
  }
  const qv = q?.[0]
  if (!qv) return
  for (const m of items) if (m.embedding?.length) m.similarity = cosine(qv, m.embedding)
}
