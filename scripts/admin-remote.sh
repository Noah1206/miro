#!/bin/zsh
# 관리자 통계를 휴대폰에서 — https://admin.miroapp.app 을 연다(12/31). 원본은 저장소 scripts/admin-remote.sh, 도는 것은 ~/miro-prod-ops/admin-remote.sh.
#   열기(비밀번호도 새로 정함): zsh ~/miro-prod-ops/admin-remote.sh
#   닫기:                       zsh ~/miro-prod-ops/admin-remote.sh close
# 비밀번호는 화면·명령 기록에 남지 않는다. 바꾸면 전에 로그인한 기기는 모두 로그아웃된다.
set -eu
export PATH=$HOME/.nvm/versions/node/v24.18.0/bin:/opt/homebrew/bin:/usr/bin:/bin
C=$HOME/.cloudflared/config.yml HOST=admin.miroapp.app CF=/opt/homebrew/lib/node_modules/cloudflared/bin/cloudflared
apply() {   # $1 = 새 설정 파일. 검사를 통과해야만 바꾸고 터널을 다시 켠다(사이트가 몇 초 끊긴다)
  $CF tunnel --config $1 ingress validate >/dev/null || { echo "설정이 잘못돼 바꾸지 않았습니다"; rm -f $1; exit 1 }
  cp $C $C.bak-admin; mv $1 $C; launchctl kickstart -k gui/$(id -u)/app.miro.tunnel
  for i in {1..40}; do sleep 1; curl -sf -m 4 -o /dev/null https://miroapp.app/api/health && { echo "미로 사이트 정상"; return }; done
  echo "사이트가 돌아오지 않아 예전 설정으로 되돌립니다"; cp $C.bak-admin $C; launchctl kickstart -k gui/$(id -u)/app.miro.tunnel; exit 1
}
drop() { awk -v h="$HOST" '$0 ~ "hostname: "h"$" {skip=2} skip>0 {skip--; next} {print}' $C }
if [[ ${1:-} = close ]]; then drop > $C.new; apply $C.new; echo "닫았습니다: https://$HOST"; exit; fi

# 잠금이 들어간 관리자 콘솔이 돌고 있는지 먼저 본다 — 아니면 열지 않는다
code=$(curl -s -m 8 -o /dev/null -w '%{http_code}' -H "Host: $HOST" http://127.0.0.1:3200/payments)
[[ $code = 307 ]] || { echo "관리자 콘솔의 외부 잠금이 확인되지 않아 열지 않습니다($code)"; exit 1 }
url=$(sed -n 's/^DATABASE_URL="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' $HOME/miro-prod/apps/admin/.env.production.local | head -1)
email=$(psql -X -q -At "$url" -c "select email from admin_users where role='superadmin' and disabled_at is null order by created_at limit 1")
[[ -n $email ]] || { echo "운영자 계정을 찾지 못했습니다"; exit 1 }
echo "로그인 이메일: $email"
read -rs "a?새 비밀번호(12자 이상, 입력해도 화면에 안 보입니다): "; echo
read -rs "b?한 번 더: "; echo
[[ $a = $b ]] || { echo "두 번이 다릅니다. 다시 실행해 주세요"; exit 1 }
(( ${#a} >= 12 )) || { echo "12자보다 짧습니다. 다시 실행해 주세요"; exit 1 }
hash=$(print -rn -- "$a" | node -e 'const c=require("crypto"),s=c.randomBytes(16).toString("hex");process.stdout.write(s+":"+c.scryptSync(require("fs").readFileSync(0,"utf8"),s,64).toString("hex"))')
unset a b
psql -X -q -v ON_ERROR_STOP=1 -v h="$hash" -v e="$email" "$url" <<'SQL'
begin;
update admin_users set password_hash = :'h' where email = :'e';
delete from admin_sessions where admin_id = (select id from admin_users where email = :'e');
commit;
SQL
echo "비밀번호를 바꿨습니다"
if ! grep -q "hostname: $HOST$" $C; then
  awk -v h="$HOST" '/hostname: "\*\.miroapp\.app"/ && !d {print "  - hostname: " h; print "    service: http://127.0.0.1:3200"; d=1} {print}' $C > $C.new
  grep -q "hostname: $HOST$" $C.new || { echo "넣을 자리를 찾지 못했습니다"; rm -f $C.new; exit 1 }
  apply $C.new
fi
echo "열었습니다. 휴대폰에서: https://$HOST"
