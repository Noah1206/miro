'use client'
import { useEffect, useState, type CSSProperties } from 'react'
import { usePathname } from 'next/navigation'
import styles from './snow.module.css'

/** 크리스마스 이벤트가 끝나는 때 — 눈과 무료권 티켓의 산타 모자가 같이 사라진다. */
export const XMAS_UNTIL = Date.parse('2027-01-01T00:00:00+09:00')

/** 긴 글을 읽고 쓰는 화면(대화방·문자방·통화·스토리 진행·만들기·작품 수정·약관)에는 내리지 않는다. */
const QUIET = /^\/(chat|live|call|create|terms|messages\/.|stories\/play|my\/characters\/.+\/edit)/

/** 큰 눈송이일수록 가까이 있는 것처럼 진하고 빠르다. delay 가 음수라 처음부터 화면 곳곳에서 내리고 있다. */
function flake() {
  const near = Math.random() ** 2, size = 4 + near * 7, fall = 42 - near * 16
  return {
    left: `${Math.random() * 100}%`, width: size, height: size, opacity: .3 + near * .3 + Math.random() * .3,
    animationDuration: `${fall}s, ${5 + Math.random() * 5}s`, animationDelay: `${Math.random() * -fall}s, ${Math.random() * -10}s`,
    '--sway': `${4 + Math.random() * 10}px`,
  } as CSSProperties
}

/** 12/23 사용자: 로그인하기 전 화면까지, 화면 전체에 눈이 내리게. 누르는 것은 막지 않고, 팝업·시트보다는 아래에 있다. */
export function Snow() {
  const quiet = QUIET.test(usePathname()), [flakes, setFlakes] = useState<CSSProperties[]>([])
  useEffect(() => { if (Date.now() < XMAS_UNTIL) setFlakes(Array.from({ length: 80 }, flake)) }, [])
  if (quiet || !flakes.length) return null
  return <div aria-hidden className={styles.snow}>{flakes.map((style, i) => <i key={i} style={style} />)}</div>
}
