-- 12/5 월드챗 참여자 — 다른 유저가 제작자가 정의한 참여자 종류로 플레이어의 삶에 들어온다. 들어오는 쪽·받는 쪽 모두 동의해야 한다.
ALTER TABLE wc_lives ADD COLUMN IF NOT EXISTS participants_open boolean NOT NULL DEFAULT false;
ALTER TABLE wc_lives ADD COLUMN IF NOT EXISTS auto_accept boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS wc_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  life_id uuid NOT NULL REFERENCES wc_lives(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL,
  nickname text NOT NULL,
  profile text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'declined', 'left', 'kicked')),
  via text NOT NULL CHECK (via IN ('invite', 'apply', 'auto_match')),
  created_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz,
  last_active_at timestamptz NOT NULL DEFAULT now(),
  last_proxy_at timestamptz
);
-- 한 삶에 같은 사람은 한 자리(대기·활동 중)만.
CREATE UNIQUE INDEX IF NOT EXISTS wc_participants_live_uniq ON wc_participants (life_id, user_id) WHERE status IN ('pending', 'active');
CREATE INDEX IF NOT EXISTS wc_participants_user_idx ON wc_participants (user_id, status);

CREATE TABLE IF NOT EXISTS wc_invites (
  token text PRIMARY KEY,
  life_id uuid NOT NULL REFERENCES wc_lives(id) ON DELETE CASCADE,
  kind text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

-- 참여자를 막는 설정(초대·매칭 모두 받지 않음).
CREATE TABLE IF NOT EXISTS wc_invite_blocks (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE wc_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE wc_invite_blocks ENABLE ROW LEVEL SECURITY;
