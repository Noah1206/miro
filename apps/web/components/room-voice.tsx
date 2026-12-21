'use client'
import { useT } from '@/lib/i18n/client'
import { DEFAULT_VOICE_IMAGE, DEFAULT_VOICE_NAME, GenderMark, VoiceLogo, useVoiceSample, voiceGender, type VoiceOption } from '@/app/(main)/create/voice-list'
import css from '@/app/(main)/create/voice-list.module.css'

/** voice null = 맞는 공식 목소리가 없어 음성 서버 기본 목소리로 읽는다. preview false = 만든 사람만 쓰는 목소리라 견본을 못 듣는다. */
export type RoomVoice = { speakers: Array<{ key: string; name: string; voice: VoiceOption | null; preview: boolean }> }

/**
 * 채팅방 '보이스 캐스팅' — 캐릭터마다 지금 읽는 목소리(만든 사람이 정한 것, 없으면 자동 배정)를 보여 준다. 목소리 알약을 누르면 견본을 듣는다.
 * 12/22 사용자: 방에서 목소리를 고르는 기능은 뺐다(목소리는 만들 때 고른다). 줄은 만들기 목소리 탭의 카드 머리와 같은 순서 — 왼쪽 캐릭터 이름, 오른쪽 목소리(사진·이름).
 * 같은 날 사용자: 정보는 그것만(설명 줄 없음), 성별은 글자 대신 작은 그림(GenderMark), 재생 중 표시는 사진 둘레 고리 없이 ▶ ↔ ⏸ 만.
 */
export function RoomVoicePanel({ voice }: { voice: RoomVoice }) {
  const t = useT()
  const { audio, playing, failed, play, stop } = useVoiceSample()
  if (!voice.speakers.length) return null
  return (
    <section aria-label={t('캐릭터 목소리')} style={{ marginBottom: 10 }}>
      <p className="t-caption" style={{ margin: '0 0 6px 4px', color: 'var(--color-text-secondary)' }}>{t('캐릭터 목소리')}</p>
      <div className={css.card}>
        {voice.speakers.map((s, i) => {
          const v: VoiceOption = s.voice ?? { id: '', label: DEFAULT_VOICE_NAME, image: DEFAULT_VOICE_IMAGE, gender: 'male' }
          const key = `${s.key}:${v.id}`, on = playing === key, title = v.label.split(' · ')[0], g = v.gender ?? voiceGender(v.label)
          const inner = <>
            <span className={css.dot} style={v.image ? { backgroundImage: `url(${v.image})` } : undefined}>{!v.image && <VoiceLogo size={14} />}</span>
            <span className={css.curName}>{title}</span>
            {g && <GenderMark gender={g} />}
          </>
          return <div key={s.key || 'main'} className={css.hd} style={{ cursor: 'default', borderTop: i ? '1px solid var(--color-border)' : undefined }}>
            <span className={css.who}><b>{s.name}</b></span>
            {s.preview
              ? <button type="button" className={css.cur} style={{ border: 0, fontFamily: 'inherit', color: 'inherit', cursor: 'pointer' }} aria-label={`${title} ${on ? t('멈추기') : t('미리 듣기')}`} onClick={() => { if (on) stop(); else void play(key, v.id) }}>
                  {inner}
                  <svg aria-hidden width="12" height="12" viewBox="0 0 24 24" fill="currentColor">{on ? <><rect x="5" y="4" width="5" height="16" rx="1.5" /><rect x="14" y="4" width="5" height="16" rx="1.5" /></> : <path d="M7 4.5v15l13-7.5z" />}</svg>
                </button>
              : <span className={css.cur}>{inner}</span>}
          </div>
        })}
        {failed && <p className="t-caption" role="alert" style={{ margin: '0 14px 10px', color: 'var(--color-danger)' }}>{t('미리 듣기 실패. 다시 눌러 주세요.')}</p>}
      </div>
      <audio ref={audio} preload="none" onEnded={stop} />
    </section>
  )
}
