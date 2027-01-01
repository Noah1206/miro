import { describe, expect, it } from 'vitest'
import { beforeDeadline, importForm, mergePorts, splitManuscript } from '../import-form'
import { parseCharacterForm } from '../parse'

const work = { name: '서린', tagline: '비밀을 숨긴 서점 주인', description: '말이 짧다.', worldSetting: '서울', rules: '', startingContext: '밤', intro: [{ role: 'character' as const, text: '왔어?' }],
  scenes: [], lore: [], examples: [], statusFormat: '', playGuide: '', firstReplies: [], hashtags: [], creatorComment: '', audience: 'male' as const }

describe('import form', () => {
  it('keeps the original manuscript private and lists the work like a new one', () => {
    const { form, cuts } = importForm(work, 'id')
    const p = parseCharacterForm(form)
    expect(p).toMatchObject({ experienceType: 'reality', publish: false })
    expect(p.character).toMatchObject({ secret: '말이 짧다.', tagline: '비밀을 숨긴 서점 주인' })
    expect(p.character.personality).not.toContain('말이 짧다')
    expect(cuts).toEqual([])
  })

  it('reports what did not fit instead of dropping it silently', () => {
    const { cuts } = importForm({ ...work, description: '가'.repeat(122_000), scenes: [{ name: '빈 장면', context: 'x', intro: [] }] }, 'id')
    expect(cuts).toEqual([{ label: '비밀설정', from: 122_000, to: 120_000, unit: 'chars' }, { label: '시작 상황', from: 1, to: 0, unit: 'items' }])
  })

  // 12/29 긴 원고(약 1만 자 초과)는 한 번의 답이 잘려 항상 실패했다 — 조각으로 나눠 옮긴다.
  it('leaves a manuscript of up to 8,000 characters as one piece', () => {
    const text = '가나다\n\n'.repeat(1600)
    expect(text).toHaveLength(8000)
    expect(splitManuscript(text)).toEqual([text])
  })

  it('splits a longer manuscript into even pieces without losing or repeating a character', () => {
    const paragraphs = Array.from({ length: 400 }, (_, i) => `${i}번 문단 ` + '가'.repeat(20 + i % 9 * 30)).join('\n\n')
    const lines = paragraphs.replaceAll('\n\n', '\n'), emoji = '😀'.repeat(4001)
    for (const text of [paragraphs, lines, emoji, '가'.repeat(8001), '가'.repeat(60_000)]) {
      const parts = splitManuscript(text)
      expect(parts.join('')).toBe(text)
      expect(parts).toHaveLength(Math.ceil(text.length / 5000))
      expect(Math.max(...parts.map(p => p.length))).toBeLessThanOrEqual(6601)
      expect(Math.min(...parts.map(p => p.length))).toBeGreaterThan(1700)
    }
    // 빈 줄이 있으면 빈 줄에서, 없으면 줄바꿈에서 자른다. 줄바꿈도 없으면 그 자리에서 자르되 이모지를 반으로 가르지 않는다.
    expect(splitManuscript(paragraphs).slice(0, -1).every(p => p.endsWith('\n\n'))).toBe(true)
    expect(splitManuscript(lines).slice(0, -1).every(p => p.endsWith('\n'))).toBe(true)
    expect(splitManuscript(emoji).map(p => p.length)).toEqual([4002, 4000])
  })

  it('merges the pieces in order', () => {
    const lore = (name: string) => ({ name, keywords: [name], content: name + ' 내용' })
    const merged = mergePorts([
      { ...work, name: ' ', tagline: '', description: '앞 설정', worldSetting: '', intro: [{ role: 'narrator', text: '첫 줄' }], lore: [lore('가')], hashtags: ['#로맨스', '학원'], audience: 'female' },
      { ...work, name: '서린', description: ' ', worldSetting: '서울', intro: [], lore: [], hashtags: ['로맨스', '일상'] },
      { ...work, name: '다른 이름', tagline: '뒤 조각의 소개', description: '뒤 설정', worldSetting: '2031년', intro: [{ role: 'character', text: '둘째 줄' }], lore: [lore('나')], firstReplies: ['안녕'] },
    ])
    expect(merged).toEqual({ ...work, name: '서린', tagline: '비밀을 숨긴 서점 주인', audience: 'female', description: '앞 설정\n\n뒤 설정', worldSetting: '서울\n\n2031년', startingContext: '밤\n\n밤\n\n밤',
      intro: [{ role: 'narrator', text: '첫 줄' }, { role: 'character', text: '둘째 줄' }], lore: [lore('가'), lore('나')], firstReplies: ['안녕'], hashtags: ['로맨스', '학원', '일상'] })
    expect(importForm(merged, 'id').cuts).toEqual([])
  })

  // 12/29 옮겨오기 마감 — 끊긴 뒤에 늦게 끝난 일이 결과가 되거나, 늦은 실패가 처리되지 않은 거절로 남으면 안 된다.
  it('gives up at the deadline and swallows whatever the abandoned work does later', async () => {
    const stray: unknown[] = [], note = (e: unknown) => { stray.push(e) }
    process.on('unhandledRejection', note)
    const lateFailure = new Promise<string>((_, reject) => setTimeout(() => reject(new Error('late failure')), 40))
    const lateAnswer = new Promise<string>(resolve => setTimeout(() => resolve('late answer'), 40))
    await expect(beforeDeadline(lateFailure, AbortSignal.timeout(10))).rejects.toThrow('IMPORT_DEADLINE')
    await expect(beforeDeadline(lateAnswer, AbortSignal.abort())).rejects.toThrow('IMPORT_DEADLINE')
    // 마감 전에 끝난 일은 그대로 — 그 뒤에 signal 이 끊겨도 거절이 새지 않는다.
    expect(await beforeDeadline(Promise.resolve('in time'), AbortSignal.timeout(10))).toBe('in time')
    await new Promise(resolve => setTimeout(resolve, 80))
    process.off('unhandledRejection', note)
    expect(stray).toEqual([])
  })
})
