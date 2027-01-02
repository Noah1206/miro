import { appendFile } from 'node:fs/promises'
import { and, eq, gte, lt, ne, sql } from 'drizzle-orm'
import { db, aiBudgetCounters, aiUsage, bankTransferOrders, creatorPayouts, opsAlerts, opsBackupRuns, realityPushJobs } from '@miro/db'
import { budgetPolicy, startOfDayKST } from '@/lib/usage/ai-usage'
import { observe } from '@/lib/observe'
import { carbonPassUntil } from '@/lib/usage/creator-reward'

export type OpsAlert = { key: string; title: string; detail: string }

/** 같은 알림은 이 간격 안에 다시 보내지 않는다. */
const REPEAT_MS = 6 * 3600_000
/** 백업은 하루 한 번(03시 KST)인데 GitHub 스케줄이 몇 시간씩 밀리므로 하루 반을 넘겨야 멈춘 것으로 본다. */
const BACKUP_STALE_MS = 36 * 3600_000
const CONNECTED: OpsAlert = { key: 'connected', title: 'MIRO 운영자 알림 연결됨', detail: '이 채널로 AI 제공자 장애, 일일 예산 소진, 24시간 넘은 입금 대기, 푸시 발송 실패, 정기 백업 멈춤, 출금 대기·세금 기한을 알려요.' }

/**
 * 운영자가 알아야 할 상태만 고른다 — 사용자에게 가는 알림이 아니다.
 * 출시 게이트 "제공자 장애와 예산 소진이 운영자에게 닿는다" 의 구현. 판단은 전부 DB 기록으로 한다.
 */
