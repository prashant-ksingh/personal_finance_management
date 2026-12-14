import { useCallback, useEffect, useRef, useState } from 'react'
import { watchForLock } from './lock'
import { newEntry, type Entry, type NewEntry } from './records'
import { headerStore, openIdbStore, type RecordStore } from './store'
import { createVault, loadCrypto, OpenVault } from './vault'
import { Home } from './screens/Home'
import { RecoveryCode } from './screens/RecoveryCode'
import { Setup } from './screens/Setup'
import { Unlock } from './screens/Unlock'

type Phase =
  | { name: 'loading' }
  | { name: 'failed' }
  | { name: 'setup' }
  | { name: 'code'; code: string }
  | { name: 'locked' }
  | { name: 'open' }

/** Lets the browser paint "Opening…" before the half-second key derivation. */
const paint = () => new Promise((r) => setTimeout(r, 30))

export default function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [entries, setEntries] = useState<Entry[]>([])
  const [now, setNow] = useState(() => new Date())
  const vault = useRef<OpenVault | null>(null)
  const store = useRef<RecordStore | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        await loadCrypto()
        store.current = await openIdbStore()
        if (!cancelled) setPhase(headerStore.get() ? { name: 'locked' } : { name: 'setup' })
      } catch {
        if (!cancelled) setPhase({ name: 'failed' })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const lock = useCallback(() => {
    vault.current?.close()
    vault.current = null
    setEntries([])
    setPhase((p) => (p.name === 'open' ? { name: 'locked' } : p))
  }, [])

  useEffect(() => {
    if (phase.name !== 'open') return
    const stop = watchForLock(lock, { win: window, doc: document })
    const clock = setInterval(() => setNow(new Date()), 60_000)
    return () => {
      stop()
      clearInterval(clock)
    }
  }, [phase.name, lock])

  async function create(password: string) {
    await paint()
    const { header, code } = createVault(password)
    headerStore.set(header)
    setPhase({ name: 'code', code })
  }

  async function unlock(password: string) {
    await paint()
    const header = headerStore.get()
    if (!header || !store.current) throw new Error('no vault on this device')
    const v = OpenVault.unlock(header, password)
    const rows = await store.current.all()
    vault.current = v
    // Records of the other vault (real or decoy) do not open and are not shown.
    setEntries(rows.map((r) => v.open(r)).filter((e): e is Entry => e !== null))
    setNow(new Date())
    setPhase({ name: 'open' })
  }

  async function add(fields: NewEntry) {
    const v = vault.current
    if (!v || !store.current) throw new Error('the board is locked')
    const e = newEntry(fields, new Date(), crypto.randomUUID())
    await store.current.add(v.seal(e))
    setEntries((xs) => [...xs, e])
  }

  switch (phase.name) {
    case 'loading':
      return <main className="gate" aria-busy="true"><p className="muted">Starting…</p></main>
    case 'failed':
      return (
        <main className="gate">
          <p role="alert" className="error">This browser could not start PRFC. Use a current Chrome, Edge or Firefox.</p>
        </main>
      )
    case 'setup':
      return <Setup onCreate={create} />
    case 'code':
      return <RecoveryCode code={phase.code} onDone={() => setPhase({ name: 'locked' })} />
    case 'locked':
      return <Unlock onUnlock={unlock} />
    case 'open':
      return <Home entries={entries} now={now} onAdd={add} onLock={lock} />
  }
}
