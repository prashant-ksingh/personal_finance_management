import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { BoardRecord } from '../decisions'
import { formatRupees } from '../records'
import { buildIndex, marks, search, words, type Index } from '../search'
import { searchDocs, type BoardDoc } from '../search-docs'
import { LABEL } from '../view-labels'
import type { Section } from './Shell'

/** Shown at first, and added by each "Show more". */
const FIRST = { one: 50, many: 5 }
const MORE = 50
const CLIP = 60

/** Made when something is typed, not before, and again when the records change. */
function useIndex(records: BoardRecord[], now: Date, wanted: boolean): Index<BoardDoc> | null {
  return useMemo(() => (wanted ? buildIndex(searchDocs(records, now)) : null), [records, now, wanted])
}

function Marked({ text, used }: { text: string; used: string }) {
  return <>{marks(text, used).map((m, i) => (m.on ? <mark key={i}>{m.text}</mark> : m.text))}</>
}

/** A long note is cut to the words around the first find. */
function clip(text: string, used: string): string {
  let at = 0
  for (const m of marks(text, used)) {
    if (m.on) break
    at += m.text.length
  }
  const from = at > CLIP ? text.lastIndexOf(' ', at - CLIP / 2) + 1 : 0
  const to = Math.min(text.length, Math.max(at, from) + CLIP * 2)
  return `${from ? '…' : ''}${text.slice(from, to)}${to < text.length ? '…' : ''}`
}

/** The lines that say why a record was found, when its title does not. */
function why(d: BoardDoc, used: string) {
  const missing = used.split(' ').filter((q) => !marks(d.title, q).some((m) => m.on))
  return d.rows.filter((r) => !r.quiet && r.label !== 'Type' && missing.some((q) => marks(r.value, q).some((m) => m.on))).slice(0, 2)
}

interface ResultsProps {
  ix: Index<BoardDoc>
  query: string
  tab?: Section
  onQuery: (q: string) => void
  onGo: (d: BoardDoc) => void
  onEverywhere?: () => void
}

/** The answer to one query. Give it the query as its key, so a new query starts afresh. */
function Results({ ix, query, tab, onQuery, onGo, onEverywhere }: ResultsProps) {
  const [exact, setExact] = useState(false)
  const [open, setOpen] = useState<BoardDoc | null>(null)
  /** The result to go back to after its detail was open. */
  const [last, setLast] = useState('')
  const [more, setMore] = useState<Record<string, number>>({})
  const a = useMemo(() => search(ix, query, { tab, exact }), [ix, query, tab, exact])

  if (a.mode === 'empty') return <p className="muted sres-none">Type a word, a name or an amount.</p>
  if (open) return <Detail d={open} used={a.used} onBack={() => setOpen(null)} onGo={() => onGo(open)} />

  const groups = new Map<string, BoardDoc[]>()
  for (const d of a.hits) groups.set(d.tab, [...(groups.get(d.tab) ?? []), d])
  const first = groups.size > 1 ? FIRST.many : FIRST.one
  const typed = query.trim()

  return (
    <div className="sres">
      <p className="sres-say" role="status">
        {a.mode === 'fixed' && <>Showing results for <b>{a.used}</b>. </>}
        {a.mode === 'suggest' && <>Nothing for “{typed}”. </>}
        {a.mode === 'none' && <>Nothing found for “{typed}”{tab ? ` in ${LABEL[tab]}` : ''}. </>}
        {a.hits.length > 0 && <span className="muted">{a.hits.length.toLocaleString('en-IN')} found</span>}
      </p>
      {(a.mode === 'fixed' || a.options.length > 0 || (onEverywhere && a.mode !== 'found')) && (
        <div className="sres-opts">
          {a.options.length > 0 && <span className="muted" id="dym">{a.mode === 'suggest' ? 'Did you mean:' : 'Or:'}</span>}
          {a.options.map((o) => <button key={o} className="chip" onClick={() => onQuery(o)}>{o}</button>)}
          {a.mode === 'fixed' && <button className="chip" onClick={() => setExact(true)}>Search for “{typed}” instead</button>}
          {onEverywhere && a.mode !== 'found' && <button className="chip" onClick={onEverywhere}>Search everywhere</button>}
        </div>
      )}
      {[...groups].map(([t, ds]) => {
        const shown = ds.slice(0, more[t] ?? first)
        return (
          <section key={t} className="sgroup" aria-label={`${LABEL[t as Section]}, ${ds.length} found`}>
            <h2>{LABEL[t as Section]} <span className="cnt">{ds.length.toLocaleString('en-IN')}</span></h2>
            <ul>
              {shown.map((d) => (
                <li key={d.type + d.id}>
                  <button className="found-row" autoFocus={last === d.type + d.id} onClick={() => { setLast(d.type + d.id); setOpen(d) }}>
                    <span className="found-row-t"><Marked text={clip(d.title, a.used)} used={a.used} /></span>
                    <span className="found-row-m">
                      <Marked text={d.type} used={a.used} /> · {d.when}
                      {d.amount !== undefined && <> · <Marked text={formatRupees(d.amount)} used={a.used} /></>}
                    </span>
                    {why(d, a.used).map((r) => <span key={r.label} className="found-row-m">{r.label}: <Marked text={clip(r.value, a.used)} used={a.used} /></span>)}
                  </button>
                </li>
              ))}
            </ul>
            {ds.length > shown.length && (
              <button className="chip" onClick={() => setMore((m) => ({ ...m, [t]: shown.length + MORE }))}>Show more ({(ds.length - shown.length).toLocaleString('en-IN')} left)</button>
            )}
          </section>
        )
      })}
    </div>
  )
}

