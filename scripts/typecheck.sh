#!/bin/sh
# 타입 검사 한 번에 — 패키지·테스트·웹·관리자. TypeScript 7(네이티브)로 돌린다(5.9 로는 20초 넘게 걸리던 것이 2초쯤).
# Next 빌드와 편집기는 JS API 가 필요해 typescript 5.9 를 그대로 쓴다. 두 버전이 다르게 판단하면: pnpm typecheck --ts5
cd "$(dirname "$0")/.." || exit 1
TSC="node node_modules/typescript-native/bin/tsc"
[ "$1" = --ts5 ] && TSC="node node_modules/typescript/bin/tsc"
fail=0
$TSC -b --pretty false || fail=1
# 하나가 실패해도 끝까지 돌려 오류를 모두 보여 준다.
for p in tsconfig.tests.json apps/web/tsconfig.json apps/admin/tsconfig.json; do
  $TSC --noEmit --incremental false -p "$p" --pretty false || fail=1
done
exit $fail
