import { describe, expect, it } from 'vitest'
import { LOCKED_PARTS, LOOK_TAG, mergeStyles, normalizeConds, normalizeLook, PART_CAN, resolveRoom, ROOM_PARTS, type RoomCall, type RoomLook, type RoomMoment, type RoomScreen } from './ui-rules'

const say = (text: string, ...calls: RoomMoment['calls']): RoomMoment => ({ user: false, text, calls })
const me = (text: string): RoomMoment => ({ user: true, text, calls: [] })
const hp = (n: number) => ({ tag: 'StatusCard', props: { hp: n, items: ['물약'] } })
const look = (name: string, when: RoomLook['when'], color: string, conds?: RoomLook['conds']): RoomLook => ({ name, when, style: { bg: { color } }, ...(conds ? { conds } : {}) })
const bgOf = (looks: RoomLook[], m: RoomMoment[], saved = {}) => resolveRoom([], looks, m, saved).style.bg?.color

describe('1/2 대화방 모습', () => {
  const base = look('처음', 'base', '#111111'), night = look('밤', 'ai', '#000022'), danger = look('위험', 'cond', '#330000', [{ on: 'value', tag: 'StatusCard', prop: 'hp', op: '<=', to: '30' }]), forest = look('숲', 'cond', '#003300', [{ on: 'word', words: ['숲', '나무'] }])
  const all = [base, night, danger, forest]
  it('기본 → AI 가 고른 모습 → 조건이 맞는 동안의 모습 순서로 덮는다', () => {
    expect(bgOf(all, [say('시작')])).toBe('#111111')
    const ai = [say('해가 졌다.', { tag: 'RoomLook', props: { name: '밤' } }), me('응'), say('조용하다.')]
    expect(bgOf(all, ai)).toBe('#000022')                                   // 다음에 바꿀 때까지 이어진다
    expect(bgOf(all, [...ai, say('아침.', { tag: 'RoomLook', props: { name: '기본' } })])).toBe('#111111')
    expect(bgOf(all, [...ai, say('없는 이름', { tag: 'RoomLook', props: { name: '몰라' } })])).toBe('#000022')
    expect(bgOf(all, [...ai, say('베였다.', hp(30))])).toBe('#330000')
    expect(bgOf(all, [...ai, say('베였다.', hp(30)), say('나았다.', hp(31))])).toBe('#000022')   // 조건이 풀리면 돌아온다
  })
  it('낱말로 바뀐 모습은 그 말이 지나가도 이어진다', () => {
    expect(bgOf(all, [me('숲으로 가자'), say('걷는다.'), me('좋아'), say('새가 운다.')])).toBe('#003300')
  })
  it('배경·떠 있는 창·답 아래 화면', () => {
    const screens: RoomScreen[] = [{ tag: 'Rain', place: 'background' }, { tag: 'Fire', place: 'background', conds: [{ on: 'saved', key: 'mode', op: '=', to: 'fire' }] },
      { tag: 'Choice', place: 'float', conds: [{ on: 'value', tag: 'StatusCard', prop: 'items', op: 'has', to: '물약' }, { on: 'turn', from: 2 }] }, { tag: 'Ask', place: 'float' }, { tag: 'Tip', place: 'reply', conds: [{ on: 'word', words: ['문'] }] }, { tag: 'StatusCard', place: 'reply' }]
    const m = [say('비가 온다.', { tag: 'Rain', props: { level: 3 } }), me('가자'), say('문이 보인다.', hp(50), { tag: 'Ask', props: { q: 1 } })]
    const a = resolveRoom(screens, [], m, {})
    expect(a.background).toEqual({ tag: 'Rain', props: { level: 3 } })
    expect(a.floats).toEqual([{ tag: 'Ask', props: { q: 1 } }])             // 아직 1턴 — Choice 는 두 조건이 모두 맞아야
    expect(a.tail).toEqual([{ tag: 'Tip', props: {} }])
    expect(a.values.StatusCard).toEqual({ hp: 50, items: ['물약'] })
    const b = resolveRoom(screens, [], [...m, me('연다'), say('어둡다.')], { mode: 'fire' })
    expect(b.background).toEqual({ tag: 'Fire', props: {} })                 // 유저가 버튼으로 저장한 값
    expect(b.floats).toEqual([{ tag: 'Choice', props: {} }])
    expect(b.tail).toEqual([])
    expect(resolveRoom(screens, [], [...m, { ...say('사진'), stage: true }], {}).background).toBeNull()   // 사진 배경이 새로 깔리면 그쪽이 먼저
  })
  it('아직 없는 값으로는 조건이 맞지 않는다', () => {
    const at = (op: '<=' | '>=' | '=' | '!=' | 'has', to: string, v?: unknown) => resolveRoom([{ tag: 'X', place: 'float', conds: [{ on: 'saved', key: 'k', op, to }] }], [], [], v === undefined ? {} : { k: v }).floats.length === 1
    expect([at('<=', '30'), at('=', ''), at('!=', 'a')]).toEqual([false, false, true])
    expect([at('<=', '30', '25%'), at('>=', '1,000', 1200), at('>=', '3', ['a', 'b', 'c']), at('<=', '30', '많음'), at('=', 'TRUE', true), at('!=', '3', 3)]).toEqual([true, true, true, false, true, false])
    expect(resolveRoom([{ tag: 'X', place: 'float', conds: [{ on: 'value', tag: 'StatusCard', prop: 'hp', op: '!=', to: '1' }] }], [], [say('a')], {}).floats).toEqual([])
  })
})

