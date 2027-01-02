import { describe, expect, it } from 'vitest'
import type { UiComponent } from '@miro/db'
import { kitKey, uiKit } from '../ui-kit'
import { parseLooks, roomSetup } from '../ui-screens'
import { normalizeUi } from '../../app/(main)/create/parse'
import { UI_BACKGROUND_SAMPLE, UI_FLOAT_SAMPLE, UI_SAMPLE } from '../../app/(main)/create/ui-guide'

const jsx = (code: string, name = ''): UiComponent => ({ name, kind: 'jsx', code })
const card = `import { Heart, AlertCircle as Warn } from 'lucide-react'
import { motion } from 'motion/react'
import clsx from 'clsx'
import { HpBar } from './HpBar'
type P = { hp?: number }
function StatusCard({ name = '아리아', hp = 80 }: P & { name?: string }) {
  return <motion.div className={clsx('rounded-2xl bg-zinc-900 p-4', hp < 30 && 'text-rose-500')}><Heart className="h-4 w-4" /><Warn />{name}<HpBar value={hp} />{t('ui.items')}</motion.div>
}`
const bar = `function HpBar({ value = 100 }) { return <div className="h-2 w-[calc(100%-1rem)] dark:bg-white" style={{ width: value + '%' }} /> }`

describe('제작자 화면 변환', () => {
  it('타입·JSX 를 풀고, 쓴 아이콘과 클래스만 담고, 다른 화면을 이어 준다', async () => {
    const t0 = performance.now()
    const kit = await uiKit([jsx(card), jsx(bar), { name: 'strings', kind: 'strings', code: JSON.stringify({ ko: '{"ui":{"items":"소지품"}}', en: { ui: { items: 'Items' } } }) }, { name: 'shared', kind: 'shared', code: 'export const MAX: number = 100' }])
    expect(kit.errors).toEqual({})
    expect(kit.comps.StatusCard).toMatchObject({ deps: ['HpBar'], motion: true })
    expect(Object.keys(kit.comps.StatusCard!.icons).sort()).toEqual(['AlertCircle', 'Heart'])
    expect(kit.comps.StatusCard!.js).not.toMatch(/<motion|: P\b|^import /m)
    expect(kit.comps.HpBar).toMatchObject({ deps: [], motion: false, icons: {} })
    for (const c of ['.rounded-2xl', '.bg-zinc-900', '.text-rose-500', 'calc(100% - 1rem)', ':where(.dark']) expect(kit.css).toContain(c)
    expect(kit.css).not.toContain('.bg-blue-500')
    expect(kit.css.length).toBeLessThan(40_000)
    expect(kit.strings).toEqual({ ko: { 'ui.items': '소지품' }, en: { 'ui.items': 'Items' } })
    expect(kit.shared?.js).toContain('exports.MAX')
    expect(performance.now() - t0).toBeLessThan(3000)
  })
  it('그릴 수 없는 코드는 까닭을 알려 주고, 나머지는 그린다', async () => {
    const kit = await uiKit([jsx(bar), jsx('function Broken({ a = 1 }) { return <div> }'), jsx("import x from 'axios'\nfunction Net() { return x.a }"), jsx("import { Nope } from 'lucide-react'\nfunction Ico() { return <Nope /> }"),
      jsx("import { B } from 'B'\nfunction A() { return <B /> }"), jsx("import { A } from 'A'\nfunction B() { return <A /> }"), jsx("import { Broken } from 'Broken'\nfunction Uses() { return <Broken /> }"), jsx('const x = 1', '이름'), jsx(bar), { name: 'strings', kind: 'strings', code: '{"ko":"{안녕}"}' }])
    expect(Object.keys(kit.comps)).toEqual([])   // HpBar 는 이름이 겹쳐 둘 다 확인이 필요하다
    expect(Object.keys(kit.errors).sort()).toEqual(['A', 'B', 'Broken', 'HpBar', 'Ico', 'Net', 'Uses', 'strings', '이름'].sort())
    expect(kit.errors.Net!.vars).toEqual({ name: 'axios' })
    expect(Object.keys((await uiKit([jsx(bar), jsx('function Broken() { return <div> }')])).comps)).toEqual(['HpBar'])
  })
  it('처음 넣어 주는 예시가 그대로 그려진다', async () => {
    const kit = await uiKit([jsx(UI_SAMPLE)])
    expect(kit.errors).toEqual({}); expect(Object.keys(kit.comps)).toEqual(['StatusCard'])
  })
})

describe('저장 형식', () => {
  it('태그와 값은 코드에서 다시 읽고 설명만 받는다, 예전 JSX 는 버튼으로 남는다', () => {
    const [a, b, c, d] = normalizeUi([{ name: '', kind: 'jsx', code: bar, when: 'keyword', keywords: [' 체력 ', 3, ''], guide: ' 쓰는 때 ', tag: '<evil>', props: [{ name: 'value', def: '나쁜 값', desc: ' 0~100 ' }, { name: '없는 값', desc: 'x' }] },
      { name: '전투', kind: 'jsx', code: bar }, { name: '아무', kind: 'shared', code: 'export const A = 1' }, { name: '둘째', kind: 'shared', code: 'export const B = 1' }, { name: '지도', kind: 'html', code: '<b>1</b>' }])
    expect(a).toEqual({ name: 'HpBar', kind: 'jsx', code: bar, when: 'keyword', tag: 'HpBar', props: [{ name: 'value', type: 'number', def: '100', desc: '0~100' }], keywords: ['체력'], guide: '쓰는 때' })
    expect(b).toMatchObject({ name: '전투', when: 'button', tag: 'HpBar' })
    expect(c).toEqual({ name: 'shared', kind: 'shared', code: 'export const A = 1' })
    expect(d).toEqual({ name: '지도', kind: 'html', code: '<b>1</b>' })
  })
})

