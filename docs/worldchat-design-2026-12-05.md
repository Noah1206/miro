# 월드챗 설계 (2026-12-05)

> 12/5 인터뷰 결과를 설계로 옮긴 문서. 결정 근거는 인터뷰, 숫자(제한값)는 초안.

## 0. 목표와 원칙

**목표.** 유저가 "어? 월드챗? 이게 뭐지?" → "이게 진짜 되네?" 하며 그 세계에 실제로 있는 듯 몰입하는 것.
말했더니 세계가 변하고, 돌아왔더니 세계가 진행돼 있고, 주민들끼리 기억과 소문이 돈다.

**원칙 하나: 미로 코드에는 개념이 없다.**
미로는 마인크래프트의 엔진처럼 개념 없는 기본 단위만 준다. 성좌·개연성·시나리오·호감도 같은 의미는
전부 제작자 파일 안에서만 생긴다. 미로 코드에 특정 장르의 단어가 등장하면 설계 실패다.
검증 방법: 서로 다른 장르(10장)가 미로 코드 수정 없이 제작자 폴더만으로 만들어지는가.

## 1. 결정 요약

| 항목 | 결정 |
|---|---|
| 제품 위치 | 작품(캐릭터챗)과 완전히 별개 제품, 홈에 별도 탭. 기억·관계 안 이어짐 |
| 제작자 | 개발자·게임 제작자. 누구나 가입하면 제작, 성인 월드·수익 출금만 본인인증 |
| 작품 단위 | 모드 1개 = 월드 1개 |
| 만드는 법 | 미로 템플릿 폴더를 내려받아 채움 → 제작소에 업로드 → 자동 검사 → 공개 |
| 업데이트 | 새 버전 자동 적용, 세이브 유지(새 변수는 기본값) |
| AI | 프롬프트·모델 전부 제작자에게 개방. 기억·긴 맥락은 항상 미로 엔진. AI가 이야기를 주도 |
| 숫자 | 제작자가 변수로 선언, AI는 변경만 요청하고 미로가 저장 → 숫자가 틀어지지 않음 |
| AI → 세계 | AI가 제작자 '행동'을 도구처럼 호출, 규칙이 검사 후 반영 |
| 입력 | 채팅 + 제작자 화면 조작(버튼·클릭·미니게임 결과) 둘 다 |
| 답변 전달 | 스트리밍 없음. 다 끝난 뒤 대사+행동을 한 묶음으로. 대기 화면은 제작자가 만든다 |
| 화면 | 참여자 종류별 JSX 페이지, 배치는 제작자 자유, 모바일 강제 안 함 |
| 사건 | 큰 줄기는 제작자 규칙, 작은 사건은 AI 즉흥 |
| 시간 | 돌아올 때 그동안 일을 몰아서 계산. 이 비용은 미로 부담 |
| 세이브 | 하나의 삶. 죽으면 영구 종료 + 새 삶. 다시 받기 금지 |
| 다른 유저 | 제작자가 정의한 참여자 종류로 들어옴(제작자 배치·지원·자동 매칭), 수락·입장 때 동의. 멀티 서버는 나중 |
| 알림 | 미로 기본 알림 + 제작자 규칙으로 맞춤 알림(푸시·문자) |
| 비용 | 플레이어가 워든(모델 원가대로), 행동마다 제작자가 워든 비용 설정 가능 |
| 제작자 보상 | 기존 창작 보상과 동일 |
| 에셋 | 사진은 제작자가 업로드. 음성은 처음엔 없음 |
| 검수 | 코드는 자동 격리, 내용 검수 없음, 언베일 에셋 있으면 성인 전용 표시 |
| 테스트 | AI 비용 0인 도구만(8장). AI 글 품질 테스트는 안 함 |
| 통계 | 공개 후 제작자 통계 없음 |
| 월드 탭 | 인기순 · 참여자 모집 중 · 신작/업데이트순 |
| 제한 | 넉넉하게 시작, 문제 생기면 조임 |
| 부품 공유 | 나중 |
| 프롬프트 투입 | 행동·주민·로어마다 상시/키워드/끔 (3.11) — 비용 관리 |
| AI 안내문 | 변수·행동 선언에서 자동 생성, 제작자는 설명만 씀 |
| AI 인자 검증 | 리터럴만, 틀리면 선언된 기본값 또는 거부 |
| 화면 → 입력 | `miro.send`·`miro.act`는 유저 클릭 직후에만 동작 |
| 진입 장벽 | 템플릿에 "AI에게 붙여 넣으면 월드 파일을 만들어 주는 프롬프트" 포함 |
| 다국어 | 없음 |

## 2. 구조 한눈에

