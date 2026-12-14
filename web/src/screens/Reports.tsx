import { useState, type FormEvent } from 'react'
import type { BoardRecord } from '../decisions'
import { buildTables, lockExport, MIN_EXPORT_PASSWORD, SECTION_LABEL, SECTIONS, toCsv, toJson, toMarkdown, zip, type Section } from '../export'
import { AREA_LABEL, AREAS, localDay, type Area } from '../records'

interface Props {
  records: BoardRecord[]
  now: Date
}

type Format = 'json' | 'md' | 'csv'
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

export function Reports({ records, now }: Props) {
  return (
    <main className="home">
      <ExportForm records={records} now={now} />
    </main>
  )
}

function ExportForm({ records, now }: Props) {
  const today = localDay(now)
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const [sections, setSections] = useState<Section[]>([...SECTIONS])
  const [columns, setColumns] = useState<Area[]>([...AREAS])
  const [hide, setHide] = useState(false)
  const [format, setFormat] = useState<Format>('md')
  const [lock, setLock] = useState(false)
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v))

  async function submit(e: FormEvent) {
    e.preventDefault()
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
        <label className="check">
          <input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} />
          <span>Lock the file with a password</span>
        </label>
      </fieldset>
      {lock && (
        <div className="field-row">
          <label>
            Export password
            <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label>
            Type it again
            <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </label>
        </div>
      )}
      {lock && <p className="muted">The locked file opens in any web browser with this password. It is not your board password; do not reuse that.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {message && <p role="status">{message}</p>}
      <button className="primary" disabled={busy}>{busy ? 'Exporting…' : 'Export'}</button>
    </form>
  )
}
