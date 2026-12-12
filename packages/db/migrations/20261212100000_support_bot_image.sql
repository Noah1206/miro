-- 12/12 문의 채팅 확장 — 자동 답변(sender 'bot')과 사진 첨부(image = 우리 저장소 주소).
ALTER TABLE support_messages DROP CONSTRAINT IF EXISTS support_messages_sender_check;
ALTER TABLE support_messages ADD CONSTRAINT support_messages_sender_check CHECK (sender IN ('user', 'operator', 'bot'));
ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS image text;
