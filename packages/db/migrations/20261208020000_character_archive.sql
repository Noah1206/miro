-- 12/8 작품 기록관: 제작자가 쓰는 공개 문서(제목·본문·그림·스포일러). 대화 AI 에는 실리지 않는다.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS archive jsonb NOT NULL DEFAULT '[]'::jsonb;
