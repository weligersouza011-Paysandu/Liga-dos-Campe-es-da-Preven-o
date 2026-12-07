import { useState } from 'react';
import { Check, Link2, X } from 'lucide-react';

/**
 * Puzzle PAIR_MATCH — pareamento Risco × Controle (por toque).
 * Fluxo: tocar num risco (fica ativo) e depois tocar no controle correspondente.
 * Tocar num risco já pareado o desfaz.
 */
export default function PairMatchPuzzle({ puzzle, value, onChange, disabled = false }) {
  const riscos = Array.isArray(puzzle?.riscos) ? puzzle.riscos : [];
  const controles = Array.isArray(puzzle?.controles) ? puzzle.controles : [];
  const respostas = Array.isArray(value?.respostas) ? value.respostas : [];
  const [activeRisco, setActiveRisco] = useState(null);

  const controlOf = (risco) => respostas.find((r) => r.risco === risco)?.controle || null;
  const riscoOf = (controle) => respostas.find((r) => r.controle === controle)?.risco || null;

  const selectRisco = (risco) => {
    if (disabled) return;
    setActiveRisco((prev) => (prev === risco ? null : risco));
  };

  const assign = (controle) => {
    if (disabled || !activeRisco) return;
    const next = respostas.filter((r) => r.risco !== activeRisco && r.controle !== controle);
    next.push({ risco: activeRisco, controle });
    onChange({ respostas: next });
    setActiveRisco(null);
  };

  const unmatch = (risco) => {
    if (disabled) return;
    onChange({ respostas: respostas.filter((r) => r.risco !== risco) });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-silver/70">
        Toque em um item de <strong className="text-white">cima</strong> e depois no seu <strong className="text-white">par</strong> embaixo.
      </p>

      {/* Coluna de riscos */}
      <div className="flex flex-col gap-2">
        <p className="text-xs uppercase tracking-widest text-silver/60">Itens</p>
        {riscos.map((risco) => {
          const linked = controlOf(risco);
          const active = activeRisco === risco;
          return (
            <button
              key={risco}
              type="button"
              disabled={disabled}
              onClick={() => (linked ? unmatch(risco) : selectRisco(risco))}
              className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition active:scale-[0.99] ${
                active ? 'border-electric bg-electric/15' : linked ? 'border-safe/50 bg-safe/10' : 'border-night-600 bg-night-900/60'
              }`}
            >
              <span className="flex items-center gap-2">
                <span
                  className={`display flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    linked ? 'bg-safe text-night-900' : active ? 'bg-electric text-white' : 'bg-night-800 text-silver/60'
                  }`}
                >
                  {linked ? <Check className="h-3.5 w-3.5" /> : '?'}
                </span>
                <span className="text-sm font-semibold text-white">{risco}</span>
                {linked && !disabled && <X className="ml-auto h-4 w-4 text-silver/50" />}
              </span>
              <span className={`pl-8 text-xs ${linked ? 'text-safe' : 'text-silver/50'}`}>
                {linked || (active ? 'Agora toque no par correto abaixo' : 'Toque para escolher o par')}
              </span>
            </button>
          );
        })}
      </div>

      {/* Coluna de controles */}
      <div className="flex flex-col gap-2">
        <p className="text-xs uppercase tracking-widest text-silver/60">Pares</p>
        {controles.map((controle) => {
          const linkedTo = riscoOf(controle);
          return (
            <button
              key={controle}
              type="button"
              disabled={disabled || !activeRisco}
              onClick={() => assign(controle)}
              className={`flex items-start gap-2 rounded-xl border p-3 text-left transition ${
                linkedTo ? 'border-safe/40 bg-safe/5' : 'border-night-600 bg-night-900/60'
              } ${!activeRisco && !disabled ? 'opacity-60' : ''} ${
                activeRisco ? 'hover:border-electric/60 active:scale-[0.99]' : ''
              }`}
            >
              <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-electric-light" />
              <span className="flex-1">
                <span className="block text-sm text-silver/90">{controle}</span>
                {linkedTo && <span className="text-[11px] text-safe">ligado a: {linkedTo}</span>}
              </span>
            </button>
          );
        })}
      </div>

      <p className="text-center text-xs text-silver/50">
        {respostas.length}/{riscos.length} itens ligados
      </p>
    </div>
  );
}
