import type { News } from '../catch-up'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { NeedItem } from '../dashboard'
import { isLater, LATER_CHOICES, type Later } from '../later'
import { exportRanges } from '../export'
import { localDay } from '../records'

export type ExportFormat = 'json' | 'md' | 'csv'
/** What the Export panel hands to the export form. */
export interface ExportPreset { n: number; from: string; to: string; format: ExportFormat }

/** A panel beside the side menu; on a small window it fills the width. */
function Flyout({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = dialog.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog ref={dialog} className="card dialog flyout" aria-labelledby={id} onClose={(e) => e.target === e.currentTarget && onClose()} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog-body">
        <div className="row">
          <h2 id={id} className="dlg-title">{title}</h2>
          <button type="button" className="iconbtn" aria-label={`Close ${title}`} onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

/** "Later": the item leaves the lists until that day. */
export const LaterPick = ({ n, onLater }: { n: NeedItem; onLater: (key: string, days: number) => void }) => (
  <select className="later" aria-label={`Later: ${n.title}`} value="" onChange={(e) => onLater(n.key, Number(e.target.value))}>
    <option value="" disabled>Later</option>
    {LATER_CHOICES.map(([d, label]) => <option key={d} value={d}>{label}</option>)}
  </select>
)

export function Notices({ needs, later, now, onOpen, onLater, onClose }: { needs: NeedItem[]; later: Later; now: Date; onOpen: (n: NeedItem) => void; onLater: (key: string, days: number) => void; onClose: () => void }) {
  const [old, setOld] = useState(false)
  const open = needs.filter((n) => !isLater(later, n.key, now))
  const off = needs.filter((n) => isLater(later, n.key, now))
  return (
    <Flyout title="Notifications" onClose={onClose}>
      {!open.length && <p className="muted">Nothing new. You are up to date.</p>}
      <ul className="notes">
        {open.map((n) => (
          <li key={n.key}>
            <button type="button" className="note" onClick={() => onOpen(n)}>
              <span className={`tag-pill ${n.tone}`}>{n.tag}</span>
              <b>{n.title}</b>
              <span className="muted">{n.sub}</span>
            </button>
            <LaterPick n={n} onLater={onLater} />
          </li>
        ))}
      </ul>
      {off.length > 0 && <button type="button" className="ghost" aria-expanded={old} onClick={() => setOld(!old)}>Put off: {off.length}</button>}
      {old && (
        <ul className="notes">
          {off.map((n) => (
            <li key={n.key}>
              <div className="note"><b>{n.title}</b><span className="muted">Back on {new Date(`${later[n.key]}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
              <button type="button" className="ghost" aria-label={`Show now: ${n.title}`} onClick={() => onLater(n.key, 0)}>Show now</button>
            </li>
          ))}
        </ul>
      )}
    </Flyout>
  )
}

const FOR: [ExportFormat, string, string][] = [
  ['md', 'To read, or for an AI', 'One Markdown file'],
  ['csv', 'For an auditor or Excel', 'Tables in a ZIP'],
  ['json', 'For another program', 'One JSON file'],
]

/** Picks what to export; the form then asks for the password, as every export is locked. */
export function ExportFlyout({ now, onPick, onClose }: { now: Date; onPick: (p: Omit<ExportPreset, 'n'>) => void; onClose: () => void }) {
  const ranges = exportRanges(now)
  const [at, setAt] = useState(1)
  return (
    <Flyout title="Export" onClose={onClose}>
      <fieldset className="lpick">
        <legend className="muted">Which days</legend>
        {ranges.map((r, i) => <label key={r.label} className="check"><input type="radio" name="export-range" checked={at === i} onChange={() => setAt(i)} />{r.label}</label>)}
      </fieldset>
      <ul className="notes">
        {FOR.map(([format, label, sub]) => (
          <li key={format}><button type="button" className="note" onClick={() => onPick({ from: ranges[at].from, to: ranges[at].to, format })}><b>{label}</b><span className="muted">{sub}</span></button></li>
        ))}
      </ul>
      <p className="muted">Every file is locked with a password. You type it on the next screen.</p>
    </Flyout>
  )
}

const sinceWords = (d: Date, now: Date) => {
  const time = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })
  return localDay(d) === localDay(now) ? `today at ${time}` : `${d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} at ${time}`
}

/** On top of Today: how much changed since this device was last used. */
export const CatchUpCard = ({ count, since, now, onOpen }: { count: number; since: Date; now: Date; onOpen: () => void }) => (
  <button type="button" className="card catch" onClick={onOpen}>
    <span className="stat">{count}</span>
    <span><b>Catch up</b><span className="muted">{count === 1 ? 'One thing' : `${count} things`} changed since {sinceWords(since, now)}</span></span>
    <span aria-hidden="true">›</span>
  </button>
)

export function CatchUpList({ news, read, since, now, onOpen, onAllRead, onClose }: { news: News[]; read: ReadonlySet<string>; since: Date; now: Date; onOpen: (n: News) => void; onAllRead: () => void; onClose: () => void }) {
  const [all, setAll] = useState(false)
  const unread = news.filter((n) => !read.has(n.key))
  const shown = all ? news : unread
  return (
    <Flyout title="Catch up" onClose={onClose}>
      <p className="muted">Since {sinceWords(since, now)}</p>
      <div className="chips" role="group" aria-label="Show">
        <button type="button" className={`chip ${all ? '' : 'primary'}`} aria-pressed={!all} onClick={() => setAll(false)}>Unread {unread.length}</button>
        <button type="button" className={`chip ${all ? 'primary' : ''}`} aria-pressed={all} onClick={() => setAll(true)}>All {news.length}</button>
      </div>
      {!shown.length && <p className="muted">You have seen everything.</p>}
      <ul className="notes">
        {shown.map((n) => <li key={n.key}><button type="button" className="note" onClick={() => onOpen(n)}><b>{n.title}</b><span className="muted">{n.sub}</span></button></li>)}
      </ul>
      {unread.length > 0 && <button type="button" className="ghost" onClick={onAllRead}>Mark all read</button>}
    </Flyout>
  )
}

// ------------------------------------------------------------------ quick add

export type QuickKind = 'spend' | 'task' | 'schedule' | 'note' | 'received' | 'person' | 'decision' | 'health' | 'pending'
const QUICK: [QuickKind, string, string, string][] = [
  ['spend', '₹', 'Spend', 'What you paid, and if it was needed'],
  ['received', '⇩', 'Got money', 'On the page of the person who gave it'],
  ['task', '☑', 'Task', 'Something to do'],
  ['schedule', '◷', 'Schedule', 'Something at a set time today'],
  ['note', '✎', 'Note', 'A thought, kept in the diary'],
  ['pending', '⧗', 'Pending', 'Money owed or a promise, either way'],
  ['person', '☺', 'Person', 'Someone to keep in touch with'],
  ['decision', '§', 'Decision', 'It cools first, then it binds'],
  ['health', '♥', 'Health', 'Water, steps, sleep, weight, mood'],
]
export const QuickAdd = ({ onPick, onClose }: { onPick: (k: QuickKind) => void; onClose: () => void }) => (
  <Flyout title="Quick add" onClose={onClose}>
    <ul className="notes quick">
      {QUICK.map(([k, icon, label, hint]) => (
        <li key={k}><button type="button" className="note" onClick={() => onPick(k)}><b><span aria-hidden="true">{icon}</span> {label}</b><span className="muted">{hint}</span></button></li>
      ))}
    </ul>
    <p className="muted">Press N on any page to open this.</p>
  </Flyout>
)
