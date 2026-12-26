#!/bin/sh
# 전체 테스트: DB 를 안 쓰는 것은 동시에, DB 를 함께 쓰는 것(vitest.config.ts 의 DB_TESTS)은 한 파일씩.
# 앞 묶음이 실패해도 뒤 묶음까지 돌려 실패를 모두 보여 준다. 파일을 주면(pnpm test <파일>) 예전처럼 그 파일만.
cd "$(dirname "$0")/.." || exit 1
[ $# -gt 0 ] && exec node_modules/.bin/vitest run "$@"
fail=0
MIRO_TESTS=unit node_modules/.bin/vitest run || fail=1
MIRO_TESTS=db node_modules/.bin/vitest run || fail=1
exit $fail
