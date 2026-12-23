# MIRO UI 규칙 (AI 작업용)

화면을 만들거나 고치기 전에 이 파일을 먼저 읽는다. 2026-12-22 에 실제 코드(`globals.css`, `components/ui`, `lib/motion/tokens.ts`)를 읽고 적었다.

**어긋날 때 이기는 순서**: 사용자의 지금 요청 > 코드 주석에 날짜와 함께 적힌 사용자 결정 > 이 파일 > `MIRO_DESIGN_PATTERNS.md`(UX 원칙) > `DESIGN.md`(브랜드 방향).
토큰의 실제 값은 언제나 `apps/web/app/globals.css` 의 `:root` 가 맞다.

## 1. 한 줄 원칙

UI 는 조용하게, 캐릭터는 강하게. 면은 평평하게, 구분은 여백 → 얇은 선 순서로, 움직임은 짧고 튕기지 않게.

## 2. 반드시 / 금지

| 반드시 | 금지 |
|---|---|
| 색은 `var(--color-*)` 토큰만 | `#222` 같은 색을 직접 적기(사진 위 흰 글자는 `--color-white`) |
| 라이트·다크 둘 다 확인 | 한쪽 모드만 보고 끝내기 |
| 보라(`--color-accent`)는 선택됨·켜짐·주요 버튼에만 | 장식·제목·구분선에 보라 |
| 채운 버튼의 글자·아이콘은 순수 흰색 | 보라 바탕에 연보라·회색 글자 |
| 누르는 곳은 화면에 보이는 크기로 44px 이상(작으면 `.hit`) | 휴대폰에서 40px 이하 줄 |
| 글자 12px 이상 | 11px 이하 |
| 있는 컴포넌트 다시 쓰기(§5) | 비슷한 것을 새로 만들기 |
| 문구는 `t('한국어')`, 새 문구는 세 언어 번역 추가 | 화면에 문자열 바로 쓰기 |
| 요청받은 부분만 고치기 | 옆에 있는 문구·굵기까지 손대기 |
| 새 선택 창은 아래 시트(`Sheet`) | 화면 가운데 뜨는 모달 |
| 상태를 색 + 모양(위치·아이콘·글자)으로 표시 | 색만으로 상태 구분 |

그라데이션·glow·색 있는 그림자·튕기는 움직임은 쓰지 않는다(언베일 토글만 예외).

## 3. 토큰

### 색 (역할로 고른다)

| 쓰는 곳 | 토큰 | 다크 | 라이트 |
|---|---|---|---|
| 화면 바탕, 카드·메뉴 바탕 | `--color-bg` | #1c1c1c | #ffffff |
| 채운 알약, 입력칸 | `--color-surface-2` | #222222 | #f1f5f9 |
| 올렸을 때, 열려 있을 때 | `--color-surface-3` | #2c2c2c | #e8edf3 |
| 얇은 선 | `--color-border` | #3c3c3c | #e2e8f0 |
| 꺼진 스위치 | `--color-border-strong` | #515151 | #cbd5e1 |
| 글자 | `--color-text-primary` | #ffffff | #18181b |
| 보조 글자, 줄 앞 아이콘 | `--color-text-secondary` | #b3b3b3 | #475569 |
| 힌트, ⌄ 화살표 | `--color-text-tertiary` | #969696 | #64748b |
| 켜짐, 주요 버튼 | `--color-accent` + `--color-accent-on` | #8460E8 + #fff | 같음 |
| 보라 글자 | `--color-accent-text` | #B8A6FF | #7046CE |
| 위험한 행동의 글자 | `--color-danger` | #F18C9C | #d43a4f |

- 라이트 토큰은 뿌리에 `data-light` 가 있는 화면에서만 켜진다.
- 떠 있는 면의 바탕은 `--color-bg` + 선 1px. 누른 버튼(알약)과 같은 색으로 두면 붙어 보인다.

### 글자

| 역할 | 크기 / 굵기 |
|---|---|
| 화면 제목 | 22px / 700 |
| 묶음 제목 | 18px / 600 |
| 본문, 휴대폰 메뉴 줄 | 15px / 400~500 |
| 보조 | 13px |
| 메타 | 12px |

숫자가 바뀌는 자리(잔액·개수)는 `font-variant-numeric: tabular-nums`.

### 모서리

| 요소 | 값 |
|---|---|
| 버튼, 메뉴 안의 줄 | 6px (`--radius-button`, `--radius-md`) |
| 카드 | 8~10px (`--radius-lg`, `--radius-xl`) |
| 떠 있는 메뉴 | 10px (`--radius-xl`) |
| 시트 | 12px (`--radius-sheet`) |
| 헤더 알약, 스위치 | 999px |

겹친 모서리: **안쪽 = 바깥쪽 − 안여백** (메뉴 10 − 여백 4 = 줄 6).

### 간격과 화면 폭

