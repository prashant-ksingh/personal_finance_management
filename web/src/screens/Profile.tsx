import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { initials, type Profile as ProfileRecord, type Theme } from '../profile'
import { LOCK_CHOICES, lockChoiceLabel, type LockChoice } from '../lock'
import { SecurityCard, type SecurityAction } from './Security'
import type { SyncStatus } from './Connect'
import { LOOK_LABEL } from '../looks'
import { pickOf } from '../profile'
import type { Screen } from '../screen-size'
import type { Colours } from '../colours'
import { LookDialog } from './Look'
import { TourDialog } from './Tour'
import { ScreenSizeRow } from './ScreenSize'

interface Props {
  profile: ProfileRecord
  /** The earliest record on the board (ISO), for "since". */
  since: string | null
  stats: { records: number; reviews: number; bylaws: number }
  sync: SyncStatus
  onSave: (patch: Partial<Pick<ProfileRecord, 'name' | 'theme' | 'hideNames'>>) => Promise<void>
  onSecurity: (action: SecurityAction, current: string, next: string) => Promise<void>
  onLock: () => void
  /** Minutes without use before this device locks the board; null = never. */
  lockAfter: LockChoice
  onLockAfter: (m: LockChoice) => void
  /** Shows a look before it is saved; null takes the preview away. */
  onPreviewTheme?: (t: Theme | null) => void
  onScreen?: (s: Screen) => void
  onColours?: (c: Colours | null) => void
  privateHidden?: boolean
  onPrivate?: () => void
  /** Whether this browser made the recovery backup (option C). */
  backupMade?: boolean
  onBackup?: (code: string) => Promise<void>
  /** Only when this browser is linked to the server. `qr` is what the phone scans. */
  onPair?: () => Promise<{ code: string; seconds: number; qr?: string }>
  /** Only for a board that may invite others. */
  onInvite?: () => Promise<{ url: string; days: number }>
}


function Row({ icon, title, sub, children }: { icon: string; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <li className="srow">
      <span className="sic" aria-hidden="true">{icon}</span>
      <span className="stx"><b>{title}</b>{sub && <span>{sub}</span>}</span>
      {children && <span className="sright">{children}</span>}
    </li>
  )
}

