import { db, sql } from '@miro/db'
import { BETA_TRIAL_MINUTES, betaProducts } from '@miro/config'
import type { UsageTransaction } from '../usage/guard'
import { creditGate } from './credits'

/**
 * 12/22 사용자: 베타 — 음성 전용 재화(1 베타 = 음성 1분). 돈으로만 사고(충전 상품 id 'beta-…'), 음성 서버를 붙잡아 둔 1분마다 1 베타가 준다.
 * 무료로 받은 알파로 음성을 쓰면 GPU 값만 나가서 따로 뗐다. 잔액 표는 예전 음성 분량 표(speech_credit_grants, 초 단위)를 그대로 쓴다 — 1분 = 60초.
 * ponytail: creditGate 는 전체 한 줄 잠금 — 회원당 1분에 한 번이라 충분하다. 동시에 듣는 회원이 수백이 되면 회원별 잠금으로.
 */
/** 베타 상품을 팔고 있으면 음성은 베타로만 쓴다. 상품이 없으면 차감도 없다. */
export const betaOn = () => { try { return betaProducts().length > 0 } catch { return true } }   // 상품 설정이 깨졌으면 켜진 쪽으로(공짜로 새지 않게)

/** 남은 베타(분). 처음 보는 회원에게는 체험 분을 한 번 준다(회원당 한 줄 — speech_trial_once_idx). 지갑을 읽을 때마다 불리므로 평소엔 읽기 한 번뿐이다. */
export async function betaMinutes(userId: string): Promise<number> {
  const read = async () => (await db.execute<{ rest: string; tried: boolean }>(sql`SELECT COALESCE(sum(seconds-consumed-reserved),0)::text rest,
    COALESCE(bool_or(kind='trial'),false) tried FROM speech_credit_grants WHERE user_id=${userId}`))[0]
  let row = await read()
  if (BETA_TRIAL_MINUTES && !row?.tried) {
    await db.execute(sql`INSERT INTO speech_credit_grants(user_id,kind,reference,seconds)
      VALUES(${userId},'trial',${'trial:' + userId},${BETA_TRIAL_MINUTES * 60}) ON CONFLICT DO NOTHING`)
    row = await read()
  }
  return Math.floor(Number(row?.rest ?? 0) / 60)
}

/** 이 회원의 이 분(minute = 시각/60초)을 한 번만 뺀다 — 같은 분에 다시 불려도 그대로. 모자라면 false. */
export async function spendBetaMinute(userId: string, minute: number): Promise<boolean> {
  const key = `voice-min:${userId}:${minute}`
  return db.transaction(async tx => {
    await tx.execute(creditGate)
    const [done] = await tx.execute(sql`SELECT 1 FROM speech_credit_allocations WHERE job_id=md5(${key})::uuid LIMIT 1`)
    if (done) return true
    const grants = await tx.execute<{ id: string; rest: number }>(sql`SELECT id, seconds-consumed-reserved AS rest FROM speech_credit_grants
      WHERE user_id=${userId} AND seconds > consumed+reserved ORDER BY created_at,id FOR UPDATE`)
    if (grants.reduce((n, g) => n + g.rest, 0) < 60) return false
    let need = 60
    for (const g of grants) {
      const take = Math.min(need, g.rest)
      if (take <= 0) break
      await tx.execute(sql`UPDATE speech_credit_grants SET consumed=consumed+${take} WHERE id=${g.id}`)
      await tx.execute(sql`INSERT INTO speech_credit_allocations(job_id,grant_id,user_id,seconds,charged,state)
        VALUES(md5(${key})::uuid,${g.id},${userId},${take},${take},'committed')`)
      need -= take
    }
    return true
  })
}

/** 결제 한 건 = 한 줄. reference UNIQUE 가 이중 지급을 막는다. */
export async function grantBeta(userId: string, reference: string, minutes: number, tx: UsageTransaction | typeof db = db): Promise<{ granted: boolean }> {
  const rows = await tx.execute(sql`INSERT INTO speech_credit_grants(user_id,kind,reference,seconds)
    VALUES(${userId},'purchase',${reference},${minutes * 60}) ON CONFLICT DO NOTHING RETURNING id`)
  return { granted: rows.length > 0 }
}

/** 환불·취소 — 아직 안 쓴 분만 거둔다(쓴 분은 그대로). 거둔 분 수를 돌려준다. */
export async function revokeBeta(reference: string): Promise<{ revoked: number }> {
  return db.transaction(async tx => {
    await tx.execute(creditGate)
    const [g] = await tx.execute<{ id: string; seconds: number; consumed: number; reserved: number }>(sql`SELECT id,seconds,consumed,reserved
      FROM speech_credit_grants WHERE reference=${reference} AND kind='purchase' FOR UPDATE`)
    if (!g) return { revoked: 0 }
    const keep = g.consumed + g.reserved
    // 표의 제약(seconds > 0) 때문에 하나도 안 쓴 줄은 지운다.
    if (keep) await tx.execute(sql`UPDATE speech_credit_grants SET seconds=${keep} WHERE id=${g.id}`)
    else await tx.execute(sql`DELETE FROM speech_credit_grants WHERE id=${g.id}`)
    return { revoked: Math.floor((g.seconds - keep) / 60) }
  })
}

/** 결제 경로가 쓰는 줄 이름 — 계좌이체 승인(텔레그램·크론)과 카드가 같은 결제를 같은 이름으로 부른다. */
export const betaReference = (provider: string, externalRef: string) => `${provider}:${externalRef}`
