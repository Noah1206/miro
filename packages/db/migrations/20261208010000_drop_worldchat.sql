-- 12/8 사용자: "월드챗 싹 지워줘" — 월드챗(wc_*) 표 전부 삭제. 운영 데이터는 월드 2개·버전 2개뿐(삶·턴 0), 지우기 전 백업은 ~/miro-prod-ops/wc-backup-20261208.sql.
DROP TABLE IF EXISTS wc_pool, wc_pool_links, wc_memories, wc_invite_blocks, wc_invites, wc_participants, wc_turns, wc_lives, wc_versions, wc_worlds CASCADE;
