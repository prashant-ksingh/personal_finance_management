import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, checkName, createBoard, NameTaken, type NameCheck } from '../api'
import { boardUrl, ROOT } from '../place'
import { PasswordInput } from './PasswordInput'

const WAIT_MS = 400
const goTo = (url: string) => location.assign(url)

function reason(e: unknown, invited: boolean): string {
  if (e instanceof ApiError) {
    if (e.status === 400) return e.message
    if (e.status === 403) return invited ? 'This invite was already used or has run out. Ask for a new one.' : 'That setup token is not right.'
    if (e.status === 409) return 'The first board is already set up. Use an invite from it.'
    if (e.status === 429) return 'Too many tries. Wait a minute, then try again.'
    return 'The board could not be made. Nothing was used up; try again.'
  }
  return 'The server could not be reached. Try again.'
}

/** The root address: an invite opens the name picker; without one, the way to your own board. */
export function Root() {
  const [invite] = useState(() => (location.pathname === '/join' ? location.hash.slice(1) : ''))
  const [first, setFirst] = useState(false)
  if (invite || first) return <PickName invite={invite} onBack={first ? () => setFirst(false) : undefined} />
  return <FindBoard onFirst={() => setFirst(true)} />
}

function FindBoard({ onFirst }: { onFirst: () => void }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim().toLowerCase()
    if (!/^[a-z][a-z0-9-]*$/.test(n)) return setError('Type the first part of your board’s address.')
    goTo(boardUrl(location, ROOT, n))
  }

  return (
    <main className="gate">
      <form className="card gate-card" onSubmit={submit} aria-labelledby="find-title" noValidate>
        <p className="brand">PRFC</p>
        <h1 id="find-title">Go to your board</h1>
        <p className="muted">Every board has its own address. New boards are by invitation: open the link you were sent.</p>
        <label>
          Board name
          <input value={name} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="muted board-address">{(name.trim().toLowerCase() || 'name') + '.' + ROOT}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary">Open</button>
        <button type="button" className="ghost" onClick={onFirst}>Set up the first board</button>
      </form>
    </main>
  )
}

/**
 * Picks the board's name, with free ideas when it is taken. The password is chosen on the board's
 * own address afterwards, so nothing secret is ever made on, or sent through, this page.
 */
function PickName({ invite, onBack }: { invite: string; onBack?: () => void }) {
  const [name, setName] = useState('')
  const [token, setToken] = useState('')
  /** The last answer, and the name it was about. */
  const [answer, setAnswer] = useState<{ about: string; check: NameCheck } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const wanted = name.trim().toLowerCase()
  const check = answer?.about === wanted ? answer.check : null

  useEffect(() => {
    if (!wanted) return
    let current = true
    const timer = setTimeout(() => {
      checkName(wanted).then(
        (c) => current && setAnswer({ about: wanted, check: c }),
        // Checking is only a help: the name is checked again when the board is made.
        () => {},
      )
    }, WAIT_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!wanted) return setError('Choose a name first.')
    if (!invite && !token.trim()) return setError('Fill in the setup token.')
    setError('')
    setBusy(true)
    try {
      const made = await createBoard(wanted, invite ? { invite } : { setupToken: token.trim() })
      goTo(boardUrl(location, ROOT, made.name, made.start))
    } catch (err) {
      if (err instanceof NameTaken) setAnswer({ about: wanted, check: { free: false, problem: '', suggestions: err.suggestions } })
      else setError(reason(err, !!invite))
      setBusy(false)
    }
  }

  return (
    <main className="gate">
      <form className="card gate-card" onSubmit={submit} aria-labelledby="join-title" noValidate>
        <p className="brand">PRFC</p>
        <h1 id="join-title">{invite ? 'You are invited' : 'Set up the first board'}</h1>
        <p className="muted">
          Choose a name for your board. It becomes your own address. Next you choose a password there; only you will
          know it.
        </p>
        {!invite && (
          <PasswordInput label="Setup token" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
        )}
        <label>
          Board name
          <input value={name} maxLength={60} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus aria-describedby="name-answer" onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="address-preview">
          <span className="muted">This will be your address</span>
          <b className="board-address">{(wanted || 'your-name') + '.' + ROOT}</b>
        </p>
        <div id="name-answer" className="name-answer" aria-live="polite">
          {check?.free && <p className="free"><span aria-hidden="true">✓ </span>Free</p>}
          {check && !check.free && <p className="error">{check.problem || 'That name is taken.'}</p>}
        </div>
        {check && check.suggestions.length > 0 && (
          <div role="group" aria-label="Free addresses" className="name-ideas">
            <span className="muted">These are free:</span>
            {check.suggestions.map((s) => (
              <button type="button" className="ghost" key={s} onClick={() => setName(s)}>{s + '.' + ROOT}</button>
            ))}
          </div>
        )}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy || check?.free === false}>{busy ? 'Making your board…' : 'Make my board'}</button>
        {onBack && <button type="button" className="ghost" onClick={onBack} disabled={busy}>Back</button>}
      </form>
    </main>
  )
}
