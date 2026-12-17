import { useState } from 'react'
import { MAX_STICKY, STICKY_COLOUR_NAME, STICKY_COLOURS, changeSticky, newSticky, pinned, type Sticky, type StickyColour } from '../stickies'
import type { Area } from '../records'
import { arrange, move, NO_PREF, WIDGET_LABEL, WIDGETS, type WidgetPref } from '../widgets'
import { ConfirmDialog } from './Confirm'

/** Short coloured notes, pinned until taken down. */
export function Stickies({ all, area, now, onSave }: { all: Sticky[]; area: Area; now: Date; onSave: (s: Sticky) => Promise<void> }) {
  const [text, setText] = useState('')
  const [colour, setColour] = useState<StickyColour>('yellow')
  const [error, setError] = useState('')
  const [off, setOff] = useState<Sticky | null>(null)
  const up = pinned(all).filter((s) => area === 'both' || s.area === 'both' || s.area === area)
  async function run(make: () => Sticky, done: (s: Sticky) => void) {
    try {
      const s = make()
      await onSave(s)
      setError('')
      done(s)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'It was not saved.')
    }
  }
  return (
    <article className="card stickies" aria-labelledby="stickies-title">
      <h2 id="stickies-title">Stickies</h2>
      {!up.length && <p className="muted">A short note that stays here until you take it down.</p>}
      <ul>
        {up.map((s) => (
          <li key={s.id} id={`rec-${s.id}`} className="sticky" data-c={s.colour}>
            <span>{s.text}</span>
            <button type="button" aria-label={`Take down: ${s.text}`} onClick={() => void run(() => changeSticky(s, { down: true }, now), setOff)}>✕</button>
          </li>
        ))}
      </ul>
      {off && <p role="status" className="row"><span className="muted">Taken down.</span><button type="button" className="ghost" onClick={() => void run(() => changeSticky(off, { down: false }, now), () => setOff(null))}>Undo</button></p>}
      <form onSubmit={(e) => { e.preventDefault(); void run(() => newSticky(text, colour, area, now, crypto.randomUUID()), () => { setText(''); setOff(null) }) }}>
        <label>New sticky<input value={text} maxLength={MAX_STICKY} onChange={(e) => setText(e.target.value)} /></label>
        <label>Colour<select value={colour} onChange={(e) => setColour(e.target.value as StickyColour)}>{STICKY_COLOURS.map((c) => <option key={c} value={c}>{STICKY_COLOUR_NAME[c]}</option>)}</select></label>
        <button className="ghost">Pin</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </article>
  )
}

/** Which cards Today shows, and in what order. */
export function ManageWidgets({ pref, onChange, onClose }: { pref: WidgetPref; onChange: (p: WidgetPref) => void; onClose: () => void }) {
  const order = arrange(WIDGETS, pref)
  return (
    <ConfirmDialog open title="Cards on Today" onClose={onClose} actions={<>
      <button type="button" className="ghost" onClick={() => onChange(NO_PREF)}>As it was</button>
      <button type="button" className="primary" onClick={onClose}>Done</button>
    </>}>
      <p className="muted">For this device only. On a wide screen, Needs you stays on the right.</p>
      <ul className="wman">
        {order.map((k, i) => (
          <li key={k}>
            <label className="check"><input type="checkbox" checked={!pref.hidden.includes(k)} onChange={(e) => onChange({ order, hidden: e.target.checked ? pref.hidden.filter((x) => x !== k) : [...pref.hidden, k] })} />{WIDGET_LABEL[k]}</label>
            <button type="button" className="iconbtn" aria-label={`Move ${WIDGET_LABEL[k]} up`} disabled={i === 0} onClick={() => onChange({ ...pref, order: move(order, k, -1) })}>↑</button>
            <button type="button" className="iconbtn" aria-label={`Move ${WIDGET_LABEL[k]} down`} disabled={i === order.length - 1} onClick={() => onChange({ ...pref, order: move(order, k, 1) })}>↓</button>
          </li>
        ))}
      </ul>
    </ConfirmDialog>
  )
}
