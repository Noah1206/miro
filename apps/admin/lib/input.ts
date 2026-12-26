/**
 * 관리자 콘솔이 받은 값 확인(12/26) — 화면은 늘 맞는 값을 보내지만 액션을 직접 부르면 아무 값이나 올 수 있다.
 * 웹(apps/web/lib/uuid.ts · form-input.ts)과 같은 규칙이다. 두 앱이 따로 빌드돼 한 벌씩 둔다.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 형식이 틀린 id 를 uuid 칸 조회에 실으면 DB 가 값을 읽다 실패해 서버 오류(500)가 난다 — 조회 전에 걸러 '없음'으로 답한다. 문자열이 아닌 값도 거른다. */
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)

/** 폼이 아닌 값이면 빈 폼으로 본다 — form.get 에서 서버 오류가 나지 않고 각 액션의 평소 검사(빈 값)가 답한다. instanceof 가 아니라 모양으로 본다(진짜 폼을 잘못 거르지 않게). */
export const asForm = (value: unknown): FormData =>
  !!value && typeof (value as FormData).get === 'function' && typeof (value as FormData).getAll === 'function' ? (value as FormData) : new FormData()

/** 운영 메모 길이 — 입력칸(maxLength)과 서버가 같은 숫자를 쓴다. */
export const NOTE_MAX = 1000
/** 메모 한 칸. 브라우저는 폼을 보낼 때 줄바꿈을 \r\n 으로 바꿔 화면(1자)보다 길게 세므로 먼저 되돌린다. 화면을 거치지 않고 더 길게 보낸 것은 잘라 저장한다. */
export const noteOf = (form: FormData): string => String(form.get('note') ?? '').replace(/\r\n?/g, '\n').slice(0, NOTE_MAX)
