'use client'
import { useEffect, useId, useState } from 'react'
import { UnveilSwitch } from '@/components/unveil-switch'
import { useUnveilEnable } from '@/components/unveil-unlock'
import { useToast } from '@/components/ui'
import { useT } from '@/lib/i18n/client'
import { getUnveilLevel, setUnveilLevel } from './actions'

type Level = Awaited<ReturnType<typeof getUnveilLevel>>

export function HomeUnveilToggle({ enabled, signedIn }: { enabled: boolean; signedIn: boolean }) {
  const t = useT(), toast = useToast()
  const [on, setOn] = useState(enabled)
  const [level, setLevel] = useState<Level | null>(null)
  const { apply, pending, sheets } = useUnveilEnable({ signedIn, returnTo: '/home?unveil=enable', onChange: setOn })
  const descriptionId = useId()
  // 12/7 언베일이 켜져 있을 때만 수위를 고른다(기본 아주 노골적).
  useEffect(() => { if (on && signedIn && level === null) getUnveilLevel().then(setLevel).catch(() => {}) }, [on, signedIn, level])
  const changeLevel = (next: Level) => {
    const prev = level
    setLevel(next)
    setUnveilLevel(next).then(ok => { if (!ok) throw new Error() }).catch(() => { setLevel(prev); toast(t('변경하지 못했어요. 다시 시도해 주세요.')) })
  }
  return <>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span id={descriptionId} className="sr-only">{t('일반과 언베일의 대화·기억은 따로 보관돼요.')}</span>
      <UnveilSwitch label={t('언베일')} accessibleLabel={t('언베일 (성인 모드)')} describedBy={descriptionId}
        checked={on} disabled={pending} onChange={next => apply(next)} intense />
      {on && level && (
        <select aria-label={t('언베일 수위')} value={level} onChange={e => changeLevel(e.target.value as Level)}
          style={{ height: 28, padding: '0 6px', borderRadius: 6, border: '1px solid var(--color-surface-3)', background: 'var(--color-surface-2)', color: 'var(--color-text-primary)', font: 'inherit', fontSize: 12 }}>
          <option value="soft">{t('은은하게')}</option>
          <option value="direct">{t('직접적')}</option>
          <option value="max">{t('아주 노골적')}</option>
        </select>
      )}
    </span>
    {sheets}
  </>
}
