import { useEffect, useId, useRef, type ReactNode } from 'react'

/** The board asks before something leaves the device (an export, a printout). */
export function ConfirmDialog({ open, title, children, actions, onClose }: { open: boolean; title: string; children: ReactNode; actions: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={dialog} className="card dialog" aria-labelledby={titleId} onClose={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog-body">
        <h2 id={titleId} className="dlg-title">{title}</h2>
        {children}
        <div className="confirm-actions">{actions}</div>
      </div>
    </dialog>
  )
}
