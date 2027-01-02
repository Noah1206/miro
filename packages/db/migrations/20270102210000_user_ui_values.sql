SET LOCAL lock_timeout = '5s';

-- 1/2 제작자 JSX 화면이 저장한 값(useUserValue) — 사람 × 작품마다 한 줄. 이 표를 읽는 코드보다 먼저 적용한다.
CREATE TABLE IF NOT EXISTS public.user_ui_values (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES public.characters(id) ON DELETE CASCADE,
  "values" jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, character_id)
);
ALTER TABLE public.user_ui_values ENABLE ROW LEVEL SECURITY;
