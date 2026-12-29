'use server'
import { randomUUID } from 'node:crypto'
import type { z } from 'zod'
import { responseJsonSchema } from '@miro/engine'
import { createAI } from '@miro/providers'
import { requireUser } from '@/lib/auth'
import { msg } from '@/lib/i18n'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { returnUserQuota, takeUserQuota } from '@/lib/usage/user-quota'
import { userAdult } from '@/lib/simulation/room-adult'
import { saveCharacter } from './actions'
import { beforeDeadline, importForm, mergePorts, Port, splitManuscript, type Cut } from './import-form'

/**
 * 12/8 다른 플랫폼에서 옮겨오기 — 다른 곳(베이비챗·루나톡·에덴챗·크랙·우마이 등)의 작품 글을 통째로 붙여 넣거나 파일로 올리면
 * AI 가 미로 칸(소개·상세 설정·세계관·진행 규칙·첫 장면·인트로·시작 상황·설정집·예시·상태창·가이드·추천 답변·태그)으로 나눠
 * 임시저장 작품을 만들고 편집 화면을 연다. 원문은 고쳐 쓰지 않고 그대로 옮긴다. 사진·음악은 따로 올려야 한다.
 */
const SYSTEM = `너는 다른 AI 롤플레이 플랫폼의 작품 설정 글을 '미로' 작품 칸으로 옮기는 도구다. JSON 으로만 답한다.
규칙:
- 원문을 고쳐 쓰지 말고 그대로 옮긴다(요약·창작 금지). 원문에 없는 칸은 빈 문자열/빈 배열.
- name: 캐릭터(또는 작품) 이름. tagline: 한 줄 소개(40자 이내로 원문에서). description: 캐릭터 상세 설정·성격·말투·외모·관계(가장 긴 핵심 프롬프트).
- worldSetting: 세계관·배경. rules: AI 진행 규칙·주의사항·출력 형식·사칭 금지 같은 지시. creatorComment: 제작자가 유저에게 하는 말·팁.
- startingContext: 기본 시작 상황 설명(장소·시간·처지). intro: 첫 메시지/프롤로그를 줄 단위로 — 서술은 narrator, 캐릭터 대사는 character("이름 |"·따옴표 등 표기는 빼고 대사만).
- scenes: 기본 말고 추가 시작 상황(이름 12자 이내, 상황, 인트로). lore: 로어북/키워드북 항목(이름, 키워드, 내용).
- examples: 예시 대화(유저 말 → 캐릭터 답). statusFormat: 상태창 양식 원문. playGuide: 플레이 가이드. firstReplies: 추천 답변(최대 3).
- hashtags: 태그/장르(최대 10, # 빼고). audience: 남성 유저 대상이면 male, 여성 유저 대상이면 female.
- 이미지 코드({{img::x}}, img:[x], {img:N} 등)는 지우지 말고 그대로 둔다.`

/** 12/29 조각을 동시에 보내면 공급자 문이 차서 'provider_overloaded' 로 바로 튕길 수 있다 — 그 호출만 3초·8초 뒤에 다시 보낸다(lib/in-line.ts 와 같은 판정, 줄은 세우지 않는다). 다른 오류는 그대로 실패. */
async function retryOverloaded<T>(job: () => Promise<T>): Promise<T> {
  for (const wait of [3_000, 8_000]) {
    try { return await job() } catch (e) { if (!/provider_overloaded/.test((e as Error).message)) throw e }
    await new Promise(resolve => setTimeout(resolve, wait))
  }
  return job()
}

/**
 * 12/29 옮겨오기 마감 — 운영은 응답이 약 100초를 넘으면 브라우저가 실패를 받는데, 서버 액션은 계속 돌아 초안을 만들었다(화면은 실패, '내 캐릭터'에는 초안).
 * 시작 80초에 AI 단계 전체(조각 동시 호출 + 재시도)를 끊고 초안을 만들지 않는다. 호출별 시간 한도는 12/7 부터 꺼져 있어(자리 잡기 상한 5분만 남는다) timeoutMs 로는 못 끊는다 — signal 로 끊는다.
 * ponytail: 저장에는 마감이 없다 — 저장은 DB 만 쓰고(설정 정리 AI 는 응답 뒤에 돈다) 보통 1초 안이다. DB 가 15초 넘게 막히면 100초를 넘길 수 있다 — 그때는 저장 트랜잭션에 statement_timeout 을.
 */
const DEADLINE_MS = 80_000
const DAY_MS = 86_400_000

