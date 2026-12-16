import { useEffect, useRef } from 'react';

import useReducedMotion from './useReducedMotion.js';

// vermelho Omega, branco e dourado
const CORES = ['#D63A56', '#9B142D', '#FFFFFF', '#F2C14E', '#FFE19A', '#F2C14E', '#FF8095'];

/**
 * Chuva de confetes em canvas: uma rajada forte vinda dos lados e do topo,
 * seguida de um chuvisco que se encerra sozinho.
 */
export default function Confete({ atraso = 0 }) {
  const ref = useRef(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return undefined;
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const parts = [];
    const spawn = (kind) => {
      const side = kind === 'L' ? 0 : kind === 'R' ? w : Math.random() * w;
      const up = kind === 'T';
      parts.push({
        x: side,
        y: up ? -20 : h * (0.55 + Math.random() * 0.25),
        vx: kind === 'L' ? 6 + Math.random() * 12 : kind === 'R' ? -6 - Math.random() * 12 : (Math.random() - 0.5) * 3,
        vy: up ? 1 + Math.random() * 3 : -(10 + Math.random() * 14),
        s: 7 + Math.random() * 9,
        rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 0.35,
        flip: Math.random() * 6.28,
        c: CORES[(Math.random() * CORES.length) | 0],
        round: Math.random() > 0.7,
      });
    };

    let raf = 0;
    let started = 0;
    let last = 0;
    let trickleUntil = 0;
    const timer = setTimeout(() => {
      for (let i = 0; i < 90; i += 1) spawn('L');
      for (let i = 0; i < 90; i += 1) spawn('R');
      for (let i = 0; i < 80; i += 1) spawn('T');
      started = performance.now();
      trickleUntil = started + 6000;
      raf = requestAnimationFrame(tick);
    }, atraso * 1000);

    function tick(now) {
      const dt = Math.min(2, (now - (last || now)) / 16.7);
      last = now;
      if (now < trickleUntil && Math.random() < 0.5 * dt) spawn('T');
      ctx.clearRect(0, 0, w, h);
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.vy += 0.32 * dt;
        p.vx *= 0.992;
        p.vy *= 0.992;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.flip += 0.12 * dt;
        if (p.y > h + 30) {
          parts.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.flip));
        ctx.fillStyle = p.c;
        if (p.round) {
          ctx.beginPath();
          ctx.arc(0, 0, p.s / 2.4, 0, 6.283);
          ctx.fill();
        } else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
        ctx.restore();
      }
      if (parts.length || now < trickleUntil) raf = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, w, h);
    }

    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [atraso, reduced]);

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 z-30 h-full w-full" aria-hidden="true" />;
}
