import { AllTasks } from './task-numbers'
import { keptPrivate, PRIVATE_PAGES, withoutPrivate } from './private'
import { PrivateBar, PrivatePage, ShowPrivateDialog } from './screens/Private'
import { coloursOver, keptColours } from './colours'
import { StartButtons } from './screens/Tour'
import { setupSteps } from './tour'
import type { Sticky } from './stickies'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { isLater, keptLater, putOff } from './later'
import { catchUp, looked } from './catch-up'
import { CatchUpCard, CatchUpList, ExportFlyout, Notices, QuickAdd, type ExportPreset } from './screens/Flyouts'
import type { LabelBook } from './labels'
import { ApiError, boardInfo, completePairing, httpApi, linkStore, makeInvite, pairingQrText, PlainError, SERVER, setupFirstDevice, startPairing, type ServerLink } from './api'
import { lockMinutes, watchForLock, type LockChoice } from './lock'
import { inviteUrl, PLACE, ROOT, startStore } from './place'
import { inForce, latest, type BoardRecord, type Bylaw, type Decision, type Point } from './decisions'
import type { Limit } from './finance'
import { isLate, openPending, type Pending as PendingItem } from './pending'
import { projectOpen, type Project } from './projects'
import type { Contact, Person } from './people'
import { currentLogs, type HealthLog, type HealthTarget } from './health'
import { inboxList, type InboxItem } from './inbox'
import { currentPlanner, type Grocery, type Habit, type HabitTick, type Meal, type MealPlan, type Planner, type Portion } from './life'
import { eveningDue, inReview, type Review } from './reviews'
import { latestVersions, newEntry, type Entry, type NewEntry } from './records'
import { headerStore, openIdbStore, type RecordStore } from './store'
import { clashNote, refusedNote, syncOnce, syncProblem, withFreeVersion, type Keys } from './sync'
import { createVault, headerBackup, headerBackupId, loadCrypto, openHeaderBackup, OpenVault } from './vault'
import { numbersFor } from './numbers'
import { Numbers } from './screens/Numbers'
import { drawnFor, screenSize } from './screen-size'
import { type SyncStatus } from './screens/Connect'
import { Bylaws } from './screens/Bylaws'
import { Decisions } from './screens/Decisions'
import { Home } from './screens/Home'
import { Money } from './screens/Money'
import { Pending } from './screens/Pending'
import { OnTop } from './screens/OnTop'
import { Projects } from './screens/Projects'
import { People } from './screens/People'
import { Health } from './screens/Health'
import { Inbox } from './screens/Inbox'
import type { Usage, UsageLimit } from './usage'
import { Reviews } from './screens/Reviews'
import { Reports } from './screens/Reports'
import { Shell, type View } from './screens/Shell'
import { Tasks } from './screens/Tasks'
import { Profile } from './screens/Profile'
import { currentProfile, lookOf, updateProfile, type Profile as ProfileRecord, type Theme } from './profile'
import { needsYou, type BoardData } from './dashboard'
import { onTop } from './on-top'
import { FileViewer, UploadDialog } from './screens/Upload'
import { AskDialog } from './screens/Ask'
import { SearchDialog, TabSearch } from './screens/Search'
import type { BoardDoc } from './search-docs'
import { assemble, filesOf, type FileChunk, type FileKind, type FileMeta } from './files'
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
const BACKUP_KEY = 'prfc.backup.v1'

