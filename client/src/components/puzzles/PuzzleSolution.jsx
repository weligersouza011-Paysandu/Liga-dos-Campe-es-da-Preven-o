import { Check, KeyRound, Link2 } from 'lucide-react';

/**
 * Exibe a solução de um puzzle de RAC.
 * Usado na Revisão do VAR: `solucao` é o gabarito (revelado pelo servidor) ou a
 * própria resposta do jogador (PAIR_MATCH aceita `pares` ou `respostas`).
 * `size="lg"` aumenta a tipografia para leitura no telão.
 */
export default function PuzzleSolution({ puzzle, solucao, size = 'sm' }) {
  const tipo = puzzle?.tipo;
  if (!tipo || !solucao) return null;

  const big = size === 'lg';
  const text = big ? 'text-2xl' : 'text-sm';
  const label = big ? 'text-lg' : 'text-xs';

  const SectionLabel = ({ children }) => (
    <p className={`${label} uppercase tracking-widest text-silver/60`}>{children}</p>
  );

  if (tipo === 'SEQUENCE') {
    const ordem = Array.isArray(solucao.ordem) ? solucao.ordem : [];
    return (
      <div className="flex flex-col gap-2">
        <SectionLabel>Ordem correta</SectionLabel>
        {ordem.map((item, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-safe/40 bg-safe/5 p-2">
            <span className={`display flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-safe font-bold text-night-900 ${text}`}>
              {i + 1}
            </span>
            <span className={`${text} text-white`}>{item}</span>
          </div>
        ))}
      </div>
    );
  }

  if (tipo === 'RISK_SPOTS') {
    const selecionados = Array.isArray(solucao.selecionados) ? solucao.selecionados : [];
    return (
      <div className="flex flex-col gap-2">
        <SectionLabel>Pontos críticos corretos</SectionLabel>
        {selecionados.map((item, i) => (
          <div key={i} className="flex items-start gap-2 rounded-xl border border-safe/40 bg-safe/5 p-2">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-safe" />
            <span className={`${text} text-white`}>{item}</span>
          </div>
        ))}
      </div>
    );
  }

  if (tipo === 'LOCK_CODE') {
    const codigo = String(solucao.codigo || '');
    return (
      <div className="flex flex-col items-center gap-2">
        <SectionLabel>Combinação correta</SectionLabel>
        <div className="flex flex-wrap justify-center gap-2">
          {codigo.split('').map((d, i) => (
            <span
              key={i}
              className={`display flex h-14 w-11 items-center justify-center rounded-xl border border-safe bg-safe/15 font-bold text-white ${
                big ? 'text-3xl' : 'text-2xl'
              }`}
            >
              {d}
            </span>
          ))}
        </div>
        <p className="inline-flex items-center gap-1 text-xs text-silver/60">
          <KeyRound className="h-3.5 w-3.5" /> zero energia confirmado
        </p>
      </div>
    );
  }

  if (tipo === 'PAIR_MATCH') {
    const pares = Array.isArray(solucao.pares) ? solucao.pares : Array.isArray(solucao.respostas) ? solucao.respostas : [];
    return (
      <div className="flex flex-col gap-2">
        <SectionLabel>Pareamento correto</SectionLabel>
        {pares.map((par, i) => (
          <div key={i} className="flex flex-col gap-1 rounded-xl border border-safe/40 bg-safe/5 p-2">
            <span className={`${text} font-semibold text-white`}>{par.risco}</span>
            <span className={`inline-flex items-center gap-1 ${text} text-safe`}>
              <Link2 className="h-3.5 w-3.5 shrink-0" /> {par.controle}
            </span>
          </div>
        ))}
      </div>
    );
  }

  return null;
}
