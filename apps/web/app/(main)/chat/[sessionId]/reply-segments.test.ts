import { describe, expect, it } from 'vitest'
import { segmentReply } from './reply-segments'

const b = (type: string, text: string, speaker: string | null = null) => ({ type, speaker, text })

describe('segmentReply', () => {
  it('puts scene narration outside and alternates bubbles like a scene', () => {
    const segments = segmentReply([
      b('narrative', '빛이 누웠다.'), b('action', '턱을 괸다.', '토마스'), b('dialogue', '왔어요?', '토마스'),
      b('world', '문이 닫혔다.'), b('thought', '반갑네.', '토마스'), b('dialogue', '앉아요.', '토마스'),
    ], '', '토마스')
    expect(segments.map((s) => s.kind === 'bubble' ? `bubble:${s.speaker}:${s.paragraphs.map((p) => p.kind).join('+')}` : 'narration'))
      .toEqual(['narration', 'bubble:토마스:action+dialogue', 'narration', 'bubble:토마스:thought+dialogue'])
    // 타이핑 순서는 응답 전체의 문단 순서다.
    expect(segments.flatMap((s) => s.paragraphs.map((p) => p.index))).toEqual([0, 1, 2, 3, 4, 5])
  })

  it('gives an npc its own bubble and attributes speakerless actions to the character', () => {
    const segments = segmentReply([b('action', '고개를 든다.'), b('npc', '손님 왔어요.', '이수현'), b('dialogue', '들여보내요.', '토마스')], '', '토마스')
    expect(segments.map((s) => s.kind === 'bubble' ? s.speaker : 'narration')).toEqual(['토마스', '이수현', '토마스'])
  })

  it('retains the speaker after rename while separating prose', () => {
    // 옛 답은 옛 이름(한도윤)을 화자로 갖고 있다. 속마음의 화자가 답을 쓸 때의 캐릭터다.
    const segments = segmentReply([b('action', '웃는다.', '한도윤'), b('thought', '반갑다.', '한도윤'), b('dialogue', '왔네.', '한도윤')], '', '한도현')
    expect(segments.map((s) => s.kind === 'bubble' ? s.speaker : 'narration')).toEqual(['한도현'])
  })

  it('falls back to paragraphs of the stored text for old rows without blocks', () => {
    const segments = segmentReply([], '*창밖을 본다.*\n\n토마스: 늦었네요.', '토마스')
    expect(segments).toHaveLength(1)
    expect(segments.flatMap(s => s.paragraphs).map((p) => [p.kind, p.text])).toEqual([['action', '*창밖을 본다.*'], ['dialogue', '늦었네요.']])
  })

  it('classifies an old paragraph as action only when the emphasis parser would italicize its start', () => {
    // 별표가 글자 그대로 남는 글(이모티콘, 공백에 닿은 별표)은 렌더와 마찬가지로 행동이 아니다.
    const kinds = segmentReply([], '*^^* 안녕\n\n* 창밖을 본다*\n\n*…* 늦었네요.', '토마스').flatMap(s => s.paragraphs).map((p) => p.kind)
    expect(kinds).toEqual(['dialogue', 'dialogue', 'action'])
  })
  // 11/21 사용자: 사람의 말은 모두 대사로 — `나 |"…"` 도 서술이 아니라 '나'의 말풍선이다.
  it('서술 속 `이름 |"대사"` 줄은 말풍선, `나 |"…"` 도 나의 대사', () => {
    const segs = segmentReply([b('narrative', '골목이다.\n차유진 |"야, 왔어?"\n나 |"네."\n재가 떨어졌다.')], '', '나만 안 바뀐 세상')
    expect(segs.map(s => s.kind === 'bubble' ? `${s.speaker}:${s.paragraphs[0]!.text}` : s.paragraphs.map(p => p.text).join('/'))).toEqual(['골목이다.', '차유진:야, 왔어?', '나:네.', '재가 떨어졌다.'])
  })
})
