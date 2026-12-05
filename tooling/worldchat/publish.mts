// 월드 폴더 → 검사 → 화면 번들 → DB(wc_worlds·wc_versions). 제작소 업로드(2단계)가 생기기 전 공식 월드용.
//   DATABASE_URL=... node tooling/worldchat/publish.mts <폴더> --creator <user uuid> [--slug x] [--public] [--dry]
// 검사(참조·tests)가 하나라도 실패하면 올리지 않는다. 같은 version 은 덮어쓰지 않는다(world.json version 을 올릴 것).
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import './ts-hook.mts'
const { checkWorld } = await import('../../apps/web/lib/worldchat/check.ts')
import { diskFiles } from './check.mts'

const root = resolve(import.meta.dirname, '../..')
const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
const dir = process.argv[2]
if (!dir) { console.error('사용: publish.mts <폴더> --creator <uuid> [--slug x] [--public] [--dry]'); process.exit(2) }

// 번들의 react 는 앱 것으로(checkWorld 가 cwd 의 package.json 기준으로 찾는다)
process.chdir(join(root, 'apps/web'))
const files = diskFiles(resolve(root, dir))
const report = await checkWorld(files)
if (!report.ok) { for (const m of [...report.errors, ...report.tests.flatMap(t => t.fails.map(f => `${t.file}: ${f}`))]) console.error('✗', m); process.exit(1) }
const w = { world: report.world }
const bundles = report.bundles
for (const [k, v] of Object.entries(bundles)) console.log(`  ${k}: ${(v.length / 1024).toFixed(0)}KB`)

if (process.argv.includes('--dry')) { console.log('검사·번들 통과(--dry, DB 안 씀)'); process.exit(0) }
const creator = arg('--creator')
if (!creator || !process.env.DATABASE_URL) { console.error('--creator 와 DATABASE_URL 이 필요하다'); process.exit(2) }

const postgres = createRequire(join(root, 'packages/db/package.json'))('postgres')
const sql = postgres(process.env.DATABASE_URL, { max: 1 })
const slug = arg('--slug') ?? w.world.id
const textFiles = Object.fromEntries(Object.entries(files).filter(([, v]) => v !== ''))
try {
  await sql.begin(async (tx: any) => {
    const [world] = await tx`insert into wc_worlds (creator_id, slug, title, adult, status)
      values (${creator}, ${slug}, ${w.world.title ?? slug}, ${!!w.world.adult || Object.keys(files).some(p => p.startsWith('assets/unveil/'))}, ${process.argv.includes('--public') ? 'public' : 'draft'})
      on conflict (slug) do update set title = excluded.title, adult = excluded.adult, updated_at = now()
      returning id, creator_id`
    if (world.creator_id !== creator) throw new Error(`slug ${slug} 는 다른 제작자의 월드`)
    const [ver] = await tx`insert into wc_versions (world_id, version, files, bundles, check_report)
      values (${world.id}, ${String(w.world.version ?? '0.0.0')}, ${tx.json(textFiles)}, ${tx.json(bundles)}, ${tx.json({ errors: [], tests: 'pass' })})
      returning id`
    await tx`update wc_worlds set current_version_id = ${ver.id}, updated_at = now() where id = ${world.id}`
    console.log(`올림: /w/${slug}  (version ${w.world.version}, ${ver.id})`)
  })
} finally { await sql.end() }