export async function importWork(text: string): Promise<{ href: string; cuts: Cut[] } | { error: string }> {
  // 한 조각이 실패하면 나머지 조각도 끊는다(stop) — 실패는 바로 돌려주는데 남은 호출이 마감까지 공급자 자리를 쥐고 있어, 바로 다시 누른 옮겨오기가 자리 없음으로 또 실패했다.
  const stop = new AbortController()
  const deadline = AbortSignal.any([AbortSignal.timeout(DEADLINE_MS), stop.signal])
  const user = await requireUser()
  const source = String(text ?? '').trim().slice(0, 60_000)
  if (source.length < 30) return { error: msg('옮길 글을 붙여 넣어 주세요.') }
  const at = Date.now()
  if (!(await takeUserQuota(user.id, 'import_work', [{ ms: DAY_MS, max: 10 }], at))) return { error: msg('오늘은 더 옮길 수 없어요. 내일 다시 해 주세요.') }
  // 12/29 실패한 옮겨오기(AI 실패·마감·저장 실패)는 하루 10회에 세지 않는다 — 전에는 실패해도 깎인 채였다. 자리는 시작할 때 잡고 실패하면 돌려주므로, 동시에 여러 번 눌러도 성공은 10번을 넘지 못한다.
  // 돌려주기는 하루 20번까지(대화 환불 turn_refund 와 같은 방식) — 일부러 실패를 되풀이해 AI 비용만 쓰게 하는 길을 막는다. 시도는 많아야 하루 30번.
  const fail = async (error: string) => {
    stop.abort()
    // 돌려주기(DB)가 실패해도 실패 문구는 돌려준다 — 던지면 화면에는 '연결이 끊겨…'가 떴다(그 시도는 깎인 채 남는다).
    try { if (await takeUserQuota(user.id, 'import_refund', [{ ms: DAY_MS, max: 20 }])) await returnUserQuota(user.id, 'import_work', DAY_MS, at) } catch { /* 깎인 채 둔다 */ }
    return { error }
  }
  let d: z.infer<typeof Port>
  try {
    installAIUsageSink()
    const llm = createAI({ mock: () => { throw new Error('IMPORT_NEEDS_AI') }, timeoutMs: 180_000, context: { userId: user.id, requestId: randomUUID(), workload: 'interactive', usageUnits: 0, origin: 'character:import', adult: await userAdult(user.id) } })
    // 마감 signal 을 호출마다 넘긴다 — 끊기면 가는 중인 공급자 요청이 멈추고, 재시도를 기다리던 조각도 다시 보내지 않는다(generateStructured 는 signal 을 받지 않아 같은 일을 하는 execute 로 부른다).
    const ask = (prompt: string) => llm.execute({ task: 'event_generation', promptVersion: 'import-work:v1', maxTokens: 16000, schema: Port, responseSchema: responseJsonSchema(Port), system: SYSTEM, prompt, signal: deadline })
    // 12/29 8,000자를 넘는 원고는 조각으로 나눠 동시에 옮기고 합친다(한 번의 답은 약 1만 자에서 잘렸다). 한 조각이라도 실패하면 전체 실패 — 조각을 말없이 빼지 않는다.
    // ponytail: 조각 수만큼(최대 12) 공급자 자리를 한꺼번에, 답이 끝날 때까지(약 40초) 쓴다 — MIRO_AI_PROVIDER_CONCURRENCY 가 그보다 넉넉해야 한다(4 면 기다려도 자리가 안 나 긴 원고는 실패하고 그동안 남의 대화가 튕긴다). 긴 옮겨오기가 자주 겹치면 조각을 몇 개씩만 동시에.
    const parts = splitManuscript(source)
    d = await beforeDeadline(parts.length === 1 ? ask(source) : Promise.all(parts.map((part, i) => retryOverloaded(() => ask(
      `[긴 원고의 ${i + 1}/${parts.length}번째 조각이다. 이 조각에 있는 내용만 옮기고 이 조각에 없는 칸은 비운다(이름·한 줄 소개도 이 조각에 없으면 빈 문자열).]\n\n${part}`)))).then(mergePorts), deadline)
  } catch { return fail(msg('글을 나누지 못했어요. 조금 줄여서 다시 해 주세요.')) }

  try { const { form, cuts } = importForm(d, randomUUID()); return { href: await saveCharacter(form), cuts } }
  catch { return fail(msg('옮긴 내용을 저장하지 못했어요. 다시 해 주세요.')) }
}
