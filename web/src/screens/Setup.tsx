import { useState, type FormEvent } from 'react'
import { PasswordInput } from './PasswordInput'
import { PlainError } from '../api'

export const MIN_PASSWORD = 10

export function Setup({ onCreate, onRestore }: { onCreate?: (password: string) => Promise<void>; onRestore?: (pairCode: string, recoveryCode: string) => Promise<void> }) {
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
      await onCreate?.(password)
    } catch (err) {
      setError(err instanceof PlainError ? err.message : 'The board could not be set up. Try again.')
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      {onCreate && <form className="card gate-card" onSubmit={submit} aria-labelledby="setup-title" noValidate>
        <p className="brand">PRFC</p>
        <h1 id="setup-title">Set up your board</h1>
        <p className="muted">
          Everything you record is locked with this password on your own devices. The server never sees it, so no one
          can reset it for you.
        </p>
        <PasswordInput label="Password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        <PasswordInput label="Type it again" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Setting up…' : 'Create my board'}</button>
      </form>}
      {onRestore && <Restore onRestore={onRestore} />}
    </main>
  )
}

/**
 * A board that already exists, brought to this browser (option C): a pairing code from a browser that
 * is already linked gives this one its login; the recovery code finds and opens the locked header copy.
 */
function Restore({ onRestore }: { onRestore: (pairCode: string, recoveryCode: string) => Promise<void> }) {
  const [pair, setPair] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!pair.trim() || !code.trim()) return setError('Fill in both codes.')
    setError('')
    setBusy(true)
    try {
      await onRestore(pair.trim(), code.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The board could not be brought here.')
      setBusy(false)
    }
  }

  return (
    <form className="card gate-card" onSubmit={submit} aria-labelledby="restore-title" noValidate>
      <h2 id="restore-title">Bring my board here</h2>
      <p className="muted">For a board you already have. On a browser that is linked, open Profile and choose “Pair a new device”.</p>
      <label>
        Pairing code
        <input value={pair} autoComplete="one-time-code" spellCheck={false} onChange={(e) => setPair(e.target.value)} />
      </label>
      <label>
        Recovery code from the paper
        <input value={code} autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="ghost" disabled={busy}>{busy ? 'Bringing it here…' : 'Bring my board here'}</button>
    </form>
  )
}