```
제작자 PC: 템플릿 폴더 채움
      │ 업로드(zip)
      ▼
제작소 ── 자동 검사(스키마·참조·tests/ 실행·번들 빌드) ── 실패 → 파일:줄 오류
      │ 통과
      ▼
world_versions (manifest + 번들 + 에셋)
      │
      ├─ 서버 런타임
      │    ├ 턴 처리: 입력 → AI(제작자 프롬프트 + 미로 기억 + 안전층) → 행동 호출 → 규칙 검사 → 상태 저장
      │    ├ 규칙: JSON 선언 해석 + 필요 시 JS(격리 실행)
      │    ├ 시간: 돌아올 때 경과 시간만큼 규칙 실행 + 가벼운 AI로 그동안 일 요약
      │    └ 참여자: 초대·모집·동의·부재 시 AI 대역
      │
      └─ 클라이언트
           └ 별도 도메인 sandbox iframe 에서 제작자 페이지 실행
             ↕ postMessage (miro SDK) — 상태 읽기, 입력 보내기, 행동 요청
```

## 3. 기본 단위 규격

미로가 아는 단어는 이것뿐이다: **변수, 행동, 규칙, AI, 참여자, 화면, 시간, 워든, 에셋, 알림, 삶.**

### 3.1 변수 (state)
- 제작자가 `state.json` 에 선언. 타입: `number | string | boolean | list | map`, 기본값, 선택적 `min/max`.
- 범위(scope):
  - `world`: 이 삶(세이브) 하나의 세계 전체
  - `player`: 플레이어
  - `participant`: 참여자 한 명마다
  - `character.<id>`: 주민마다
- 모든 범위는 **삶 하나 안에서만** 존재한다. 여러 플레이어가 공유하는 전역 변수는 멀티 단계에서.
- 변경은 항상 행동의 효과로만 일어난다. 화면이나 AI가 값을 직접 쓰지 않는다.

### 3.2 행동 (action)
세계를 바꾸는 유일한 문. 플레이어·참여자·AI·규칙 누구든 행동으로만 세계를 바꾼다.

```json
{
  "id": "grant_skill",
  "by": ["constellation", "ai"],
  "args": { "skill": "string" },
  "cost": { "warden": 300 },
  "require": [{ "var": "world.plausibility", "op": ">=", "value": 20 }],
  "effects": [
    { "var": "player.skills", "op": "push", "value": "$args.skill" },
    { "var": "world.plausibility", "op": "-", "value": 20 }
  ],
  "script": "rules/grant_skill.js",
  "notify": { "to": "player", "text": "누군가 당신에게 힘을 내렸습니다" }
}
```
- `description`(선택): 한 줄 설명. AI 안내문 자동 생성에 쓰인다(3.4).
- `args` 타입: `string | number | boolean | list | map`, 각 인자에 선택적 `default`·`enum`·`min/max`.
  AI가 넘긴 인자는 리터럴만 받는다(계산식·변수 불가). 타입이 틀리면 `default`가 있으면 그 값으로, 없으면 행동을 거부하고 사유를 AI에게 돌려준다.
- `inject`(선택): 이 행동을 AI에게 언제 알려줄지(3.11). 기본 `always`. (AI 파일의 프롬프트 전문 `system`과 헷갈리지 않게 `prompt`라는 이름은 쓰지 않는다)
- `by`: 이 행동을 할 수 있는 주체. 값은 `player`, `ai`, `rule` 또는 제작자가 만든 참여자 종류 이름.
- `require`가 실패하면 행동은 거부되고, AI에게 거부 사유가 돌아간다(AI가 서사로 처리).
- `script`가 있으면 JSON 효과 대신 또는 그 뒤에 JS가 실행된다(3.3).
- 효과 연산: `set + - push remove`. 미로 내장 효과: `end_life`, `notify`, `show_asset`, `move_scene`(단순히 `world` 변수 하나를 바꾸는 별칭이 아니라 화면 이벤트 발행).
- 위 예시의 `constellation`, `plausibility`는 **제작자 파일 안의 이름**이다. 미로는 이 단어를 모른다.

### 3.3 규칙 (rule)
- JSON 선언이 기본. 필요할 때만 JS.
- JS는 순수 함수: `export default (state, args, ctx) => effects[]`. 네트워크·파일·시간 접근 없음.
  `ctx.random()`은 시드 고정이라 재현 가능하다.
- 실행 위치: 서버의 격리 JS 엔진(후보: QuickJS-wasm). 한 번 실행 CPU 1초·메모리 64MB 상한(초안).
- 걸리는 시점(hook):
  - `after_change`: 상태가 바뀐 묶음(AI 턴, 플레이어·참여자 행동, 시간 계산)이 끝날 때마다. 죽음이나 마감 같은 검사는 여기에 둔다.
  - `on_elapsed(hours)`: 돌아왔을 때. `hours`는 비율을 적용한 **월드 시간**이다.
  - `on_join(participant)`: 참여자가 들어왔을 때
  - `on_life_start`, `on_life_end`
  - (처음 초안의 `on_action`·`on_turn`은 `after_change` 하나로 합쳤다. 예제를 써 보니 시간 계산 뒤에도 같은 검사가 필요했다)

### 3.4 AI
- `characters/<id>.json`: 주민. `narrator.json`: 내레이터(선택).
- 제작자가 정하는 것:
  - 프롬프트 전문
  - 기본 모델(플레이어가 바꿀 수 있음)
  - `sees`: 볼 수 있는 변수
  - `can_call`: 호출할 수 있는 행동
