import { useEffect, type RefObject } from 'react'

/**
 * While the page is pinch-zoomed in, keeps `ref` at the bottom of the part of the screen you can
 * actually see, at its normal size (so the message bar never drifts away or grows huge).
 * At normal zoom it does nothing.
 */
export function usePinToVisualBottom(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const el = ref.current
    const vv = window.visualViewport
    if (!el || !vv) return
    let raf = 0

    const apply = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        el.style.transform = ''
        el.style.transformOrigin = ''
        el.style.position = ''
        el.style.zIndex = ''
        const s = vv.scale
        if (s <= 1.02) return
        const r = el.getBoundingClientRect()
        const dx = vv.offsetLeft - r.left
        const dy = vv.offsetTop + vv.height - r.height / s - r.top
        el.style.position = 'relative'
        el.style.zIndex = '40'
        el.style.transformOrigin = 'top left'
        el.style.transform = `translate(${dx}px, ${dy}px) scale(${1 / s})`
      })
    }

    apply()
    vv.addEventListener('resize', apply)
    vv.addEventListener('scroll', apply)
    window.addEventListener('scroll', apply, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      vv.removeEventListener('resize', apply)
      vv.removeEventListener('scroll', apply)
      window.removeEventListener('scroll', apply)
      el.style.transform = ''
      el.style.transformOrigin = ''
      el.style.position = ''
      el.style.zIndex = ''
    }
  }, [ref])
}
