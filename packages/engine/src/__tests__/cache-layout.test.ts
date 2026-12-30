import { POLICY } from '@miro/config'
import { describe, expect, it } from 'vitest'
import { anchoredRecent, buildContext, type RecentMessage } from '../context'
import { runTurn } from '../orchestrator'
import { SimulationProposal } from '../proposal.schema'
import { snapshot } from './fixtures'

/** n 턴의 대화(사용자·캐릭터 번갈아). 실제처럼 가장 최근 60개만 싣는다. */
const room = (turns: number): RecentMessage[] => Array.from({ length: turns }, (_, t) => [
  { id: `u${t}`, role: 'user' as const, content: `사용자 말 ${t}`, at: `2026-11-16T00:${String(t % 60).padStart(2, '0')}:00` },
  { id: `c${t}`, role: 'character' as const, content: `캐릭터 답 ${t}`, at: `2026-11-16T00:${String(t % 60).padStart(2, '0')}:30` },
]).flat().slice(-60)

describe('cache layout (11/16)', () => {
  it('keeps the legacy layout when not asked', () => {
    const c = buildContext(snapshot({ recentMessages: room(8), turnCount: 8, userInput: '안녕' }))
    expect(c.history).toBeUndefined()
    expect(c.prompt).toContain('## 최근 대화')
  })

  it('shrinks to two messages instead of refusing the turn in the legacy layout too (12/30)', () => {
    const long = room(4).map(m => m.role === 'character' ? { ...m, content: '가'.repeat(POLICY.context.maxTokens / 3) } : m)
    const c = buildContext(snapshot({ recentMessages: long, turnCount: 4, userInput: '다음' }))
    expect(c.approxTokens).toBeLessThanOrEqual(POLICY.context.maxTokens)
    expect(c.prompt).toContain('가가')
  })

  it('sends the legacy order when asked: turn rules in the system text, recent talk last before the input', async () => {
    for (const turns of [5, 9, 23]) {
    const sent: Array<{ system: string; prompt: string; promptPrefix?: string[]; cacheSystemPrefix?: number }> = []
    const llm = { info: { mode: 'live', name: 'test', notice: null }, generateStructured: async (o: (typeof sent)[number]) => { sent.push(o); return { rp: { blocks: [{ type: 'dialogue', speaker: '린', text: '응, 들었어.' }] } } } }
    for (const cacheLayout of [false, true])
      await runTurn({ llm: llm as never, snapshot: snapshot({ recentMessages: room(turns), turnCount: turns }), userInput: '안녕', cacheLayout })
    const [old, now] = [sent[0]!, sent.at(-1)!]
    expect(old.promptPrefix).toBeUndefined()
    expect(old.system).toContain('## 이번 턴 지시')
    expect(old.system.slice(0, old.cacheSystemPrefix)).not.toContain('## 이번 턴 지시')
    expect(old.prompt.indexOf('## 현재 세계')).toBeLessThan(old.prompt.indexOf('## 최근 대화'))
    expect(old.prompt.indexOf('## 최근 대화')).toBeLessThan(old.prompt.indexOf('## 사용자 입력'))
    expect(now.promptPrefix![0]).toContain('## 최근 대화')
    // 순서만 다르고 실리는 줄은 같다 — 긴 방에서도 최근 대화가 줄지 않는다.
    const lines = (r: typeof old) => [r.system, ...(r.promptPrefix ?? []), r.prompt].join('\n').split('\n').filter(Boolean).sort()
    expect(lines(old)).toEqual(lines(now))
    }
  })

  it('continues a long reply without old talk and the photo list, keeping rules, settings and memory (12/30)', async () => {
    const base = snapshot({ recentMessages: room(9), turnCount: 9, adultMode: false, memories: [{ id: 'm1', sessionId: snapshot().relationship.sessionId, type: 'user_fact', content: '사용자는 땅콩 알레르기가 있다.', importance: 0.9, persistence: 0.9, confidence: 1, createdAt: new Date('2026-11-16T00:00:00Z') }], userNote: '나를 대장이라고 부른다' } as never)
    base.character.worldRole = { ...base.character.worldRole, situationImages: Array.from({ length: 12 }, (_, i) => ({ code: `p${i + 1}`, situation: `창가에 서 있는 사진 ${i}`, image: `/x/${i}.webp` })) } as never
    const run = async (slimContinuation: boolean) => {
      const sent: Array<{ system: string; prompt: string; promptVersion?: string }> = []
      const llm = { info: { mode: 'live', name: 'test', notice: null }, generateStructured: async (o: (typeof sent)[number]) => { sent.push(o); return SimulationProposal.parse({ rp: { blocks: [{ type: 'narrative', text: sent.length === 1 ? '창밖으로 비가 내렸다.' : '찻잔에서 김이 올랐다.' }] } }) } }
      const r = await runTurn({ llm: llm as never, snapshot: base, userInput: '안녕', replyLength: 'plus', cacheLayout: false, slimContinuation })
      expect(r.transition.blocks.map(b => b.text)).toEqual(['창밖으로 비가 내렸다.', '찻잔에서 김이 올랐다.'])
      expect(sent.map(o => !!o.promptVersion?.endsWith('+cont'))).toEqual([false, true])
      return sent.map(o => `${o.system}\n${o.prompt}`)
    }
    const [first, slim] = await run(true) as [string, string], [same, full] = await run(false) as [string, string]
    expect(first).toBe(same)
    expect(full.startsWith(first)).toBe(true)
    for (const kept of ['땅콩 알레르기', '대장이라고', '사용자 말 8', '캐릭터 답 8', '캐릭터 답 6', '이미 쓴 이번 응답의 앞부분', '최상위 안전 규칙', 'JSON contract', '## 사용자 입력']) expect(slim).toContain(kept)
    expect(first).toContain('창가에 서 있는 사진')
    for (const cut of ['창가에 서 있는 사진', '사용자 말 7', '캐릭터 답 5', '캐릭터 답 0']) expect(slim).not.toContain(cut)
  })

  it('moves the recent conversation in front and everything that changes per turn behind it', () => {
    const c = buildContext(snapshot({ recentMessages: room(8), turnCount: 8, userInput: '안녕' }), 1, false, 'scene', true)
    expect(c.history!.length).toBe(16)
    expect(c.history![0]!.startsWith('## 최근 대화\n사용자: 사용자 말 0')).toBe(true)
    expect(c.history!.every(block => block.endsWith('\n'))).toBe(true)
    expect(c.prompt).not.toContain('## 최근 대화')
    expect(c.prompt).toContain('## 이번 턴 지시')
    expect(c.system).not.toContain('## 이번 턴 지시')
    expect(c.cachePrefix).toBe(c.system.length)
  })

  it('moves the start of the window only once every few turns, so earlier blocks stay byte-identical', () => {
    let breaks = 0, previous: string[] | null = null
    for (let turn = 20; turn < 40; turn++) {
      const c = buildContext(snapshot({ recentMessages: room(turn), turnCount: turn, userInput: '다음' }), 1, false, 'scene', true)
      const now = c.history!
      // 기준 개수(POLICY.context.recentMessageCount)보다 짧아지지 않는다.
      expect(now.length).toBeGreaterThanOrEqual(POLICY.context.recentMessageCount)
      // 앞 턴의 덩이들이 그대로 앞에 있으면 캐시가 걸린다. 첫 덩이는 머리말이 붙어 있어 시작점이 같을 때만 같다.
      if (previous && !previous.every((block, i) => now[i] === block)) breaks++
      previous = now
    }
    expect(breaks).toBeLessThanOrEqual(4)
  })

  it('drops the anchor instead of refusing the turn when a few very long replies overflow the budget (12/22)', () => {
    const long = room(4).map(m => m.role === 'character' ? { ...m, content: '가'.repeat(POLICY.context.maxTokens / 4) } : m)
    const c = buildContext(snapshot({ recentMessages: long, turnCount: 4, userInput: '다음' }), 1, false, 'scene', true)
    expect(c.approxTokens).toBeLessThanOrEqual(POLICY.context.maxTokens)
    expect(c.history!.at(-1)).toContain('가가')
    expect(c.history!.length).toBeLessThan(8)
  })

  it('returns a short room untouched and falls back to the plain window without an anchor', () => {
    const short = room(5)
    expect(anchoredRecent(short, 30, 5)).toBe(short)
    const noUser = Array.from({ length: 40 }, (_, i) => ({ id: `n${i}`, role: 'narrator' as const, content: `서술 ${i}` }))
    expect(anchoredRecent(noUser, 30, 0).length).toBe(30)
  })
})
