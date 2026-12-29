import { expect, it } from 'vitest'
import { roomFor, tighten } from '../speech/tighten'
const RATE = 44100
const tone = (seconds: number, level = 0.1) => Int16Array.from({ length: Math.round(seconds * RATE) }, (_, i) => Math.round(Math.sin(i / 20) * level * 32768))
const hush = (seconds: number) => tone(seconds, 0.0005)
const join = (parts: Int16Array[]) => Int16Array.from(parts.flatMap(p => Array.from(p)))
/** 아무 데서나(홀수 바이트에서도) 잘려 오는 흐름으로 넣고 결과를 모은다 */
async function through(pcm: Int16Array, keep: number, cut = 7001, floor = 0.004) {
  const bytes = new Uint8Array(pcm.buffer)
  const source = new ReadableStream<Uint8Array>({ start(c) { for (let i = 0; i < bytes.length; i += cut) c.enqueue(bytes.slice(i, i + cut)); c.close() } })
  const out = new Uint8Array(await new Response(tighten(source, RATE, { keep, floor })).arrayBuffer())
  expect(out.length % 2).toBe(0)
  return new Int16Array(out.buffer)
}
const seconds = (p: Int16Array) => p.length / RATE

it('shortens long gaps to the wanted pause and keeps every spoken sample', async () => {
  const [a, b, c] = [tone(1.1), tone(2), tone(0.7)]
  const out = await through(join([a, hush(2.1), b, hush(4.3), c]), 0.25)
  expect(seconds(out)).toBeCloseTo(1.1 + 0.25 + 2 + 0.25 + 0.7, 1)
  expect(out.filter(v => Math.abs(v) > 200).length).toBe(join([a, b, c]).filter(v => Math.abs(v) > 200).length)
})
it('leaves natural short pauses, breaths and whispers alone', async () => {
  const pcm = join([tone(1), hush(0.2), tone(0.5, 0.008), tone(1)])
  expect(Array.from(await through(pcm, 0.25))).toEqual(Array.from(pcm.subarray(0, pcm.length)))
})
it('drops dead air before the first word and after the last', async () => {
  expect(seconds(await through(join([hush(2), tone(1), hush(3)]), 0.25))).toBeLessThan(1.4)
  expect((await through(hush(3), 0.25)).length).toBe(0)
})
it('gives the same sound however the stream is cut', async () => {
  const pcm = join([tone(0.5), hush(1), tone(0.5)])
  expect(Array.from(await through(pcm, 0.12, 3))).toEqual(Array.from(await through(pcm, 0.12, 100_000)))
})
it('follows the mood the writer gave each line', () => {
  const text = '가나다라'
  expect(roomFor([{ text, delivery: { pace: 'fast', emotion: 'sad' } }]).keep).toBe(0.12)
  expect(roomFor([{ text }]).keep).toBe(0.25)
  expect(roomFor([{ text, delivery: { pace: 'slow' } }]).keep).toBe(0.5)
  expect(roomFor([{ text, delivery: { emotion: 'hurt' } }]).keep).toBe(0.5)
  expect(roomFor([{ text, delivery: { pace: 'fast' } }, { text, delivery: { pace: 'slow' } }]).keep).toBeCloseTo(0.31)
  expect(roomFor([]).keep).toBe(0.25)
})
it('keeps the fading end of a moan or a breath, and the pauses between them', async () => {
  const moan = roomFor([{ text: '[moaning softly] 아… [breathing heavily] 하아…', delivery: { pace: 'fast' } }]), fade = tone(0.6, 0.0035)
  expect(moan.keep).toBe(0.5); expect(roomFor([{ text: '가', delivery: { tone: 'whisper' } }]).floor).toBe(moan.floor)
  const pcm = join([tone(1), fade, hush(0.4), tone(1), fade])
  expect(Array.from(await through(pcm, moan.keep, 7001, moan.floor))).toEqual(Array.from(pcm))
})
