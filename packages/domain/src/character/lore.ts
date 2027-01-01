/**
 * 로어북 — 캐릭터가 알고 있지만 매 턴 실어 보낼 필요는 없는 배경 지식.
 * "민준이 누구야?" 처럼 물어봤을 때만 그 항목이 프롬프트에 붙는다.
 *
 * 성격은 매 턴 들어가고(정체성), 로어는 불렸을 때만 들어간다(지식). 이 구분이 핵심이다 —
 * 전부 매 턴 실으면 예산을 먹고, 안 실으면 캐릭터가 자기 세계를 모른다.
 */
export type LoreEntry = {
  /** 이 항목을 불러내는 낱말. 비어 있으면 항상 후보(always 항목). */
  keywords: string[]
  content: string
  /** 11/12 항목 이름(만든 사람이 알아보는 제목, AI 에도 머리말로 간다). */
  name?: string
  /** 11/12 이 시작 설정으로 연 방에서만 쓴다. 없으면 모든 시작 설정. */
  scene?: string
  /** 12/8 끄는 키워드(에덴·우마이) — 이 말이 보이면 키워드가 걸려도(항상 항목이어도) 싣지 않는다. 켜는 키워드보다 우선. */
  exclude?: string[]
  /** 12/8 검색 범위(에덴 '최근 N턴', 우마이 0~5) — 이번 입력 + 최근 N턴에서 찾는다. 없으면 3턴. 0 = 이번 입력만. */
  depth?: number
  /** 12/8 함께 부를 항목 이름(루나톡 상위 로어북·우마이 의존) — 이 항목이 실리면 그 항목도 같이. */
  parent?: string
  /** 12/8 화면 효과(우마이): 이 항목이 불린 턴에 대화방에 비·눈·낙엽·벚꽃. */
  effect?: LoreEffect
  /** 12/8 에덴 로어북 폴더 — 만드는 사람이 묶어 보는 이름(AI 와 무관). */
  folder?: string
}
export const LORE_EFFECTS = ['rain', 'snow', 'leaves', 'sakura'] as const
export type LoreEffect = (typeof LORE_EFFECTS)[number]

// 11/12 크랙(400자·키워드 5개)·베이비챗(한 턴 5~15개)보다 넉넉하게: 40항목·600자·키워드 8개, 한 턴 기본 6개(만든 사람이 1~20 으로 고른다).
// 1/1 사용자(어디보다 많은 분량): 100 → 500항목, 본문 3,000 → 40,000자(모두 합쳐 100만 자). 긴 본문은 AI 에 가까운 문단만 실린다(long-settings.ts).
// 12/8 다른 플랫폼 이식: 본문 600 → 3,000자(우마이 3,000·베이비 500·크랙 400), 검색 범위 최대 10턴.
export const LORE_LIMITS = { entries: 500, keywords: 8, keywordLength: 24, content: 40_000, total: 1_000_000, selected: 6, selectedMax: 20, name: 20, scene: 12, depth: 10 } as const
export const loreLimit = (n: unknown) => Math.max(1, Math.min(LORE_LIMITS.selectedMax, Math.round(typeof n === 'number' && Number.isFinite(n) ? n : LORE_LIMITS.selected)))

/**
 * 이번 턴에 실을 항목.
 *
 * keywords 가 빈 항목은 언제나 실린다(세계관 상수). 나머지는 겹치는 키워드 수로 정렬한다.
 * 같은 수면 먼저 적은 항목이 앞선다 — 만든 사람의 순서가 중요도다.
 */
export function selectLore(entries: LoreEntry[], query: string, limit: number = LORE_LIMITS.selected, scope?: { input: string; recent: string[] }): LoreEntry[] {
  return explainLore(entries, query, limit, scope).picked
}

