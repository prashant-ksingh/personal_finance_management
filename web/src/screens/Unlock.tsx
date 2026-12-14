import { useState, type FormEvent } from 'react'

export function Unlock({ onUnlock }: { onUnlock: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!password) return
    setError('')
    setBusy(true)
    try {
      await onUnlock(password)
    } catch {
      // The same words for every failure: nothing tells a watcher which vault exists.
      setError('That password did not open the board.')
      setPassword('')
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      <form className="card gate-card" onSubmit={submit} aria-labelledby="unlock-title">
        <p className="brand">PRFC</p>
        <h1 id="unlock-title">Open your board</h1>
        <label>
          Password
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy || !password}>{busy ? 'Opening…' : 'Open'}</button>
      </form>
    </main>
  )
}
