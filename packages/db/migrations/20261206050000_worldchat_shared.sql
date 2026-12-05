-- 12/6 월드챗 공유 세계: 한 세계(삶)에 여러 플레이어가 동시에 산다. 꽉 차면 새 인스턴스.
ALTER TABLE wc_lives ADD COLUMN IF NOT EXISTS shared boolean NOT NULL DEFAULT false;
-- 개인 삶만 '유저×월드당 하나'. 공유 세계는 제작자 이름으로 여러 개(인스턴스).
DROP INDEX IF EXISTS wc_lives_alive_uniq;
CREATE UNIQUE INDEX wc_lives_alive_uniq ON wc_lives (user_id, world_id) WHERE status = 'alive' AND NOT shared;
CREATE INDEX IF NOT EXISTS wc_lives_shared_idx ON wc_lives (world_id) WHERE status = 'alive' AND shared;
-- 진행 중 턴은 삶마다 하나 → 사람(actor)마다 하나. 여럿이 동시에 말할 수 있다(저장이 겹치면 최신 상태에 다시 적용).
DROP INDEX IF EXISTS wc_turns_running_uniq;
CREATE UNIQUE INDEX wc_turns_running_uniq ON wc_turns (life_id, actor) WHERE status = 'running';
-- 공유 세계 멤버는 kind 'player' 인 참여자 자리. 캐릭터가 죽으면 ended.
ALTER TABLE wc_participants DROP CONSTRAINT IF EXISTS wc_participants_via_check;
ALTER TABLE wc_participants ADD CONSTRAINT wc_participants_via_check CHECK (via IN ('invite', 'apply', 'auto_match', 'creator_pick', 'shared'));
ALTER TABLE wc_participants DROP CONSTRAINT IF EXISTS wc_participants_status_check;
ALTER TABLE wc_participants ADD CONSTRAINT wc_participants_status_check CHECK (status IN ('pending', 'active', 'declined', 'left', 'kicked', 'ended'));
