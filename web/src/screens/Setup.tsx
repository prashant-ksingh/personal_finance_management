import { useState, type FormEvent } from 'react'

export const MIN_PASSWORD = 10

export function Setup({ onCreate }: { onCreate: (password: string) => Promise<void> }) {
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
      await onCreate(password)
    } catch {
      setError('The board could not be set up. Try again.')
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      <form className="card gate-card" onSubmit={submit} aria-labelledby="setup-title" noValidate>
        <p className="brand">PRFC</p>
        <h1 id="setup-title">Set up your board</h1>
        <p className="muted">
          Everything you record is locked with this password on your own devices. The server never sees it, so no one
          can reset it for you.
        </p>
        <label>
          Password
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </label>
        <label>
          Type it again
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Setting up…' : 'Create my board'}</button>
      </form>
    </main>
  )
}
