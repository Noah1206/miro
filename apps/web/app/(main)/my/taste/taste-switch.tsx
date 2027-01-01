'use client'
import { useState, useTransition } from 'react'
import { Switch } from '@/components/ui/switch'
import { useToast } from '@/components/ui'
import { useT } from '@/lib/i18n/client'

export function TasteSwitch({ initial, save }: { initial: boolean; save: (on: boolean) => Promise<void> }) {
  const t = useT(), toast = useToast()
  const [on, setOn] = useState(initial)
  const [pending, start] = useTransition()
  return <Switch name="taste" checked={on} disabled={pending} label={t('취향에 맞춰 추천받기')}
    hint={t('대화한 작품과 되돌린 이유로 추천과 답변을 맞춰요. 대화 내용은 쓰지 않아요. 끄면 고른 이유를 바로 지워요.')}
    onChange={v => { setOn(v); start(async () => { try { await save(v) } catch { setOn(!v); toast(t('저장하지 못했어요. 다시 시도해 주세요.'), 'error') } }) }} />
}
