-- 12/8 처음 공개한 시각. 지금 공개 중인 작품은 만든 시각으로 채운다(그동안 이벤트가 created_at 으로 셌던 것과 같게).
ALTER TABLE characters ADD COLUMN IF NOT EXISTS published_at timestamptz;
UPDATE characters SET published_at = created_at WHERE published_at IS NULL AND is_public AND NOT is_draft;
