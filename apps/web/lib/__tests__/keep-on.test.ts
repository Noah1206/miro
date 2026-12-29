import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const h = vi.hoisted(() => ({ note: vi.fn(async () => true) }))
vi.mock('@/lib/ops/alerts', () => ({ postOperatorNote: h.note }))
import { keepVoiceOn } from '../speech/keep-on'
const MIN = 60_000, at = (minutes: number) => new Date(Date.now() + minutes * MIN).toISOString()
let calls: string[], health: () => Promise<Response>
beforeEach(async () => {
  calls = []; health = async () => new Response('ok'); h.note.mockClear()
  vi.stubEnv('MIRO_TTS_URL', 'http://tts.test/'); vi.stubEnv('MIRO_VOICE_UPLOAD_URL', 'http://voice.test'); vi.stubEnv('MIRO_VOICE_FREE', '')
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { calls.push(url); return url.includes('/health') ? health() : new Response(null) }))
  await keepVoiceOn()   // 앞 시험의 상태를 비운다(무료 시간이 아니다)
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.useRealTimers() })
it('touches nothing outside the free hours — before the last 15 minutes, after the end, or while voice is paused', async () => {
  for (const hours of ['', `${at(16)},${at(60)}`, `${at(-60)},${at(-1)}`]) { vi.stubEnv('MIRO_VOICE_FREE', hours); await keepVoiceOn() }
  vi.stubEnv('MIRO_VOICE_FREE', `${at(-1)},${at(60)}`); vi.stubEnv('MIRO_VOICE_PAUSED', '1'); await keepVoiceOn()
  expect(calls).toEqual([])
})
it('holds once, then only checks in, and tells the operator once when it is up', async () => {
  vi.stubEnv('MIRO_VOICE_FREE', `${at(14)},${at(60)}`)
  await keepVoiceOn(); await keepVoiceOn(); await keepVoiceOn()
  expect(calls).toEqual(['http://voice.test/hold?active=1', ...Array(3).fill('http://tts.test/health')])
  expect(h.note).toHaveBeenCalledOnce(); expect(h.note.mock.calls.flat().join()).toContain('준비됨')
})
it('holds again after a failure and warns once when it stays down for more than 8 minutes', async () => {
  vi.useFakeTimers(); vi.stubEnv('MIRO_VOICE_FREE', `${at(14)},${at(60)}`); health = async () => new Response(null, { status: 500 })
  for (let i = 0; i < 12; i++) { await keepVoiceOn(); vi.advanceTimersByTime(MIN) }
  expect(calls.filter(u => u.includes('/hold'))).toHaveLength(12)
  expect(h.note).toHaveBeenCalledOnce(); expect(h.note.mock.calls.flat().join()).toContain('아직 켜지지 않았어요')
})