- 미로가 항상 끼워 넣는 것(제작자가 끌 수 없음):
  1. 기억·긴 맥락·요약 엔진(기존 미로 기억 엔진)
  2. 현재 `sees` 변수 값. 각 변수의 `description`(state.json, 선택)을 함께 넣는다
  3. 자동 생성 안내문: `can_call` 행동들의 id·description·args 타입·기본값으로 도구 정의를 만든다. 제작자가 프롬프트에 행동 사용법을 손으로 쓸 필요가 없다. 3.11 투입 모드에 따라 이번 턴에 넣을 것만 고른다
  4. 안전층: 미성년자 보호, 언베일 꺼진 방에서는 성적 장면 금지. 프롬프트를 열어도 플랫폼 층에서 강제한다.
- 출력 형식(미로 고정): 대사·서술 본문 + 행동 호출 목록. 모델의 도구 호출 기능으로 받는다.
- 주민끼리의 기억·소문: 주민 A의 기억에서 `sees`가 허용한 것만 B에게 전달된다. 미로 엔진은 "누가 무엇을 아는가"만 관리하고, 퍼뜨리는 조건은 제작자 규칙에서 정한다.

### 3.5 참여자 (participant)
"플레이어" 역시 기본 참여자 종류 하나일 뿐이다.
```json
{
  "kind": "constellation",
  "recruit": ["creator_pick", "apply", "auto_match"],
  "max": 3,
  "pages": "roles/constellation/pages",
  "can_do": ["grant_skill", "send_message"],
  "sees": ["player.stats", "world.events"],
  "offline": { "ai": "characters/constellation_proxy.json" }
}
```
- 동의: 초대·배치·매칭 모두 **상대가 수락해야** 들어온다. 초대를 막는 설정도 둔다.
  플레이어는 입장할 때 '다른 참여자 허용'을 켜며, 언제든 끄거나 내보낼 수 있다.
- 성인 월드면 모든 참여자가 본인인증 성인이어야 한다.
- 부재: 참여자가 오프라인이면 `offline.ai`가 그 참여자의 설정대로 대신 움직인다(없으면 그냥 안 움직임).
- 참여자는 닉네임으로 표시한다. 대화 원문을 보는지는 그 참여자 종류의 `sees`와 페이지가 정한다.

### 3.6 화면 (pages)
- `roles/<kind>/pages/` 아래 JSX. 진입점은 `layout.jsx`, 대기 화면은 `loading.jsx`(AI 응답을 기다리는 동안).
- 업로드 때 미로가 빌드한다(esbuild). 허용 import: `react`, `react-dom`, 같은 폴더의 파일. 그 외는 빌드 실패.
- 실행: 별도 도메인의 `<iframe sandbox="allow-scripts">`. CSP로 외부 요청 전부 차단. 에셋은 SDK가 넘겨주는 주소로만.
- SDK(`window.miro`, postMessage 기반):
  - `miro.state`: 이 참여자 종류가 볼 수 있는 변수(읽기 전용)
  - `miro.on('turn', fn)`: AI 턴 한 묶음(본문 + 적용된 효과)
  - `miro.on('state', fn)`: 변수가 바뀌었을 때
  - `miro.send(text)`: 채팅 입력
  - `miro.act(actionId, args)`: 행동 요청(서버가 검사)
  - `send`·`act`는 **유저 클릭·키 입력 직후에만** 동작한다(한 번 누르면 한 번). 렌더링·useEffect·타이머에서 부르면 무시한다.
    페이지가 몰래 턴을 돌려 워든을 쓰는 걸 막는다. 호스트가 iframe의 사용자 입력 이벤트 시각을 확인하고, 서버도 턴 간격 한도로 한 번 더 막는다.
  - `miro.asset(id)`: 에셋 주소
- 레이아웃·모바일 대응은 전적으로 제작자 몫이다.

### 3.7 시간
- `world.json`의 `time: { "ratio": 24, "max_catchup_hours": 72 }`. 비율은 현실 1시간당 월드 시간이다.
- 돌아왔을 때 처리 순서:
  1. 경과 시간 계산(상한 적용)
  2. `on_elapsed` 규칙 실행(무료)
  3. 바뀐 변수와 발동한 사건을 가벼운 모델로 "그동안 일어난 일"로 요약
  4. 다음 턴 맥락에 넣는다
- 3번의 AI 비용은 미로가 낸다. 그래서 모델은 가장 싼 것으로 고정하고 1회 출력 상한을 둔다.

### 3.8 워든
- AI 턴: 플레이어가 고른 모델의 원가대로 플레이어에게 차감(기존 단가 체계).
- 행동의 `cost.warden`: 그 행동을 한 사람에게 차감. 참여자가 행동하면 그 참여자가 낸다.
- 제작자 보상은 기존 창작 보상 규칙을 그대로 적용한다.

