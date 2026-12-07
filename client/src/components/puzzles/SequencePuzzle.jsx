import { useMemo } from 'react';
import { ArrowUp, RotateCcw, X } from 'lucide-react';

/**
 * Puzzle SEQUENCE — ordenação por toque (sem drag-and-drop).
 * O jogador toca os cartões na ordem correta do procedimento seguro.
 * Tocar num passo já escolhido o remove; "Limpar" zera a sequência.
 */
export default function SequencePuzzle({ puzzle, value, onChange, disabled = false }) {
  const itens = Array.isArray(puzzle?.itens) ? puzzle.itens : [];
  const ordered = Array.isArray(value?.ordem) ? value.ordem : [];

  // Passos ainda não usados (respeita duplicatas por contagem).
  const remaining = useMemo(() => {
    const pool = [...itens];
    for (const used of ordered) {
      const idx = pool.indexOf(used);
      if (idx >= 0) pool.splice(idx, 1);
    }
    return pool;
  }, [itens, ordered]);

  const add = (item) => {
    if (disabled) return;
    onChange({ ordem: [...ordered, item] });
  };
  const removeAt = (index) => {
    if (disabled) return;
    onChange({ ordem: ordered.filter((_, i) => i !== index) });
  };
  const clear = () => {
    if (disabled) return;
    onChange({ ordem: [] });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-silver/70">
        Toque nos cartões na <strong className="text-white">ordem correta</strong> do procedimento seguro.
      </p>

      {/* Sequência montada */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <p className="text-xs uppercase tracking-widest text-silver/60">
            Sua sequência ({ordered.length}/{itens.length})
          </p>
          {ordered.length > 0 && !disabled && (
            <button
              type="button"
              onClick={clear}
              className="inline-flex items-center gap-1 text-xs text-silver/70 hover:text-danger"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Limpar
            </button>
          )}
        </div>

        {ordered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-night-600 bg-night-900/40 px-3 py-4 text-center text-sm text-silver/50">
            Nenhum passo selecionado ainda.
          </p>
        ) : (
          ordered.map((item, i) => (
            <button
              key={`${item}-${i}`}
              type="button"
              disabled={disabled}
              onClick={() => removeAt(i)}
              className="flex items-center gap-3 rounded-xl border border-safe/50 bg-safe/10 p-3 text-left transition active:scale-[0.99]"
            >
              <span className="display flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-safe text-base font-bold text-night-900">
                {i + 1}
              </span>
              <span className="flex-1 text-sm text-white">{item}</span>
              {!disabled && <X className="h-4 w-4 shrink-0 text-silver/60" />}
            </button>
          ))
        )}
      </div>

      {/* Passos disponíveis */}
      {remaining.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-xs uppercase tracking-widest text-silver/60">Passos disponíveis</p>
          {remaining.map((item, i) => (
            <button
              key={`${item}-${i}`}
              type="button"
              disabled={disabled}
              onClick={() => add(item)}
              className="flex items-center gap-3 rounded-xl border border-night-600 bg-night-900/60 p-3 text-left transition hover:border-electric/60 active:scale-[0.99]"
            >
              <ArrowUp className="h-4 w-4 shrink-0 text-electric-light" />
              <span className="flex-1 text-sm text-silver/90">{item}</span>
              <span className="display shrink-0 text-xs font-bold text-silver/50">{ordered.length + 1}º</span>
            </button>
          ))}
        </div>
      )}

      {disabled && <p className="text-center text-xs text-silver/50">Sequência enviada.</p>}
    </div>
  );
}