export async function collectOpsAlerts(now = new Date()): Promise<OpsAlert[]> {
  const out: OpsAlert[] = []
  const quarter = new Date(now.getTime() - 15 * 60_000)
  // 11/18 공급자 안전 필터가 내용을 막은 것(content_blocked)은 장애가 아니다 — 비율에서 뺀다(새벽엔 호출이 적어 몇 건만 막혀도 오경보가 났다).
  // 마지막 오류는 가장 최근 실패의 오류 문구(예전 max() 는 비어 '기록 없음'으로 보였다).
  // 아직 진행 중인 호출(reserved: 시작 때 성공=false 로 넣고, 정산은 그 요청이 끝난 뒤)은 뺀다 — 11/19 00:11 다른 크론 요청의 캐릭터 작업 4건이 진행 중이라 '4건 중 4건 실패·기록 없음' 오경보.
  const [ai] = await db.select({
    total: sql<number>`count(*) filter (where ${aiUsage.ok} or coalesce(${aiUsage.error}, '') not like 'content_blocked%')::int`,
    failed: sql<number>`count(*) filter (where not ${aiUsage.ok} and coalesce(${aiUsage.error}, '') not like 'content_blocked%')::int`,
    lastError: sql<string | null>`(array_agg(${aiUsage.error} order by ${aiUsage.createdAt} desc) filter (where not ${aiUsage.ok} and ${aiUsage.error} is not null and ${aiUsage.error} not like 'content_blocked%'))[1]`,
    credit: sql<string | null>`string_agg(distinct ${aiUsage.provider}, ', ') filter (where ${aiUsage.error} = 'provider_http_402')`,
  }).from(aiUsage).where(and(gte(aiUsage.createdAt, quarter), ne(aiUsage.status, 'reserved')))
  // 1/2 잔액이 없는 공급자는 10분에 한 번만 불러(orchestrator creditPause) 아래 실패 비율로는 드러나지 않는다 — 한 건만 있어도 따로 알린다.
  if (ai?.credit) out.push({ key: 'ai_credit', title: 'AI 잔액 부족', detail: `${ai.credit} 호출이 잔액 부족(402)으로 거절됐어요. 예비 모델이 대신 답하는 동안 원가가 더 들 수 있어요. 충전하면 10분 안에 저절로 돌아와요.` })
  if (ai && ai.total >= 3 && ai.failed * 2 >= ai.total) {
    out.push({ key: 'ai_failures', title: 'AI 제공자 장애 의심', detail: `최근 15분 호출 ${ai.total}건 중 ${ai.failed}건 실패. 마지막 오류: ${(ai.lastError ?? '').slice(0, 120) || '기록 없음'}` })
  }

  const limit = budgetPolicy().global ?? {}
  const [today] = await db.select().from(aiBudgetCounters).where(eq(aiBudgetCounters.key, `${startOfDayKST(now).toISOString()}:global`))
  if (today) {
    const cost = Number(today.cost)
    if (limit.cost && cost >= limit.cost * 0.8) {
      out.push({ key: 'budget_cost', title: cost >= limit.cost ? 'AI 일일 예산 소진' : 'AI 일일 예산 80% 도달', detail: `오늘 $${cost.toFixed(3)} / 상한 $${limit.cost}. 소진되면 새 생성이 멈춰요.` })
    }
    if (limit.requests && today.requests >= limit.requests * 0.8) {
      out.push({ key: 'budget_requests', title: today.requests >= limit.requests ? 'AI 일일 호출 한도 소진' : 'AI 일일 호출 한도 80% 도달', detail: `오늘 ${today.requests}회 / 상한 ${limit.requests}회` })
    }
  }

  const dayAgo = new Date(now.getTime() - 24 * 3600_000)
  const [orders] = await db.select({ n: sql<number>`count(*)::int` }).from(bankTransferOrders)
    .where(and(eq(bankTransferOrders.status, 'awaiting'), lt(bankTransferOrders.createdAt, dayAgo), gte(bankTransferOrders.expiresAt, now)))
  if (orders && orders.n > 0) {
    out.push({ key: 'orders_waiting', title: '입금 대기 주문 확인 필요', detail: `24시간 넘게 입금 대기 중인 주문 ${orders.n}건. 통장을 확인하고 운영자 앱 /payments 에서 승인하거나 거절해 주세요.` })
  }

  const [push] = await db.select({ n: sql<number>`count(*)::int` }).from(realityPushJobs)
    .where(and(eq(realityPushJobs.status, 'failed'), gte(realityPushJobs.createdAt, dayAgo)))
  if (push && push.n >= 3) out.push({ key: 'push_failed', title: '푸시 발송 실패 누적', detail: `최근 24시간 실패 ${push.n}건` })

  out.push(...await payoutAlerts(now))

  // 백업이 한 번도 없던 때(설정 전)는 조용히 둔다 — 한 번 돌기 시작한 백업이 멈추는 것을 잡는다.
  // 이 조회가 실패해도(표 누락 등) 위에서 모은 알림은 보내야 한다 — 따로 잡아 그 자체를 알림으로 올린다.
  try {
    const [backup] = await db.select({ at: sql<string | null>`max(${opsBackupRuns.finishedAt})::text` }).from(opsBackupRuns)
    const lastBackup = backup?.at ? new Date(backup.at) : null
    if (lastBackup && now.getTime() - lastBackup.getTime() > BACKUP_STALE_MS) {
      const hours = Math.floor((now.getTime() - lastBackup.getTime()) / 3600_000)
      out.push({ key: 'backup_stale', title: '정기 백업 멈춤', detail: `마지막으로 보관된 백업이 ${hours}시간 전이에요. GitHub 비공개 저장소 miro-backups 의 Actions 실행 기록을 확인해 주세요.` })
    }
  } catch (e) {
    out.push({ key: 'backup_check_failed', title: '백업 상태 확인 실패', detail: `ops_backup_runs 를 읽지 못했어요: ${(e as Error).message.slice(0, 120)}` })
  }
  return out
}

/**
 * 유지보수 크론(15분)마다 부른다. 운영자 채널(opsChannel)이 없으면 세기만 하고 보내지 않는다.
 * 채널을 처음 본 뒤 한 번 '연결됨' 인사를 보내 채널이 살아 있는지 확인시켜 준다.
 */
export async function notifyOperators(now = new Date()): Promise<{ alerts: number; sent: number }> {
  const post = opsChannel()
  const payPost = opsChannel(true)
  const alerts = await collectOpsAlerts(now)
  if (!post) {
    if (alerts.length) observe('ops.alerts_unsent', { keys: alerts.map((a) => a.key).join(',') })
    return { alerts: alerts.length, sent: 0 }
  }
  const cutoff = new Date(now.getTime() - REPEAT_MS)
  let sent = 0
  for (const a of [CONNECTED, ...alerts]) {
    const [prev] = await db.select({ at: opsAlerts.lastSentAt }).from(opsAlerts).where(eq(opsAlerts.key, a.key))
    if (prev && (a.key === CONNECTED.key || prev.at > cutoff)) continue
    const payment = a.key === 'orders_waiting'
    if (!(await ((payment && payPost) || post)(`**${a.title}**\n${a.detail}`))) { observe('ops.alert_failed', { key: a.key }); continue }
    await db.insert(opsAlerts).values({ key: a.key, lastSentAt: now, detail: a.detail })
      .onConflictDoUpdate({ target: opsAlerts.key, set: { lastSentAt: now, detail: a.detail } })
    if (a.key !== CONNECTED.key && !payment) await queueForResponder(a.key, `${a.title}\n${a.detail}`)
    sent++
  }
  return { alerts: alerts.length, sent }
}

