import { useState, type FormEvent } from 'react'
import { initials, type Profile as ProfileRecord, type Theme } from '../profile'
import { IDLE_MS } from '../lock'
import { SecurityCard, type SecurityAction } from './Security'
import type { SyncStatus } from './Connect'

interface Props {
  profile: ProfileRecord
  /** The earliest record on the board (ISO), for "since". */
  since: string | null
  stats: { records: number; reviews: number; bylaws: number }
  sync: SyncStatus
  onSave: (patch: Partial<Pick<ProfileRecord, 'name' | 'theme' | 'hideNames'>>) => Promise<void>
  onSecurity: (action: SecurityAction, current: string, next: string) => Promise<void>
  onLock: () => void
  /** Whether this browser made the recovery backup (option C). */
  backupMade?: boolean
  onBackup?: (code: string) => Promise<void>
  /** Only when this browser is linked to the server. */
  onPair?: () => Promise<{ code: string; seconds: number }>
}

const THEME_LABEL: Record<Theme, string> = { system: 'Follow the device', light: 'Light', dark: 'Dark' }

/** The owner: name, security, devices, display and file choices. */
export function Profile({ profile, since, stats, sync, onSave, onSecurity, onLock, backupMade = false, onBackup, onPair }: Props) {
  const [code, setCode] = useState('')
  const [pairing, setPairing] = useState<{ code: string; seconds: number } | null>(null)
  const [name, setName] = useState(profile.name)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const sinceLabel = since ? new Date(since).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'today'

  async function save(patch: Parameters<Props['onSave']>[0], done: string) {
    setError('')
    try {
      await onSave(patch)
      setNotice(done)
    } catch (e) {
      setNotice('')
      setError(e instanceof Error ? e.message : 'It was not saved. Try again.')
    }
  }

  function submitName(e: FormEvent) {
    e.preventDefault()
    void save({ name }, 'Name saved.')
  }

  return (
    <main className="page profile">
      <h1>Profile</h1>
      {notice && <p role="status" className="notice-line">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="pgrid">
        <section className="card phead" aria-label="You">
          <span className="av av-lg" aria-hidden="true">{initials(profile.name)}</span>
          <div className="who">
            <b>{profile.name || 'Chair of the board'}</b>
            <span className="muted">Chair of the board · since {sinceLabel}</span>
          </div>
          <div className="stats">
            <div className="stat-box"><b>{stats.records}</b><span>records</span></div>
            <div className="stat-box"><b>{stats.reviews}</b><span>reviews held</span></div>
            <div className="stat-box"><b>{stats.bylaws}</b><span>bylaws</span></div>
          </div>
        </section>

        <section className="card" aria-labelledby="about-title">
          <h2 id="about-title">About you</h2>
          <form className="inline-form" onSubmit={submitName} noValidate>
            <label>
              Name on the board
              <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
            </label>
            <button className="primary">Save name</button>
          </form>
          <p className="muted small">Shown in the greeting and on reports. It is locked like every record; the server never sees it.</p>
        </section>

        <div className="card-stack">
          <SecurityCard onChange={onSecurity} />
          <section className="card" aria-labelledby="lock-title">
            <h2 id="lock-title">Locking</h2>
            <ul className="prows">
              <li><span><b>Locks by itself</b><span className="muted">After {IDLE_MS / 60_000} minutes without use, or when the page is hidden.</span></span></li>
              <li><span><b>Recovery code</b><span className="muted">Kept on paper. It opens the board if the password is lost.</span></span></li>
              {onBackup && (
                <li>
                  <span>
                    <b>Recovery backup</b>
                    <span className="muted">{backupMade ? 'Made. A new browser can bring the board back with the recovery code and a pairing code.' : 'Not made on this browser yet. Type the recovery code to make it; the server keeps it locked with a key only that code gives.'}</span>
                  </span>
                  {backupMade ? <span className="tag-pill green">Made</span> : <span className="tag-pill gold">Not made</span>}
                  {!backupMade && (
                    <form className="inline-form backup-form" onSubmit={(e) => {
                      e.preventDefault()
                      setError('')
                      onBackup(code).then(() => { setCode(''); setNotice('Recovery backup made.') }, (err: unknown) => setError(err instanceof Error ? err.message : 'It was not made.'))
                    }} noValidate aria-label="Make the recovery backup">
                      <label>
                        Recovery code
                        <input value={code} autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
                      </label>
                      <button className="primary">Make backup</button>
                    </form>
                  )}
                </li>
              )}
              <li><span><b>Lock the board now</b><span className="muted">You will need your password again.</span></span><button className="ghost danger-btn" onClick={onLock}>Lock now</button></li>
            </ul>
          </section>
        </div>

        <section className="card" aria-labelledby="devices-title">
          <h2 id="devices-title">Devices</h2>
          <ul className="prows">
            <li><span><b>This browser <span className="tag-pill blue">This one</span></b><span className="muted">{sync.state === 'off' ? 'Not linked to the server yet' : 'Linked to the server; records sync locked'}</span></span></li>
            {onPair && (
              <li>
                <span>
                  <b>Add a browser</b>
                  <span className="muted">{pairing ? `On the new browser, choose "Bring my board here" and type this code within ${Math.round(pairing.seconds / 60)} minutes, with your recovery code.` : 'A one-time code lets another browser join this server.'}</span>
                </span>
                {pairing ? <span className="pair-code" aria-label="Pairing code">{pairing.code}</span> : (
                  <button className="ghost" onClick={() => onPair().then(setPairing, (err: unknown) => setError(err instanceof Error ? err.message : 'No code was made.'))}>Pair a new device</button>
                )}
              </li>
            )}
            <li><span><b>Realme X7 (RMX3092)</b><span className="muted">The Android app pairs by QR code once it is built.</span></span><span className="tag-pill grey">Not paired</span></li>
          </ul>
        </section>

        <section className="card" aria-labelledby="display-title">
          <h2 id="display-title">Display</h2>
          <label>
            Theme
            <select value={profile.theme} onChange={(e) => void save({ theme: e.target.value as Theme }, 'Theme changed.')}>
              {(Object.keys(THEME_LABEL) as Theme[]).map((t) => <option key={t} value={t}>{THEME_LABEL[t]}</option>)}
            </select>
          </label>
        </section>

        <section className="card" aria-labelledby="files-title">
          <h2 id="files-title">Files and privacy</h2>
          <ul className="prows">
            <li><span><b>Locked exports</b><span className="muted">Every export is locked with a password of its own, and the board asks before an export or a printout.</span></span></li>
          </ul>
          <label className="check">
            <input type="checkbox" checked={profile.hideNames} onChange={(e) => void save({ hideNames: e.target.checked }, e.target.checked ? 'Names will be hidden in exports.' : 'Names will be shown in exports.')} />
            <span>Hide people's names in exports by default (Person A, Person B…)</span>
          </label>
        </section>
      </div>
    </main>
  )
}
