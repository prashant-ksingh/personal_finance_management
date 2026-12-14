import { useState } from 'react'

/** Shown once, right after setup. The code is not stored anywhere. */
export function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  const [kept, setKept] = useState(false)

  return (
    <main className="gate">
      <section className="card gate-card" aria-labelledby="code-title">
        <p className="brand">PRFC</p>
        <h1 id="code-title">Your recovery code</h1>
        <p className="muted">
          If you forget your password, this code is the only way back in. Write it on paper and keep it somewhere safe.
          It will not be shown again.
        </p>
        <p className="code" aria-label="Recovery code">{code}</p>
        <label className="check">
          <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} />
          <span>I have written this code down and kept it safe.</span>
        </label>
        <button className="primary" disabled={!kept} onClick={onDone}>Continue</button>
      </section>
    </main>
  )
}