/** The owner's profile, laid out like other apps: a header with photo and name, then grouped settings. */
export function Profile({ profile, since, stats, sync, onSave, onSecurity, onLock, lockAfter, onLockAfter, onPreviewTheme = () => {}, onScreen = () => {}, onColours, privateHidden = false, onPrivate, backupMade = false, onBackup, onPair, onInvite }: Props) {
  const [code, setCode] = useState('')
  const [pairing, setPairing] = useState<{ code: string; seconds: number; qr?: string } | null>(null)
  const [qrImg, setQrImg] = useState('')
  const [invite, setInvite] = useState<{ url: string; days: number } | null>(null)
  const [name, setName] = useState(profile.name)
  const [lookOpen, setLookOpen] = useState(false)
  const [touring, setTouring] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  const sinceLabel = since ? new Date(since).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'today'

  useEffect(() => {
    let live = true
    if (pairing?.qr) QRCode.toDataURL(pairing.qr, { margin: 1, width: 220, errorCorrectionLevel: 'M' }).then((u) => { if (live) setQrImg(u) }, () => {})
    return () => { live = false }
  }, [pairing])

  async function save(patch: Parameters<Props['onSave']>[0], done: string) {
    setError('')
    try {
      await onSave(patch)
      setNotice(done)
    } catch (e) {
      setNotice('')
      setError(e instanceof Error ? e.message : 'It was not saved. Try again.')
    }
  }

  function submitName(e: FormEvent) {
    e.preventDefault()
    void save({ name }, 'Name saved.')
  }

  return (
    <main className="page profile">
      <section className="pcover" aria-label="You">
        <div className="pband" />
        <div className="pmain">
          <span className="av av-xl" aria-hidden="true">{initials(profile.name)}</span>
          <div className="pname"><b>{profile.name || 'Your name'}</b><span>Member since {sinceLabel}</span></div>
          <button className="ghost" onClick={() => { nameRef.current?.focus(); nameRef.current?.scrollIntoView({ block: 'center' }) }}>Edit profile</button>
        </div>
        <div className="pstats">
          <div><b>{stats.records}</b><span>Records</span></div>
          <div><b>{stats.reviews}</b><span>Reviews held</span></div>
          <div><b>{stats.bylaws}</b><span>Bylaws</span></div>
        </div>
      </section>
      {notice && <p role="status" className="notice-line">{notice}</p>}
      {error && <p role="alert" className="error">{error}</p>}

      <div className="sgroups">
        <section aria-labelledby="acc-title">
          <h2 className="sgh" id="acc-title">Account</h2>
          <div className="scard">
            <form className="srow sform" onSubmit={submitName} noValidate>
              <span className="sic" aria-hidden="true">👤</span>
              <label className="stx">Name on the board
                <input ref={nameRef} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
              </label>
              <button className="primary">Save name</button>
            </form>
            <ul className="slist">
              <Row icon="✉️" title="Email" sub="For getting back in if every device is lost. Comes with account recovery."><span className="tag-pill grey">Not set up</span></Row>
              <Row icon="📱" title="Mobile" sub="A one-time code by SMS when getting back in. Comes with account recovery."><span className="tag-pill grey">Not set up</span></Row>
            </ul>
          </div>
        </section>

        <section aria-labelledby="sec-title">
          <h2 className="sgh" id="sec-title">Security</h2>
          <div className="scard">
            <ul className="slist">
              <li className="srow">
                <span className="sic" aria-hidden="true">⏱️</span>
                <label className="stx">Lock this device after
                  <select value={lockAfter === null ? 'never' : String(lockAfter)} onChange={(e) => onLockAfter(e.target.value === 'never' ? null : (Number(e.target.value) as LockChoice))}>
                    {LOCK_CHOICES.map((m) => <option key={String(m)} value={m === null ? 'never' : String(m)}>{lockChoiceLabel(m)}</option>)}
                  </select>
                  <span className="muted">{lockAfter === null
                    ? 'The board stays open until you lock it or close the page. Anyone at this computer can read it.'
                    : lockAfter === 0
                      ? 'Locks as soon as you switch to another window or tab, and when the page closes.'
                      : `Locks after ${lockChoiceLabel(lockAfter)} without use. Time spent in other windows counts. Closing the page always locks.`}</span>
                </label>
              </li>
              <Row icon="📄" title="Recovery code" sub="Kept on paper. It opens the board if the password is lost." />
              {onBackup && (
                <Row icon="🛟" title="Recovery backup" sub={backupMade ? 'Made. A new browser can bring the board back with the recovery code and a pairing code.' : 'Not made on this browser yet. Type the recovery code to make it; the server keeps it locked with a key only that code gives.'}>
                  {backupMade ? <span className="tag-pill green">Made</span> : <span className="tag-pill gold">Not made</span>}
                </Row>
              )}
            </ul>
            {onBackup && !backupMade && (
              <form className="inline-form backup-form spad" onSubmit={(e) => {
                e.preventDefault()
                setError('')
                onBackup(code).then(() => { setCode(''); setNotice('Recovery backup made.') }, (err: unknown) => setError(err instanceof Error ? err.message : 'It was not made.'))
              }} noValidate aria-label="Make the recovery backup">
                <label>
                  Recovery code
                  <input value={code} autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
                </label>
                <button className="primary">Make backup</button>
              </form>
            )}
          </div>
          <div className="scard spaced"><SecurityCard onChange={onSecurity} /></div>
        </section>

        <section aria-labelledby="devices-title">
          <h2 className="sgh" id="devices-title">Devices</h2>
          <div className="scard">
            <ul className="slist">
              <Row icon="💻" title={<>This browser <span className="tag-pill blue">This one</span></>} sub={sync.state === 'off' ? 'Not linked to the server yet' : 'Linked to the server; records sync locked'} />
              {onPair && (
                <Row icon="➕" title="Pair a new device" sub={pairing ? `Scan the QR with the phone app, or type the code on a new browser (with your recovery code), within ${Math.round(pairing.seconds / 60)} minutes.` : 'A one-time QR code and number lets another device join.'}>
                  {!pairing && <button className="ghost" onClick={() => onPair().then(setPairing, (err: unknown) => setError(err instanceof Error ? err.message : 'No code was made.'))}>Pair a new device</button>}
                </Row>
              )}
            </ul>
            {pairing && (
              <div className="pairbox">
                {qrImg && <img src={qrImg} width={220} height={220} alt="Pairing QR code for the phone app" />}
                <span className="pair-code" aria-label="Pairing code">{pairing.code}</span>
              </div>
            )}
          </div>
        </section>

        {onInvite && (
          <section aria-labelledby="invite-title">
            <h2 className="sgh" id="invite-title">Invite</h2>
            <div className="scard">
              <ul className="slist">
                <Row icon="✉️" title="Invite someone" sub={invite ? `Send this link to one person. It works once, for ${invite.days} days, and is not shown again.` : 'They get a board of their own, with their own password. You cannot see theirs, and they cannot see yours.'}>
                  <button className="ghost" onClick={() => { setError(''); onInvite().then((i) => { setInvite(i); setNotice('Invite link made.') }, (err: unknown) => setError(err instanceof Error ? err.message : 'No invite was made.')) }}>{invite ? 'Make another' : 'Make an invite link'}</button>
                </Row>
              </ul>
              {invite && (
                <div className="inline-form spad invite-link">
                  <label>
                    Invite link
                    <input readOnly value={invite.url} onFocus={(e) => e.target.select()} />
                  </label>
                  <button className="primary" onClick={() => navigator.clipboard.writeText(invite.url).then(() => setNotice('Link copied.'), () => setError('It could not be copied. Select the link and copy it.'))}>Copy</button>
                </div>
              )}
            </div>
          </section>
        )}

        <section aria-labelledby="display-title">
          <h2 className="sgh" id="display-title">Appearance</h2>
          <div className="scard">
            <ul className="slist">
              <li className="srow">
                <span className="sic" aria-hidden="true">🎨</span>
                <span className="stx">Look<span className="muted look-now">{LOOK_LABEL[pickOf(profile.theme)].name}</span></span>
                <button type="button" className="ghost" onClick={() => setLookOpen(true)}>Change look</button>
                <LookDialog
                  key={lookOpen ? 'open' : 'shut'}
                  open={lookOpen}
                  current={profile.theme}
                  onPreview={onPreviewTheme}
                  onColours={onColours}
                  onSave={(t) => save({ theme: t }, 'Look saved.')}
                  onClose={() => setLookOpen(false)}
                />
              </li>
              <ScreenSizeRow onPreview={onScreen} onSaved={() => setNotice('Screen size saved on this device.')} />
              <li className="srow">
                <span className="sic" aria-hidden="true">✨</span>
                <span className="stx">What's new<span className="muted look-now">A short tour of the latest update</span></span>
                <button type="button" className="ghost" onClick={() => setTouring(true)}>See it</button>
                {touring && <TourDialog onClose={() => setTouring(false)} />}
              </li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="files-title">
          <h2 className="sgh" id="files-title">Privacy</h2>
          <div className="scard">
            <ul className="slist">
              {onPrivate && (
                <li className="srow">
                  <span className="sic" aria-hidden="true">🕶️</span>
                  <span className="stx">Private things<span className="muted look-now">{privateHidden ? 'Hidden on this device' : 'Shown'}: people, health, food, habits, reviews and everything marked Personal, money too</span></span>
                  <button type="button" className="ghost" onClick={onPrivate}>{privateHidden ? 'Show' : 'Hide'}</button>
                </li>
              )}
              <Row icon="🔒" title="Locked exports" sub="Every export is locked with a password of its own, and the board asks before an export or a printout." />
              <li className="srow">
                <span className="sic" aria-hidden="true">🙈</span>
                <label className="check stx">
                  <input type="checkbox" checked={profile.hideNames} onChange={(e) => void save({ hideNames: e.target.checked }, e.target.checked ? 'Names will be hidden in exports.' : 'Names will be shown in exports.')} />
                  <span>Hide people's names in exports by default (Person A, Person B…)</span>
                </label>
              </li>
            </ul>
          </div>
        </section>
      </div>
      <button className="lockall" onClick={onLock}>🔒 Lock now</button>
      <p className="pver">Your records are locked on your devices; the server sees none of them.</p>
    </main>
  )
}
