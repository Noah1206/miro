-- 12/6 월드챗: 플레이어 모두가 함께 쓰는 전역 변수(state.json 의 global 범위)와 기억 의미 검색 벡터.
ALTER TABLE wc_worlds ADD COLUMN IF NOT EXISTS global jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE wc_memories ADD COLUMN IF NOT EXISTS embedding real[];
