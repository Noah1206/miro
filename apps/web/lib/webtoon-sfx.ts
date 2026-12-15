/**
 * 12/15 웹툰 보기 — 대사·서술 글을 풍선·상자 크기로 끊고, 효과음·신음을 찾아 종류를 붙인다.
 * 1) AI 가 블록에 적은 sfx 칸(새 답부터) → 2) 없으면 글자 꼴로 추정(예전 대화).
 * 추정은 낱말 목록이 아니라 '소리 음절'로 한다 — 판타지마다 새 의성어가 나와도(콰과광·쿠구궁·파아앗) 음절이 모두 소리 음절이면 효과음,
 * 종류는 첫 음절로 정한다. ponytail: 첫 음절 규칙이라 섞인 소리(쾅챙)는 앞소리 종류로 — 빗나가면 AI 칸이 바로잡는다.
 */
import type { SfxKind } from '@miro/engine'

const FIRST: Record<string, SfxKind> = {}
const add = (kind: SfxKind, syllables: string) => { for (const s of syllables) FIRST[s] = kind }
add('impact', '쾅콰광꽝꽈과쿵쿠궁꿍구둥두드득펑퍽빡뻑탕텅쿤퉁탁딱똑툭톡쿡뚝우')
add('slash', '챙창칭깡캉쨍쩡촤좌촥샥삭서')
add('motion', '슥스쉭슉쓱휙휘슈훅획휭')
add('magic', '파팟번지징위치칙직빠밧반츠즈')
// 12/16 사용자: 19 소리(찌걱·츄릅·쮸읍·낼름·꿀럭·뷰릇·팡팡·질컥·푸슉 등)도 — 몸 소리 첫 음절.
add('body', '철찰척짝츄츕쪽쪼할쭙쯥질꿀꺽흡쮸찌찔쯔쭈낼뷰퓨쀼푸쑤팡찹첩찍')
/** 소리 음절 — 첫 음절 말고 뒤에 오는 음절(늘임·받침 꼴)까지. */
const SOUND = new Set([...Object.keys(FIRST), ...'아앙앗어엉으윽응익잉웅욱옥르릉걱썩싹쩍짝각칵락릭직각덕둑뚝쿵궁광왕릅읍름럭렁컥릇슉팍꺽즙퍽쿨큭븃릉'])
/** 신음 음절. */
const MOAN = new Set([...'하흐아앗읏응으앙핫힉히흣흑헉학읍흥웃우윽꺄꺅잉후끄잇익오옷'])
/** 신음이라고 볼 만한 음절이 하나는 있어야 한다 — '아앗!'(놀람)·'헉'(놀람)은 빼고. */
const MOAN_MARK = /[하흐읏흣앙핫]/
/** 웃음(하하·흐흐흐·히히·후후)은 신음이 아니다. */
const LAUGH = /^(하|흐|히|후|호)\1+$/

const hangul = (s: string) => s.replace(/[^가-힣]/g, '')

/** 이 문장이 효과음이면 종류(소리 음절로만 된 1~10자 — '찌걱찌걱찌걱' 같은 반복도). */
export function soundKind(sentence: string): SfxKind | null {
  const core = hangul(sentence)
  if (!core || core.length > 10 || ![...core].every(c => SOUND.has(c))) return null
  return FIRST[core[0]!] ?? null
}

/** 이 문장이 신음이면 'moan' — 신음 음절로만 된 2~8자(하읏·흐윽·아앙), 한 자는 ♡·~ 가 붙을 때만('응.'·'아.' 는 대답이다). */
export function moanKind(sentence: string): 'moan' | null {
  const core = hangul(sentence)
  if (!core || core.length > 8 || LAUGH.test(core) || ![...core].every(c => MOAN.has(c))) return null
  if (core.length === 1) return /[♡♥~]/.test(sentence) && /[하흐읏흣앙핫앗]/.test(core) ? 'moan' : null
  return MOAN_MARK.test(core) ? 'moan' : null
}

/** 문장 단위로 끊는다(♡ 도 끝맺음 — '하앙♡ 좋아' 는 두 문장). '….' 같은 문장부호만 있는 줄도 남긴다. */
function sentences(line: string): string[] {
  return (line.match(/[^.!?…~♡♥]+[.!?…~♡♥]*["”’)]*|[.!?…~♡♥]+["”’)]*/g) ?? []).map(x => x.trim()).filter(Boolean)
}

