import { sql } from 'drizzle-orm'
import { db } from '@miro/db'
import { opsIds } from './live'
import type { Person } from './retention-math'

/**
 * 12/31 회원별 활동한 날(한국 날짜). 새 표 없이 이미 남는 기록만 읽는다.
 *  - visit: 로그인한 채 화면을 연 날(page_viewed·home_viewed, 11/8 부터) + 대화한 날
 *  - talk: 메시지를 보낸 날(rp_message_sent 9/14 부터 + conversation_requests)
 * 운영자·비회원(게스트)·탈퇴 계정은 뺀다. 탈퇴하면 활동 기록도 지워져 리텐션을 계산할 수 없어 수만 따로 센다.
 * ponytail: 열 때마다 기록 전체를 회원·날짜로 묶어 메모리에서 계산한다(회원 수백). 회원 수만이면 일별 활동 표를 둘 것. 활동 기록은 1년 뒤 지워진다(ops/account).
 */
export async function people(basis: 'visit' | 'talk'): Promise<{ people: Person[]; left: number; pages: { path: string; n: number }[] }> {
  const ops = `{${(await opsIds()).join(',')}}`
  const kst = (c: string) => sql.raw(`to_char(${c} at time zone 'Asia/Seoul', 'YYYY-MM-DD')`)
  const events = basis === 'visit' ? sql`('page_viewed', 'home_viewed', 'rp_message_sent')` : sql`('rp_message_sent')`
  const rows = await db.execute(sql`with act as (
      select user_id, ${kst('created_at')} as d from analytics_events where user_id is not null and event in ${events}
      union select user_id, ${kst('created_at')} from conversation_requests)
    select u.id, ${kst('u.created_at')} as joined, u.display_name as name,
      (select json_agg(a.d order by a.d) from act a where a.user_id = u.id) as days,
      -- 방의 턴 수만 보면 대화하고도 0턴인 회원이 있다(12/31 2명) — 보낸 기록과 견줘 큰 쪽.
      greatest((select coalesce(sum(s.turn_count), 0) from roleplay_sessions s where s.user_id = u.id),
        (select count(*) from analytics_events e where e.user_id = u.id and e.event = 'rp_message_sent'),
        (select count(*) from conversation_requests c where c.user_id = u.id))::int as turns
    from public.users u where u.deleted_at is null and not coalesce(u.is_guest, false) and not (u.id = any(${ops}::uuid[]))`)
  const [gone] = await db.execute(sql`select count(*)::int as n from public.users where deleted_at is not null and not (id = any(${ops}::uuid[]))`)
  // 14일 넘게 안 온 회원이 마지막으로 본 화면.
  const pages = await db.execute(sql`select path, count(*)::int as n from (
      select distinct on (e.user_id) e.created_at as at,
        regexp_replace(regexp_replace(e.props->>'path', '^/home$', '/'), '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'g') as path
      from analytics_events e join public.users u on u.id = e.user_id and u.deleted_at is null
      where e.event = 'page_viewed' and not (e.user_id = any(${ops}::uuid[])) order by e.user_id, e.created_at desc) x
    where at < now() - interval '14 days' and path is not null group by 1 order by 2 desc limit 8`)
  return {
    people: [...rows].map(r => { const x = r as Record<string, unknown>, joined = String(x.joined)
      const days = (typeof x.days === 'string' ? JSON.parse(x.days) : x.days ?? []) as string[]
      return { id: String(x.id), joined, days: days.filter(d => d >= joined), turns: Number(x.turns), name: String(x.name ?? '') } }),
    left: Number((gone as { n: number }).n), pages: [...pages].map(r => ({ path: String((r as { path: string }).path), n: Number((r as { n: number }).n) })),
  }
}
