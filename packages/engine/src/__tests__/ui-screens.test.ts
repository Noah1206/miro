import { describe, expect, it } from 'vitest'
import { buildContext } from '../context'
import { renderBlocks } from '../orchestrator'
import { blockStream, type StreamBlock } from '../stream-blocks'
import { repeatedConversationBlock } from '../conversation-repetition'
import { allowedBlocks } from '../validator'
import { snapshot } from './fixtures'

const ui = { names: ['StatusCard', 'Phone', 'Old'], tags: [
  { tag: 'StatusCard', when: 'always' as const, keywords: [], guide: '전투가 끝나면\n보여 준다', props: [{ name: 'hp', type: 'number', def: '80', desc: '지금 체력' }] },
  { tag: 'Phone', when: 'keyword' as const, keywords: ['!폰', '문자함'], guide: '', props: [{ name: 'items', type: 'list', def: '[]' }] }] }
const withUi = (over = {}) => { const s = snapshot(); return snapshot({ character: { ...s.character, worldRole: { ...s.character.worldRole, ui } }, ...over }) }
const b = (type: string, text: string, more = {}) => ({ type, speaker: type === 'dialogue' ? snapshot().character.identity.name : null, text, ...more }) as StreamBlock
const brief = (bs: StreamBlock[]) => bs.map(x => `${x.type}:${x.text}`)

