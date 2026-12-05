// 월드 폴더 자동 검사(AI 호출 없음) — 제작소 업로드 검사와 같은 코드(apps/web/lib/worldchat/check.ts)를 로컬에서.
//   node tooling/worldchat/check.mts <월드 폴더>...
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import type { WorldFiles } from '../../apps/web/lib/worldchat/engine.ts'
import './ts-hook.mts'
const { checkWorld } = await import('../../apps/web/lib/worldchat/check.ts')

const TEXT = /\.(json|js|jsx|md|txt|css)$/
/** 폴더 → 파일 지도. 그림 같은 바이너리는 경로만(내용 ''). */
export function diskFiles(dir: string): WorldFiles {
  const out: WorldFiles = {}
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (f.startsWith('.')) continue
      if (statSync(p).isDirectory()) walk(p)
      else out[relative(dir, p)] = TEXT.test(f) ? readFileSync(p, 'utf8') : ''
    }
  }
  walk(dir)
  return out
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let bad = 0
  const dirs = process.argv.slice(2).map(d => join(process.cwd(), d))
  process.chdir(join(import.meta.dirname, '../../apps/web')) // 화면 번들의 react 는 앱 것으로
  for (const dir of dirs) {
    const r = await checkWorld(diskFiles(dir))
    console.log(`\n■ ${r.world?.title ?? dir}  (${dir})`)
    for (const e of r.errors) console.log(`  ✗ ${e}`)
    for (const m of r.warnings) console.log(`  ! ${m}`)
    for (const t of r.tests) { console.log(`  ${t.fails.length ? '✗' : '✓'} ${t.file}`); for (const m of t.fails) console.log(`      ${m}`) }
    for (const [k, v] of Object.entries(r.bundles)) console.log(`  · 화면 ${k} ${(v.length / 1024).toFixed(0)}KB`)
    if (!r.ok) bad++
  }
  process.exit(bad ? 1 : 0)
}
