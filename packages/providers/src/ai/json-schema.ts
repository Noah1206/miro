import type { z } from 'zod'

type CheckDef = { check: string; format?: string; pattern?: RegExp; value?: number; minimum?: number; maximum?: number }

/**
 * JSON Schema for decoding-time enforcement (Gemini responseJsonSchema), using only the keywords Gemini documents.
 * String lengths, patterns and array lengths become descriptions instead; zod still validates all of it.
 * zod 4 내부 정의(_zod.def)를 읽는다 — 출력은 zod 3 판과 같게 유지(12/7 비교 확인).
 */
export function responseJsonSchema(schema: z.ZodType): Record<string, unknown> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const def = (schema as any)._zod.def
  const checks: CheckDef[] = (def.checks ?? []).map((c: { _zod: { def: CheckDef } }) => c._zod.def)
  const find = (kind: string) => checks.find(c => c.check === kind)
  switch (def.type) {
    case 'object': {
      const shape: Record<string, z.ZodType> = def.shape
      return { type: 'object', properties: Object.fromEntries(Object.entries(shape).map(([key, value]) => [key, responseJsonSchema(value)])),
        required: Object.keys(shape).filter(key => !shape[key]!.isOptional()),
        ...(def.catchall?._zod.def.type === 'never' ? { additionalProperties: false } : {}) }
    }
    case 'array': {
      // Measured 2026-09-24: gemini-3.8-flash rejects these schemas with nested bounded arrays (HTTP 400), so bounds are hints.
      const min = find('min_length')?.minimum, max = find('max_length')?.maximum
      const hint = min && max ? `${min} to ${max} items` : max ? `at most ${max} items` : min ? `at least ${min} items` : null
      return { type: 'array', items: responseJsonSchema(def.element), ...(hint ? { description: hint } : {}) }
    }
    case 'string': {
      const hints = checks.flatMap(c => c.check === 'max_length' ? [`at most ${c.maximum} characters`]
        : c.check === 'string_format' && c.format === 'regex' ? [`matches ${c.pattern}`] : [])
      return { type: 'string', ...(checks.some(c => c.check === 'string_format' && c.format === 'datetime') ? { format: 'date-time' } : {}),
        ...(hints.length ? { description: hints.join('; ') } : {}) }
    }
    case 'number': {
      const min = find('greater_than')?.value, max = find('less_than')?.value
      return { type: checks.some(c => c.check === 'number_format' && /int/.test(c.format ?? '')) ? 'integer' : 'number',
        ...(min === undefined ? {} : { minimum: min }), ...(max === undefined ? {} : { maximum: max }) }
    }
    case 'boolean': return { type: 'boolean' }
    case 'enum': return { type: 'string', enum: Object.values(def.entries) }
    case 'literal': return { type: typeof def.values[0], enum: [def.values[0]] }
    case 'optional': return responseJsonSchema(def.innerType)
    case 'nullable': return { anyOf: [responseJsonSchema(def.innerType), { type: 'null' }] }
    // 실패 시 기본값(catch·default)은 안쪽 모양 그대로.
    case 'catch': case 'default': return responseJsonSchema(def.innerType)
    // 파이프: 전처리(preprocess = 변환→스키마)는 뒤쪽 스키마, 나머지(.transform·.pipe)는 받는 쪽(앞) 모양.
    case 'pipe': return responseJsonSchema(def.in._zod.def.type === 'transform' ? def.out : def.in)
    case 'record': return { type: 'object', additionalProperties: responseJsonSchema(def.valueType) }
    case 'union': return { anyOf: def.options.map((option: z.ZodType) => responseJsonSchema(option)) }
    case 'null': return { type: 'null' }
    // 모양을 정하지 않은 칸(unknown·any)은 제약 없이 — zod 가 받은 뒤 검사한다.
    case 'unknown': case 'any': return {}
    default: throw new Error(`responseJsonSchema: unsupported ${def.type}`)
  }
}
