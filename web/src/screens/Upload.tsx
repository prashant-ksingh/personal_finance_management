import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { checkLines, MAX_FILE_BYTES, newFile, parseStatement, type FileChunk, type FileKind, type FileMeta, type StatementSummary } from '../files'
import { megabytes, prepare } from '../images'
import { formatRupees, localDay, type Entry } from '../records'

/** One upload screen, two uses: bills and bank statements (owner, 2026-12-15). */
const MODE = {
  bill: {
    crumb: 'Finance · Bills',
    title: 'Upload bills',
    sub: 'Each bill is locked on this device before it is synced. Originals are kept.',
    drop: 'Drag and drop bills here',
    done: 'All bills saved',
    busy: 'Saving bills',
    types: 'JPG · PNG · PDF',
    accept: 'image/*,application/pdf',
    recent: 'Recent bills',
    noun: 'bill',
    waiting: 'Waiting for bills',
  },
  statement: {
    crumb: 'Finance · Bank statements',
    title: 'Upload bank statement',
    sub: 'The statement is read on this device. Each line that is not already a spend is asked about; nothing is added until you say so.',
    drop: 'Drag and drop statements here',
    done: 'Statement saved',
    busy: 'Saving the statement',
    types: 'CSV (read now) · PDF · XLS (kept)',
    accept: '.csv,text/csv,application/pdf,.xls,.xlsx,image/*',
    recent: 'Recent statements',
    noun: 'statement',
    waiting: 'Waiting for a statement',
  },
} as const

type Item = {
  key: string
  file: Blob & { name: string }
  name: string
  size: number
  thumb?: string
  state: 'up' | 'ok' | 'fail'
  pct: number
  note?: string
  found?: { lines: number; credits: number; toCheck: number; matched: number }
}

interface Props {
  mode: Exclude<FileKind, 'photo'>
  open: boolean
  files: FileMeta[]
  spends: Entry[]
  /** Bills: the spend picked before opening (from the spends list). */
  linkTo?: string
  /** Proof for something pending: every file added now belongs to it. */
  pendingId?: string
  /** Papers of a task, a project or a decision. */
  recordId?: string
  now: Date
  onStore: (meta: FileMeta, chunks: FileChunk[], progress: (pct: number) => void) => Promise<void>
  onShow: (m: FileMeta) => void
  onClose: () => void
}

