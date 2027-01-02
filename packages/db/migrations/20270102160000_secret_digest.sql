SET LOCAL lock_timeout = '5s';

-- 1/2 긴 비밀설정(12,000자 초과)의 핵심 요약 — 저장 뒤 AI 가 한 번 만들어 두고 대화 턴마다 글 앞부분 대신 싣는다(engine setting-digest).
-- 이 칸을 읽는 코드보다 먼저 적용한다. 값이 없으면 예전처럼 앞부분을 싣는다.
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS secret_digest text;
ALTER TABLE public.characters ADD COLUMN IF NOT EXISTS secret_digest_hash text;
