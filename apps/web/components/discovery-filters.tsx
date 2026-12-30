'use client'
import { useState } from 'react'
import { discoveryTagLabel, type DiscoveryGroup } from '@/lib/discovery-filters'
import { useT } from '@/lib/i18n/client'
import styles from './discovery-filters.module.css'

export function DiscoveryFilters({ groups, selected, onChange, counts, defaultExpanded = false, appearance = 'table' }: { groups: DiscoveryGroup[]; selected: string[]; onChange: (tags: string[]) => void; counts?: Record<string, number>; defaultExpanded?: boolean; appearance?: 'table' | 'search' }) {
  const t = useT()
  const [expanded, setExpanded] = useState<string[]>(() => defaultExpanded ? groups.map(group => group.id) : [])
  // 12/4 사용자(C안): 탐색은 분류 탭 대신 한 상자 안에 분류마다 한 줄 — 왼쪽 분류 이름, 오른쪽 칩 한 줄(가로 스크롤), 끝에 '더 보기'로 그 줄만 펼침. 고른 칩은 줄 앞으로.
  if (appearance === 'search') {
    const toggle = (tag: string) => onChange(selected.includes(tag) ? selected.filter(value => value !== tag) : [...selected, tag])
    return <div className={styles.rows}>
      {groups.filter(group => group.tags.length).map(group => {
        const open = expanded.includes(group.id)
        const tags = open ? group.tags : [...group.tags.filter(tag => selected.includes(tag)), ...group.tags.filter(tag => !selected.includes(tag))]
        return <section key={group.id} className={styles.row} aria-labelledby={`discovery-${group.id}`}>
          <h3 id={`discovery-${group.id}`} className={styles.rowLabel}>{t(group.title)}</h3>
          <div id={`discovery-tags-${group.id}`} className={styles.rowTags} data-open={open || undefined}>
            {tags.map(tag => <button type="button" key={tag} className={styles.rowChip} aria-pressed={selected.includes(tag)} disabled={!selected.includes(tag) && selected.length >= 32}
              data-empty={counts?.[tag] === 0 || undefined}
              title={counts?.[tag] !== undefined ? t('결과 {count}개', { count: counts[tag] }) : undefined}
              /* 12/30 사용자: 고른 칩은 줄 맨 앞으로 가므로 줄도 앞으로 민다 — 옆으로 밀어 둔 줄에서는 고른 칩이 가려졌다. */
              onClick={e => { e.currentTarget.parentElement?.scrollTo({ left: 0 }); toggle(tag) }}>{t(discoveryTagLabel(tag))}</button>)}
          </div>
          <button type="button" className={styles.rowMore} aria-expanded={open} aria-controls={`discovery-tags-${group.id}`}
            aria-label={t(open ? '{name} 접기' : '{name} 더 보기', { name: t(group.title) })}
            onClick={() => setExpanded(previous => open ? previous.filter(id => id !== group.id) : [...previous, group.id])}>
            {t(open ? '접기' : '더 보기')}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} /></svg>
          </button>
        </section>
      })}
    </div>
  }
  return <div className={styles.groups} data-appearance={appearance}>
    {groups.filter(group => group.tags.length).map(group => {
      const isCollapsed = !expanded.includes(group.id)
      const visibleTags = isCollapsed ? [...group.tags.filter(tag => selected.includes(tag)), ...group.tags.filter(tag => !selected.includes(tag))] : group.tags
      return <section key={group.id} className={styles.group} aria-labelledby={`discovery-${group.id}`}>
        <h3 id={`discovery-${group.id}`} className={styles.heading}>{t(group.title)}</h3>
        <div className={styles.options} data-collapsed={isCollapsed}>
          <div id={`discovery-tags-${group.id}`} className={`${styles.tags} ${isCollapsed ? styles.singleRow : ''}`}>
            {visibleTags.map(tag => <button type="button" key={tag} aria-pressed={selected.includes(tag)} disabled={!selected.includes(tag) && selected.length >= 32}
              aria-label={t(discoveryTagLabel(tag))} data-empty={counts?.[tag] === 0 || undefined}
              title={[group.popularTags?.includes(tag) ? t('대화량 기준 인기') : '', counts?.[tag] !== undefined ? t('결과 {count}개', { count: counts[tag] }) : ''].filter(Boolean).join(' · ') || undefined}
              onClick={() => onChange(selected.includes(tag) ? selected.filter(value => value !== tag) : [...selected, tag])}>
              <span className={styles.tagLabel}>{t(discoveryTagLabel(tag))}</span>
            </button>)}
          </div>
          {group.tags.length > 1 && <button type="button" className={styles.disclosure} aria-expanded={!isCollapsed} aria-controls={`discovery-tags-${group.id}`}
            aria-label={t(isCollapsed ? '{name} 더 보기' : '{name} 접기', { name: t(group.title) })}
            onClick={() => setExpanded(previous => isCollapsed ? [...previous, group.id] : previous.filter(id => id !== group.id))}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={isCollapsed ? 'm6 9 6 6 6-6' : 'm6 15 6-6 6 6'} /></svg>
            {t(isCollapsed ? '더 보기' : '접기')}
          </button>}
        </div>
      </section>
    })}
  </div>
}
