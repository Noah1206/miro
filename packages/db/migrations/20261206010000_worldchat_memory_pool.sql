-- 12/6 월드챗: 기억(세계·주민별), 제작자 배치(creator_pick) 인원.
CREATE TABLE IF NOT EXISTS wc_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  life_id uuid NOT NULL REFERENCES wc_lives(id) ON DELETE CASCADE,
  owner text NOT NULL,            -- 'world' 또는 주민 id(그 주민이 아는 것)
  type text NOT NULL,
  content text NOT NULL,
  importance real NOT NULL DEFAULT 0.5,
  persistence real NOT NULL DEFAULT 0.5,
  tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wc_memories_life_idx ON wc_memories (life_id, owner, created_at);
ALTER TABLE wc_lives ADD COLUMN IF NOT EXISTS memory_at timestamptz;

-- 제작자 배치: 제작자가 만든 링크로 사람을 그 월드·종류의 배치 인원에 넣는다. 배치 인원은 참여자를 허용한 삶에 바로 들어갈 수 있다.
CREATE TABLE IF NOT EXISTS wc_pool_links (
  token text PRIMARY KEY,
  world_id uuid NOT NULL REFERENCES wc_worlds(id) ON DELETE CASCADE,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS wc_pool (
  world_id uuid NOT NULL REFERENCES wc_worlds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  nickname text NOT NULL,
  profile text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, user_id, kind)
);
ALTER TABLE wc_participants DROP CONSTRAINT IF EXISTS wc_participants_via_check;
ALTER TABLE wc_participants ADD CONSTRAINT wc_participants_via_check CHECK (via IN ('invite', 'apply', 'auto_match', 'creator_pick'));

ALTER TABLE wc_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc_pool_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc_pool ENABLE ROW LEVEL SECURITY;
