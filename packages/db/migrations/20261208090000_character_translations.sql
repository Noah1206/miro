-- 12/8 작품 자동 번역(언어별 제목·한 줄 소개·소개).
ALTER TABLE characters ADD COLUMN IF NOT EXISTS translations jsonb NOT NULL DEFAULT '{}'::jsonb;
