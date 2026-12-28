'use client'
import { Children, useEffect, useState, type ReactNode } from 'react'

/** 12/28 사용자: 홈 공지가 여럿이면 한 줄 자리에서 5초씩 번갈아 — 같은 칸에 겹쳐 두고(높이는 긴 쪽) 보이는 것만 누를 수 있다. 하나뿐이면 멈춰 있다. */
export function NoticeRoll({ children, className }: { children: ReactNode; className?: string }) {
  const items = Children.toArray(children)
  const n = items.length
  const [at, setAt] = useState({ i: 0, moved: false })
  useEffect(() => {
    if (n < 2) return
    const id = setInterval(() => setAt(a => ({ i: (a.i + 1) % n, moved: true })), 5000)
    return () => clearInterval(id)
  }, [n])
  const i = at.i % Math.max(n, 1)
  return <div className={className}>{items.map((c, k) => <div key={k} inert={k !== i} data-state={k === i ? (at.moved ? 'in' : 'rest') : at.moved && k === (i - 1 + n) % n ? 'out' : undefined}>{c}</div>)}</div>
}
