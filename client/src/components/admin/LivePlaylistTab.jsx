import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Crown,
  Flag,
  Loader2,
  Pencil,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Siren,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';

import api, { getToken } from '../../services/api.js';
import socket from '../../services/socket.js';
import { PHASES, TONE_CLASSES, phaseInfo } from '../../constants/phases.js';
import { TYPE_BADGE_CLASSES, activityTypeInfo, racLabel } from '../../constants/activities.js';
import { TemaBadge } from '../Wheel.jsx';
import { TeamBadge, TieAlert } from '../standings/StandingsPanels.jsx';

/**
 * Aba "Ao Vivo & Playlist": controle de fases do jogo + organização da
 * playlist de desafios (ordem, A Final, desafio ativo, editar/excluir) e a
 * condução da A Final (alerta de empate, seleção de finalistas e placar rápido).
 */
export default function LivePlaylistTab({
  gameState,
  standings,
  activities,
  onReloadActivities,
  onEditActivity,
  onAfterReset,
}) {
  const [pendingPhase, setPendingPhase] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [roundStats, setRoundStats] = useState(null);
  const [finalistSelection, setFinalistSelection] = useState([]);

  // Reset pós-ensaio (dupla confirmação: caixa de ciência + digitar RESETAR).
  const [resetOpen, setResetOpen] = useState(false);
  const [resetAck, setResetAck] = useState(false);
  const [resetText, setResetText] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const resetReady = resetAck && resetText.trim().toUpperCase() === 'RESETAR';

  const phase = phaseInfo(gameState?.phase);
  const activeId = gameState?.activeActivityId ?? null;
  const activeActivity = activities.find((a) => a.id === activeId) || null;
  const isInRound = ['IN_ROUND', 'FINAL_TIEBREAKER'].includes(gameState?.phase);

  // Placar/destaques (Fase 6) para a condução da A Final.
  const ranking = standings?.ranking || [];
  const tie = standings?.tie || null;
  const leader = ranking[0] || null;
  const torcida = standings?.torcida || null;
  const serverFinalistIds = standings?.gameState?.finalistIds || [];
  // Candidatos: os empatados no topo; sem empate, o Top 3 (A Final opcional).
  const candidates = tie?.hasTie ? tie.tiedParticipants : ranking.slice(0, 3);
  const selectionKey = serverFinalistIds.join(',');

  // Sincroniza a seleção local com o que está persistido no servidor.
  useEffect(() => {
    setFinalistSelection((prev) => {
      const same = prev.length === serverFinalistIds.length && prev.every((id) => serverFinalistIds.includes(id));
      return same ? prev : serverFinalistIds;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);


  // Placar ao vivo da rodada (total respondido + cartões) vindo do servidor.
  useEffect(() => {
    const onStats = (payload) => setRoundStats(payload);
    socket.on('round:stats', onStats);
    return () => socket.off('round:stats', onStats);
  }, []);

  // Zera o contador local ao trocar o desafio ativo (o servidor reemite o novo).
  useEffect(() => {
    setRoundStats(null);
  }, [activeId]);

  function handleSetPhase(value) {
    setError('');
    setFeedback('');
    setPendingPhase(value);
    socket.emit('admin:set-phase', { token: getToken(), phase: value });
    setFeedback(`Fase enviada: ${phaseInfo(value).label}`);
  }

  function handleSetActive(id) {
    setError('');
    setFeedback('');
    socket.emit('admin:set-activity', { token: getToken(), activityId: id });
    setFeedback(id ? `Desafio ativo definido (#${id}).` : 'Desafio ativo limpo.');
  }

  /** Alterna um participante na lista de finalistas de A Final. */
  function toggleFinalist(id) {
    setFinalistSelection((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]
    );
  }

  /** Seleciona automaticamente todos os empatados no topo. */
  function selectAllTied() {
    setFinalistSelection(candidates.map((p) => p.id));
  }

  /** Persiste no servidor a lista de finalistas em disputa. */
  function saveFinalists(ids = finalistSelection) {
    setError('');
    setFeedback('');
    socket.emit('admin:set-finalists', { token: getToken(), finalistIds: ids });
    setFeedback(
      ids.length > 0
        ? `A Final: ${ids.length} finalista(s) em disputa.`
        : 'Lista de finalistas de A Final limpa.'
    );
  }

  /** Aciona o recálculo manual do placar em todos os clientes. */
  function handleRefreshStandings() {
    setError('');
    setFeedback('');
    socket.emit('admin:refresh-standings', { token: getToken() });
    setFeedback('Placar recalculado e enviado para todos os painéis.');
  }

  /** Fecha e limpa o diálogo de reset. */
  function closeReset() {
    setResetOpen(false);
    setResetAck(false);
    setResetText('');
  }

  /** Executa o reset pós-ensaio (POST /api/admin/game/reset com `confirm`). */
  async function handleReset() {
    if (!resetReady || resetBusy) return;
    setResetBusy(true);
    setError('');
    setFeedback('');
    try {
      const result = await api.resetGame('RESETAR');
      setFeedback(result.message || 'Partida resetada. Pronta para o evento real.');
      setRoundStats(null);
      closeReset();
      if (onAfterReset) await onAfterReset();
    } catch (err) {
      setError(err.message);
    } finally {
      setResetBusy(false);
    }
  }

  /** Coloca o evento em A Final, registrando os empatados como finalistas. */
  function handleStartFinal() {
    const tiedIds = tie?.hasTie ? tie.tiedParticipants.map((p) => p.id) : [];
    if (tiedIds.length > 0) saveFinalists(tiedIds);
    handleSetPhase('FINAL_TIEBREAKER');
  }

  async function move(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= activities.length) return;

    const ordered = activities.map((a) => a.id);
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];

    setBusyId(activities[index].id);
    setError('');
    try {
      await api.reorderAdminActivities(ordered);
      await onReloadActivities();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleFinal(activity) {
    setBusyId(activity.id);
    setError('');
    try {
      await api.setAdminActivityFinal(activity.id, !activity.ehFinal);
      await onReloadActivities();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(activity) {
    if (!window.confirm(`Excluir o desafio "${activity.titulo}"?`)) return;
    setBusyId(activity.id);
    setError('');
    try {
      await api.deleteAdminActivity(activity.id);
      await onReloadActivities();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Controle de fase */}
      <section className="card flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="display text-xl font-bold text-white">Controle de Fase do Evento</h2>
          <span className={`badge ${TONE_CLASSES[phase.tone]}`}>Fase atual: {phase.label}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {PHASES.map((item) => {
            const isCurrent = gameState?.phase === item.value;
            const isPending = pendingPhase === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => handleSetPhase(item.value)}
                disabled={isPending}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                  isCurrent
                    ? 'border-gold bg-gold/10'
                    : 'border-night-600 bg-night-900/60 hover:border-electric/60 hover:bg-night-700'
                }`}
              >
                <span className="flex items-center gap-2">
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin text-electric-light" />
                  ) : (
                    <Radio className={`h-4 w-4 ${isCurrent ? 'text-gold' : 'text-silver/50'}`} />
                  )}
                  <span className="display text-sm font-semibold text-white">{item.label}</span>
                </span>
                <span className="text-[11px] text-silver/60">{item.hint}</span>
              </button>
            );
          })}
        </div>

        {feedback && <p className="text-sm text-safe">{feedback}</p>}
      </section>

      {/* Desafio ativo */}
      <section className="card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Play className="h-6 w-6 text-safe" />
          <div>
            <p className="text-xs uppercase tracking-widest text-silver/60">Desafio Ativo</p>
            <p className="display text-lg font-bold text-white">
              {activeActivity ? activeActivity.titulo : 'Nenhum desafio selecionado'}
            </p>
            {activeActivity && (
              <p className="text-xs text-silver/60">
                {activityTypeInfo(activeActivity.activityType).short} · {activeActivity.pontos} pts
                {activeActivity.racCodigo ? ` · ${racLabel(activeActivity.racCodigo)}` : ''}
              </p>
            )}
          </div>
        </div>
        {activeActivity && (
          <button type="button" onClick={() => handleSetActive(null)} className="btn-ghost !px-3 !py-2 text-sm">
            Limpar desafio ativo
          </button>
        )}
      </section>

      {/* Placar ao vivo da rodada + atalho para a Revisão do VAR */}
      {(isInRound || (roundStats && roundStats.total > 0)) && (
        <section className="card flex flex-wrap items-center justify-between gap-4 border-electric/40 bg-electric/5">
          <div className="flex items-center gap-4">
            <Users className="h-8 w-8 text-electric-light" />
            <div>
              <p className="text-xs uppercase tracking-widest text-silver/60">Respostas da rodada</p>
              <p className="display text-3xl font-bold text-white">
                {roundStats?.total ?? 0} <span className="text-lg text-silver/60">responderam</span>
              </p>
              <p className="text-sm text-silver/70">
                <span className="text-gold">{roundStats?.yellowCards ?? 0} amarelos</span>
                {' · '}
                <span className="text-danger">{roundStats?.redCards ?? 0} vermelhos</span>
              </p>
            </div>
          </div>

          {isInRound && (
            <button type="button" onClick={() => handleSetPhase('VAR_REVIEW')} className="btn-gold !px-5 !py-3 text-base">
              <Siren className="h-5 w-5" />
              Abrir VAR (encerrar rodada)
            </button>
          )}
        </section>
      )}

      {/* A Final — desempate (Fase 6) */}
      <section className="card flex flex-col gap-4 border-danger/40 bg-danger/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-danger">
            <Flag className="h-6 w-6" />
            <h2 className="display text-xl font-bold">A Final — Desafio de Desempate</h2>
          </div>
          <button type="button" onClick={handleRefreshStandings} className="btn-ghost !px-3 !py-2 text-sm">
            <RefreshCw className="h-4 w-4" />
            Atualizar placar
          </button>
        </div>

        <TieAlert tie={tie} onStartFinal={handleStartFinal} />

        {/* Placar rápido: líder do ranking + Torcida Campeã */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-night-600 bg-night-900/60 p-3">
            <p className="text-xs uppercase tracking-widest text-silver/60">Líder do ranking</p>
            {leader ? (
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="display text-lg font-bold text-white">{leader.nome}</span>
                <span className="flex items-center gap-2">
                  <TeamBadge team={leader.team} />
                  <span className="display font-bold text-electric-light">{leader.points} pts</span>
                </span>
              </div>
            ) : (
              <p className="mt-1 text-sm text-silver/60">Sem pontuação registrada ainda.</p>
            )}
          </div>

          <div className="rounded-xl border border-night-600 bg-night-900/60 p-3">
            <p className="text-xs uppercase tracking-widest text-silver/60">Torcida Campeã (parcial)</p>
            {torcida?.champion ? (
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Crown className="h-5 w-5 text-gold" />
                  <span className="display text-lg font-bold text-white">{torcida.champion.name}</span>
                </span>
                <span className="text-sm text-silver/70">
                  {torcida.champion.avgPointsPerFan} pts/torcedor · {torcida.champion.activeFans} ativo(s)
                </span>
              </div>
            ) : (
              <p className="mt-1 text-sm text-silver/60">Aguardando respostas das torcidas.</p>
            )}
          </div>
        </div>

        {/* Seletor de finalistas */}
        <div className="flex flex-col gap-3 rounded-xl border border-night-600 bg-night-900/60 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="display text-sm font-semibold text-white">
              Finalistas em disputa ({candidates.length})
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={selectAllTied}
                disabled={candidates.length === 0}
                className="btn-ghost !px-3 !py-2 text-sm"
              >
                Selecionar todos os empatados
              </button>
              <button
                type="button"
                onClick={() => saveFinalists([])}
                className="btn-ghost !px-3 !py-2 text-sm"
              >
                Limpar
              </button>
            </div>
          </div>

          {candidates.length === 0 ? (
            <p className="rounded-lg border border-night-600 bg-night-800/60 p-3 text-sm text-silver/70">
              Sem empate no topo. A Final é opcional — use <strong>Selecionar todos os empatados</strong> quando
              houver empate ou aguarde as respostas.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {candidates.map((p) => {
                const checked = finalistSelection.includes(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => toggleFinalist(p.id)}
                      className={`badge gap-1 ${
                        checked
                          ? 'border-safe/60 bg-safe/15 text-safe'
                          : 'border-night-600 bg-night-800 text-silver/80'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
                      {p.nome} <span className="text-silver/50">· {p.points} pts</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => saveFinalists()}
              className="btn-primary !px-4 !py-2 text-sm"
            >
              <Check className="h-4 w-4" />
              Salvar finalistas ({finalistSelection.length})
            </button>
            <button type="button" onClick={handleStartFinal} className="btn-gold !px-4 !py-2 text-sm">
              <Flag className="h-4 w-4" />
              Entrar em A Final
            </button>
          </div>
        </div>

        {/* Desafio decisivo (marcado como A Final) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-night-600 bg-night-900/60 p-3">
          <div className="flex items-center gap-3">
            <Trophy className="h-6 w-6 text-gold" />
            <div>
              <p className="text-xs uppercase tracking-widest text-silver/60">Desafio Decisivo (A Final)</p>
              <p className="display text-base font-bold text-white">
                {activities.find((a) => a.ehFinal)?.titulo || 'Nenhum desafio marcado como A Final'}
              </p>
            </div>
          </div>
          {(() => {
            const finalActivity = activities.find((a) => a.ehFinal);
            if (!finalActivity) return null;
            const isFinalActive = finalActivity.id === activeId;
            return (
              <button
                type="button"
                disabled={isFinalActive}
                onClick={() => handleSetActive(finalActivity.id)}
                className="btn-ghost !px-3 !py-2 text-sm"
              >
                <Play className="h-4 w-4" />
                {isFinalActive ? 'Já está ativo' : 'Ativar desafio decisivo'}
              </button>
            );
          })()}
        </div>
      </section>

      {/* Playlist */}
      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="display text-xl font-bold text-white">Playlist da Partida</h2>
          <span className="badge border-night-600 bg-night-900/60 text-silver/80">
            {activities.length} desafio{activities.length === 1 ? '' : 's'}
          </span>
        </div>

        {error && (
          <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
        )}

        {activities.length === 0 ? (
          <p className="rounded-xl border border-night-600 bg-night-900/60 p-4 text-sm text-silver/70">
            Nenhum desafio cadastrado. Crie o primeiro na aba <strong>Novo Desafio</strong>.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {activities.map((activity, index) => {
              const info = activityTypeInfo(activity.activityType);
              const isActive = activity.id === activeId;
              const isBusy = busyId === activity.id;
              return (
                <li
                  key={activity.id}
                  className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 transition ${
                    isActive ? 'border-safe/60 bg-safe/10' : 'border-night-600 bg-night-900/60'
                  }`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-night-600 bg-night-800 text-sm font-bold text-silver">
                    {index + 1}
                  </span>

                  <div className="flex min-w-[200px] flex-1 flex-col">
                    <div className="flex flex-wrap items-center gap-2">
                      <TemaBadge tema={activity.tema} className="text-xs" />
                      <span className={`badge ${TYPE_BADGE_CLASSES[activity.activityType]}`}>{info.short}</span>
                      {activity.jogada && <span className="badge border-white/20 text-silver/60">já saiu</span>}
                      {activity.ehFinal && (
                        <span className="badge border-danger/50 bg-danger/10 text-danger">
                          <Flag className="h-3 w-3" /> A Final
                        </span>
                      )}
                      {isActive && (
                        <span className="badge border-safe/50 bg-safe/10 text-safe">
                          <Play className="h-3 w-3" /> Ativo
                        </span>
                      )}
                    </div>
                    <span className="display mt-1 text-base font-semibold text-white">{activity.titulo}</span>
                    <span className="text-xs text-silver/60">
                      {activity.pontos} pts
                      {activity.racCodigo ? ` · ${racLabel(activity.racCodigo)}` : ''}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      title="Subir"
                      disabled={isBusy || index === 0}
                      onClick={() => move(index, -1)}
                      className="btn-ghost !px-2 !py-2"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Descer"
                      disabled={isBusy || index === activities.length - 1}
                      onClick={() => move(index, 1)}
                      className="btn-ghost !px-2 !py-2"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title={activity.ehFinal ? 'Desmarcar A Final' : 'Marcar como A Final'}
                      disabled={isBusy}
                      onClick={() => toggleFinal(activity)}
                      className={`btn-ghost !px-2 !py-2 ${activity.ehFinal ? '!text-danger' : ''}`}
                    >
                      <Trophy className={`h-4 w-4 ${activity.ehFinal ? 'text-danger' : ''}`} />
                    </button>
                    <button
                      type="button"
                      title="Definir como Desafio Ativo"
                      disabled={isBusy || isActive}
                      onClick={() => handleSetActive(activity.id)}
                      className="btn-ghost !px-2 !py-2"
                    >
                      <Play className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Editar"
                      disabled={isBusy}
                      onClick={() => onEditActivity(activity)}
                      className="btn-ghost !px-2 !py-2"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      title="Excluir"
                      disabled={isBusy}
                      onClick={() => remove(activity)}
                      className="btn-ghost !px-2 !py-2 !text-danger"
                    >
                      {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Zona de risco — Reset pós-ensaio (Fase 7) */}
      <section className="card flex flex-wrap items-center justify-between gap-3 border-danger/50 bg-danger/5">
        <div className="flex items-center gap-3">
          <RotateCcw className="h-6 w-6 text-danger" />
          <div>
            <h2 className="display text-xl font-bold text-white">Resetar Partida (Pós-Ensaio)</h2>
            <p className="text-xs text-silver/60">
              Zera respostas, pontuações e cartões e devolve o jogo ao LOBBY. Preserva cadastros,
              times e desafios. Use apenas após o ensaio geral.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setFeedback('');
            setResetOpen(true);
          }}
          className="btn border border-danger/60 bg-danger/10 font-semibold text-danger hover:bg-danger/20"
        >
          <RotateCcw className="h-4 w-4" />
          Resetar partida…
        </button>
      </section>

      {resetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="card flex w-full max-w-lg flex-col gap-4 border-danger/60">
            <div className="flex items-center gap-2 text-danger">
              <AlertTriangle className="h-6 w-6" />
              <h3 className="display text-lg font-bold">Confirmar reset da partida</h3>
            </div>

            <p className="text-sm text-silver/80">
              Esta ação é <strong className="text-danger">irreversível</strong>. Todas as respostas,
              pontuações e cartões do ensaio serão apagados e o jogo voltará para o <strong>LOBBY</strong>.
              Cadastros, times e a playlist são mantidos.
            </p>

            <label className="flex items-start gap-2 text-sm text-silver/80">
              <input
                type="checkbox"
                checked={resetAck}
                onChange={(e) => setResetAck(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#ef4444]"
              />
              Confirmo que quero apagar as respostas e pontuações do ensaio.
            </label>

            <label className="flex flex-col gap-1 text-sm text-silver/80">
              Digite <strong className="text-danger">RESETAR</strong> para liberar a ação
              <input
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                className="field"
                placeholder="RESETAR"
                autoComplete="off"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={closeReset} className="btn-ghost !px-4 !py-2 text-sm">
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleReset}
                disabled={!resetReady || resetBusy}
                className="btn bg-danger font-semibold text-white shadow-lg hover:bg-danger/90 !px-4 !py-2 text-sm"
              >
                {resetBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                Resetar partida
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
