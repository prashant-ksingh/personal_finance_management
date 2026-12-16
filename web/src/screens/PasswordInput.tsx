import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode }

/**
 * A box for a password or another secret, with an eye button that shows or hides what was typed.
 * Hidden at first, and hidden again when the form is sent or its dialog closes.
 */
export function PasswordInput({ label, id, ...input }: Props) {
  const own = useId()
  const box = useRef<HTMLInputElement>(null)
  const cursor = useRef<[number | null, number | null] | null>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const hide = () => setShown(false)
    const form = box.current?.form
    const dialog = box.current?.closest('dialog')
    form?.addEventListener('submit', hide)
    dialog?.addEventListener('close', hide)
    return () => {
      form?.removeEventListener('submit', hide)
      dialog?.removeEventListener('close', hide)
    }
  }, [])

  // Chromium moves the cursor to the start at the first layout after the type of a box changes:
  // have that layout now, then put the cursor back.
  useLayoutEffect(() => {
    if (cursor.current && box.current) {
      box.current.getBoundingClientRect()
      box.current.setSelectionRange(...cursor.current)
    }
    cursor.current = null
  }, [shown])

  function toggle() {
    const el = box.current
    if (el && el === document.activeElement) cursor.current = [el.selectionStart, el.selectionEnd]
    setShown(!shown)
  }

  return (
    <div className="password">
      <label htmlFor={id ?? own}>{label}</label>
      <div className="password-box">
        {/* No spelling help, ever: some browsers send shown text away to check it. */}
        <input {...input} ref={box} id={id ?? own} type={shown ? 'text' : 'password'} spellCheck={false} autoCorrect="off" autoCapitalize="none" />
        <button
          type="button"
          className="eye"
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
          onMouseDown={(e) => e.preventDefault() /* the cursor stays in the box */}
          onClick={toggle}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {shown && <path d="M4 20 20 4" />}
          </svg>
        </button>
      </div>
    </div>
  )
}
