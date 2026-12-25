const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * id 형식 확인(12/25) — 형식이 틀린 id 를 uuid 칸 조회에 실어 보내면 DB 가 값을 읽다 실패해 서버 오류(500)가 난다
 * (운영 기록: invalid input syntax for type uuid). 조회 전에 걸러 '없음'으로 답한다. 문자열이 아닌 값도 거른다.
 */
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value)
