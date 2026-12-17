import { ConfirmDialog } from './Confirm'
import { useEffect, useState, type FormEvent } from 'react'
import type { ExportFormat, ExportPreset } from './Flyouts'
import { latest, type BoardRecord } from '../decisions'
import { byCategory, currentLimits, necessity, type Limit } from '../finance'
import { currentLogs, type HealthLog } from '../health'
import { expectedProgress, isBehind, type Project } from '../projects'
import { monthlySpend, weeklySteps, weightSeries } from '../reports'
import { CATEGORY_LABEL, formatRupees, moneyLeft, type Category, type Entry } from '../records'
import { healthBehind, spendsBehind } from '../what'
import { BarChart, LineChart, RowChart } from './Charts'
import { buildTables, lockExport, MIN_EXPORT_PASSWORD, SECTION_LABEL, SECTIONS, toCsv, toJson, toMarkdown, zip, type Section } from '../export'
import { AREA_LABEL, AREAS, localDay, type Area } from '../records'
import { PasswordInput } from './PasswordInput'

interface Props {
  records: BoardRecord[]
  now: Date
  /** Profile choice: tick "hide names" from the start. */
  hideNamesDefault?: boolean
  /** Picked in the Export panel of the side menu. */
  preset?: ExportPreset
  onGo?: (v: 'money' | 'health') => void
  onOpen?: (tab: 'money' | 'projects', card: string) => void
}

type Format = ExportFormat
const FORMAT_LABEL: Record<Format, string> = { json: 'JSON (for an AI)', md: 'Markdown (for an AI or to read)', csv: 'CSV tables in a ZIP (for an auditor or Excel)' }

function download(data: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function Reports({ records, now, hideNamesDefault = false, preset, onGo, onOpen }: Props) {
  return (
    <main className="home">
      <Report records={records} now={now} onGo={onGo} onOpen={onOpen} />
      <div className="no-print">
        <ExportForm key={preset?.n} preset={preset} records={records} now={now} hideNamesDefault={hideNamesDefault} />
      </div>
    </main>
  )
}

const of = <T,>(records: BoardRecord[], type: string) => records.filter((r) => 'type' in r && r.type === type) as T[]
const niceDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

const weekEnd = (start: string) => localDay(new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, Number(start.slice(8)) + 6, 12))

