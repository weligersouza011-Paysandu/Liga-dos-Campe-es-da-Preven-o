/** Bola de estrelas própria da Liga da Prevenção (desenho original). */
export const star = (cx, cy, r, rot = 0) =>
  Array.from({ length: 10 }, (_, i) => {
    const a = ((i * 36 + rot - 90) * Math.PI) / 180;
    const d = i % 2 ? r * 0.42 : r;
    return `${cx + d * Math.cos(a)},${cy + d * Math.sin(a)}`;
  }).join(' ');

// Uma estrela central e cinco em volta, achatadas nas bordas para dar volume.
const AROUND = [0, 72, 144, 216, 288];

export default function StarBall({ className = '', ...props }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true" {...props}>
      <defs>
        <radialGradient id="ball" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#3f7be0" />
          <stop offset="0.55" stopColor="#0d2a78" />
          <stop offset="1" stopColor="#020a2e" />
        </radialGradient>
        <clipPath id="ball-clip">
          <circle cx="50" cy="50" r="46" />
        </clipPath>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#ball)" />
      <g clipPath="url(#ball-clip)" fill="#fff">
        <polygon points={star(50, 50, 19)} />
        {AROUND.map((angle) => (
          <g key={angle} transform={`rotate(${angle} 50 50) translate(50 14) scale(1 0.7)`}>
            <polygon points={star(0, 0, 17, 180)} />
          </g>
        ))}
      </g>
      <circle cx="50" cy="50" r="46" fill="none" stroke="#c9d6f2" strokeWidth="1.5" />
    </svg>
  );
}
