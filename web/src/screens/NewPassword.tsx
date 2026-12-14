import { useState, type FormEvent } from 'react'
import { MIN_PASSWORD } from './Setup'

/** After opening with the recovery code: a new password is required before the board shows. */
export function NewPassword({ onSave }: { onSave: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
    if (password !== again) return setError('The two passwords are not the same.')
    setError('')
    setBusy(true)
    try {
      await onSave(password)
    } catch {
      setError('That password cannot be used. Choose a different one.')
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      <form className="card gate-card" onSubmit={submit} aria-labelledby="new-title" noValidate>
        <p className="brand">PRFC</p>
        <h1 id="new-title">Choose a new password</h1>
        <p className="muted">The recovery code opened your board. Set a new password now; your recovery code stays the same.</p>
        <label>
          New password
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </label>
        <label>
          Type it again
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save and open'}</button>
      </form>
    </main>
  )
}
