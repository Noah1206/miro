/**
 * 12/8 에덴 템플릿 변수 — {{random:1-100}} = 그 범위의 정수, {{pick:A|B|C}} = 하나를 고른다. 매 턴(지시문)·대화 시작(인트로) 때 새로 뽑는다.
 * 숫자가 아니거나 범위가 이상하면 원문 그대로 둔다.
 */
export function expandRandomMacros(text: string, rand: () => number = Math.random): string {
  if (!text || !text.includes('{{')) return text
  return text
    .replace(/\{\{\s*random\s*:\s*(-?\d+)\s*-\s*(-?\d+)\s*\}\}/gi, (m, a: string, b: string) => {
      const lo = Math.min(Number(a), Number(b)), hi = Math.max(Number(a), Number(b))
      return Number.isSafeInteger(lo) && Number.isSafeInteger(hi) ? String(lo + Math.floor(rand() * (hi - lo + 1))) : m
    })
    .replace(/\{\{\s*pick\s*:([^}]*)\}\}/gi, (m, list: string) => {
      const opts = list.split('|').map(s => s.trim()).filter(Boolean)
      return opts.length ? opts[Math.floor(rand() * opts.length)]! : m
    })
}