describe('1/2 답 안에 그리는 화면', () => {
  it('항상 쓰는 화면은 캐시되는 지시문에, 키워드 화면은 유저가 부른 턴에만 이번 턴 지시에 실린다', () => {
    const c = buildContext(withUi({ userInput: '안녕' }), 1, false, 'scene', true), cached = c.system.slice(0, c.cachePrefix)
    expect(cached).toContain('<StatusCard> — 쓰는 때: 전투가 끝나면 보여 준다')
    expect(cached).toContain('{"type":"narrative","speaker":null,"text":"<StatusCard hp={80} />"}')   // 출력 형식 예시에도
    expect(c.prompt).toContain('· <StatusCard> — 전투가 끝나면 보여 준다')                                   // 이번 턴 지시에 다시
    expect(cached).toContain('hp=80 (지금 체력)')
    expect(c.system + c.prompt).not.toContain('<Phone>')
    const called = buildContext(withUi({ userInput: '나 !폰 좀 볼게' }), 1, false, 'scene', true)
    expect(called.system.slice(0, called.cachePrefix)).toBe(cached)
    expect(called.prompt).toContain('{"type":"narrative","speaker":null,"text":"<Phone items={[]} />"}')
    expect(called.prompt).toContain('"!폰"은 화면을 여는 신호')
    expect(buildContext(snapshot({ userInput: '!폰' })).system).not.toContain('답 안에 띄우는 화면')
    expect(buildContext(withUi({ mode: 'messenger', userInput: '!폰' })).system).not.toContain('<StatusCard>')
  })
  it('글 속의 태그를 그 자리의 화면 블록으로 떼어 내고, 저장 글에는 싣지 않는다', () => {
    const out = allowedBlocks([b('narrative', "문이 열렸다. <StatusCard hp={30} /> 그녀가 웃었다.", { photo: 'smile' }), b('dialogue', '왔어? <Nope a={1} />'), b('narrative', '<Old />')], withUi())
    expect(brief(out)).toEqual(['narrative:문이 열렸다.', 'component:<StatusCard hp={30} />', 'narrative:그녀가 웃었다.', 'dialogue:왔어? <Nope a={1} />', 'component:<Old />'])
    expect(out.map(x => x.photo)).toEqual([undefined, undefined, 'smile', undefined, undefined])
    expect(renderBlocks(out)).not.toContain('StatusCard')
    expect(brief(allowedBlocks([b('narrative', '<StatusCard />'.repeat(9))], withUi()))).toHaveLength(4)
    // 화면이 없는 작품과 문자에서는 예전 그대로
    expect(brief(allowedBlocks([b('narrative', 'a <StatusCard />')], snapshot()))).toEqual(['narrative:a <StatusCard />'])
  })
  it('지난 답의 화면과 값이 최근 대화에 실려 이어 쓸 수 있다', () => {
    const c = buildContext(withUi({ recentMessages: [{ role: 'character', content: '문이 열렸다.', blocks: [{ type: 'narrative', text: '문이 열렸다.' }, { type: 'component', text: '<StatusCard hp={30} />' }] }] }))
    expect(c.prompt).toContain('그때 띄운 화면: <StatusCard hp={30} />')
  })
  it('오는 중에는 덜 온 태그가 한 글자도 보이지 않고, 다 오면 그 자리에 뜬다', () => {
    const json = JSON.stringify({ rp: { blocks: [b('narrative', "문이 열렸다. <StatusCard hp={30} name='아리아' /> 그녀가 천천히 웃었다."), b('dialogue', '왔어?')] } })
    const seen: string[][] = []
    const stream = blockStream(withUi(), { onBlocks: bs => seen.push(brief(bs)), onReset: () => {} }), now = Date.now
    let clock = 1_000_000
    Date.now = () => (clock += 200)
    try { for (let n = 1; n <= json.length; n++) stream.onText(json.slice(0, n)) } finally { Date.now = now }
    for (const bs of seen) for (const x of bs) if (!x.startsWith('component:')) expect(x).not.toMatch(/[<>{}]|StatusCard/)
    expect(seen.some(bs => bs.length === 3 && bs[1]!.startsWith('component:') && bs[2]!.length < 20)).toBe(true)   // 태그 뒤의 글이 이어서 흘러나온다
    expect(seen.at(-1)).toEqual(['narrative:문이 열렸다.', "component:<StatusCard hp={30} name='아리아' />", 'narrative:그녀가 천천히 웃었다.', 'dialogue:왔어?'])
  })
  it('배경·떠 있는 창·대화방 모습은 보이는 자리와 쓰는 법을 함께 알려 주고, 모습 태그도 블록으로 떼어 낸다', () => {
    const s = snapshot(), tag = (t: string, more = {}) => ({ tag: t, when: 'always' as const, keywords: [], guide: '비가 올 때', props: [], ...more })
    const room = snapshot({ character: { ...s.character, worldRole: { ...s.character.worldRole, ui: { names: ['Rain', 'Ask', 'RoomLook'], tags: [tag('Rain', { place: 'background' }), tag('Ask', { place: 'float' }), tag('RoomLook', { props: [{ name: 'name', type: 'string', def: "'밤'", desc: '밤: 해가 지면' }] })] } } } })
    const { system } = buildContext(room)
    expect(system).toMatch(/<Rain> \(넣으면 대화방 배경 전체가.*쓰는 때: 비가 올 때/)
    expect(system).toMatch(/<Ask> \(넣으면 입력창 위에/)
    expect(system).toContain("name='밤' (밤: 해가 지면)")
    const blocks = allowedBlocks([b('narrative', "해가 졌다. <RoomLook name='밤' /> 바람이 불었다.")], room)
    expect(brief(blocks)).toEqual(['narrative:해가 졌다.', "component:<RoomLook name='밤' />", 'narrative:바람이 불었다.'])
  })
  it('장면 태그는 화면 수에 넣지 않고, 지금 장소와 인물을 매 턴 알려 준다', () => {
    const s = snapshot(), tag = (t: string) => ({ tag: t, when: 'always' as const, keywords: [], guide: '장소가 바뀌면', props: [] }), ui = { names: ['Card', 'RoomScene'], tags: [tag('Card'), tag('RoomScene')] }
    const scene = (x: string) => `<RoomScene ${x} />`, said = (...texts: string[]) => ({ ...s.recentMessages[0]!, role: 'character' as const, content: '', blocks: texts.map(t => b('component', t)) })
    const room = snapshot({ character: { ...s.character, worldRole: { ...s.character.worldRole, ui } }, recentMessages: [said(scene("place='병실'"), scene("who='유나' mood='기본'")), said(scene("place='복도'"), scene("who='유나' mood='웃음'"), scene("who='세라' mood='화남'"), scene("who='수진' mood='기본'"), scene("who='유나' mood='슬픔'"), scene("out='수진'"))] as never })
    const many = allowedBlocks([...Array.from({ length: 6 }, (_, i) => b('narrative', scene(`who='유나' mood='${i}'`))), ...Array.from({ length: 6 }, (_, i) => b('narrative', `<Card n={${i}} />`))], room)
    expect(brief(many).filter(x => x.includes('RoomScene'))).toHaveLength(6); expect(brief(many).filter(x => x.includes('Card'))).toHaveLength(4)
    const now = /켜져 있는 것: (.*?) — 바꿀/.exec(buildContext(room).system)![1]!
    expect(now).toBe([scene("place='복도'"), scene("who='유나' mood='슬픔'"), scene("who='세라' mood='화남'")].join(' '))
  })
  it('인물이 여럿인 작품은 답 예시의 화자도 인물 이름이다 — 작품 이름을 적어 두면 모든 대사가 작품 이름으로 나왔다', () => {
    const s = snapshot(), example = (cast: string[]) => /\{"images":\[\],"rp":(.*?)\},"worldDelta"/.exec(buildContext(snapshot({ character: { ...s.character, identity: { ...s.character.identity, name: '야근하는 사람들' }, worldRole: { ...s.character.worldRole, cast: cast.map(name => ({ name, intro: '직원' })) as never } } })).system)![1]!
    const speakers = (x: string) => [...x.matchAll(/"speaker":"([^"]+)"/g)].map(m => m[1])
    expect(speakers(example(['도은', '세라']))).toEqual(['도은', '도은', '세라', '세라'])
    expect(new Set(speakers(example(['도은'])))).toEqual(new Set(['도은'])); expect(new Set(speakers(example([])))).toEqual(new Set(['야근하는 사람들']))
  })
  it('값만 조금 바뀐(또는 그대로인) 화면이 이어져도 같은 말 반복으로 막지 않는다', () => {
    const card = (hp: number) => b('component', `<StatusCard name='아리아' hp={${hp}} maxHp={100} items={['물약', '횃불']} />`), line = b('narrative', '그녀가 벽에 기대어 가쁜 숨을 천천히 골랐다.')
    const recent = [{ role: 'character', content: '', blocks: [card(60), line] }]
    expect(repeatedConversationBlock([card(20)], recent)).toBeNull()
    expect(repeatedConversationBlock([card(60)], recent)).toBeNull()
    expect(repeatedConversationBlock([card(20), line], recent)).toBe(1)   // 글의 반복은 그대로 잡는다
  })
  it('이어지는 배경과 모습은 지금 무엇이 켜져 있는지 이번 턴 지시에 적는다', () => {
    const s0 = snapshot(), tag = (t: string, more = {}) => ({ tag: t, when: 'always' as const, keywords: [], guide: '', props: [], ...more })
    const said = (...texts: string[]) => ({ ...s0.recentMessages[0]!, role: 'character' as const, content: '', blocks: texts.map(text => b('component', text)) })
    const prompt = (...turns: string[][]) => buildContext(snapshot({ recentMessages: turns.map(x => said(...x)) as never, character: { ...s0.character, worldRole: { ...s0.character.worldRole, ui: { names: ['Rain', 'StatusCard', 'RoomLook'], tags: [tag('StatusCard'), tag('Rain', { place: 'background' }), tag('RoomLook')] } } } }), 1, false, 'scene', true).prompt
    const rain = '<Rain level={3} />', night = "<RoomLook name='밤' />"
    expect(prompt(['<Rain level={1} />'], [rain, "<StatusCard hp={3} />"], [night])).toContain(`지금 대화방에 켜져 있는 것: ${rain} ${night} —`)
    expect(prompt([rain], ["<RoomLook name='기본' />"])).not.toContain('켜져 있는 것')
    expect(prompt(["<StatusCard hp={3} />"])).not.toContain('켜져 있는 것')
  })
})
