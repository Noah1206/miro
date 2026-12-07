-- 12/8 커스텀 화면(JSX·HTML) — 대화방 '화면' 버튼에서 샌드박스로 연다.
ALTER TABLE characters ADD COLUMN IF NOT EXISTS ui_components jsonb NOT NULL DEFAULT '[]'::jsonb;
