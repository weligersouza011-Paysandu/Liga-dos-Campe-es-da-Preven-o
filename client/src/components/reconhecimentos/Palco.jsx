import { useEffect, useRef, useState } from 'react';

import useReducedMotion from './useReducedMotion.js';

// vermelho, branco e dourado (identidade Omega)
const CORES = ['255,224,140', '255,214,120', '255,255,255', '255,150,165', '242,193,78'];

/**
 * Fundo de palco: gradiente escuro, holofotes em movimento (CSS) e
 * partículas douradas flutuando (canvas, com teto de 1.5x de pixel ratio).
 */
export default function Palco({ intensidade = 1 }) {
  const ref = useRef(null);
  const reduced = useReducedMotion();
  const [videoOk, setVideoOk] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    let raf = 0;
    let parts = [];

    const make = (anywhere) => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 10,
      r: 0.8 + Math.random() * 2.6,
      vy: 0.15 + Math.random() * 0.55,
      vx: (Math.random() - 0.5) * 0.25,
      a: 0.25 + Math.random() * 0.65,
      c: CORES[(Math.random() * CORES.length) | 0],
      ph: Math.random() * 6.28,
      tw: 0.5 + Math.random() * 1.5,
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(90, (w * h) / 22000) * intensidade);
      parts = Array.from({ length: n }, () => make(true));
    };

    const draw = (t) => {
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        if (!reduced) {
          p.y -= p.vy;
          p.x += p.vx + Math.sin(t / 1800 + p.ph) * 0.15;
          if (p.y < -10) Object.assign(p, make(false));
        }
        const tw = 0.55 + 0.45 * Math.sin(t / 1000 * p.tw + p.ph);
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
        g.addColorStop(0, `rgba(${p.c},${p.a * tw})`);
        g.addColorStop(1, `rgba(${p.c},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 4, 0, 6.283);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };

    resize();
    window.addEventListener('resize', resize);
    if (reduced) draw(0), cancelAnimationFrame(raf);
    else raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [reduced, intensidade]);

  return (
    <div className="rc-palco cer-tema" aria-hidden="true">
      <div className="rc-palco-glow" />
      {/* Fundo de palco opcional (Google Flow): coloque client/public/palco-reconhecimentos.mp4. Sem o arquivo, nada aparece. */}
      {!reduced && (
        <video
          src="/palco-reconhecimentos.mp4"
          autoPlay
          loop
          muted
          playsInline
          onCanPlay={() => setVideoOk(true)}
          onError={() => setVideoOk(false)}
          className="absolute inset-0 h-full w-full object-cover transition-opacity duration-1000"
          style={{ opacity: videoOk ? 0.55 : 0 }}
        />
      )}
      <div className="rc-beam rc-beam-a" />
      <div className="rc-beam rc-beam-b" />
      <div className="rc-beam rc-beam-c" />
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
      <div className="rc-vinheta" />
    </div>
  );
}
