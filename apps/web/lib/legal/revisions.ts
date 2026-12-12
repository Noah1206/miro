/**
 * 약관·처리방침 개정 대장(2026-10-05). 약관 제3조 ③·처리방침 16항이 약속한 고지 기간을 코드가 지키게 한다 —
 * 바뀌는 내용과 적용일을 적용일 7일 전(불리하거나 중요한 변경은 30일 전)부터 서비스 안에 알린다(전자상거래법 표준약관·약관규제법 제3조).
 *
 * 개정 절차: ① 여기에 항목을 추가(공지일 = 오늘, 시행일 = 공지일 + 고지 기간 이상) ② 본문은 `revisionEffective()` 로 시행일부터 바뀌게 쓴다
 * ③ /terms/revisions(바닥글 '약관 개정 안내'·약관 화면의 '바뀌는 내용 보기')가 자동으로 보여 준다 — 11/12 사용자 결정: 홈 토스트·'나' 화면 띠는 없앰(유저가 헷갈려 함), 눌렀을 때만 본다 ④ 시행일이 지나면 버전(= 시행일)도 자동으로 올라간다.
 * 날짜는 모두 한국 날짜('YYYY-MM-DD')다.
 */
export type DocKey = 'service' | 'privacy'
export type Revision = {
  doc: DocKey
  /** 바뀌기 전 버전(= 그 버전의 시행일). */
  from: string
  /** 시행일 = 바뀐 뒤 버전. */
  to: string
  /** 서비스 안에 알리기 시작한 날. */
  announcedAt: string
  /** minor: 회원에게 불리하지 않은 단순 변경(7일 전) · major: 불리하거나 중요한 변경(30일 전, 전후 비교와 따로 알림). */
  kind: 'minor' | 'major'
  changes: Array<{ clause: string; before: string; after: string }>
}
export const NOTICE_DAYS: Record<Revision['kind'], number> = { minor: 7, major: 30 }

/**
 * 출시 전(이용자 = 운영자 계정뿐)에는 비워 두고 문서 본문을 바로 고친다(10/5 사용자 결정) — 고지 기간은 기존 이용자를 위한 절차다.
 * 출시 뒤 첫 개정부터 여기에 적는다. 예:
 * { doc: 'service', from: '2026-10-05', to: '2026-11-01', announcedAt: '2026-10-25', kind: 'minor', changes: [{ clause: '제3조 ①', before: '…', after: '…' }] }
 */
