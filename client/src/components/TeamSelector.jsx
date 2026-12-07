import { Users } from 'lucide-react';

/**
 * Escudo estilizado de um time (SVG), usado na escalação e no telão.
 * As cores vêm do registro do time (`color` / `secondaryColor`).
 */
export function TeamShield({ team, size = 44 }) {
  const primary = team?.color || '#2563EB';
  const secondary = team?.secondaryColor || '#FFFFFF';
  const sigla = team?.sigla || 'LIGA';
  const textColor = contrastColor(primary);

  return (
    <svg
      viewBox="0 0 44 50"
      width={size}
      height={(size * 50) / 44}
      role="img"
      aria-label={`Escudo ${team?.name || ''}`}
    >
      <path
        d="M22 2 L41 9 V25 C41 37 32 44 22 48 C12 44 3 37 3 25 V9 Z"
        fill={primary}
        stroke={secondary}
        strokeWidth="2.5"
      />
      <text
        x="22"
        y="30"
        textAnchor="middle"
        fontFamily="'Chakra Petch', system-ui, sans-serif"
        fontSize="14"
        fontWeight="700"
        fill={textColor}
      >
        {sigla}
      </text>
    </svg>
  );
}

/** Escolhe preto ou branco conforme o brilho da cor de fundo. */
export function contrastColor(hex) {
  const value = String(hex || '').replace('#', '');
  if (value.length !== 6) return '#FFFFFF';
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 150 ? '#0A0F1C' : '#FFFFFF';
}

/**
 * Grade de escolha do Time do Coração com sigla, cores e torcedores em campo.
 *
 * @param {object} props
 * @param {Array}  props.teams       lista de times
 * @param {number} [props.selectedId] time selecionado
 * @param {(teamId:number)=>void} [props.onSelect]
 * @param {boolean} [props.disabled]
 */
export default function TeamSelector({ teams = [], selectedId = null, onSelect, disabled = false }) {
  if (teams.length === 0) {
    return (
      <p className="rounded-xl border border-night-600 bg-night-700/60 p-4 text-center text-sm text-silver/70">
        Carregando os times do coração...
      </p>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {teams.map((team) => {
        const isSelected = selectedId === team.id;
        return (
          <button
            key={team.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect?.(team.id)}
            aria-pressed={isSelected}
            className={`flex flex-col items-center gap-2 rounded-2xl border p-3 text-center transition disabled:opacity-60 ${
              isSelected
                ? 'border-gold bg-gold/10 ring-2 ring-gold/60'
                : 'border-night-600 bg-night-700/70 hover:border-electric/60 hover:bg-night-700'
            }`}
          >
            <TeamShield team={team} size={40} />
            <span className="display text-sm font-semibold leading-tight text-white">{team.name}</span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-silver/70">
              <Users className="h-3 w-3" />
              {team.fans} torcedor{team.fans === 1 ? '' : 'es'}
            </span>
          </button>
        );
      })}
    </div>
  );
}
