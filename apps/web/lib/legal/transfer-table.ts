/**
 * 개인정보 국외 이전 표 — 처리방침 7항과 「개인정보 국외 이전 동의」(transfer.ts)가 같은 표를 쓴다(개인정보 보호법 시행령 제29조의8의 고지 항목).
 * 내용은 코드가 실제로 보내는 것(2026-10-02 AI 역할 배치 기준). 업체를 바꾸면 여기만 고치고, 처리방침 16항의 고지 기간을 지킨다.
 */
import { revisionEffective } from './revisions'

export const TRANSFER_HEAD = ['이전받는 자(연락처)', '국가', '이전 항목', '시기와 방법', '이용 목적', '보유 기간']
export const TRANSFER_ROWS: string[][] = [
  ['Google LLC (policies.google.com/privacy)', '미국', '대화 입력, 페르소나(닉네임·성별·소개), 캐릭터 설정, 최근 대화와 기억 요약, 이용자 현지 시각·언어', '대화할 때마다 암호화된 네트워크(HTTPS)로 전송', 'AI 응답 생성, 기억 정리', '응답 생성에 필요한 동안 처리'],
  ['Anthropic, PBC (anthropic.com/legal/privacy)', '미국', '대화 입력, 페르소나(닉네임·성별·소개), 캐릭터 설정, 최근 대화와 기억 요약, 이용자 현지 시각·언어', '대화할 때마다 암호화된 네트워크(HTTPS)로 전송', 'AI 응답 생성, 기억 정리', '응답 생성에 필요한 동안 처리(Anthropic API 데이터 정책에 따라 학습에 쓰지 않음, 남용 감시를 위해 최대 30일 보관)'],
  ['OpenAI, L.L.C. (openai.com/policies/privacy-policy)', '미국', '대화 입력, 페르소나(닉네임·성별·소개), 캐릭터 설정, 최근 대화와 기억 요약, 이용자 현지 시각·언어', '주 AI 공급자가 응답하지 못할 때만 암호화된 네트워크(HTTPS)로 전송', '예비 AI 응답 생성', '남용 감시를 위해 최대 30일 보관 후 삭제(OpenAI API 데이터 정책)'],
  ['OpenRouter, Inc. (openrouter.ai/privacy)', '미국 등(OpenRouter가 연결하는 모델 호스팅 업체의 소재국)', '언베일을 켠 대화방의 대화 입력, 페르소나(닉네임·성별·소개), 캐릭터 설정, 최근 대화와 기억 요약, 이용자 현지 시각·언어', '언베일을 켠 대화방에서 대화할 때마다 암호화된 네트워크(HTTPS)로 전송', '언베일 대화방의 AI 응답 생성, 기억 정리', '응답 생성에 필요한 동안 처리(대화를 저장·학습하지 않는 공급자에게만 전송)'],
  ['Modal Labs, Inc. (modal.com/legal/privacy-policy)', '미국', '사진을 만들 때 캐릭터 외모·장면 설명(영어 태그), 음성으로 들을 캐릭터 대사, 내 음성을 만든 경우 그 녹음과 읽은 문장', '사진을 만들 때, 대사를 음성으로 들을 때, 내 음성을 올릴 때 암호화된 네트워크(HTTPS)로 전송', '대화 장면 사진 생성, 캐릭터 대사 음성 합성, 내 음성 보관', '사진·대사는 생성에 필요한 동안 처리(완성된 사진은 국내 저장소에 보관), 녹음은 음성을 지우거나 계정을 삭제할 때까지'],
  ['Google LLC · Apple Inc. (policies.google.com/privacy · apple.com/legal/privacy)', '미국', '내 음성을 녹음하는 동안의 음성', '녹음하는 동안 이용자 브라우저(크롬은 Google, 사파리는 Apple)의 받아쓰기 기능이 전송', '녹음 화면의 자막 표시', '각 제공자의 음성 인식 정책에 따름'],
  ['GitHub, Inc. (github.com/site/privacy)', '미국', '데이터베이스 전체 백업(회원·대화·결제 기록 등)과 업로드 사진', '매일 1회 자동 전송(암호화된 네트워크)', '장애·데이터 손실 대비 복구', '데이터베이스 14일, 사진 3일'],
  ['Cloudflare, Inc. (cloudflare.com/privacypolicy)', '미국 등(Cloudflare 네트워크 소재국, 국내 접속은 주로 서울)', '서비스 요청 정보(접속 IP, 요청 주소, 기기·브라우저 정보)와 주고받는 내용', '서비스를 이용할 때마다 암호화된 네트워크(HTTPS)로 중계', '서비스 접속 중계, 보안(공격 차단)', '중계에 필요한 동안 처리(접속 기록은 Cloudflare 정책에 따름)'],
  ['Telegram FZ-LLC (telegram.org/privacy)', '아랍에미리트 등(Telegram 서버 소재국)', '충전 주문의 입금자명, 금액, 대조 코드, 주문번호', '이용자가 입금 확인을 요청할 때 암호화된 네트워크(HTTPS)로 전송', '운영자에게 입금 확인 요청 전달', '운영 채팅방에서 삭제할 때까지'],
  ['Google LLC — Google Ads (policies.google.com/technologies/ads)', '미국', '방문한 페이지, 광고 클릭 정보, 쿠키 식별값, 기기·브라우저 정보', '서비스 페이지를 열 때 브라우저가 전송', '광고 성과(전환) 측정', 'Google 정책에 따름'],
  ['Discord Inc. (discord.com/privacy)', '미국', '계정 삭제 기록(내부 사용자 번호와 삭제 시각), 서비스 오류 요약', '해당하는 일이 생길 때 자동 전송', '운영자 알림', '운영 채널에서 삭제할 때까지'],
]

/**
 * 11/23 사진 자동 태그 — 제작자가 올린 상황 사진을 Google 의 비전 AI 가 보고 태그·설명을 붙인다(lib/photo-tags.ts). 이전 항목이 늘어나는 변경이라
 * 30일 전 공지(revisions.ts, 시행 2026-12-23). 시행일부터 Google 줄에 그 항목이 들어가고, 그날부터 모든 제작자에게 자동 태그가 켜진다(create/actions tagSituationImage).
 */
export const PHOTO_TAG_EFFECTIVE = '2026-12-23'
export function transferRows(now = new Date()): string[][] {
  if (!revisionEffective('privacy', PHOTO_TAG_EFFECTIVE, now)) return TRANSFER_ROWS
  return TRANSFER_ROWS.map((r, i) => i !== 0 ? r : [r[0]!, r[1]!, `${r[2]}, 제작자가 올린 상황 사진`, `${r[3]}, 상황 사진을 올릴 때`, `${r[4]}, 상황 사진의 태그·설명 자동 작성`, r[5]!])
}
