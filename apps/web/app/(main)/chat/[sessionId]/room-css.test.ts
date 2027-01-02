import { describe, expect, it } from 'vitest'
import { LOCKED_PARTS, PART_CAN, ROOM_PARTS, type RoomPart } from '@miro/domain'
import { inkOn, readable, roomCss } from './room-css'

describe('대화방 꾸미기 스타일', () => {
  it('잠긴 요소는 글자를 바탕과 같은 색으로 숨길 수 없다', () => {
    expect(readable('#111111', '#101010')).toBe('#ffffff'); expect(readable('#eeeeee', '#ffffff')).toBe('#18181b')
    expect(readable('#ffffff', '#101010')).toBe('#ffffff'); expect(readable(undefined, '#ffffff')).toBe('#18181b')
    expect([readable('#1e1e1e', undefined), readable('#ffffff', undefined), readable('#8a8a8a', undefined)]).toEqual([undefined, undefined, '#8a8a8a'])   // 바탕을 모르면 두 화면 모두에서 보이는 색만
    expect(roomCss({ parts: { composer: { bg: '#202020' }, model: { text: '#212121' } } })).not.toContain('color:#212121')
    const css = roomCss({ parts: { model: { bg: '#101010', text: '#111111' }, wallet: { bg: '#ffffff', text: '#fefefe' } } })
    expect(css).not.toMatch(/color:#111111|color:#fefefe/); expect(css).toContain('--color-text-primary:#18181b')
  })
  it('바탕만 정하면 읽히는 글자색을 고른다', () => {
    expect([inkOn('#ffffff'), inkOn('#14161d'), inkOn('#ffffff33'), inkOn('#ffffff33', '#000000')]).toEqual(['#18181b', '#ffffff', undefined, '#ffffff'])
  })
  it('모든 요소의 모든 항목이 규칙을 만들고, 숨기면 숨기는 규칙만 남는다', () => {
    const every = { bg: '#223344', text: '#8a8a8a', border: '#556677', radius: 7, size: 17, font: 'serif', weight: 'bold', pad: 11, width: 77, align: 'center', box: 41, spot: 'top' } as const
    for (const p of ROOM_PARTS) for (const k of PART_CAN[p]) if (k !== 'hide') expect(roomCss({ parts: { [p]: { [k]: every[k] } } }), `${p}.${k}`).toMatch(/!important/)
    for (const p of ROOM_PARTS) if ((PART_CAN[p] as readonly string[]).includes('hide')) expect(roomCss({ parts: { [p]: { ...every, hide: true } } })).toMatch(/^[^{]+\{(display:none|opacity:0)!important\}$/)
  })
  it('만들기 미리보기에서는 방 밖에 뜨는 것도 미리보기 안의 것만 꾸민다', () => {
    const css = roomCss({ parts: { toast: { bg: '#223344' }, sheet: { bg: '#223344' } } }, false, false, '[data-room-preview]')
    expect(css.split('\n').every(l => l.startsWith('[data-room-preview] '))).toBe(true); expect(css).not.toMatch(/,\s*\[data-part/)
  })
  it('설정 창은 칠한 색과 밝기가 같은 화면에만 입힌다', () => {
    expect(roomCss({ parts: { sheet: { bg: '#14161d' } } }).split('\n').every(l => l.startsWith("html:not([data-theme='light']) "))).toBe(true)
    expect(roomCss({ parts: { sheet: { bg: '#fff8ec' } } }).split('\n').every(l => l.startsWith("html[data-theme='light'] "))).toBe(true)
  })
  it('제목줄에는 늘 바탕이 있고, 글자는 그 바탕에서 읽힌다', () => {
    expect(roomCss({ bg: { color: '#14213d' } }, true)).toMatch(/header[^{]*\{background:#14213d!important\}/)
    expect(roomCss({ bg: { photos: 'back' } }, true)).not.toContain('h1')   // 바탕을 안 정했으면 유저 화면의 색 그대로
    expect(roomCss({ bg: { color: '#f6efe4' } }, true)).toMatch(/h1[^{]*\{color:#18181b!important\}/)
  })
  it('목록에 빠진 요소가 없다', () => { expect([...LOCKED_PARTS].every(p => ROOM_PARTS.includes(p as RoomPart))).toBe(true); expect(ROOM_PARTS.length).toBe(47) })
})
