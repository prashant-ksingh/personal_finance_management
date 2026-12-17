import { useLayoutEffect, useRef } from 'react'

/** The mark of the chosen menu item, sliding to the new one: the edge in front first (D33). */
export function Slide({ at }: { at: string }) {
  const mark = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const m = mark.current
    const nav = m?.parentElement
    if (!m || !nav) return
    const place = () => {
      const item = nav.querySelector<HTMLElement>('[aria-current="page"]')
      const r = item?.getBoundingClientRect()
      if (!r?.width) {
        m.style.opacity = '0'
        return
      }
      const n = nav.getBoundingClientRect()
      const left = r.left - n.left
      const top = r.top - n.top + nav.scrollTop
      m.dataset.back = String(left < parseFloat(m.style.left || '0') || top < parseFloat(m.style.top || '0'))
      m.style.left = `${left}px`
      m.style.top = `${top}px`
      m.style.right = `${nav.clientWidth - left - r.width}px`
      m.style.bottom = `${nav.clientHeight - top - r.height}px`
      m.style.opacity = '1'
    }
    place()
    if (!window.ResizeObserver) return
    const seen = new ResizeObserver(place)
    seen.observe(nav)
    return () => seen.disconnect()
  }, [at])
  return <span ref={mark} className="slide" aria-hidden="true" />
}
