'use server'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { responseJsonSchema } from '@miro/engine'
import { createAI } from '@miro/providers'
import { requireUser } from '@/lib/auth'
import { msg } from '@/lib/i18n'
import { installAIUsageSink } from '@/lib/usage/ai-usage'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { userAdult } from '@/lib/simulation/room-adult'
import { saveCharacter } from './actions'

/**
 * 12/8 다른 플랫폼에서 옮겨오기 — 다른 곳(베이비챗·루나톡·에덴챗·크랙·우마이 등)의 작품 글을 통째로 붙여 넣거나 파일로 올리면
 * AI 가 미로 칸(소개·상세 설정·세계관·진행 규칙·첫 장면·인트로·시작 상황·설정집·예시·상태창·가이드·추천 답변·태그)으로 나눠
 * 임시저장 작품을 만들고 편집 화면을 연다. 원문은 고쳐 쓰지 않고 그대로 옮긴다. 사진·음악은 따로 올려야 한다.
 */
const Line = z.object({ role: z.enum(['narrator', 'character']), text: z.string() })
const Port = z.object({
  name: z.string(), tagline: z.string(), description: z.string(), worldSetting: z.string(), rules: z.string(),
  startingContext: z.string(), intro: z.array(Line),
  scenes: z.array(z.object({ name: z.string(), context: z.string(), intro: z.array(Line) })),
  lore: z.array(z.object({ name: z.string(), keywords: z.array(z.string()), content: z.string() })),
  examples: z.array(z.object({ user: z.string(), character: z.string() })),
  statusFormat: z.string(), playGuide: z.string(), firstReplies: z.array(z.string()), hashtags: z.array(z.string()),
  creatorComment: z.string(), audience: z.enum(['male', 'female']),
})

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

/** 인트로는 줄 20개·줄당 500자·합 2,000자(parseIntroDialogue) — 넘치면 앞에서부터 담고 자른다. */
function fit(lines: Array<{ role: 'narrator' | 'character'; text: string }>) {
  const out: typeof lines = []
  let total = 0
  for (const l of lines) {
    const text = l.text.trim().slice(0, 500)
    if (!text || out.length >= 20 || total + text.length > 2000) continue
    out.push({ role: l.role, text }); total += text.length
  }
  return out
}

export async function importWork(text: string): Promise<{ href: string } | { error: string }> {
  const user = await requireUser()
  const source = String(text ?? '').trim().slice(0, 60_000)
  if (source.length < 30) return { error: msg('옮길 글을 붙여 넣어 주세요.') }
  if (!(await takeUserQuota(user.id, 'import_work', [{ ms: 86_400_000, max: 10 }]))) return { error: msg('오늘은 더 옮길 수 없어요. 내일 다시 해 주세요.') }
  installAIUsageSink()
  const llm = createAI({ mock: () => { throw new Error('IMPORT_NEEDS_AI') }, timeoutMs: 180_000, context: { userId: user.id, requestId: randomUUID(), workload: 'interactive', usageUnits: 0, origin: 'character:import', adult: await userAdult(user.id) } })
  let d: z.infer<typeof Port>
  try {
    d = await llm.generateStructured({ task: 'event_generation', promptVersion: 'import-work:v1', maxTokens: 16000, schema: Port, responseSchema: responseJsonSchema(Port), system: SYSTEM, prompt: source })
  } catch { return { error: msg('글을 나누지 못했어요. 조금 줄여서 다시 해 주세요.') } }

  const f = new FormData()
  const set = (k: string, v: string) => { if (v.trim()) f.set(k, v.trim()) }
  f.set('creationId', randomUUID()); f.set('intent', 'draft'); f.set('experienceType', 'chat'); f.set('audience', d.audience)
  set('name', (d.name || '이름').slice(0, 20)); set('title', d.tagline.slice(0, 40)); set('personality', d.description.slice(0, 10000))
  set('worldSetting', d.worldSetting.slice(0, 4000)); set('rules', d.rules.slice(0, 5000)); set('startingContext', d.startingContext.slice(0, 1000))
  set('statusFormat', d.statusFormat.slice(0, 2000)); set('playGuide', d.playGuide.slice(0, 500)); set('creatorComment', d.creatorComment.slice(0, 1000))
  set('hashtags', d.hashtags.map(h => h.replace(/^#/, '').trim()).filter(Boolean).slice(0, 10).join(','))
  f.set('introDialogue', JSON.stringify(fit(d.intro)))
  d.firstReplies.slice(0, 3).forEach(r => f.append('firstReplies', r.slice(0, 200)))
  f.set('sampleDialogue', JSON.stringify(d.examples.slice(0, 3).flatMap(e => [{ role: 'user', text: e.user.slice(0, 500) }, { role: 'character', text: e.character.slice(0, 500) }]).filter(e => e.text.trim())))
  f.set('lore', JSON.stringify(d.lore.slice(0, 100).map(e => ({ name: e.name, keywords: e.keywords, content: e.content }))))
  f.set('extraScenesPresent', '1')
  for (const sc of d.scenes.slice(0, 10)) {
    const intro = fit(sc.intro)
    if (!sc.name.trim() || !intro.length) continue
    f.append('extraScene', sc.name.trim().slice(0, 12)); f.append('extraSceneDialogue', JSON.stringify(intro)); f.append('extraSceneContext', sc.context.slice(0, 600))
    for (const k of ['extraSceneLocation', 'extraSceneTime', 'extraSceneStatus', 'extraScenePrompt', 'extraSceneGuide', 'extraSceneReplies']) f.append(k, '')
  }
  try { return { href: await saveCharacter(f) } }
  catch { return { error: msg('옮긴 내용을 저장하지 못했어요. 다시 해 주세요.') } }
}