### 3.9 에셋
- `assets/` 아래 이미지와 `assets/tags.json`(파일 → 태그). AI는 태그로 고르고, `show_asset` 효과로 띄운다.
- 언베일 에셋은 `assets/unveil/`에 둔다. 하나라도 있으면 월드 전체를 성인 전용으로 표시하고,
  파일은 기존 언베일 사진 보호 방식(본인인증 + 언베일 켠 회원에게만)으로 내보낸다.

### 3.10 삶 (life)
- 플레이어 × 월드마다 활성 삶은 하나. `end_life` 효과가 나오면 그 삶은 읽기 전용 기록이 되고, 새 삶을 시작할 수 있다.
- 다시 받기(리롤)와 되돌리기는 없다.
- 새 버전이 나오면 다음 턴부터 자동으로 적용된다. 새 변수는 기본값으로 채우고, 사라진 변수는 보관만 하고 무시한다.

### 3.11 프롬프트 투입 모드
행동, 주민, 로어 파일마다 AI에게 언제 알려줄지 정한다. 매 턴 전부 넣으면 토큰 비용이 폭증하기 때문이다.
```json
"inject": "always"
"inject": { "keywords": ["!상점", "가게"], "turns": 3 }
"inject": "off"
```
- `always`: 매 턴 넣는다.
- `keywords`: 최근 `turns`턴(기본 1) 안에 유저 입력이나 AI 본문에 키워드가 나오면 넣는다. 대소문자 구분 없음.
  흔한 말보다 우연히 나오지 않을 말을 쓰라고 템플릿 README에서 안내한다.
- `off`: 넣지 않는다. 규칙이나 화면만 쓰는 행동에 해당한다(AI가 호출할 수 없음).
- 주민은 투입 모드에 더해 `present_when` 조건(선택, `require`와 같은 형식)을 둘 수 있다. 예를 들어 `world.location == "주점"`일 때만 넣는 식이다. "장소"라는 개념은 미로가 아니라 제작자 변수에 있다.
- 제작소의 프롬프트 미리보기(8장)는 각 항목이 이번 턴에 들어갔는지와 토큰 수를 함께 보여준다.

## 4. 템플릿 폴더

```
my-world/
  world.json            이름·장르·표지·성인 여부·버전·시간 설정·기본 모델
  state.json            변수 선언 (3.1)
  actions/*.json        행동 (3.2)
  rules/*.js            선택: JS 규칙 (3.3)
  hooks.json            on_life_start / after_change / on_elapsed / on_join 에 걸 행동·규칙
  characters/*.json     주민 AI (3.4)
  narrator.json         선택
  lore/*.md             세계관 (프롬프트에서 참조)
  roles/
    player/role.json
    player/pages/layout.jsx, loading.jsx, ...
    <제작자가 만든 종류>/role.json + pages/
  assets/  assets/unveil/  assets/tags.json
  tests/*.json          테스트 시나리오 (8장)
  README.md
  AI_PROMPT.md          AI(ChatGPT·Claude 등)에게 붙여 넣는 월드 제작 프롬프트
```
템플릿에는 동작하는 예제 월드 하나가 들어 있다. 제작자는 그걸 고쳐 가며 만든다.

**`AI_PROMPT.md`.** 폴더 규격, 각 파일 스키마, 예제 월드 요약, 자주 하는 실수를 담은 긴 프롬프트다.
"이런 세계를 만들고 싶다"는 한 줄과 함께 범용 AI에 붙여 넣으면, 규격에 맞는 파일 초안이 나온다.
코드를 모르는 제작자도 들어올 수 있는 길이고, 결과물은 업로드 자동 검사(7장)가 걸러 준다.
규격이 바뀌면 이 파일도 같이 고친다(스키마에서 자동 생성하는 것이 목표).

## 5. 한 턴의 흐름

1. 입력이 들어온다. 채팅이면 `miro.send`, 화면 조작이면 `miro.act`(행동은 먼저 규칙 검사 → 반영).
2. 프롬프트를 조립한다: 제작자 프롬프트 + 미로 기억 + `sees` 변수 + 투입 모드(3.11)로 고른 주민·로어·행동 안내문 + 안전층.
3. 모델을 호출한다. 결과는 본문과 행동 호출 목록이다.
4. 행동 호출을 하나씩 처리한다: 인자 검증 → `require` → `effects`/`script`. 거부된 호출은 사유를 붙여 기록한다.
5. `after_change` 규칙을 실행하고 상태를 저장한다. 턴 기록에는 입력, 본문, 효과, 비용을 남긴다.
6. 한 묶음으로 화면에 보낸다: `turn` 이벤트(본문 + 적용된 효과) → 페이지가 그린다.

거부된 행동을 AI가 서사로 이어 붙이게 하려면 재호출이 필요하다. 1단계에서는 재호출 없이 "거부됨"을 다음 턴 맥락에 넣는 것으로 시작한다.

## 6. 안전·보안

