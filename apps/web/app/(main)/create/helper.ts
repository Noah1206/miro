'use server'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { characters, db } from '@miro/db'
import { responseJsonSchema } from '@miro/engine'
import { createAI } from '@miro/providers'
import { requireUser } from '@/lib/auth'
import { msg } from '@/lib/i18n'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { userAdult } from '@/lib/simulation/room-adult'
import { isUuid } from '@/lib/uuid'

const ai = async (userId: string, origin: string) => {
  installAIUsageSink()
  return createAI({ mock: () => { throw new Error('HELPER_NEEDS_AI') }, timeoutMs: 120_000, context: { userId, requestId: randomUUID(), workload: 'interactive', usageUnits: 0, origin, adult: await userAdult(userId) } })
}

/**
 * 12/8 베이비챗 '에이전트' — 만들기 도우미. 지금 폼에 적힌 칸을 읽고 /가이드(다음에 할 일) · /검수(빠진 것) · /압축(상세 설정 줄이기) · /보완(더 살릴 점) 또는 자유 질문에 답한다.
 * 칸을 대신 바꾸지는 않는다 — 답을 보고 만든 사람이 옮긴다. 회원당 하루 50번.
 */
const LABEL: Record<string, string> = { name: '이름', title: '한 줄 소개', personality: '캐릭터 상세 설정', worldSetting: '세계관', rules: 'AI 진행 규칙', startingContext: '첫 상황', introDialogue: '인트로', playGuide: '플레이 가이드', statusFormat: '상태창', lore: '설정집', hashtags: '해시태그', creatorComment: '크리에이터 코멘트' }
const ASK: Record<string, string> = {
  guide: '이 작품을 완성하려면 다음에 무엇을 하면 되는지 탭 순서(프로필→시작→설정→사진·음악→등록→고급)대로 3~6단계로 짧게 알려 줘.',
  review: '먼저 첫 상황에 유저가 누구인지 · 지금 무슨 일인지 · 유저가 바로 할 수 있는 것이 보이는지 말해 줘. 그다음 빠졌거나 약한 칸을 탭 순서대로 짚어 줘. 각 항목은 "칸 이름 — 무엇이 부족한지 — 한 줄 제안" 형식.',
  compress: '캐릭터 상세 설정을 의미는 그대로 두고 더 짧고 선명하게 다시 써 줘(원문의 사실·이름·관계는 빼지 말 것). 다시 쓴 본문만.',
  improve: '설정을 읽고 더 살릴 매력·갈등·디테일을 5개 이내로 구체적으로 제안해 줘.',
}
export async function creatorHelp(command: string, entries: Array<[string, string]>, question = ''): Promise<{ answer: string } | { error: string }> {
  const user = await requireUser()
  if (!(await takeUserQuota(user.id, 'creator_help', [{ ms: 86_400_000, max: 50 }]))) return { error: msg('오늘은 도우미를 더 쓸 수 없어요.') }
  // 12/25 칸마다 처음 것 하나만 읽는다 — 칸 길이만 자르고 개수는 세지 않아, 같은 칸을 수백 번 실어 보내면 그만큼 긴 글이 AI 로 갔다.
  const byKey = new Map<string, string>()
  for (const e of Array.isArray(entries) ? entries : []) {
    if (Array.isArray(e) && typeof e[0] === 'string' && Object.hasOwn(LABEL, e[0]) && typeof e[1] === 'string' && e[1].trim() && !byKey.has(e[0])) byKey.set(e[0], e[1])
  }
  const fields = [...byKey].map(([k, v]) => `## ${LABEL[k]}\n${v.slice(0, k === 'personality' ? 6000 : 2000)}`).join('\n\n')
  // 정해 둔 명령만 이름으로 받는다 — 그 밖의 값은 자유 질문(ask)으로 보고, 사용 기록(prompt_version)에도 그 이름으로만 남긴다.
  const preset = typeof command === 'string' && Object.hasOwn(ASK, command) ? command : null
  const ask = preset ? ASK[preset]! : ((typeof question === 'string' ? question : '').trim().slice(0, 1000) || ASK.guide!)
  const Out = z.object({ answer: z.string() })
  try {
    const r = await (await ai(user.id, 'character:helper')).generateStructured({ task: 'event_generation', promptVersion: `creator-help:${preset ?? 'ask'}:v1`, maxTokens: 4000, schema: Out, responseSchema: responseJsonSchema(Out),
      system: '너는 AI 롤플레이 작품을 만드는 사람을 돕는 편집자다. 한국어로, 짧고 구체적으로. JSON {"answer": "..."} 로만 답한다.',
      prompt: `지금 작품 칸:\n${fields || '(아직 비어 있음)'}\n\n요청: ${ask}` })
    return { answer: r.answer.trim() }
  } catch { return { error: msg('답을 만들지 못했어요. 다시 해 주세요.') } }
}

/** 12/8 에덴 '자동 번역' — 저장된 내 작품의 제목·한 줄 소개·소개를 영어·일본어·중국어로. 작품 페이지가 보는 사람 언어로 보여 준다. 하루 10번. */
export async function translateWork(characterId: string): Promise<{ ok: true } | { error: string }> {
  const user = await requireUser()
  if (!isUuid(characterId)) return { error: msg('내 작품만 번역할 수 있어요.') }
  const [c] = await db.select({ ownerId: characters.ownerId, name: characters.name, tagline: characters.tagline, personality: characters.personality }).from(characters).where(eq(characters.id, characterId)).limit(1)
  if (!c || c.ownerId !== user.id) return { error: msg('내 작품만 번역할 수 있어요.') }
  if (!(await takeUserQuota(user.id, 'translate_work', [{ ms: 86_400_000, max: 10 }]))) return { error: msg('오늘은 더 번역할 수 없어요.') }
  const cut = c.personality.indexOf('\n\n상세정보'), description = (cut >= 0 ? c.personality.slice(0, cut) : c.personality).slice(0, 3000)
  const One = z.object({ title: z.string(), tagline: z.string(), description: z.string() })
  const Out = z.object({ en: One, ja: One, zh: One })
  try {
    const r = await (await ai(user.id, 'character:translate')).generateStructured({ task: 'event_generation', promptVersion: 'translate-work:v1', maxTokens: 8000, schema: Out, responseSchema: responseJsonSchema(Out),
      system: '너는 한국어 작품 소개를 영어(en)·일본어(ja)·중국어 간체(zh)로 자연스럽게 옮긴다. 인물 이름은 소리대로 옮긴다. {{char}}·{{user}} 같은 표기는 그대로. JSON 으로만.',
      prompt: JSON.stringify({ title: c.name, tagline: c.tagline ?? '', description }) })
    await db.update(characters).set({ translations: r }).where(eq(characters.id, characterId))
    return { ok: true }
  } catch { return { error: msg('번역하지 못했어요. 다시 해 주세요.') } }
}
