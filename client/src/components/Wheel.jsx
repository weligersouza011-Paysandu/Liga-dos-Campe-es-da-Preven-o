import { useEffect, useState } from 'react';

import { TEMAS, temaInfo } from '../constants/temas.js';
import socket from '../services/socket.js';
import StarBall from './StarBall.jsx';

const SLICE = 360 / TEMAS.length;
const point = (angle, radius) => {
  const rad = ((angle - 90) * Math.PI) / 180;
  return [100 + radius * Math.cos(rad), 100 + radius * Math.sin(rad)];
};

/** Roleta. `rotation` em graus; `durationMs` controla a desaceleração. */
export default function Wheel({ rotation = 0, durationMs = 0, className = '' }) {
  return (
    <div className={`relative aspect-square ${className}`}>
      <svg
        viewBox="0 0 200 200"
        className="h-full w-full drop-shadow-2xl"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: durationMs ? `transform ${durationMs}ms cubic-bezier(0.12, 0.7, 0.1, 1)` : 'none',
        }}
        role="img"
        aria-label={`Roleta: ${TEMAS.map((t) => t.label).join(', ')}`}
      >
        <circle cx="100" cy="100" r="99" fill="#c9d6f2" />
        {TEMAS.map((tema, i) => {
          const [x1, y1] = point(i * SLICE, 94);
          const [x2, y2] = point((i + 1) * SLICE, 94);
          const Icon = tema.icon;
          return (
            <g key={tema.value}>
              <path d={`M100 100 L${x1} ${y1} A94 94 0 0 1 ${x2} ${y2} Z`} fill={tema.color} stroke="#fff" strokeWidth="1.5" />
              <g transform={`rotate(${i * SLICE + SLICE / 2} 100 100)`}>
                <Icon x="87" y="18" width="26" height="26" color="#fff" strokeWidth={2.2} />
                <text x="100" y="56" textAnchor="middle" fill="#fff" fontSize={tema.label.length > 8 ? 7.5 : 9} fontWeight="700">
                  {tema.label.toUpperCase()}
                </text>
              </g>
            </g>
          );
        })}
        <circle cx="100" cy="100" r="27" fill="#fff" />
        <StarBall x="75" y="75" width="50" height="50" />
      </svg>
      {/* ponteiro */}
      <span className="absolute left-1/2 top-[-2%] h-0 w-0 -translate-x-1/2 border-x-[16px] border-t-[30px] border-x-transparent border-t-white drop-shadow-lg" />
    </div>
  );
}

/** Tela cheia exibida em todos os aparelhos enquanto a roleta gira. */
export function SpinOverlay() {
  const [spin, setSpin] = useState(null);
  const [rotation, setRotation] = useState(0);
  const [stopped, setStopped] = useState(false);

  useEffect(() => {
    let timers = [];
    const onSpin = (payload) => {
      timers.forEach(clearTimeout);
      const index = TEMAS.findIndex((t) => t.value === payload.tema);
      setStopped(false);
      setRotation(0);
      setSpin(payload);
      timers = [
        // 6 voltas + posição que deixa o tema sorteado sob o ponteiro.
        setTimeout(() => setRotation(360 * 6 - (index * SLICE + SLICE / 2)), 60),
        setTimeout(() => {
          setStopped(true);
          navigator.vibrate?.(200);
        }, payload.durationMs),
        setTimeout(() => setSpin(null), payload.durationMs + payload.holdMs),
      ];
    };
    socket.on('wheel:spin', onSpin);
    return () => {
      timers.forEach(clearTimeout);
      socket.off('wheel:spin', onSpin);
    };
  }, []);

  if (!spin) return null;
  const tema = temaInfo(spin.tema);

  return (
    <div className="quiz-bg fixed inset-0 z-50 flex flex-col items-center justify-center gap-8 p-6" aria-live="polite">
      <p className="display text-3xl font-bold text-white">Girando a roleta…</p>
      <Wheel rotation={rotation} durationMs={spin.durationMs - 200} className="w-[min(85vw,60vh)]" />
      <p
        className={`display rounded-full px-8 py-3 text-3xl font-bold text-white shadow-xl ${stopped ? 'anim-pop' : 'invisible'}`}
        style={{ backgroundColor: tema.color }}
      >
        {tema.label}
      </p>
    </div>
  );
}

/** Selo do tema da pergunta. */
export function TemaBadge({ tema, className = '' }) {
  const info = temaInfo(tema);
  const Icon = info.icon;
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-bold text-white shadow ${className}`} style={{ backgroundColor: info.color }}>
      <Icon className="h-[1.2em] w-[1.2em]" />
      {info.label}
    </span>
  );
}
