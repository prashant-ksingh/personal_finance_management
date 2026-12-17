import type { Sticky } from '../stickies'
import { arrange, keptWidgets, WIDGETS, type Widget } from '../widgets'
import { ManageWidgets, Stickies } from './Widgets'
import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import {
  AREA_LABEL,
  AREAS,
  CATEGORIES,
  CATEGORY_LABEL,
  columns,
  formatRupees,
  KIND_LABEL,
  INCOMES, KINDS,
  latestVersions,
  localDay,
  MAX_TEXT,
  moneyLeft,
  parseRupees,
  scheduleFor,
  type Area,
  type Category,
  type Entry,
  type Kind,
  type NewEntry,
} from '../records'
import { AREA_SHORT, AREA_VIEWS, inView, todayArea } from '../area'
import { necessity, overLimits, type Limit } from '../finance'
import { briefLines, needsYou, planFor, runningSpend, spendDays, type BoardData, type NeedItem } from '../dashboard'
import { greet } from '../greetings'
import { isLater, type Later } from '../later'
import { LaterPick } from './Flyouts'
import { inForce, latest, type Bylaw } from '../decisions'
import { currentTargets, weekSummary } from '../health'
import { expectedProgress, isBehind } from '../projects'
import { current, reviewStreak, type Review } from '../reviews'
import { taskStatus, todayTasks } from '../tasks'
import { FocusCard } from './Focus'
import type { Section } from './Shell'
import { healthBehind, spendByDay, spendsBehind, stepsByDay } from '../what'
import { BarChart } from './Charts'
import { FlowCard } from './Flow'
import { TodayTasksCard } from './Tasks'

interface Props {
  entries: Entry[]
  limits: Limit[]
  /** What is new, and what is left to set up (D10). */
  start?: ReactNode
  /** Everything the dashboard cards read. Optional so the screen also works on its own. */
  board?: BoardData
  bylaws?: Bylaw[]
  name?: string
  /** Today's evening review is due or open. */
  reviewDue?: boolean
  onReview?: () => void
  /** Reviews held, also while their words are hidden: the card tells only when. */
  reviewsHeld?: Review[]
  privateHidden?: boolean
  numbers?: ReactNode
  onGo?: (v: Section) => void
  /** Opens one record on its tab. */
  onOpen?: (tab: Section, card: string) => void
  /** What is put off with "Later", and how to put something off. */
  later?: Later
  onLater?: (key: string, days: number) => void
  /** Changes when "Add a spend" is chosen from the menu: the input box opens as a spend. */
  quickSpend?: number
  /** What the input box opens as. */
  quickKind?: Exclude<Kind, 'budget'>
  stickies?: Sticky[]
  onSticky?: (s: Sticky) => Promise<void>
  /** Shown above everything, when something changed elsewhere. */
  catchUp?: ReactNode
  /** Opens "Ask the board". */
  onAsk?: () => void
  now: Date
  onAdd: (e: NewEntry) => Promise<void>
  /** Saves a new version of a record (ticking a task). */
  onSave?: (e: Entry) => Promise<void>
}

const EMPTY: BoardData = { people: [], contacts: [], projects: [], decisions: [], reviews: [], health: [], healthTargets: [] }

