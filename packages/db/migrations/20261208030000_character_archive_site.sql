-- 12/8 작품 기록관 사이트: 제작자가 zip 으로 올린 정적 사이트 id(w-<id>.miroapp.app).
ALTER TABLE characters ADD COLUMN IF NOT EXISTS archive_site text;
