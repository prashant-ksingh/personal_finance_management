import { useState } from 'react'
import type { BoardRecord } from '../decisions'
import { localDay } from '../records'
import { changeUsageLimit, changeWords, limitDay, limitWeek, newUsageLimit, spent, usageDays, usageLimits, usageWeek, type AppMinutes, type Usage, type UsageLimit } from '../usage'
import { BarChart, RowChart } from './Charts'
import { ConfirmDialog } from './Confirm'

export interface UsageProps {
  usage: Usage[]
  limits: UsageLimit[]
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
}

const at = (day: string) => new Date(`${day}T12:00:00`)
const weekday = (day: string) => at(day).toLocaleDateString('en-IN', { weekday: 'short' })
const niceDay = (day: string) => at(day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })

/** Health › Screen time: what the phone counted, and limits. Today is live on the phone only. */
export function UsagePart({ usage, limits, now, onSave }: UsageProps) {
  const [editing, setEditing] = useState<UsageLimit | 'new' | null>(null)
  const today = localDay(now)
  const days = usageDays(usage)
  const week = usageWeek(days, today)
  const last = days.filter((d) => d.day < today).at(-1)
  const set = usageLimits(limits)

  return (
    <>
      {!last && (
        <section className="card stack" aria-labelledby="usage-none">
          <h2 id="usage-none">No screen time yet</h2>
          <p>The phone counts it, only after you turn it on there: Profile › What PRFC may read › Screen time.</p>
          <p className="muted small">Each finished day then shows here, sealed like everything else.</p>
        </section>
      )}
      {last && (
        <>
          <section className="summary health-summary" aria-label="Last 7 days">
            <Stat title="Screen time a day" value={week.average === null ? '—' : spent(week.average)} sub={changeWords(week.change) || 'Last 7 days'} />
            <Stat title={`On ${niceDay(last.day)}`} value={spent(last.minutes)} sub={last.pickups === undefined ? 'The last day counted' : `${last.pickups} ${last.pickups === 1 ? 'unlock' : 'unlocks'}`} />
            <Stat title="Unlocks a day" value={week.pickups === null ? '—' : String(week.pickups)} sub="Last 7 days" />
          </section>
          <div className="life-two">
            <BarChart title="The last 7 days" head={['Day', 'Screen time']} what={(d) => (days.find((x) => x.day === d)?.apps ?? []).slice(0, 10).map((a) => ({ key: a.app, title: a.name, sub: niceDay(d), value: spent(a.minutes) }))} bars={week.days.map((d) => ({ key: d.day, label: weekday(d.day), value: d.minutes ?? 0, short: `${Math.round((d.minutes ?? 0) / 6) / 10} h`, text: `${niceDay(d.day)}: ${d.minutes === null ? 'not counted' : spent(d.minutes)}` }))} />
            {week.apps.length > 0 && <RowChart title="Most used, 7 days" head={['App', 'Time']} what={(app) => week.days.flatMap((d) => { const a = days.find((x) => x.day === d.day)?.apps.find((x) => x.app === app); return a ? [{ key: d.day, title: niceDay(d.day), sub: weekday(d.day), value: spent(a.minutes) }] : [] })} rows={week.apps.slice(0, 8).map((a) => ({ key: a.app, label: a.name, value: a.minutes, text: `${a.name}: ${spent(a.minutes)}` }))} />}
          </div>
        </>
      )}
      <section className="card stack" aria-labelledby="usage-limits">
        <div className="row">
          <h2 id="usage-limits">Limits</h2>
          <button className="ghost" onClick={() => setEditing('new')}>Add a limit</button>
        </div>
        {set.length === 0 && <p className="muted">No limits. One can be for a group of apps, or for the whole phone.</p>}
        <ul className="life-list">
          {set.map((l) => <LimitRow key={l.id} l={l} days={days} last={last} today={today} onEdit={() => setEditing(l)} />)}
        </ul>
      </section>
      {editing && <LimitDialog old={editing === 'new' ? null : editing} known={week.apps} onSave={onSave} onClose={() => setEditing(null)} />}
    </>
  )
}

