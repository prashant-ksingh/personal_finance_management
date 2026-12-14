import { useState, type ReactNode } from 'react'
import { ConnectDialog, SyncButton, type SyncStatus } from './Connect'

export const VIEWS = ['home', 'reviews', 'money', 'projects', 'people', 'health', 'decisions', 'bylaws', 'reports'] as const
export type View = (typeof VIEWS)[number]
const LABEL: Record<View, string> = { home: 'Today', reviews: 'Reviews', money: 'Money', projects: 'Projects', people: 'People', health: 'Health', decisions: 'Decisions', bylaws: 'Bylaws', reports: 'Reports' }

interface Props {
  view: View
  onView: (v: View) => void
  now: Date
  sync: SyncStatus
  onSync: () => void
  onConnect: (setupToken: string, name: string) => Promise<void>
  onLock: () => void
  children: ReactNode
}

/** The frame around every section of an open board: top bar, section tabs, server link. */
export function Shell({ view, onView, now, sync, onSync, onConnect, onLock, children }: Props) {
  const [connecting, setConnecting] = useState(false)
  const dateLabel = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">PRFC</span>
        <span className="date muted">{dateLabel}</span>
        <SyncButton status={sync} onClick={sync.state === 'off' ? () => setConnecting(true) : onSync} />
        <button className="ghost" onClick={onLock}>Lock</button>
      </header>
      <nav className="tabs" aria-label="Sections">
        {VIEWS.map((v) => (
          <button key={v} className={v === view ? 'tab active' : 'tab'} aria-current={v === view ? 'page' : undefined} onClick={() => onView(v)}>
            {LABEL[v]}
          </button>
        ))}
      </nav>
      <ConnectDialog open={connecting} onClose={() => setConnecting(false)} onConnect={onConnect} />
      {children}
    </div>
  )
}
