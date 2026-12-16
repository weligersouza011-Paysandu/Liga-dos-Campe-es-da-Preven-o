import { useId } from 'react';

/** Estrela de 5 pontas (pontos para um viewBox 0 0 100 100). */
const STAR = '50,6 61.8,36.5 94.5,38.4 69,59 77.6,90.6 50,72.8 22.4,90.6 31,59 5.5,38.4 38.2,36.5';

function Defs({ id }) {
  return (
    <defs>
      <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#FFF1C2" />
        <stop offset="0.35" stopColor="#F5C94F" />
        <stop offset="0.7" stopColor="#D79A1F" />
        <stop offset="1" stopColor="#9A6208" />
      </linearGradient>
      <linearGradient id={`${id}-gold2`} x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stopColor="#B8801A" />
        <stop offset="0.5" stopColor="#FFE08A" />
        <stop offset="1" stopColor="#C98F1E" />
      </linearGradient>
      <linearGradient id={`${id}-blue`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#C8304D" />
        <stop offset="1" stopColor="#9B142D" />
      </linearGradient>
      <linearGradient id={`${id}-glint`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#fff" stopOpacity="0" />
        <stop offset="0.5" stopColor="#fff" stopOpacity="0.85" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
    </defs>
  );
}

/** Brilho que atravessa a peça, recortado pela silhueta. */
function Glint({ id, clip, w, h }) {
  return (
    <g clipPath={`url(#${id}-${clip})`}>
      <rect className="rc-glint" x={-w * 0.4} y={-h * 0.1} width={w * 0.28} height={h * 1.2} fill={`url(#${id}-glint)`} />
    </g>
  );
}

const CUP = 'M52 28 H148 V78 C148 116 126 138 100 144 C74 138 52 116 52 78 Z';

/** Troféu original: taça com alças, haste e base. */
export function Trofeu({ className = '' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 200 240" className={className} role="img" aria-label="Troféu">
      <Defs id={id} />
      <clipPath id={`${id}-clip`}>
        <path d={CUP} />
        <rect x="90" y="142" width="20" height="40" />
        <path d="M70 180 H130 V200 H70 Z M56 198 H144 V218 H56 Z" />
      </clipPath>
      {/* alças */}
      <path d="M52 44 H30 C20 44 20 56 24 68 C30 88 44 98 60 102" fill="none" stroke={`url(#${id}-gold2)`} strokeWidth="9" strokeLinecap="round" />
      <path d="M148 44 H170 C180 44 180 56 176 68 C170 88 156 98 140 102" fill="none" stroke={`url(#${id}-gold2)`} strokeWidth="9" strokeLinecap="round" />
      {/* taça */}
      <path d={CUP} fill={`url(#${id}-gold)`} />
      <path d="M52 28 H148 V38 H52 Z" fill="#FFF1C2" opacity="0.55" />
      <path d="M62 40 C62 80 74 112 96 132 C74 122 60 100 60 70 Z" fill="#fff" opacity="0.35" />
      {/* haste e base */}
      <rect x="91" y="142" width="18" height="38" fill={`url(#${id}-gold2)`} />
      <ellipse cx="100" cy="150" rx="17" ry="7" fill={`url(#${id}-gold)`} />
      <path d="M70 180 H130 L124 200 H76 Z" fill={`url(#${id}-gold)`} />
      <path d="M56 198 H144 V218 H56 Z" fill={`url(#${id}-gold2)`} />
      <rect x="56" y="198" width="88" height="4" fill="#FFF1C2" opacity="0.5" />
      {/* estrela na taça */}
      <g transform="translate(76 46) scale(0.48)">
        <polygon points={STAR} fill="#7A4B05" opacity="0.85" />
        <polygon points={STAR} fill="#FFF1C2" transform="translate(-2 -2)" opacity="0.9" />
      </g>
      <Glint id={id} clip="clip" w={200} h={240} />
    </svg>
  );
}

/** Medalha original: fita vermelha Omega e disco dourado com estrela. */
export function Medalha({ className = '' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 200 240" className={className} role="img" aria-label="Medalha de ouro">
      <Defs id={id} />
      <clipPath id={`${id}-clip`}>
        <circle cx="100" cy="150" r="64" />
      </clipPath>
      {/* fita */}
      <path d="M52 6 H104 L132 100 H86 Z" fill={`url(#${id}-blue)`} />
      <path d="M148 6 H96 L68 100 H114 Z" fill="#fff" opacity="0.92" />
      <path d="M96 6 H104 L132 100 H124 Z" fill="#6E0F20" opacity="0.55" />
      {/* disco */}
      <circle cx="100" cy="150" r="64" fill={`url(#${id}-gold2)`} />
      <circle cx="100" cy="150" r="56" fill={`url(#${id}-gold)`} />
      <circle cx="100" cy="150" r="46" fill="none" stroke="#FFF1C2" strokeWidth="2.5" strokeDasharray="2 5" opacity="0.8" />
      <g transform="translate(66 116) scale(0.68)">
        <polygon points={STAR} fill="#7A4B05" opacity="0.8" transform="translate(2 3)" />
        <polygon points={STAR} fill="#FFF8DC" />
      </g>
      <path d="M58 128 C66 100 92 90 118 94 C92 100 72 116 66 140 Z" fill="#fff" opacity="0.35" />
      <Glint id={id} clip="clip" w={200} h={240} />
    </svg>
  );
}

/** Estrela original com facetas e brilho. */
export function Estrela({ className = '' }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label="Estrela de ouro">
      <Defs id={id} />
      <clipPath id={`${id}-clip`}>
        <polygon points={STAR} />
      </clipPath>
      <polygon points={STAR} fill={`url(#${id}-gold)`} stroke="#FFE9A8" strokeWidth="2" strokeLinejoin="round" />
      <polygon points="50,6 61.8,36.5 50,50 38.2,36.5" fill="#fff" opacity="0.4" />
      <polygon points="94.5,38.4 69,59 50,50 61.8,36.5" fill="#000" opacity="0.1" />
      <polygon points="77.6,90.6 50,72.8 50,50 69,59" fill="#000" opacity="0.2" />
      <polygon points="22.4,90.6 31,59 50,50 50,72.8" fill="#000" opacity="0.12" />
      <polygon points="5.5,38.4 38.2,36.5 50,50 31,59" fill="#fff" opacity="0.18" />
      <Glint id={id} clip="clip" w={100} h={100} />
    </svg>
  );
}

export const EMBLEMAS = [Trofeu, Medalha, Estrela];
