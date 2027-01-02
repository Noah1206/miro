import { describe, expect, it } from 'vitest'
import { AI_SETTING } from '@miro/domain'
import type { LLMProvider } from '@miro/providers'
import { compileSettingDigest, digestFromLines, freshSettingDigest, needsSettingDigest, settingDigestHash } from '../setting-digest'

const source = `서연은 열 살 때 화재로 부모를 잃었다. 11월 3일이 기일이다.\n${'거리는 조용했다. '.repeat(1500)}`
const answers = (lines: string[]) => ({ info: { mode: 'mock', name: 'fake', notice: null }, generateStructured: async (opts: { schema: { parse(v: unknown): unknown }; prompt: string; task?: string }) => {
  seen.push({ prompt: opts.prompt, task: opts.task }); return opts.schema.parse({ lines })
} }) as unknown as LLMProvider
const seen: Array<{ prompt: string; task?: string }> = []

describe('1/2 긴 비밀설정의 핵심 요약', () => {
  it('12,000자를 넘는 글만 대상이고, 지금 글로 만든 요약만 쓴다', () => {
    expect(needsSettingDigest('가'.repeat(AI_SETTING.secret.whole))).toBe(false)
    expect(needsSettingDigest(source)).toBe(true)
    expect(needsSettingDigest(null)).toBe(false)
    const hash = settingDigestHash(source)
    expect(freshSettingDigest(source, '요약', hash)).toBe('요약')
    expect(freshSettingDigest(`${source} 고침`, '요약', hash)).toBeNull()    // 글을 고치면 옛 요약은 쓰지 않는다
    expect(freshSettingDigest(source, null, hash)).toBeNull()
    expect(freshSettingDigest('짧은 글', '요약', settingDigestHash('짧은 글'))).toBeNull()
  })
  it('글 전체를 한 번에 보내고, 받은 줄을 다듬어 요약으로 만든다', async () => {
    const fact = (i: number) => `서연에 대한 사실이 이렇게 한 줄씩 이어진다 ${'가'.repeat(i % 7)}.`
    const out = await compileSettingDigest(answers(['  서연은 열 살 때 화재로   부모를 잃었다. ', '기일은 11월 3일이다.', '', ...Array.from({ length: 12 }, (_, i) => fact(i))]), source)
    expect(seen.at(-1)).toEqual({ prompt: source, task: 'memory_summary' })   // 조각내지 않는다
    expect(out!.startsWith('서연은 열 살 때 화재로 부모를 잃었다.\n기일은 11월 3일이다.\n서연에 대한 사실')).toBe(true)
    expect(out).not.toContain('\n\n')
  })
  it('상한에서 줄 끝에 맞춰 자르고, 쓸 만한 분량이 아니면 실패', async () => {
    const many = digestFromLines(Array.from({ length: 300 }, (_, i) => `사실 ${'나'.repeat(20)}${String.fromCharCode(0xAC00 + i)}`))!
    expect(many.length).toBeLessThanOrEqual(AI_SETTING.secretDigest)
    expect(many.length).toBeGreaterThan(AI_SETTING.secretDigest * 0.9)
    expect(many.endsWith('\n')).toBe(false)
    expect(await compileSettingDigest(answers(['짧다']), source)).toBeNull()
    expect(await compileSettingDigest(answers([]), source)).toBeNull()
  })
})
