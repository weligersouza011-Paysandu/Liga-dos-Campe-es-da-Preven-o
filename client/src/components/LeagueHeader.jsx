import { ShieldCheck } from 'lucide-react';

import StarBall from './StarBall.jsx';

/**
 * Cabeçalho de identidade da Liga:
 * selo "Liga dos Campeões da Prevenção • Omega Service" + badge "Guarda Alta".
 *
 * @param {object}  props
 * @param {'sm'|'md'|'lg'} [props.size]  escala do cabeçalho
 * @param {React.ReactNode} [props.right] conteúdo extra à direita (ex.: status)
 * @param {boolean} [props.shine]  anima a entrada e o brilho do título (telas de entrada)
 */
export default function LeagueHeader({ size = 'md', right = null, shine = false }) {
  const scale = {
    sm: { title: 'text-base', sub: 'text-[10px]', icon: 'h-8 w-8', badge: 'text-[10px]' },
    md: { title: 'text-xl', sub: 'text-[11px]', icon: 'h-10 w-10', badge: 'text-xs' },
    lg: { title: 'text-3xl', sub: 'text-sm', icon: 'h-14 w-14', badge: 'text-sm' },
  }[size];

  return (
    <header className={`flex w-full items-center justify-between gap-4 ${shine ? 'anim-intro' : ''}`}>
      <div className="flex items-center gap-3">
        {size !== 'sm' && <StarBall className={`${scale.icon} shrink-0 drop-shadow-lg`} />}
        <img src="/omega-logo.png" alt="Omega Service" className={`${scale.icon} box-content shrink-0 rounded-2xl bg-white object-contain p-1.5`} />
        <div className="leading-tight">
          <p className={`liga-title ${scale.title} ${shine ? 'title-shine' : ''}`}>
            Liga dos Campeões da Prevenção
          </p>
          <p className={`${scale.sub} font-medium uppercase tracking-[0.22em] text-silver/70`}>
            Omega Service
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {right}
        <span className={`badge ${scale.badge} ${size === 'sm' ? '!hidden' : ''} border-electric/50 bg-electric/15 text-electric-light`}>
          <ShieldCheck className="h-3.5 w-3.5" />
          Guarda Alta
        </span>
      </div>
    </header>
  );
}
