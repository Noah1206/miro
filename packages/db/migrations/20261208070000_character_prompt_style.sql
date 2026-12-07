-- 12/8 기본 프롬프트 강도(standard | strict — 사칭 방지·분량 규칙을 더 세게).
ALTER TABLE characters ADD COLUMN IF NOT EXISTS prompt_style text NOT NULL DEFAULT 'standard';
