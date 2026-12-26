import { and, desc, eq, notInArray } from 'drizzle-orm'
import { characterVersions, db } from '@miro/db'
import { observe } from '@/lib/observe'

/** 12/26 저장할 때마다 남기는 이전 판 — 작품마다 최근 10개. 폼의 글자 칸을 그대로 두었다가 편집 화면이 다시 채운다(draft-storage restoreEdit). */
const KEEP = 10
const SKIP = new Set(['intent', 'creationId', 'previousVersion', 'changeNote', 'keptImages', 'imageOrder'])
type Entries = Array<[string, string]>

/** 폼 → 보관할 칸. 새로 올린 사진은 저장된 주소(images)로 바꿔 넣는다. */
export function versionEntries(form: FormData, images: string[]): Entries {
  const out: Entries = []
  form.forEach((v, k) => { if (typeof v === 'string' && !SKIP.has(k) && !k.startsWith('$')) out.push([k, v]) })
  for (const url of images) out.push(['keptImages', url], ['imageOrder', 'existing'])
  return out
}
const parsePrevious = (raw: FormDataEntryValue | null): Entries | null => {
  try {
    const x = JSON.parse(typeof raw === 'string' ? raw : 'null') as unknown
    return Array.isArray(x) && x.length > 0 && x.length < 5000 && x.every(e => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && typeof e[1] === 'string') ? x as Entries : null
  } catch { return null }
}

/** 저장이 끝난 뒤에 부른다 — 실패해도 저장은 그대로다. 첫 판이면 바꾸기 전 글(previousVersion)도 함께 남긴다. */
export async function keepVersion(characterId: string, form: FormData, images: string[]): Promise<void> {
  try {
    const entries = versionEntries(form, images)
    const [last] = await db.select({ entries: characterVersions.entries }).from(characterVersions).where(eq(characterVersions.characterId, characterId)).orderBy(desc(characterVersions.createdAt)).limit(1)
    if (last && JSON.stringify(last.entries) === JSON.stringify(entries)) return
    const previous = last ? null : parsePrevious(form.get('previousVersion'))
    const now = Date.now()
    await db.insert(characterVersions).values([...(previous ? [{ characterId, entries: previous, createdAt: new Date(now - 1000) }] : []), { characterId, entries, createdAt: new Date(now) }])
    const recent = db.select({ id: characterVersions.id }).from(characterVersions).where(eq(characterVersions.characterId, characterId)).orderBy(desc(characterVersions.createdAt)).limit(KEEP)
    await db.delete(characterVersions).where(and(eq(characterVersions.characterId, characterId), notInArray(characterVersions.id, recent)))
  } catch (e) { observe('character.version_failed', { characterId, error: (e as Error).message }) }
}
