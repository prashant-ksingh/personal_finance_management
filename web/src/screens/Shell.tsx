import { useEffect, useState, type ReactNode } from 'react'
import { Slide } from './Slide'
import { ConnectDialog, SyncButton, type SyncStatus } from './Connect'
import { initials } from '../profile'
import { LABEL } from '../view-labels'
import { Glass } from './Search'

export const VIEWS = ['home', 'tasks', 'inbox', 'reviews', 'money', 'pending', 'projects', 'people', 'health', 'decisions', 'bylaws', 'reports'] as const
export type Section = (typeof VIEWS)[number]
/** The sections, plus the profile page (opened from the avatar, not a tab). */
export type View = Section | 'profile'
const ICON: Record<Section, string> = { home: '⌂', tasks: '☑', inbox: '✉', reviews: '◷', money: '₹', pending: '⧗', projects: '▤', people: '☺', health: '♥', decisions: '§', bylaws: '✎', reports: '▦' }

/** Counts shown beside the left-menu items. */
export interface Badges {
  home: number
  reviews: string
  decisions: number
  projects: number
  people: number
  /** Past their day: money owed and promises. */
  pending: number
  /** New in the Inbox. */
  inbox: number
}

export type QuickAction = 'spend' | 'bills' | 'ask' | 'notices' | 'export' | 'add' | 'private'

interface Props {
  view: View
  onView: (v: View) => void
  now: Date
  sync: SyncStatus
  syncNote: string
  clashNote: string
  onClashSeen: () => void
  onSync: () => void
  onConnect: (setupToken: string, name: string) => Promise<void>
  onLock: () => void
  name: string
  badges: Badges
  onQuick: (a: QuickAction) => void
  privateHidden?: boolean
  onSearch: () => void
  children: ReactNode
}

const FOLD_KEY = 'prfc.menu.folded'

