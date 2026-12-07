/**
 * Utilitários compartilhados dos puzzles de RAC (celular).
 * Os modos espelham `server/services/puzzle.js`.
 */

/** Solução em branco (estado inicial) para cada modo de puzzle. */
export function emptySolution(tipo) {
  switch (String(tipo || '').toUpperCase()) {
    case 'SEQUENCE':
      return { ordem: [] };
    case 'RISK_SPOTS':
      return { selecionados: [] };
    case 'LOCK_CODE':
      return { codigo: '' };
    case 'PAIR_MATCH':
      return { respostas: [] };
    default:
      return {};
  }
}

/** Indica se a solução atual está completa e pode ser enviada. */
export function isPuzzleComplete(puzzle, solution) {
  if (!puzzle || !solution || !puzzle.tipo) return false;

  switch (puzzle.tipo) {
    case 'SEQUENCE':
      return (
        Array.isArray(solution.ordem) &&
        Array.isArray(puzzle.itens) &&
        puzzle.itens.length > 0 &&
        solution.ordem.length === puzzle.itens.length
      );
    case 'RISK_SPOTS':
      return Array.isArray(solution.selecionados) && solution.selecionados.length > 0;
    case 'LOCK_CODE': {
      const size = Number(puzzle.tamanho || 0);
      return size > 0 && String(solution.codigo || '').length === size;
    }
    case 'PAIR_MATCH':
      return (
        Array.isArray(solution.respostas) &&
        Array.isArray(puzzle.riscos) &&
        puzzle.riscos.length > 0 &&
        solution.respostas.length === puzzle.riscos.length
      );
    default:
      return false;
  }
}