- 페이지는 별도 도메인의 sandbox iframe에서 돌고, 미로 쿠키나 세션에 접근할 수 없다. 외부 요청은 CSP로 차단한다.
- JS 규칙은 서버 격리 엔진에서 돌린다. I/O가 없고 CPU·메모리 상한이 있다.
- 결제는 서버에서만 처리한다. 페이지가 보낸 `act`도 서버가 비용과 권한을 다시 검사한다.
- 미성년자 보호, 언베일 게이트, 성인 월드 참여자 본인인증은 제작자가 끌 수 없다.
- 참여자 초대 스팸과 괴롭힘을 막기 위해 초대 차단, 신고, 내보내기를 둔다. 초대 횟수 한도는 기존 한도 체계를 따른다.

## 7. 제작소

- 업로드는 zip 하나. 업로드하면 자동 검사가 돌고, 통과하면 공개(또는 기존 월드에 새 버전 적용)된다.
- 자동 검사(AI 호출 없음). 실패하면 공개하지 않고 `파일:줄` 오류를 보여준다.
  1. 스키마: 모든 json 형식
  2. 참조: 없는 변수·행동·에셋·페이지·주민 참조
  3. 설계 실수 경고: 아무도 할 수 없는 행동(`by`가 비어 있거나 존재하지 않는 종류), 어떤 페이지에서도 쓰이지 않는 변수
  4. JS 규칙 컴파일, 페이지 번들 빌드
  5. `tests/*.json` 실행(8장)
  6. 크기 제한
- 크기·실행 제한 초안: zip 200MB, 주민 50명, 참여자 종류 10개, JS 1회 1초, 페이지 번들 5MB.

## 8. AI 비용 0 테스트

| 도구 | 동작 |
|---|---|
| AI 대역 | 테스트 플레이에서 AI 답변 칸에 제작자가 직접 본문과 행동 호출을 입력 → 규칙·변수·화면이 진짜로 돈다 |
| 시나리오 파일 | `tests/*.json`: `[{ input, fake_ai: { text, calls }, expect: { "player.gold": 700 } }]`. 자동 검사가 실행 |
| 프롬프트 미리보기 | 실제로 보낼 최종 프롬프트(기억·안전층 포함)를 호출 없이 표시 |
| 시간 빨리감기 | "N시간 뒤 돌아옴"을 규칙만으로 계산, 요약 문장은 가짜 |
| 변수 보기·고치기 | 테스트 삶의 변수를 보고 직접 바꿈 |

테스트 삶은 실제 세이브와 분리되고 워든도 들지 않는다.

## 9. 데이터 (초안)

| 표 | 핵심 열 |
|---|---|
| `worlds` | id, creator_id, slug, title, adult_only, status, created_at |
| `world_versions` | id, world_id, version, manifest jsonb, bundle_path, assets_path, check_report jsonb, created_at |
| `world_lives` | id, world_id, user_id, version_id, state jsonb, status(alive/ended), started_at, ended_at, last_seen_at |
| `world_participants` | id, life_id, user_id, kind, status(invited/active/left/blocked), joined_at |
| `world_turns` | id, life_id, actor(user/participant/rule/catchup), input, ai_text, calls jsonb, effects jsonb, warden_cost, created_at |
| `world_invites_block` | user_id, blocked(all/by_user) |

`world_lives`에는 "활성 삶은 유저 × 월드당 하나" 부분 유니크 인덱스를 건다.

## 10. 장르 검증: 미로 코드 수정 없이 되는가

| 작품 | 변수 | 행동 | 참여자 | 시간·규칙 |
|---|---|---|---|---|
| 시나리오 생존물 (**예제 작성 완료: `tooling/worldchat/examples/red-tower`**) | world.balance, player.skills, world.trial | grant_skill(워든), start_trial | watcher(지원·매칭, 부재 시 AI) | after_change로 마감 지나면 실패, hp 0이면 end_life |
| 연애 시뮬 (**예제 작성 완료: `tooling/worldchat/examples/after-class`**) | character.<id>.affection, world.day | buy_gift, adjust_affection | 플레이어만 | on_elapsed로 이틀 넘게 안 오면 주민이 문자(notify) |
| 추리 게임 | world.clues, participant.secret | accuse, hide_clue | culprit(친구 초대, 비밀 페이지) | on_join에서 범인에게 비밀 배정 |
| 마을 경영 | world.price, player.gold, world.stock | buy, sell, set_price | 플레이어만 | on_elapsed에서 JS로 그동안 매출 계산 |
| 아이돌 육성 | character.<id>.fans, world.ranking | vote(워든) | fan(자동 매칭, 여러 명) | after_change에서 투표 집계 → 순위 |

다섯 작품 모두 기본 단위(변수·행동·규칙·AI·참여자·화면·시간·워든·에셋·알림·삶)만으로 표현된다.
미로 코드에 `plausibility`, `affection`, `culprit` 같은 단어는 하나도 없다.

## 11. 구현 순서

첫 출시에는 제작소, 외부 개방, 월드 흐름, 다른 유저 참여가 모두 들어간다. 만드는 순서는 아래와 같다.

1. **엔진 코어**
   - 범위: manifest·스키마, state/actions(JSON), 턴 처리(도구 호출, 한 묶음 전달), 하나의 삶, 페이지 iframe + SDK
   - 함께: 공식 예제 월드 1개(템플릿 겸용)
