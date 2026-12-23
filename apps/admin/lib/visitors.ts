import { sql } from 'drizzle-orm'
import { db } from '@miro/db'
import { opsIds } from './live'

/**
 * 12/12 방문자 분석(관리자 /visitors). 새 표 없이 analytics_events 의 page_viewed·page_left 만 읽는다.
 *  - 방문자 = 익명 ID(miro_anon 쿠키) 수, 방문(세션) = 한 사람의 화면 이동을 30분 넘게 끊기면 나눈 묶음, 조회수 = page_viewed 줄 수.
 *  - 세션은 저장하지 않고 조회할 때 창 함수로 계산한다 — 탭 닫힘 신호에 기대지 않고 마지막 활동 시각으로 끝을 정한다.
 *  - 운영자 계정으로 한 번이라도 로그인한 익명 ID 는 통째로 뺀다. 날짜·시간은 한국 시간.
 * ponytail: 조회할 때마다 기간 안의 줄을 한 번 훑는다(하루 수백 줄). 하루 수만 줄이 되면 (props->>'anonId', created_at) 부분 색인과 일별 집계 표를 붙인다.
 */

export type Period = { from: Date; to: Date; label: string; key: string; hourly: boolean }
type Row = { k: string; n: number; visitors?: number }
export type Stats = {
  visitors: number; views: number; sessions: number; bounces: number; duration: number; members: number; newVisitors: number
  series: { k: string; visitors: number; views: number }[]
  hours: { h: number; visitors: number; views: number }[]
  channels: Row[]; sources: Row[]; devices: Row[]; browsers: Row[]; systems: Row[]; widths: Row[]
  pages: { path: string; views: number; visitors: number; dwell: number | null }[]
  exits: { path: string; exits: number; views: number }[]
  landings: { path: string; sessions: number; bounces: number }[]
  recent: { at: string; path: string; device: string | null }[]
}

const DAY = 86400_000, KST = 9 * 3600_000
/** 한국 날짜(YYYY-MM-DD)의 0시. */
const kstDay = (d: string) => new Date(`${d}T00:00:00+09:00`)
export const kstDate = (t: Date | number) => new Date(+t + KST).toISOString().slice(0, 10)

/** 주소의 p(today·yesterday·7·30·90) 또는 from~to(둘 다 포함) → 기간. 오늘이 낀 기간은 지금까지만 — 이전 기간도 같은 길이로 자른다. */
export function periodOf(q: { p?: string; from?: string; to?: string }, now = new Date()): Period {
  const today = kstDay(kstDate(now)), ok = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(+kstDay(s))
  const cut = (from: Date, end: Date, label: string, key: string): Period => {
    const to = end > now ? now : end
    return { from, to, label, key, hourly: +to - +from <= 2 * DAY }
  }
  if (ok(q.from) && ok(q.to) && q.from! <= q.to!) {
    const from = kstDay(q.from!), end = new Date(+kstDay(q.to!) + DAY)
    if (from < now && +end - +from <= 366 * DAY) return cut(from, end, `${q.from} ~ ${q.to}`, 'custom')
  }
  if (q.p === 'today') return cut(today, new Date(+today + DAY), '오늘', 'today')
  if (q.p === 'yesterday') return cut(new Date(+today - DAY), today, '어제', 'yesterday')
  const days = q.p === '30' ? 30 : q.p === '90' ? 90 : 7
  return cut(new Date(+today - (days - 1) * DAY), new Date(+today + DAY), `최근 ${days}일`, String(days))
}
export const previous = (p: Period): Period => ({ ...p, from: new Date(+p.from - (+p.to - +p.from)), to: p.from })

/** 그래프의 빈 칸까지 채운 눈금 — 한국 시간의 날짜(또는 시각) 키. */
export function buckets(p: Period): string[] {
  const step = p.hourly ? 3600_000 : DAY, out: string[] = []
  for (let t = +p.from; t < +p.to; t += step) out.push(new Date(t + KST).toISOString().slice(0, p.hourly ? 13 : 10).replace('T', ' '))
  return out
}

const json = <T>(v: unknown, empty: T): T => (v == null ? empty : typeof v === 'string' ? JSON.parse(v) as T : v as T)

