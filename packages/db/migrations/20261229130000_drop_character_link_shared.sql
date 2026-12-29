SET LOCAL lock_timeout = '5s';

-- 12/29 사용자: 비공개·링크 공개를 없앤다(임시저장 아니면 공개) — 링크 공개 칸(11/18)을 지운다. 지울 때 운영의 모든 행이 false 였다.
-- 이 칸을 읽지 않는 코드가 먼저 배포된 뒤에 적용한다(웹·관리자 콘솔 모두). 되돌리려면 20261118100000_character_link_shared.sql 을 다시 적용.
ALTER TABLE characters DROP COLUMN IF EXISTS link_shared;
