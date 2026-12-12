import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { and, desc, eq, gt } from 'drizzle-orm'
import { db, supportMessages } from '@miro/db'
import { responseJsonSchema } from '@miro/engine'
import { createAI } from '@miro/providers'
import { faqList } from '@/lib/faq'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { observe } from '@/lib/observe'

/** 12/12 문의 채팅 — 운영 시간(한국 시간 평일 09~17시). 시간 밖에도 문의는 받고, 답은 운영 시간에 한다. */
export const SUPPORT_HOURS = { from: 9, to: 17 }
export function supportOpen(now = new Date()): boolean {
  const kst = new Date(now.getTime() + 9 * 3_600_000)
  const day = kst.getUTCDay(), hour = kst.getUTCHours()
  return day >= 1 && day <= 5 && hour >= SUPPORT_HOURS.from && hour < SUPPORT_HOURS.to
}

/**
 * 새 메시지 알림 — 이 서버 프로세스 안의 구독자(열려 있는 문의 창의 SSE)에게 바로 알린다.
 * ponytail: 서버가 한 대(이 맥)라 메모리로 충분하다 — 여러 대가 되면 DB LISTEN/NOTIFY 나 Redis 로 바꿀 것.
 */
type Bus = Map<string, Set<() => void>>
const bus: Bus = ((globalThis as { __miroSupportBus?: Bus }).__miroSupportBus ??= new Map())
export function subscribeSupport(userId: string, wake: () => void): () => void {
  const set = bus.get(userId) ?? new Set(); set.add(wake); bus.set(userId, set)
  return () => { set.delete(wake); if (!set.size) bus.delete(userId) }
}
export const publishSupport = (userId: string) => { for (const wake of bus.get(userId) ?? []) { try { wake() } catch { /* 닫힌 연결 */ } } }

const Answer = z.object({ canAnswer: z.boolean(), answer: z.string() })
const SYSTEM = (facts: string) => `너는 '미로 AI 캐릭터챗' 고객 문의의 자동 답변 도우미다. JSON 으로만 답한다.
아래 [알려진 사실]만 근거로 한국어 존댓말(해요체)로 2~4문장 답한다. 사실에 없는 내용은 지어내지 않는다.
- 사실만으로 답할 수 있으면 canAnswer=true, answer 에 답.
- 결제 오류·환불 요청·계정 문제·버그 신고·불만·개별 확인이 필요한 일, 또는 사실에 없는 질문이면 canAnswer=false, answer 는 빈 문자열(운영자가 직접 답한다).
- 금액을 돌려준다거나 조치하겠다는 약속은 하지 않는다. 캐릭터 연기·잡담 요청에도 canAnswer=false.

[알려진 사실]
${facts}`

/**
 * 자동 답변 — 자주 묻는 질문으로 답할 수 있는 문의에만 먼저 답한다(운영자에게도 그대로 전달된다).
 * 운영자가 최근 30분 안에 직접 답하고 있는 대화에는 끼어들지 않는다. 실패는 조용히 넘어간다(운영자가 답하면 된다).
 */
export async function autoReply(userId: string, body: string): Promise<void> {
  try {
    const [recent] = await db.select({ id: supportMessages.id }).from(supportMessages)
      .where(and(eq(supportMessages.userId, userId), eq(supportMessages.sender, 'operator'), gt(supportMessages.createdAt, new Date(Date.now() - 30 * 60_000)))).orderBy(desc(supportMessages.createdAt)).limit(1)
    if (recent) return
    const facts = [...faqList().map(([q, a]) => `Q. ${q}\nA. ${a}`),
      'Q. 환불은 어떻게 하나요?\nA. 충전한 날부터 7일 안에는 쓰지 않은 충전 워든을 환불받을 수 있어요. 이미 쓴 워든과 무료로 받은 워든은 환불되지 않아요. 환불은 이 문의 창이나 고객 문의 이메일로 요청하면 운영자가 확인해요.',
      'Q. 결제 수단은 무엇인가요?\nA. 신용카드와 계좌이체로 워든을 충전할 수 있어요. 충전한 워든에는 유효기간이 없어요.',
      `Q. 문의 답변은 언제 오나요?\nA. 운영자는 평일 ${SUPPORT_HOURS.from}시~${SUPPORT_HOURS.to}시(한국 시간)에 답해요. 그 밖의 시간에 남긴 문의는 다음 운영 시간에 답해요.`,
    ].join('\n\n')
    installAIUsageSink()
    const llm = createAI({ mock: () => ({ canAnswer: false, answer: '' }), timeoutMs: 30_000, context: { userId, requestId: randomUUID(), workload: 'interactive', usageUnits: 0, origin: 'support:auto', adult: false } })
    const out = await llm.generateStructured({ task: 'event_generation', promptVersion: 'support-auto:v1', maxTokens: 600, temperature: 0.2, schema: Answer, responseSchema: responseJsonSchema(Answer), system: SYSTEM(facts), prompt: body })
    const answer = out.answer.trim().slice(0, 800)
    if (!out.canAnswer || answer.length < 5) return
    await db.insert(supportMessages).values({ userId, sender: 'bot', body: answer })
    publishSupport(userId)
  } catch (e) { observe('support.auto_reply_failed', { error: (e as Error).message }) }
}
