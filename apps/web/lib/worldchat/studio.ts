// 월드챗 제작소 — 업로드(폴더) → 자동 검사 → 버전 저장, 공개 전환, 템플릿, AI 비용 0 테스트.
// 테스트 삶은 브라우저가 들고 다닌다(서버는 한 번 계산만, 저장·워든 없음). 실제 세이브와 섞이지 않는다.
import { and, desc, eq, sql } from 'drizzle-orm'
import { deflateRawSync, crc32 } from 'node:zlib'
import { db, wcLives, wcVersions, wcWorlds } from '@miro/db'
import { checkWorld, type CheckReport } from './check'
import {
  Rejected, applyAiTurn, elapse, forceSet, loadWorld, ready, startLife, userAct, viewState,
  type Actor, type Life, type World, type WorldFiles,
} from './engine'
import { buildWorldPrompt, type LogTurn } from './prompt'

type Json = any
export const LIMITS = { files: 400, fileBytes: 512 * 1024, totalBytes: 4 * 1024 * 1024 }
const TEXT = /\.(json|js|jsx|md|txt|css)$/i
const TEMPLATE_SLUG = 'red-tower'

/** 브라우저가 보낸 경로 정리: 앞의 공통 폴더 제거, .. ·절대 경로·숨김 파일 거부, 텍스트만. */
export function normalizeFiles(raw: Record<string, string>): { files: WorldFiles; errors: string[] } {
  const errors: string[] = []
  const entries = Object.entries(raw).map(([p, v]) => [p.replace(/\\/g, '/').replace(/^\/+/, ''), v] as const)
  const tops = new Set(entries.map(([p]) => p.split('/')[0]))
  const strip = tops.size === 1 && entries.every(([p]) => p.includes('/')) && !entries.some(([p]) => p === 'world.json')
  const files: WorldFiles = {}
  let total = 0
  for (const [p0, v] of entries) {
    const p = strip ? p0.split('/').slice(1).join('/') : p0
    if (!p || p.split('/').some(s => s === '..' || s.startsWith('.'))) continue
    if (!TEXT.test(p)) continue // 그림 등 에셋은 아직 받지 않는다(에셋 업로드는 다음 단계)
    if (typeof v !== 'string') { errors.push(`${p}: 글자 파일이 아님`); continue }
    const bytes = Buffer.byteLength(v)
    if (bytes > LIMITS.fileBytes) errors.push(`${p}: 파일이 너무 큼(${Math.round(bytes / 1024)}KB > ${LIMITS.fileBytes / 1024}KB)`)
    total += bytes
    files[p] = v
  }
  if (Object.keys(files).length > LIMITS.files) errors.push(`파일이 너무 많음(${Object.keys(files).length} > ${LIMITS.files})`)
  if (total > LIMITS.totalBytes) errors.push(`전체 크기 초과(${Math.round(total / 1024)}KB > ${LIMITS.totalBytes / 1024}KB)`)
  return { files, errors }
}

