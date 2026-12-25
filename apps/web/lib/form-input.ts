/**
 * 서버 액션이 받은 폼 확인(12/25) — 화면의 <form> 은 늘 FormData 를 보내지만, 액션을 직접 부르면 아무 값이나 올 수 있다.
 * 폼이 아니면 form.get 에서 서버 오류(500)가 났다. 빈 폼으로 바꿔 각 액션의 평소 검사(빈 값 안내)가 답하게 한다.
 * instanceof 가 아니라 모양(get·getAll)으로 본다 — 진짜 폼을 잘못 걸러 모든 폼이 비는 일이 없게.
 */
export const isForm = (value: unknown): value is FormData =>
  !!value && typeof (value as FormData).get === 'function' && typeof (value as FormData).getAll === 'function'
export const asForm = (value: unknown): FormData => (isForm(value) ? value : new FormData())