export async function stats(p: Period): Promise<Stats> {
  const ops = `{${(await opsIds()).join(',')}}`
  // raw sql 에 Date 를 넣으면 postgres 바인딩이 실패한다 — 문자열 + ::timestamptz.
  const from = sql`${p.from.toISOString()}::timestamptz`, to = sql`${p.to.toISOString()}::timestamptz`
  const bucket = sql.raw(p.hourly ? `'YYYY-MM-DD HH24'` : `'YYYY-MM-DD'`)
  const by = (col: string) => sql`(select json_agg(t) from (select coalesce(${sql.raw(col)}::text, '알 수 없음') as k, count(*)::int as n, count(distinct anon)::int as visitors from s group by 1 order by 2 desc limit 12) t)`
  const [r] = await db.execute(sql`with raw as (
      select e.created_at as at, e.event, e.user_id, e.props->>'anonId' as anon,
        regexp_replace(regexp_replace(e.props->>'path', '^/home$', '/'), '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'g') as path,
        e.props->>'device' as device, e.props->>'browser' as browser, e.props->>'os' as os, e.props->>'ref' as ref, e.props->>'src' as src,
        case when e.props->>'w' ~ '^[0-9]+$' then (e.props->>'w')::int end as w
      from analytics_events e
      where e.event in ('page_viewed', 'page_left') and e.created_at >= ${from} - interval '30 minutes' and e.created_at < ${to} and e.props->>'anonId' is not null
    ), ev as (
      select * from raw where anon not in (select anon from raw where user_id = any(${ops}::uuid[]))
    ), m as (
      -- 30분 넘게 끊기면 새 방문. sn = 그 사람의 몇 번째 방문인지.
      select *, sum(case when gap is null or gap > interval '30 minutes' then 1 else 0 end) over (partition by anon order by at) as sn
      from (select *, at - lag(at) over (partition by anon order by at) as gap from ev) x
    ), pv as (
      select *, lead(at) over (partition by anon, sn order by at) - at as dwell from m
    ), v as (
      select * from pv where event = 'page_viewed' and at >= ${from}
    ), s0 as (
      select anon, sn, min(at) as started, max(at) as ended, count(*) filter (where event = 'page_viewed') as views,
        (array_agg(path order by at) filter (where event = 'page_viewed'))[1] as landing,
        (array_agg(path order by at desc) filter (where event = 'page_viewed'))[1] as exit,
        (array_agg(ref order by at) filter (where ref is not null))[1] as ref, (array_agg(src order by at) filter (where src is not null))[1] as src,
        max(device) as device, max(browser) as browser, max(os) as os, max(w) as w, bool_or(user_id is not null) as member
      from m group by anon, sn having min(at) >= ${from} and count(*) filter (where event = 'page_viewed') > 0
    ), s as (
      -- browser 칸이 없는 줄 = 12/12 전 기록(유입 경로를 남기지 않던 때) → '기록 전'.
      select *, case when browser is null then '기록 전' when src is not null then '캠페인(UTM)'
        when ref ~* '^(m[.])?(cafe|blog)[.]naver[.]com' then 'SNS·커뮤니티'
        when ref ~* '(google|naver|daum|bing|duckduckgo|yahoo|yandex|baidu)[.]' then '검색'
        when ref ~* '(^|[.])(x[.]com|t[.]co|twitter[.]com|instagram[.]com|facebook[.]com|youtube[.]com|youtu[.]be|tiktok[.]com|threads[.](net|com)|discord[.](com|gg)|dcinside[.]com|arca[.]live|reddit[.]com)$' then 'SNS·커뮤니티'
        when ref is not null then '외부 사이트' else '직접 방문' end as channel,
        case when w is null then null when w < 480 then '480px 미만' when w < 768 then '480~767px' when w < 1024 then '768~1023px' when w < 1440 then '1024~1439px' else '1440px 이상' end as width
      from s0
    ), first as (
      select props->>'anonId' as anon, min(created_at) as first from analytics_events
      where event in ('page_viewed', 'home_viewed') and props->>'anonId' in (select anon from v) group by 1
    )
    select
      (select count(distinct anon) from v)::int as visitors, (select count(*) from v)::int as views,
      (select count(*) from s)::int as sessions, (select count(*) from s where views = 1)::int as bounces,
      (select coalesce(avg(extract(epoch from ended - started)), 0) from s)::float as duration,
      (select count(*) from s where member)::int as members,
      (select count(*) from first where first >= ${from})::int as new_visitors,
      (select json_agg(t) from (select to_char(at at time zone 'Asia/Seoul', ${bucket}) as k, count(distinct anon)::int as visitors, count(*)::int as views from v group by 1) t) as series,
      (select json_agg(t) from (select extract(hour from at at time zone 'Asia/Seoul')::int as h, count(distinct anon)::int as visitors, count(*)::int as views from v group by 1) t) as hours,
      ${by('channel')} as channels, ${by('device')} as devices, ${by('browser')} as browsers, ${by('os')} as systems, ${by('width')} as widths,
      (select json_agg(t) from (select case when src is not null then 'utm: ' || src else ref end as k, count(*)::int as n, count(distinct anon)::int as visitors
        from s where coalesce(src, ref) is not null group by 1 order by 2 desc limit 15) t) as sources,
      (select json_agg(t) from (select path, count(*)::int as views, count(distinct anon)::int as visitors,
        (avg(extract(epoch from dwell)) filter (where dwell < interval '30 minutes'))::float as dwell from v group by 1 order by 2 desc limit 10) t) as pages,
      (select json_agg(t) from (select x.path, x.exits, p.views from (select exit as path, count(*)::int as exits from s group by 1) x
        join (select path, count(*)::int as views from v group by 1) p using (path) order by x.exits desc limit 10) t) as exits,
      (select json_agg(t) from (select landing as path, count(*)::int as sessions, count(*) filter (where views = 1)::int as bounces from s group by 1 order by 2 desc limit 10) t) as landings,
      (select json_agg(t) from (select at, path, device from v order by at desc limit 8) t) as recent`)
  const x = r as Record<string, unknown>
  return {
    visitors: Number(x.visitors), views: Number(x.views), sessions: Number(x.sessions), bounces: Number(x.bounces), duration: Number(x.duration),
    members: Number(x.members), newVisitors: Number(x.new_visitors),
    series: json(x.series, []), hours: json(x.hours, []), channels: json(x.channels, []), sources: json(x.sources, []), devices: json(x.devices, []),
    browsers: json(x.browsers, []), systems: json(x.systems, []), widths: json(x.widths, []), pages: json(x.pages, []), exits: json(x.exits, []),
    landings: json(x.landings, []), recent: json(x.recent, []),
  }
}
