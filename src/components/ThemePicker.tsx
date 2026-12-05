import { useEffect, useRef, useState } from 'react'
import { Palette } from 'lucide-react'
import { THEMES, useTheme, type PulseTheme } from '../hooks/useTheme'

const LABELS: Record<PulseTheme, { name: string; swatch: string }> = {
  violet: { name: 'Violet', swatch: 'linear-gradient(135deg,#7c3aed,#a78bfa)' },
  ocean: { name: 'Ocean', swatch: 'linear-gradient(135deg,#0284c7,#38bdf8)' },
  emerald: { name: 'Emerald', swatch: 'linear-gradient(135deg,#059669,#34d399)' },
  rose: { name: 'Rose', swatch: 'linear-gradient(135deg,#e11d48,#fb7185)' },
}

export default function ThemePicker() {
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        aria-label="Change theme"
        aria-haspopup="menu"
        aria-expanded={open}
        className={`grid h-10 w-10 place-items-center rounded-xl border border-[var(--border)] bg-[var(--input)] transition-colors hover:text-[var(--acc)] ${open ? 'text-[var(--acc)] border-[var(--acc)]' : 'text-[var(--muted)]'}`}
      >
        <Palette className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 min-w-[160px] rounded-2xl border border-[var(--border)] bg-[#0e0b1a] p-1.5 shadow-2xl animate-scale-in">
          {THEMES.map(t => (
            <button
              key={t}
              role="menuitemradio"
              aria-checked={theme === t}
              onClick={() => { setTheme(t); setOpen(false) }}
              className={`flex h-10 w-full items-center gap-2.5 rounded-xl px-2.5 text-sm transition-colors hover:bg-[var(--sel)] ${theme === t ? 'text-[var(--acc)]' : 'text-[var(--text)]'}`}
            >
              <span className="h-3.5 w-3.5 rounded-full" style={{ background: LABELS[t].swatch }} />
              {LABELS[t].name}
              {theme === t && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--acc)]" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
