import { useState, type FormEvent } from 'react'
import { ConfirmDialog } from './Confirm'
import { PasswordInput } from './PasswordInput'

/** Says that something is not being shown, on every page. */
export function PrivateBar({ count, onShow }: { count: number; onShow: () => void }) {
  return (
    <div className="private-bar" role="note">
      <span><b>Private things are hidden.</b> {count === 1 ? '1 thing is' : `${count.toLocaleString('en-IN')} things are`} left out, also from the totals.</span>
      <button type="button" className="ghost" onClick={onShow}>Show</button>
    </div>
  )
}

/** In place of a page that holds nothing but private things. */
export function PrivatePage({ name, onShow }: { name: string; onShow: () => void }) {
  return (
    <main className="home">
      <section className="card stack" aria-labelledby="private-title">
        <h2 id="private-title">{name} is private</h2>
        <p className="muted">It is hidden on this device. Your board password shows it again.</p>
        <div><button type="button" className="primary" onClick={onShow}>Show private things</button></div>
      </section>
    </main>
  )
}

export function ShowPrivateDialog({ check, onShown, onClose }: { check: (password: string) => Promise<void>; onShown: () => void; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!password) return setError('Type your board password.')
    setBusy(true)
    setError('')
    try {
      await check(password)
      onShown()
    } catch {
      setError("That password doesn't open this board.")
      setBusy(false)
    }
  }
  return (
    <ConfirmDialog open title="Show private things" onClose={onClose} actions={null}>
      <form className="stack" onSubmit={submit} noValidate>
        <PasswordInput label="Board password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        {error && <p role="alert" className="error">{error}</p>}
        <div className="confirm-actions">
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? 'Checking…' : 'Show'}</button>
        </div>
      </form>
    </ConfirmDialog>
  )
}
