import { useState } from 'react'
import { PART_LABEL, PARTS, sitdown, SPAN_LABEL, SPANS, spanWords, summaryText, type Gauge, type Part, type SpanKind, type WeeklyData } from '../weekly'
import type { TopRow } from '../on-top'
import { RowChart } from './Charts'
import { ConfirmDialog } from './Confirm'
import { OnTop } from './OnTop'

const TAB = { money: 'money', screen: 'health', tasks: 'tasks', inbox: 'inbox', food: 'health', health: 'health' } as const
const TAB_WORDS = { money: 'Open Finance', health: 'Open Health', tasks: 'Open Tasks', inbox: 'Open Inbox' } as const

/** Reviews › Weekly sit-down: the week against its plan, and a summary to pass to an AI. */
export function SitdownPart({ data, now, todo = [], onGo, onOpen }: { data: WeeklyData; now: Date; todo?: TopRow[]; onGo?: (v: 'money' | 'health' | 'tasks' | 'inbox') => void; onOpen?: (go: NonNullable<TopRow['go']>) => void }) {
  const [kind, setKind] = useState<SpanKind>('week')
  const [asking, setAsking] = useState(false)
  const s = sitdown(data, kind, now)
  return (
    <>
      <section className="card stack" aria-labelledby="sitdown-title">
        <div className="row">
          <h2 id="sitdown-title">{SPAN_LABEL[kind]}</h2>
          <button className="ghost" onClick={() => setAsking(true)}>Summary for an AI</button>
        </div>
        <p className="muted">{spanWords(s.span)}{s.span.days < s.span.full ? `, ${s.span.days} of ${s.span.full} days so far` : ''}</p>
        <div className="chips" role="group" aria-label="Which days">
          {SPANS.map((k) => <button key={k} className={k === kind ? 'chip primary' : 'chip'} aria-pressed={k === kind} onClick={() => setKind(k)}>{SPAN_LABEL[k]}</button>)}
        </div>
      </section>
      <section className="summary health-summary" aria-label={`${SPAN_LABEL[kind]} in short`}>
        {s.stats.map((x) => <article key={x.key} className="card"><h2>{x.title}</h2><p className="big">{x.value}</p><p className="muted">{x.sub}</p>{onGo && <button type="button" className="ghost" onClick={() => onGo(TAB[x.key])}>{TAB_WORDS[TAB[x.key]]}</button>}</article>)}
      </section>
      {onOpen && <OnTop title="Do this week" rows={todo} onGo={onOpen} />}
      {/* Each chart starts afresh for other days: its readout would otherwise point at a row that is gone. */}
      <div className="life-two sitdown-charts" key={kind}>
        {s.goals.length > 0 && <Against title="Goals to reach, % of the goal" rows={s.goals} markName="The goal" />}
        {s.caps.length > 0 && <Against title="Limits to stay under, % of the limit" rows={s.caps} markName="The limit" />}
      </div>
      <div className="life-two">
        {PARTS.map((p) => (
          <section key={p} className="card stack" aria-labelledby={`sitdown-${p}`}>
            <h2 id={`sitdown-${p}`}>{PART_LABEL[p]}</h2>
            <ul className="plain sitdown-lines">{s.lines[p].map((l) => <li key={l}>{l}</li>)}</ul>
          </section>
        ))}
      </div>
      {asking && <SummaryDialog data={data} kind={kind} now={now} onClose={() => setAsking(false)} />}
    </>
  )
}

/** Measures of different kinds on one scale: 100% is the plan. Far over is drawn full, the words give the number. */
function Against({ title, rows, markName }: { title: string; rows: Gauge[]; markName: string }) {
  const max = Math.min(200, Math.max(125, ...rows.map((r) => r.percent)))
  return <RowChart title={title} head={['What', 'Against the plan']} max={max} rows={rows.map((r) => ({ key: r.key, label: r.label, value: r.percent, mark: 100, markName, text: `${r.text} — ${r.percent}%`, flag: r.flag }))} />
}

function SummaryDialog({ data, kind, now, onClose }: { data: WeeklyData; kind: SpanKind; now: Date; onClose: () => void }) {
  const [parts, setParts] = useState<Part[]>([...PARTS])
  const [names, setNames] = useState(false)
  /** The owner's own changes to the text; a new tick starts it afresh. */
  const [edited, setEdited] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const text = edited ?? summaryText(data, { kind, parts, names }, now)
  const fresh = () => { setEdited(null); setMessage('') }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Copied. Paste it where you want it.')
    } catch {
      const box = document.getElementById('summary-text') as HTMLTextAreaElement | null
      box?.focus()
      box?.select()
      setMessage('The browser did not allow copying. The text is selected: press Ctrl+C.')
    }
  }

  return (
    <ConfirmDialog open title="Summary for an AI" onClose={onClose} actions={
      <>
        <button className="primary" disabled={!parts.length || !text.trim()} onClick={() => void copy()}>Copy summary</button>
        <button className="ghost" onClick={onClose}>Close</button>
      </>
    }>
      <p className="muted">This is all of it. PRFC sends nothing: you copy it and paste it yourself. Once pasted, the other app can read and keep it.</p>
      <fieldset className="checks">
        <legend>What goes in</legend>
        {PARTS.map((p) => (
          <label key={p} className="check">
            <input type="checkbox" checked={parts.includes(p)} onChange={(e) => { setParts(e.target.checked ? [...parts, p] : parts.filter((x) => x !== p)); fresh() }} />
            <span>{PART_LABEL[p]}</span>
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={names} onChange={(e) => { setNames(e.target.checked); fresh() }} />
        <span>Include names of people</span>
      </label>
      <label>
        The summary (you can change it)
        <textarea id="summary-text" rows={12} value={text} onChange={(e) => { setEdited(e.target.value); setMessage('') }} />
      </label>
      {!parts.length && <p className="muted">Tick at least one part.</p>}
      <p role="status">{message}</p>
    </ConfirmDialog>
  )
}