/** The frame around every section of an open board: left menu, top bar, section tabs, server link. */
export function Shell({ view, onView, now, sync, syncNote, clashNote, onClashSeen, onSync, onConnect, onLock, name, badges, onQuick, onSearch, privateHidden = false, children }: Props) {
  const [connecting, setConnecting] = useState(false)
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD_KEY) === '1')
  const [drawer, setDrawer] = useState(false)
  const dateLabel = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })

  useEffect(() => {
    if (!drawer) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setDrawer(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [drawer])

  function fold() {
    localStorage.setItem(FOLD_KEY, folded ? '0' : '1')
    setFolded(!folded)
  }
  const go = (v: View) => {
    setDrawer(false)
    onView(v)
  }

  const item = (v: View, icon: string, label: string, badge?: string | number) => (
    <button key={label} className="s-item" aria-current={v === view ? 'page' : undefined} title={label} onClick={() => go(v)}>
      <span className="ic" aria-hidden="true">{icon}</span>
      <span className="lbl">{label}</span>
      {badge ? <span className="badge">{badge}</span> : null}
    </button>
  )

  return (
    <div className={folded ? 'app with-side folded' : 'app with-side'}>
      <nav className={drawer ? 'side open' : 'side'} aria-label="Main menu">
        <Slide at={view} />
        <div className="s-head">
          <span className="brand s-brand">PRFC</span>
          <button className="iconbtn fold-btn" onClick={fold} aria-label={folded ? 'Open the menu' : 'Fold the menu'} aria-expanded={!folded}>
            {folded ? '»' : '«'}
          </button>
          <button className="iconbtn close-btn" onClick={() => setDrawer(false)} aria-label="Close the menu">✕</button>
        </div>
        <div className="s-group">Important</div>
        {item('home', ICON.home, 'Today')}
        <button className="s-item" title="Notifications" onClick={() => { setDrawer(false); onQuick('notices') }}>
          <span className="ic" aria-hidden="true">🔔</span>
          <span className="lbl">Notifications</span>
          {badges.home ? <span className="badge">{badges.home}</span> : null}
        </button>
        {item('reviews', ICON.reviews, 'Evening review', badges.reviews)}
        {item('money', ICON.money, 'Finance')}
        {item('pending', ICON.pending, 'Pending', badges.pending)}
        {item('decisions', ICON.decisions, 'Decisions', badges.decisions)}
        <div className="s-group">Quick actions</div>
        <button className="s-item" title="Quick add (N)" aria-keyshortcuts="N" onClick={() => { setDrawer(false); onQuick('add') }}>
          <span className="ic" aria-hidden="true">＋</span>
          <span className="lbl">Quick add</span>
        </button>
        <button className="s-item" title="Add a spend" onClick={() => { setDrawer(false); onQuick('spend') }}>
          <span className="ic" aria-hidden="true">₹</span>
          <span className="lbl">Add a spend</span>
        </button>
        <button className="s-item" title="Upload bills" onClick={() => { setDrawer(false); onQuick('bills') }}>
          <span className="ic" aria-hidden="true">⇪</span>
          <span className="lbl">Upload bills</span>
        </button>
        <button className="s-item" title="Ask the board" onClick={() => { setDrawer(false); onQuick('ask') }}>
          <span className="ic" aria-hidden="true">?</span>
          <span className="lbl">Ask the board</span>
        </button>
        <button className="s-item" title="Export (locked file)" onClick={() => { setDrawer(false); onQuick('export') }}>
          <span className="ic" aria-hidden="true">⇩</span>
          <span className="lbl">Export (locked file)</span>
        </button>
        <button className="s-item" title={privateHidden ? 'Show private things' : 'Hide private things'} onClick={() => { setDrawer(false); onQuick('private') }}>
          <span className="ic" aria-hidden="true">{privateHidden ? '◉' : '◌'}</span>
          <span className="lbl">{privateHidden ? 'Show private things' : 'Hide private things'}</span>
        </button>
        <div className="s-group">Watch</div>
        {item('inbox', ICON.inbox, 'Inbox', badges.inbox)}
        {item('projects', ICON.projects, 'Projects', badges.projects)}
        {item('people', ICON.people, 'People', badges.people)}
        <div className="s-foot">
          <button className="me" aria-current={view === 'profile' ? 'page' : undefined} title="Profile and settings" onClick={() => go('profile')}>
            <span className="av" aria-hidden="true">{initials(name)}</span>
            <span className="lbl"><b>{name || 'Your profile'}</b><small>Profile and settings</small></span>
          </button>
          <button className="s-item" title="Lock the board" onClick={onLock}>
            <span className="ic" aria-hidden="true">🔒</span>
            <span className="lbl">Lock the board</span>
          </button>
        </div>
      </nav>
      {drawer && <div className="side-scrim" onClick={() => setDrawer(false)} />}

      <div className="main-col">
        <header className="topbar">
          <button className="iconbtn hamb" onClick={() => setDrawer(true)} aria-label="Open the menu" aria-expanded={drawer}>☰</button>
          <span className="brand">PRFC</span>
          <span className="date muted">{dateLabel}</span>
          <button className="ghost find" onClick={onSearch} aria-keyshortcuts="Control+K Meta+K"><Glass />Search<kbd aria-hidden="true">Ctrl K</kbd></button>
          <SyncButton status={sync} onClick={sync.state === 'off' ? () => setConnecting(true) : onSync} />
          <button className="ghost" onClick={onLock}>Lock</button>
          <button className="av av-btn" onClick={() => go('profile')} aria-label="Your profile" aria-current={view === 'profile' ? 'page' : undefined}>
            {initials(name)}
          </button>
        </header>
        <nav className="tabs" aria-label="Sections">
          <Slide at={view} />
          {VIEWS.map((v) => (
            <button key={v} className={v === view ? 'tab active' : 'tab'} aria-current={v === view ? 'page' : undefined} onClick={() => go(v)}>
              {LABEL[v]}
            </button>
          ))}
        </nav>
        {syncNote && <p className="sync-note" role="status">{syncNote}</p>}
        {clashNote && (
          <div className="sync-note clash" role="status">
            <span>{clashNote}</span>
            <button className="ghost" onClick={onClashSeen}>OK</button>
          </div>
        )}
        <ConnectDialog open={connecting} onClose={() => setConnecting(false)} onConnect={onConnect} />
        {children}
      </div>
    </div>
  )
}
