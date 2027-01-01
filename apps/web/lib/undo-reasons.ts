import { msg } from '@/lib/i18n'

/** 1/1 되돌리기 시트에서 고르는 이유(선택) — 값은 analytics_events 에 남으니 바꾸지 말고 더하기만 한다. */
export const UNDO_REASONS = [
  ['short', msg('너무 짧아요')],
  ['voice', msg('말투가 달라요')],
  ['forgot', msg('앞 내용을 잊었어요')],
  ['slow', msg('전개가 답답해요')],
  ['repeat', msg('같은 말을 반복해요')],
] as const
export type UndoReason = (typeof UNDO_REASONS)[number][0]
/** 브라우저가 보낸 값은 목록에 있을 때만 받는다. */
export const asUndoReason = (v: unknown): UndoReason | null => UNDO_REASONS.find(([id]) => id === v)?.[0] ?? null
