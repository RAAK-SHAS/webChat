import { useEffect, useRef } from 'react'

/**
 * Circuit-style particle grid. Dots drift in a slow wave, push away from the
 * cursor / finger, and connect with thin lines near it.
 * Colour follows the active theme (--dot-rgb). Mount once at the app root.
 */
export default function DotBackground() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const spacing = 40
    const influence = 150
    let width = 0, height = 0, cols = 0, rows = 0
    let time = 0
    let raf = 0
    const mouse = { x: -1000, y: -1000, active: false }
    let rgb = '179,107,255'

    const readColor = () => {
      const v = getComputedStyle(document.documentElement).getPropertyValue('--dot-rgb').trim()
      if (v) rgb = v.replace(/\s+/g, ',')
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cols = Math.ceil(width / spacing) + 1
      rows = Math.ceil(height / spacing) + 1
      if (reduce) draw()
    }

    function draw() {
      if (!reduce) time += 0.003
      ctx.clearRect(0, 0, width, height)
      const mx = mouse.x
      const my = mouse.y

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const baseX = col * spacing
          const baseY = row * spacing
          const wave = Math.sin(baseX * 0.008 + time) * Math.cos(baseY * 0.008 + time * 0.7) * 4

          let x = baseX + wave
          let y = baseY + wave * 0.6
          const dx = x - mx
          const dy = y - my
          const dist = Math.sqrt(dx * dx + dy * dy)
          let proximity = 0

          if (mouse.active && dist < influence) {
            proximity = 1 - dist / influence
            const force = proximity * 25
            const angle = Math.atan2(dy, dx)
            x += Math.cos(angle) * force
            y += Math.sin(angle) * force
          }

          const alpha = proximity > 0
            ? 0.15 + proximity * 0.5
            : 0.11 + Math.sin(time + col * 0.3 + row * 0.2) * 0.035
          const size = proximity > 0 ? 1.5 + proximity * 2 : 1.2

          ctx.beginPath()
          ctx.arc(x, y, size, 0, Math.PI * 2)
          ctx.fillStyle = `rgba(${rgb},${alpha})`
          ctx.fill()

          if (proximity > 0.2) {
            ctx.strokeStyle = `rgba(${rgb},${proximity * 0.15})`
            ctx.lineWidth = 0.5
            if (col < cols - 1) {
              ctx.beginPath()
              ctx.moveTo(x, y)
              ctx.lineTo((col + 1) * spacing + wave, baseY + wave * 0.6)
              ctx.stroke()
            }
            if (row < rows - 1) {
              ctx.beginPath()
              ctx.moveTo(x, y)
              ctx.lineTo(baseX + wave, (row + 1) * spacing + wave * 0.6)
              ctx.stroke()
            }
          }
        }
      }
      if (!reduce) raf = requestAnimationFrame(draw)
    }

    const onMouseMove = (e: MouseEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.active = true; if (reduce) draw() }
    const onMouseOut = (e: MouseEvent) => { if (!e.relatedTarget) { mouse.active = false; if (reduce) draw() } }
    const onTouch = (e: TouchEvent) => {
      if (!e.touches.length) return
      mouse.x = e.touches[0].clientX; mouse.y = e.touches[0].clientY; mouse.active = true
    }
    const onTouchEnd = () => { mouse.active = false }
    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden && !reduce) raf = requestAnimationFrame(draw)
    }

    readColor()
    resize()
    if (!reduce) raf = requestAnimationFrame(draw)

    const mo = new MutationObserver(() => { readColor(); if (reduce) draw() })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    window.addEventListener('resize', resize)
    window.addEventListener('orientationchange', resize)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseout', onMouseOut)
    window.addEventListener('touchstart', onTouch, { passive: true })
    window.addEventListener('touchmove', onTouch, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelAnimationFrame(raf)
      mo.disconnect()
      window.removeEventListener('resize', resize)
      window.removeEventListener('orientationchange', resize)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseout', onMouseOut)
      window.removeEventListener('touchstart', onTouch)
      window.removeEventListener('touchmove', onTouch)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', display: 'block', pointerEvents: 'none', zIndex: 0 }}
    />
  )
}