describe('상황 사진과 고정 화면', () => {
  it('글이 닿은 데까지의 사진이 지금 사진이고, 사진이 없는 답에서는 앞 사진이 이어진다', () => {
    const photo = (m: RoomMoment[]) => { const r = resolveRoom([], [], m, {}); return [r.photo, r.photos] }
    expect(photo([say('a')])).toEqual([null, []])
    expect(photo([{ ...say('a'), photos: ['/1'] }, me('b'), { ...say('c'), photos: [] }])).toEqual(['/1', []])
    expect(photo([{ ...say('a'), photos: ['/1'] }, me('b'), { ...say('c'), photos: ['/2', '/3'] }])).toEqual(['/3', ['/2', '/3']])
  })
  it('고정한 화면은 늘 보이고, AI 나 조건이 부른 배경이 있으면 그것이 먼저다', () => {
    const screens: RoomScreen[] = [{ tag: 'Photo', place: 'background', pin: true }, { tag: 'Rain', place: 'background' }, { tag: 'Hud', place: 'float', pin: true }]
    const quiet = resolveRoom(screens, [], [say('a', { tag: 'Hud', props: { hp: 3 } }), me('b'), say('c')], {})
    expect(quiet.background).toEqual({ tag: 'Photo', props: {} }); expect(quiet.floats).toEqual([{ tag: 'Hud', props: { hp: 3 } }])
    const rain = resolveRoom(screens, [], [say('a', { tag: 'Rain', props: {} }, { tag: 'Hud', props: { hp: 2 } })], {})
    expect(rain.background?.tag).toBe('Rain'); expect(rain.floats).toEqual([{ tag: 'Hud', props: { hp: 2 } }])
  })
})