const Stat = ({ title, value, sub }: { title: string; value: string; sub: string }) => (
  <article className="card"><h2>{title}</h2><p className="big">{value}</p><p className="muted">{sub}</p></article>
)

function LimitRow({ l, days, last, today, onEdit }: { l: UsageLimit; days: ReturnType<typeof usageDays>; last: ReturnType<typeof usageDays>[number] | undefined; today: string; onEdit: () => void }) {
  const d = last && limitDay(l, last)
  const w = limitWeek(l, days, today)
  const pct = d ? Math.min(100, Math.round((d.used / l.minutes) * 100)) : 0
  return (
    <li>
      <div className="grow">
        <p><strong>{l.name}</strong> <span className="muted">{spent(l.minutes)} a day</span></p>
        <p className="muted small">{l.apps.length ? l.apps.map((a) => a.name).join(', ') : 'The whole phone'}</p>
        {d && last && (
          <>
            <div className={d.state === 'over' ? 'hbar bad' : d.state === 'near' ? 'hbar warn' : 'hbar'} role="progressbar" aria-label={`${l.name}, ${niceDay(last.day)}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>
            <p className="small"><span className={d.state === 'over' ? 'bad' : undefined}>{d.state === 'over' ? d.words : `${spent(d.used)} used`}</span> on {niceDay(last.day)} · over on {w.over} of {w.read} days</p>
          </>
        )}
      </div>
      <button className="ghost" aria-label={`Change ${l.name}`} onClick={onEdit}>Change</button>
    </li>
  )
}

function LimitDialog({ old, known, onSave, onClose }: { old: UsageLimit | null; known: AppMinutes[]; onSave: UsageProps['onSave']; onClose: () => void }) {
  const [name, setName] = useState(old?.name ?? '')
  const [minutes, setMinutes] = useState(old ? String(old.minutes) : '')
  const [apps, setApps] = useState(old?.apps ?? [])
  const [error, setError] = useState('')
  // An app in the limit stays in the list even when it was not opened this week.
  const list = [...known.map(({ app, name }) => ({ app, name })), ...(old?.apps ?? []).filter((a) => !known.some((k) => k.app === a.app))].slice(0, 30)
  const keep = async (make: () => UsageLimit) => {
    try {
      await onSave(make())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }
  const fields = () => ({ name, minutes: minutes.trim() === '' ? NaN : Number(minutes), apps })
  return (
    <ConfirmDialog open title={old ? 'Change the limit' : 'A screen-time limit'} onClose={onClose} actions={
      <>
        <button className="primary" onClick={() => void keep(() => (old ? changeUsageLimit(old, fields(), new Date()) : newUsageLimit(fields(), new Date(), crypto.randomUUID())))}>Save</button>
        {old && <button className="ghost" onClick={() => void keep(() => changeUsageLimit(old, { status: 'removed' }, new Date()))}>Take it off</button>}
        <button className="ghost" onClick={onClose}>Cancel</button>
      </>
    }>
      <label>Name<input value={name} maxLength={60} placeholder="Social media" onChange={(e) => setName(e.target.value)} /></label>
      <label>Minutes a day<input inputMode="numeric" value={minutes} placeholder="60" onChange={(e) => setMinutes(e.target.value)} /></label>
      <fieldset className="life-parts">
        <legend>For these apps</legend>
        <p className="muted small">{list.length ? 'None ticked means the whole phone.' : 'For the whole phone. Apps to pick show here once the phone has counted a day.'}</p>
        {list.map((a) => (
          <label key={a.app} className="check">
            <input type="checkbox" checked={apps.some((x) => x.app === a.app)} onChange={(e) => setApps(e.target.checked ? [...apps, a] : apps.filter((x) => x.app !== a.app))} />
            {a.name}
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
    </ConfirmDialog>
  )
}
