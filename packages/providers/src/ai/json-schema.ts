import type { ZodTypeAny } from 'zod'

type Check = { kind: string; value?: number; regex?: RegExp }

/**
 * JSON Schema for decoding-time enforcement (Gemini responseJsonSchema), using only the keywords Gemini documents.
 * String lengths, patterns and array lengths become descriptions instead; zod still validates all of it.
 */
export function responseJsonSchema(schema: ZodTypeAny): Record<string, unknown> {
  const def = schema._def
  const checks: Check[] = def.checks ?? []
  const check = (kind: string) => checks.find(c => c.kind === kind)?.value
  switch (def.typeName) {
    case 'ZodObject': {
      const shape: Record<string, ZodTypeAny> = def.shape()
      return { type: 'object', properties: Object.fromEntries(Object.entries(shape).map(([key, value]) => [key, responseJsonSchema(value)])),
        required: Object.keys(shape).filter(key => !shape[key]!.isOptional()),
        ...(def.unknownKeys === 'strict' ? { additionalProperties: false } : {}) }
    }
    case 'ZodArray': {
      // Measured 2026-09-24: gemini-3.8-flash rejects these schemas with nested bounded arrays (HTTP 400), so bounds are hints.
      const min: number | undefined = def.minLength?.value, max: number | undefined = def.maxLength?.value
      const hint = min && max ? `${min} to ${max} items` : max ? `at most ${max} items` : min ? `at least ${min} items` : null
      return { type: 'array', items: responseJsonSchema(def.type), ...(hint ? { description: hint } : {}) }
    }
    case 'ZodString': {
      const hints = checks.flatMap(c => c.kind === 'max' ? [`at most ${c.value} characters`] : c.kind === 'regex' ? [`matches ${c.regex}`] : [])
      return { type: 'string', ...(checks.some(c => c.kind === 'datetime') ? { format: 'date-time' } : {}),
        ...(hints.length ? { description: hints.join('; ') } : {}) }
    }
    case 'ZodNumber': return { type: checks.some(c => c.kind === 'int') ? 'integer' : 'number',
      ...(check('min') === undefined ? {} : { minimum: check('min') }), ...(check('max') === undefined ? {} : { maximum: check('max') }) }
    case 'ZodBoolean': return { type: 'boolean' }
    case 'ZodEnum': return { type: 'string', enum: def.values }
    case 'ZodLiteral': return { type: typeof def.value, enum: [def.value] }
    case 'ZodOptional': return responseJsonSchema(def.innerType)
    case 'ZodNullable': return { anyOf: [responseJsonSchema(def.innerType), { type: 'null' }] }
    // 전처리·검사 래퍼는 받는 모양이 안쪽 스키마와 같다.
    case 'ZodEffects': return responseJsonSchema(def.schema)
    // 12/7 대사 전체 모양(SimulationProposal)도 바꾸려고 — 실패 시 기본값(catch·default)·파이프(받는 쪽 모양)는 안쪽 모양 그대로.
    case 'ZodCatch': case 'ZodDefault': return responseJsonSchema(def.innerType)
    case 'ZodPipeline': return responseJsonSchema(def.in)
    case 'ZodRecord': return { type: 'object', additionalProperties: responseJsonSchema(def.valueType) }
    case 'ZodUnion': return { anyOf: def.options.map((option: ZodTypeAny) => responseJsonSchema(option)) }
    case 'ZodNull': return { type: 'null' }
    // 모양을 정하지 않은 칸(unknown·any)은 제약 없이 — zod 가 받은 뒤 검사한다.
    case 'ZodUnknown': case 'ZodAny': return {}
    case 'ZodDiscriminatedUnion': return { anyOf: def.options.map((option: ZodTypeAny) => responseJsonSchema(option)) }
    default: throw new Error(`responseJsonSchema: unsupported ${def.typeName}`)
  }
}
