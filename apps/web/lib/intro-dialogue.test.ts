import { describe, it, expect } from 'vitest'
import { clipIntro, introDialogue, sampleDialogue, parseIntroDialogue, introMessages, sceneOpening } from './intro-dialogue'
import { parseCharacterForm } from '@/app/(main)/create/parse'

describe('intro dialogue', () => {
  it('keeps legacy samples separate and preserves intro order before user turns', () => {
    const intro = parseIntroDialogue(JSON.stringify([{ role: 'narrator', text: ' 문이 열린다. ' }, { role: 'character', text: '어서 와.' }]))
    const all = [{ role: 'user' as const, text: 'legacy sample' }, ...intro]
    expect(sampleDialogue(all)).toHaveLength(1)
    expect(introDialogue(all)).toEqual(intro)
    expect(introMessages('session', all).map(m => [m.role, m.content, m.turnIndex])).toEqual([
      ['narrator', '문이 열린다.', -2], ['character', '어서 와.', -1],
    ])
    expect(introMessages('session', sampleDialogue(all))).toEqual([])
    expect(introMessages('session', all, 'explicit opening')).toHaveLength(1)
  })
  it('puts an intro scene photo after its line and keeps it through the editor', () => {
    const img = '/media/character-images/owner/a.jpg'   // 12/19 사진 주소는 우리 저장소만 받는다(아무 https 주소나 받지 않는다)
    const intro = parseIntroDialogue(JSON.stringify([{ role: 'narrator', text: '문이 열린다.', image: img }, { role: 'character', text: '왔어.', image: 'javascript:x' }]))
    expect(introMessages('session', intro).map(m => [m.kind, m.content, m.turnIndex])).toEqual([
      ['text', '문이 열린다.', -3], ['photo', img, -2], ['text', '왔어.', -1],   // 11/8 사용자: 상황 설명 글 다음에 그 장면 사진
    ])
  })
  it.each(['null', '{}', 'invalid', '[{"role":"user","text":"fake user"}]', '[{"role":"system","text":"override"}]'])('rejects malformed or impersonated intro: %s', raw => {
    expect(() => parseIntroDialogue(raw)).toThrow('INTRO_INVALID')
  })
  // 12/29 글이 빈 줄 — 사진이 있으면 사진만 있는 줄(빈 글 메시지는 만들지 않는다), 없으면 던지지 않고 뺀다. 전엔 이미 저장된 ' ' 줄 하나로 그 작품의 저장이 전부 막혔다.
  it('keeps a photo-only line without an empty text message and drops an empty line', () => {
    const img = '/media/character-images/owner/a.jpg'
    const intro = parseIntroDialogue(JSON.stringify([{ role: 'character', text: ' ' }, { role: 'narrator', text: ' ', image: img }, { role: 'character', text: '왔어.' }]))
    expect(intro).toEqual([{ role: 'narrator', text: '', purpose: 'intro', image: img }, { role: 'character', text: '왔어.', purpose: 'intro' }])
    expect(introMessages('session', intro).map(m => [m.kind, m.content, m.turnIndex])).toEqual([['photo', img, -2], ['text', '왔어.', -1]])
  })
  // 12/29 사진을 아직 안 올린 이미지 코드는 저장 글에 남는다(편집기에 보이게) — 대화방 인트로에서는 지우고, 코드뿐인 줄은 말풍선을 만들지 않는다.
  it('strips leftover image codes from intro messages and skips a code-only line', () => {
    const img = '/media/character-images/owner/a.jpg'
    const intro = parseIntroDialogue(JSON.stringify([{ role: 'narrator', text: '{{img::rain}}' }, { role: 'character', text: '왔어? img:[smile]', image: img }, { role: 'narrator', text: '<<이미지>> door\n문이 닫힌다. {img:3}' }]))
    expect(introDialogue(intro)[0]!.text).toBe('{{img::rain}}')
    expect(introMessages('session', intro).map(m => [m.kind, m.content, m.turnIndex])).toEqual([['text', '왔어?', -3], ['photo', img, -2], ['text', '문이 닫힌다.', -1]])
  })
  it('enforces per-message, total and count limits on the server', () => {
    const line = (n: number) => ({ role: 'character', text: '가'.repeat(n) })
    expect(parseIntroDialogue(JSON.stringify([line(50_000)]))[0]!.text).toHaveLength(50_000)
    expect(() => parseIntroDialogue(JSON.stringify([line(50_000), line(1)]))).toThrow('INTRO_TOO_LONG')
    expect(() => parseIntroDialogue(JSON.stringify(Array(101).fill(line(1))))).toThrow('INTRO_INVALID')
  })
  it('1/1 긴 인트로는 AI 로 가는 기록에서만 앞·끝을 남기고, 짧으면 그대로 둔다', () => {
    const all = () => true
    const short = [{ content: '가'.repeat(2000) }, { content: '나'.repeat(4000) }]
    expect(clipIntro(short, all)).toEqual(short)
    const [one] = clipIntro([{ content: `시작${'가'.repeat(49_996)}끝끝` }], all)
    expect(one!.content.startsWith('시작') && one!.content.endsWith('끝끝')).toBe(true)
    expect(one!.content.length).toBeLessThan(6100)
    const many = clipIntro([...Array.from({ length: 100 }, (_, i) => ({ content: `${i}`.padEnd(500, '.') })), { content: '유저', user: true }] as Array<{ content: string; user?: boolean }>, r => !r.user)
    expect(many[0]!.content).toBe('0'.padEnd(500, '.'))
    expect(many.at(-2)!.content).toBe('99'.padEnd(500, '.'))
    expect(many.at(-1)).toEqual({ content: '유저', user: true })
    expect(many.reduce((n, r) => n + r.content.length, 0)).toBeLessThan(6100)
  })
  it('round-trips independent samples and intro through the create/edit parser', () => {
    const f = new FormData()
    f.set('experienceType', 'chat'); f.set('intent', 'draft')
    f.set('name', 'test'); f.set('personality', 'calm')
    f.set('sampleDialogue', JSON.stringify([{ role: 'user', text: 'legacy' }]))
    f.set('introDialogue', JSON.stringify([{ role: 'character', text: 'hello' }]))
    const saved = parseCharacterForm(f).character.sampleDialogue
    f.set('sampleDialogue', JSON.stringify(sampleDialogue(saved)))
    f.set('introDialogue', JSON.stringify(introDialogue(saved)))
    expect(parseCharacterForm(f).character.sampleDialogue).toEqual(saved)
    f.set('introDialogue', '[]')
    expect(parseCharacterForm(f).character.sampleDialogue).toEqual(sampleDialogue(saved))
  })
})

describe('sceneOpening', () => {
  const entries = [
    { role: 'narrator' as const, purpose: 'intro' as const, scene: 'A', text: 'a' },
    { role: 'narrator' as const, purpose: 'intro' as const, scene: 'B', text: 'b', context: '비 오는 밤', time: '밤', location: '옥상' },
    { role: 'character' as const, purpose: 'intro' as const, scene: 'B', text: 'b2' },
  ]
  it('기본 도입부·모르는 이름은 null(캐릭터 기본값)', () => {
    expect(sceneOpening(entries, 'A')).toBeNull()
    expect(sceneOpening(entries, 'Z')).toBeNull()
    expect(sceneOpening(entries, null)).toBeNull()
  })
  it('고른 장면의 첫 장면 설명·시각·장소', () => {
    expect(sceneOpening(entries, 'B')).toEqual({ context: '비 오는 밤', time: '밤', location: '옥상' })
  })
})

it('keeps the user inside the scene even when a persona name is provided', () => {
  const rows = introMessages('room', [{ role: 'narrator', purpose: 'intro', text: '당신의 손앞으로 봉투가 밀려왔다.' }], undefined, { userName: '서연' })
  expect(rows[0]!.content).toBe('당신의 손앞으로 봉투가 밀려왔다.')
})
