import type { LegalDoc } from './index'
import { operatorEmail, operatorName, privacyOfficer } from './operator'
import { TRANSFER_HEAD, transferRows } from './transfer-table'
import { revisionEffective } from './revisions'

/**
 * 개인정보 국외 이전 동의(2026-10-05) — 가입 화면에서 약관·처리방침 동의와 **따로** 받는다(개인정보 보호법 제28조의8 ① 1호, 시행령 제29조의8의 고지 항목).
 * 처리방침 7항은 계약 이행을 위한 처리위탁·보관으로서 공개(제28조의8 ① 3호)를 근거로 삼지만, 이용자가 동의 여부를 분명히 알고 고르게 하기 위해 별도 동의를 함께 받는다.
 * 표는 transfer-table.ts 가 처리방침과 공유한다.
 */
export const transferConsent = (now = new Date()): Pick<LegalDoc, 'intro' | 'sections'> => {
  const alphaChat = revisionEffective('service', '2027-01-31', now)   // 약관 제8·10조 개정과 함께
  return {
  intro: `${operatorName()}(이하 "운영자")는 AI 응답 생성 등 MIRO 서비스를 제공하기 위해 이용자의 개인정보를 국외 업체에서 처리하거나 보관하게 합니다. 「개인정보 보호법」 제28조의8에 따라 아래 내용을 알리고, 서비스 이용약관·개인정보 처리방침 동의와 별도로 동의를 받습니다.`,
  sections: [
    {
      title: '1. 국외로 이전되는 개인정보',
      blocks: [
        '다음 업체에 개인정보 처리를 맡기거나 보관하게 하면서 개인정보가 국외로 이전됩니다. 모든 전송은 암호화된 네트워크(HTTPS)로 이루어집니다.',
        { table: { head: TRANSFER_HEAD, get rows() { return transferRows() } } },   // 읽을 때마다 — 시행일이 지나면 서버를 다시 켜지 않아도 바뀐다
      ],
    },
    {
      title: '2. 동의를 거부할 권리와 불이익',
      blocks: [
        { important: `이 동의는 거부할 수 있습니다. 다만 캐릭터의 ${alphaChat ? '대화·사진' : '대화·문자·사진'}이 위 업체의 AI로 만들어지고 서비스가 위 업체의 클라우드에서 운영되므로, 동의하지 않으면 MIRO에 가입하거나 이용할 수 없습니다.` },
        '동의한 뒤에도 언제든 철회할 수 있습니다. 철회는 마이페이지 > 설정 > 계정 삭제로 하며, 계정을 삭제하면 개인정보 처리방침 3항의 보유 기간에 따라 개인정보를 파기하고 그 뒤로는 국외로 이전하지 않습니다.',
      ],
    },
    {
      title: '3. 이전되는 개인정보를 보호하는 조치',
      blocks: [
        { list: [
          '각 업체의 서비스 약관과 데이터 처리 조건(처리위탁 계약)에 따라 목적 밖의 이용을 막습니다.',
          '운영자는 이용자의 대화로 AI 모델을 학습시키지 않으며, 언베일 대화는 대화를 저장·학습하지 않는 공급자에게만 보냅니다.',
          '이용자가 대화에 적은 내용이 그대로 AI에 전달되므로, 알리고 싶지 않은 민감한 정보는 적지 않도록 안내합니다.',
          '데이터베이스와 사진의 원본은 대한민국 서울 리전에 저장하고, 백업은 비공개 저장소에 정해진 기간만 보관합니다.',
        ] },
      ],
    },
    {
      title: '4. 문의',
      blocks: [
        { list: [`개인정보 보호책임자: ${privacyOfficer()}`, `연락처: ${operatorEmail()}`] },
        '국외 이전에 관해 궁금한 점이나 요청은 위 연락처로 알려 주세요. 10일 안에 처리하고 결과를 알려 드립니다.',
      ],
    },
  ],
  }
}
