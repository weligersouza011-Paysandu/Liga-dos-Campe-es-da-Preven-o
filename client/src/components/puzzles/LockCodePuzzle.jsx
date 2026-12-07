import { Delete, KeyRound, RotateCcw } from 'lucide-react';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * Puzzle LOCK_CODE — cadeado/combinação lógica por pistas.
 * Exibe as pistas operacionais e um teclado numérico (tamanho controlado por
 * `puzzle.tamanho`). Ideal para Bloqueio/Zero Energia (LOTO).
 */
export default function LockCodePuzzle({ puzzle, value, onChange, disabled = false }) {
  const size = Number(puzzle?.tamanho || 0);
  const code = String(value?.codigo || '');
  const digits = Array.from({ length: size }, (_, i) => code[i] || '');

  const press = (digit) => {
    if (disabled || code.length >= size) return;
    onChange({ codigo: code + digit });
  };
  const backspace = () => {
    if (disabled || !code.length) return;
    onChange({ codigo: code.slice(0, -1) });
  };
  const clear = () => {
    if (disabled || !code.length) return;
    onChange({ codigo: '' });
  };

  return (
    <div className="flex flex-col gap-4">
      {(puzzle?.pistas || []).length > 0 && (
        <div className="rounded-xl border border-night-600 bg-night-900/40 p-3">
          <p className="text-xs uppercase tracking-widest text-silver/60">Pistas do cadeado</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {puzzle.pistas.map((p, i) => (
              <li key={i} className="flex gap-2 text-sm text-silver/85">
                <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                <span>{p}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Visor da combinação */}
      <div className="flex flex-wrap justify-center gap-2">
        {digits.map((d, i) => (
          <div
            key={i}
            className={`display flex h-14 w-11 items-center justify-center rounded-xl border text-2xl font-bold ${
              d ? 'border-warning bg-warning/15 text-white' : 'border-night-600 bg-night-900/60 text-silver/30'
            }`}
          >
            {d || '•'}
          </div>
        ))}
      </div>

      {!disabled && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className="display rounded-xl border border-night-600 bg-night-800 py-4 text-2xl font-bold text-white transition hover:border-warning/60 active:scale-95"
              >
                {k}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={clear}
              aria-label="Limpar combinação"
              className="flex items-center justify-center rounded-xl border border-night-600 bg-night-800 py-4 text-silver/80 transition hover:border-danger/60 active:scale-95"
            >
              <RotateCcw className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => press('0')}
              className="display rounded-xl border border-night-600 bg-night-800 py-4 text-2xl font-bold text-white transition hover:border-warning/60 active:scale-95"
            >
              0
            </button>
            <button
              type="button"
              onClick={backspace}
              aria-label="Apagar último dígito"
              className="flex items-center justify-center rounded-xl border border-night-600 bg-night-800 py-4 text-silver/80 transition hover:border-warning/60 active:scale-95"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>
        </>
      )}

      {disabled && <p className="text-center text-xs text-silver/50">Combinação enviada.</p>}
    </div>
  );
}