function Detail({ d, used, onBack, onGo }: { d: BoardDoc; used: string; onBack: () => void; onGo: () => void }) {
  return (
    <article className="card sdetail" aria-label={d.title}>
      <button className="chip" autoFocus onClick={onBack}>‹ Results</button>
      <h2><Marked text={d.title} used={used} /></h2>
      <dl>
        {d.rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{r.quiet ? r.value : <Marked text={r.value} used={used} />}</dd>
          </div>
        ))}
      </dl>
      <button className="primary" onClick={onGo}>Open {LABEL[d.tab as Section]}</button>
    </article>
  )
}

function Box({ label, value, onChange, focus }: { label: string; value: string; onChange: (q: string) => void; focus?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="sbox">
      <Glass />
      {/* No spelling help or autocomplete: some browsers send typed words away for it. */}
      <input
        ref={input}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        aria-label={label}
        placeholder={label}
        value={value}
        autoFocus={focus}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={200}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !value) return
          // First Escape empties the box, the next one closes the dialog.
          e.preventDefault()
          e.stopPropagation()
          onChange('')
        }}
      />
      {value && <button type="button" className="iconbtn" aria-label="Clear the search" onClick={() => { onChange(''); input.current?.focus() }}>✕</button>}
    </div>
  )
}

export function Glass() {
  return (
    <svg className="glass" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="m13 13 4.5 4.5" />
    </svg>
  )
}

interface TabSearchProps {
  /** The tab to search, or undefined for a screen without a list (Today, reports, profile). */
  tab?: Section
  records: BoardRecord[]
  now: Date
  onGo: (d: BoardDoc) => void
  onEverywhere: (q: string) => void
  children: ReactNode
}

/** A search box over a tab's list. The screen stays as it was behind the results, so nothing half-typed is lost. */
export function TabSearch({ tab, records, now, onGo, onEverywhere, children }: TabSearchProps) {
  const [query, setQuery] = useState('')
  const on = !!tab && words(query).length > 0
  const ix = useIndex(records, now, on)
  return (
    <>
      {tab && <search className="sbar"><Box label={`Search ${LABEL[tab]}`} value={query} onChange={setQuery} /></search>}
      {on && ix && (
        <main className="spage">
          <Results key={query} ix={ix} query={query} tab={tab} onQuery={setQuery} onGo={(d) => { setQuery(''); onGo(d) }} onEverywhere={() => onEverywhere(query)} />
        </main>
      )}
      <div hidden={on}>{children}</div>
    </>
  )
}

/** Search over everything (Ctrl+K, or the button in the top bar). Mounted only while it is open. */
export function SearchDialog({ records, now, start, onGo, onClose }: { records: BoardRecord[]; now: Date; start: string; onGo: (d: BoardDoc) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState(start)
  const ix = useIndex(records, now, words(query).length > 0)
  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={dialog} className="card dialog sdialog" aria-label="Search the board" onClose={(e) => e.target === e.currentTarget && onClose()}>
      <div className="row">
        <search><Box label="Search everything" value={query} onChange={setQuery} focus /></search>
        <button className="ghost" onClick={onClose}>Close</button>
      </div>
      {ix ? <Results key={query} ix={ix} query={query} onQuery={setQuery} onGo={onGo} /> : <p className="muted sres-none">Type a word, a name or an amount. Small spelling mistakes are fine. The search stays on this device.</p>}
    </dialog>
  )
}
