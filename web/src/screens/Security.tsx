import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MIN_PASSWORD } from './Setup'

export type SecurityAction = 'password' | 'decoy'

const TEXT: Record<SecurityAction, { title: string; intro: string; field: string; done: string }> = {
  password: {
    title: 'Change password',
    intro: 'Your recovery code stays the same.',
    field: 'New password',
    done: 'Password changed.',
  },
  decoy: {
    title: 'Decoy password',
    intro:
      'A second password that opens a separate, empty board that looks the same. Use it if someone makes you open PRFC. Setting it again replaces the old decoy; anything written there will no longer open.',
    field: 'New decoy password',
    done: 'Decoy password set.',
  },
}

/** Change password / decoy password. Both ask for the current password first. */
export function SecurityCard({ onChange }: { onChange: (action: SecurityAction, current: string, next: string) => Promise<void> }) {
  const [action, setAction] = useState<SecurityAction | null>(null)
  const [notice, setNotice] = useState('')

  return (
    <section className="card security" aria-labelledby="security-title">
      <h2 id="security-title">Security</h2>
      <div className="security-actions">
        <button className="ghost" onClick={() => { setNotice(''); setAction('password') }}>Change password</button>
        <button className="ghost" onClick={() => { setNotice(''); setAction('decoy') }}>Decoy password</button>
      </div>
      {notice && <p role="status" className="muted">{notice}</p>}
      <PasswordDialog
        action={action}
        onClose={() => setAction(null)}
        onSubmit={async (current, next) => {
          await onChange(action!, current, next)
          setNotice(TEXT[action!].done)
          setAction(null)
        }}
      />
    </section>
  )
}

function PasswordDialog({ action, onClose, onSubmit }: { action: SecurityAction | null; onClose: () => void; onSubmit: (current: string, next: string) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (action && !d.open) {
      setCurrent('')
      setNext('')
      setAgain('')
      setError('')
      d.showModal()
    }
    if (!action && d.open) d.close()
  }, [action])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!current) return setError('Type your current password.')
    if (next.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`)
    if (next !== again) return setError('The two new passwords are not the same.')
    setError('')
    setBusy(true)
    try {
      await onSubmit(current, next)
    } catch (err) {
      setError(err instanceof Error && err.message === 'wrong current password' ? 'Your current password is not right.' : 'That password cannot be used. Choose a different one.')
    } finally {
      setBusy(false)
    }
  }

  const t = action ? TEXT[action] : TEXT.password
  return (
    <dialog ref={dialog} className="card dialog" aria-labelledby="security-dialog-title" onClose={onClose}>
      <form className="dialog-body" onSubmit={submit} noValidate>
        <h1 id="security-dialog-title">{t.title}</h1>
        <p className="muted">{t.intro}</p>
        <label>
          Current password
          <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label>
          {t.field}
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <label>
          Type it again
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </dialog>
  )
}
