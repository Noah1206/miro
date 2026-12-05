-- 12/5 월드챗 — 캐릭터챗과 별개 제품. 제작자 월드 폴더(텍스트 파일)를 버전째 저장하고, 플레이어마다 '삶' 하나를 굴린다.
-- 기존 worlds(캐릭터 세계관) 표와 겹치지 않게 wc_ 접두사.
CREATE TABLE IF NOT EXISTS wc_worlds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  adult boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'public', 'hidden')),
  current_version_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wc_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES wc_worlds(id) ON DELETE CASCADE,
  version text NOT NULL,
  files jsonb NOT NULL,
  bundles jsonb NOT NULL DEFAULT '{}'::jsonb,
  check_report jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (world_id, version)
);

CREATE TABLE IF NOT EXISTS wc_lives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES wc_worlds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES wc_versions(id),
  life jsonb NOT NULL,
  status text NOT NULL DEFAULT 'alive' CHECK (status IN ('alive', 'ended')),
  version integer NOT NULL DEFAULT 0,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS wc_lives_alive_uniq ON wc_lives (user_id, world_id) WHERE status = 'alive';

CREATE TABLE IF NOT EXISTS wc_turns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  life_id uuid NOT NULL REFERENCES wc_lives(id) ON DELETE CASCADE,
  client_turn_id text NOT NULL,
  actor text NOT NULL,
  input text,
  ai_text text,
  result jsonb,
  warden integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'done', 'failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (life_id, client_turn_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS wc_turns_running_uniq ON wc_turns (life_id) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS wc_turns_life_idx ON wc_turns (life_id, created_at);

ALTER TABLE wc_worlds ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc_lives ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc_turns ENABLE ROW LEVEL SECURITY;
