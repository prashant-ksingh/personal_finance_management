/**
 * A quick double click on "Add", or a held Enter, saved the same thing twice (found 2026-12-17): the second
 * press came while the first was still being saved. Every form is covered here, before its own handler runs.
 */
export function noDoubles(on: Document): () => void {
  const click = (e: MouseEvent) => {
    const button = e.target instanceof Element ? e.target.closest('button') : null
    if (e.detail > 1 && button?.type === 'submit' && button.form) stop(e)
  }
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && e.repeat && e.target instanceof HTMLInputElement && e.target.form) stop(e)
  }
  const stop = (e: Event) => {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  on.addEventListener('click', click, true)
  on.addEventListener('keydown', key, true)
  return () => {
    on.removeEventListener('click', click, true)
    on.removeEventListener('keydown', key, true)
  }
}
