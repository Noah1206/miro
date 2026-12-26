SET LOCAL lock_timeout = '5s';

-- 12/26 초안으로 대화해 보기 — 초안일 때 연 방은 대화 수·순위에서 뺀다(게시한 뒤에도 그 방은 계속 뺀다).
ALTER TABLE roleplay_sessions ADD COLUMN IF NOT EXISTS draft boolean NOT NULL DEFAULT false;
-- 작품을 내린 이유·달라진 점 한 줄 — 하던 사람의 방에 보인다. { down?: {text, at}, change?: {text, at} }
ALTER TABLE characters ADD COLUMN IF NOT EXISTS work_notice jsonb;
-- 만든 사람이 댓글을 마지막으로 본 시각 — 내 캐릭터 목록의 '새 댓글 n개'.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS comments_seen_at timestamptz NOT NULL DEFAULT now();

-- 저장할 때마다 남기는 이전 판(작품마다 최근 10개). entries = 만들기 폼의 글자 칸 [이름, 값] 목록 — 편집 화면이 그대로 다시 채운다.
CREATE TABLE IF NOT EXISTS character_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  entries jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS character_versions_character_idx ON character_versions (character_id, created_at DESC);
ALTER TABLE character_versions ENABLE ROW LEVEL SECURITY;
