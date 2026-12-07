import { NextResponse } from 'next/server'
import { z } from 'zod'
import { currentUser } from '@/lib/auth'
import { takeUserQuota } from '@/lib/usage/user-quota'
import { setCurrentVersion, setWorldStatus, testStep, uploadWorld, worldVersions, type TestOp } from '@/lib/worldchat/studio'
import { createPoolLink, removeFromPool, worldPool } from '@/lib/worldchat/participants'

const Slug = z.string().regex(/^[a-z0-9-]{3,40}$/)
const Step = z.discriminatedUnion('op', [
  z.object({ op: z.literal('start') }),
  z.object({ op: z.literal('act'), id: z.string().max(80), args: z.record(z.string(), z.unknown()).optional(), as: z.object({ kind: z.string().max(40), name: z.string().max(40) }).optional() }),
  z.object({ op: z.literal('ai'), text: z.string().max(4000), calls: z.array(z.object({ id: z.string().max(80), args: z.record(z.string(), z.unknown()).optional() })).max(12) }),
  z.object({ op: z.literal('elapse'), hours: z.number().min(0).max(8760) }),
  z.object({ op: z.literal('set'), path: z.string().max(120), value: z.unknown() }),
  z.object({ op: z.literal('prompt'), input: z.string().max(1000), recent: z.array(z.object({ input: z.string().nullable(), text: z.string(), rejected: z.array(z.string()).optional() })).max(12) }),
])
const Body = z.discriminatedUnion('op', [
  z.object({ op: z.literal('upload'), files: z.record(z.string(), z.string()).optional(), assets: z.record(z.string(), z.string()).optional(), zip: z.string().max(80 * 1024 * 1024).optional() }),
  z.object({ op: z.literal('status'), slug: Slug, status: z.enum(['public', 'draft']) }),
  z.object({ op: z.literal('versions'), slug: Slug }),
  z.object({ op: z.literal('rollback'), slug: Slug, versionId: z.string().uuid() }),
  z.object({ op: z.literal('pool'), slug: Slug }),
  z.object({ op: z.literal('poolLink'), slug: Slug, kind: z.string().max(40) }),
  z.object({ op: z.literal('poolRemove'), slug: Slug, userId: z.string().uuid(), kind: z.string().max(40) }),
  z.object({ op: z.literal('test'), slug: Slug, life: z.unknown().optional(), step: Step, view: z.string().max(40).optional() }),
])

/** 월드챗 제작소 — 폴더 업로드(자동 검사 후 저장) · 공개 전환 · AI 비용 0 테스트. */
export async function POST(req: Request) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'invalid' }, { status: 400 })
  const b = parsed.data
  const headers = { 'cache-control': 'no-store' }
  if (b.op === 'upload') {
    // 검사·번들이 무겁다 — 업로드는 사람당 분당 6번, 하루 200번.
    if (!(await takeUserQuota(user.id, 'worldchat_upload', [{ ms: 60_000, max: 6 }, { ms: 86_400_000, max: 200 }]))) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers })
    return NextResponse.json(await uploadWorld(user.id, { files: b.files, assets: b.assets, zip: b.zip }), { headers })
  }
  if (b.op === 'versions') { const v = await worldVersions(user.id, b.slug); return v ? NextResponse.json({ versions: v }, { headers }) : NextResponse.json({ error: 'world' }, { status: 404, headers }) }
  if (b.op === 'rollback') return (await setCurrentVersion(user.id, b.slug, b.versionId)) ? NextResponse.json({ ok: true }, { headers }) : NextResponse.json({ error: 'version' }, { status: 404, headers })
  if (b.op === 'pool') { const p = await worldPool(user.id, b.slug); return p ? NextResponse.json({ pool: p }, { headers }) : NextResponse.json({ error: 'world' }, { status: 404, headers }) }
  if (b.op === 'poolLink') { const l = await createPoolLink(user.id, b.slug, b.kind); return l ? NextResponse.json(l, { headers }) : NextResponse.json({ error: 'kind' }, { status: 400, headers }) }
  if (b.op === 'poolRemove') return (await removeFromPool(user.id, b.slug, b.userId, b.kind)) ? NextResponse.json({ ok: true }, { headers }) : NextResponse.json({ error: 'world' }, { status: 404, headers })
  if (b.op === 'status') return (await setWorldStatus(user.id, b.slug, b.status)) ? NextResponse.json({ ok: true }, { headers }) : NextResponse.json({ error: 'world' }, { status: 404, headers })
  if (!(await takeUserQuota(user.id, 'worldchat_test', [{ ms: 60_000, max: 120 }]))) return NextResponse.json({ error: 'rate_limited' }, { status: 429, headers })
  const out = await testStep(user.id, b.slug, b.life, b.step as TestOp, b.view)
  return NextResponse.json(out, { status: out.ok ? 200 : out.error === 'world' ? 404 : 200, headers })
}