export const REVISIONS: Revision[] = [
  // 11/11 창작 보상·응원·출금 조항 추가 — 회원에게 새 혜택을 주는 변경이라 7일 전 공지. 출금 자체는 처리방침 시행일(12/11)부터.
  { doc: 'service', from: '2026-11-08', to: '2026-11-18', announcedAt: '2026-11-11', kind: 'minor', changes: [
    { clause: '제10조의2 (신설)', before: '없음', after: '창작 보상(다른 회원이 쓴 워든의 10%), 응원(70%), 부정 이용 방지(하루 상한 300워든·가입 3일 미만 제외), 충전 워든에서 생긴 몫은 "수익"에 따로 쌓여 지갑으로 옮기거나(단방향) 현금 출금(3만 원 이상, 3.3% 원천징수, 2026-12-11부터)' },
    { clause: '제10조 ⑦', before: '제11조의 환불 말고는 현금으로 바꿀 수 없음', after: '제11조의 환불과 제10조의2의 창작 보상 출금 말고는 현금으로 바꿀 수 없음' },
  ] },
  // 11/12 목소리 보상 — 목소리만 올리는 회원도 보상을 받는다. 회원에게 새 혜택을 주는 변경이라 7일 전 공지.
  { doc: 'service', from: '2026-11-18', to: '2026-11-19', announcedAt: '2026-11-12', kind: 'minor', changes: [
    { clause: '제10조의2 ①·③', before: '창작 보상: 다른 회원이 쓴 워든의 10%, 하루 상한 300워든', after: '창작 보상: 다른 회원이 쓴 워든의 30%, 하루 상한 900워든(등급·독점 조건 없음)' },
    { clause: '제10조의2 ①의2 (신설)', before: '없음', after: '목소리 보상: 다른 회원이 내가 녹음해 공개한 목소리로 답을 들으면 그 대화에 쓴 워든의 3%(여러 목소리면 나눔, 하루 상한 100워든, 운영자 목소리·자기 목소리·게스트·가입 3일 미만 제외). 수익·출금은 창작 보상과 같음' },
  ] },
  // 11/14 사용자: 무료로 준 워든으로 한 대화에는 창작 보상을 주지 않는다(베이비챗과 같은 방식 — 무료 대화 원가가 보상으로 번지지 않게).
  // 이미 주던 보상을 없애는 불리한 변경이라 30일 전 공지. 코드(creator-reward.ts)도 이 시행일부터 바뀐다.
  { doc: 'service', from: '2026-11-20', to: '2026-12-14', announcedAt: '2026-11-14', kind: 'major', changes: [
    { clause: '제10조의2 ①·④', before: '무료로 준 워든(월간 제공량·가입 선물·출석 보상 등)로 한 대화에도 쓴 워든의 30%를 창작 보상으로 주고, 일반 지갑에 넣음(서비스 안에서만 사용)', after: '창작 보상은 다른 회원이 충전한 워든으로 대화한 몫에만 줌. 무료로 준 워든으로 한 대화에는 창작 보상이 없음' },
  ] },
  // 11/12 사용자: 청소년(만 14세 이상) 가입 개방 — 가입 대상이 넓어지고 가입 때 본인인증이 빠지는 변경(회원에게 불리하지 않음)이라 7일 전 공지.
  // 성인 콘텐츠(언베일)는 지금처럼 본인인증으로 성인을 확인한 회원만. 코드(가입 연령·본인인증 단계)도 이 시행일부터 바뀐다(lib/teen-open.ts).
  { doc: 'service', from: '2026-11-19', to: '2026-11-20', announcedAt: '2026-11-12', kind: 'minor', changes: [
    { clause: '제4조 ②', before: '성인 이용자를 위한 서비스 — 청소년 보호법상 청소년이 아닌 사람(만 19세가 되는 해의 1월 1일을 맞이한 사람)만 가입·이용, 가입할 때 생년월일과 휴대전화 본인인증으로 나이 확인, 본인인증 전에는 콘텐츠 이용 불가', after: '만 14세 이상이면 가입·이용 가능(가입할 때 생년월일로 확인). 성인 콘텐츠 모드 「언베일」과 성인 전용 작품은 휴대전화 본인인증으로 성인(청소년 보호법상 청소년이 아닌 사람)임을 확인한 회원만 이용. 언베일을 켜지 않은 대화에서는 성적인 장면이 나오지 않음' },
    { clause: '제4조 ⑤ (신설)', before: '없음', after: '만 19세 미만 회원이 유료 상품을 사려면 법정대리인의 동의가 필요하고, 동의 없이 결제한 경우 본인이나 법정대리인이 취소할 수 있음' },
  ] },
  { doc: 'privacy', from: '2026-11-08', to: '2026-11-20', announcedAt: '2026-11-12', kind: 'minor', changes: [
    { clause: '2항(가입 연령 확인)', before: '청소년 보호법 기준 만 19세 이상 가입 여부 확인', after: '만 14세 이상 가입 여부 확인(만 14세 미만은 가입 받지 않음)' },
    { clause: '2항·6항(본인인증)', before: '가입할 때 휴대전화 본인인증(필수)', after: '언베일을 켜거나 성인 전용 작품을 시작할 때만 휴대전화 본인인증(가입 때는 하지 않음 — 처리하는 정보가 줄어듦)' },
    { clause: '13항(청소년)', before: '청소년은 가입할 수 없고, 가입 사실을 알면 계정 삭제', after: '만 14세 미만은 가입할 수 없고 알게 되면 계정 삭제. 만 14세 이상 청소년은 가입할 수 있으나 성인 콘텐츠는 이용할 수 없음' },
  ] },
  // 11/20 사용자: 만 14세 미만도 법정대리인 동의로 가입(크랙과 같은 방식). 가입 대상이 넓어지는 변경이라 약관은 7일 전이면 되지만,
  // 처리방침에 법정대리인 확인 정보가 새로 생겨(수집 항목 추가) 30일 전 공지 — 둘 다 같은 날 시행한다. 코드는 lib/teen-open.ts childOpen.
  { doc: 'service', from: '2026-12-14', to: '2026-12-20', announcedAt: '2026-11-20', kind: 'minor', changes: [
    { clause: '제4조 ②', before: '만 14세 이상이면 가입·이용 가능, 만 14세 미만인 사실이 확인되면 계정 삭제', after: '만 14세 이상이면 가입·이용 가능. 만 14세 미만은 가입할 때 법정대리인(부모 등)의 휴대전화 본인인증으로 동의를 받은 뒤 이용 가능하고, 법정대리인의 동의 없이 가입한 사실이 확인되면 계정 삭제' },
  ] },
  // 11/22 사용자: 1워든 = 1원 개편(충전 상품 지급량 28/3배). 출금 단가를 같은 원화 가치로 내리는 것은 문구상 불리한 변경이라 30일 전 공지.
  // 그 전에 옛 단가로 새 단위 워든이 출금되지 않게 출금 시작일도 같이 미룬다. 코드는 creator-payout.ts PAYOUT_OPENS.
  { doc: 'service', from: '2026-12-20', to: '2026-12-22', announcedAt: '2026-11-22', kind: 'major', changes: [
    { clause: '제10조의2 ④', before: '2026년 12월 11일부터 출금 신청', after: '2026년 12월 22일부터 출금 신청. 출금할 때의 환산 기준은 출금 신청 화면에 표시(충전 상품 지급량을 늘린 것에 맞춰 같은 원화 가치로 조정)' },
    { clause: '제10조의2 ①의2·③', before: '하루 상한: 창작 보상 900워든, 목소리 보상 100워든', after: '하루 상한: 창작 보상 8,400워든, 목소리 보상 930워든(같은 원화 가치)' },
    { clause: '제10조의2 ⑤', before: '신청 확인 뒤 영업일 기준 7일 안에 지급', after: '매주 목요일까지 들어온 신청을 그 주 금요일(공휴일이면 다음 영업일)에 지급 — 주 1회 정산(12/11, 지급까지 걸리는 기간이 7영업일을 넘지 않아 바로 적용)' },
    { clause: '제10조의2 ②', before: '(없음)', after: '같은 기기에서 쓰인 계정끼리는 응원할 수 없고, 서로의 캐릭터·목소리로 한 대화에도 창작·목소리 보상 없음(부정 이용 방지)' },
  ] },
  { doc: 'privacy', from: '2026-12-11', to: '2026-12-20', announcedAt: '2026-11-20', kind: 'major', changes: [
    { clause: '2항(처리 항목)', before: '만 14세 미만 관련 항목 없음', after: '만 14세 미만 가입의 경우: 만 14세 미만 여부, 법정대리인 동의 시각, 법정대리인 중복가입확인정보(DI)의 해시값(법정대리인의 이름·전화번호·생년월일은 저장하지 않음)' },
    { clause: '6항(처리 위탁)', before: '코리아포트원·NHN KCP: 성인 확인을 위한 휴대전화 본인인증', after: '같음 + 만 14세 미만 가입 때 법정대리인 동의 확인을 위한 휴대전화 본인인증' },
    { clause: '13항(청소년)', before: '만 14세 미만은 가입할 수 없고 알게 되면 계정 삭제', after: '만 14세 미만은 법정대리인 동의를 받아 가입(「개인정보 보호법」 제22조의2). 동의 없이 가입한 사실을 알게 되면 계정 삭제. 법정대리인은 아동의 개인정보 열람·정정·삭제·처리정지를 요구할 수 있음' },
  ] },
  // 11/23 사진 자동 태그 — 제작자가 올린 상황 사진을 Google 의 비전 AI 로 보내 태그·설명을 붙인다. 국외 이전 항목이 늘어 처리방침 16항대로 30일 전 공지(사용자 확인).
  { doc: 'privacy', from: '2026-12-20', to: '2026-12-23', announcedAt: '2026-11-23', kind: 'major', changes: [
    { clause: '7항(국외 이전) — Google LLC', before: '이전 항목: 대화 입력, 페르소나, 캐릭터 설정, 최근 대화와 기억 요약, 이용자 현지 시각·언어 / 대화할 때마다 전송 / AI 응답 생성, 기억 정리',
      after: '같음 + 제작자가 올린 상황 사진 / 상황 사진을 올릴 때 전송 / 상황 사진의 태그·설명 자동 작성(캐릭터를 만들며 상황 사진을 올리는 경우에만)' },
  ] },
  // 12/11 사실 정정 — 11월에 이미 옮긴 운영 환경(웹·DB·사진을 운영자 국내 서버로, 접속은 Cloudflare 중계)을 반영. 수탁자·국외 이전은 공개 의무라
  // 본문은 바로 고치고(지체 없이 공개, 「개인정보 보호법」 제26조 ②·제28조의8), 이 항목은 바뀐 사실을 알리는 기록이다.
  { doc: 'privacy', from: '2026-12-23', to: '2026-12-24', announcedAt: '2026-12-11', kind: 'minor', changes: [
    { clause: '6항(처리 위탁)', before: 'Supabase: 데이터베이스와 사진 저장, 소셜 로그인 중개 / Vercel: 웹 서비스 운영', after: 'Cloudflare: 서비스 접속 중계와 보안 / Supabase: 충전 잔액 실시간 알림 전달만 / Vercel: 삭제(웹·데이터베이스·사진은 운영자 국내 서버에서 직접 운영)' },
    { clause: '7항(국외 이전)', before: 'Vercel Inc.(미국): 서비스 요청 정보, 서버 오류 기록, 방문 집계', after: 'Cloudflare, Inc.(미국 등): 서비스 요청 정보(접속 IP·요청 주소·기기 정보)와 주고받는 내용을 암호화해 중계' },
    { clause: '9항·10항', before: '클라우드 사업자 데이터센터에 저장 / Vercel Web Analytics 사용', after: '운영자가 관리하는 국내 서버에 저장 / Vercel Web Analytics 삭제' },
    { clause: '6항(처리 위탁)', before: '(없음)', after: '코리아포트원·KG이니시스: 워든 충전 때 신용카드 결제 처리' },
    { clause: '2항(처리 항목)', before: '(없음)', after: '문의 채팅을 이용한 경우: 문의 내용과 첨부한 사진, 운영자의 답변, 보낸 시각(문의 응대 목적, 탈퇴하면 함께 삭제)' },
    { clause: '10항(쿠키)', before: 'miro_anon: 방문 통계', after: 'miro_anon: 방문 통계 + 같은 기기 계정끼리 응원·창작 보상을 주고받는 부정 이용 방지' },
    { clause: '2항(처리 항목) — 자동으로 생기는 정보', before: '서비스 이용 기록(이용한 기능과 시각, 익명 방문 식별값)', after: '같음 + 방문한 화면과 들어온 경로, 기기·브라우저·운영체제 종류와 화면 폭(방문 통계용, IP 주소와 브라우저 식별 문자열 원문은 저장하지 않음)' },
  ] },
  // 11/11 창작 보상 출금 — 출금을 신청한 크리에이터에게서만 실명·계좌·주민등록번호를 받는다. 수집 항목이 늘어 처리방침 16항대로 30일 전 공지.
  { doc: 'privacy', from: '2026-11-20', to: '2026-12-11', announcedAt: '2026-11-11', kind: 'major', changes: [
    { clause: '한눈에 보기·2항(처리 항목)', before: '창작 보상 출금 관련 항목 없음', after: '창작 보상 출금을 신청한 경우: 예금주 실명, 은행·계좌번호, 주민등록번호(암호화 저장), 출금 신청·지급 내역' },
    { clause: '1항(처리 목적)', before: '창작 보상 출금 목적 없음', after: '창작 보상 출금: 송금, 「소득세법」에 따른 원천징수와 지급명세서 제출' },
    { clause: '3항(보유 기간)', before: '해당 없음', after: '출금 신청·지급 기록과 실명·계좌·주민등록번호: 지급한 해의 다음 해부터 5년(「국세기본법」 제85조의3), 반려된 신청은 반려 후 1년' },
    { clause: '5항(제3자 제공)', before: '법령에 따른 경우 제외하고 제공하지 않음', after: '같음 — 원천징수 신고·지급명세서 제출 때 국세청·지방자치단체에 법령에 따라 제공함을 명시' },
    { clause: '9항(안전성 확보 조치)', before: '주민등록번호 처리 없음', after: '주민등록번호는 AES-256 으로 암호화해 저장하고 출금 처리 화면에서만 복호화' },
  ] },
]

