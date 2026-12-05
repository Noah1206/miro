// 앱 코드(apps/web/lib/worldchat)는 확장자 없이 import 한다(Next 규칙). 도구를 node 로 바로 돌릴 때만 '.ts' 를 붙여 찾는다.
import { registerHooks } from 'node:module'
registerHooks({
  resolve(spec, ctx, next) {
    try { return next(spec, ctx) } catch (e) {
      if (/^\.\.?\//.test(spec) && !/\.[cm]?[jt]sx?$/.test(spec)) return next(spec + '.ts', ctx)
      throw e
    }
  },
})