describe('저장 검사', () => {
  it('색과 숫자만 받고, 스타일에 다른 글을 끼워 넣을 수 없다', () => {
    const own = (u: string) => u.startsWith('/media/')
    expect(normalizeLook({ name: ' 밤 ', when: 'cond', style: { bg: { color: '#ABCDEF80', image: 'https://evil.test/x.png', dim: 500, blur: -3, fit: 'x' }, parts: { card: { bg: 'red;background:url(//evil)', radius: 999, size: 'a' }, user: { text: '#fff' }, evil: { bg: '#000000' } } }, conds: [{ on: 'word', words: ['숲', ''] }, { on: 'value', tag: 'x', prop: 'hp', to: '1' }] }, own))
      .toEqual({ name: '밤', when: 'cond', style: { bg: { color: '#abcdef80', dim: 90, blur: 0 }, parts: { card: { radius: 40 } } }, conds: [{ on: 'word', words: ['숲'] }] })
    expect(normalizeLook({ name: '숲', style: { bg: { image: '/media/a.webp', photos: 'both', focus: 'top' } } }, own)?.style.bg).toEqual({ image: '/media/a.webp', photos: 'both', focus: 'top' })
    expect(normalizeLook({ name: '숲', style: { bg: { photos: 'x', focus: 'left' } } }, own)?.style).toEqual({})
    expect(normalizeLook({ name: '기본', when: 'ai' }, own)).toBeNull()
    // 장면과 조건을 함께 적으면 둘 다 남고, AI 도 부를 수 있다.
    expect(normalizeLook({ name: '밤', when: 'cond', guide: '해가 지면', conds: [{ on: 'turn', from: 3 }], style: {} }, own)).toEqual({ name: '밤', when: 'ai', guide: '해가 지면', conds: [{ on: 'turn', from: 3 }], style: {} })
    const both: RoomLook[] = [{ name: '밤', when: 'ai', guide: '해가 지면', conds: [{ on: 'turn', from: 3 }], style: { bg: { color: '#000022' } } }]
    const turn = (calls: RoomCall[] = []): RoomMoment[] => [{ user: true, text: '', calls: [] }, { user: false, text: '', calls }]
    expect(resolveRoom([], both, turn(), {}).style.bg).toBeUndefined()
    expect(resolveRoom([], both, turn([{ tag: LOOK_TAG, props: { name: '밤' } }]), {}).style.bg?.color).toBe('#000022')   // AI 가 불렀거나
    expect(resolveRoom([], both, [...turn(), ...turn(), ...turn()], {}).style.bg?.color).toBe('#000022')   // 조건이 맞거나
    expect(normalizeConds([{ on: 'saved', key: 'a b', to: '1' }, { on: 'turn', from: 0.4 }, 'x', { on: 'saved', key: 'mode', op: '=', to: 'fire' }])).toEqual([{ on: 'turn', from: 1 }, { on: 'saved', key: 'mode', op: '=', to: 'fire' }])
  })
  it('요소마다 정해 둔 것만 받고, 잠긴 요소는 숨길 수 없다', () => {
    const every = { bg: '#111111', text: '#eeeeee', border: '#222222', radius: 9, size: 15, font: 'serif', weight: 'bold', pad: 99, width: 5, align: 'center', box: 40, spot: 'top', hide: true }
    const parts = normalizeLook({ name: 'x', style: { parts: Object.fromEntries([...ROOM_PARTS, 'pay'].map(p => [p, every])) } }, () => true)!.style.parts!
    expect(Object.keys(parts).sort()).toEqual([...ROOM_PARTS].sort())
    for (const p of ROOM_PARTS) expect(Object.keys(parts[p]!).sort()).toEqual([...PART_CAN[p]].sort())
    for (const p of LOCKED_PARTS) expect(parts[p]).not.toHaveProperty('hide')
    expect(parts.user).toMatchObject({ pad: 40, width: 20, align: 'center' }); expect(parts.status!.hide).toBe(true)
    expect(normalizeLook({ name: 'x', style: { parts: { title: { hide: 'yes', align: 'top;}' } } } }, () => true)!.style).toEqual({})
  })
  it('색만 정한 모습은 앞 모습의 사진을 걷어 낸다', () => {
    expect(mergeStyles([{ bg: { image: '/a', dim: 20 } }, { bg: { color: '#000000' }, parts: { card: { bg: '#111111' } } }, { parts: { card: { radius: 4 } } }])).toEqual({ bg: { image: undefined, dim: 20, color: '#000000' }, parts: { card: { bg: '#111111', radius: 4 } } })
  })
})
