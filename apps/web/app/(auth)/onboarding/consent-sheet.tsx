'use client'
import { useState } from 'react'
import { Sheet, Button } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import styles from './consent-sheet.module.css'
const items = [
  ['terms', '[필수] 서비스 이용약관', '/terms/service'],
  ['privacy', '[필수] 개인정보 처리방침', '/terms/privacy'],
  ['transfer', '[필수] 개인정보 국외 이전 동의', '/terms/transfer'],
  ['ai', '[필수] AI 생성 콘텐츠 안내', '/terms/ai'],
  ['marketing', '[선택] 이벤트·혜택 알림 받기', '/terms/marketing'],
  ['nightMarketing', '[선택] 야간 혜택 알림 받기', '/terms/night-marketing'],
] as const
/** 가입 화면을 열면 먼저 뜨는 약관 동의(12/24 사용자: 첫 방문 때가 아니라 회원가입할 때). 누르면 보이는 필수 항목 모두에 동의하고, 선택 항목은 고른 것만 넘긴다. */
export function ConsentSheet({ open, onAgree, onClose }: { open: boolean; onAgree: (optional: Record<string, boolean>) => void; onClose: () => void }) {
  const t = useT()
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  return <Sheet open={open} onClose={onClose} label={t('MIRO를 시작하기 전에')} compact snap={{ half: .9, full: .96 }}>
    <form className={styles.content} onSubmit={e => { e.preventDefault(); onAgree(checked) }}>
      <header className={styles.heading}><span>WELCOME TO MIRO</span><h2>{t('이야기를 시작하기 전에')}<br />{t('잠깐만 확인해 주세요')}</h2></header>
      <p className={styles.notice}>{t('캐릭터와의 대화는 AI가 만들어요. 실제와 다를 수 있으니 중요한 내용은 확인하고, 민감한 개인정보는 입력하지 마세요.')}</p>
      <div className={styles.items}>{[items.slice(0, 4), items.slice(4)].map((group, index) => <fieldset className={styles.group} key={index}>
        <legend>{t(index === 0 ? '필수 동의' : '선택 동의')}</legend>
        {group.map(([key, title, href]) => <div className={styles.row} key={key}>
          {index === 0 ? <span className={styles.requiredText}>{t(title).replace(/^\[[^\]]+\]\s*/, '')}</span> : <label><input type="checkbox" checked={!!checked[key]} onChange={e => setChecked(prev => ({ ...prev, [key]: e.target.checked }))} /><svg className={styles.check} viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6" /></svg><span>{t(title).replace(/^\[[^\]]+\]\s*/, '')}</span></label>}
          {href && <a href={href} target="_blank" rel="noopener noreferrer" aria-label={t('{title} 전문 보기', { title: t(title) })}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg></a>}
        </div>)}
      </fieldset>)}</div>
      <p className={styles.hint}>{t('동의합니다를 누르면 위 필수 항목에 동의해요. 선택 항목은 선택한 경우에만 동의해요.')}</p>
      <Button className={styles.submit} type="submit" full>{t('동의합니다')}</Button>
    </form>
  </Sheet>
}
