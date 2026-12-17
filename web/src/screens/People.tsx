import { useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { latest, type BoardRecord, type Decision } from '../decisions'
import {
  conflicts, daysSinceContact, dueForContact, HOW, HOW_LABEL, lastContact, lastMet, MAX_KNOWN, MAX_RATING_WHY, newContact, newPerson, overPersonLimit, PERSON_COLOURS,
  personHistory, personMoney, ratePerson, RATING_WORDS, ratingHistory, ratingOf, ratingTone, updatePerson, type Contact, type How, type Person, type PersonColour,
} from '../people'
import { askWords, isLate, kindOf, leftOf, openPending, type Pending } from '../pending'
import { useFound } from '../use-found'
import { CATEGORIES, CATEGORY_LABEL, formatRupees, latestVersions, localDay, MAX_TEXT, newEntry, parseRupees, type Category, type Entry } from '../records'

interface Props {
  people: Person[]
  contacts: Contact[]
  decisions: Decision[]
  /** Money records (all versions); spends and money received can name a person. */
  entries?: Entry[]
  pending?: Pending[]
  /** The person to open, from the brief. */
  find?: { card: string; open?: boolean } | null
  now: Date
  onSave: (r: BoardRecord) => Promise<void>
  onPending?: (id: string) => void
  onDecide?: (personId: string) => void
}

const niceDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const monthName = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
const COLOUR_ORDER = Object.keys(PERSON_COLOURS) as PersonColour[]
const colourStyle = (c: PersonColour | undefined) => ({ '--pc': c ? `var(--pc-${c})` : 'var(--line)', '--pcs': c ? `var(--pcs-${c})` : 'var(--soft)' }) as CSSProperties
const initialsOf = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
const QUICK: [How, string, string][] = [['call', '📞', 'Called'], ['message', '💬', 'Texted'], ['met', '🤝', 'Met']]

export function People({ people, contacts, decisions, entries = [], pending = [], find = null, now, onSave, onPending, onDecide }: Props) {
  const all = latest(people).filter((p) => p.status === 'active').sort((a, b) => a.name.localeCompare(b.name))
  const due = all.filter((p) => dueForContact(p, contacts, now))
  const money = useMemo(() => latestVersions(entries), [entries])
  const [filter, setFilter] = useState<PersonColour | 'all'>('all')
  const [openId, setOpenId] = useState<string | null>(find?.open ? find.card : null)
  useFound(find, () => { setFilter('all'); setOpenId(find?.open ? find.card : null) })
  const [msg, setMsg] = useState('')
  const month = localDay(now).slice(0, 7)
  const open = all.find((p) => p.id === openId)

  if (open) {
    return <PersonPage p={open} versions={people} contacts={contacts} decisions={decisions} money={money} now={now} onSave={onSave} onBack={() => setOpenId(null)} pending={openPending(pending).filter((x) => x.personId === open.id)} onPending={onPending} onDecide={onDecide} />
  }

  const shown = all.filter((p) => filter === 'all' || p.colour === filter)
  async function quick(p: Person, how: How, label: string) {
    await onSave(newContact({ personId: p.id, day: localDay(now), how, note: '' }, new Date(), crypto.randomUUID()))
    setMsg(`${label} ${p.name} · logged`)
  }

  return (
    <main className="home people">
      <div className="headrow">
        <div><div className="crumb">Board · People</div><h1>People</h1><p className="muted">{due.length ? `${due.length} due for a call: ${due.map((p) => p.name).join(', ')}` : 'Everyone in touch'}</p></div>
      </div>
      <div className="pfil" role="group" aria-label="Show by colour">
        <button className={`chip ${filter === 'all' ? 'primary' : ''}`} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All {all.length}</button>
        {COLOUR_ORDER.map((c) => (
          <button key={c} className={`chip ${filter === c ? 'primary' : ''}`} aria-pressed={filter === c} onClick={() => setFilter(c)}>
            <span className={`pdot pc-${c}`} aria-hidden="true" />{PERSON_COLOURS[c].label} {all.filter((p) => p.colour === c).length}
          </button>
        ))}
      </div>
      <p className="sr-live" role="status" aria-live="polite">{msg}</p>
      <section className="pgridp" aria-label="People">
        {shown.map((p) => {
          const m = personMoney(money, p.id, month)
          const since = daysSinceContact(p, contacts, now)
          return (
            <article key={p.id} id={`rec-${p.id}`} className="card ppc" style={colourStyle(p.colour)} aria-label={p.name}>
              <div className="phead2">
                <span className="pava" aria-hidden="true">{initialsOf(p.name)}</span>
                <div className="grow"><h3>{p.name}</h3><span className="muted small">{p.relation || 'Person'} · {since === null ? 'no contact yet' : since === 0 ? 'contacted today' : `last contact ${since} days ago`}</span></div>
                {dueForContact(p, contacts, now) && <span className="tag">Due</span>}
                <RatingTag p={p} />
                <ColourSelect p={p} onSave={onSave} />
              </div>
              <LimitLine p={p} monthGave={m.monthGave} />
              <div className="qthree">
                {QUICK.map(([how, icon, label]) => <button key={how} className="qbtn" onClick={() => quick(p, how, label)}>{icon} {label}</button>)}
              </div>
              <button className="qbtn wide" onClick={() => { setOpenId(p.id); window.scrollTo(0, 0) }}>Open the full record ›</button>
            </article>
          )
        })}
        {all.length === 0 && <p className="muted">Nobody yet. Add the people who matter, or who need watching.</p>}
        {all.length > 0 && shown.length === 0 && <p className="muted">No one with this colour.</p>}
      </section>
      <NewPerson onSave={onSave} />
    </main>
  )
}

/** What can be done about this person now (D32). */
function ActBox({ p, pending, now, onPending, onDecide }: { p: Person; pending: Pending[]; now: Date; onPending: Props['onPending']; onDecide: Props['onDecide'] }) {
  const [msg, setMsg] = useState('')
  async function ask(x: Pending) {
    const words = askWords(x, p.name)
    try {
      await navigator.clipboard.writeText(words)
      setMsg(`Copied: ${words}`)
    } catch {
      setMsg(`Copy this: ${words}`)
    }
  }
  return (
    <section className="card stack" aria-labelledby="act-title">
      <h2 id="act-title">Open between you</h2>
      {pending.length ? (
        <ul className="wlist">
          {pending.map((x) => (
            <li key={x.id} className="actrow">
              <span className="tt"><b>{x.title}{x.amount === undefined ? '' : ` · ${formatRupees(leftOf(x))}`}</b><span className={isLate(x, now) ? 'error' : 'muted'}>{kindOf(x)}{x.due ? ` · ${isLate(x, now) ? 'was due' : 'due'} ${niceDay(x.due)}` : ''}</span></span>
              <button type="button" className="primary" aria-label={`${x.amount === undefined ? 'Open' : 'Payment or write off'}: ${x.title}`} onClick={() => onPending?.(x.id)}>{x.amount === undefined ? 'Open' : 'Payment or write off'}</button>
              {x.side === 'theirs' && <button type="button" className="ghost" aria-label={`Ask about ${x.title}`} onClick={() => void ask(x)}>{x.amount === undefined ? 'Ask for it' : 'Ask for the money'}</button>}
            </li>
          ))}
        </ul>
      ) : <p className="muted">Nothing is owed or promised.</p>}
      <div className="confirm-actions">
        <button type="button" className="ghost" onClick={() => document.getElementById('contact-note')?.focus()}>Log a call or note</button>
        {onDecide && <button type="button" className="ghost" onClick={() => onDecide(p.id)}>New decision about {p.name}</button>}
      </div>
      <p role="status" className="muted askmsg">{msg}</p>
    </section>
  )
}

function RatingTag({ p }: { p: Person }) {
  const r = ratingOf(p)
  if (!r) return null
  return <span className={`ratetag r-${ratingTone(r.value)}`} title={`${RATING_WORDS[r.value]}${r.set ? '' : ' (from the colour)'}`}><span className="sr-live">Rating </span>{r.value}/10</span>
}

/** 0 to 10 as buttons; the words say what is being set, and nothing changes until Save (D26). */
function RatingBox({ p, versions, onSave }: { p: Person; versions: Person[]; onSave: Props['onSave'] }) {
  const now = ratingOf(p)
  const [pick, setPick] = useState<number | null>(null)
  const [why, setWhy] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const shown = pick ?? now?.value ?? null
  const changed = pick !== null && pick !== p.rating
  const history = ratingHistory(versions, p.id)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (pick === null) return
    try {
      await onSave(ratePerson(p, pick, why, new Date()))
      setMsg(`Rating saved: ${pick}.`)
      setPick(null)
      setWhy('')
      setError('')
    } catch (x) {
      setError(x instanceof Error ? x.message : 'It was not saved.')
    }
  }

  return (
    <section className="card" aria-labelledby="rate-title">
      <h2 id="rate-title">Rating</h2>
      <p className={`ratesay ${shown === null ? '' : `r-${ratingTone(shown)}`}`} aria-live="polite">
        {shown === null ? 'Not rated yet. Pick a number.' : <><b>{shown}</b> · {RATING_WORDS[shown]}</>}
        {changed && now && <span className="muted"> (was {now.value})</span>}
        {!changed && now && !now.set && <span className="muted"> (from the colour, until you pick a number)</span>}
      </p>
      <div className="rate" role="group" aria-label={`Rating for ${p.name}, 0 best to 10 harmful`}>
        {RATING_WORDS.map((w, n) => (
          <button key={n} type="button" className={`r-${ratingTone(n)}`} aria-pressed={shown === n} aria-label={`${n}, ${w}`} onClick={() => { setPick(n); setMsg('') }}>{n}</button>
        ))}
      </div>
      <p className="rateends muted small"><span>0 best</span><span>10 harmful</span></p>
      {changed && (
        <form className="stack" onSubmit={save} aria-label="Save the rating">
          <label>Why? (optional)<input value={why} maxLength={MAX_RATING_WHY} spellCheck onChange={(e) => setWhy(e.target.value)} /></label>
          <div className="dialog-actions">
            <button type="button" className="ghost" onClick={() => { setPick(null); setWhy('') }}>Cancel</button>
            <button className="primary">Save rating</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <p className="muted small" role="status">{msg}</p>
      {history.length > 0 && (
        <details>
          <summary>Rating history ({history.length})</summary>
          <ul className="plain">{history.map((h) => <li key={h.version}>{niceDay(h.day)}: <b>{h.value}</b>{h.why && <> · {h.why}</>}</li>)}</ul>
        </details>
      )}
    </section>
  )
}

/** Who they are, how he knows them, and how often to be in touch (D25). */
function AboutBox({ p, contacts, onSave }: { p: Person; contacts: Contact[]; onSave: Props['onSave'] }) {
  const [edit, setEdit] = useState(false)
  const met = lastMet(p, contacts)
  const last = lastContact(p, contacts)
  return (
    <section className="card" aria-labelledby="about-title">
      <div className="rowx"><h2 id="about-title">About</h2>{!edit && <button className="ghost" aria-label={`Edit ${p.name}`} onClick={() => setEdit(true)}>Edit</button>}</div>
      {edit ? <AboutForm p={p} onSave={onSave} onDone={() => setEdit(false)} /> : (
        <dl className="facts">
          <div><dt>Who they are</dt><dd>{p.relation || 'Not written'}</dd></div>
          <div><dt>How you know them</dt><dd>{p.known ?? 'Not written'}</dd></div>
          <div><dt>Keep in touch</dt><dd>{p.keepInTouchDays ? `Every ${p.keepInTouchDays} days` : 'No reminder'}</dd></div>
          <div><dt>Last met</dt><dd>{met ? niceDay(met) : 'Not logged'}</dd></div>
          <div><dt>Last contact</dt><dd>{last ? niceDay(last) : 'Not logged'}</dd></div>
        </dl>
      )}
    </section>
  )
}

function AboutForm({ p, onSave, onDone }: { p: Person; onSave: Props['onSave']; onDone: () => void }) {
  const [name, setName] = useState(p.name)
  const [relation, setRelation] = useState(p.relation)
  const [known, setKnown] = useState(p.known ?? '')
  const [gap, setGap] = useState(p.keepInTouchDays ? String(p.keepInTouchDays) : '')
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      await onSave(updatePerson(p, { name, relation, known, keepInTouchDays: gap.trim() ? Number(gap) : undefined }, new Date()))
      onDone()
    } catch (x) {
      setError(x instanceof Error ? x.message : 'It was not saved.')
    }
  }
  return (
    <form className="stack" onSubmit={submit} noValidate aria-label={`About ${p.name}`}>
      <label>Name<input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /></label>
      <label>Who they are<input value={relation} maxLength={60} onChange={(e) => setRelation(e.target.value)} /></label>
      <label>How you know them<input value={known} maxLength={MAX_KNOWN} spellCheck onChange={(e) => setKnown(e.target.value)} /></label>
      <label>Keep in touch every (days)<input inputMode="numeric" value={gap} placeholder="No reminder" onChange={(e) => setGap(e.target.value)} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="ghost" onClick={onDone}>Cancel</button>
        <button className="primary">Save</button>
      </div>
    </form>
  )
}

