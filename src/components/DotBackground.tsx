import { useEffect, useRef } from 'react';

/** Faint dot network that lights up around the pointer / finger. Put once at the app root. */
export default function DotBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, raf = 0, mx = -999, my = -999, color = '#b36bff';
    let pts: { x: number; y: number; r: number; ph: number }[] = [];
    let links: [number, number][] = [];

    const readColor = () => {
      color = getComputedStyle(document.documentElement).getPropertyValue('--dot').trim() || color;
    };

    const build = () => {
      const dpr = window.devicePixelRatio || 1;
      w = window.innerWidth; h = window.innerHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const sp = w < 600 ? 52 : 58;
      const cols = Math.ceil(w / sp) + 1, rows = Math.ceil(h / sp) + 1;
      pts = []; links = [];
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++)
          pts.push({ x: c * sp + (rnd() - 0.5) * 32, y: r * sp + (rnd() - 0.5) * 32,
                     r: [1.5, 2, 2, 2.5, 3, 3.5][Math.floor(rnd() * 6)], ph: rnd() * 6.28 });
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++)
          for (const [dr, dc] of [[0, 1], [1, 0], [1, 1]])
            if (r + dr < rows && c + dc < cols && rnd() < 0.55)
              links.push([r * cols + c, (r + dr) * cols + c + dc]);
    };

    const draw = (t: number) => {
      ctx.clearRect(0, 0, w, h);
      const R = w < 600 ? 150 : 250;
      const near = (x: number, y: number) => Math.max(0, 1 - Math.hypot(x - mx, y - my) / R);
      if (mx > -900) {
        const g = ctx.createRadialGradient(mx, my, 0, mx, my, R * 1.2);
        g.addColorStop(0, color + '33'); g.addColorStop(1, color + '00');
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      }
      ctx.strokeStyle = color; ctx.lineWidth = 1;
      for (const [a, b] of links) {
        const i = near(pts[a].x, pts[a].y);
        ctx.globalAlpha = 0.02 + i * 0.3;
        ctx.beginPath(); ctx.moveTo(pts[a].x, pts[a].y); ctx.lineTo(pts[b].x, pts[b].y); ctx.stroke();
      }
      ctx.fillStyle = color;
      for (const p of pts) {
        const i = near(p.x, p.y);
        const tw = reduce ? 1 : 0.65 + 0.35 * Math.sin(t / 900 + p.ph);
        ctx.globalAlpha = 0.07 + 0.93 * i * tw;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + i * 0.4), 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!reduce) raf = requestAnimationFrame(draw);
    };

    const move = (e: PointerEvent) => { mx = e.clientX; my = e.clientY; if (reduce) draw(0); };
    const leave = () => { mx = my = -999; if (reduce) draw(0); };
    const resize = () => { build(); draw(0); };

    readColor(); build(); raf = requestAnimationFrame(draw);
    const mo = new MutationObserver(() => { readColor(); if (reduce) draw(0); });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerleave', leave);
    window.addEventListener('pointerup', leave);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf); mo.disconnect();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerleave', leave);
      window.removeEventListener('pointerup', leave);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true"
    style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }} />;
}
