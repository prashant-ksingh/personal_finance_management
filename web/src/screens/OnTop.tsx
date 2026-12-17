import { useState } from 'react'
import type { TopRow } from '../on-top'

const FEW = 3

/** What needs the owner first on this tab (owner 2026-12-17, D28). Nothing to say: nothing shown. */
export function OnTop({ rows, onGo, title = 'Needs you first' }: { title?: string; rows: TopRow[]; onGo: (go: NonNullable<TopRow['go']>) => void }) {
  const [all, setAll] = useState(false)
  if (!rows.length) return null
  return (
    <div className="ontop-wrap">
      <section className={`card ontop${rows.some((r) => r.bad) ? ' late' : ''}`} aria-labelledby="ontop-title">
        <h2 id="ontop-title">{title}</h2>
        <ul>
          {(all ? rows : rows.slice(0, FEW)).map((r) => (
            <li key={r.key}>
              <span className="t"><b>{r.title}</b><span className={r.bad ? 'error' : 'muted'}>{r.sub}</span></span>
              {r.go && <button type="button" className="ghost" aria-label={`Open ${r.title}`} onClick={() => onGo(r.go!)}>Open</button>}
            </li>
          ))}
        </ul>
        {rows.length > FEW && <button type="button" className="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${rows.length - FEW} more`}</button>}
      </section>
    </div>
  )
}
