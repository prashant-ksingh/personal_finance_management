import { useState } from 'react'
import { keptSetup, keptTour, TOUR_STEPS, type Step } from '../tour'
import { ConfirmDialog } from './Confirm'

export function TourDialog({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0)
  const last = i === TOUR_STEPS.length - 1
  const step = TOUR_STEPS[i]
  return (
    <ConfirmDialog open title="What's new" onClose={onClose} actions={<>
      {i > 0 && <button type="button" className="ghost" onClick={() => setI(i - 1)}>Back</button>}
      {!last && <button type="button" className="ghost" onClick={onClose}>Skip</button>}
      <button type="button" className="primary" onClick={() => (last ? onClose() : setI(i + 1))}>{last ? 'Done' : 'Next'}</button>
    </>}>
      <p className="muted">{`${i + 1} of ${TOUR_STEPS.length}`}</p>
      <div aria-live="polite">
        <h3>{step.title}</h3>
        <p>{step.text}</p>
      </div>
    </ConfirmDialog>
  )
}

/** Two small buttons on Today: what is new (until seen) and what is left to set up (until done or hidden). */
export function StartButtons({ steps, onGo }: { steps: Step[]; onGo: (to: Step['go']) => void }) {
  const [seen, setSeen] = useState(() => keptTour.seen())
  const [hidden, setHidden] = useState(() => keptSetup.hidden())
  const [open, setOpen] = useState<'tour' | 'setup' | null>(null)
  const done = steps.filter((s) => s.done).length
  return (
    <>
      {!seen && <button type="button" className="chip" onClick={() => setOpen('tour')}>What's new</button>}
      {!hidden && done < steps.length && <button type="button" className="chip" onClick={() => setOpen('setup')}>{`Set up: ${done} of ${steps.length}`}</button>}
      {open === 'tour' && <TourDialog onClose={() => { keptTour.see(); setSeen(true); setOpen(null) }} />}
      {open === 'setup' && (
        <ConfirmDialog open title="Set up your board" onClose={() => setOpen(null)} actions={<>
          <button type="button" className="ghost" onClick={() => { keptSetup.hide(); setHidden(true); setOpen(null) }}>Hide this</button>
          <button type="button" className="primary" onClick={() => setOpen(null)}>Close</button>
        </>}>
          <p className="muted">{`${done} of ${steps.length} done`}</p>
          <ol className="setup">
            {steps.map((s) => (
              <li key={s.key} className={s.done ? 'done' : ''}>
                <span className="setup-mark" aria-hidden="true">{s.done ? '✓' : ''}</span>
                <span><b>{s.title}</b><small className="muted">{s.done ? 'Done' : s.sub}</small></span>
                {!s.done && <button type="button" className="ghost" aria-label={`Go: ${s.title}`} onClick={() => { setOpen(null); onGo(s.go) }}>Go</button>}
              </li>
            ))}
          </ol>
        </ConfirmDialog>
      )}
    </>
  )
}
