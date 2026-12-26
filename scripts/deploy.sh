#!/bin/zsh
# 원본은 저장소 scripts/deploy.sh, 실제로 도는 것은 ~/miro-prod-ops/deploy.sh — 고치면 cp 로 옮겨야 적용된다.
# 미로 맥 운영 배포 — 작업 저장소(~/Desktop/Miro)의 main 을 가져와 빌드하고, 빌드가 성공했을 때만 서버를 다시 켠다.
# 12/24 웹·관리자 모두 서비스 중이 아닌 쪽 폴더(.next-a ↔ .next-b)에 빌드하고 재시작할 때 바꿔 끼운다. 전엔 돌고 있는 서버의 폴더에 바로 빌드해
# 화면 파일이 10~20초 사라졌고, 그때 연 사람은 '불러오는 중'에서 멈췄다. 지금 쓰는 폴더는 web-dist·admin-dist 에 적고 start-*.sh 가 읽는다.
# 빌드 결과물에 폴더 이름이 박히므로, 빌드한 뒤 폴더 이름을 바꾸면 서버가 깨진다.
set -e
export PATH=$HOME/.nvm/versions/node/v24.18.0/bin:/opt/homebrew/bin:/usr/bin:/bin
O=$HOME/miro-prod-ops
# 배포는 한 번에 하나만 — 겹치면 방금 바꿔 끼워 서비스 중인 폴더를 다음 배포가 지운다.
zmodload zsh/system; : >> $O/deploy.lock
zsystem flock -t 900 $O/deploy.lock || { echo "멈춤: 다른 배포가 15분 넘게 끝나지 않음"; exit 1 }
cd $HOME/miro-prod
if [[ -n "$MIRO_DEPLOY_FROM" ]]; then git fetch -q "$MIRO_DEPLOY_FROM" main   # 12/22 자동 대응기(ops-bot.mjs)는 GitHub main 을 그대로 받는다
else git fetch -q origin main 2>/dev/null || git fetch -q $HOME/Desktop/Miro main; fi
git reset -q --hard FETCH_HEAD
pnpm install --frozen-lockfile --silent

typeset -A live new port=(web 3100 admin 3200)   # 11/22 관리자 콘솔도 이 맥(127.0.0.1:3200)
# 관리자는 자기 코드·쓰는 패키지·의존성·환경 파일이 마지막 배포 뒤 바뀌었을 때만 빌드하고 다시 켠다(12/8~12/26 커밋의 97%는 관리자와 무관 — 배포마다 약 15초).
# 조금이라도 확실하지 않으면(기록 없음·빌드 없음·서버가 꺼짐) 빌드한다. 무조건 둘 다: MIRO_DEPLOY_ALL=1
admin_changed() {
  local since d=apps/admin/$(cat $O/admin-dist 2>/dev/null || echo .next)
  [[ -n "$MIRO_DEPLOY_ALL" || ! -f $d/BUILD_ID || apps/admin/.env.production.local -nt $d/BUILD_ID ]] && return 0
  since=$(cat $O/admin-commit 2>/dev/null) || return 0
  curl -sf -m 3 -o /dev/null http://127.0.0.1:$port[admin]/_next/static/$(<$d/BUILD_ID)/_buildManifest.js || return 0
  ! git diff --quiet $since HEAD -- apps/admin packages/domain packages/db packages/config package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json
}
build() {
  local W=apps/$1
  live[$1]=$(cat $O/$1-dist 2>/dev/null || echo .next)
  [[ $live[$1] = .next-a ]] && new[$1]=.next-b || new[$1]=.next-a
  mkdir -p $W/.next/cache $W/$new[$1]; ln -sfn ../.next/cache $W/$new[$1]/cache   # 빌드·사진 변환 캐시는 두 폴더가 함께 쓴다
  rm -rf $W/.next/types   # 예전 방식의 빌드가 남긴 것 — tsconfig 가 함께 읽어, 화면 파일을 지운 배포가 타입 검사에서 실패한다
  MIRO_DIST_DIR=$new[$1] pnpm --filter @miro/$1 build
  # 배포 전에 연 화면이 계속 부르는 예전 파일 — 이틀은 새 폴더에도 함께 둔다(못 옮겨도 배포는 계속).
  rsync -a --ignore-existing $W/$live[$1]/static/ $W/$new[$1]/static/ || echo "예전 화면 파일을 옮기지 못함"
  find $W/$new[$1]/static -type f -mtime +1 -delete
}
# 폴더를 바꿔 끼우고 다시 켠 뒤, 그 빌드에만 있는 파일이 나올 때까지 기다린다(0.2초마다, 최대 200번).
# 예전 서버는 받던 답변이 있으면 끄라고 해도 5초를 버티고, 그동안 새 서버가 못 켜져 사이트가 끊긴다 — 저장 같은 짧은 요청이 끝날 0.5초만 주고 끈다.
# 끊긴 답변의 알파는 정리 작업(lib/ai/maintenance.ts)이 돌려준다.
serve() {
  local job=gui/$(id -u)/app.miro.$1 old
  echo $2 > $O/$1-dist
  old=$(launchctl print $job | sed -n $'s/^\tpid = //p')
  [[ -n $old ]] && (sleep .5; kill -9 $old) 2>/dev/null &
  launchctl kickstart -k $job
  for i in {1..200}; do sleep .2; curl -sf -m 3 -o /dev/null http://127.0.0.1:$port[$1]/_next/static/$(<apps/$1/$2/BUILD_ID)/_buildManifest.js && return; done
  return 1
}
apps=(web)
if admin_changed; then apps+=(admin); else echo "관리자: 바뀐 것이 없어 건너뜀"; fi
for app in $apps; do build $app; done
for app in $apps; do
  serve $app $new[$app] || { echo "$app 새 빌드가 켜지지 않아 이전 빌드($live[$app])로 되돌림"; serve $app $live[$app]; exit 1 }
  if [[ $app = admin ]]; then git rev-parse HEAD > $O/admin-commit; fi
done
curl -s http://127.0.0.1:3100/api/health | head -c 120; echo
git log --oneline -1
