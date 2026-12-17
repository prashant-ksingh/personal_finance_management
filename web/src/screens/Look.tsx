import { useState } from 'react'
import { LOOK_LABEL } from '../looks'
import { pickOf, PICKS, type Theme } from '../profile'
import { ACCENT_LABEL, ACCENTS, BACK_LABEL, BACK_TINTS, BACKS, keptColours, TINTS, type Colours } from '../colours'
import { ConfirmDialog } from './Confirm'

/** Pick a look: it shows at once; Save keeps it, Cancel (or Esc) goes back to the old one. */
export function LookDialog({ open, current, onPreview, onColours = () => {}, onSave, onClose }: {
  open: boolean
  current: Theme
  onPreview: (t: Theme | null) => void
  /** The accent and background to show; null: the kept ones. */
  onColours?: (c: Colours | null) => void
  onSave: (t: Theme) => Promise<void>
  onClose: () => void
}) {
  // Opened afresh each time (the parent changes the key), so it starts from the saved look.
  const [picked, setPicked] = useState(pickOf(current))
  const [colours, setColours] = useState(() => keptColours.get())
  const tint = (c: Partial<Colours>) => { const next = { ...colours, ...c }; setColours(next); onColours(next) }

  function cancel() {
    onPreview(null)
    onColours(null)
    onClose()
  }
  async function save() {
    keptColours.set(colours)
    await onSave(picked)
    onPreview(null)
    onColours(null)
    onClose()
  }

  return (
    <ConfirmDialog
      open={open}
      title="Look"
      onClose={cancel}
      actions={<>
        <button type="button" className="ghost" onClick={cancel}>Cancel</button>
        <button type="button" onClick={() => void save()}>Save</button>
      </>}
    >
      <fieldset className="looks">
        <legend className="muted">Colours for the board. Pick one to see it; Cancel goes back.</legend>
        {PICKS.map(pickOf).map((t) => (
          <label key={t} className={`look${picked === t ? ' on' : ''}`}>
            <input type="radio" name="look" value={t} checked={picked === t} onChange={() => { setPicked(t); onPreview(t) }} />
            <span className="look-sw" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${LOOK_LABEL[t].swatch[0]} 50%, ${LOOK_LABEL[t].swatch[1]} 50%)` }} />
            <span><b>{LOOK_LABEL[t].name}</b><small className="muted">{LOOK_LABEL[t].sub}</small></span>
          </label>
        ))}
      </fieldset>
      <fieldset className="looks small">
        <legend className="muted">Accent colour, on this device only</legend>
        {ACCENTS.map((a) => (
          <label key={a} className={`look${colours.accent === a ? ' on' : ''}`}>
            <input type="radio" name="accent" value={a} checked={colours.accent === a} onChange={() => tint({ accent: a })} />
            <span className="look-sw" aria-hidden="true" style={{ background: a === 'look' ? LOOK_LABEL[picked === 'device' ? 'peach' : picked].swatch[1] : TINTS[a].day.fill }} />
            <b>{ACCENT_LABEL[a]}</b>
          </label>
        ))}
      </fieldset>
      <fieldset className="looks small">
        <legend className="muted">Background, on this device only</legend>
        {BACKS.map((b) => (
          <label key={b} className={`look${colours.back === b ? ' on' : ''}`}>
            <input type="radio" name="back" value={b} checked={colours.back === b} onChange={() => tint({ back: b })} />
            <span className="look-sw" aria-hidden="true" style={{ background: b === 'look' ? LOOK_LABEL[picked].swatch[0] : BACK_TINTS[b].day }} />
            <b>{BACK_LABEL[b]}</b>
          </label>
        ))}
      </fieldset>
    </ConfirmDialog>
  )
}
