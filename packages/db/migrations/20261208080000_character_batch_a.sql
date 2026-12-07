-- 12/8 만들기 이식 A: 프롬프트 템플릿, 공개 상세 정보, 성향 '전체'.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS prompt_template text NOT NULL DEFAULT '';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS profile_details text NOT NULL DEFAULT '';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS audience_all boolean NOT NULL DEFAULT false;