const slugOf = (id: unknown) => String(id ?? '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
const reportView = (r: CheckReport) => ({ ok: r.ok, errors: r.errors, warnings: r.warnings, tests: r.tests, roles: Object.keys(r.bundles) })

export type UploadResult = { ok: boolean; slug?: string; version?: string; created?: boolean; error?: string; report: ReturnType<typeof reportView> | null }

/** 업로드 한 번. 검사를 모두 통과해야 저장한다. 같은 slug 는 내 월드일 때만 새 버전으로(버전 문자열은 새로워야 한다). */
export async function uploadWorld(userId: string, raw: Record<string, string>): Promise<UploadResult> {
  const { files, errors } = normalizeFiles(raw)
  if (errors.length) return { ok: false, error: 'limits', report: { ok: false, errors, warnings: [], tests: [], roles: [] } }
  const report = await checkWorld(files)
  const view = reportView(report)
  if (!report.ok) return { ok: false, error: 'check_failed', report: view }
  const meta = report.world ?? {}
  // 성인 월드 = 본인인증·언베일 게이트(4단계) 전까지 받지 않는다.
  if (meta.adult) return { ok: false, error: 'adult_not_yet', report: view }
  const slug = slugOf(meta.id)
  if (slug.length < 3) return { ok: false, error: 'slug', report: { ...view, ok: false, errors: ['world.json id 는 영문 소문자·숫자·- 로 3자 이상'] } }
  const version = String(meta.version ?? '').trim().slice(0, 40)
  if (!version) return { ok: false, error: 'version', report: { ...view, ok: false, errors: ['world.json version 이 없음'] } }
  const title = String(meta.title ?? slug).slice(0, 80)

  return db.transaction(async tx => {
    let [world] = await tx.select().from(wcWorlds).where(eq(wcWorlds.slug, slug)).for('update')
    let created = false
    if (world && world.creatorId !== userId) return { ok: false, error: 'slug_taken', report: { ...view, ok: false, errors: [`'${slug}' 은 다른 제작자가 쓰는 id — world.json id 를 바꿔 주세요`] } }
    if (!world) { [world] = await tx.insert(wcWorlds).values({ creatorId: userId, slug, title }).returning(); created = true }
    const [dup] = await tx.select({ id: wcVersions.id }).from(wcVersions).where(and(eq(wcVersions.worldId, world!.id), eq(wcVersions.version, version)))
    if (dup) return { ok: false, error: 'version_exists', report: { ...view, ok: false, errors: [`버전 ${version} 은 이미 올렸어요 — world.json version 을 올려 주세요`] } }
    const [ver] = await tx.insert(wcVersions).values({ worldId: world!.id, version, files, bundles: report.bundles,
      checkReport: { errors: report.errors, warnings: report.warnings, tests: report.tests } }).returning({ id: wcVersions.id })
    await tx.update(wcWorlds).set({ currentVersionId: ver!.id, title, updatedAt: new Date() }).where(eq(wcWorlds.id, world!.id))
    return { ok: true, slug, version, created, report: view }
  })
}

export async function myWorlds(userId: string) {
  const rows = await db.select({ slug: wcWorlds.slug, title: wcWorlds.title, status: wcWorlds.status, updatedAt: wcWorlds.updatedAt, version: wcVersions.version, report: wcVersions.checkReport,
    players: sql<number>`(select count(*)::int from ${wcLives} where ${wcLives.worldId} = ${wcWorlds.id})` })
    .from(wcWorlds).leftJoin(wcVersions, eq(wcVersions.id, wcWorlds.currentVersionId))
    .where(eq(wcWorlds.creatorId, userId)).orderBy(desc(wcWorlds.updatedAt))
  return rows.map(r => ({ ...r, updatedAt: r.updatedAt.toISOString(), warnings: ((r.report as { warnings?: string[] } | null)?.warnings ?? []).length }))
}

export async function setWorldStatus(userId: string, slug: string, status: 'public' | 'draft') {
  const [row] = await db.update(wcWorlds).set({ status, updatedAt: new Date() })
    .where(and(eq(wcWorlds.slug, slug), eq(wcWorlds.creatorId, userId))).returning({ slug: wcWorlds.slug })
  return !!row
}

// ── 템플릿: 공식 예제 월드의 현재 버전을 zip 으로(압축 deflate, 외부 라이브러리 없음) ──
export function zip(files: Record<string, string>, root = 'my-world'): Buffer {
  const parts: Buffer[] = [], central: Buffer[] = []
  let offset = 0
  for (const [path, text] of Object.entries(files).sort()) {
    const name = Buffer.from(`${root}/${path}`, 'utf8'), data = Buffer.from(text, 'utf8'), packed = deflateRawSync(data), crc = crc32(data)
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8)
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26)
    const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10)
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(packed.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42)
    parts.push(local, name, packed); central.push(cen, name)
    offset += 30 + name.length + packed.length
  }
  const cd = Buffer.concat(central)
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10)
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, cd, end])
}

export async function templateZip(): Promise<Buffer | null> {
  const [row] = await db.select({ files: wcVersions.files }).from(wcWorlds).innerJoin(wcVersions, eq(wcVersions.id, wcWorlds.currentVersionId)).where(eq(wcWorlds.slug, TEMPLATE_SLUG))
  return row ? zip(row.files) : null
}

