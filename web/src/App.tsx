import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, httpApi, linkStore, SERVER, setupFirstDevice, type ServerLink } from './api'
import { watchForLock } from './lock'
import { latest, type BoardRecord, type Bylaw, type Decision, type Point } from './decisions'
import type { Limit } from './finance'
import type { Project } from './projects'
import type { Contact, Person } from './people'
import type { HealthLog, HealthTarget } from './health'
import { eveningDue, inReview, type Review } from './reviews'
import { newEntry, type Entry, type NewEntry } from './records'
import { headerStore, openIdbStore, type RecordStore } from './store'
import { syncOnce } from './sync'
import { createVault, loadCrypto, OpenVault } from './vault'
import { type SyncStatus } from './screens/Connect'
import { Bylaws } from './screens/Bylaws'
import { Decisions } from './screens/Decisions'
import { Home } from './screens/Home'
import { Money } from './screens/Money'
import { Projects } from './screens/Projects'
import { People } from './screens/People'
import { Health } from './screens/Health'
import { Reviews } from './screens/Reviews'
import { Reports } from './screens/Reports'
import { Shell, type View } from './screens/Shell'
import { NewPassword } from './screens/NewPassword'
import { type SecurityAction } from './screens/Security'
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
  /** Opened with the recovery code: a new password must be chosen before anything else. */
  | { name: 'newPassword' }

/** Lets the browser paint "Opening…" before the half-second key derivation. */
const paint = () => new Promise((r) => setTimeout(r, 30))

const SYNC_EVERY_MS = 60_000
const isEntry = (r: BoardRecord): r is Entry => !('type' in r)
const isType =
  <T extends Exclude<BoardRecord, Entry>>(type: T['type']) =>
  (r: BoardRecord): r is T =>
    'type' in r && r.type === type
const latestPeople = (records: BoardRecord[]) =>
  latest(records.filter(isType<Person>('person'))).filter((p) => p.status === 'active')
const SYNC_AFTER_WRITE_MS = 1_500