export function UploadDialog({ mode, open, files, spends, linkTo = '', pendingId, recordId, now, onStore, onShow, onClose }: Props) {
  const M = MODE[mode]
  const dialog = useRef<HTMLDialogElement>(null)
  const browse = useRef<HTMLInputElement>(null)
  const [items, setItems] = useState<Item[]>([])
  const [over, setOver] = useState(false)
  const [link, setLink] = useState(linkTo)
  const [account, setAccount] = useState('')
  const [camera, setCamera] = useState(false)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [seenOpen, setSeenOpen] = useState(open)
  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setItems([])
      setLink(linkTo)
    }
  }

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const patch = (key: string, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)))

  async function run(it: Item) {
    patch(it.key, { state: 'up', pct: 0, note: undefined })
    try {
      if (it.file.size > MAX_FILE_BYTES) throw new Error('Files can be up to 15 MB.')
      const p = await prepare(it.file)
      let statement: StatementSummary | undefined
      let found: Item['found']
      if (mode === 'statement' && /\.csv$/i.test(p.name)) {
        const read = parseStatement(new TextDecoder().decode(p.bytes))
        if (read.ok) {
          const c = checkLines(read.lines, spends, [])
          statement = { lines: read.lines.length, credits: read.credits, handled: [] }
          found = { lines: read.lines.length, credits: read.credits, toCheck: c.toCheck.length, matched: c.matched }
        } else patch(it.key, { note: read.why })
      }
      patch(it.key, { thumb: p.thumb, pct: 5 })
      const { meta, chunks } = await newFile(
        {
          kind: mode,
          name: p.name,
          mime: p.mime,
          bytes: p.bytes,
          day: localDay(now),
          spendId: mode === 'bill' && link && !pendingId && !recordId ? link : undefined,
          pendingId: mode === 'bill' ? pendingId : undefined,
          recordId: mode === 'bill' ? recordId : undefined,
          account: mode === 'statement' && account.trim() ? account.trim() : undefined,
          statement,
          thumb: p.thumb,
        },
        new Date(),
        () => crypto.randomUUID(),
      )
      await onStore(meta, chunks, (pct) => patch(it.key, { pct: Math.max(5, pct) }))
      patch(it.key, { state: 'ok', pct: 100, size: p.bytes.length, found })
      setFresh((s) => new Set(s).add(meta.id))
    } catch (err) {
      patch(it.key, { state: 'fail', note: err instanceof Error ? err.message : 'It could not be saved.' })
    }
  }

  function add(list: Iterable<File | (Blob & { name: string })>) {
    const next: Item[] = [...list].map((f) => ({ key: crypto.randomUUID(), file: f, name: f.name, size: f.size, state: 'up', pct: 0 }))
    if (!next.length) return
    setItems((xs) => [...xs, ...next])
    for (const it of next) void run(it)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setOver(false)
    add(e.dataTransfer.files)
  }

  function onKey(e: KeyboardEvent) {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      browse.current?.click()
    }
  }

  const n = items.length
  const ok = items.filter((x) => x.state === 'ok').length
  const busy = items.some((x) => x.state === 'up')
  const total = items.reduce((s, x) => s + x.size, 0)
  const pct = n ? Math.round(items.reduce((s, x) => s + (x.state === 'up' ? x.pct : 100), 0) / n) : 0
  const allOk = n > 0 && ok === n
  const head = !n ? `No ${M.noun}s yet` : allOk ? M.done : busy ? M.busy : `${ok} of ${n} saved`
  const read = items.reduce((a, x) => (x.found ? { lines: a.lines + x.found.lines, toCheck: a.toCheck + x.found.toCheck, matched: a.matched + x.found.matched } : a), { lines: 0, toCheck: 0, matched: 0 })
  const recent = files.slice(0, 12)
  const spendOptions = useMemo(() => spends.filter((s) => s.kind === 'spend').slice(0, 30), [spends])
  const month = now.toLocaleDateString('en-IN', { month: 'long' })

  return (
    <dialog ref={dialog} className="card dialog updlg" aria-labelledby="up-title" onClose={(e) => e.target === e.currentTarget && onClose()}>
      <div className="row">
        <div>
          <p className="kicker">{M.crumb}</p>
          <h2 id="up-title" className="dlg-title">{M.title}</h2>
          <p className="muted small">{M.sub}</p>
        </div>
        <button className="iconbtn" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <div className="upgrid">
        <div
          className={over ? 'drop over' : 'drop'}
          tabIndex={0}
          role="group"
          aria-label={`${M.drop}, or press Enter to browse`}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
          onKeyDown={onKey}
        >
          <span className="droptag">{mode === 'bill' ? `Saving to bills, ${month}` : `Saving to statements, ${month}`}</span>
          <div className={`cloud${busy ? ' busy' : ''}${allOk ? ' ok' : ''}`} aria-hidden="true">
            <span className="arrow">{allOk ? '✓' : '↑'}</span>
          </div>
          <b>{M.drop}</b>
          <span className="muted">{allOk ? 'Add more any time' : 'or use the camera, or browse this device'}</span>
          <div className="drop-btns">
            <button type="button" className="primary" onClick={() => setCamera(true)}>📷 Open camera</button>
            <button type="button" className="ghost" onClick={() => browse.current?.click()}>Browse files</button>
          </div>
          <input
            ref={browse}
            type="file"
            accept={M.accept}
            multiple
            className="visually-hidden"
            tabIndex={-1}
            aria-label={`Choose ${M.noun}s`}
            onChange={(e) => {
              add(e.target.files ?? [])
              e.target.value = ''
            }}
          />
          <div className="drop-foot">
            <span>{M.types}</span>
            <span>Up to 15 MB each</span>
          </div>
        </div>

        <aside className="uppanel" aria-label="Upload progress">
          <div className="row">
            <div>
              <b>{head}</b>
              <div className="muted small">{n ? `${n} file${n > 1 ? 's' : ''} · ${megabytes(total)}` : 'Add one to start'}</div>
            </div>
            <span className="tag-pill grey">Locked</span>
          </div>
          <ul className="uplist" aria-live="polite">
            {n ? (
              items.map((x) => (
                <li key={x.key} className={x.state === 'fail' ? 'fail' : ''}>
                  {x.thumb ? <img src={x.thumb} alt="" /> : <span className="fileic" aria-hidden="true">{/\.pdf$/i.test(x.name) ? 'PDF' : /\.csv$/i.test(x.name) ? 'CSV' : 'FILE'}</span>}
                  <span className="ut">
                    <b>{x.name}</b>
                    <small>
                      {x.state === 'fail' ? x.note : x.state === 'ok' ? `${megabytes(x.size)} · locked and saved${x.note ? ` · ${x.note}` : ''}` : `${megabytes(x.size)} · ${Math.round(x.pct)}%`}
                    </small>
                    {x.state === 'up' && (
                      <span className="upbar" role="progressbar" aria-label={`Saving ${x.name}`} aria-valuenow={Math.round(x.pct)} aria-valuemin={0} aria-valuemax={100}>
                        <i style={{ width: `${x.pct}%` }} />
                      </span>
                    )}
                  </span>
                  {x.state === 'ok' && <span className="okdot" aria-label="Saved">✓</span>}
                  {x.state === 'fail' && (
                    <button className="retry" onClick={() => void run(x)} aria-label={`Retry ${x.name}`}>↻ Retry</button>
                  )}
                </li>
              ))
            ) : (
              <li className="empty muted">Files you add appear here.</li>
            )}
          </ul>
          {pendingId || recordId ? (
            <p className="muted">{pendingId ? 'These are kept as proof for the pending item.' : 'These are kept with the record you opened.'}</p>
          ) : mode === 'bill' ? (
            <label>
              Link to a spend (optional)
              <select value={link} onChange={(e) => setLink(e.target.value)}>
                <option value="">Not linked</option>
                {spendOptions.map((s) => (
                  <option key={s.id} value={s.id}>{`${s.day.slice(8)} · ${s.text.slice(0, 40)} · ${formatRupees(s.amount ?? 0)}`}</option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Bank account
              <input value={account} maxLength={80} placeholder="For example: HDFC savings ··4521" onChange={(e) => setAccount(e.target.value)} />
            </label>
          )}
          {mode === 'statement' && read.lines > 0 && (
            <p className="parsed">
              <b>Read on this device</b>
              {`${read.lines} money-out lines · ${read.matched} already spends · ${read.toCheck} to check in Finance`}
            </p>
          )}
          <button className={`upbtn${allOk ? ' done' : ''}`} disabled={!n || busy} onClick={onClose}>
            <span className="upfill" style={{ width: busy ? `${pct}%` : 0 }} />
            <span className="uplbl">{!n ? M.waiting : busy ? `Saving… ${pct}%` : 'Done'}</span>
          </button>
        </aside>
      </div>

      <div className="row recent-head">
        <b>{M.recent}</b>
        <span className="muted small">{`${files.length} ${M.noun}${files.length === 1 ? '' : 's'}`}</span>
      </div>
      {recent.length ? (
        <ul className="strip" aria-label={M.recent}>
          {recent.map((m) => (
            <li key={m.id}>
              <button className="tile" onClick={() => onShow(m)} aria-label={`Open ${m.name}`}>
                {m.thumb ? <img src={m.thumb} alt="" /> : <span className="tile-ic" aria-hidden="true">{m.mime === 'application/pdf' ? 'PDF' : m.name.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE'}</span>}
                {fresh.has(m.id) && <span className="new">New</span>}
                <b>{m.name}</b>
                <small>{`${m.day.slice(8)}/${m.day.slice(5, 7)} · ${megabytes(m.size)}`}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">Nothing saved yet.</p>
      )}

      <CameraDialog
        open={camera}
        title={mode === 'bill' ? 'Photograph the bill' : 'Photograph the statement'}
        onPhoto={(f) => add([f])}
        onClose={() => setCamera(false)}
      />
    </dialog>
  )
}

/** The camera inside the page; if it cannot open, the phone's own camera app is used instead. */
export function CameraDialog({ open, title, onPhoto, onClose }: { open: boolean; title: string; onPhoto: (f: Blob & { name: string }) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const capture = useRef<HTMLInputElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [failed, setFailed] = useState('')
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  useEffect(() => {
    if (!open) return
    let gone = false
    const stop = () => {
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
    }
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NotSupported' })
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 } }, audio: false })
        if (gone) {
          s.getTracks().forEach((t) => t.stop())
          return
        }
        stop()
        stream.current = s
        if (video.current) {
          video.current.srcObject = s
          await video.current.play().catch(() => {})
        }
        setFailed('')
        setReady(true)
      } catch (err) {
        if (gone) return
        setReady(false)
        setFailed(`The camera could not open (${err instanceof Error && err.name ? err.name : 'blocked'}). Allow the camera, or use the phone's camera app.`)
      }
    })()
    return () => {
      gone = true
      stop()
      setReady(false)
    }
  }, [open, facing])

  function snap() {
    const v = video.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas')
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    c.toBlob(
      (b) => {
        if (!b) return
        const t = new Date().toTimeString().slice(0, 8).replace(/:/g, '')
        onPhoto(Object.assign(b, { name: `photo-${t}.jpg` }))
        onClose()
      },
      'image/jpeg',
      0.9,
    )
  }

  return (
    <dialog ref={dialog} className="card dialog camdlg" aria-labelledby="cam-title" onClose={(e) => e.target === e.currentTarget && onClose()}>
      <div className="row">
        <h2 id="cam-title" className="dlg-title">{title}</h2>
        <button className="iconbtn" onClick={onClose} aria-label="Close the camera">✕</button>
      </div>
      <div className="camview">
        <video ref={video} playsInline muted aria-label="Camera view" />
        <div className="camframe" aria-hidden="true" />
        {failed && <p className="cam-msg">{failed}</p>}
      </div>
      <div className="row">
        <button className="ghost" onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))} disabled={!!failed}>↺ Switch camera</button>
        {failed ? (
          <button className="primary" onClick={() => capture.current?.click()}>Use the camera app</button>
        ) : (
          <button className="primary" onClick={snap} disabled={!ready} aria-label="Take the photo">● Capture</button>
        )}
      </div>
      <input
        ref={capture}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        tabIndex={-1}
        aria-label="Take a photo with the camera app"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) {
            onPhoto(f)
            onClose()
          }
        }}
      />
    </dialog>
  )
}