describe('1/2 대화방 꾸미기 저장', () => {
  const look = (o: object) => ({ name: '밤', when: 'ai', style: { bg: { color: '#000022' } }, ...o })
  it('자리·조건·모습을 받고, 모르는 값과 바깥 사진 주소는 버린다', () => {
    const [bg, plain, looks] = normalizeUi([
      { kind: 'jsx', code: bar, when: 'cond', place: 'background', conds: [{ on: 'word', words: ['비'] }, { on: 'hack' }] },
      { kind: 'jsx', code: UI_SAMPLE, when: 'always', place: 'window.top', conds: [{ on: 'turn', from: 3 }] },
      { kind: 'looks', code: JSON.stringify([look({ style: { bg: { image: 'https://evil.test/a.png' }, parts: { card: { bg: '#fff"}body{display:none' } } } }), look({ name: '밤' }), look({ name: '', when: 'base', style: {} }), look({ name: 'x', when: 'base' }), look({ name: '숲', when: 'cond', conds: [] })]) },
      { kind: 'looks', code: '[]' },
    ])
    expect(bg).toMatchObject({ tag: 'HpBar', when: 'cond', place: 'background', conds: [{ on: 'word', words: ['비'] }] })
    expect(plain).not.toHaveProperty('place'); expect(plain).not.toHaveProperty('conds')   // 조건은 '조건'을 골랐을 때만
    expect(parseLooks(looks!.code).map(l => [l.name, l.when, l.style])).toEqual([['밤', 'ai', {}], ['x', 'base', { bg: { color: '#000022' } }], ['숲', 'cond', { bg: { color: '#000022' } }]])
    expect(looks!.code).not.toMatch(/evil|display/)
    expect(parseLooks('{깨진')).toEqual([])
  })
  it('화면 30개를 다 쓴 작품도 모습·장면·코드가 잘리지 않는다', () => {
    const full = [...Array.from({ length: 33 }, (_, i) => ({ name: `h${i}`, kind: 'html', code: '<p>1</p>' })), { kind: 'looks', code: JSON.stringify([look({})]) }, { kind: 'stage', code: JSON.stringify({ places: [{ name: '병실', image: '/media/character-images/a/b.webp' }], cast: [{ who: '유나', image: 'https://evil.test/a.png' }] }) }, { kind: 'css', code: '.reply { color: red }' }]
    const kinds = normalizeUi(full).map(u => u.kind)
    expect(kinds.filter(k => k === 'html')).toHaveLength(30); expect(kinds.slice(30)).toEqual(['looks', 'stage', 'css'])
    expect(normalizeUi(full).find(u => u.kind === 'stage')!.code).toBe('{"places":[{"name":"병실","image":"/media/character-images/a/b.webp"}],"cast":[]}')
  })
  it('대화방 설정 — 화면 이름·자리·조건과 모습만, 코드는 싣지 않는다', () => {
    const list = normalizeUi([{ kind: 'jsx', code: bar, when: 'cond', place: 'float', conds: [{ on: 'turn', from: 3 }] }, { kind: 'looks', code: JSON.stringify([look({})]) }])
    expect(roomSetup(list)).toEqual({ names: ['HpBar', 'RoomLook', 'RoomScene'], screens: [{ tag: 'HpBar', place: 'float', conds: [{ on: 'turn', from: 3 }] }], looks: [{ name: '밤', when: 'ai', style: { bg: { color: '#000022' } } }], usesPhoto: false })
    expect(roomSetup(normalizeUi([{ kind: 'jsx', code: 'function Pic({ a = 1 }) { const p = usePhoto(); return <img src={p} /> }', when: 'off', place: 'background', pin: true }]))).toMatchObject({ usesPhoto: true, screens: [{ tag: 'Pic', place: 'background', pin: true }] })
    expect(roomSetup([])).toBeNull(); expect(roomSetup([{ name: 'a', kind: 'html', code: '<p>' }])).toBeNull()
  })
  it('코드의 지문은 코드가 바뀔 때만 바뀐다', () => {
    expect(kitKey([jsx(bar)])).toBe(kitKey([{ ...jsx(bar), when: 'cond', place: 'float' }, { name: 'looks', kind: 'looks', code: '[]' }]))
    expect(kitKey([jsx(bar)])).not.toBe(kitKey([jsx(bar + ' ')]))
  })
  it('예시 코드 세 개가 오류 없이 변환되고 값을 읽는다', async () => {
    const kit = await uiKit([UI_SAMPLE, UI_BACKGROUND_SAMPLE, UI_FLOAT_SAMPLE].map(c => jsx(c)))
    expect(kit.errors).toEqual({}); expect(Object.keys(kit.comps).sort()).toEqual(['ChoiceBox', 'RainScene', 'StatusCard'])
    expect(kit.css).toContain('.inset-0')
  })
})
