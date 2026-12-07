import { useMemo } from 'react';

const COLORS = ['#F59E0B', '#38BDF8', '#10B981', '#FFFFFF', '#EF4444', '#FBBF24'];

/**
 * Chuva de confete decorativa (ex.: acerto na rodada).
 * Puro CSS, sem dependências; some quando o usuário pede menos movimento.
 *
 * @param {object} props
 * @param {number} [props.count] quantidade de pedaços
 */
export default function Confetti({ count = 28 }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        delay: Math.random() * 0.35,
        duration: 1.2 + Math.random() * 0.9,
        dx: Math.round((Math.random() - 0.5) * 140),
        rot: Math.round(Math.random() * 900 - 450),
        round: Math.random() > 0.65,
        color: COLORS[i % COLORS.length],
      })),
    [count]
  );

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti-piece"
          style={{
            left: `${p.left}%`,
            background: p.color,
            animationDelay: `${p.delay}s`,
            animationDuration: `${p.duration}s`,
            borderRadius: p.round ? '9999px' : '2px',
            '--dx': `${p.dx}px`,
            '--rot': `${p.rot}deg`,
          }}
        />
      ))}
    </div>
  );
}