function Report({ records, now, onGo, onOpen }: Props) {
  const [askPrint, setAskPrint] = useState(false)
  const entries = records.filter((r): r is Entry => !('type' in r))
  const month = localDay(now).slice(0, 7)
  const monthName = now.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const money = moneyLeft(entries, month)
  const need = necessity(entries, month)
  const spent = byCategory(entries, month)
  const limit = currentLimits(of<Limit>(records, 'limit'))
  const cats = (Object.keys({ ...spent, ...limit }) as Category[]).sort((a, b) => (spent[b] ?? 0) - (spent[a] ?? 0))
  const health = currentLogs(of<HealthLog>(records, 'health'))
  const projects = latest(of<Project>(records, 'project')).filter((p) => p.status === 'active')

  return (
    <section className="report stack" aria-labelledby="report-title">
      <div className="report-head">
        <h2 id="report-title" className="report-title">Report — {monthName}</h2>
        <button className="ghost no-print" onClick={() => setAskPrint(true)}>Print or save as PDF</button>
        <ConfirmDialog
          open={askPrint}
          title="Print without a password?"
          onClose={() => setAskPrint(false)}
          actions={
            <>
              <button className="primary" onClick={() => {
                setAskPrint(false)
                // After the dialog has handed focus back, move it to the export password.
                setTimeout(() => {
                  const pw = document.getElementById('export-password')
                  pw?.scrollIntoView({ block: 'center' })
                  pw?.focus()
                }, 0)
              }}>Make a locked file instead</button>
              <button className="ghost" onClick={() => {
                setAskPrint(false)
                setTimeout(() => window.print(), 0)
              }}>Print anyway</button>
              <button className="ghost" onClick={() => setAskPrint(false)}>Cancel</button>
            </>
          }
        >
          <p>A printout, or a PDF saved from the print screen, has no password: anyone who gets it can read it.</p>
          <p className="muted">The board's rule: every file that leaves this device is locked. A locked export opens in any browser with its password.</p>
        </ConfirmDialog>
      </div>
      <div className="summary health-summary">
        <article className="card">
          <h2>Spent this month</h2>
          <p className="big">{formatRupees(money.spent)}</p>
          <p className="muted">{money.left === null ? 'No budget set' : `${formatRupees(money.left)} left of ${formatRupees(money.budget!)}`}</p>
        </article>
        <article className="card">
          <h2>Not necessary</h2>
          <p className="big">{formatRupees(need.notNecessary)}</p>
          <p className="muted">Necessary {formatRupees(need.necessary)}</p>
        </article>
      </div>
      <div className="charts">
        <BarChart
          title="Spending by month"
          head={['Month', 'Spent']}
          what={(m) => spendsBehind(entries, m)}
          onOpen={onOpen && ((id) => onOpen('money', id))}
          go={onGo && { label: 'Open Finance', onGo: () => onGo('money') }}
          bars={monthlySpend(entries, now).map((m) => ({ key: m.month, label: m.label, value: m.paise, text: `${m.label}: ${formatRupees(m.paise)}` }))}
        />
        {cats.length > 0 && (
          <RowChart
            title={`By category — ${monthName}`}
            head={['Category', 'Spent']}
            what={(c) => spendsBehind(entries, month, c as Category)}
            onOpen={onOpen && ((id) => onOpen('money', id))}
            go={onGo && { label: 'Open Finance', onGo: () => onGo('money') }}
            rows={cats.map((c) => {
              const s = spent[c] ?? 0
              const l = limit[c]
              const over = l !== undefined && s > l
              return {
                key: c,
                label: CATEGORY_LABEL[c],
                value: s,
                mark: l,
                markName: 'Limit',
                text: `${CATEGORY_LABEL[c]}: ${formatRupees(s)}${l !== undefined ? ` of ${formatRupees(l)} limit` : ''}`,
                flag: over ? `Over by ${formatRupees(s - l!)}` : undefined,
              }
            })}
          />
        )}
        <BarChart
          title="Steps a day, by week"
          head={['Week of', 'Steps a day']}
          what={(w) => healthBehind(health, w, weekEnd(w), 'walk')}
          go={onGo && { label: 'Open Health', onGo: () => onGo('health') }}
          bars={weeklySteps(health, now).map((w) => ({ key: w.week, label: niceDay(w.week), value: w.stepsPerDay, text: `${niceDay(w.week)}: ${w.stepsPerDay.toLocaleString('en-IN')}` }))}
        />
        <LineChart
          title="Weight, last 90 days"
          head={['Day', 'Weight']}
          what={(d) => healthBehind(health, d, d)}
          go={onGo && { label: 'Open Health', onGo: () => onGo('health') }}
          points={weightSeries(health, now).map((p) => ({ key: p.day, label: niceDay(p.day), value: p.kg, text: `${niceDay(p.day)}: ${p.kg} kg` }))}
        />
        {projects.length > 0 && (
          <RowChart
            title="Projects — progress against where they should be"
            head={['Project', 'Progress']}
            go={onOpen && { label: 'Open this project', onGo: (id) => onOpen('projects', id) }}
            max={100}
            rows={projects.map((p) => {
              const e = expectedProgress(p, now)
              return { key: p.id, label: p.name, value: p.progress, mark: e, markName: 'Expected by today', text: `${p.name}: ${p.progress}% (expected about ${e}%)`, flag: isBehind(p, now) ? 'Behind' : undefined }
            })}
          />
        )}
      </div>
    </section>
  )
}

