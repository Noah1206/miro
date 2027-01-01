SET LOCAL lock_timeout = '5s';

-- 1/1 취향 맞춤(작품 추천·답변) — 기본으로 켜져 있고 설정에서 끌 수 있다(lib/taste.ts). 이 칸을 읽는 코드보다 먼저 적용한다.
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS taste_enabled boolean NOT NULL DEFAULT true;
