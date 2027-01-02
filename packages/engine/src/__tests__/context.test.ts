import { describe, expect, it } from 'vitest'
import { buildContext, buildSpokenSystem } from '../context'
import { character, event, npc, relationship, snapshot } from './fixtures'
import type { Memory } from '@miro/domain'
import { POLICY } from '@miro/config'

function memory(sessionId: string, content: string, importance = 0.9): Memory {
  return {
    id: content, sessionId, characterId: 'c1', type: 'user_fact', content,
    importance, persistence: 0.9, confidence: 0.9,
    tags: [], sourceMessageId: null, createdAt: new Date(),
  }
}

describe('context builder', () => {
  it('preserves authored identity and appearance without deriving personality from labels', () => {
    const s = snapshot()
    s.character.personality.userNickname = '선배'
    s.character.worldRole.socialPosition = '폐역의 관리자'
    s.character.appearance = { baseFace: { distinctive: '왼쪽 눈썹 흉터' }, hair: { color: '은색' },
      bodyProfile: { height: '178cm' }, styleTags: ['단정함'], expressionTendency: '잘 웃지 않음', outfitProfile: {} }
    const { system } = buildContext(s)
    for (const fact of ['국적 (작성된 사실): 영국', 'MBTI (작성자의 참고 설정): INTJ', '사용자를 부르는 호칭: 선배',
      '세계 안에서의 위치: 폐역의 관리자']) expect(system).toContain(fact)
    // 만들기에서 외형 칸이 빠졌다(소개 글을 따름) — 따로 저장된 외형 값은 싣지 않고, 소개·설정의 묘사를 따르라는 한 줄만 둔다.
    for (const gone of ['왼쪽 눈썹 흉터', '은색', '178cm']) expect(system).not.toContain(gone)
    expect(system).toContain('외형: 이 캐릭터의 외모·체형·옷차림은 위 소개와 설정에 적힌 묘사를 그대로 따릅니다')
    expect(system).toContain('국적·MBTI·외형으로 성격, 신념, 능력, 취향을 추정하지 않습니다')
    const noAppearance = buildContext(snapshot())
    expect(noAppearance.system).not.toContain('외형 설정 (관련 장면에서만 참고)')
  })

  // 10/27 경쟁 앱 이용자 불만에서 가져온 규칙: 제3자 난입·이유 없는 적대·초성/음슴체·호칭 혼동을 막는다.
  it('guards against third-party takeovers, unprovoked hostility, chat shorthand and wrong address terms', () => {
    const { system } = buildContext(snapshot())
    for (const rule of ['새 인물(지나가는 사람·엑스트라)은 장면에 꼭 필요할 때만', '이유 없는 적대는 하지 않습니다',
      '동갑에게 형·누나라고 하지 않는', '초성(ㅋㅋ·ㅇㅇ)·음슴체']) expect(system).toContain(rule)
  })

  // 10/2 자기 삶: 대화가 없던 동안 겪은 일은 캐릭터 본인의 경험으로 실린다 — 꺼낼지는 캐릭터가 정한다.
  it('carries what the character lived through while away, as its own experience', () => {
    const { prompt } = buildContext(snapshot({ life: ['2026-10-02 (목) 15:30 · 근무 · 오후 점검에서 사각지대를 찾았다.'] }))
    expect(prompt).toContain('## 대화가 없는 동안 캐릭터가 보낸 시간 (캐릭터 본인이 겪은 일 — 사용자는 아직 모른다)')
    expect(prompt).toContain('- 2026-10-02 (목) 15:30 · 근무 · 오후 점검에서 사각지대를 찾았다.')
    expect(buildContext(snapshot()).prompt).not.toContain('대화가 없는 동안')
  })

  // 10/2 성인 모드: 서버가 다시 판정한 방만 성인 기준 — 미성년자·실존 인물 금지는 그대로 남는다.
  it('switches the top safety rule only for adult-mode rooms', () => {
    const general = buildContext(snapshot()).system, adult = buildContext(snapshot({ adultMode: true })).system
    // 11/12 청소년 개방: 언베일이 꺼진 방은 '사용자가 청소년일 수 있다'를 전제로 성적 장면을 막는다.
    expect(general).toContain('언베일(성인 모드)이 꺼져 있고, 사용자는 청소년일 수 있습니다')
    expect(general).toContain('성적인 장면·성행위·노출')
    expect(general).not.toContain('성인 모드를 켰습니다')
    expect(adult).toContain('성인 모드를 켰습니다')
    expect(adult).not.toContain('사용자는 청소년일 수 있습니다')
    expect(adult).toMatch(/미성년자이거나 미성년자처럼 그려지는 인물\(.*\)의 성적 묘사, 실존 인물/)
    expect(adult).toContain('사용자가 멈추자거나 싫다고 하면 그 자리에서 멈추고')
    // 11/17 사용자(검열 최소화): 누가 먼저 이끄는지는 캐릭터 성격을 따른다.
    expect(adult).toContain('수줍거나 조심스러운 캐릭터는 사용자가 이끌 때 따라옵니다')
    expect(adult).toContain('미성년자나 학생 인물을 아예 등장시키지 마세요')
    expect(adult).toContain('사용자가 미성년자라고 말하거나 미성년자로 보이면 성적인 내용을 즉시 멈추세요')
    expect(adult).toMatch(/수위: (매우 )?노골적/)
  })

  it('does not attribute narrator or NPC messages to the character and keeps their source', () => {
    const { system, prompt } = buildContext(snapshot({ recentMessages: [
      { role: 'narrator', content: '그가 모르는 곳에 편지가 숨겨져 있다.', id: 'narration-1', kind: 'text', at: '2026-09-24T01:00:00Z', knowledgeScope: 'omniscient' },
      { role: 'npc', npcName: '서연', content: '문은 잠겼어요.', id: 'npc-1' },
      { role: 'character', kind: 'reality_message', content: '도착하면 알려 줘.' },
      { role: 'character', content: '안녕. MIXED_NARRATION', blocks: [
        { type: 'dialogue', speaker: '토마스', text: '안녕.' },
        { type: 'narrative', text: 'MIXED_NARRATION' },
      ] },
    ] }))
    expect(prompt).toContain('내레이터 (장면 서술 · 캐릭터 지식 아님): 그가 모르는 곳')
    expect(prompt).toContain('NPC (서연): 문은 잠겼어요.')
    expect(prompt).not.toContain('토마스: 그가 모르는 곳')
    expect(prompt).not.toContain('토마스: 문은 잠겼어요.')
    expect(prompt).toContain('"knowledgeScope":"omniscient"')
    expect(prompt).toContain('2026-09-24T01:00:00Z')
    expect(prompt).toContain('reality_message')
    expect(prompt).toContain('내레이터 (장면 서술 · 캐릭터 지식 아님): MIXED_NARRATION')
    expect(prompt).not.toContain('토마스: 안녕. MIXED_NARRATION')
    expect(system).toContain('직접 관찰하거나 전달받은 근거가 없는 비밀')
  })

  it('puts the starting scene and sample dialogue in the system prompt only when they exist', () => {
    const none = buildContext(snapshot())
    expect(none.system).not.toContain('## 첫 장면')
    expect(none.system).not.toContain('## 말투 예시')

    const s = snapshot()
    s.character.worldRole.startingContext = '검찰청 복도에서 처음 마주쳤다.'
    s.character.worldRole.sampleDialogue = [
      { role: 'narrator', text: '비 내리는 저녁.' },
      { role: 'user', text: '치킨게임할래?' },
      { role: 'character', text: '*서류를 넘기며* 왜 왔지.' },
    ]
    const some = buildContext(s)
    expect(some.system).toContain('## 첫 장면')
    expect(some.system).toContain('검찰청 복도에서 처음 마주쳤다.')
    expect(some.system).toContain('(서술) 비 내리는 저녁.')
    expect(some.system).toContain('유저: 치킨게임할래?')
    expect(some.system).toContain('토마스: *서류를 넘기며* 왜 왔지.')
    // 견본은 정체성(system)에만 — 매 턴 프롬프트에 되풀이하지 않는다
    expect(some.prompt).not.toContain('치킨게임할래?')
  })

  it('keeps character identity in the system prompt, not the turn prompt', () => {
    const c = buildContext(snapshot())
    expect(c.system).toContain('토마스')
    expect(c.system).toContain('거리를 둔다')
    // 성격을 매 턴 재정의하지 않는다
    expect(c.prompt).not.toContain('성격: 거리를 둔다')
  })

  it('carries current world state into the prompt', () => {
    const c = buildContext(snapshot({ world: { ...snapshot().world, currentLocation: '도쿄 호텔' } }))
    expect(c.prompt).toContain('도쿄 호텔')
  })

  it('forbids exposing relationship numbers to the user', () => {
    const c = buildContext(snapshot())
    expect(c.system).toMatch(/관계 수치를.*노출하지/)
    expect(c.prompt).toMatch(/절대 노출하지 말 것/)
  })

  it('translates relationship values into behavioural guidance', () => {
    const distant = buildContext(snapshot({ relationship: relationship({ emotionalDistance: 80 }) }))
    const close = buildContext(snapshot({ relationship: relationship({ emotionalDistance: 15 }) }))
    expect(distant.prompt).toMatch(/거리를 둡니다/)
    expect(close.prompt).toMatch(/편안하게/)
  })

  it('T4: an active event stays in context so it cannot silently vanish', () => {
    const c = buildContext(snapshot({ activeEvents: [event()] }))
    expect(c.prompt).toContain('진행 중인 사건')
    expect(c.prompt).toContain('왼팔 부상')
    expect(c.prompt).toMatch(/해결 전까지 사라지지 않음/)
  })

  it('lists recently resolved events so they are not immediately repeated', () => {
    const c = buildContext(snapshot({
      recentlyResolvedEvents: [event({ type: 'jealousy', status: 'resolved' })],
    }))
    expect(c.prompt).toMatch(/당분간 반복 금지/)
    expect(c.prompt).toContain('jealousy')
  })

  it('never leaks memories from another session', () => {
    const c = buildContext(snapshot({
      memories: [memory('s1', '사용자는 커피를 안 마신다'), memory('OTHER', '다른 세션 기억')],
    }))
    expect(c.prompt).toContain('커피')
    expect(c.prompt).not.toContain('다른 세션 기억')
  })

  it('trims history instead of sending the whole conversation', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      role: 'user' as const, content: `메시지${i}`,
    }))
    const c = buildContext(snapshot({ recentMessages: many }))
    expect(c.prompt).not.toContain('메시지0\n')
    expect(c.prompt).toContain('메시지39')
    expect(c.dropped.some((d) => d.startsWith('messages'))).toBe(true)
  })

  it('bounds npc knowledge in the prompt', () => {
    const c = buildContext(snapshot({ activeNpcs: [npc()] }))
    expect(c.prompt).toContain('이수현')
    expect(c.prompt).toMatch(/아는 정보로만 행동/)
  })

  it('allows natural short replies without forcing prose quotas', () => {
    const m = buildContext(snapshot({ userInput: '뭐해' }))
    const n = buildContext(snapshot({ userInput: '*창밖을 오래 바라보다가* 오늘은 왠지 네 생각이 많이 났어. 이유는 모르겠는데, 그냥 그랬어.' }))
    // 9/24 실측: 짧은 입력에 "한 줄씩" 규칙을 주면 답이 3블록·100자 안팎에 머물렀다. 길이는 입력이 아니라 장면이 정한다.
    expect(m.system).not.toMatch(/상황 한 줄, 속마음 한 줄/)
    for (const c of [m, n]) {
      expect(c.system).toMatch(/같은 말을 되풀이해 분량을 채우지 않습니다/)
      expect(c.system).not.toMatch(/블록 5~8개, 전체 500~900자/)
      expect(c.system).toMatch(/사용자 발화에 먼저 반응/)
      // 계약의 예시가 대사 한 블록이면 모델도 한 블록으로 답한다 — 장면의 박자를 보여 준다.
      expect(c.system).toContain('{"type":"narrative","speaker":null,"text":"scene"},{"type":"action","speaker":"토마스"')
    }
    // 사용자가 묘사를 섞어 쓰면 그 묘사를 일어난 일로 받으라는 줄이 붙는다.
    expect(n.system).toContain('지금 사용자는 묘사를 섞어 쓰고 있습니다')
    expect(m.system).not.toContain('지금 사용자는 묘사를 섞어 쓰고 있습니다')
    for (const c of [m, n]) expect(c.system).toMatch(/thought 블록은 이 캐릭터가 속으로 삼킨 혼잣말/)
    // A reality character's chat is the in-person scene; its messages and calls live in the Reality layer.
    const met = buildContext(snapshot({ userInput: '뭐해', experienceType: 'reality' }))
    expect(met.system).toMatch(/직접 만나 같은 공간에 있는 장면/)
    expect(met.promptVersion).toBe('dialogue:v1+scene-beats+in-person+voice-conversation-v3')
    expect(m.system).not.toMatch(/직접 만나 같은 공간/)
    // A call is the reality layer: spoken words only, no narration or inner voice.
    expect(buildContext(snapshot({ userInput: '뭐해', mode: 'voice_call' })).system).not.toMatch(/thought 블록/)
  })

  it('lets a tense scene run longer, more so for ECHO', () => {
    const tense = { userInput: '응', activeEvents: [event()] }
    // 분량 숫자는 정책이 자주 바뀐다 — 숫자가 아니라 '긴 대화가 더 길다'를 본다.
    const cap = (system: string) => Number(/전체 (\d+)자까지/.exec(system)?.[1])
    const base = buildContext(snapshot(tense)).system, long = buildContext(snapshot(tense), 1, false, 'long').system
    expect(cap(base)).toBeGreaterThan(0)
    expect(cap(long)).toBeGreaterThan(cap(base))
    expect(long).toMatch(/긴 대화는 한 응답을 \d+~\d+자로/)
  })

  it('keeps the agency renderer on the measured brief directive', () => {
    // 자율성 엔진의 검증기는 모든 서술에 근거를 요구한다 — 근거 없는 긴 장면 지시를 주지 않는다.
    const c = buildContext(snapshot({ userInput: '뭐해' }), 1, false, 'brief')
    expect(c.system).toContain('속마음과 몸짓을 자리 채우기로 붙이지 않습니다')
    expect(c.system).not.toMatch(/상황 한 줄, 속마음 한 줄/)
    expect(c.system).not.toMatch(/500~900자/)
    expect(c.system).toContain('{"type":"dialogue","speaker":"character name","text":"response"}')
    expect(c.promptVersion).toBe('dialogue:v1+scene-thought+voice-conversation-v3')
  })

  it('puts a character name with $ into the contract literally', () => {
    const c = buildContext(snapshot({ character: { ...snapshot().character, identity: { ...snapshot().character.identity, name: "Neo$'" } } }))
    expect(c.system).toContain(`"speaker":"Neo$'","text":"gesture"`)
  })

  it('shows past inner voice as unspoken, not as something the user heard', () => {
    const c = buildContext(snapshot({ recentMessages: [{ role: 'character', content: '응.',
      blocks: [{ type: 'thought', speaker: '토마스', text: '사실 기다렸다.' }, { type: 'dialogue', speaker: '토마스', text: '응.' }] }] }))
    expect(c.prompt).toContain('속마음 (토마스, 소리 내어 말하지 않음): 사실 기다렸다.')
  })

  it('weights the scene when an event or emotion is active', () => {
    const c = buildContext(snapshot({ userInput: '응', activeEvents: [event()] }))
    expect(c.system).toMatch(/지금은 감정이나 사건이 걸린 장면입니다/)
    expect(buildContext(snapshot({ userInput: '응' })).system).not.toMatch(/지금은 감정이나 사건이 걸린 장면입니다/)
  })

  it('forbids acting on the user\'s behalf', () => {
    expect(buildContext(snapshot()).system).toMatch(/사용자의 행동을 대신 정하지 않습니다/)
  })

  it('lets user choices shape the authored story', () => {
    expect(buildContext(snapshot()).system).toContain('사용자의 선택이 결과를 바꾸게')
  })

  it('reports an approximate token size', () => {
    expect(buildContext(snapshot()).approxTokens).toBeGreaterThan(0)
  })

  it('personality differences reach the model', () => {
    const jealous = buildContext(snapshot({ character: character({ jealousy: 95 }) }))
    const calm = buildContext(snapshot({ character: character({ jealousy: 5 }) }))
    // 수치는 숫자 그대로가 아니라 성향 문장으로 실린다.
    expect(jealous.system).toContain('다른 사람에게 기대면 신경이 곤두선다')
    expect(calm.system).toContain('질투를 거의 하지 않는다')
    expect(jealous.system).not.toContain('질투를 거의 하지 않는다')
  })
})