- 간격은 4 · 8 · 12 · 16 · 24 · 32 · 48 (`--space-1`~`7`). 화면 좌우 여백은 `--gutter`(16px).
- PC 는 `min-width: 768px` 부터. 320px 폭에서도 깨지지 않아야 한다.
- **PC 헤더 도구 줄(`.headerTools`)은 `zoom: 1.25`** — 안에 적는 px 는 보이는 크기의 0.8배다(보이는 45px = 36px).

### 아이콘

선 아이콘, 24 viewBox, 끝은 둥글게. 선 굵기는 모두 `strokeWidth="2"`(16 viewBox 는 1.33). 줄 앞 아이콘은 `ProfileIcon`만 쓴다.

## 4. 움직임

움직임은 **무엇이 바뀌었는지 설명할 때만** 쓴다. JS 는 `lib/motion/tokens.ts`, CSS 는 `--motion-*`·`--ease-*`. 숫자를 새로 만들지 않는다.

| 상황 | 움직임 | 값 |
|---|---|---|
| 올렸을 때 색 | 바탕·글자색 | `.15s` |
| 누름 | scale .96, 살짝 어둡게 | 전역 규칙이 이미 함 — 따로 넣지 않는다 |
| 작은 메뉴 열기 | opacity 0→1, scale .97→1, y −4→0, 누른 버튼 쪽 모서리에서 | `tween.fast` (220ms) |
| 작은 메뉴 닫기 | 반대로 | `tween.exit` (220ms) |
| ⌄ 화살표 | 열리면 180° | `--motion-fast` `--ease-standard` |
| 스위치 | 동그라미 이동 + 바탕색 | `--motion-fast` `--ease-standard` |
| 아래 시트 | 아래에서 올라옴 | `spring.default` (`Sheet` 가 함) |
| 옆에서 나오는 화면 | x 100%→0 | `duration.fast` + `ease.standard` |
| 본문 등장 | `fadeUp` | `tween.enter` (680ms) — 메뉴에는 느리다 |

- 사라지는 것도 움직인다: 조건부로 그리는 것은 `AnimatePresence` 로 감싼다.
- 메뉴 줄을 하나씩 늦게 띄우지 않는다. 누르려는 사람을 기다리게 한다.
- 움직임 줄이기: `motion` 은 `Providers` 의 `MotionConfig` 가 처리한다. CSS 로 위치·크기를 움직이면 `prefers-reduced-motion: reduce` 에서 직접 끈다.

## 5. 무엇을 쓸까

| 필요한 것 | 쓰는 것 |
|---|---|
| 버튼, 버튼 모양 링크 | `Button`, `ButtonLink` (한 화면에 primary 하나) |
| 선택·확인 창 | `Sheet` |
| 설정 줄의 스위치 | `Switch` |
| 화면 이동 링크 | `TransitionLink` |
| 알림 문구 | `useToast` |
| 줄 앞 아이콘 | `ProfileIcon` |
| 헤더 프로필 메뉴 | `app/(main)/home/profile-link.tsx` — 아래 §6 의 본보기 |

모두 `@/components/ui` 에 있다(`ProfileIcon` 은 `app/(main)/my/profile-icon.tsx`).

## 6. 떠 있는 작은 메뉴 만드는 법

버튼을 누르면 그 아래에 뜨는, 줄 2~6개짜리 메뉴.

```text
상자   바탕 --color-bg · 선 1px --color-border · 모서리 --radius-xl · 안여백 4px
       그림자 --shadow-soft (라이트는 더 옅게) · 버튼과 8px 떨어뜨림
줄     높이 44px(보이는 크기) · 좌우 10px · 모서리 --radius-md · 아이콘 18px + 간격 10px + 글자
       올리면 바탕 --color-surface-3, 아이콘은 글자색으로
구분   줄마다 선을 긋지 않는다. 나가기·삭제처럼 성격이 다른 묶음 앞에만 선 1개
위험   로그아웃·삭제는 맨 아래. 평소엔 보통 색, 올리면 --color-danger
```

동작:
- 바깥을 누르거나 Esc 로 닫힌다. 스위치 줄은 눌러도 닫히지 않는다.
- 열면 첫 줄에 초점, ↑↓ 로 이동, 닫으면 연 버튼으로 초점이 돌아온다(`useFocusTrap`).
- 키보드 초점은 테두리 대신 올렸을 때와 같은 바탕색으로 보인다.
- 역할: 상자 `menu`, 줄 `menuitem`, 스위치 줄 `menuitemcheckbox` + `aria-checked`, 버튼 `aria-haspopup="menu"` + `aria-expanded`.

## 7. 끝내기 전 확인

- [ ] 색·시간·모서리에 토큰 아닌 숫자가 새로 생기지 않았나
- [ ] 라이트와 다크, 휴대폰(390)과 PC 에서 봤나
- [ ] 올림 · 누름 · 켜짐 · 닫힘 상태가 다 있나
- [ ] 바탕과 올린 색, 꺼진 스위치가 서로 구분되나
- [ ] 키보드만으로 열고 고르고 닫을 수 있나
- [ ] 긴 이름과 영어·일본어 문구에서 깨지지 않나
- [ ] 요청받지 않은 곳이 바뀌지 않았나
