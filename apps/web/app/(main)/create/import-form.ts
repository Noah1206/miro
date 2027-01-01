import { INTRO_LIMITS } from '@/lib/intro-dialogue'
import { z } from 'zod'
import { LORE_LIMITS } from '@miro/domain'
import { msg } from '@/lib/i18n'
import { SECRET_LIMIT, WORLD_LIMIT } from './parse'

const Line = z.object({ role: z.enum(['narrator', 'character']), text: z.string() })
export const Port = z.object({
  name: z.string(), tagline: z.string(), description: z.string(), worldSetting: z.string(), rules: z.string(),
  startingContext: z.string(), intro: z.array(Line),
  scenes: z.array(z.object({ name: z.string(), context: z.string(), intro: z.array(Line) })),
  lore: z.array(z.object({ name: z.string(), keywords: z.array(z.string()), content: z.string() })),
  examples: z.array(z.object({ user: z.string(), character: z.string() })),
  statusFormat: z.string(), playGuide: z.string(), firstReplies: z.array(z.string()), hashtags: z.array(z.string()),
  creatorComment: z.string(), audience: z.enum(['male', 'female']),
})
/** 옮기면서 줄어든 칸 — 이름(번역 키) · 원래 크기 · 담긴 크기. */
export type Cut = { label: string; from: number; to: number; unit: 'chars' | 'items' }

/**
 * 12/29 긴 원고 나누기 — 답이 원문을 옮겨 적는 JSON 이라 모델 출력 상한(8,192토큰)이 원고 약 1만 자에서 차고, 그보다 긴 글은 항상 실패했다.
 * 8,000자까지는 한 조각 그대로. 넘으면 5,000자쯤의 고른 조각으로 — 경계는 고른 위치 ±800자 안의 빈 줄 → 줄바꿈 → 그 자리. 글자는 빼지도 겹치지도 않는다(이으면 원문).
 * ponytail: 조각끼리 서로의 맥락을 모른다(경계에 걸친 항목은 둘로 나뉜다) — 긴 원고가 흔해지면 AI 가 줄 번호 범위만 답하는 방식으로.
 */
export function splitManuscript(text: string): string[] {
  if (text.length <= 8000) return [text]
  const n = Math.ceil(text.length / 5000), parts: string[] = []
  for (let i = 1, from = 0; i <= n; i++) {
    let at = text.length
    if (i < n) {
      const ideal = Math.round(i * text.length / n), near = text.slice(ideal - 800, ideal + 800)
      const offsets = [/\n\s*\n/g, /\n/g].map(re => [...near.matchAll(re)].map(m => m.index + m[0].length - 800)).find(o => o.length) ?? [0]
      at = ideal + offsets.reduce((a, b) => Math.abs(b) < Math.abs(a) ? b : a)
      if (/[\uDC00-\uDFFF]/.test(text.charAt(at))) at++   // 줄바꿈이 없어 그 자리에서 자를 때 이모지(글자 둘) 가운데는 피한다
    }
    parts.push(text.slice(from, at)); from = at
  }
  return parts
}

