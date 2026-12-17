import { useState } from 'react'
import { drawnFor, SCREEN_LABEL, screenSize, SCREENS, type Screen } from '../screen-size'
import { ConfirmDialog } from './Confirm'

/** Profile › Appearance: pick a size and see it at once. Save keeps it; Cancel (or Esc) goes back. */
export function ScreenSizeRow({ onPreview, onSaved }: { onPreview: (s: Screen) => void; onSaved: () => void }) {
  const [saved, setSaved] = useState(() => screenSize.get())
  const [picked, setPicked] = useState<Screen | null>(null)

  function cancel() {
    onPreview(saved)
    setPicked(null)
  }
  function save() {
    screenSize.set(picked!)
    onPreview(picked!)
    setSaved(picked!)
    setPicked(null)
    onSaved()
  }
  const drawn = drawnFor('auto', window.innerWidth)

  return (
    <li className="srow">
      <span className="sic" aria-hidden="true">🖥️</span>
      <span className="stx">Screen size<span className="muted look-now">{SCREEN_LABEL[saved].name}, on this device only</span></span>
      <button type="button" className="ghost" onClick={() => setPicked(saved)}>Change size</button>
      {picked && (
        <ConfirmDialog open title="Screen size" onClose={cancel} actions={<>
          <button type="button" className="ghost" onClick={cancel}>Cancel</button>
          <button type="button" className="primary" onClick={save}>Save</button>
        </>}>
          <fieldset className="looks">
            <legend className="muted">{drawn === 'phone' ? 'This window is phone sized, so the choice shows on a bigger one.' : `Pick one to see it. This window looks like ${drawn === 'tablet' ? 'a tablet' : `${drawn} inches`}.`}</legend>
            {SCREENS.map((s) => (
              <label key={s} className={`look${picked === s ? ' on' : ''}`}>
                <input type="radio" name="screen" value={s} checked={picked === s} onChange={() => { setPicked(s); onPreview(s) }} />
                <span><b>{SCREEN_LABEL[s].name}</b><small className="muted">{SCREEN_LABEL[s].sub}</small></span>
              </label>
            ))}
          </fieldset>
        </ConfirmDialog>
      )}
    </li>
  )
}
