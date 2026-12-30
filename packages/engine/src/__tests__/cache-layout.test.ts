import { POLICY } from '@miro/config'
import { describe, expect, it } from 'vitest'
import { anchoredRecent, buildContext, type RecentMessage } from '../context'
import { runTurn } from '../orchestrator'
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

  it('sends each recent reply once: the no-repeat rule points at the recent talk instead of quoting it again (12/30)', async () => {
    for (const cacheLayout of [false, true]) {
      let sent = ''
      const llm = { info: { mode: 'live', name: 'test', notice: null }, generateStructured: async (o: { system: string; prompt: string; promptPrefix?: string[] }) => { sent ||= [o.system, ...(o.promptPrefix ?? []), o.prompt].join('\n'); return { rp: { blocks: [{ type: 'narrative', text: '창밖으로 비가 내렸다.' }] } } } }
      await runTurn({ llm: llm as never, snapshot: snapshot({ recentMessages: room(9), turnCount: 9 }), userInput: '안녕', cacheLayout })
      expect(sent.split('캐릭터 답 8').length - 1).toBe(1)
      expect(sent).toMatch(/출처: \{"at":/)
      expect(sent).not.toMatch(/"id":"[uc]\d/)   // 메시지 번호는 보내지 않는다
      expect(sent).toContain('마지막 세 개의 문장·질문·몸짓을 다시 쓰지 않습니다')
    }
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
