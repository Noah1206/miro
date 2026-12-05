// 월드 폴더 → 검사 → 화면 번들 → DB(wc_worlds·wc_versions). 제작소 업로드(2단계)가 생기기 전 공식 월드용.
//   DATABASE_URL=... node tooling/worldchat/publish.mts <폴더> --creator <user uuid> [--slug x] [--public] [--dry]
// 검사(참조·tests)가 하나라도 실패하면 올리지 않는다. 같은 version 은 덮어쓰지 않는다(world.json version 을 올릴 것).
import { createRequire } from 'node:module'
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadWorld } from '../../apps/web/lib/worldchat/engine.ts'
import { diskFiles, lint, runTest } from './check.mts'

const root = resolve(import.meta.dirname, '../..')
const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
const dir = process.argv[2]
if (!dir) { console.error('사용: publish.mts <폴더> --creator <uuid> [--slug x] [--public] [--dry]'); process.exit(2) }

const files = diskFiles(dir)
const w = loadWorld(files, dir)
const { errors } = lint(w)
const fails = Object.keys(files).filter(p => /^tests\/[^/]+\.json$/.test(p)).flatMap(f => runTest(w, f).map(m => `${f}: ${m}`))
if (errors.length || fails.length) { for (const m of [...errors, ...fails]) console.error('✗', m); process.exit(1) }

// esbuild 는 저장소에 이미 깔린 것(직접 의존성 아님). 제작소 단계에서 apps/web 의존성으로 올린다.
const pnpm = join(root, 'node_modules/.pnpm')
const esbuildDir = readdirSync(pnpm).filter(d => /^esbuild@0\.2\d/.test(d)).sort().at(-1)
const esbuild = createRequire(import.meta.url)(join(pnpm, esbuildDir!, 'node_modules/esbuild'))

// 창작자 폴더에서 위로 올라가며 다른 react 사본을 잡지 않게 하나로 고정(두 사본이면 훅이 깨진다).
const REACT = { react: realpathSync(join(root, 'apps/web/node_modules/react')), 'react-dom': realpathSync(join(root, 'apps/web/node_modules/react-dom')) }

/** 역할마다 layout.jsx(+loading.jsx) → IIFE 하나. 허용 import 는 react·react-dom·같은 폴더 파일. */
async function bundle(pagesDir: string): Promise<string> {
  const abs = resolve(dir, pagesDir)
  const hasLoading = existsSync(join(abs, 'loading.jsx'))
  const entry = `import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Layout from './layout.jsx'
${hasLoading ? "import Loading from './loading.jsx'" : 'const Loading = null'}
function Root() {
  const [busy, setBusy] = useState(false)
  useEffect(() => miro.on('busy', setBusy), [])
  return React.createElement(React.Fragment, null, React.createElement(Layout),
    busy && Loading ? React.createElement('div', { style: { position: 'fixed', inset: 0 } }, React.createElement(Loading)) : null)
}
createRoot(document.getElementById('root')).render(React.createElement(Root))`
  const out = await esbuild.build({
    stdin: { contents: entry, resolveDir: abs, loader: 'jsx' }, bundle: true, write: false, format: 'iife', minify: true,
    jsx: 'automatic', loader: { '.jsx': 'jsx', '.js': 'jsx' }, nodePaths: [join(root, 'apps/web/node_modules')], alias: REACT,
    define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent',
    plugins: [{ name: 'only-react', setup(b: any) {
      b.onResolve({ filter: /^[^./]/ }, (a: any) => a.importer.includes('node_modules') || /^(react|react-dom)(\/|$)/.test(a.path) ? undefined : { errors: [{ text: `허용되지 않은 import: ${a.path} (react·react-dom·같은 폴더만)` }] })
    } }],
  })
  return out.outputFiles[0].text
}

const bundles: Record<string, string> = {}
for (const r of Object.values(w.roles)) if (r.pages) bundles[r.kind] = await bundle(r.pages)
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
