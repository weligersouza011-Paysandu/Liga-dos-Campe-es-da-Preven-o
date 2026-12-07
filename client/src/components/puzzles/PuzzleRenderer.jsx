import LockCodePuzzle from './LockCodePuzzle.jsx';
import PairMatchPuzzle from './PairMatchPuzzle.jsx';
import RiskSpotsPuzzle from './RiskSpotsPuzzle.jsx';
import SequencePuzzle from './SequencePuzzle.jsx';

/**
 * Orquestrador dos puzzles de RAC no celular.
 * Recebe o puzzle público (sem gabarito) e a solução atual; emite mudanças
 * via `onChange(solution)`. Escolhe o subcomponente pelo `puzzle.tipo`.
 */
export default function PuzzleRenderer({ puzzle, value, onChange, disabled = false }) {
  if (!puzzle || !puzzle.tipo) return null;

  const common = { puzzle, value, onChange, disabled };

  switch (puzzle.tipo) {
    case 'SEQUENCE':
      return <SequencePuzzle {...common} />;
    case 'LOCK_CODE':
      return <LockCodePuzzle {...common} />;
    case 'RISK_SPOTS':
      return <RiskSpotsPuzzle {...common} />;
    case 'PAIR_MATCH':
      return <PairMatchPuzzle {...common} />;
    default:
      return <p className="text-sm text-silver/70">Modo de puzzle não suportado.</p>;
  }
}
