import { useState, type FormEvent } from 'react'

interface Props {
  onUnlock: (password: string) => Promise<void>
  onRecover: (code: string) => Promise<void>
}

export function Unlock({ onUnlock, onRecover }: Props) {
  const [useCode, setUseCode] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!value.trim()) return
    setError('')
    setBusy(true)
    try {
      await (useCode ? onRecover(value.trim()) : onUnlock(value))
    } catch {
      // The same words for every failure: nothing tells a watcher which vault exists.
      setError(useCode ? 'That recovery code did not open the board.' : 'That password did not open the board.')
      setValue('')
      setBusy(false)
    }
  }

  function switchMode() {
    setUseCode(!useCode)
    setValue('')
    setError('')
  }

  return (
    <main className="gate">
      <form className="card gate-card" onSubmit={submit} aria-labelledby="unlock-title">
        <p className="brand">PRFC</p>
        <h1 id="unlock-title">Open your board</h1>
        {useCode ? (
          <label>
            Recovery code
            <textarea rows={3} autoComplete="off" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          </label>
        ) : (
          <label>
            Password
            <input type="password" autoComplete="current-password" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          </label>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy || !value.trim()}>{busy ? 'Opening…' : 'Open'}</button>
        <button type="button" className="ghost" onClick={switchMode}>
          {useCode ? 'Use my password instead' : 'Forgot it? Use your recovery code'}
        </button>
      </form>
    </main>
  )
}