// ── AI 비용 0 테스트 ────────────────────────────────────
const testCache = new Map<string, World>()
async function myWorld(userId: string, slug: string) {
  const [row] = await db.select({ versionId: wcWorlds.currentVersionId, files: wcVersions.files, bundles: wcVersions.bundles })
    .from(wcWorlds).innerJoin(wcVersions, eq(wcVersions.id, wcWorlds.currentVersionId))
    .where(and(eq(wcWorlds.slug, slug), eq(wcWorlds.creatorId, userId)))
  if (!row) return null
  await ready()
  let w = testCache.get(row.versionId!)
  if (!w) { w = loadWorld(row.files, row.versionId!); if (testCache.size > 30) testCache.clear(); testCache.set(row.versionId!, w) }
  return { w, bundles: row.bundles, versionId: row.versionId! }
}

export async function testBundles(userId: string, slug: string) {
  const m = await myWorld(userId, slug)
  if (!m) return null
  return { bundles: m.bundles, roles: Object.values(m.w.roles).map(r => ({ kind: r.kind as string, label: (r.label ?? r.kind) as string, canDo: (r.can_do ?? []) as string[] })),
    actions: Object.values(m.w.actions).map(a => ({ id: a.id as string, description: (a.description ?? '') as string, args: a.args ?? {}, by: a.by ?? [] })) }
}

export type TestOp =
  | { op: 'start' }
  | { op: 'act'; id: string; args?: Json; as?: { kind: string; name: string } }
  | { op: 'ai'; text: string; calls: { id: string; args?: Json }[] }
  | { op: 'elapse'; hours: number }
  | { op: 'set'; path: string; value: Json }
  | { op: 'prompt'; input: string; recent: LogTurn[] }

/** 테스트 한 걸음. life 는 브라우저가 들고 온 테스트 삶(신뢰하지 않아도 되는 이유: 저장·워든·다른 유저와 무관). */
export async function testStep(userId: string, slug: string, life: Json, step: TestOp, viewKind = 'player') {
  const m = await myWorld(userId, slug)
  if (!m) return { ok: false as const, error: 'world' }
  const { w } = m
  try {
    if (step.op === 'start') { const l = startLife(w, 1); return { ok: true as const, life: l, view: viewState(w, l, viewKind), applied: l.applied, rejected: l.rejected, notified: l.notified } }
    if (!life || typeof life !== 'object' || !life.state) return { ok: false as const, error: 'life' }
    const l = structuredClone(life) as Life
    const notifiedBefore = l.notified?.length ?? 0
    let text: string | null = null
    if (step.op === 'prompt') {
      const p = buildWorldPrompt(w, l, step.input, step.recent ?? [])
      return { ok: true as const, prompt: { ...p, approxTokens: Math.ceil((p.system.length + p.prompt.length) / 1.8) } }
    }
    if (step.op === 'act') {
      const actor: Actor = step.as && step.as.kind !== 'player' ? { kind: step.as.kind, name: step.as.name || '테스트 참여자' } : { kind: 'player', name: 'player' }
      userAct(w, l, step.id, step.args ?? {}, actor)
    } else if (step.op === 'ai') { applyAiTurn(w, l, { text: step.text, calls: step.calls ?? [] }); text = step.text }
    else if (step.op === 'elapse') elapse(w, l, Math.max(0, Math.min(Number(step.hours) || 0, 24 * 365)))
    else if (step.op === 'set') { forceSet(w, l, step.path, step.value); l.applied = [{ var: step.path, op: 'set', value: step.value }]; l.rejected = [] }
    return { ok: true as const, life: l, view: viewState(w, l, viewKind), text, applied: l.applied, rejected: l.rejected, notified: l.notified.slice(notifiedBefore), warden: l.warden }
  } catch (e) {
    if (e instanceof Rejected) return { ok: false as const, error: 'rejected', reason: e.message }
    return { ok: false as const, error: 'failed', reason: (e as Error).message.slice(0, 300) }
  }
}
