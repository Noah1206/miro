import type { VoiceDelivery } from '@miro/config'

const LEAD = 0.08   // 말이 다시 시작되기 직전은 남긴다(초) — 'ㅎ·ㅅ'처럼 작게 시작하는 첫소리가 잘리지 않게
// 이보다 작으면 묵음. 실측(12/29): 말 0.06~0.18, 빈 구간 0.0003~0.001, 신음·숨이 사그라드는 끝 0.0015~0.004 — 그런 대사는 끝까지 남긴다.
const QUIET = 0.004, QUIET_BREATHY = 0.0015

export type Room = { /** 말 사이에 남길 가장 긴 묵음(초) */ keep: number; /** 이보다 작은 소리를 묵음으로 본다 */ floor: number }

/**
 * 12/29 사용자: "묵음은 최대한 없애되 상황에 따라 달라져야" — 말 사이에 얼마나 남길지.
 * 상황은 대사를 쓴 AI 가 줄마다 붙인 지시로 안다: 다급하면 거의 없이, 슬프거나 느린 말은 여운을 남긴다. 여러 줄이면 글자 수만큼 섞는다.
 * 신음·숨이 든 대사는 소리와 소리 사이도 연기라 0.5초까지 두고, 작은 여운을 묵음으로 보지 않는다(속삭임도).
 */
export function roomFor(lines: Array<{ text: string; delivery?: Partial<VoiceDelivery> }>): Room {
  const breath = lines.some(l => /\[(moaning|breathing)/.test(l.text))
  const of = (d?: Partial<VoiceDelivery>) => d?.pace === 'fast' ? 0.12 : d?.pace === 'slow' || d?.emotion === 'sad' || d?.emotion === 'hurt' ? 0.5 : 0.25
  const letters = lines.reduce((n, l) => n + l.text.length, 0)
  const keep = letters ? lines.reduce((s, l) => s + of(l.delivery) * l.text.length, 0) / letters : 0.25
  return { keep: breath ? 0.5 : keep, floor: breath || lines.some(l => l.delivery?.tone === 'whisper') ? QUIET_BREATHY : QUIET }
}

/**
 * PCM16 모노 흐름에서 keep 초보다 긴 묵음을 keep 초로 줄인다. 말소리는 한 샘플도 바꾸지 않는다. 처음과 끝의 묵음도 줄인다.
 * 모델이 묵음도 소리처럼 만들어 말 사이가 4초까지 비었다(12/29). 만드는 시간은 그대로라, 묵음을 만드는 동안(길이의 약 절반)은 기다림이 남을 수 있다.
 */
export function tighten(stream: ReadableStream<Uint8Array>, rate: number, { keep, floor }: Room): ReadableStream<Uint8Array> {
  const size = Math.round(rate / 100) * 2, lead = Math.round(LEAD * 100), most = Math.max(lead, Math.round(keep * 100))   // 10ms 씩 본다
  let rest = new Uint8Array(0), quiet = 0, spoke = false
  let held: Uint8Array[] = []   // 아직 내보내지 않은 마지막 묵음
  const loud = (piece: Uint8Array) => {
    const v = new DataView(piece.buffer, piece.byteOffset, piece.byteLength); let sum = 0
    for (let i = 0; i < piece.byteLength; i += 2) sum += v.getInt16(i, true) ** 2
    return Math.sqrt(sum / (piece.byteLength / 2)) / 32768 >= floor
  }
  return stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, out) {
      const all = new Uint8Array(rest.length + chunk.length); all.set(rest); all.set(chunk, rest.length)
      const ready: Uint8Array[] = []
      let at = 0
      for (; at + size <= all.length; at += size) {
        const piece = all.subarray(at, at + size)
        if (loud(piece)) { ready.push(...held, piece); held = []; quiet = 0; spoke = true; continue }
        held.push(piece)
        if (held.length > lead) { const oldest = held.shift()!; if (spoke && quiet++ < most - lead) ready.push(oldest) }
      }
      rest = all.slice(at)
      if (!ready.length) return
      const joined = new Uint8Array(ready.reduce((n, p) => n + p.length, 0)); let to = 0
      for (const p of ready) { joined.set(p, to); to += p.length }
      out.enqueue(joined)
    },
    flush(out) { if (!held.length && rest.length > 1) out.enqueue(rest.subarray(0, rest.length - rest.length % 2)) },
  }))
}
