import { voiceKeepOn, voicePaused } from '@miro/config'
import { postOperatorNote } from '@/lib/ops/alerts'

/** 음성 서버가 할 일이 없을 때 기다리는 시간 — 1 이면 2분, 0 이면 2초(곧바로 꺼지게). 서버를 켜지는 않는다. */
export async function holdVoiceServer(active: boolean): Promise<boolean> {
  const url = process.env.MIRO_VOICE_UPLOAD_URL?.replace(/\/$/, ''), key = process.env.MIRO_TTS_API_KEY
  if (!url) return false
  return fetch(`${url}/hold?active=${active ? 1 : 0}`, { method: 'POST', headers: key ? { authorization: `Bearer ${key}` } : {}, signal: AbortSignal.timeout(30_000) }).then(r => r.ok, () => false)
}

const state = { held: false, busy: false, since: 0, ready: false, late: false }
/**
 * 12/29 사용자: 음성 무료 시간에는 15분 전부터 끝까지 음성 서버를 켜 둔다 — 꺼진 서버는 GPU 배정만 4분 걸린 적이 있다(12/29 실측).
 * 웹 서버가 뜰 때 시작해(instrumentation) 1분마다 부른다. 끝나면 부르지 않으므로 서버가 2분 뒤 스스로 꺼진다. 듣는 사람이 나가도 끄지 않는 것은 api/tts route.
 * 비용: 켜져 있는 1시간에 약 $6.4.
 */
export async function keepVoiceOn(now = Date.now()): Promise<void> {
  const url = process.env.MIRO_TTS_URL?.replace(/\/$/, '')
  if (!url || voicePaused() || !voiceKeepOn(now)) { Object.assign(state, { held: false, since: 0, ready: false, late: false }); return }
  if (state.busy) return
  state.busy = true; state.since ||= now
  try {
    if (!state.held) state.held = await holdVoiceServer(true)
    const started = Date.now(), ok = await fetch(`${url}/health`, { signal: AbortSignal.timeout(280_000) }).then(r => r.ok, () => false), ms = Date.now() - started
    if (!ok || ms > 5_000) state.held = false   // 꺼져 있었다 — 다음 번에 다시 잡는다(대기 시간이 2초로 남아 있었을 수 있다)
    console.log(JSON.stringify({ t: new Date().toISOString(), event: 'tts.keep_on', ok, ms }))
    if (ok && !state.ready) { state.ready = true; await postOperatorNote('**음성 서버 준비됨** — 무료 시간이 끝날 때까지 켜 둡니다.') }
    if (!ok && !state.ready && !state.late && Date.now() - state.since > 8 * 60_000) { state.late = true; await postOperatorNote('**음성 서버가 아직 켜지지 않았어요** — 무료 시간 전에 Modal 을 확인해 주세요. 계속 다시 켜 봅니다.') }
  } finally { state.busy = false }
}
