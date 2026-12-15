import { useEffect, useRef, useState } from 'react'
import { adoptAsTask, adviceFor, MANAGER_LABEL, MANAGERS, type AdviceData, type Manager } from '../advice'
import type { Entry } from '../records'

/**
 * "Ask the board" (owner, 2026-12-15). For now the board answers from the records on this device.
 * The AI advisers need the owner's API key and a relay; until then the screen says so plainly.
 */
export function AskDialog({ open, data, now, onAdopt, onClose }: { open: boolean; data: AdviceData; now: Date; onAdopt: (task: Entry) => Promise<void>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [who, setWho] = useState<Manager>('board')
  const [done, setDone] = useState<Record<string, 'adopted' | 'later'>>({})
  const [error, setError] = useState('')

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const points = open ? adviceFor(who, data, now) : []

  async function adopt(key: string) {
    const a = points.find((p) => p.key === key)
    if (!a) return
    setError('')
    try {
      await onAdopt(adoptAsTask(a, now, crypto.randomUUID()))
      setDone((d) => ({ ...d, [key]: 'adopted' }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'It could not be saved.')
    }
  }

  return (
    <dialog ref={dialog} className="card dialog askdlg" aria-labelledby="ask-title" onClose={(e) => e.target === e.currentTarget && onClose()}>
      <div className="row">
        <div>
          <p className="kicker">The board's advisers</p>
          <h2 id="ask-title" className="dlg-title">Ask the board</h2>
        </div>
        <button className="iconbtn" onClick={onClose} aria-label="Close">✕</button>
      </div>
      <div className="managers" role="radiogroup" aria-label="Who to ask">
        {MANAGERS.map((m) => (
          <button key={m} role="radio" aria-checked={who === m} className={who === m ? 'chip primary' : 'chip'} onClick={() => setWho(m)}>
            {MANAGER_LABEL[m]}
          </button>
        ))}
      </div>
      <p className="ai-note">
        <b>AI advisers: not connected yet.</b> They need your Claude API key and a place for the relay to run. Until then the board answers from your own records, worked out on this device; nothing is sent.
      </p>
      {error && <p role="alert" className="error">{error}</p>}
      {points.length ? (
        <ol className="advice" aria-label={`${MANAGER_LABEL[who]}: points`}>
          {points.map((p) => (
            <li key={p.key}>
              <span className="stmt-t">
                <b>{p.title}</b>
                <span className="muted small">{p.why}</span>
              </span>
              {done[p.key] === 'adopted' ? (
                <span className="tag-pill green">On tomorrow's list</span>
              ) : done[p.key] === 'later' ? (
                <span className="tag-pill grey">Not now</span>
              ) : (
                <span className="row start">
                  <button className="primary" onClick={() => void adopt(p.key)} aria-label={`Adopt: ${p.title}`}>Adopt</button>
                  <button className="ghost" onClick={() => setDone((d) => ({ ...d, [p.key]: 'later' }))} aria-label={`Not now: ${p.title}`}>Not now</button>
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">{`${MANAGER_LABEL[who]}: nothing to raise today.`}</p>
      )}
      <p className="muted small">Adopt puts the point on tomorrow's list as a task, for the evening review.</p>
    </dialog>
  )
}