/**
 * 알림이 아닌 운영 기록 한 줄(반복 억제 없음). 채널이 없으면 보내지 않고 false.
 * DB 밖에 남아야 하는 사실(예: 계정 삭제 — 백업에서 복구하면 되살아난다)을 운영자 채널에 적어 둔다.
 * kind 를 주면 자동 대응 대기열에도 남긴다 — 사용자가 쓴 글(문의)과 단순 기록에는 주지 않는다.
 */
export async function postOperatorNote(content: string, kind?: 'server_error'): Promise<boolean> {
  if (kind) await queueForResponder(kind, content)
  const post = opsChannel()
  return post ? post(content) : false
}

/**
 * 12/23 사용자: 작품을 처음 공개해 카본 7일 무료권을 받으면 서버 봇으로. 이벤트 기간이 아니면 보내지 않는다.
 * 작품 이름과 주소만 보낸다 — 회원 이름·이메일은 처리방침의 텔레그램 전송 항목에 없다(만든 사람은 작품 화면에 보인다).
 */
export async function noteCarbonPass(userId: string, characterId: string, name: string): Promise<void> {
  try {
    const until = await carbonPassUntil(userId)
    if (!until || until.getTime() < Date.now() + 6 * 86_400_000) return   // 이벤트가 끝난 뒤 공개한 작품 — 남아 있는 예전 무료권을 새로 받은 것으로 알리지 않는다
    const end = until.toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    if (!(await postOperatorNote(`**Opus 7일 무료권 받음**\n작품: ${name}\n${end}까지\nhttps://miroapp.app/character/${characterId}`))) observe('ops.alert_failed', { key: 'carbon_pass' })
  } catch (e) { observe('ops.alert_failed', { key: 'carbon_pass', error: e instanceof Error ? e.message.slice(0, 120) : 'unknown' }) }
}

/**
 * 12/22 사용자: 대화 실패(답을 못 만든 턴)도 서버 봇으로 — 화면에 실패 문구만 나가고 서버 오류로는 잡히지 않아 로그를 봐야 알 수 있었다.
 * 원인 코드와 코드 위치만 보낸다(오류 글에는 이용자 글이 섞일 수 있다). 같은 원인은 10분에 한 번.
 */
const turnFailures = new Map<string, number>()
export async function noteTurnFailure(o: { sessionId: string; turn: number; model: string; cause: string; error: unknown }): Promise<void> {
  const e = o.error instanceof Error ? o.error : null
  const at = (e?.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 5).join('\n').slice(0, 800)
  const key = `${o.cause}|${e?.name}|${at.split('\n')[0]}`, now = Date.now()
  if ((turnFailures.get(key) ?? 0) > now - 10 * 60_000) return
  if (turnFailures.size > 200) turnFailures.clear()
  turnFailures.set(key, now)
  await postOperatorNote(`**대화 실패** (${o.model})\n원인: ${o.cause === 'other' ? e?.name ?? '알 수 없음' : o.cause}\n대화방 ${o.sessionId} · ${o.turn}번째 답\n${at}`, 'server_error').catch(() => false)
}

/** 12/22 운영 맥의 자동 대응기가 읽는 파일(MIRO_OPS_INBOX, 한 줄에 하나). 봇은 자기가 보낸 메시지를 되읽을 수 없어 따로 남긴다. */
async function queueForResponder(kind: string, content: string): Promise<void> {
  const file = process.env.MIRO_OPS_INBOX?.trim()
  if (!file) return
  await appendFile(file, `${JSON.stringify({ at: Date.now(), kind, content: content.slice(0, 4000) })}\n`)
    .catch((e) => observe('ops.inbox_failed', { error: e instanceof Error ? e.message.slice(0, 120) : 'unknown' }))
}

/**
 * 운영자 채널 — 12/22 사용자: 서버·운영 알림은 전용 봇(MIRO_OPS_TELEGRAM_BOT_TOKEN), 입금·결제 알림(payment)은 입금 봇.
 * 전용 봇이 없으면 예전처럼 입금 봇, 그것도 없으면 Discord 웹훅. 대화방은 MIRO_OPS_TELEGRAM_CHAT_ID 로 바꿀 수 있다.
 */
