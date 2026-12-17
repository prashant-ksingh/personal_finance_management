import { useState } from 'react'
import { LOOK_LABEL } from '../looks'
import { THEMES, type Theme } from '../profile'
import { ConfirmDialog } from './Confirm'

/** Pick a look: it shows at once; Save keeps it, Cancel (or Esc) goes back to the old one. */
export function LookDialog({ open, current, onPreview, onSave, onClose }: {
  open: boolean
  current: Theme
  onPreview: (t: Theme | null) => void
  onSave: (t: Theme) => Promise<void>
  onClose: () => void
}) {
  // Opened afresh each time (the parent changes the key), so it starts from the saved look.
  const [picked, setPicked] = useState<Theme>(current)

  function cancel() {
    onPreview(null)
    onClose()
  }
  async function save() {
    await onSave(picked)
    onPreview(null)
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
        {THEMES.map((t) => (
          <label key={t} className={`look${picked === t ? ' on' : ''}`}>
            <input type="radio" name="look" value={t} checked={picked === t} onChange={() => { setPicked(t); onPreview(t) }} />
            <span className="look-sw" aria-hidden="true" style={{ background: `linear-gradient(135deg, ${LOOK_LABEL[t].swatch[0]} 50%, ${LOOK_LABEL[t].swatch[1]} 50%)` }} />
            <span><b>{LOOK_LABEL[t].name}</b><small className="muted">{LOOK_LABEL[t].sub}</small></span>
          </label>
        ))}
      </fieldset>
    </ConfirmDialog>
  )
}