2. **제작소**: zip 업로드, 자동 검사, 버전 적용, AI 비용 0 테스트 도구
3. **시간·알림**: on_elapsed, 그동안 일 요약(미로 부담), 기본 알림과 notify
4. **참여자**: 종류 정의, 모집 3방식, 수락·차단, 부재 시 AI 대역, 성인 월드 게이트
5. **JS 규칙**: 격리 엔진, 상한
6. **월드 탭**: 인기순, 참여자 모집 중, 신작·업데이트순 → 외부 개방

각 단계가 끝날 때마다 10장의 장르 하나를 실제 폴더로 만들어서 미로 코드 수정 없이 되는지 확인한다.

## 12. 예제 작성으로 확정한 규격 보완 (12/5)

예제 두 개(`tooling/worldchat/examples/red-tower`, `after-class`)를 규격대로 쓰면서 드러난 빈 곳을 이렇게 메웠다.
두 예제 모두 미로 코드에 장르 단어를 하나도 요구하지 않았다.

**값과 경로**
- 값 참조: `$args.x`, `$world.x`, `$player.x`, `$participant.x`, `$actor.name`, `$actor.profile`.
- 변수 경로 안에도 참조를 쓸 수 있다: `character.$args.who.trust`, `player.stats.$args.stat`.
- `character` 범위 변수는 `character.<주민 id>.<변수>`로 가리킨다.
- 효과는 위에서 아래로 차례 적용된다. 그래서 "마감 = 지금 + 6"은 `set $world.clock` 다음에 `+ $args.hours`로 쓴다. 산술식 문법은 만들지 않는다.
- number가 `min`/`max`를 넘으면 경계값으로 맞춘다(거부하지 않는다). 예를 들어 회복으로 hp가 110이 되면 100이 된다.

**조건과 hook**
- 조건 연산: `== != > >= < <= in has !has`.
- hook 항목: `{ "if": [...], "do": 행동id, "args": {} }` | `{ "script": ... }` | `{ "builtin": ... }`.
- hook이 부르는 행동은 행위자가 `rule`이라서, 그 행동의 `by`에 `rule`이 있어야 한다. 업로드 검사에서 잡는다.
- hook이 만든 변화로 `after_change`가 다시 돌지는 않는다(재진입 없음). 무한 반복을 막는다.

**내장 효과**
- `end_life`(reason), `notify`(to, text, channel: push|message, from), `share_memory`(from, to, about), `show_asset`.
- `share_memory`가 소문의 기본 단위다. 주민 A의 기억 중 `about`에 해당하는 것을 B의 기억에 넣는다. 언제 퍼뜨릴지는 제작자 행동과 규칙이 정한다.

**AI 파일**
- 프롬프트 전문 필드 이름은 `system`이다.
- `sees`에 와일드카드를 쓸 수 있다(`world.*`).

**참여자**
- `chat`(그 종류가 채팅 입력을 하는지), `label`(화면 표시 이름), `profile_field`(입장할 때 받는 한 줄 설정)를 둔다.
- `profile_field`로 받은 설정은 `$actor.profile`로 부재 시 대신할 AI의 프롬프트에 들어간다.

**SDK**
- `miro.on(...)`은 구독을 해제하는 함수를 돌려준다.
- `miro.history(n)`으로 지난 턴을 가져온다. 화면 전체를 제작자가 만들기 때문에, 대화 기록을 그릴 재료가 필요했다.
- `miro.act`가 거부되면 `reason`이 담긴 오류로 끝난다.

**테스트 단계 형식**
- `act`(+`as`: 참여자 종류·이름)
- `input` + `fake_ai`{text, calls}
- `elapse_hours`(월드 시간)
- `set`(변수 강제 지정)
- 기대값: `expect`(변수 값, `life`, `warden_spent`, `notified`) 또는 `expect_rejected` / `expect_rejected_call`

## 12-2. 엔진 코어 첫 조각 (12/5)

- `tooling/worldchat/engine.mts`: 변수·행동·조건·효과·hook·참여자·시간·워든 합계·삶을 AI 없이 처리하는 순수 엔진. 서버 턴 처리와 제작소 검사가 이 코드를 같이 쓴다.
- `tooling/worldchat/check.mts <폴더>...`: 업로드 자동 검사(7장 1~3·5)를 로컬에서 실행한다. 참조 검사와 `tests/*.json` 실행. 예제 두 개의 테스트 4개가 모두 통과한다.
- 행동 하나는 원자적이다. `require`·효과·script 중 하나라도 거부되면 그 행동의 변화는 모두 되돌린다. AI 턴에서는 거부된 호출만 빠지고 나머지 호출은 반영된다.
- **부재 대역 AI는 그 참여자 자격으로 움직인다.** `role.offline.ai`로 지정된 AI 파일의 `can_call`은 `by`에 `ai`가 아니라 그 참여자 종류가 있어야 한다. 평소 AI 턴에는 등장하지 않는다.
- `max_catchup_hours`는 현실 시간이다. 월드 시간 상한은 `max_catchup_hours × ratio`이다.
- JS 규칙은 지금 Node에서 그대로 돈다(로컬 검사 전용). 서버에 올리기 전에 격리 엔진으로 바꾼다(13장).

