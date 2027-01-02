import { LOOK_RESET, LOOK_TAG, readLiteral, SCENE_TAG, type RoomCall, type RoomScreen, type StageAct, type StageSet, type UiProp, type UiWhen } from '@miro/domain'
import { msg } from '@/lib/i18n'

/**
 * 1/2 사용자: 만들면서 디자인을 시험할 때는 미리 넣어 둔 내용이 들어가게 — AI 를 부르지 않는 예시 대화 네 장면.
 * 장면마다 숫자 값(체력…)과 모습이 달라져 조건·배경·창이 바뀌는 것까지 볼 수 있다.
 */
export type SampleScene = { /** 올린 상황 사진이 없을 때 보여 줄 데모 사진 — 미로가 만든 그림 */ photo: string; user: string; marker: string; narration: string; dialogue: string; thought: string; action: string; status: string; /** 숫자 값에 곱하는 비율 */ level: number; gauge: number }
export const SAMPLE_SCENES: readonly SampleScene[] = [
  { photo: '/quiz/q12.jpg', user: '', marker: msg('첫째 날, 비 오는 저녁'), narration: msg('거실 스탠드만 켜져 있었다. 그녀는 소파에 앉아 쿠션을 끌어안고 있었다.'), dialogue: msg('늦었네. 기다리고 있었어.'), thought: msg('왜 이제야 온 걸까.'), action: msg('눈가를 닦고 자리를 비켜 준다.'), status: msg('장소: 거실\n시간: 밤 11시'), level: 1, gauge: 60 },
  { photo: '/quiz/q7.jpg', user: msg('미안, 길이 막혔어. *젖은 외투를 벗는다*'), marker: '', narration: msg('달력의 빨간 하트를 가리키던 손이 멈췄다. 그녀가 팔짱을 꼈다.'), dialogue: msg('오늘이 무슨 날인지 정말 몰라?'), thought: msg('설마 잊은 건 아니겠지.'), action: msg('볼을 부풀리고 고개를 돌린다.'), status: msg('장소: 방 안\n시간: 밤 11시 20분'), level: .2, gauge: 45 },
  { photo: '/quiz/q1.jpg', user: msg('잠깐만, 지금 나가자. *손을 잡고 현관을 나선다*'), marker: msg('그날 밤, 역 승강장'), narration: msg('막차를 기다리는 사람들 사이에서 그녀가 휴대폰을 내려다보았다.'), dialogue: msg('이 시간에 어디 가는 건데?'), thought: msg('조금 기대해도 되는 걸까.'), action: msg('열차가 들어오는 쪽을 힐끗 본다.'), status: msg('장소: 역 승강장\n시간: 밤 12시'), level: .45, gauge: 70 },
  { photo: '/quiz/q2.jpg', user: msg('도착하면 알려 줄게. *표 두 장을 꺼낸다*'), marker: msg('다음 날 아침'), narration: msg('햇살이 쏟아지는 거리 한가운데서 그녀가 휴대폰을 내밀었다.'), dialogue: msg('사진 찍자. 오늘은 안 잊게.'), thought: msg('이대로 시간이 멈추면 좋겠어.'), action: msg('처음으로 소리 내어 웃는다.'), status: msg('장소: 바닷가 마을\n시간: 아침 9시'), level: .8, gauge: 90 },
]
/** n번째 장면 — 끝까지 가면 인트로를 빼고 다시 돈다. */
export const sceneAt = (n: number) => (n < SAMPLE_SCENES.length ? n : 1 + ((n - 1) % (SAMPLE_SCENES.length - 1)))

/** 코드에 적힌 기본값에 비율을 곱한 값 — 글자·목록은 싣지 않아 화면의 기본값이 그대로 나온다(이름만 작품 이름으로). */
function sampleProps(props: readonly UiProp[], level: number, name: string): Record<string, unknown> {
  return Object.fromEntries(props.flatMap((p): Array<[string, unknown]> => {
    if (p.name === 'name' && p.type === 'string') return [[p.name, name]]
    const value = p.type === 'number' ? readLiteral(p.def, 0)?.value : undefined
    return typeof value === 'number' && !/^max/i.test(p.name) ? [[p.name, Number.isInteger(value) ? Math.round(value * level) : Number((value * level).toFixed(2))]] : []
  }))
}
export type SampleTag = { tag: string; props: UiProp[]; when: UiWhen; keywords: string[] }
/**
 * 이 장면에서 AI 가 불렀을 법한 화면과 모습. 상태창 같은 답 안의 화면은 늘, 배경은 처음 두 장면(그 뒤엔 숫자를 0으로 해 걷는다),
 * 떠 있는 창은 가운데 두 장면, 키워드 화면은 유저가 그 말을 했을 때. AI 모습은 셋째 장면에 첫 번째, 둘째 장면에 두 번째, 아침에 기본으로.
 */
export function sampleCalls(scene: number, said: string, name: string, tags: readonly SampleTag[], screens: readonly RoomScreen[], aiLooks: readonly string[]): RoomCall[] {
  const { level } = SAMPLE_SCENES[scene]!, look = scene === 3 ? (aiLooks.length ? LOOK_RESET : undefined) : scene === 2 ? aiLooks[0] : scene === 1 ? aiLooks[1] : undefined
  return [
    ...(look ? [{ tag: LOOK_TAG, props: { name: look } }] : []),
    ...tags.flatMap((x): RoomCall[] => {
      const place = screens.find(s => s.tag === x.tag)?.place ?? 'reply'
      if (x.when === 'keyword' ? !x.keywords.some(k => k.trim() && said.toLowerCase().includes(k.trim().toLowerCase())) : x.when !== 'always') return []
      if (x.when === 'always' && place === 'float' && scene !== 1 && scene !== 2) return []
      return [{ tag: x.tag, props: sampleProps(x.props, place === 'background' ? (scene < 2 ? 1 : 0) : level, name) }]
    }),
  ]
}
/** 이 장면에서 말하는 사람과 장소 — 올린 그림을 차례로 돌려 가며 보여 준다. 처음 두 장면은 같은 곳이라 두 사람이 함께 선다. */
export function sampleStage(scene: number, set: StageSet, name: string): { who: string; acts: StageAct[] } {
  const people = [...new Set(set.cast.map(c => c.who))], who = people[[0, 1, 0, 1][scene]! % Math.max(1, people.length)], moods = set.cast.filter(c => c.who === who), place = set.places[[0, 0, 1, 2][scene]! % Math.max(1, set.places.length)]
  const call = (props: Record<string, string>): StageAct => ({ call: { tag: SCENE_TAG, props } })
  return { who: who ?? name, acts: [...(place ? [call({ place: place.name })] : []), ...(who ? [call({ who, mood: moods[scene % moods.length]!.mood }), { say: who }] : [])] }
}
