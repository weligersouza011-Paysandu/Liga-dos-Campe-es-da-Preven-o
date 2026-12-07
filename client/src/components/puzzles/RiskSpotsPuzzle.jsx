import { Check, ShieldAlert } from 'lucide-react';

/**
 * Puzzle RISK_SPOTS — raio-X / seleção de pontos críticos.
 * O jogador toca nos desvios/barreiras críticas que devem ser neutralizados
 * antes de liberar a atividade (multi-seleção).
 */
export default function RiskSpotsPuzzle({ puzzle, value, onChange, disabled = false }) {
  const itens = Array.isArray(puzzle?.itens) ? puzzle.itens : [];
  const selected = Array.isArray(value?.selecionados) ? value.selecionados : [];

  const toggle = (item) => {
    if (disabled) return;
    const has = selected.includes(item);
    onChange({ selecionados: has ? selected.filter((s) => s !== item) : [...selected, item] });
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-silver/70">
        Toque nos <strong className="text-white">pontos críticos</strong> que devem ser neutralizados antes de
        liberar a atividade.
      </p>

      {itens.map((item, i) => {
        const on = selected.includes(item);
        return (
          <button
            key={`${item}-${i}`}
            type="button"
            disabled={disabled}
            onClick={() => toggle(item)}
            className={`flex items-start gap-3 rounded-xl border p-3 text-left transition active:scale-[0.99] ${
              on ? 'border-warning bg-warning/15' : 'border-night-600 bg-night-900/60 hover:border-warning/50'
            }`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                on ? 'border-warning bg-warning text-night-900' : 'border-night-600 bg-night-800 text-silver/50'
              }`}
            >
              {on ? <Check className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
            </span>
            <span className={`pt-0.5 text-sm ${on ? 'text-white' : 'text-silver/85'}`}>{item}</span>
          </button>
        );
      })}

      <p className="text-center text-xs text-silver/50">
        {selected.length} selecionado(s) · escolha apenas os desvios críticos
      </p>
    </div>
  );
}