export default function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [records, setRecords] = useState<BoardRecord[]>([])
  const [view, setView] = useState<View>('home')
  const [now, setNow] = useState(() => new Date())
  const vault = useRef<OpenVault | null>(null)
  const store = useRef<RecordStore | null>(null)
  const [link, setLink] = useState<ServerLink | null>(() => linkStore.get())
  const [sync, setSync] = useState<SyncStatus>(() => (linkStore.get() ? { state: 'busy' } : { state: 'off' }))
  const syncing = useRef(false)
  const soon = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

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
    setRecords([])
    setView('home')
    setPhase((p) => (p.name === 'open' || p.name === 'newPassword' ? { name: 'locked' } : p))
  }, [])

  /** Sends what this device wrote and shows what other devices wrote. Never runs twice at once. */
  const runSync = useCallback(async () => {
    const v = vault.current
    if (!link || !v || !store.current || syncing.current) return
    syncing.current = true
    setSync({ state: 'busy' })
    try {
      const { pulled } = await syncOnce(store.current, httpApi(link.base, link.token))
      const fresh = pulled.map((r) => v.open(r)).filter((r): r is BoardRecord => r !== null)
      if (fresh.length && vault.current === v) setRecords((xs) => [...xs, ...fresh])
      setSync({ state: 'done', at: new Date() })
    } catch (e) {
      setSync({ state: 'failed', removed: e instanceof ApiError && e.status === 401 })
    } finally {
      syncing.current = false
    }
  }, [link])

  // Whenever a vault is open (the board, or choosing a new password after recovery).
  useEffect(() => {
    if (phase.name !== 'open' && phase.name !== 'newPassword') return
    const stop = watchForLock(lock, { win: window, doc: document })
    const clock = setInterval(() => setNow(new Date()), 60_000)
    void runSync()
    const every = setInterval(() => void runSync(), SYNC_EVERY_MS)
    return () => {
      stop()
      clearInterval(clock)
      clearInterval(every)
      clearTimeout(soon.current)
    }
  }, [phase.name, lock, runSync])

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
    await openBoard(OpenVault.unlock(header, password))
    setPhase({ name: 'open' })
  }

  /** Shows the board after a successful unlock (password or recovery code). */
  async function openBoard(v: OpenVault) {
    const rows = await store.current!.all()
    vault.current = v
    // Records of the other vault (real or decoy) do not open and are not shown.
    setRecords(rows.map((r) => v.open(r)).filter((r): r is BoardRecord => r !== null))
    setNow(new Date())
  }

  async function recover(code: string) {
    await paint()
    const header = headerStore.get()
    if (!header || !store.current) throw new Error('no vault on this device')
    await openBoard(OpenVault.unlockWithRecovery(header, code))
    setPhase({ name: 'newPassword' })
  }

  async function setNewPassword(password: string) {
    await paint()
    const v = vault.current
    const header = headerStore.get()
    if (!v || !header) throw new Error('the board is locked')
    headerStore.set(v.changePassword(header, password))
    setPhase({ name: 'open' })
  }

  /** Change password or set the decoy, after checking the current password opens this same board. */
  async function changeSecurity(action: SecurityAction, current: string, next: string) {
    await paint()
    const v = vault.current
    const header = headerStore.get()
    if (!v || !header) throw new Error('the board is locked')
    let again: OpenVault
    try {
      again = OpenVault.unlock(header, current)
    } catch {
      throw new Error('wrong current password')
    }
    // The current password must open this board, not the other one.
    const probe = v.seal(newEntry({ area: 'both', kind: 'note', text: '' }, new Date(), crypto.randomUUID()))
    const same = again.open(probe) !== null
    again.close()
    if (!same) throw new Error('wrong current password')
    headerStore.set(action === 'password' ? v.changePassword(header, next) : v.setDecoy(header, next))
  }

  /** Seals and stores any record (a new one, or a new version of one), then syncs shortly. */
  async function save(r: BoardRecord) {
    const v = vault.current
    if (!v || !store.current) throw new Error('the board is locked')
    await store.current.add(v.seal(r))
    setRecords((xs) => [...xs, r])
    clearTimeout(soon.current)
    soon.current = setTimeout(() => void runSync(), SYNC_AFTER_WRITE_MS)
  }

  async function add(fields: NewEntry) {
    await save(newEntry(fields, new Date(), crypto.randomUUID()))
  }

  async function connect(setupToken: string, name: string) {
    const { token, deviceId } = await setupFirstDevice(SERVER, setupToken, name)
    const l = { base: SERVER, token, deviceId }
    linkStore.set(l)
    setLink(l) // runSync changes with the link, so the open-board effect syncs at once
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
      return <Unlock onUnlock={unlock} onRecover={recover} />
    case 'newPassword':
      return <NewPassword onSave={setNewPassword} />
    case 'open': {
      const reviews = records.filter(isType<Review>('review'))
      return (
        <Shell view={view} onView={setView} now={now} sync={link ? sync : { state: 'off' }} onSync={() => void runSync()} onConnect={connect} onLock={lock}>
          {view === 'home' && <Home entries={records.filter(isEntry)} limits={records.filter(isType<Limit>('limit'))} reviewDue={eveningDue(reviews, now)} onReview={() => setView('reviews')} now={now} onAdd={add} onSecurity={changeSecurity} />}
          {view === 'reviews' && (
            <Reviews
              reviews={reviews}
              data={{
                entries: records.filter(isEntry),
                limits: records.filter(isType<Limit>('limit')),
                decisions: records.filter(isType<Decision>('decision')),
                projects: records.filter(isType<Project>('project')),
                people: records.filter(isType<Person>('person')),
                contacts: records.filter(isType<Contact>('contact')),
                health: records.filter(isType<HealthLog>('health')),
                healthTargets: records.filter(isType<HealthTarget>('healthTarget')),
              }}
              now={now}
              onSave={save}
              onAdd={add}
              onGo={setView}
            />
          )}
          {view === 'money' && <Money entries={records.filter(isEntry)} limits={records.filter(isType<Limit>('limit'))} now={now} onSave={save} />}
          {view === 'projects' && <Projects projects={records.filter(isType<Project>('project'))} now={now} onSave={save} />}
          {view === 'people' && <People people={records.filter(isType<Person>('person'))} contacts={records.filter(isType<Contact>('contact'))} decisions={records.filter(isType<Decision>('decision'))} now={now} onSave={save} />}
          {view === 'health' && <Health logs={records.filter(isType<HealthLog>('health'))} targets={records.filter(isType<HealthTarget>('healthTarget'))} now={now} onSave={save} />}
          {view === 'decisions' && <Decisions decisions={records.filter(isType<Decision>('decision'))} points={records.filter(isType<Point>('point'))} people={latestPeople(records)} inEveningReview={inReview(reviews, 'evening', now)} now={now} onSave={save} />}
          {view === 'bylaws' && <Bylaws bylaws={records.filter(isType<Bylaw>('bylaw'))} inMonthlyReview={inReview(reviews, 'monthly', now)} now={now} onSave={save} />}
          {view === 'reports' && <Reports records={records} now={now} />}
        </Shell>
      )
    }
  }
}