function opsChannel(payment = false): ((content: string) => Promise<boolean>) | null {
  const token = ((!payment && process.env.MIRO_OPS_TELEGRAM_BOT_TOKEN) || process.env.MIRO_TELEGRAM_BOT_TOKEN)?.trim()
  const chat = ((!payment && process.env.MIRO_OPS_TELEGRAM_CHAT_ID) || process.env.MIRO_TELEGRAM_CHAT_ID)?.trim()
  if (token && chat) return (content) => postTelegram(token, chat, content)
  const webhook = process.env.MIRO_OPS_DISCORD_WEBHOOK?.trim()
  return webhook ? (content) => postDiscord(webhook, content) : null
}

/** **굵게** 만 HTML 굵게로 — 나머지 글자는 그대로 보이게 이스케이프한다. */
const telegramHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')

async function postTelegram(token: string, chat: string, content: string): Promise<boolean> {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: `🚨 MIRO 운영\n${telegramHtml(content).slice(0, 3800)}`, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    })
    return r.ok
  } catch { return false }
}

async function postDiscord(url: string, content: string): Promise<boolean> {
  try {
    const r = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'MIRO 운영', content: content.slice(0, 1900) }),
      signal: AbortSignal.timeout(5000),
    })
    return r.ok
  } catch { return false }
}

/**
 * 11/11 창작 보상 출금 — 3일 넘은 출금 대기, 그리고 지난달 지급이 있으면 세금 기한 알림.
 * 원천세 신고·납부는 다음 달 10일(1·5·9·10일에), 간이지급명세서는 다음 달 말일(20·25일과 말일에). 키에 날짜를 넣어 그날 한 번만 간다.
 */
async function payoutAlerts(now: Date): Promise<OpsAlert[]> {
  const out: OpsAlert[] = []
  const [waiting] = await db.select({ n: sql<number>`count(*)::int` }).from(creatorPayouts)
    .where(and(eq(creatorPayouts.status, 'requested'), lt(creatorPayouts.createdAt, new Date(now.getTime() - 3 * 86_400_000))))
  if (waiting && waiting.n > 0) out.push({ key: 'payouts_waiting', title: '출금 신청 송금 필요', detail: `3일 넘게 기다리는 창작 보상 출금 ${waiting.n}건. 운영자 앱 /payouts 에서 송금 후 '송금 완료'를 눌러 주세요.` })

  const k = new Date(now.getTime() + 9 * 3600_000)
  const day = k.getUTCDate(), lastDay = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() + 1, 0)).getUTCDate()
  const withholding = [1, 5, 9, 10].includes(day), statement = [20, 25, lastDay].includes(day)
  if (!withholding && !statement) return out
  const from = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() - 1, 1) - 9 * 3600_000)
  const to = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), 1) - 9 * 3600_000)
  const [last] = await db.select({ people: sql<number>`count(distinct ${creatorPayouts.userId})::int`, gross: sql<number>`coalesce(sum(${creatorPayouts.grossKRW}), 0)::int`,
    incomeTax: sql<number>`coalesce(sum(${creatorPayouts.incomeTaxKRW}), 0)::int`, localTax: sql<number>`coalesce(sum(${creatorPayouts.localTaxKRW}), 0)::int` })
    .from(creatorPayouts).where(and(eq(creatorPayouts.status, 'paid'), gte(creatorPayouts.decidedAt, from), lt(creatorPayouts.decidedAt, to)))
  if (!last || last.people === 0) return out
  const month = new Date(from.getTime() + 9 * 3600_000).toISOString().slice(0, 7)
  const today = k.toISOString().slice(0, 10), won = (n: number) => `${n.toLocaleString('ko-KR')}원`
  if (withholding) out.push({ key: `tax_withholding:${today}`, title: `원천세 신고·납부 기한 ${k.getUTCMonth() + 1}월 10일`,
    detail: `${month} 창작 보상 지급 — 홈택스 원천징수이행상황신고 사업소득(A25): 인원 ${last.people}명 · 총지급액 ${won(last.gross)} · 소득세 ${won(last.incomeTax)}, 이어서 위택스 지방소득세 ${won(last.localTax)}. 자세한 값은 운영자 앱 /payouts?month=${month}` })
  if (statement) out.push({ key: `tax_statement:${today}`, title: `간이지급명세서(사업소득) 제출 기한 ${k.getUTCMonth() + 1}월 ${lastDay}일`,
    detail: `${month} 지급분 ${last.people}명. 운영자 앱 /payouts?month=${month} 의 'CSV' 를 받아 홈택스 간이지급명세서(거주자의 사업소득)에 제출해 주세요.` })
  return out
}