/** 한국 날짜 'YYYY-MM-DD'. 약관의 날짜 기준은 모두 한국 시간이다. */
export const kstDate = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' })

/** 날짜 문자열에 일수를 더한다(UTC 자정 기준 — 한국 날짜 문자열끼리의 셈이라 시간대가 끼어들지 않는다). */
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

// 고지 기간을 지키지 않은 항목은 서버가 뜨지 못한다 — 실수로 짧게 공지하는 일이 없게.
for (const r of REVISIONS) {
  if (addDays(r.announcedAt, NOTICE_DAYS[r.kind]) > r.to) throw new Error(`legal revision ${r.doc} ${r.to}: notice shorter than ${NOTICE_DAYS[r.kind]} days`)
  if (r.from >= r.to) throw new Error(`legal revision ${r.doc}: 'to' must be after 'from'`)
}

/** 그 문서의 그 개정(시행일 = to)이 지금 시행 중인가. */
export function revisionEffective(doc: DocKey, to: string, now = new Date()): boolean {
  const r = REVISIONS.find((x) => x.doc === doc && x.to === to)
  return !!r && kstDate(now) >= r.to
}

/** 지금 시행 중인 버전 — 시행일이 지난 개정 중 가장 늦은 것, 없으면 기준 버전. */
export function effectiveVersion(doc: DocKey, base: string, now = new Date()): string {
  const today = kstDate(now)
  return REVISIONS.filter((r) => r.doc === doc && r.to <= today).reduce((v, r) => (r.to > v ? r.to : v), base)
}

/** 공지는 시작됐고 아직 시행 전인 개정. */
export function pendingRevisions(now = new Date(), doc?: DocKey): Revision[] {
  const today = kstDate(now)
  return REVISIONS.filter((r) => (!doc || r.doc === doc) && r.announcedAt <= today && r.to > today)
}

/** 서비스 안에 띄울 개정 — 공지 시작부터 시행 뒤 30일까지(바뀐 사실도 한동안 보인다). */
export function noticedRevisions(now = new Date()): Revision[] {
  const today = kstDate(now)
  return REVISIONS.filter((r) => r.announcedAt <= today && today <= addDays(r.to, 30))
}