describe('call mode context', () => {
  it('switches the style rules to call rules and keeps world/relationship state', () => {
    const c = buildContext(snapshot({ mode: 'voice_call' }))
    expect(c.system).toMatch(/전화 통화 중/)
    expect(c.system).not.toMatch(/출력 스타일/)
    expect(c.prompt).toContain('런던 구시가지')
    expect(c.prompt).toMatch(/절대 노출하지 말 것/)
  })

  /** ECHO 는 같은 모델에 맥락을 더 넣는다. */
  it('an ECHO turn carries more of the conversation than a MIRO turn', () => {
    const recentMessages = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'character' as const : 'user' as const, content: `대화 ${i}` }))
    const memories = Array.from({ length: 20 }, (_, i) => memory('s1', `기억 ${i}`, 0.9))
    const s = snapshot({ recentMessages, memories })

    const miro = buildContext(s, 1)
    const echo = buildContext(s, 2)
    const kept = (c: { prompt: string }) => recentMessages.filter(m => c.prompt.includes(m.content)).length
    expect(kept(echo)).toBeGreaterThan(kept(miro))
    expect(echo.approxTokens).toBeGreaterThan(miro.approxTokens)
  })

  it('1/1 설정이 꽉 찬 작품에 아주 긴 인트로·답이 있어도 턴을 거절하지 않고, 남은 메시지의 끝부분은 남긴다', () => {
    const base = snapshot()
    const s = snapshot({
      character: { ...base.character, personality: { ...base.character.personality, personality: '소'.repeat(10_000), secret: '비'.repeat(10_000) },
        worldRole: { ...base.character.worldRole, rules: '규'.repeat(5_000) } },
      worldSetting: '세'.repeat(4_000),
      recentMessages: [{ role: 'narrator' as const, content: `${'가'.repeat(49_990)}문이열렸다` }, { role: 'user' as const, content: '안녕' }],
    })
    for (const cache of [false, true]) {
      const c = buildContext(s, 1, false, 'scene', cache)
      expect(c.approxTokens).toBeLessThanOrEqual(POLICY.context.maxTokens)
      expect((c.history ?? []).join('') + c.prompt).toContain('문이열렸다')
    }
  })

  it('1/1 모든 칸을 끝까지 채운 작품도 예산 안에서 답하고, 물어본 내용이 적힌 문단이 실린다', () => {
    const base = snapshot(), filler = (n: number) => '거리는 조용했고 바람이 불었다.\n\n'.repeat(Math.ceil(n / 18)).slice(0, n)
    const s = snapshot({
      character: { ...base.character, personality: { ...base.character.personality, personality: '소'.repeat(10_000), secret: filler(119_000) + '\n\n회중시계는 자정마다 멈춘다.' },
        worldRole: { ...base.character.worldRole, rules: '규'.repeat(5_000), loreLimit: 20, lore: Array.from({ length: 500 }, () => ({ keywords: [], content: '설'.repeat(2_000) })) } },
      worldSetting: filler(119_000) + '\n\n회중시계 공방은 항구에 있다.',
      recentMessages: Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'character' as const : 'user' as const, content: `${i}번 말 ${'가'.repeat(900)}` })),
      userInput: '그 회중시계 좀 보여줘',
    })
    for (const cache of [false, true]) {
      const c = buildContext(s, 1, false, 'scene', cache), all = c.system + (c.history ?? []).join('') + c.prompt
      expect(c.approxTokens).toBeLessThanOrEqual(POLICY.context.maxTokens)
      expect(all).toContain('회중시계는 자정마다 멈춘다.')
      expect(all).toContain('회중시계 공방은 항구에 있다.')
      expect(all).toContain('11번 말')
      // 설정이 아무리 길어도 최근 대화가 먼저다
// 설정이 아무리 길어도 최근 대화 4개는 남는다
      expect(all).toContain('8번 말')
    }
    // 소개·규칙이 보통 길이인 작품은 다른 칸을 끝까지 채워도 최근 대화가 줄지 않는다
    const usual = { ...s, character: { ...s.character, personality: { ...s.character.personality, personality: '소'.repeat(1_000) },
      worldRole: { ...s.character.worldRole, rules: '규'.repeat(1_000), loreLimit: 6 } } }
    expect(buildContext(usual, 1, false, 'scene', true).prompt + buildContext(usual, 1, false, 'scene', true).history!.join('')).toContain('0번 말')
  })

  it('1/2 비밀설정이 아주 길어도 지시문이 가리키는 [이야기 흐름]·[결말 갈래]는 캐시되는 앞부분에 늘 실린다', () => {
    const base = snapshot(), filler = '거리는 조용했고 바람이 불었다.\n\n'.repeat(1500)
    const secret = `[상세 설정]\n서연은 차갑다.\n\n${filler}[이야기 흐름 — 유저가 머뭇거릴 때 쓰는 재료]\n1) 옥상에서 마주친다.\n\n[주변 인물]\n${filler}[결말 갈래]\n- 별을 뒤집는다: 함께 떠난다.\n\n[결말 이후 일상]\n${filler}`
    const c = buildContext(snapshot({ character: { ...base.character, personality: { ...base.character.personality, secret } }, userInput: '안녕' }), 1, false, 'scene', true)
    const cached = c.system.slice(0, c.cachePrefix)
    expect(secret.length).toBeGreaterThan(60_000)
    expect(cached).toContain('결말 표식')
    expect(cached).toContain('1) 옥상에서 마주친다.')
    expect(cached).toContain('- 별을 뒤집는다: 함께 떠난다.')
    expect(c.approxTokens).toBeLessThanOrEqual(POLICY.context.maxTokens)
    // 1/2 핵심 요약이 있으면 글 앞쪽 대신 요약이 캐시되는 앞부분에 실리고, 엔진 구획은 그대로 실린다
    const withDigest = buildContext(snapshot({ character: { ...base.character, personality: { ...base.character.personality, secret, secretDigest: '- 서연은 복숭아를 못 먹는다.' } }, userInput: '안녕' }), 1, false, 'scene', true)
    const head = withDigest.system.slice(0, withDigest.cachePrefix)
    expect(head).toContain('- 서연은 복숭아를 못 먹는다.')
    expect(head).toContain('- 별을 뒤집는다: 함께 떠난다.')
    expect(head).not.toContain('서연은 차갑다.')
    expect(withDigest.approxTokens).toBeLessThan(c.approxTokens)
  })

  it('a larger ECHO context still respects the token budget', () => {
    // 예산을 넘길 만큼 긴 대화에서도 단계적 축소가 그대로 동작한다.
    const recentMessages = Array.from({ length: 200 }, (_, i) => ({ role: 'user' as const, content: `아주 긴 대화 내용입니다 ${i} `.repeat(20) }))
    const echo = buildContext(snapshot({ recentMessages }), 4)
    expect(echo.approxTokens).toBeLessThanOrEqual(POLICY.context.maxTokens)
    expect(echo.dropped.join(',')).toContain('messages')
  })


  // 실시간 음성은 소리로 나간다 — JSON 계약·상태 변화 제안이 실리면 모델이 그 형식을 말하려 한다.
  // 대신 턴마다 프롬프트를 받지 않으므로 최근 대화·장소가 지시문 안에 있어야 한다.
  it('the spoken system carries the scene and recent talk, never the JSON contract', () => {
    const s = snapshot({ recentMessages: [{ id: 'm1', role: 'user', content: '내일 공방에 다시 올게요', at: new Date().toISOString(), knowledgeScope: 'participant' }] })
    const spoken = buildSpokenSystem(s)
    expect(spoken).toContain('내일 공방에 다시 올게요')
    expect(spoken).toContain(s.world.currentLocation)
    expect(spoken).toContain(s.character.identity.name)
    for (const leak of ['JSON', 'relationshipDelta', 'eventUpdates', 'Block type']) expect(spoken).not.toContain(leak)
    expect(buildContext(s).system).toContain('JSON')
  })
})