function ColourSelect({ p, onSave }: { p: Person; onSave: Props['onSave'] }) {
  return (
    <label className="colchip" style={colourStyle(p.colour)}>
      <span aria-hidden="true">●</span>
      <select aria-label={`Colour for ${p.name}`} value={p.colour ?? ''} onChange={(e) => onSave(updatePerson(p, { colour: (e.target.value || undefined) as PersonColour | undefined }, new Date()))}>
        <option value="">No colour</option>
        {COLOUR_ORDER.map((c) => <option key={c} value={c}>{PERSON_COLOURS[c].label}</option>)}
      </select>
    </label>
  )
}

function LimitLine({ p, monthGave }: { p: Person; monthGave: number }) {
  if (p.monthlyLimit === undefined) return <p className="capline muted small">This month {formatRupees(monthGave)} · no limit set</p>
  const r = p.monthlyLimit ? monthGave / p.monthlyLimit : monthGave ? 2 : 0
  const over = monthGave - p.monthlyLimit
  return (
    <>
      <p className="capline small"><span>This month <b>{formatRupees(monthGave)}</b> of {formatRupees(p.monthlyLimit)}</span>{over > 0 ? <span className="bad">Over by {formatRupees(over)}</span> : <span className="muted">{formatRupees(-over)} left</span>}</p>
      <div className={`hbar ${r > 1 ? 'bad' : r > 0.85 ? 'warn' : ''}`} role="presentation"><i style={{ width: `${Math.min(100, r * 100)}%` }} /></div>
    </>
  )
}

