import { db, sql } from '@miro/db'

/** 사용 내역 한 줄 = 하루 · 한 대화방 · 한 종류의 합계. amount 는 알파 수 또는 베타 분. */
export type UsageRow = {
  id: string; day: string; at: string; currency: 'alpha' | 'beta'; label: string; amount: number; count: number
  sessionId: string | null; name: string | null; slug: string | null; image: string | null; accent: string | null
  /** 대화방이 남아 있어 눌러서 들어갈 수 있다. */
  open: boolean
}
export type UsageHistory = { rows: UsageRow[]; cursor: string | null }

const DAYS = 7

/**
 * 12/22 사용자: 사용 내역은 쓴 것만(알파·베타), 대화방마다 — 받은 것·주문은 지갑 내역(walletHistory)에 그대로 있다.
 * 장부에는 대화방 칸이 없어 차감 키로 찾는다: 대화 턴은 같은 요청의 AI 호출 기록(ai_usage)에서, 사진·통화·라이브는 키 안의 방 번호에서.
 * 베타(음성 1분)는 방을 기록하지 않아, 그 분 직전 10분 안에 대화한 방으로 본다.
 * ponytail: usage_ledger 에 user_id 색인이 없어 회원 장부를 통째로 읽는다(지갑 내역과 같은 한계) — 장부가 수십만 줄이 되면 (user_id, created_at) 색인을, 베타는 차감할 때 방 번호를 같이 적도록.
 */
export async function usageHistory(userId: string, opts: { currency?: 'alpha' | 'beta'; before?: string } = {}): Promise<UsageHistory> {
  if (opts.before !== undefined && !/^\d{4}-\d\d-\d\d$/.test(opts.before)) throw new Error('INVALID_CURSOR')
  if (opts.currency !== undefined && opts.currency !== 'alpha' && opts.currency !== 'beta') throw new Error('INVALID_CURRENCY')
  const rows = await db.execute<Omit<UsageRow, 'id'> & { more: boolean }>(sql`
    with spent as (
      select l.created_at as at, 'alpha' as currency, l.amount as amount,
        case when l.kind in ('textRP', 'complexEvent', 'majorEvent') then '대화' when l.kind = 'photo' then '사진 생성'
          when l.kind = 'voiceCallPerMinute' then '음성통화' when l.kind = 'videoCallPerMinute' then '영상통화'
          when l.kind = 'liveScene' then '라이브 장면' when l.kind = 'cheer' then '응원 보냄' else '추가 인터랙션' end as label,
        coalesce(t.session_id::text,
          case when l.idempotency_key like 'media:%' or l.idempotency_key like 'call:out:%' then split_part(l.idempotency_key, ':', 3)
            when l.idempotency_key like 'live:%' then split_part(l.idempotency_key, ':', 2) end) as sid
      from usage_ledger l
      left join lateral (select a.session_id from ai_usage a where l.idempotency_key like 'turn:%' and a.user_id = l.user_id
        and a.created_at between l.created_at - interval '1 minute' and l.created_at + interval '30 minutes'
        and 'turn:' || a.request_id::text = l.idempotency_key and a.session_id is not null limit 1) t on true
      where l.user_id = ${userId} and l.status = 'committed' and not l.continuity and l.amount > 0
        and l.kind not in ('payout', 'earnings_transfer') ${opts.currency === 'beta' ? sql`and false` : sql``}
      union all
      select c.created_at, 'beta', c.charged, '음성 모드', v.session_id::text
      from speech_credit_allocations c
      left join lateral (select a.session_id from ai_usage a where a.user_id = c.user_id and a.session_id is not null
        and a.created_at between c.created_at - interval '10 minutes' and c.created_at + interval '1 minute'
        order by a.created_at desc limit 1) v on true
      where c.user_id = ${userId} and c.state = 'committed' and c.charged > 0 ${opts.currency === 'alpha' ? sql`and false` : sql``}
    ), dated as (select *, (at at time zone 'Asia/Seoul')::date as day from spent),
    days as (select distinct day from dated ${opts.before ? sql`where day < ${opts.before}::date` : sql``} order by day desc limit ${DAYS + 1})
    select d.day::text as day, d.currency, d.label, d.sid as "sessionId", count(*)::int as count,
      (case when d.currency = 'beta' then sum(d.amount) / 60 else sum(d.amount) end)::int as amount,
      to_char(max(d.at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
      max(c.name) as name, max(c.slug) as slug, max(c.images->>0) as image, max(c.accent_a) as accent,
      coalesce(bool_or(r.id is not null and r.deleted_at is null), false) as open,
      (select count(*) from days) > ${DAYS} as more
    from dated d
    join (select day from days order by day desc limit ${DAYS}) k on k.day = d.day
    left join roleplay_sessions r on r.id::text = d.sid and r.user_id = ${userId}
    left join characters c on c.id = r.character_id
    group by d.day, d.currency, d.label, d.sid
    order by d.day desc, max(d.at) desc
  `)
  const list = [...rows].map(({ more: _more, ...r }) => ({ ...r, id: `${r.day}:${r.currency}:${r.label}:${r.sessionId ?? ''}` }))
  return { rows: list, cursor: rows[0]?.more ? list.at(-1)!.day : null }
}
