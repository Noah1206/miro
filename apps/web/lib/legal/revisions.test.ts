import { describe, it, expect } from 'vitest'
import { NOTICE_DAYS, REVISIONS, addDays, effectiveVersion, kstDate, noticedRevisions, pendingRevisions, revisionEffective } from './revisions'
import { businessInfo } from './operator'
import { legalDocs } from './index'

/** 개정 대장의 날짜 셈과 '시행일부터 바뀐다'는 규칙. 출시 전엔 대장이 비어 있어 모든 문서가 기준 버전이다. */
describe('legal revisions', () => {
  it('한국 날짜로 센다', () => {
    expect(kstDate(new Date('2026-10-12T14:59:00Z'))).toBe('2026-10-12') // 한국 10/12 23:59
    expect(kstDate(new Date('2026-10-12T15:00:00Z'))).toBe('2026-10-13') // 한국 10/13 00:00
    expect(addDays('2026-10-05', NOTICE_DAYS.minor)).toBe('2026-10-12')
    expect(addDays('2026-10-05', NOTICE_DAYS.major)).toBe('2026-11-04')
  })

  it('대장에 적힌 개정마다 공지일 + 고지 기간 ≤ 시행일', () => {
    for (const r of REVISIONS) expect(addDays(r.announcedAt, NOTICE_DAYS[r.kind]) <= r.to).toBe(true)
  })

  it('대장이 비어 있으면 아무것도 예정·시행되지 않고 버전은 기준 그대로', () => {
    if (REVISIONS.length) return
    const now = new Date()
    expect(revisionEffective('service', '2099-01-01', now)).toBe(false)
    expect(effectiveVersion('service', '2026-10-05', now)).toBe('2026-10-05')
    expect(pendingRevisions(now)).toEqual([])
    expect(noticedRevisions(now)).toEqual([])
  })

  it('2027-01-31 부터 약관·안내에 없앤 문자·월간 제공량·무료 기본 대화가 남지 않고, 그 전날까지는 옛 본문 그대로', () => {
    const text = (at: string) => { const d = legalDocs(new Date(at)); return { terms: JSON.stringify([d.service, d.ai, d.refund, d.marketing, d.transfer]), purpose: JSON.stringify(d.privacy.sections[1]), version: d.service.version } }
    const before = text('2027-01-30T23:59:00+09:00'), after = text('2027-01-31T00:00:00+09:00')
    expect(before.terms).toContain('기본 대화와 캐릭터가 먼저 보내는 문자에는 알파가 들지 않습니다')
    expect(before.purpose).toContain('캐릭터가 먼저 보내는 문자를 기기 알림으로')
    for (const gone of ['ECHO', '월간 제공량', '대화·문자', '문자를 보낼 수', '보내는 문자']) expect(after.terms).not.toContain(gone)
    expect(after.terms).toContain('① 캐릭터와의 대화와 대화 장면 사진 만들기는 알파를 씁니다')
    expect(after.purpose).not.toContain('문자')
    expect([before.version, after.version]).toEqual(['2026-12-29', '2027-01-31'])
  })

  it('2027-01-31 부터 창작 보상은 10%, 현금 출금은 끝난다 — 30일 전에 공지했고 그 전날까지는 그대로(12/30)', async () => {
    const { creatorRewardRate } = await import('@/lib/usage/creator-reward'), { payoutOpen, payoutClosed } = await import('@/lib/usage/creator-payout')
    const before = new Date('2027-01-30T23:59:00+09:00'), after = new Date('2027-01-31T00:00:00+09:00')
    expect([creatorRewardRate(before), creatorRewardRate(after)]).toEqual([0.3, 0.1])
    expect([payoutOpen(before), payoutClosed(before), payoutOpen(after), payoutClosed(after)]).toEqual([true, false, false, true])
    const notice = REVISIONS.find(r => r.doc === 'service' && r.to === '2027-01-31' && r.changes.some(c => c.after.includes('현금 출금 종료')))!
    expect([notice.kind, addDays(notice.announcedAt, 30) <= notice.to]).toEqual(['major', true])
    const terms = (at: Date) => JSON.stringify(legalDocs(at).service)
    expect(terms(before)).toContain('쓴 알파의 30%를 만든 회원에게')
    expect(terms(before)).toContain('현금으로 출금을 신청할 수 있습니다')
    expect(terms(after)).toContain('쓴 알파의 10%를 만든 회원에게')
    expect(terms(after)).toContain('수익은 현금으로 출금할 수 없습니다')
    expect(terms(after)).toContain('제11조의 환불 말고는 현금으로 바꿀 수 없습니다')
    for (const gone of ['출금을 신청할 수 있습니다', '창작 보상 출금 말고는', '원천징수한 뒤']) expect(terms(after)).not.toContain(gone)
  })
  it('약관 제3조 ① 본문에 전자상거래법 제10조 항목이 다 있다', () => {
    const line = businessInfo()
    for (const part of ['대표자 조현웅', '주소 경상남도 양산시 금오16길 122', '사업자등록번호 508-14-52353', '전화 010-4090-5045', '통신판매업 신고 면제(간이과세자)', '호스팅 서비스 제공 운영자 직접 운영(대한민국)(웹 서비스·데이터베이스·사진 저장), Cloudflare, Inc.(접속 중계·보안)']) {
      expect(line).toContain(part)
    }
  })
})