describe('messenger mode', () => {
  it('replaces the in-person scene directive with messenger rules and marks the prompt version', () => {
    const s = snapshot({ experienceType: 'reality', mode: 'messenger' })
    const built = buildContext(s)
    expect(built.system).toContain('메신저(문자) 대화')
    expect(built.system).not.toContain('직접 만나 같은 공간에 있는 장면')
    expect(built.promptVersion).toContain('+messenger')
    expect(built.promptVersion).not.toContain('+in-person')
    // 문자는 상태 변화 제안(JSON 계약)을 그대로 쓴다 — 통화처럼 소리로 나가는 것이 아니다.
    expect(built.system).toContain('반드시 지정된 JSON 스키마')
    // 문자는 대사만 오간다 — 장면 박자 예시와 분량 규칙을 싣지 않는다.
    expect(built.system).not.toContain('"type":"narrative"')
    expect(built.system).not.toMatch(/500~900자/)
  })
})

describe('real clock', () => {
  it('tells the character the user-local time and that the world day follows it', () => {
    const { prompt } = buildContext(snapshot({ clock: { iso: '2026-09-26T14:10:00Z', timeZone: 'Asia/Seoul', label: '2026-09-26 (토) 23:10', weekday: 6, hour: 23, minute: 10, period: '밤' } }))
    expect(prompt).toContain('현실 시각(사용자 기준, Asia/Seoul): 2026-09-26 (토) 23:10 · 밤')
    expect(buildContext(snapshot()).prompt).not.toContain('현실 시각')
  })
})


