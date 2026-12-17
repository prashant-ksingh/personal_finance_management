import { useEffect, useRef, useState } from 'react'
import { numWords, type Num } from '../numbers'

const COUNT_MS = 950
const still = () => !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Counts up to the number when the tab opens; with "reduce motion" it is simply there. */
function useCount(to: number): number {
  const [at, setAt] = useState(() => (still() ? to : 0))
  const shown = useRef(at)
  useEffect(() => {
    const from = shown.current
    const set = (v: number) => {
      shown.current = v
      setAt(v)
    }
    let frame = 0
    let began = 0
    const step = (t: number) => {
      began ||= t
      const p = still() ? 1 : Math.min(1, (t - began) / COUNT_MS)
      set(p === 1 ? to : from + (to - from) * (1 - (1 - p) ** 3))
      if (p < 1) frame = requestAnimationFrame(step)
    }
    if (from !== to) frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [to])
  return at
}

function Value({ n }: { n: Num & { value: number } }) {
  const at = useCount(n.value)
  return <dd className="num-v" aria-label={numWords(n.show, n.value)}>{numWords(n.show, n.show === 'rupees' && at !== n.value ? Math.round(at / 100) * 100 : at)}</dd>
}

/** The four numbers at the top of a tab (owner 2026-12-17, D33). */
export function Numbers({ rows }: { rows: Num[] }) {
  if (!rows.length) return null
  return (
    <dl className="nums" aria-label="This tab in numbers">
      {rows.map((n) => (
        <div key={n.label} className="card num">
          <dt>{n.label}</dt>
          {n.value === null ? <dd className="num-v">—</dd> : <Value n={{ ...n, value: n.value }} />}
          <dd className={`num-n ${n.tone ?? ''}`}>{n.note}</dd>
        </div>
      ))}
    </dl>
  )
}
