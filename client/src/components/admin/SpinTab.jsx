import { useCallback, useEffect, useState } from 'react';
import { Bomb, Loader2, Maximize, RefreshCw, RotateCcw, Trophy } from 'lucide-react';

import Wheel, { SpinOverlay, TemaBadge } from '../Wheel.jsx';
import PuzzleSolution from '../puzzles/PuzzleSolution.jsx';
import { RankingTable } from '../standings/StandingsPanels.jsx';
import { OPTION_COLORS } from '../../constants/temas.js';
import api, { getToken } from '../../services/api.js';
import socket from '../../services/socket.js';

/** Tela do apresentador (computador ou TV): sortear, mostrar a pergunta e o ranking. */
export default function SpinTab({ gameState, standings, activities, totalOnline, onReloadActivities, onAfterReset }) {
  const [spinning, setSpinning] = useState(false);
  const [confirmRestart, setConfirmRestart] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState('');
  const [stats, setStats] = useState(null);
  const [round, setRound] = useState(null);
  const [bombs, setBombs] = useState([]);

  const phase = gameState?.phase;
  const isFinal = phase === 'FINAL_TIEBREAKER';
  const inRound = phase === 'IN_ROUND' || isFinal;
  const expected = (isFinal && gameState.finalistIds?.length) || totalOnline;
  const activeId = gameState?.activeActivityId ?? null;
  const remaining = activities.filter((a) => !a.jogada && !a.ehFinal).length;
  const answered = stats?.activityId === activeId ? stats.total : 0;

  // Torneio: tamanho escolhido (null = todas) e quantas já saíram na roleta.
  const size = gameState?.tournamentSize ?? null;
  const played = activities.filter((a) => a.jogada && !a.ehFinal).length;
  const tournamentOver = Boolean(size) && played >= size;
  const current = activities.find((a) => a.id === activeId);
  const showCount = Boolean(size && current?.jogada && !current.ehFinal);

  const activity = round?.activity?.id === activeId ? round.activity : null;
  const reveal = !inRound && round?.reveal?.activityId === activeId ? round.reveal : null;
  const showQuestion = activity && (inRound || phase === 'VAR_REVIEW');

  const loadBombs = useCallback(() => api.getBombs().then((d) => setBombs(d.bombs)).catch(() => {}), []);

  useEffect(() => {
    socket.on('round:stats', setStats);
    socket.on('bombs:updated', loadBombs);
    loadBombs();
    return () => {
      socket.off('round:stats', setStats);
      socket.off('bombs:updated', loadBombs);
    };
  }, [loadBombs]);

  useEffect(() => {
    api.getCurrentRound().then(setRound).catch(() => {});
  }, [activeId, phase]);

  useEffect(() => {
    onReloadActivities().catch(() => {});
    setSpinning(false);
  }, [activeId, onReloadActivities]);

  function spin() {
    setSpinning(true);
    socket.emit('admin:spin', { token: getToken() });
    setTimeout(() => setSpinning(false), 8000);
  }

  async function restart() {
    setRestarting(true);
    setRestartError('');
    try {
      await api.resetGame('RESETAR');
      setStats(null);
      setRound(null);
      loadBombs();
      await onAfterReset();
      setConfirmRestart(false);
    } catch (err) {
      setRestartError(err.message);
    } finally {
      setRestarting(false);
    }
  }

  const setPhase = (value) => socket.emit('admin:set-phase', { token: getToken(), phase: value });

  function startFinal() {
    const finalistIds = standings.tie.tiedParticipants.map((p) => p.id);
    socket.emit('admin:set-finalists', { token: getToken(), finalistIds });
    setPhase('FINAL_TIEBREAKER');
  }

  const spinButton = (
    <div className="flex flex-col items-center gap-2">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-sm text-silver/70">Torneio de perguntas:</span>
        {[10, 20, 30, null].map((value) => (
          <button
            key={value ?? 'todas'}
            type="button"
            onClick={() => socket.emit('admin:set-tournament', { token: getToken(), size: value })}
            disabled={spinning}
            aria-pressed={size === value}
            className={`btn-ghost !px-4 !py-2 text-sm ${size === value ? '!border-gold !text-gold' : ''}`}
          >
            {value ?? 'Todas'}
          </button>
        ))}
      </div>

      {tournamentOver ? (
        <>
          <p className="display text-center text-3xl font-bold text-gold">Fim do torneio de {size} perguntas!</p>
          <div className="flex flex-wrap justify-center gap-3">
            {standings?.tie?.hasTie && (
              <button type="button" onClick={startFinal} className="btn-gold">
                Desempatar na Final
              </button>
            )}
            <button type="button" onClick={() => setPhase('PODIUM')} disabled={phase === 'PODIUM'} className="btn-gold">
              <Trophy className="h-5 w-5" />
              {phase === 'PODIUM' ? 'Pódio no ar' : 'Mostrar pódio nos celulares'}
            </button>
          </div>
          <p className="text-sm text-silver/70">Para começar outro torneio, use Reiniciar jogo.</p>
        </>
      ) : (
        <>
          <button type="button" onClick={spin} disabled={spinning || remaining === 0} className="btn-gold !px-12 !py-5 text-2xl">
            {spinning ? <Loader2 className="h-7 w-7 animate-spin" /> : <RefreshCw className="h-7 w-7" />}
            Sortear pergunta
          </button>
          <p className="text-sm text-silver/70">
            {size ? `${played} de ${size} perguntas jogadas` : `${remaining} pergunta(s) na roleta`}
          </p>
        </>
      )}

      {confirmRestart ? (
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-danger p-4 text-center">
          <p className="font-bold text-white">Apagar respostas e pontos e começar de novo?</p>
          <p className="text-xs text-silver/70">Os cadastros e as perguntas são mantidos.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={restart} disabled={restarting} className="btn-ghost !border-danger !px-4 !py-2 text-sm">
              {restarting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              Sim, reiniciar
            </button>
            <button type="button" onClick={() => setConfirmRestart(false)} disabled={restarting} className="btn-ghost !px-4 !py-2 text-sm">
              Cancelar
            </button>
          </div>
          {restartError && <p className="text-sm text-danger">{restartError}</p>}
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmRestart(true)} disabled={spinning} className="btn-ghost !px-4 !py-2 text-sm">
          <RotateCcw className="h-4 w-4" /> Reiniciar jogo
        </button>
      )}
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <SpinOverlay />

      <section className="card flex flex-col items-center gap-5 lg:col-span-2">
        {showQuestion ? (
          <>
            {showCount && (
              <p className="display text-xl font-bold uppercase tracking-widest text-gold">
                Pergunta {played} de {size}
              </p>
            )}
            <TemaBadge tema={activity.tema} className="text-xl" />
            <h2 className="display text-center text-3xl font-bold text-white">{activity.titulo}</h2>
            <p className="text-center text-2xl text-silver">{activity.enunciado}</p>

            {reveal?.puzzle?.solucao ? (
              <PuzzleSolution puzzle={reveal.puzzle} solucao={reveal.puzzle.solucao} size="lg" />
            ) : (
              <div className="grid w-full gap-3">
                {(activity.opcoes || []).map((o) => (
                  <div
                    key={o.chave}
                    style={{ backgroundColor: OPTION_COLORS[o.chave] }}
                    className={`rounded-3xl p-4 text-xl font-bold text-white ${
                      reveal && o.chave !== reveal.correctOptionKey ? 'opacity-30' : ''
                    } ${reveal && o.chave === reveal.correctOptionKey ? 'ring-4 ring-white' : ''}`}
                  >
                    {o.chave}) {o.texto}
                  </div>
                ))}
              </div>
            )}

            {reveal?.explicacaoVar && <p className="text-center text-xl text-white">{reveal.explicacaoVar}</p>}

            {inRound ? (
              <>
                <p className="display text-5xl font-bold text-electric-light">
                  {answered} <span className="text-2xl text-silver/70">de {expected} responderam</span>
                </p>
                <button
                  type="button"
                  onClick={() => socket.emit('admin:set-phase', { token: getToken(), phase: 'VAR_REVIEW' })}
                  className="btn-ghost"
                >
                  Encerrar rodada agora
                </button>
              </>
            ) : (
              spinButton
            )}
          </>
        ) : (
          <>
            <Wheel className="w-full max-w-md" />
            {spinButton}
          </>
        )}
      </section>

      <div className="flex flex-col gap-5">
        {bombs.length > 0 && (
          <section className="card flex flex-col gap-2 border-danger">
            <h2 className="display flex items-center gap-2 text-2xl font-bold text-danger">
              <Bomb className="h-7 w-7" /> Carta bomba ({bombs.length})
            </h2>
            <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto">
              {bombs.map((b) => (
                <li key={b.id} className="flex items-center gap-3 rounded-2xl bg-black/25 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-white">{b.nome}</p>
                    <p className="text-xs text-silver/70">{b.prenda}</p>
                  </div>
                  <button type="button" onClick={() => api.payBomb(b.id).then(loadBombs)} className="btn-primary !px-3 !py-2 text-sm">
                    Pagou +10
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card flex flex-col gap-3">
          <h2 className="display flex items-center gap-2 text-2xl font-bold text-gold">
            <Trophy className="h-7 w-7" /> Melhores colocados
          </h2>
          <RankingTable ranking={standings?.ranking || []} limit={10} size="sm" />
        </section>

        <button type="button" onClick={() => document.documentElement.requestFullscreen?.()} className="btn-ghost">
          <Maximize className="h-5 w-5" /> Tela cheia (TV)
        </button>
      </div>
    </div>
  );
}
