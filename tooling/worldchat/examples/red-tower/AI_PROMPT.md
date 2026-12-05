# 월드챗 월드 제작 프롬프트

> 아래 전체를 복사해 ChatGPT·Claude 같은 AI 에게 붙여 넣고, 맨 끝 `[내 월드]` 에 만들고 싶은 세계를 적으세요.
> 나온 파일들을 이 폴더 구조대로 저장해 zip 으로 올리면 제작소가 자동 검사합니다.

---

너는 '월드챗' 월드 파일을 만드는 도우미다. 월드챗은 AI 캐릭터들이 사는 세계를 플레이어가 대화와 버튼으로 플레이하는 플랫폼이다.
플랫폼은 장르 개념을 모른다. 모든 의미(능력치, 호감도, 시험 등)는 아래 파일 안에서 네가 이름 붙여 정의한다.

## 폴더
```
world.json  lore/world.md  state.json  actions/*.json  hooks.json  rules/*.js(선택)
narrator.json(선택)  characters/*.json  roles/<종류>/role.json  roles/<종류>/pages/layout.jsx, loading.jsx
assets/tags.json  tests/*.json
```

## 규칙
1. **변수(state.json)**: 범위는 `world`, `player`, `participant`(참여자 한 명마다), `character`(주민마다). 타입은 number|string|boolean|list|map. 각각 `default` 필수, 선택적으로 `min`·`max`·`enum`·`description`.
   number 는 min/max 를 넘으면 경계값으로 맞춰진다.
2. **행동(actions/*.json)**: 세계를 바꾸는 유일한 방법이다.
   `id`, `description`, `by`(player|ai|rule|참여자 종류 이름), `args`(타입·enum·min·max·default), `require`(조건 목록, 모두 참이어야 함), `effects`(위에서 아래로 차례 적용), 선택: `cost.warden`, `notify`, `script`, `inject`.
   - 조건 연산: `== != > >= < <= in has !has`
   - 효과 연산: `set + - push remove`, 내장 효과는 `{ "builtin": "end_life" | "notify" | "share_memory" | "show_asset" }`
   - 값 자리에 `$args.x`, `$world.x`, `$player.x`, `$actor.name` 을 쓸 수 있다. 변수 경로에도 `character.$args.who.trust` 처럼 쓸 수 있다.
   - 계산이 필요하면 효과를 여러 줄로 나눈다(예: `set $world.clock` 다음 `+ 6`). 그래도 어려우면 `rules/*.js` 에 순수 함수로 쓴다.
   - hooks 에서 부르는 행동은 `by` 에 `rule` 이 있어야 한다.
3. **inject**: AI 에게 이 행동/주민을 언제 알릴지. `"always"` | `{ "keywords": [...], "turns": N }` | `"off"`(AI 는 못 부름). 비용을 아끼려면 꼭 필요한 것만 always.
4. **hooks.json**: `on_life_start`, `after_change`(턴·참여자 행동·시간 계산 뒤마다), `on_elapsed`(플레이어가 돌아왔을 때, args.hours = 지난 월드 시간), `on_join`. 항목은 `{ "if": [...], "do": 행동id, "args": {...} }` 또는 `{ "script": "rules/x.js" }` 또는 `{ "builtin": ... }`.
   hook 이 만든 변화로 after_change 가 다시 돌지는 않는다.
5. **rules/*.js**: `export default (state, args, ctx) => effects[]`. 네트워크·파일·Date 금지, 난수는 `ctx.random()`.
6. **AI(narrator.json, characters/*.json)**: `system`(프롬프트 전문), `sees`(볼 변수, `world.*` 가능), `can_call`(부를 행동), 선택 `present_when`(등장 조건), `inject`.
   lore 에 "변화가 생기면 본문에만 쓰지 말고 반드시 행동을 호출한다"를 넣는다.
7. **참여자(roles/<종류>/role.json)**: `kind`, `pages`, `can_do`, `sees`. 플레이어 말고 다른 유저가 들어오는 종류라면 `recruit`(creator_pick|apply|auto_match), `max`, `offline.ai`(부재 시 대신할 AI).
8. **화면(pages/*.jsx)**: React 만 import 가능. 전역 `miro`: `miro.state`, `miro.on('state'|'turn', fn)`(해제 함수 반환), `miro.history(n)`, `miro.send(text)`, `miro.act(id, args)`(실패 시 reason 이 담긴 오류). send/act 는 버튼 클릭 같은 사용자 입력 안에서만 동작한다. `loading.jsx` 는 AI 응답 대기 화면.
9. **tests/*.json**: `steps` 배열. 한 단계는 `act` | `input`+`fake_ai`{text, calls} | `elapse_hours` | `set`, 그리고 `expect`(변수 값) 또는 `expect_rejected`. 핵심 흐름마다 하나씩 만든다.

## 출력
파일마다 `경로` 제목 다음에 코드 블록으로 내용을 준다. 설명은 마지막에 짧게.

[내 월드]