function PersonPage({ p, versions, contacts, decisions, money, now, onSave, onBack, pending, onPending, onDecide }: { pending: Pending[]; onPending: Props['onPending']; onDecide: Props['onDecide']; p: Person; versions: Person[]; contacts: Contact[]; decisions: Decision[]; money: Entry[]; now: Date; onSave: Props['onSave']; onBack: () => void }) {
  const month = localDay(now).slice(0, 7)
  const m = personMoney(money, p.id, month)
  const history = personHistory(money, p.id)
  const [show, setShow] = useState<'all' | 'spend' | 'received'>('all')
  const [limit, setLimit] = useState(p.monthlyLimit === undefined ? '' : String(p.monthlyLimit / 100))
  const [limitMsg, setLimitMsg] = useState('')
  const net = m.gave - m.got
  const rows = history.filter((e) => show === 'all' || e.kind === show)
  const months = Array.from(new Set(rows.map((e) => e.day.slice(0, 7))))

  async function saveLimit(e: FormEvent) {
    e.preventDefault()
    const v = limit.trim() === '' ? undefined : parseRupees(limit)
    if (v === null) return setLimitMsg('Write an amount in rupees, or leave it empty for no limit.')
    await onSave(updatePerson(p, { monthlyLimit: v }, new Date()))
    setLimitMsg(v === undefined ? 'No limit.' : `At most ${formatRupees(v)} a month.`)
  }

  return (
    <main className="home people">
      <button className="backbtn" onClick={onBack}>‹ People</button>
      <article className="card ppc" style={colourStyle(p.colour)} aria-label={p.name}>
        <div className="phead2">
          <span className="pava big" aria-hidden="true">{initialsOf(p.name)}</span>
          <div className="grow"><h1>{p.name}</h1><span className="muted small">{p.relation || 'Person'}{p.keepInTouchDays ? ` · contact every ${p.keepInTouchDays} days` : ''}</span></div>
        </div>
        <div className="pst3">
          <div><b>{formatRupees(m.gave)}</b><span>You gave</span></div>
          <div><b>{formatRupees(m.got)}</b><span>You got</span></div>
          <div><b className={net > 0 ? 'bad' : 'good'}>{formatRupees(Math.abs(net))}</b><span>{net > 0 ? 'Net out' : 'Net in'}</span></div>
        </div>
      </article>

      <ActBox p={p} pending={pending} now={now} onPending={onPending} onDecide={onDecide} />

      <div className="pcols">
        <AboutBox p={p} contacts={contacts} onSave={onSave} />
        <RatingBox p={p} versions={versions} onSave={onSave} />
        <section className="card" aria-labelledby="col-title">
          <h2 id="col-title">Colour</h2>
          <div className="colgrid">
            {COLOUR_ORDER.map((c) => (
              <button key={c} className={`colbtn ${p.colour === c ? 'on' : ''}`} style={colourStyle(c)} aria-pressed={p.colour === c}
                onClick={() => onSave(updatePerson(p, { colour: p.colour === c ? undefined : c }, new Date()))}>
                ● {PERSON_COLOURS[c].label}<small>{PERSON_COLOURS[c].hint}</small>
              </button>
            ))}
          </div>
        </section>
        <section className="card" aria-labelledby="lim-title">
          <h2 id="lim-title">Monthly limit</h2>
          <form className="limrow" onSubmit={saveLimit}>
            <label className="grow">Most you spend on {p.name} in a month
              <input inputMode="decimal" value={limit} placeholder="No limit" onChange={(e) => setLimit(e.target.value)} />
            </label>
            <button className="primary">Save</button>
          </form>
          <LimitLine p={p} monthGave={m.monthGave} />
          {limitMsg && <p className="muted small" role="status">{limitMsg}</p>}
        </section>
      </div>

      <section className="card" aria-labelledby="tx-title">
        <div className="rowx"><h2 id="tx-title">All transactions</h2><span className="muted small">{history.length}</span></div>
        <MoneyForm p={p} money={money} now={now} onSave={onSave} />
        <div className="pfil" role="group" aria-label="Show">
          {([['all', 'All'], ['spend', 'Gave'], ['received', 'Got']] as const).map(([k, l]) => (
            <button key={k} className={`chip ${show === k ? 'primary' : ''}`} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>
          ))}
        </div>
        {months.map((mo) => {
          const inMo = rows.filter((e) => e.day.startsWith(mo))
          const out = inMo.filter((e) => e.kind === 'spend').reduce((s, e) => s + (e.amount ?? 0), 0)
          const got = inMo.filter((e) => e.kind === 'received').reduce((s, e) => s + (e.amount ?? 0), 0)
          return (
            <div key={mo}>
              <div className="txm"><span>{monthName(mo)}</span><span>{out ? `−${formatRupees(out)}` : ''}{out && got ? ' · ' : ''}{got ? `+${formatRupees(got)}` : ''}</span></div>
              <ul className="txlist">
                {inMo.map((e) => (
                  <li key={e.id}>
                    <time>{niceDay(e.day)}</time>
                    <span className="grow"><b>{e.text || (e.kind === 'spend' ? 'Gave' : 'Got')}</b><span className="muted small">{e.kind === 'spend' ? `You gave${e.category ? ` · ${CATEGORY_LABEL[e.category]}` : ''}` : 'You got'}{e.overReason ? ` · over the limit: ${e.overReason}` : ''}</span></span>
                    <span className={`amt ${e.kind === 'spend' ? 'out' : 'in'}`}>{e.kind === 'spend' ? '−' : '+'}{formatRupees(e.amount ?? 0)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        })}
        {history.length === 0 && <p className="muted">No money with {p.name} yet.</p>}
      </section>

      <ContactBox p={p} contacts={contacts} decisions={decisions} now={now} onSave={onSave} />
    </main>
  )
}

function MoneyForm({ p, money, now, onSave }: { p: Person; money: Entry[]; now: Date; onSave: Props['onSave'] }) {
  const [dir, setDir] = useState<'spend' | 'received' | null>(null)
  const [comment, setComment] = useState('')
  const [amount, setAmount] = useState('')
  const [text, setText] = useState('')
  const [cat, setCat] = useState<Category>('family')
  const [why, setWhy] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const paise = parseRupees(amount)
  const over = dir === 'spend' && paise ? overPersonLimit(p, money, localDay(now).slice(0, 7), paise) : 0

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!dir) return
    if (!paise) return setErr('Write the amount in rupees.')
    if (over > 0 && !why.trim()) return setErr('This goes over the limit. Say why first.')
    try {
      await onSave(newEntry({ area: 'personal', kind: dir, text: text.trim() || (dir === 'spend' ? 'Gave' : 'Got'), amount: paise, personId: p.id, notes: comment, ...(dir === 'spend' ? { category: cat, overReason: over > 0 ? why.trim() : undefined } : {}) }, new Date(), crypto.randomUUID()))
      setMsg(`${dir === 'spend' ? 'Gave' : 'Got'} ${formatRupees(paise)} · saved`)
      setAmount(''); setText(''); setWhy(''); setComment(''); setErr(''); setDir(null)
    } catch (x) { setErr(x instanceof Error ? x.message : 'It was not saved.') }
  }

  return (
    <div className="mform">
      <div className="qbtns2">
        <button className={`qbtn ${dir === 'spend' ? 'on' : ''}`} aria-pressed={dir === 'spend'} onClick={() => setDir(dir === 'spend' ? null : 'spend')}>− I gave</button>
        <button className={`qbtn ${dir === 'received' ? 'on' : ''}`} aria-pressed={dir === 'received'} onClick={() => setDir(dir === 'received' ? null : 'received')}>＋ I got</button>
        <span className="muted small" role="status">{msg}</span>
      </div>
      {dir && (
        <form className="txform" onSubmit={submit} noValidate aria-label={dir === 'spend' ? `Money given to ${p.name}` : `Money got from ${p.name}`}>
          <label>Amount (₹)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></label>
          <label>What for<input value={text} maxLength={MAX_TEXT} spellCheck onChange={(e) => setText(e.target.value)} /></label>
          {dir === 'spend' && (
            <label>Category<select value={cat} onChange={(e) => setCat(e.target.value as Category)}>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></label>
          )}
          <label className="full">Comment (if you like)<input value={comment} maxLength={MAX_TEXT} spellCheck onChange={(e) => setComment(e.target.value)} /></label>
          {over > 0 && (
            <div className="pushback full" role="alert">
              <p><strong>{p.colour === 'red' ? `${p.name} is marked Harmful. ` : ''}Over {p.name}'s monthly limit by {formatRupees(over)}.</strong></p>
              <label>Why is it worth it?<input value={why} maxLength={MAX_TEXT} spellCheck onChange={(e) => setWhy(e.target.value)} /></label>
            </div>
          )}
          {err && <p role="alert" className="error full">{err}</p>}
          <button className="primary full">Save</button>
        </form>
      )}
    </div>
  )
}

function ContactBox({ p, contacts, decisions, now, onSave }: { p: Person; contacts: Contact[]; decisions: Decision[]; now: Date; onSave: Props['onSave'] }) {
  const mine = contacts.filter((c) => c.personId === p.id).sort((a, b) => b.day.localeCompare(a.day) || b.created.localeCompare(a.created))
  const about = latest(decisions).filter((d) => d.personId === p.id)
  const last = lastContact(p, contacts)
  const since = daysSinceContact(p, contacts, now)
  const [how, setHow] = useState<How>('call')
  const [day, setDay] = useState(localDay(now))
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [notes, setNotes] = useState(p.notes)
  const [error, setError] = useState('')
  const against = conflicts(p.id, how, decisions, now)

  async function log(e: FormEvent) {
    e.preventDefault()
    // The board holds him to what he decided about this person.
    if (against.length && !reason.trim()) return setError('This goes against a binding decision. Say why before saving.')
    try {
      const c = newContact({ personId: p.id, day, how, note, againstDecision: against[0]?.id, reason: against.length ? reason : undefined }, new Date(), crypto.randomUUID())
      setError('')
      await onSave(c)
      setNote('')
      setReason('')
      setHow('call')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <section className="card" aria-labelledby="contact-title">
      <h2 id="contact-title">Contact</h2>
      <p className="muted">
        {last ? <>Last contact {niceDay(last)} ({since === 0 ? 'today' : `${since} day${since === 1 ? '' : 's'} ago`})</> : 'No contact logged yet'}
        {p.keepInTouchDays && <> · every {p.keepInTouchDays} days</>}
      </p>
      {about.length > 0 && (
        <ul className="plain">
          {about.map((d) => <li key={d.id}><span className="kind">Decision</span> {d.title}</li>)}
        </ul>
      )}
      <form className="stack" onSubmit={log} noValidate aria-label={`Log contact with ${p.name}`}>
        <div className="field-row">
          <label>
            What happened
            <select value={how} onChange={(e) => setHow(e.target.value as How)}>
              {HOW.map((h) => <option key={h} value={h}>{HOW_LABEL[h]}</option>)}
            </select>
          </label>
          <label>
            Day
            <input type="date" value={day} max={localDay(now)} onChange={(e) => setDay(e.target.value)} />
          </label>
        </div>
        <label>
          Note
          <input id="contact-note" value={note} maxLength={MAX_TEXT} spellCheck onChange={(e) => setNote(e.target.value)} />
        </label>
        {against.length > 0 && (
          <div className="pushback" role="alert">
            <p><strong>The board objects.</strong> You decided: “{against[0].title}”.</p>
            <label>
              Why are you going against it?
              <textarea rows={2} maxLength={MAX_TEXT} value={reason} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary">Log contact</button>
      </form>
      {mine.length > 0 && (
        <details>
          <summary>Contact history ({mine.length})</summary>
          <ul className="spends">
            {mine.map((c) => (
              <li key={c.id}>
                <time>{niceDay(c.day)}</time>
                <span className="tag">{HOW_LABEL[c.how]}</span>
                <span className="text">{c.note}</span>
                {c.reason && <span className="reason">Against a decision — reason: {c.reason}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      <details>
        <summary>Notes</summary>
        <div className="stack">
          <textarea rows={3} aria-label={`Notes about ${p.name}`} maxLength={MAX_TEXT} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button className="ghost" disabled={notes === p.notes} onClick={() => onSave(updatePerson(p, { notes }, new Date()))}>Save notes</button>
        </div>
      </details>
    </section>
  )
}

function NewPerson({ onSave }: { onSave: Props['onSave'] }) {
  const [name, setName] = useState('')
  const [relation, setRelation] = useState('')
  const [gap, setGap] = useState('')
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const p = newPerson({ name, relation, notes: '', keepInTouchDays: gap ? Number(gap) : undefined }, new Date(), crypto.randomUUID())
      setError('')
      await onSave(p)
      setName('')
      setRelation('')
      setGap('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It was not saved.')
    }
  }

  return (
    <form className="card stack" onSubmit={submit} aria-labelledby="new-person-title" noValidate>
      <h2 id="new-person-title">Add a person</h2>
      <div className="field-row">
        <label>
          Name
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Who they are
          <input value={relation} maxLength={60} placeholder="Cousin, client, mentor…" onChange={(e) => setRelation(e.target.value)} />
        </label>
        <label>
          Keep in touch every (days)
          <input inputMode="numeric" value={gap} placeholder="Optional" onChange={(e) => setGap(e.target.value)} />
        </label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="primary">Add person</button>
    </form>
  )
}