/** 12/26 고른 까닭까지 — on: 실린 항목과 걸린 키워드(빈 배열 = 항상 실림·함께 부른 항목), cut: 걸렸지만 한 턴 개수에 밀린 항목. */
export type LorePick = { picked: LoreEntry[]; on: Array<{ entry: LoreEntry; words: string[]; joined?: true }>; cut: Array<{ entry: LoreEntry; words: string[] }> }
export function explainLore(entries: LoreEntry[], query: string, limit: number = LORE_LIMITS.selected, scope?: { input: string; recent: string[] }): LorePick {
  // 12/8 항목마다 검색 범위가 다를 수 있다 — scope 가 있으면 '이번 입력 + 최근 depth 턴(메시지 2개씩)', 없으면 넘겨받은 query 그대로.
  const base = normalizeQuery(query)
  const haystackOf = (e: LoreEntry) => scope && e.depth !== undefined
    ? normalizeQuery([...scope.recent.slice(e.depth > 0 ? -e.depth * 2 : scope.recent.length), scope.input].join('\n'))
    : base
  const blocked = (e: LoreEntry) => !!e.exclude?.some((k) => hits(k, haystackOf(e)))
  const always = entries.filter((e) => e.keywords.length === 0 && !blocked(e))
  const scored = entries
    .map((e, order) => ({ e, order, words: e.keywords.filter((k) => hits(k, haystackOf(e))) }))
    .filter((x) => x.e.keywords.length > 0 && x.words.length > 0 && !blocked(x.e))
    .sort((a, b) => b.words.length - a.words.length || a.order - b.order)
    .map((x) => ({ entry: x.e, words: x.words }))
  const wanted = [...always.map((entry) => ({ entry, words: [] as string[] })), ...scored]
  const on = wanted.slice(0, limit), picked = on.map((x) => x.entry)
  // 함께 부를 항목 — 고른 항목이 가리키는 이름을 한 단계만 덧붙인다(끄는 키워드에 걸린 건 빼고, 최대 3개 더).
  const extra = picked.flatMap((e) => (e.parent ? entries.filter((x) => x.name === e.parent && !picked.includes(x) && !blocked(x)) : []))
  const joined = [...new Set(extra)].slice(0, 3)
  return { picked: [...picked, ...joined], on: [...on, ...joined.map((entry) => ({ entry, words: [] as string[], joined: true as const }))], cut: wanted.slice(limit).filter((x) => !joined.includes(x.entry)) }
}

/**
 * 한국어는 조사가 낱말에 붙는다 — "민준이가", "민준한테", "민준." 이 모두 "민준" 을 불러야 한다.
 * terms() 의 낱말 분리는 조사를 완전히 떼지 못하고 한 글자 낱말을 버리므로(기억 검색은 부분일치라
 * 괜찮았다), 여기서는 구분자를 지운 문자열에 대고 부분일치로 찾는다.
 */
function normalizeQuery(query: string): string {
  return query.toLowerCase().replace(/[\s,.!?~·、。'"“”()\[\]]+/g, '')
}

/** "민준 형" 처럼 여러 낱말인 키워드는 조각 하나만 걸려도 부른다. */
function hits(keyword: string, haystack: string): boolean {
  const parts = keyword.toLowerCase().split(/[\s,]+/).map((p) => normalizeQuery(p)).filter(Boolean)
  return parts.some((p) => haystack.includes(p))
}

/** 저장 전 정리. 빈 항목과 한도 초과를 여기서 자른다 — 폼과 시드가 같은 규칙을 쓴다. */
export function normalizeLore(input: unknown): LoreEntry[] {
  if (!Array.isArray(input)) return []
  let total = 0
  return input
    .map((raw) => {
      if (!raw || typeof raw !== 'object') return null
      const o = raw as { keywords?: unknown; content?: unknown; name?: unknown; scene?: unknown; exclude?: unknown; depth?: unknown; parent?: unknown; effect?: unknown; folder?: unknown }
      const content = typeof o.content === 'string' ? o.content.trim().slice(0, LORE_LIMITS.content) : ''
      if (!content) return null
      const keywords = Array.isArray(o.keywords)
        ? [...new Set(o.keywords.filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim().slice(0, LORE_LIMITS.keywordLength)).filter(Boolean))].slice(0, LORE_LIMITS.keywords)
        : []
      const name = typeof o.name === 'string' ? o.name.trim().slice(0, LORE_LIMITS.name) : ''
      const scene = typeof o.scene === 'string' ? o.scene.trim().slice(0, LORE_LIMITS.scene) : ''
      const exclude = Array.isArray(o.exclude)
        ? [...new Set(o.exclude.filter((k): k is string => typeof k === 'string').map((k) => k.trim().slice(0, LORE_LIMITS.keywordLength)).filter(Boolean))].slice(0, LORE_LIMITS.keywords)
        : []
      const depth = typeof o.depth === 'number' && Number.isFinite(o.depth) ? Math.max(0, Math.min(LORE_LIMITS.depth, Math.round(o.depth))) : undefined
      const parent = typeof o.parent === 'string' ? o.parent.trim().slice(0, LORE_LIMITS.name) : ''
      return { keywords, content, ...(name ? { name } : {}), ...(scene ? { scene } : {}), ...(exclude.length ? { exclude } : {}), ...(depth !== undefined ? { depth } : {}), ...(parent && parent !== name ? { parent } : {}), ...((LORE_EFFECTS as readonly unknown[]).includes(o.effect) ? { effect: o.effect as LoreEffect } : {}), ...(typeof o.folder === 'string' && o.folder.trim() ? { folder: o.folder.trim().slice(0, 20) } : {}) }
    })
    .filter((e): e is LoreEntry => e !== null)
    .slice(0, LORE_LIMITS.entries)
    .filter((e) => (total += e.content.length) <= LORE_LIMITS.total)
}