/** 12/29 조각별 결과 합치기 — 이름·한 줄 소개는 처음 나온 값, 대상은 첫 조각, 긴 글 칸은 빈 줄로 잇고 목록은 순서대로 붙인다(태그는 중복 제거). */
export function mergePorts(parts: Array<z.infer<typeof Port>>): z.infer<typeof Port> {
  const first = (k: 'name' | 'tagline') => parts.map(p => p[k].trim()).find(Boolean) ?? ''
  const join = (k: 'description' | 'worldSetting' | 'rules' | 'startingContext' | 'statusFormat' | 'playGuide' | 'creatorComment') => parts.map(p => p[k].trim()).filter(Boolean).join('\n\n')
  return {
    name: first('name'), tagline: first('tagline'), audience: parts[0]!.audience,
    description: join('description'), worldSetting: join('worldSetting'), rules: join('rules'), startingContext: join('startingContext'),
    statusFormat: join('statusFormat'), playGuide: join('playGuide'), creatorComment: join('creatorComment'),
    intro: parts.flatMap(p => p.intro), scenes: parts.flatMap(p => p.scenes), lore: parts.flatMap(p => p.lore), examples: parts.flatMap(p => p.examples),
    firstReplies: parts.flatMap(p => p.firstReplies), hashtags: [...new Set(parts.flatMap(p => p.hashtags.map(h => h.replace(/^#/, '').trim())))],
  }
}

/** 인트로는 INTRO_LIMITS(줄 수·합계 글자 수, parseIntroDialogue) — 넘치면 앞에서부터 담고 자른다. */
function fit(lines: Array<{ role: 'narrator' | 'character'; text: string }>) {
  const out: typeof lines = []
  let total = 0
  for (const l of lines) {
    const text = l.text.trim()
    if (!text || out.length >= INTRO_LIMITS.lines || total + text.length > INTRO_LIMITS.total) continue
    out.push({ role: l.role, text }); total += text.length
  }
  return out
}
const size = (lines: Array<{ text: string }>) => lines.reduce((n, l) => n + l.text.trim().length, 0)

/**
 * AI 가 나눈 글 → 만들기 폼. 12/26: 한도를 넘긴 칸을 말없이 자르던 것을 cuts 로 알린다.
 * 가장 긴 핵심 원고(description)는 소개가 아니라 '비밀설정'에 — 소개는 작품 페이지에 전문이 공개된다. 소개에는 한 줄 소개만 남고 나머지는 만든 사람이 쓴다.
 * 유형은 새 작품과 같은 reality — chat 으로 저장하던 때는 게시해도 홈·탐색·검색에 안 나왔다.
 */
export function importForm(d: z.infer<typeof Port>, creationId: string): { form: FormData; cuts: Cut[] } {
  const f = new FormData(), cuts: Cut[] = []
  const note = (label: string, from: number, to: number, unit: Cut['unit'] = 'chars') => { if (from > to) cuts.push({ label, from, to, unit }) }
  const set = (k: string, label: string, v: string, max: number) => { const text = v.trim(); note(label, text.length, max); if (text) f.set(k, text.slice(0, max)) }
  f.set('creationId', creationId); f.set('intent', 'draft'); f.set('experienceType', 'reality'); f.set('contactEnabled', 'on'); f.set('audience', d.audience)
  set('name', msg('이름'), d.name.trim() || '이름', 20); set('title', msg('캐릭터 소개'), d.tagline, 40); set('secret', msg('비밀설정'), d.description, SECRET_LIMIT)
  set('worldSetting', msg('세계관'), d.worldSetting, WORLD_LIMIT); set('rules', msg('AI 진행 규칙'), d.rules, 5000); set('startingContext', msg('첫 장면'), d.startingContext, 1000)
  set('statusFormat', msg('상태창'), d.statusFormat, 2000); set('playGuide', msg('플레이 가이드'), d.playGuide, 500); set('creatorComment', msg('크리에이터 코멘트'), d.creatorComment, 1000)
  const tags = d.hashtags.map(h => h.replace(/^#/, '').trim()).filter(Boolean)
  note(msg('해시태그'), tags.length, 10, 'items'); if (tags.length) f.set('hashtags', tags.slice(0, 10).join(','))
  const intro = fit(d.intro)
  note(msg('인트로'), size(d.intro), size(intro)); f.set('introDialogue', JSON.stringify(intro))
  const replies = d.firstReplies.map(r => r.trim()).filter(Boolean)
  note(msg('추천 첫 답변'), replies.length, 3, 'items'); replies.slice(0, 3).forEach(r => f.append('firstReplies', r.slice(0, 200)))
  const pairs = d.examples.slice(0, 3).flatMap(e => [{ role: 'user', text: e.user.trim() }, { role: 'character', text: e.character.trim() }]).filter(e => e.text)
  const kept = pairs.map(e => ({ ...e, text: e.text.slice(0, 500) }))
  note(msg('전개 예시'), d.examples.length, 3, 'items'); note(msg('전개 예시'), size(pairs), size(kept)); f.set('sampleDialogue', JSON.stringify(kept))
  const lore = d.lore.filter(e => e.content.trim()), loreKept = lore.slice(0, LORE_LIMITS.entries)
  note(msg('설정집'), lore.length, loreKept.length, 'items')
  for (const e of loreKept) note(`${msg('설정집')} · ${e.name.trim().slice(0, LORE_LIMITS.name) || e.keywords[0] || '-'}`, e.content.trim().length, LORE_LIMITS.content)
  f.set('lore', JSON.stringify(loreKept.map(e => ({ name: e.name, keywords: e.keywords, content: e.content }))))
  f.set('extraScenesPresent', '1')
  // 인트로 글이 없는 시작 상황은 폼이 받지 않는다 — 빠진 수를 알린다.
  const scenes = d.scenes.filter(sc => sc.name.trim() && fit(sc.intro).length).slice(0, 10)
  note(msg('시작 상황'), d.scenes.length, scenes.length, 'items')
  for (const sc of scenes) {
    const lines = fit(sc.intro), name = sc.name.trim().slice(0, 12)
    note(`${msg('시작 상황')} · ${name}`, size(sc.intro) + sc.context.trim().length, size(lines) + Math.min(600, sc.context.trim().length))
    f.append('extraScene', name); f.append('extraSceneDialogue', JSON.stringify(lines)); f.append('extraSceneContext', sc.context.trim().slice(0, 600))
    for (const k of ['extraSceneLocation', 'extraSceneTime', 'extraSceneStatus', 'extraScenePrompt', 'extraSceneGuide', 'extraSceneReplies']) f.append(k, '')
  }
  return { form: f, cuts }
}

/**
 * 12/29 마감 — signal 이 끊기면 일이 끝나길 기다리지 않고 그 자리에서 실패로 끝낸다(옮겨오기가 응답 제한 약 100초를 넘겨, 화면은 실패인데 서버는 계속 돌아 초안을 만들었다).
 * 버려진 일이 나중에 끝나거나 실패해도 race 가 받아 두어 처리되지 않은 거절(unhandledRejection)이 되지 않는다.
 */
export function beforeDeadline<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return Promise.race([work, new Promise<never>((_, reject) => {
    const stop = () => reject(new Error('IMPORT_DEADLINE'))
    if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true })
  })])
}