## 12-3. 서버 첫 조각 (12/5)

- 엔진은 `apps/web/lib/worldchat/engine.ts` 하나다. 도구(`tooling/worldchat/check.mts`)도 이 파일을 가져다 쓴다. 월드 폴더는 디스크·업로드·DB 어디서 왔든 `경로 → 텍스트` 지도(`WorldFiles`)로 다룬다.
- 표: `wc_worlds`, `wc_versions`(files·bundles), `wc_lives`(엔진 Life 그대로, 낙관적 잠금), `wc_turns`(client_turn_id 중복 방지, 삶마다 진행 중 턴 하나). 기존 `worlds` 표와 겹치지 않게 `wc_` 접두사를 붙였다. 마이그레이션은 `20261205200000_worldchat.sql`.
- 턴(`lib/worldchat/server.ts`): 프롬프트 조립(`prompt.ts`) → 모델 호출(구조화 출력 `{text, calls:[{id, args_json}]}`) → `applyAiTurn` → 저장. 워든은 고른 모델의 한 턴 최소 차감(`floorTokens`)으로 예약·확정한다. 화면 조작의 `cost.warden`은 그 행동을 한 사람이 낸다.
- 돌아옴: 삶을 열 때 비운 시간 × ratio만큼 `on_elapsed`를 규칙으로만 계산한다. `last_seen_at`은 계산에 쓴 시간만큼만 앞당겨서 남는 분이 버려지지 않는다. AI 요약은 3단계다.
- 새 버전: 삶을 열 때 `migrateLife`(새 변수는 기본값)로 옮긴다.
- 화면: `/w/[slug]`. 제작자 번들은 `srcdoc` + `sandbox="allow-scripts"` iframe(불투명 출처라 미로 쿠키·세션에 못 닿는다)과 CSP(`connect-src 'none'`)에서 돈다. 별도 도메인은 아직 필요 없다. SDK는 postMessage를 쓰며, `send`·`act`는 부모의 `navigator.userActivation`이 켜져 있을 때만 통과시킨다(iframe 안 입력이 부모까지 켠다).
- 번들: `tooling/worldchat/publish.mts <폴더> --creator <uuid> [--public] [--dry]`. 검사·tests가 통과해야 올린다. esbuild로 역할마다 IIFE 하나를 만들고(React 포함, 약 220KB), import는 react·react-dom·같은 폴더만 허용한다. react는 한 사본으로 고정한다.
- 아직 없는 것: 미로 기억 엔진 연결(지금은 최근 12턴만), 성인 월드(열지 않음), 참여자 입장(엔진만 있음), 에셋 전달(`miro.asset`이 빈 값), 알림 발송(기록만), 창작 보상, 격리 JS.

## 12-4. 제작소 (12/5)

- **JS 격리**: 제작자 규칙은 QuickJS(wasm, `quickjs-emscripten`) 안에서만 돈다. Node·네트워크·파일이 없고, `Date`와 `Math.random`도 지웠다(난수는 `ctx.random`만). 한 번 실행에 1초·64MB 상한이 있다. 무한 반복, 메모리 폭탄, 생성자를 타고 밖으로 나가는 시도가 모두 막히는 것을 확인했다.
- **검사 공용화**: `lib/worldchat/check.ts`의 `checkWorld(files)` 하나가 참조 검사, tests 실행, 화면 번들을 한 번에 해서 오류를 전부 돌려준다. 업로드와 로컬 도구(`tooling/worldchat/check.mts`·`publish.mts`)가 같이 쓴다. 번들은 메모리 파일 지도에서 읽고(esbuild 플러그인), 오류에는 `파일:줄`이 붙는다.
- **업로드**: `/worldchat/studio`에서 폴더를 고르면(zip이 아니라 압축을 푼 폴더) 글자 파일만 보낸다. 제한은 파일 400개, 파일 하나 512KB, 전체 4MB. 검사를 통과해야 저장한다. slug는 `world.json` id에서 만든다. 같은 id면 내 월드일 때만 새 버전이 되고, 버전 문자열은 새로워야 한다. 성인 월드는 아직 받지 않는다. 업로드는 1분에 6번, 하루 200번까지.
- **템플릿**: `/api/worldchat/studio/template`가 공식 예제(red-tower)의 현재 버전을 zip으로 내준다(외부 라이브러리 없이 deflate로 묶는다).
- **AI 비용 0 테스트**: `/worldchat/studio/[slug]`. 제작자 화면이 iframe에서 실제로 돌고, 채팅을 보내면 AI 대역 칸에 뜬다. 역할 고르기, 역할별 행동 버튼, 시간 빨리감기, 변수 보기·고치기, 프롬프트 미리보기(이번 턴에 들어간 인물·행동, 토큰 대략치)를 둔다. 테스트 삶은 브라우저가 들고 다니고, 서버는 계산만 한다(저장·워든 없음).
- 아직 없는 것: zip 업로드, 에셋(그림) 업로드, 버전 기록 보기·되돌리기.

