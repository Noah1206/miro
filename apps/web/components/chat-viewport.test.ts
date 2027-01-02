import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindChatComposerFollow, bindChatViewport, chatViewportState } from './chat-viewport'
const full = {height:800,width:390,scale:1,offsetTop:0,offsetLeft:0}
describe('chat keyboard viewport', () => {
  it('fits the visible viewport with the keyboard open', () => {
    expect(chatViewportState({...full,height:450,offsetTop:40},800,true)).toMatchObject({keyboard:true,height:450,top:40,width:390,left:0})
  })
  it('still detects the keyboard after Safari has zoomed an input', () => {
    expect(chatViewportState({...full,height:400,width:350,scale:1.1,offsetLeft:20},800,true)).toMatchObject({keyboard:true,width:350,left:20})
  })
  it('does not mistake pinch zoom or a browser toolbar for a keyboard', () => {
    expect(chatViewportState({...full,height:400,width:195,scale:2},800,true).keyboard).toBe(false)
    expect(chatViewportState({...full,height:720},800,true).keyboard).toBe(false)
  })
  it('releases keyboard layout when focus leaves the chat', () => {
    expect(chatViewportState({...full,height:450},800,false).keyboard).toBe(false)
  })
  it('waits for the visible viewport to recover after blur', () => {
    expect(chatViewportState({...full,height:450},800,false,true).keyboard).toBe(true)
    expect(chatViewportState(full,800,false,true).keyboard).toBe(false)
  })
  it('uses the new orientation baseline rather than the previous portrait height', () => {
    expect(chatViewportState({...full,height:390,width:800},390,true).keyboard).toBe(false)
    expect(chatViewportState({...full,height:220,width:800},390,true).keyboard).toBe(true)
  })
})


describe('chat composer bottom anchor', () => {
  afterEach(() => vi.unstubAllGlobals())
  function setup() {
    const composer = { addEventListener: vi.fn(), removeEventListener: vi.fn() }
    const room = { querySelector: vi.fn(() => composer) }
    const transcript = { closest: vi.fn(() => room) } as unknown as HTMLElement
    const frames = new Map<number, FrameRequestCallback>()
    let sequence = 0
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++sequence, callback); return sequence })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
    const resume = vi.fn()
    const cleanup = bindChatComposerFollow(transcript, resume)
    const focus = (isInput: boolean) => {
      const listener = composer.addEventListener.mock.calls[0]![1] as EventListener
      listener({ target: { matches: () => isInput } } as unknown as Event)
    }
    const flush = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(0)) }
    return { resume, focus, flush, cleanup, composer, frames }
  }
  it('resumes bottom following when typing after reading older messages and after focus reflow', () => {
    const { focus, resume, flush } = setup()
    focus(true)
    expect(resume).toHaveBeenCalledTimes(1)
    flush()
    expect(resume).toHaveBeenCalledTimes(2)
  })
  it('does not jump to the bottom when opening a model or menu button', () => {
    const { focus, resume, frames } = setup()
    focus(false)
    expect(resume).not.toHaveBeenCalled()
    expect(frames.size).toBe(0)
  })
  it('cancels pending alignment and removes its focus listener on navigation', () => {
    const { focus, resume, flush, cleanup, composer } = setup()
    focus(true)
    cleanup()
    flush()
    expect(resume).toHaveBeenCalledTimes(1)
    expect(composer.removeEventListener).toHaveBeenCalledWith('focusin', composer.addEventListener.mock.calls[0]![1])
  })
})