export type Piece = { text: string; sfx?: SfxKind }
export type Tagged = Array<{ text: string; kind: SfxKind }>

/**
 * 글을 조각으로 — 보통 문장은 max 글자까지 이어 붙이고, 효과음·신음 문장은 따로 뺀다.
 * mode 'narr'(서술·행동): 효과음 먼저, 신음도. 'speech'(대사·속마음): 신음 먼저, 효과음도.
 * AI 가 적은 소리가 문장 맨 앞이면 떼어 내고, 서술 문장 가운데 있으면 그 문장 앞에 따로 둔다(글은 그대로).
 */
export function pieces(text: string, max: number, mode: 'narr' | 'speech', tagged: Tagged = []): Piece[] {
  const out: Piece[] = []
  const shown = new Set<string>()
  const push = (s: string) => {
    const last = out[out.length - 1]
    if (last && !last.sfx && last.text.length + s.length + 1 <= max) last.text = `${last.text} ${s}`
    else out.push({ text: s })
  }
  const sound = (s: string, kind: SfxKind) => { out.push({ text: s, sfx: kind }); shown.add(hangul(s)) }
  for (const line of text.split('\n')) {
    for (let s of sentences(line)) {
      const core = hangul(s)
      const hit = tagged.find(x => hangul(x.text) === core && core)
      const guess = mode === 'narr' ? soundKind(s) ?? moanKind(s) : moanKind(s) ?? soundKind(s)
      if (hit || guess) { sound(s, hit?.kind ?? guess!); continue }
      for (const x of tagged) {
        const k = hangul(x.text)
        if (!k || shown.has(k) || !core.includes(k)) continue
        if (s.startsWith(x.text)) { sound(x.text, x.kind); s = s.slice(x.text.length).replace(/^[\s,]+/, '') }
        else if (mode === 'narr') sound(x.text, x.kind)
      }
      if (s) push(s)
    }
  }
  return out
}

if (process.argv[1]?.endsWith('webtoon-sfx.ts')) {
  const assert = (ok: boolean, what: string) => { if (!ok) throw new Error(what) }
  const kinds = (t: string, mode: 'narr' | 'speech' = 'narr', tagged?: Tagged) => pieces(t, 40, mode, tagged).map(p => p.sfx ?? '-').join(' ')
  assert(soundKind('콰과광!') === 'impact' && soundKind('쿠구궁—') === 'impact', 'impact')
  assert(soundKind('서걱.') === 'slash' && soundKind('챙!') === 'slash', 'slash')
  assert(soundKind('파아앗!') === 'magic' && soundKind('지잉…') === 'magic', 'magic')
  assert(soundKind('휘익—') === 'motion' && soundKind('철썩.') === 'body', 'motion/body')
  assert(soundKind('그래.') === null && soundKind('문이 열렸다.') === null, 'not sound')
  assert(moanKind('하읏…') === 'moan' && moanKind('흐윽, 아앙') === 'moan' && moanKind('앗♡') === 'moan', 'moan')
  assert(moanKind('응.') === null && moanKind('아.') === null && moanKind('응응') === null, 'answers are not moans')
  assert(moanKind('하하.') === null && moanKind('흐흐흐') === null && moanKind('아앗!') === null && moanKind('헉!') === null, 'laugh/surprise are not moans')
  assert(moanKind('하앙♡') === 'moan' && moanKind('흐으읏…') === 'moan' && moanKind('응읏, 하앗') === 'moan' && moanKind('후우, 하아…') === 'moan', 'more moans')
  for (const s of ['찌걱찌걱.', '찌걱, 찌걱—', '츄릅.', '쮸읍…', '낼름.', '꿀럭꿀럭', '뷰릇—', '팡팡팡!', '질컥.', '푸슉.', '쪼옥.', '할짝.', '철퍽, 철퍽.', '찔꺽.'])
    assert(soundKind(s) === 'body', `body ${s}`)
  assert(kinds('콰광! 문이 부서졌다. 먼지가 일었다.') === 'impact -', 'narr split')
  assert(kinds('하읏… 거기는 안 돼.', 'speech') === 'moan -', 'speech moan')
  assert(kinds('그 순간 쩌정 하는 소리가 울렸다.', 'narr', [{ text: '쩌정', kind: 'slash' }]) === 'slash -', 'tagged inline')
  assert(pieces('…집에 안 가?', 40, 'speech').length === 1 && pieces('….', 40, 'speech')[0]!.text === '….', 'punctuation kept')
  console.log('webtoon-sfx ok')
}
