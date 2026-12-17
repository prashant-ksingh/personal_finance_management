import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, NO_ANSWER, NOT_OUR_SERVER, SERVER } from '../api'
import { PasswordInput } from './PasswordInput'

export type SyncStatus =
  | { state: 'off' }
  | { state: 'busy' }
  | { state: 'done'; at: Date }
  | { state: 'failed'; removed: boolean }

const hhmm = (d: Date) => d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })

export function SyncButton({ status, onClick }: { status: SyncStatus; onClick: () => void }) {
  const label = {
    off: 'Not connected',
    busy: 'Syncing…',
    done: status.state === 'done' ? `Synced ${hhmm(status.at)}` : '',
    failed: status.state === 'failed' && status.removed ? 'Removed from server' : 'Not synced — retry',
  }[status.state]
  return (
    <button className={status.state === 'failed' ? 'ghost sync warn' : 'ghost sync'} onClick={onClick} disabled={status.state === 'busy'} aria-live="polite">
      {label}
    </button>
  )
}

function reason(e: unknown): string {
  if (e instanceof ApiError && e.status !== NO_ANSWER) {
    if (e.status === NOT_OUR_SERVER) return 'Something other than the PRFC server answered. If this Wi-Fi has a sign-in page, sign in first.'
    if (e.status === 403) return 'That setup token is not right.'
    if (e.status === 409) return 'This server already has a device. Link this browser by pairing from that device.'
    if (e.status === 429) return 'Too many tries. Wait a minute, then try again.'
    return 'The server refused. Try again later.'
  }
  return 'The server could not be reached.'
}

/** Links this browser to the server as the first device, with the one-time setup token. */
export function ConnectDialog({ open, onClose, onConnect }: { open: boolean; onClose: () => void; onConnect: (setupToken: string, name: string) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [token, setToken] = useState('')
  const [name, setName] = useState('Website')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!token.trim() || !name.trim()) return setError('Fill in both boxes.')
    setError('')
    setBusy(true)
    try {
      await onConnect(token.trim(), name.trim())
      setToken('')
      onClose()
    } catch (err) {
      setError(reason(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialog} className="card dialog" aria-labelledby="connect-title" onClose={onClose}>
      {SERVER ? (
        <form className="dialog-body" onSubmit={submit} noValidate>
          <h1 id="connect-title">Connect to your server</h1>
          <p className="muted">
            Only locked records are sent. The server keeps a copy for your other devices and cannot read it.
          </p>
          <PasswordInput label="Setup token" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          <label>
            Name for this device
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="ghost" onClick={onClose}>Cancel</button>
            <button className="primary" disabled={busy}>{busy ? 'Connecting…' : 'Connect'}</button>
          </div>
        </form>
      ) : (
        <div className="dialog-body">
          <h1 id="connect-title">No server set</h1>
          <p className="muted">This build of the website has no server address. Set VITE_PRFC_API when building.</p>
          <div className="dialog-actions">
            <button className="primary" onClick={onClose}>Close</button>
          </div>
        </div>
      )}
    </dialog>
  )
}
