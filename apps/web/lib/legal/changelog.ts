/**
 * 운영 숫자 변경 기록(12/4) — /terms/numbers 아래쪽에 그대로 보인다. 커뮤니티 불만 1위가 '공지 없는 변경'이었다.
 * 가격·출석·기억·창작 보상 숫자를 바꾸면 여기 맨 위에 한 줄을 같이 적는다(날짜는 한국 날짜, 글은 한국어 원문 그대로 보인다).
 */
export type NumberChange = { date: string; what: string; before: string; after: string; why: string }

export const NUMBER_CHANGES: NumberChange[] = [
  { date: '2026-12-01', what: 'Gemini 4 Argon 한 턴 최소 차감', before: '84 워든', after: '172 워든', why: '모델 공급 원가가 12/1부터 두 배로 올랐어요.' },
  { date: '2026-11-26', what: 'Claude Opus·Fable 할증', before: '1.5배', after: '없음', why: '다른 모델보다 지나치게 비쌌어요.' },
  { date: '2026-11-26', what: '가입 1년 할인', before: '없음', after: '가입한 날부터 365일 동안 모든 모델 20% 할인', why: '기존 가격은 그대로 두고, 1년이 지난 뒤의 정가만 정했어요.' },
  { date: '2026-11-16', what: '출석 워든 유효기간', before: '받은 날 자정까지', after: '7일', why: '당일 소멸은 쓰기 어렵다는 의견을 반영했어요.' },
  { date: '2026-11-12', what: '창작 보상', before: '대화에 쓰인 워든의 10%', after: '30%', why: '제작자 몫을 늘렸어요.' },
]