## 12-5. 그림·zip·돌아옴 요약·크론 (12/5)

- **그림**: 업로드 때 `assets/` 아래 png·jpg·webp·gif를 받는다(한 장 3MB, 전체 40MB, 200장). 확장자만 믿지 않고 앞 바이트로 실제 그림인지 확인한다. 파일은 버전마다 `~/miro-media/character-images/worldchat/<월드>/<버전>/`에 쓰고, `wc_versions.files`에는 내용 `''`로 자리만 남긴다. `assets/unveil/`이 있으면 성인 월드로 보고 아직 받지 않는다.
- `miro.asset(이름)`이 절대 주소를 준다. iframe CSP는 이 사이트의 `/media/`만 허용한다.
- AI는 `assets/tags.json`의 태그를 보고 플랫폼 기본 도구 `show_asset`으로 그림을 띄운다. 제작자가 같은 id의 행동을 만들면 그쪽이 이긴다. 턴의 효과에 `{ builtin: 'show_asset', asset, url }`이 담겨 화면으로 간다.
- **zip 업로드**: 외부 라이브러리 없이 푼다(저장·deflate만). 압축을 푼 크기 60MB 상한으로 압축 폭탄을 막는다. `__MACOSX`와 숨김 파일은 버린다.
- **돌아옴 요약**: 비운 시간 계산은 화면에 바로 쓰지 않고 `pending`으로 쌓는다. 월드 화면을 열 때 쌓인 것을 가장 싼 모델로 2~4문장 '그동안 일어난 일'로 한 번 요약한다(미로 부담). 바뀐 게 없으면 AI를 부르지 않고 시간만 적는다.
- **크론**: `/api/cron/reality?work=world`(맥 `cron.sh`, 15분마다). 비운 지 30분 넘은 삶을 규칙으로 진행시키고, 그 사이 월드가 낸 `notify`(to=player)를 실제 푸시로 보낸다(삶마다 한 번에 2개까지). 누르면 `/w/<월드>`로 간다.

## 12-6. 참여자 (12/5)

- **표**: `wc_participants`(pending·active·declined·left·kicked, via=invite·apply·auto_match), `wc_invites`(초대 링크, 7일), `wc_invite_blocks`. `wc_lives`에 `participants_open`, `auto_accept`를 두었다. 한 삶에 같은 사람은 한 자리(대기·활동)만 차지한다.
- **동의**
  - 초대: 플레이어가 링크를 만드는 것이 동의다. 받는 사람이 닉네임·한 줄 설정을 넣고 안내에 동의하면 바로 들어간다.
  - 지원: 플레이어가 '참여 허용'을 켠 삶 중 하나에 대기로 들어가고, 플레이어가 수락해야 한다(수락되면 푸시).
  - 자동 매칭: 플레이어가 '자동 수락'까지 켠 삶에만 바로 들어간다.
  - 제작자가 사람을 직접 고르는 creator_pick은 아직 없다.
- **엔진**: 참여자의 변수 칸 키는 자리 id다(닉네임이 겹쳐도 안전). `$actor.name`은 닉네임이다. 들어올 때 `on_join`이 돌고, 나가거나 내보내지면 그 칸을 지운다.
- **참여자 화면** `/w/<월드>/p/<자리>`: 그 종류의 번들과 `sees`만 담은 상태를 쓴다. 대화 원문(본문·입력)은 그 종류가 `chat: true`일 때만 보인다. `chat` 종류의 채팅은 `[라벨 닉네임] 말` 형태로 AI 턴에 들어간다. 워든(턴 값·행동 `cost.warden`)은 그 참여자가 낸다.
- **동기화**: 플레이어·참여자 화면 모두 20초마다 `sync`로 다른 사람이 바꾼 상태와 새 턴을 받는다(화면이 보일 때만).
- **플레이어 패널**: 월드 화면 오른쪽 위 '참여자' 버튼(미로가 그리는 것이고 제작자 화면 밖이다). 허용·자동 수락, 종류별 초대 링크, 수락·거절·내보내기를 둔다.
- **부재 대역**: 6시간 넘게 안 들어온 참여자는, 그 종류에 `offline.ai`가 있으면 크론이 하루 한 번 대신 움직인다. 가장 싼 모델을 쓰고(미로 부담), 대역 파일의 `can_call` 중 워든이 들지 않는 행동만, 한 번에 3개까지 부른다. 비우는 것이 기본이다.
- **푸시**: 플레이어가 30분 안에 직접 턴을 했으면 월드 알림을 푸시하지 않는다(화면 동기화로 본다).

## 13. 열린 질문

- 여러 플레이어가 공유하는 전역 변수(랭킹, 월드 전체 사건)는 멀티 단계에서 다룰지
- 거부된 행동을 AI가 같은 턴에서 서사로 처리하게 할지(재호출 비용)
- 격리 JS 엔진 선택(QuickJS-wasm, isolated-vm 등)과 맥 운영 서버에서의 부하
- 페이지용 별도 도메인 확정
- 참여자 한 명이 동시에 참여할 수 있는 월드 수 상한