export default function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' })
  const [records, setRecords] = useState<BoardRecord[]>([])
  const [view, setView] = useState<View>('home')
  /** Bumped by the "Add a spend" quick action: Today opens the input box as a spend. */
  const [quickSpend, setQuickSpend] = useState(0)
  const [fly, setFly] = useState<'notices' | 'export' | 'add' | 'news' | 'private' | null>(null)
  const [quickKind, setQuickKind] = useState<'spend' | 'received' | 'task' | 'schedule' | 'note'>('spend')
  /** The heading of a form to go to, once its page is drawn. */
  const [jump, setJump] = useState<{ to: string } | null>(null)
  /** Since when Catch up counts, and what was already opened there. */
  const [seen, setSeen] = useState<{ since: Date; opened: Date; read: Set<string> } | null>(null)
  const [preset, setPreset] = useState<ExportPreset>()
  const [later, setLater] = useState(() => keptLater.get())
  const [upload, setUpload] = useState<{ mode: Exclude<FileKind, 'photo'>; spendId?: string; pendingId?: string; recordId?: string } | null>(null)
  const [viewing, setViewing] = useState<FileMeta | null>(null)
  const [asking, setAsking] = useState(false)
  /** The search over everything: closed (null), or open with these words already typed. */
  const [searching, setSearching] = useState<string | null>(null)
  /** The record the search was asked to open; its card is scrolled to once its tab is drawn. */
  const [find, setFind] = useState<BoardDoc | null>(null)
  /** A new decision about this person, asked for on their record. */
  const [about, setAbout] = useState('')
  // Plain on purpose, like the server link: whether this browser made the recovery backup.
  const [backupMade, setBackupMade] = useState(() => localStorage.getItem(BACKUP_KEY) === '1')
  const [now, setNow] = useState(() => new Date())
  if (phase.name === 'open' && !seen) setSeen({ since: looked.get() ?? now, opened: now, read: new Set() })
  if (phase.name === 'locked' && seen) setSeen(null)
  useEffect(() => {
    if (phase.name === 'open') looked.set(new Date())
  }, [phase.name, now, records])
  useEffect(() => {
    if (!jump) return
    const form = document.querySelector(`[aria-labelledby="${jump.to}"]`)
    form?.scrollIntoView({ block: 'center' })
    form?.querySelector<HTMLElement>('input, select, textarea')?.focus()
  }, [jump])
  // How long the board stays open without use; a setting of this device (Profile, Security).
  const [lockAfter, setLockAfter] = useState<LockChoice>(() => lockMinutes.get())
  const vault = useRef<OpenVault | null>(null)
  const store = useRef<RecordStore | null>(null)
  const [link, setLink] = useState<ServerLink | null>(() => linkStore.get())
  const [sync, setSync] = useState<SyncStatus>(() => (linkStore.get() ? { state: 'busy' } : { state: 'off' }))
  /** What went wrong at the last sync, in words; it stays up while the next one runs. */
  const [syncNote, setSyncNote] = useState('')
  /** A record was changed here and on another device; said once, until the owner closes it. */
  const [clash, setClash] = useState('')
  /** With many boards: whether this board may invite people. */
  const [canInvite, setCanInvite] = useState(false)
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
    setQuickSpend(0)
    setClash('')
    setSearching(null)
    setFind(null)
    setPhase((p) => (p.name === 'open' || p.name === 'newPassword' ? { name: 'locked' } : p))
  }, [])

  /** Sends what this device wrote and shows what other devices wrote. Never runs twice at once. */
  const runSync = useCallback(async () => {
    const v = vault.current
    if (!link || !v || !store.current || syncing.current) return
    syncing.current = true
    setSync({ state: 'busy' })
    try {
      const open = () => {
        if (vault.current !== v) throw new Error('the board is locked')
        return v
      }
      const keys: Keys = { open: (r) => open().open(r), seal: (r) => open().seal(r) }
      const { pulled, refused, resaved, clashes } = await syncOnce(store.current, httpApi(link.base, link.token), keys)
      const fresh = [...pulled.map((r) => v.open(r)).filter((r): r is BoardRecord => r !== null), ...resaved]
      if (clashes.length && vault.current === v) setClash(clashNote(clashes))
      if (fresh.length && vault.current === v) setRecords((xs) => [...xs, ...fresh])
      setSync({ state: 'done', at: new Date() })
      setSyncNote(refusedNote(refused))
    } catch (e) {
      setSync({ state: 'failed', removed: e instanceof ApiError && e.status === 401 })
      if (vault.current === v) setSyncNote(syncProblem(e))
    } finally {
      syncing.current = false
    }
  }, [link])

  // Whenever a vault is open (the board, or choosing a new password after recovery).
  useEffect(() => {
    if (phase.name !== 'open' && phase.name !== 'newPassword') return
    const stop = watchForLock(lock, { win: window, doc: document, idleMs: lockAfter === null ? null : lockAfter * 60_000 })
    const clock = setInterval(() => setNow(new Date()), 60_000)
    void runSync()
    const every = setInterval(() => void runSync(), SYNC_EVERY_MS)
    return () => {
      stop()
      clearInterval(clock)
      clearInterval(every)
      clearTimeout(soon.current)
    }
  }, [phase.name, lock, runSync, lockAfter])

  // Ctrl+K (⌘K on a Mac) searches everything, unless another dialog is open.
  useEffect(() => {
    if (phase.name !== 'open') return
    const key = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest('input, select, textarea, [contenteditable]')
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        setFly('add')
        return
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      if (!document.querySelector('dialog[open]')) setSearching('')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [phase.name])

  useEffect(() => {
    if (!find) return
    const card = document.getElementById(`rec-${find.card}`)
    if (!card) {
      window.scrollTo(0, 0) // never returned: newer browsers answer with a promise, and React would call it
      return
    }
    const shut = card.closest('details')
    if (shut) shut.open = true
    card.scrollIntoView({ block: 'center' })
    card.tabIndex = -1
    card.focus({ preventScroll: true })
    card.classList.add('just-found')
    const t = setTimeout(() => card.classList.remove('just-found'), 2500)
    return () => clearTimeout(t)
  }, [find])

  useEffect(() => {
    if (phase.name !== 'open' || !link || PLACE.kind !== 'board') return
    let current = true
    // Offline, or refused: the invite row stays hidden.
    boardInfo(link).then((b) => current && setCanInvite(b.canInvite), () => {})
    return () => {
      current = false
    }
  }, [phase.name, link])

  /** A new board with its own address: its one-time start code makes this browser its first device. */
  async function startBoard() {
    const code = startStore.get()
    if (PLACE.kind !== 'board' || linkStore.get() || !code) return
    try {
      const { token, deviceId } = await setupFirstDevice(SERVER, code, 'Website')
      const l = { base: SERVER, token, deviceId }
      linkStore.set(l)
      setLink(l)
      startStore.done()
    } catch (e) {
      if (e instanceof ApiError && (e.status === 403 || e.status === 409)) throw new PlainError('This board was already started, or its invite has run out. Ask for a new invite.')
      if (e instanceof ApiError && e.status === 429) throw new PlainError('Too many tries. Wait a minute, then try again.')
      throw new PlainError('The server could not be reached. Nothing was saved; try again.')
    }
  }

  async function create(password: string) {
    await paint()
    await startBoard()
    const { header, code } = createVault(password)
    headerStore.set(header)
    // Option C: the locked header copy goes up with the first sync.
    if (store.current) {
      await store.current.add(headerBackup(code, header))
      localStorage.setItem(BACKUP_KEY, '1')
      setBackupMade(true)
    }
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

  /** Makes the recovery backup later, with the code typed again. */
  async function makeBackup(code: string) {
    const header = headerStore.get()
    if (!header || !store.current) throw new Error('the board is locked')
    let rec
    try {
      rec = headerBackup(code, header)
    } catch {
      throw new Error('That recovery code does not open this board.')
    }
    try {
      await store.current.add(rec)
    } catch {
      // Already made (the same place and version): nothing to add.
    }
    localStorage.setItem(BACKUP_KEY, '1')
    setBackupMade(true)
    clearTimeout(soon.current)
    soon.current = setTimeout(() => void runSync(), SYNC_AFTER_WRITE_MS)
  }

  /** A new browser: pair with the server, find the locked header copy, open it with the recovery code. */
  async function restore(pairCode: string, code: string) {
    if (!SERVER) throw new Error('This page has no server set.')
    if (!store.current) throw new Error('This browser could not open its storage.')
    let id: string
    try {
      id = headerBackupId(code)
    } catch {
      throw new Error('That recovery code is not right. Check it against the paper.')
    }
    let login
    try {
      login = await completePairing(SERVER, pairCode, 'Restored browser')
    } catch {
      throw new Error('That pairing code did not work. Make a new one on the linked browser.')
    }
    const link: ServerLink = { base: SERVER, token: login.token, deviceId: login.deviceId }
    linkStore.set(link)
    setLink(link)
    const api = httpApi(link.base, link.token)
    let backup: Uint8Array | null = null
    for (let after = 0; ; ) {
      const page = await api.pull(after, 1000)
      for (const r of page.records) {
        await store.current.addPulled({ id: r.id, version: r.version, envelope: r.envelope })
        if (r.id === id && r.version === 1) backup = r.envelope
      }
      if (page.next > after) await store.current.setCursor(page.next)
      if (!page.records.length || (page.records.length < 1000 && !page.more)) break
      after = page.next
    }
    if (!backup) throw new Error('No recovery backup was found on the server for that code.')
    let header: Uint8Array
    try {
      header = openHeaderBackup(code, backup)
    } catch {
      throw new Error('That recovery code does not open the backup.')
    }
    headerStore.set(header)
    localStorage.setItem(BACKUP_KEY, '1')
    setBackupMade(true)
    await recover(code)
  }

  /** On this linked browser: a one-time code for another browser. */
  async function pair() {
    const link = linkStore.get()
    if (!link) throw new Error('This browser is not linked to the server.')
    const res = await startPairing(link)
    const header = headerStore.get()
    return { ...res, qr: header ? pairingQrText(link.base, res.code, header) : undefined }
  }

  /** A link that lets one other person make a board of their own. */
  async function invite() {
    const link = linkStore.get()
    if (!link) throw new Error('This browser is not linked to the server.')
    try {
      const { code, days } = await makeInvite(link)
      return { url: inviteUrl(location, ROOT, code), days }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) throw new Error('Too many unused invites. Wait until some are used or run out.')
      throw new Error('No invite was made. Try again.')
    }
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
  /** Throws when this password does not open this board. */
  async function checkPassword(current: string) {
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
    return { v, header }
  }

  async function changeSecurity(action: SecurityAction, current: string, next: string) {
    const { v, header } = await checkPassword(current)
    headerStore.set(action === 'password' ? v.changePassword(header, next) : v.setDecoy(header, next))
  }

  /** Seals and stores any record (a new one, or a new version of one), then syncs shortly. */
  async function save(r: BoardRecord) {
    const v = vault.current
    if (!v || !store.current) throw new Error('the board is locked')
    const free = await withFreeVersion(store.current, r)
    await store.current.add(v.seal(free))
    setRecords((xs) => [...xs, free])
    clearTimeout(soon.current)
    soon.current = setTimeout(() => void runSync(), SYNC_AFTER_WRITE_MS)
  }

  /** A bill or statement: its pieces first, then the record that describes it, then a sync. */
  async function storeFile(meta: FileMeta, chunks: FileChunk[], progress: (pct: number) => void) {
    const v = vault.current
    if (!v || !store.current) throw new Error('the board is locked')
    for (let i = 0; i < chunks.length; i++) {
      await store.current.add(v.seal(chunks[i]))
      progress(Math.round(((i + 1) / (chunks.length + 1)) * 100))
    }
    await store.current.add(v.seal(meta))
    setRecords((xs) => [...xs, ...chunks, meta])
    clearTimeout(soon.current)
    soon.current = setTimeout(() => void runSync(), SYNC_AFTER_WRITE_MS)
  }

  /** Private things (D11): hidden on this device until the password is typed. */
  const [privateHidden, setPrivateHidden] = useState(() => keptPrivate.hidden())
  const seeable = useMemo(() => (privateHidden ? withoutPrivate(records) : { shown: records, hidden: 0 }), [records, privateHidden])
  const allRecords = records
  const allTasks = useMemo(() => records.filter(isEntry).filter((e) => e.kind === 'task'), [records])
  const hidePrivate = (hidden: boolean) => {
    keptPrivate.set(hidden)
    setPrivateHidden(hidden)
    setFly(null)
  }

  const loadFile = useCallback((m: FileMeta) => assemble(m, records.filter(isType<FileChunk>('fileChunk')).filter((c) => c.fileId === m.id)), [records])

  async function add(fields: NewEntry) {
    // A new budget would take the place of the hidden one, unseen.
    if (privateHidden && fields.kind === 'budget') return setFly('private')
    await save(newEntry(fields, new Date(), crypto.randomUUID()))
  }

  const profile = currentProfile(records.filter(isType<ProfileRecord>('profile')))

  // The look: the device setting (the default: Light, or Black on a dark device) or one chosen look.
  // A preview from the Look dialog shows until it is saved or cancelled.
  const [previewTheme, setPreviewTheme] = useState<Theme | null>(null)
  const shownTheme = previewTheme ?? profile.theme
  /** The accent and background of this device, or those being tried in the Look dialog. */
  const [colours, setColours] = useState(() => keptColours.get())
  const [printing, setPrinting] = useState(false)
  useEffect(() => {
    // Paper is white, so a print is always drawn in Light.
    const on = () => flushSync(() => setPrinting(true)), off = () => setPrinting(false)
    window.addEventListener('beforeprint', on)
    window.addEventListener('afterprint', off)
    return () => { window.removeEventListener('beforeprint', on); window.removeEventListener('afterprint', off) }
  }, [])
  useLayoutEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => {
      const look = lookOf(printing ? 'light' : shownTheme, media?.matches ?? false)
      root.dataset.theme = look.palette
      root.dataset.mode = look.dark ? 'dark' : 'light'
      for (const [name, value] of Object.entries(coloursOver(colours, look.dark))) root.style.setProperty(name, value)
      if (colours.accent === 'look') delete root.dataset.accent
      else root.dataset.accent = colours.accent
    }
    apply()
    if (printing || shownTheme !== 'system' || !media) return
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [shownTheme, colours, printing])

  // How big it is drawn: from the window, or as picked in Profile for this device.
  const [screen, setScreen] = useState(() => screenSize.get())
  useEffect(() => {
    const apply = () => { document.documentElement.dataset.screen = drawnFor(screen, window.innerWidth) }
    apply()
    window.addEventListener('resize', apply)
    return () => window.removeEventListener('resize', apply)
  }, [screen])

  async function saveProfile(patch: Partial<Pick<ProfileRecord, 'name' | 'theme' | 'hideNames'>>) {
    await save(updateProfile(profile, patch, new Date()))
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
      // At a board's own address only its first browser can create it; any other one brings it here.
      return <Setup onCreate={PLACE.kind !== 'board' || link || startStore.get() ? create : undefined} onRestore={SERVER && !startStore.get() ? restore : undefined} />
    case 'code':
      return <RecoveryCode code={phase.code} onDone={() => setPhase({ name: 'locked' })} />
    case 'locked':
      return <Unlock onUnlock={unlock} onRecover={recover} />
    case 'newPassword':
      return <NewPassword onSave={setNewPassword} />
    case 'open': {
      // Every screen below reads this; what is saved and synced is always the whole board.
      const records = seeable.shown
      const showPrivate = () => setFly('private')
      const locked = privateHidden && PRIVATE_PAGES.has(view)
      const reviews = records.filter(isType<Review>('review'))
      const bylaws = records.filter(isType<Bylaw>('bylaw'))
      const pending = records.filter(isType<PendingItem>('pending'))
      const board: BoardData = {
        people: records.filter(isType<Person>('person')),
        contacts: records.filter(isType<Contact>('contact')),
        projects: records.filter(isType<Project>('project')),
        decisions: records.filter(isType<Decision>('decision')),
        reviews,
        health: currentLogs(records.filter(isType<HealthLog>('health'))),
        healthTargets: records.filter(isType<HealthTarget>('healthTarget')),
        pending,
      }
      const topData = { ...board, entries: records.filter(isEntry), limits: records.filter(isType<Limit>('limit')), pending }
      const inbox = records.filter(isType<InboxItem>('inbox'))
      // Without the hidden records these pages would only say that nothing was done.
      const needs = needsYou(board, now).filter((n) => !(privateHidden && PRIVATE_PAGES.has(n.view)))
      const news = seen ? catchUp(records, seen.since, seen.opened, now) : []
      const unread = news.filter((n) => !seen?.read.has(n.key)).length
      const postpone = (key: string, days: number) => {
        const next = putOff(later, key, days, now)
        keptLater.set(next)
        setLater(next)
      }
      const count = (v: View) => needs.filter((n) => n.view === v).length
      const due = eveningDue(allRecords.filter(isType<Review>('review')), now)
      const since = allRecords.reduce<string | null>((min, r) => (!min || r.created < min ? r.created : min), null)
      const bills = filesOf(records.filter(isType<FileMeta>('file')), 'bill')
      const papers = { files: bills, onShow: setViewing, onAdd: (recordId: string) => setUpload({ mode: 'bill', recordId }) }
      const statements = filesOf(records.filter(isType<FileMeta>('file')), 'statement')
      const spendsNewestFirst = latestVersions(records.filter(isEntry)).filter((e) => e.kind === 'spend').sort((a, b) => b.created.localeCompare(a.created))
      const linked: SyncStatus = link ? sync : { state: 'off' }
      const distinct = new Set(allRecords.filter((r) => !('type' in r) || r.type !== 'fileChunk').map((r) => ('type' in r ? r.type : 'entry') + ':' + r.id)).size
      // Any other way to a screen ends a quick "Add a spend", so Today opens as usual next time.
      const goTo = (v: View) => {
        setView(v)
        setFind(null)
        setAbout('')
        setQuickSpend(0)
        setJump(null)
      }
      const goToRecord = (d: BoardDoc) => {
        setSearching(null)
        goTo(d.tab as View)
        setFind({ ...d }) // a new object, so the same record can be opened twice
      }
      const openIt = (g: { tab: string; card: string }) => goToRecord({ id: g.card, type: '', title: '', text: '', at: '', when: '', rows: [], open: true, ...g })
      return (
        <Shell
          view={view}
          onView={goTo}
          now={now}
          sync={linked}
          syncNote={link ? syncNote : ''}
          clashNote={clash}
          onClashSeen={() => setClash('')}
          onSync={() => void runSync()}
          onConnect={connect}
          onLock={lock}
          name={profile.name}
          badges={{ home: needs.filter((n) => !isLater(later, n.key, now)).length, reviews: due ? 'Due' : '', decisions: count('decisions'), projects: count('projects'), people: count('people'), pending: openPending(pending).filter((p) => isLate(p, now)).length, inbox: inboxList(inbox, 'new').length }}
          onQuick={(a) => {
            if (a === 'bills') return setUpload({ mode: 'bill' })
            if (a === 'ask') return setAsking(true)
            if (a === 'private') return privateHidden ? showPrivate() : hidePrivate(true)
            if (a !== 'spend') return setFly(a)
            setQuickKind('spend')
            setView('home')
            setQuickSpend((n) => n + 1)
          }}
          onSearch={() => setSearching('')}
          privateHidden={privateHidden}
        >
          {privateHidden && <PrivateBar count={seeable.hidden} onShow={showPrivate} />}
          {fly === 'private' && <ShowPrivateDialog check={async (p) => { await checkPassword(p) }} onShown={() => hidePrivate(false)} onClose={() => setFly(null)} />}
          {locked && <PrivatePage name={view === 'people' ? 'People' : view === 'health' ? 'Health' : 'Reviews'} onShow={showPrivate} />}
          <TabSearch key={view} tab={locked || view === 'home' || view === 'reports' || view === 'profile' ? undefined : view} records={records} now={now} onGo={goToRecord} onEverywhere={setSearching}>
          {!locked && <OnTop key={view} rows={onTop(view, topData, now)} onGo={openIt} />}
          {view !== 'home' && !locked && <div className="nums-wrap"><Numbers key={view} rows={numbersFor(view, topData, now)} /></div>}
          {view === 'home' && <AllTasks value={allTasks}><Home start={<StartButtons onGo={(to) => goTo(to)} steps={setupSteps({ backup: backupMade, linked: link !== null, budget: allRecords.some((r) => isEntry(r) && r.kind === 'budget'), person: allRecords.some(isType<Person>('person')), spend: allRecords.some((r) => isEntry(r) && r.kind === 'spend') })} />} stickies={records.filter(isType<Sticky>('sticky'))} onSticky={save} quickKind={quickKind} catchUp={seen && unread > 0 && <CatchUpCard count={unread} since={seen.since} now={now} onOpen={() => setFly('news')} />} later={later} onLater={postpone} numbers={<Numbers rows={numbersFor('home', topData, now)} />} entries={records.filter(isEntry)} onSave={save} limits={records.filter(isType<Limit>('limit'))} board={board} bylaws={bylaws} name={profile.name} privateHidden={privateHidden} reviewsHeld={allRecords.filter(isType<Review>('review'))} reviewDue={due} onReview={() => setView('reviews')} onGo={goTo} onOpen={(tab, card) => openIt({ tab, card })} quickSpend={quickSpend} onAsk={() => setAsking(true)} now={now} onAdd={add} /></AllTasks>}
          {view === 'profile' && (
            <Profile
              profile={profile}
              since={since}
              stats={{ records: distinct, reviews: latest(reviews).filter((r) => r.status === 'done').length, bylaws: inForce(bylaws).length }}
              sync={linked}
              onSave={saveProfile}
              onSecurity={changeSecurity}
              onLock={lock}
              lockAfter={lockAfter}
              onLockAfter={(m) => { lockMinutes.set(m); setLockAfter(m) }}
              onPreviewTheme={setPreviewTheme}
              onScreen={setScreen}
              privateHidden={privateHidden}
              onPrivate={() => (privateHidden ? showPrivate() : hidePrivate(true))}
              onColours={(c) => setColours(c ?? keptColours.get())}
              backupMade={backupMade}
              onBackup={makeBackup}
              onPair={link ? pair : undefined}
              onInvite={link && canInvite ? invite : undefined}
            />
          )}
          {view === 'reviews' && !locked && (
            <Reviews
              reviews={reviews}
              data={{
                entries: records.filter(isEntry),
                limits: records.filter(isType<Limit>('limit')),
                decisions: records.filter(isType<Decision>('decision')),
                projects: records.filter(isType<Project>('project')),
                people: records.filter(isType<Person>('person')),
                contacts: records.filter(isType<Contact>('contact')),
                health: currentLogs(records.filter(isType<HealthLog>('health'))),
                healthTargets: records.filter(isType<HealthTarget>('healthTarget')),
              }}
              weekly={{
                entries: records.filter(isEntry),
                limits: records.filter(isType<Limit>('limit')),
                people: records.filter(isType<Person>('person')),
                health: records.filter(isType<HealthLog>('health')),
                healthTargets: records.filter(isType<HealthTarget>('healthTarget')),
                meals: records.filter(isType<Meal>('meal')),
                habits: records.filter(isType<Habit>('habit')),
                ticks: records.filter(isType<HabitTick>('habitTick')),
                usage: records.filter(isType<Usage>('usage')),
                usageLimits: records.filter(isType<UsageLimit>('usageLimit')),
                inbox,
              }}
              todo={[...onTop('pending', topData, now), ...onTop('decisions', topData, now), ...onTop('projects', topData, now)]}
              onOpen={openIt}
              now={now}
              onSave={save}
              onAdd={add}
              onGo={setView}
            />
          )}
          {view === 'money' && <Money find={find} people={latest(records.filter(isType<Person>('person')))} entries={records.filter(isEntry)} limits={records.filter(isType<Limit>('limit'))} now={now} onSave={save} bills={bills.filter((b) => !b.pendingId && !b.recordId)} statements={statements} onUpload={(mode, spendId) => (privateHidden && mode === 'statement' ? showPrivate() : setUpload({ mode, spendId }))} onShow={setViewing} load={loadFile} />}
          {view === 'pending' && <Pending items={pending} entries={records.filter(isEntry)} people={latestPeople(records)} decisions={records.filter(isType<Decision>('decision'))} files={bills} find={find} now={now} onSave={save} onTasks={() => goTo('tasks')} onShow={setViewing} onAddProof={(id) => setUpload({ mode: 'bill', pendingId: id })} />}
          {view === 'tasks' && <AllTasks value={allTasks}><Tasks papers={papers} labels={records.filter(isType<LabelBook>('labels'))} entries={records.filter(isEntry)} projects={latest(records.filter(isType<Project>('project')))} find={find} now={now} onSave={save} onAdd={add} /></AllTasks>}
          {view === 'projects' && <AllTasks value={allTasks}><Projects papers={papers} labels={records.filter(isType<LabelBook>('labels'))} inbox={inbox} projects={records.filter(isType<Project>('project'))} entries={records.filter(isEntry)} find={find} now={now} onSave={save} onAdd={add} /></AllTasks>}
          {view === 'people' && !locked && <People people={records.filter(isType<Person>('person'))} entries={records.filter(isEntry)} contacts={records.filter(isType<Contact>('contact'))} decisions={records.filter(isType<Decision>('decision'))} pending={pending} find={find} now={now} onSave={save} onPending={(id) => openIt({ tab: 'pending', card: id })} onDecide={(id) => { goTo('decisions'); setAbout(id) }} />}
          {view === 'health' && !locked && <Health logs={records.filter(isType<HealthLog>('health'))} targets={records.filter(isType<HealthTarget>('healthTarget'))} now={now} onSave={save} find={find} onStore={storeFile} onShow={setViewing} usage={{ usage: records.filter(isType<Usage>('usage')), limits: records.filter(isType<UsageLimit>('usageLimit')) }} life={{
            habits: records.filter(isType<Habit>('habit')),
            ticks: records.filter(isType<HabitTick>('habitTick')),
            portions: records.filter(isType<Portion>('portion')),
            meals: records.filter(isType<Meal>('meal')),
            groceries: records.filter(isType<Grocery>('grocery')),
            plans: records.filter(isType<MealPlan>('mealPlan')),
            planner: currentPlanner(records.filter(isType<Planner>('planner'))),
            entries: records.filter(isEntry),
            limits: records.filter(isType<Limit>('limit')),
            photos: filesOf(records.filter(isType<FileMeta>('file')), 'photo'),
          }} />}
          {view === 'inbox' && <Inbox items={inbox} projects={latest(records.filter(isType<Project>('project'))).filter(projectOpen)} now={now} onSave={save} findId={find?.tab === 'inbox' ? find.id : undefined} />}
          {view === 'decisions' && <Decisions start={jump?.to === 'new-decision-title' ? jump : null} papers={papers} about={about} decisions={records.filter(isType<Decision>('decision'))} points={records.filter(isType<Point>('point'))} people={latestPeople(records)} find={find} inEveningReview={inReview(reviews, 'evening', now)} now={now} onSave={save} />}
          {view === 'bylaws' && <Bylaws bylaws={records.filter(isType<Bylaw>('bylaw'))} decisions={records.filter(isType<Decision>('decision'))} inMonthlyReview={inReview(reviews, 'monthly', now)} now={now} onSave={save} />}
          {view === 'reports' && <Reports preset={preset} records={records} now={now} hideNamesDefault={profile.hideNames} onGo={goTo} onOpen={(tab, card) => openIt({ tab, card })} />}
          </TabSearch>
          {searching !== null && <SearchDialog records={records} now={now} start={searching} onGo={goToRecord} onClose={() => setSearching(null)} />}
          {fly === 'notices' && <Notices needs={needs} later={later} now={now} onLater={postpone} onClose={() => setFly(null)} onOpen={(n) => { setFly(null); if (n.card) openIt({ tab: n.view, card: n.card }); else goTo(n.view) }} />}
          {fly === 'add' && (
            <QuickAdd
              onClose={() => setFly(null)}
              onPick={(k) => {
                setFly(null)
                if (k === 'spend' || k === 'received' || k === 'task' || k === 'schedule' || k === 'note') {
                  setQuickKind(k)
                  setView('home')
                  return setQuickSpend((n) => n + 1)
                }
                goTo(k === 'decision' ? 'decisions' : k === 'health' || k === 'pending' ? k : 'people')
                if (k === 'person') setJump({ to: 'new-person-title' })
                if (k === 'decision') setJump({ to: 'new-decision-title' })
                if (k === 'health') setJump({ to: 'log-title' })
              }}
            />
          )}
          {fly === 'news' && seen && (
            <CatchUpList news={news} read={seen.read} since={seen.since} now={now} onClose={() => setFly(null)} onAllRead={() => setSeen({ ...seen, read: new Set(news.map((n) => n.key)) })}
              onOpen={(n) => { setSeen({ ...seen, read: new Set([...seen.read, n.key]) }); setFly(null); if (n.card) openIt({ tab: n.tab, card: n.card }); else goTo(n.tab as View) }} />
          )}
          {fly === 'export' && <ExportFlyout now={now} onClose={() => setFly(null)} onPick={(p) => { setFly(null); setPreset((old) => ({ ...p, n: (old?.n ?? 0) + 1 })); goTo('reports') }} />}
          <UploadDialog
            mode={upload?.mode ?? 'bill'}
            open={!!upload}
            files={upload?.mode === 'statement' ? statements : bills}
            spends={spendsNewestFirst}
            linkTo={upload?.spendId}
            pendingId={upload?.pendingId}
            recordId={upload?.recordId}
            now={now}
            onStore={storeFile}
            onShow={setViewing}
            onClose={() => setUpload(null)}
          />
          <FileViewer meta={viewing} load={loadFile} onClose={() => setViewing(null)} />
          <AskDialog open={asking} data={{ ...board, entries: records.filter(isEntry), limits: records.filter(isType<Limit>('limit')) }} now={now} onAdopt={save} onClose={() => setAsking(false)} />
        </Shell>
      )
    }
  }
}