/** Shows a saved bill or statement: put back together and checked on the device. */
export function FileViewer({ meta, load, onClose }: { meta: FileMeta | null; load: (m: FileMeta) => Promise<Uint8Array>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [shown, setShown] = useState<FileMeta | null>(null)
  if (meta !== shown) {
    setShown(meta)
    setUrl('')
    setError('')
  }

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (meta && !d.open) d.showModal()
    if (!meta && d.open) d.close()
  }, [meta])

  useEffect(() => {
    if (!meta) return
    let made = ''
    let gone = false
    load(meta)
      .then((bytes) => {
        if (gone) return
        made = URL.createObjectURL(new Blob([bytes as BlobPart], { type: meta.mime }))
        setUrl(made)
      })
      .catch((err: unknown) => !gone && setError(err instanceof Error ? err.message : 'It could not be opened.'))
    return () => {
      gone = true
      if (made) URL.revokeObjectURL(made)
    }
  }, [meta, load])

  return (
    <dialog ref={dialog} className="card dialog viewdlg" aria-labelledby="view-title" onClose={(e) => e.target === e.currentTarget && onClose()}>
      <div className="row">
        <div>
          <h2 id="view-title" className="dlg-title">{meta?.name}</h2>
          {meta && <p className="muted small">{`${meta.day} · ${megabytes(meta.size)}${meta.account ? ` · ${meta.account}` : ''}`}</p>}
        </div>
        <button className="iconbtn" onClick={onClose} aria-label="Close">✕</button>
      </div>
      {error ? (
        <p role="alert" className="error">{error}</p>
      ) : !url ? (
        <p className="muted">Opening…</p>
      ) : meta?.mime.startsWith('image/') ? (
        <img className="view-img" src={url} alt={meta.name} />
      ) : meta?.mime === 'application/pdf' ? (
        <iframe className="view-pdf" src={url} title={meta.name} />
      ) : (
        <p className="muted">This kind of file is kept locked here; it cannot be shown in the page.</p>
      )}
    </dialog>
  )
}
