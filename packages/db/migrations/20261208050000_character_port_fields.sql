-- 12/8 다른 플랫폼 이식 칸: AI 진행 규칙, 크리에이터 코멘트, 댓글 받기, 시작 상황별 보조 프롬프트·가이드·추천 답변.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS rules text NOT NULL DEFAULT '';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS creator_comment text NOT NULL DEFAULT '';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS comments_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS scene_extras jsonb NOT NULL DEFAULT '{}'::jsonb;