function ExportForm({ records, now, hideNamesDefault = false, preset }: Props) {
  const today = localDay(now)
  const [from, setFrom] = useState(preset?.from ?? `${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(preset?.to ?? today)
  const [sections, setSections] = useState<Section[]>([...SECTIONS])
  const [columns, setColumns] = useState<Area[]>([...AREAS])
  const [hide, setHide] = useState(hideNamesDefault)
  const [format, setFormat] = useState<Format>(preset?.format ?? 'md')
  // Picked in the Export panel: only the password is left to type.
  useEffect(() => {
    if (!preset) return
    const pw = document.getElementById('export-password')
    pw?.focus()
    pw?.scrollIntoView({ block: 'center' })
  }, [preset])
  // Every export is locked (owner, 2026-12-15). The board asks before the file is made.
  const lock = true
  const [ask, setAsk] = useState<{ tables: number; rows: number } | null>(null)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v))

  function submit(e: FormEvent) {
    e.preventDefault()
    setMessage('')
    if (!from || !to || from > to) return setError('Pick a start date on or before the end date.')
    if (!sections.length) return setError('Choose at least one section.')
    if (!columns.length) return setError('Choose at least one column.')
    if (password.length < MIN_EXPORT_PASSWORD) return setError(`The export password needs at least ${MIN_EXPORT_PASSWORD} characters.`)
    if (password !== again) return setError('The two passwords are not the same.')
    setError('')
    const tables = buildTables(records, { from, to, sections, columns, hideNames: hide }, new Date())
    setAsk({ tables: tables.length, rows: tables.reduce((s, t) => s + t.rows.length, 0) })
  }

  async function exportNow() {
    setAsk(null)
    setMessage('')
    if (!from || !to || from > to) return setError('Pick a start date on or before the end date.')
    if (!sections.length) return setError('Choose at least one section.')
    if (!columns.length) return setError('Choose at least one column.')
    if (lock && password.length < MIN_EXPORT_PASSWORD) return setError(`The export password needs at least ${MIN_EXPORT_PASSWORD} characters.`)
    if (lock && password !== again) return setError('The two passwords are not the same.')
    setError('')
    setBusy(true)
    try {
      const stamp = new Date()
      const tables = buildTables(records, { from, to, sections, columns, hideNames: hide }, stamp)
      const base = `prfc-export-${from}-to-${to}`
      const enc = new TextEncoder()
      let name: string
      let bytes: Uint8Array
      let type: string
      if (format === 'json') {
        ;[name, bytes, type] = [`${base}.json`, enc.encode(toJson(tables, { from, to }, stamp)), 'application/json']
      } else if (format === 'md') {
        ;[name, bytes, type] = [`${base}.md`, enc.encode(toMarkdown(tables, `PRFC export, ${from} to ${to}`)), 'text/markdown']
      } else {
        const files = tables.map((t) => ({ name: `${t.name}.csv`, data: enc.encode('﻿' + toCsv(t)) }))
        ;[name, bytes, type] = [`${base}.zip`, zip(files, stamp), 'application/zip']
      }
      if (lock) {
        download(await lockExport(bytes, name, password), `${name}.locked.html`, 'text/html')
        setPassword('')
        setAgain('')
      } else {
        download(bytes as BlobPart, name, type)
      }
      const rows = tables.reduce((s, t) => s + t.rows.length, 0)
      setMessage(`Exported ${tables.length} table${tables.length === 1 ? '' : 's'}, ${rows} row${rows === 1 ? '' : 's'}${hide ? ', names hidden' : ''}${lock ? ', locked' : ''}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The export failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-labelledby="export-title">
      <h2 id="export-title">Export</h2>
      <p className="muted">Made on this device. Nothing is sent anywhere.</p>
      <div className="field-row">
        <label>
          From
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <fieldset className="checks">
        <legend>What goes in</legend>
        {SECTIONS.map((s) => (
          <label key={s} className="check">
            <input type="checkbox" checked={sections.includes(s)} onChange={(e) => setSections(toggle(sections, s, e.target.checked))} />
            <span>{SECTION_LABEL[s]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="checks">
        <legend>Columns</legend>
        {AREAS.map((a) => (
          <label key={a} className="check">
            <input type="checkbox" checked={columns.includes(a)} onChange={(e) => setColumns(toggle(columns, a, e.target.checked))} />
            <span>{AREA_LABEL[a]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="checks">
        <legend>Format</legend>
        {(Object.keys(FORMAT_LABEL) as Format[]).map((f) => (
          <label key={f} className="check">
            <input type="radio" name="format" checked={format === f} onChange={() => setFormat(f)} />
            <span>{FORMAT_LABEL[f]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="checks">
        <legend>Privacy</legend>
        <label className="check">
          <input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} />
          <span>Hide people's names (Person A, Person B…)</span>
        </label>
      </fieldset>
      <p className="muted">Every export is locked with a password of its own.</p>
      {lock && (
        <div className="field-row">
          <PasswordInput label="Export password" id="export-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <PasswordInput label="Type it again" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </div>
      )}
      {lock && <p className="muted">The locked file opens in any web browser with this password. It is not your board password; do not reuse that.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {message && <p role="status">{message}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Exporting…' : 'Export'}</button>
      <ConfirmDialog
        open={!!ask}
        title="Export this file?"
        onClose={() => setAsk(null)}
        actions={
          <>
            <button type="button" className="primary" onClick={() => void exportNow()}>Export locked file</button>
            <button type="button" className="ghost" onClick={() => setAsk(null)}>Cancel</button>
          </>
        }
      >
        {ask && (
          <ul className="plain ask-list">
            <li>{`${from} to ${to}: ${ask.tables} table${ask.tables === 1 ? '' : 's'}, ${ask.rows} row${ask.rows === 1 ? '' : 's'}`}</li>
            <li>{FORMAT_LABEL[format]}</li>
            <li>{hide ? "People's names hidden (Person A, Person B…)" : "People's names shown"}</li>
            <li>Locked with the export password you typed</li>
          </ul>
        )}
      </ConfirmDialog>
    </form>
  )
}