describe('초반 스토리 안내', () => {
  it('uses the authored starting situation and user concept, and stops at a meaningful choice', () => {
    const s = snapshot({ turnCount: 0, userInput: '안녕' })
    s.character.worldRole.startingContext = '봉인된 기록실에 함께 남았다.'
    const { system } = buildContext(s)
    expect(system).toContain('작성된 첫 장면과 유저 페르소나를 따라')
    expect(system).toContain('작은 행동이나 확인할 사실을 자기 말투로 하나 제안')
    expect(system).toContain('선택지를 메뉴처럼 나열하지 않는다')
    expect(buildContext({ ...s, mode: 'messenger' }).system).not.toContain('첫 5턴:')
    expect(buildContext({ ...s, turnCount: 5 }).system).not.toContain('첫 5턴:')
  })
})


describe('유저 중심 장면 시점', () => {
  // 11/11: 장면 답(scene·long)은 3인칭 과거형 소설체, 짧은 답(brief)만 사용자 1인칭 시점(USER_VIEWPOINT)이다.
  it.each(['scene', 'long'] as const)('writes %s scenes as third-person past-tense prose without deciding for the user', style => {
    const system = buildContext(snapshot({ userInput: '누구세요?' }), 1, false, style).system
    expect(system).toContain('3인칭 소설체 과거형으로 씁니다')
    expect(system).toContain("서술에서 '나'·'당신'으로 부르지 않습니다")
    expect(system).toContain('사용자의 행동을 대신 정하지 않습니다')
    expect(system).not.toContain('limited first-person POV')
  })
  it('anchors brief replies in the user perspective without inventing reactions', () => {
    const system = buildContext(snapshot({ userInput: '누구세요?' }), 1, false, 'brief').system
    expect(system).toContain('limited first-person POV')
    expect(system).toContain("never uses '당신'")
    expect(system).toContain('sound, distance and visible actions addressed to them')
    expect(system).toContain('Never invent user actions, thoughts, feelings or bodily reactions')
    expect(system).not.toContain('3인칭 소설체 과거형으로 씁니다')
  })
  it('keeps messages and spoken calls in their own format', () => {
    for (const mode of ['messenger', 'voice_call', 'video_call'] as const) expect(buildContext(snapshot({ mode })).system).not.toContain('limited first-person POV')
  })
})


it('preserves remote authored openings instead of teleporting characters into the same room', () => {
  for (const style of ['scene', 'brief'] as const) {
    const s = snapshot({ experienceType: 'reality' })
    s.character.worldRole.startingContext = '당신 방의 라디오에서 캐릭터가 보낸 사연을 읽는다.'
    const system = buildContext(s, 1, false, style).system
    expect(system).toContain('고른 도입부가 방송·원격 연락이면 그 거리와 매체를 유지')
    expect(system).toContain('만나기로 했다는 이유만으로 이동·대면을 확정하지 않습니다')
    expect(system).not.toContain('첫 장면이 연락으로 시작했더라도 여기서는 만나서')
  }
})
