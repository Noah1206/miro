-- 12/12 문의 채팅 — 회원 한 명 = 대화 하나. sender: 'user'(회원) | 'operator'(운영자). read_at = 상대가 읽은 시각.
CREATE TABLE IF NOT EXISTS support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('user', 'operator')),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX IF NOT EXISTS support_messages_user_idx ON support_messages (user_id, created_at);
