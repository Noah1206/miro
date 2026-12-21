SET LOCAL lock_timeout = '5s';

-- 12/21 목소리 고르기 목록에 보이는 성별 표시와 한 줄 설명. 그 전엔 성별을 이름('… · 여성')에서 읽었고 설명은 없었다.
ALTER TABLE official_voices ADD COLUMN IF NOT EXISTS gender text CHECK (gender IN ('female', 'male'));
ALTER TABLE official_voices ADD COLUMN IF NOT EXISTS description text CHECK (description IS NULL OR length(description) <= 40);

UPDATE official_voices SET gender = CASE WHEN label ~ '여성|성우 여' THEN 'female' WHEN label ~ '남성|성우 남' THEN 'male' END WHERE gender IS NULL;

-- 공식 목소리의 설명(운영에만 있는 id — 없는 DB 에선 아무 줄도 안 바뀐다). 이미 적힌 설명은 덮지 않는다.
UPDATE official_voices v SET description = d.t FROM (VALUES
  ('f-heea', '장난기 많은 여사친 톤'),
  ('f-dohee', '솔직 당돌한 여대생 톤'),
  ('f-hyesu', '청순하고 여린 대학생 톤'),
  ('f-minji', '차분한 간호사 언니 톤'),
  ('f-seoyeon', '기품 있는 사극 마님 톤'),
  ('f-euna', '농염한 연상 누나 톤'),
  ('m-juhyeok', '차가운 재벌 상사 톤'),
  ('m-dongwon', '거친 양아치 톤'),
  ('m-jinhyeok', '다정한 선생님 톤'),
  ('m-junhyeok', '편한 남사친 톤')
) AS d(id, t) WHERE v.id = d.id AND v.description IS NULL;
