import { createPortal } from 'react-dom';

import { star } from './StarBall.jsx';

// Valores fixos: parecem aleatórios, mas não mudam a cada renderização.
const STARS = Array.from({ length: 22 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 8 + ((i * 7) % 5) * 3,
  time: 11 + ((i * 5) % 9) * 1.5,
  delay: -((i * 13) % 22),
  opacity: 0.3 + ((i * 3) % 5) * 0.12,
}));

/** Fundo das telas de entrada: holofotes balançando e estrelas subindo. */
export default function IntroBackdrop() {
  // Vai direto no <body> para cobrir a tela inteira, mesmo chamado de dentro de um card.
  return createPortal(
    <div className="intro-backdrop" aria-hidden="true">
      <div className="intro-beam intro-beam-left" />
      <div className="intro-beam intro-beam-right" />
      {STARS.map((s, i) => (
        <svg
          key={i}
          viewBox="-10 -10 20 20"
          width={s.size}
          height={s.size}
          style={{ left: `${s.left}%`, '--t': `${s.time}s`, '--d': `${s.delay}s`, '--o': s.opacity }}
        >
          <polygon points={star(0, 0, 10)} fill="#fff" />
        </svg>
      ))}
    </div>,
    document.body
  );
}
