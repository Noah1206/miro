import { LOOK_RESET, LOOK_TAG, readLiteral, type RoomCall, type RoomScreen, type UiProp, type UiWhen } from '@miro/domain'
import { msg } from '@/lib/i18n'

/**
 * 1/2 사용자: 만들면서 디자인을 시험할 때는 미리 넣어 둔 내용이 들어가게 — AI 를 부르지 않는 예시 대화 네 장면.
 * 장면마다 숫자 값(체력…)과 모습이 달라져 조건·배경·창이 바뀌는 것까지 볼 수 있다.
 */
export type SampleScene = { user: string; marker: string; narration: string; dialogue: string; thought: string; action: string; status: string; /** 숫자 값에 곱하는 비율 */ level: number; gauge: number }
export const SAMPLE_SCENES: readonly SampleScene[] = [
  { user: '', marker: msg('첫째 날, 비 오는 저녁'), narration: msg('낡은 저택의 문이 열리고, 빗소리가 복도까지 밀려들었다. 촛불이 한 번 크게 흔들렸다.'), dialogue: msg('늦었네. 기다리고 있었어.'), thought: msg('왜 이제야 온 걸까.'), action: msg('젖은 머리카락을 쓸어 넘기며 자리에서 일어선다.'), status: msg('장소: 오래된 저택\n시간: 밤 11시'), level: 1, gauge: 60 },
  { user: msg('미안, 길이 막혔어. *젖은 외투를 벗는다*'), marker: '', narration: msg('창문이 깨지며 날카로운 것이 어깨를 스쳤다. 붉은 얼룩이 소매를 타고 번졌다.'), dialogue: msg('괜찮아. 이 정도는… 아직 움직일 수 있어.'), thought: msg('들키면 안 돼. 손이 떨리는걸.'), action: msg('벽을 짚고 천천히 숨을 고른다.'), status: msg('장소: 2층 복도\n시간: 밤 11시 20분'), level: .2, gauge: 45 },
  { user: msg('내 뒤에 있어. *손을 잡고 뒷문으로 달린다*'), marker: msg('그날 밤, 숲속'), narration: msg('비가 그치고 해가 완전히 졌다. 숲은 캄캄했고, 두 사람의 숨소리만 들렸다.'), dialogue: msg('여기까지 오면 못 찾을 거야. 조금만 쉬자.'), thought: msg('이 손, 놓고 싶지 않아.'), action: msg('나무에 등을 기대고 하늘을 올려다본다.'), status: msg('장소: 숲속\n시간: 새벽 1시'), level: .45, gauge: 70 },
  { user: msg('이제 괜찮아. *어깨에 외투를 덮어 준다*'), marker: msg('다음 날 아침'), narration: msg('아침 햇살이 나뭇잎 사이로 쏟아졌다. 길 끝에 마을 지붕이 보였다.'), dialogue: msg('살았다… 네 덕분이야.'), thought: msg('이대로 시간이 멈추면 좋겠어.'), action: msg('처음으로 소리 내어 웃는다.'), status: msg('장소: 마을 어귀\n시간: 아침 7시'), level: .8, gauge: 90 },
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