describe('chat visible viewport binding', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('tracks keyboard animation and Safari viewport panning, then restores the full room', () => {
    const viewport = Object.assign(new EventTarget(), { height: 800, width: 390, scale: 1, offsetTop: 0, offsetLeft: 0 })
    const win = Object.assign(new EventTarget(), { visualViewport: viewport, innerHeight: 800, innerWidth: 390, scrollY: 0, scrollTo: vi.fn(), setTimeout: vi.fn(() => 0) })
    class Textarea { closest() { return {} } }
    const doc = Object.assign(new EventTarget(), { activeElement: new Textarea() as Textarea | null })
    const styles = new Map<string, string>()
    // 방 요소에도 scroll 을 듣는다(안쪽 스크롤 추적) — 가짜 방도 이벤트를 받을 수 있어야 한다.
    const room = Object.assign(new EventTarget(), { dataset: {} as Record<string, string>, style: { setProperty: (key: string, value: string) => styles.set(key, value) },
      contains: () => true, getBoundingClientRect: () => ({ top: 0 }) }) as unknown as HTMLElement
    const frames = new Map<number, FrameRequestCallback>()
    let sequence = 0
    vi.stubGlobal('window', win); vi.stubGlobal('document', doc)
    vi.stubGlobal('HTMLTextAreaElement', Textarea); vi.stubGlobal('HTMLInputElement', class {})
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++sequence, callback); return sequence })
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
    const flush = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(0)) }
    const cleanup = bindChatViewport(room)
    viewport.height = 450; viewport.offsetTop = 30
    viewport.dispatchEvent(new Event('resize')); flush()
    expect(room.dataset.keyboard).toBe('true')
    expect(styles.get('--chat-visible-height')).toBe('450px')
    expect(styles.get('--chat-visible-top')).toBe('30px')
    viewport.height = 420; viewport.offsetTop = 45
    viewport.dispatchEvent(new Event('resize')); viewport.dispatchEvent(new Event('scroll')); flush()
    expect(styles.get('--chat-visible-height')).toBe('420px')
    expect(styles.get('--chat-visible-top')).toBe('45px')
    doc.activeElement = null; doc.dispatchEvent(new Event('focusout')); flush()
    expect(room.dataset.keyboard).toBe('true')
    viewport.height = 800; viewport.offsetTop = 0
    viewport.dispatchEvent(new Event('resize')); flush()
    expect(room.dataset.keyboard).toBe('false')
    cleanup()
    viewport.height = 300; viewport.dispatchEvent(new Event('resize')); flush()
    expect(styles.get('--chat-visible-height')).toBe('800px')
  })

  it('대화를 천천히 위로 올려도 머리를 숨기고, 아래로 내리면 다시 보인다', () => {
    class El extends EventTarget { dataset: Record<string, string> = {}; style = { setProperty: () => {} }; scrollTop = 500; scrollHeight = 2000; clientHeight = 800; closest() { return null } contains() { return true } getBoundingClientRect() { return { top: 0 } } }
    const win = Object.assign(new EventTarget(), { innerHeight: 800, innerWidth: 390, scrollY: 0, scrollTo: () => {}, setTimeout, visualViewport: Object.assign(new EventTarget(), { height: 800, width: 390, scale: 1, offsetTop: 0, offsetLeft: 0 }) })
    vi.stubGlobal('window', win); vi.stubGlobal('document', Object.assign(new EventTarget(), { activeElement: null }))
    vi.stubGlobal('HTMLElement', El); vi.stubGlobal('HTMLTextAreaElement', class {}); vi.stubGlobal('HTMLInputElement', class {})
    vi.stubGlobal('requestAnimationFrame', () => 1); vi.stubGlobal('cancelAnimationFrame', () => {})
    const room = new El(), cleanup = bindChatViewport(room as unknown as HTMLElement)
    const roll = (step: number, n: number) => { for (let i = 0; i < n; i++) { room.scrollTop += step; room.dispatchEvent(new Event('scroll')) } }
    roll(-2, 1); expect(room.dataset.headerHidden).toBeUndefined()   // 살짝 건드린 것
    roll(-2, 10); expect(room.dataset.headerHidden).toBe('true')
    roll(2, 10); expect(room.dataset.headerHidden).toBeUndefined()
    room.scrollTop = 1200; room.dispatchEvent(new Event('scroll')); room.scrollTop = 1260; room.dispatchEvent(new Event('scroll')); roll(-10, 6)
    expect(room.dataset.headerHidden).toBeUndefined()   // 맨 아래에서 튕겨 돌아온 것은 올린 것이 아니다
    room.scrollHeight = 1700; room.scrollTop = 900; room.dispatchEvent(new Event('scroll'))
    expect(room.dataset.headerHidden).toBeUndefined()   // 글이 줄어 맨 아래가 당겨진 것도
    cleanup()
  })
})