export function Home({ start, entries, limits, board = EMPTY, bylaws = [], name = '', reviewDue = false, reviewsHeld, privateHidden = false, numbers, later = {}, onLater, onReview, onGo, onOpen, quickSpend = 0, quickKind = 'spend', stickies = [], onSticky, catchUp, onAsk, now, onAdd, onSave }: Props) {
  const day = localDay(now)
  const month = day.slice(0, 7)
  const [area, setArea] = useState(() => todayArea.get())
  const [widgets, setWidgets] = useState(() => keptWidgets.get())
  const [arranging, setArranging] = useState(false)
  const [chart, setChart] = useState<'spend' | 'steps' | null>(null)
  // Only what belongs to the chosen area; money, people and health stay whole, or their numbers would be wrong.
  const mine = latestVersions(entries).filter((e) => inView(area, e.area))
  const schedule = scheduleFor(mine, day)
  const money = moneyLeft(entries, month)
  const byArea = columns(entries, day)
  const needs = needsYou(board, now).filter((n) => inView(area, n.area) && !isLater(later, n.key, now))
  const brief = briefLines(entries.filter((e) => e.kind !== 'task' || inView(area, e.area)), now)
  const plan = planFor(entries, board.reviews, now)
  const hello = greet(now, name)

  const cards: Record<Widget, ReactNode> = {
    review: (
        <ReviewCard reviewDue={reviewDue} onReview={onReview} reviews={reviewsHeld ?? board.reviews} bylaws={bylaws} now={now} />
    ),
    tasks: (
        onSave && <TodayTasksCard entries={entries} area={area} now={now} onSave={onSave} onBoard={() => onGo?.('tasks')} />
    ),
    schedule: (
        <article className="card" aria-labelledby="today-title">
          <h2 id="today-title">Today</h2>
          {schedule.length ? (
            <ol className="schedule">
              {schedule.map((e) => (
                <li key={e.id}>
                  <time>{e.time}</time>
                  <span className="text">{e.text}</span>
                  <span className="tag">{AREA_LABEL[e.area]}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">Nothing scheduled today.</p>
          )}
        </article>
    ),
    money: (
        <article className="card money blue-card" aria-labelledby="money-title">
          <h2 id="money-title">Money left this month</h2>
          <Money money={money} onSetBudget={(amount) => onAdd({ area: 'personal', kind: 'budget', text: 'Monthly budget', amount })} />
          <Necessity entries={entries} month={month} />
        </article>
    ),
    flow: <FlowCard entries={entries} now={now} onMore={onGo && (() => onGo('money'))} />,
    needs: (
        <NeedsCard needs={needs} brief={brief} onLater={onLater} onGo={onGo} onOpen={onOpen} plan={{ ...plan, items: plan.items.filter((e) => inView(area, e.area)) }} />
    ),
    dots: (
        <SpendDots entries={entries} month={month} today={day} onSee={() => setChart('spend')} />
    ),
    health: !privateHidden && (
        <HealthRing board={board} now={now} onGo={onGo} onSee={() => setChart('steps')} />
    ),
    projects: (
        <ProjectsCard board={{ ...board, projects: latest(board.projects).filter((p) => inView(area, p.area)) }} now={now} onGo={onGo} onOpen={onOpen} />
    ),
    line: (
        <SpendLine entries={entries} now={now} budget={money.budget} onSee={() => setChart('spend')} />
    ),
    focus: onSave && <FocusCard tasks={todayTasks(mine, day).filter((e) => taskStatus(e) !== 'done')} all={latestVersions(entries)} onSave={onSave} />,
    stickies: onSticky && <Stickies all={stickies} area={area} now={now} onSave={onSticky} />,
  }

  return (
    <main className="home">
      <div className="headrow">
        <div className="hello">
          <h1>{hello.title}</h1>
          <p className="muted">{hello.line}</p>
          <div className="areasw" role="group" aria-label="Show on Today">
            {AREA_VIEWS.map((a) => <button key={a} type="button" aria-pressed={area === a} onClick={() => { todayArea.set(a); setArea(a) }}>{AREA_SHORT[a]}</button>)}
          </div>
          {area !== 'both' && <p className="muted small">Money, people and health show everything.</p>}
        </div>
        <div className="chips">
          <span className="chip">{now.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <button className="chip" onClick={() => setArranging(true)}>Cards</button>
          {start}
          {onAsk && <button className="chip ask" onClick={onAsk}>Ask the board</button>}
          {needs.length > 0 && onGo && (
            <button className="chip primary" onClick={() => onGo(needs[0].view)}>✓ Review {needs.length} {needs.length === 1 ? 'item' : 'items'}</button>
          )}
        </div>
      </div>

      {catchUp}
      {numbers}
      <Composer startArea={area} quickSpend={quickSpend} quickKind={quickKind} onAdd={onAdd} check={(s) => overLimits(entries, limits, month, s)} />

      <section className="bento" aria-label="Board at a glance">
        {arrange(WIDGETS, widgets).filter((k) => !widgets.hidden.includes(k)).map((k) => <Fragment key={k}>{cards[k]}</Fragment>)}
      </section>
      {arranging && <ManageWidgets pref={widgets} onChange={(p) => { keptWidgets.set(p); setWidgets(p) }} onClose={() => setArranging(false)} />}
      {chart === 'spend' && (
        <BarChart title="Spending by day, this month" head={['Day', 'Spent']} bars={spendByDay(entries, now)} what={(d) => spendsBehind(entries, d)}
          onOpen={onOpen && ((id) => onOpen('money', id))} go={onGo && { label: 'Open Finance', onGo: () => onGo('money') }} onClose={() => setChart(null)} />
      )}
      {chart === 'steps' && (
        <BarChart title="Steps, the last 7 days" head={['Day', 'Steps']} bars={stepsByDay(board.health, now)} what={(d) => healthBehind(board.health, d, d)}
          go={onGo && { label: 'Open Health', onGo: () => onGo('health') }} onClose={() => setChart(null)} />
      )}

      <section className="columns" aria-label="Today by area">
          {AREAS.filter((a) => inView(area, a)).map((a) => (
            <article key={a} className="card column" aria-labelledby={`col-${a}`}>
              <h2 id={`col-${a}`}>{AREA_LABEL[a]}</h2>
              {byArea[a].length ? (
                <ul className="entries">
                  {byArea[a].map((e) => (
                    <li key={e.id}>
                      <span className="kind">{KIND_LABEL[e.kind]}</span>
                      {e.time && <time>{e.time}</time>}
                      <span className="text">{e.text}</span>
                      {e.amount !== undefined && <span className="amount">{formatRupees(e.amount)}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Nothing yet today.</p>
              )}
            </article>
          ))}
        </section>
    </main>
  )
}

function ReviewCard({ reviewDue, onReview, reviews, bylaws, now }: { reviewDue: boolean; onReview?: () => void; reviews: Review[]; bylaws: Bylaw[]; now: Date }) {
  const r = current(reviews, 'evening', now)
  const at = r ? new Date(r.scheduledAt) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0)
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  const laws = inForce(bylaws).slice(0, 3)
  const streak = reviewStreak(reviews, now)
  return (
    <article className="card hero" aria-labelledby="hero-title">
      <div className="hero-top">
        <span className="pill-w">● Board in session</span>
        <span className="pill-w">{now.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</span>
      </div>
      <h2 id="hero-title" className="visually-hidden">The board</h2>
      {laws.length ? (
        <ol className="motto laws">{laws.map((b) => <li key={b.id}>{b.title}</li>)}</ol>
      ) : (
        <p className="motto">Spend on purpose.<br />Keep promises.<br />Review every evening.</p>
      )}
      <div className={reviewDue ? 'hero-foot notice review-due' : 'hero-foot'} role={reviewDue ? 'status' : undefined}>
        <div>
          {reviewDue ? <strong>The evening review is due.</strong> : <strong>Evening review at {time}</strong>}
          <span>About ten minutes: today, spending, decisions, tomorrow's plan.</span>
          {streak > 1 && <span>{streak} evenings in a row.</span>}
        </div>
        {onReview && (reviewDue ? <button className="primary" onClick={onReview}>Go to the evening review</button> : <button className="round" onClick={onReview} aria-label="Open reviews">›</button>)}
      </div>
    </article>
  )
}

function Necessity({ entries, month }: { entries: Entry[]; month: string }) {
  const n = necessity(entries, month)
  const total = n.necessary + n.notNecessary + n.unanswered
  if (!total) return null
  const pct = Math.round((n.necessary / total) * 100)
  return (
    <div className="inner">
      <span className="muted">Not necessary</span>
      <span className="big2">{100 - pct}%</span>
      <span className="muted">{formatRupees(n.notNecessary + n.unanswered)} you could have kept</span>
    </div>
  )
}

const TONE_ICON: Record<NeedItem['view'], string> = { home: '⌂', reviews: '◷', tasks: '☑', money: '₹', pending: '⧗', projects: '⚑', people: '☺', health: '♥', decisions: '§', bylaws: '✎', reports: '▦' }

function NeedsCard({ needs, brief, onLater, onGo, onOpen, plan }: { onLater?: Props['onLater']; needs: NeedItem[]; brief: ReturnType<typeof briefLines>; onGo?: (v: Section) => void; onOpen?: Props['onOpen']; plan: ReturnType<typeof planFor> }) {
  const line = (n: NeedItem) => (
    <li key={n.key}>
      <button className="need" onClick={() => (n.card && onOpen ? onOpen(n.view, n.card) : onGo?.(n.view))}>
        <span className={`need-ic ${n.tone}`} aria-hidden="true">{TONE_ICON[n.view]}</span>
        <span className="t"><b>{n.title}</b><span>{n.sub}</span><span className="act">{n.act} ›</span></span>
        <span className={`tag-pill ${n.tone}`}>{n.tag}</span>
      </button>
      {onLater && needs.includes(n) && <LaterPick n={n} onLater={onLater} />}
    </li>
  )
  return (
    <article className="card needs" aria-labelledby="needs-title">
      <p className="kicker">Waiting on you</p>
      <div className="row">
        <h2 id="needs-title">Needs you</h2>
        <span className="tag-pill blue">{needs.length} {needs.length === 1 ? 'item' : 'items'}</span>
      </div>
      {!needs.length && <p className="muted">Nothing is waiting on you.</p>}
      {(needs.length > 0 || brief.next || brief.money) && (
        <ul className="need-list">
          {brief.next && line(brief.next)}
          {needs.map(line)}
          {brief.money && line(brief.money)}
        </ul>
      )}
      <div className="darkcard">
        <p className="dk-muted">Tomorrow's plan{plan.items.length ? (plan.approved ? ' · approved' : ', waiting for the evening review') : ''}</p>
        {plan.items.length ? (
          <ul className="plan">
            {plan.items.map((e) => <li key={e.id}><span>{e.time} · {e.text}</span></li>)}
          </ul>
        ) : (
          <p className="dk-muted small">Nothing planned yet. Add schedule items for tomorrow in the evening review.</p>
        )}
        {plan.items.length > 0 && (plan.approved ? <span className="tag-pill green">Approved</span> : onGo && <button className="gold-btn" onClick={() => onGo('reviews')}>Approve in the evening review</button>)}
      </div>
    </article>
  )
}

function SpendDots({ entries, month, today, onSee }: { entries: Entry[]; month: string; today: string; onSee: () => void }) {
  const days = spendDays(entries, month)
  const spends = days.reduce((s, d) => s + d.count, 0)
  const total = days.reduce((s, d) => s + d.total, 0)
  const label = (d: (typeof days)[number]) => `${Number(d.day.slice(8))}: ${d.count ? `${d.count} ${d.count === 1 ? 'spend' : 'spends'}, ${formatRupees(d.total)}${d.mark === 'unnecessary' ? ', something not necessary' : ''}` : 'nothing spent'}`
  return (
    <article className="card" aria-labelledby="dots-title">
      <div className="row">
        <div>
          <span className="stat">{spends}</span> <span className="tag-pill blue">{formatRupees(total)}</span>
          <h2 id="dots-title" className="sub-h">spends so far this month</h2>
        </div>
      </div>
      <ul className="dots see" aria-label="Spends by day" onClick={onSee}>
        {days.map((d) => (
          <li key={d.day} className={`day-dot ${d.mark}${d.day > today ? ' future' : ''}`} title={label(d)} aria-label={label(d)} />
        ))}
      </ul>
      <p className="legend">
        <span><i className="day-dot necessary" />All necessary</span>
        <span><i className="day-dot unnecessary" />Something not necessary</span>
        <span><i className="day-dot none" />Nothing spent</span>
      </p>
      <button type="button" className="ghost" onClick={onSee}>See each day</button>
    </article>
  )
}

function HealthRing({ board, now, onGo, onSee }: { board: BoardData; now: Date; onGo?: (v: Section) => void; onSee: () => void }) {
  const t = currentTargets(board.healthTargets)
  const w = weekSummary(board.health, now)
  const goal = t.stepsPerDay
  const pct = goal ? Math.min(100, Math.round((w.stepsPerDay / goal) * 100)) : null
  const r = 52
  const c = 2 * Math.PI * r
  return (
    <article className="card" aria-labelledby="ring-title">
      <div className="row">
        <div><p className="kicker">This week</p><h2 id="ring-title">Health</h2></div>
        {onGo && <button className="iconbtn" onClick={() => onGo('health')} aria-label="Open health">›</button>}
      </div>
      {pct !== null ? (
        <div className="ringwrap see" onClick={onSee} role="img" aria-label={`${pct}% of the step goal`}>
          <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
            <circle cx="70" cy="70" r={r} fill="none" className="ring-bg" strokeWidth="10" />
            <circle cx="70" cy="70" r={r} fill="none" className="ring-fg" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(c * pct) / 100} ${c}`} transform="rotate(-90 70 70)" />
          </svg>
          <div className="mid"><b>{pct}%</b><span className="muted">of step goal</span></div>
        </div>
      ) : (
        <p className="muted">Set a steps target in Health to see the ring.</p>
      )}
      <ul className="hrows">
        <li><span>Steps a day</span><b>{w.stepsPerDay.toLocaleString('en-IN')}{goal ? ` / ${goal.toLocaleString('en-IN')}` : ''}</b></li>
        <li><span>Workouts</span><b>{w.workouts}{t.workouts !== undefined ? ` / ${t.workouts}` : ''}</b></li>
        <li><span>Sleep, average</span><b>{w.sleepAverage === null ? '—' : `${w.sleepAverage} h`}</b></li>
      </ul>
      <button type="button" className="ghost" onClick={onSee}>See the steps by day</button>
    </article>
  )
}

function ProjectsCard({ board, now, onGo, onOpen }: { board: BoardData; now: Date; onGo?: (v: Section) => void; onOpen?: Props['onOpen'] }) {
  const active = latest(board.projects).filter((p) => p.status === 'active')
  const shown = [...active].sort((a, b) => Number(isBehind(b, now)) - Number(isBehind(a, now))).slice(0, 4)
  return (
    <article className="card" aria-labelledby="proj-title">
      <div className="row">
        <div><p className="kicker">{active.length} active</p><h2 id="proj-title">Projects</h2></div>
        {onGo && <button className="iconbtn" onClick={() => onGo('projects')} aria-label="Open projects">›</button>}
      </div>
      {shown.length ? (
        <ul className="proj">
          {shown.map((p) => {
            const exp = expectedProgress(p, now)
            const behind = isBehind(p, now)
            return (
              <li key={p.id} className={behind ? 'behind' : undefined}>
                <div className="row">{onOpen ? <button type="button" className="linkname" aria-label={`Open ${p.name}`} onClick={() => onOpen('projects', p.id)}>{p.name}</button> : <span>{p.name}</span>}<span className="muted">{p.progress}%{behind && <span className="danger"> · behind</span>}</span></div>
                <div className="pbar" aria-hidden="true"><div className="fill" style={{ width: `${p.progress}%` }} /><span className="exp" style={{ left: `${exp}%` }} /></div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="muted">No active projects.</p>
      )}
      {shown.length > 0 && <p className="muted small">The mark is where each project should be today.</p>}
    </article>
  )
}

function SpendLine({ entries, now, budget, onSee }: { entries: Entry[]; now: Date; budget: number | null; onSee: () => void }) {
  const pts = runningSpend(entries, now)
  const daysIn = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const total = pts.at(-1) ?? 0
  const top = Math.max(budget ?? 0, total, 1)
  const W = 300
  const H = 110
  const x = (i: number) => (i / (daysIn - 1)) * W
  const y = (v: number) => H - (v / top) * H
  const line = pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return (
    <article className="card" aria-labelledby="line-title">
      <p className="kicker">Spent so far</p>
      <div className="row start"><span className="stat">{formatRupees(total)}</span><span className="tag-pill blue">day {pts.length} of {daysIn}</span></div>
      <h2 id="line-title" className="visually-hidden">Spending this month</h2>
      <svg className="spark see" onClick={onSee} viewBox={`0 0 ${W} ${H + 4}`} preserveAspectRatio="none" role="img" aria-label={`Running total this month: ${formatRupees(total)}${budget ? ` of ${formatRupees(budget)}` : ''}`}>
        {budget ? <line x1="0" y1={H} x2={W} y2={y(budget)} className="pace" /> : null}
        {pts.length > 1 && <polyline points={`${line} ${x(pts.length - 1)},${H} 0,${H}`} className="area" />}
        {pts.length > 1 && <polyline points={line} className="ln" />}
        {pts.length > 0 && <circle cx={x(pts.length - 1)} cy={y(total)} r="4" className="end" />}
      </svg>
      <p className="muted small">{budget ? 'Dotted line: an even pace to the budget.' : 'Set a monthly budget to see the pace line.'}</p>
      <button type="button" className="ghost" onClick={onSee}>What was it spent on?</button>
    </article>
  )
}

function Money({ money, onSetBudget }: { money: ReturnType<typeof moneyLeft>; onSetBudget: (paise: number) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    const paise = parseRupees(value)
    if (paise === null || paise === 0) return setError('Enter the month’s budget in rupees, like 20000.')
    setError('')
    await onSetBudget(paise)
    setValue('')
    setEditing(false)
  }

  if (money.left !== null && money.budget !== null && !editing) {
    return (
      <>
        <p className={money.left < 0 ? 'big danger' : 'big'}>{formatRupees(money.left)}</p>
        <p className="muted">Spent {formatRupees(money.spent)} of {formatRupees(money.budget)}</p>
        <button className="ghost" onClick={() => setEditing(true)}>Change budget</button>
      </>
    )
  }
  return (
    <form className="inline-form" onSubmit={submit} noValidate>
      <label>
        Monthly budget (₹)
        <input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="20000" />
      </label>
      <button className="primary">Set budget</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}

/** One input box; area, type, time and amount switch inside it, like choosing a model in a chat box. */
function Composer({ startArea, quickSpend, quickKind, onAdd, check }: { startArea: Area; quickSpend: number; quickKind: NonNullable<Props['quickKind']>; onAdd: (e: NewEntry) => Promise<void>; check: (s: { category: Category; amount: number }) => string[] }) {
  const [area, setArea] = useState<Area>(startArea)
  const [kind, setKind] = useState<Exclude<Kind, 'budget'>>(quickSpend ? quickKind : 'note')
  const [text, setText] = useState('')
  const [time, setTime] = useState('')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState<Category | ''>('')
  const [necessary, setNecessary] = useState<'' | 'yes' | 'no'>('')
  const [important, setImportant] = useState(false)
  const [warnings, setWarnings] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [comment, setComment] = useState('')
  const [error, setError] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)

  // The switch above sets the area of the next entry; what is already typed stays.
  const [from, setFrom] = useState(startArea)
  if (startArea !== from) {
    setFrom(startArea)
    setArea(startArea)
  }

  // A new quick action switches the box to its kind (during render, as React recommends), then focuses it.
  const [seen, setSeen] = useState(quickSpend)
  if (quickSpend !== seen) {
    setSeen(quickSpend)
    setKind(quickKind)
  }
  useEffect(() => {
    if (!quickSpend) return
    box.current?.focus()
    box.current?.scrollIntoView({ block: 'center' })
  }, [quickSpend])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const t = text.trim()
    if (!t) return setError(kind === 'received' ? 'Write what it was, like Salary.' : 'Write something first.')
    if (t.length > MAX_TEXT) return setError(`Keep it under ${MAX_TEXT} characters.`)
    const entry: NewEntry = { area, kind, text: t }
    if (kind === 'schedule') {
      if (!/^\d{2}:\d{2}$/.test(time)) return setError('Pick a time for the schedule item.')
      entry.time = time
    }
    if (kind === 'received') {
      const paise = parseRupees(amount)
      if (!paise) return setError('Enter the amount in rupees, like 250 or 99.50.')
      entry.amount = paise
    }
    if ((kind === 'spend' || kind === 'received') && comment.trim()) entry.notes = comment
    if (kind === 'spend') {
      const paise = parseRupees(amount)
      if (paise === null) return setError('Enter the amount in rupees, like 250 or 99.50.')
      if (!category) return setError('Choose what the money was for.')
      if (!necessary) return setError('Was it necessary? Choose yes or no.')
      entry.amount = paise
      entry.category = category
      entry.necessary = necessary === 'yes'
      if (important) entry.important = true
      // The board pushes back: a spend that breaks a limit needs a reason.
      const broken = check({ category, amount: paise })
      if (broken.length) {
        setWarnings(broken)
        if (!reason.trim()) return setError('')
        entry.overReason = reason.trim()
      }
    }
    setError('')
    try {
      await onAdd(entry)
      setText('')
      setTime('')
      setAmount('')
      setCategory('')
      setNecessary('')
      setImportant(false)
      setWarnings([])
      setReason('')
      setComment('')
    } catch {
      setError('It was not saved. Try again.')
    }
  }

  function enterToSave(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      form.current?.requestSubmit()
    }
  }

  return (
    <form ref={form} className="card composer" onSubmit={submit} aria-label="Add to the board" noValidate>
      <label className="visually-hidden" htmlFor="entry-text">What happened, or what is next</label>
      <textarea
        id="entry-text"
        ref={box}
        rows={2}
        maxLength={MAX_TEXT}
        placeholder="Type a note, task, plan or spend…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={enterToSave}
      />
      <div className="composer-bar">
        <span className="pill">
          <label htmlFor="entry-area">Area</label>
          <select id="entry-area" value={area} onChange={(e) => setArea(e.target.value as Area)}>
            {AREAS.map((a) => <option key={a} value={a}>{AREA_LABEL[a]}</option>)}
          </select>
        </span>
        <span className="pill">
          <label htmlFor="entry-kind">Type</label>
          <select id="entry-kind" value={kind} onChange={(e) => setKind(e.target.value as Exclude<Kind, 'budget'>)}>
            {([...KINDS, 'received'] as const).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </span>
        {kind === 'schedule' && (
          <span className="pill">
            <label htmlFor="entry-time">Time</label>
            <input id="entry-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </span>
        )}
        {(kind === 'spend' || kind === 'received') && (
            <span className="pill">
              <label htmlFor="entry-amount">Amount (₹)</label>
              <input id="entry-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </span>
        )}
        {kind === 'spend' && (
          <>
            <span className="pill">
              <label htmlFor="entry-category">For</label>
              <select id="entry-category" value={category} onChange={(e) => setCategory(e.target.value as Category | '')}>
                <option value="">Choose…</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}
              </select>
            </span>
            <span className="pill">
              <label htmlFor="entry-necessary">Necessary?</label>
              <select id="entry-necessary" value={necessary} onChange={(e) => setNecessary(e.target.value as '' | 'yes' | 'no')}>
                <option value="">Choose…</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </span>
            <label className="check pill-check">
              <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} />
              <span>Important</span>
            </label>
          </>
        )}
        {(kind === 'spend' || kind === 'received') && (
          <span className="pill">
            <label htmlFor="entry-comment">Comment</label>
            <input id="entry-comment" value={comment} maxLength={MAX_TEXT} spellCheck onChange={(e) => setComment(e.target.value)} placeholder="If you like" />
          </span>
        )}
        <button className="primary">Add</button>
      </div>
      {kind === 'received' && (
        <div className="chips" role="group" aria-label="What was it?">
          {INCOMES.map((i) => <button key={i} type="button" className={text.trim() === i ? 'chip primary' : 'chip'} aria-pressed={text.trim() === i} onClick={() => { setText(i); setError('') }}>{i}</button>)}
        </div>
      )}
      {warnings.length > 0 && kind === 'spend' && (
        <div className="pushback" role="alert">
          <p><strong>The board objects.</strong> {warnings.join(' ')}</p>
          <label>
            Why is this spend needed?
            <textarea rows={2} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          <p className="muted">It will be recorded with your reason. Press Add again to record it.</p>
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  )
}
