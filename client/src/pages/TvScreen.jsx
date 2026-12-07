import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Crown, Flag, Gavel, Radio, ShieldAlert, Siren, Trophy, Users, Wifi, WifiOff } from 'lucide-react';

import { TeamShield } from '../components/TeamSelector.jsx';
import Wheel, { SpinOverlay, TemaBadge } from '../components/Wheel.jsx';
import { OPTION_COLORS } from '../constants/temas.js';
import PuzzleSolution from '../components/puzzles/PuzzleSolution.jsx';
import {
  HighlightsPanel,
  PodiumPanel,
  RankingTable,
  TorcidaPanel,
} from '../components/standings/StandingsPanels.jsx';
import api from '../services/api.js';
import socket from '../services/socket.js';
import { TONE_CLASSES, phaseInfo } from '../constants/phases.js';
import { TYPE_BADGE_CLASSES, activityTypeInfo, racNome } from '../constants/activities.js';

/**
 * Telão do evento (projeção/TV no pátio).
 * Mostra o status do jogo, o total online, a rodada ao vivo (contador de
 * respostas), a Revisão do VAR (gabarito + explicação), o Placar (ranking,
 * Torcida Campeã e destaques), A Final e o Pódio.
 */
export default function TvScreen() {
  const [teams, setTeams] = useState([]);
  const [totalOnline, setTotalOnline] = useState(0);
  const [totalRegistered, setTotalRegistered] = useState(0);
  const [gameState, setGameState] = useState(null);
  const [activity, setActivity] = useState(null);
  const [stats, setStats] = useState(null);
  const [reveal, setReveal] = useState(null);
  const [standings, setStandings] = useState(null);
  // Estado de conexão do telão (resiliente para o pátio).
  const [connState, setConnState] = useState(socket.connected ? 'online' : 'offline');

  const loadRound = useCallback(async () => {
    try {
      const data = await api.getCurrentRound();
      if (data.gameState) setGameState(data.gameState);
      setActivity(data.activity || null);
      setReveal(data.reveal || null);
    } catch {
      /* mantém o estado atual */
    }
  }, []);

  useEffect(() => {
    let active = true;

    const applySnapshot = (snapshot) => {
      if (!active || !snapshot) return;
      setTeams(snapshot.teams || []);
      setTotalOnline(snapshot.totalOnline ?? 0);
      setTotalRegistered(snapshot.totalRegistered ?? 0);
    };

    api
      .getTeams()
      .then((data) => {
        applySnapshot(data);
        if (data.gameState) setGameState(data.gameState);
      })
      .catch(() => {});

    loadRound();

    api.getStandings().then(setStandings).catch(() => {});

    const onTeams = (snapshot) => applySnapshot(snapshot);
    const onState = (state) => {
      setGameState(state);
      loadRound();
    };
    const onStats = (payload) => setStats(payload);
    const onReveal = (payload) => setReveal(payload);
    const onStandings = (payload) => setStandings(payload);

    // Reentra na sala `tv` a cada (re)conexão — o socket.id muda ao reconectar.
    const onConnect = () => {
      setConnState('online');
      socket.emit('tv:join');
      loadRound();
      api.getStandings().then(setStandings).catch(() => {});
      api
        .getTeams()
        .then((data) => {
          applySnapshot(data);
          if (data.gameState) setGameState(data.gameState);
        })
        .catch(() => {});
    };
    const onDisconnect = () => setConnState('offline');
    const onReconnectAttempt = () => setConnState('reconnecting');

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('reconnect_attempt', onReconnectAttempt);
    socket.on('teams:updated', onTeams);
    socket.on('game:state', onState);
    socket.on('game:phase', onState);
    socket.on('game:activity', onState);
    socket.on('round:stats', onStats);
    socket.on('round:reveal', onReveal);
    socket.on('standings:updated', onStandings);

    if (!socket.connected) socket.connect();
    else onConnect();

    return () => {
      active = false;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('reconnect_attempt', onReconnectAttempt);
      socket.off('teams:updated', onTeams);
      socket.off('game:state', onState);
      socket.off('game:phase', onState);
      socket.off('game:activity', onState);
      socket.off('round:stats', onStats);
      socket.off('round:reveal', onReveal);
      socket.off('standings:updated', onStandings);
    };
  }, [loadRound]);

  const phase = phaseInfo(gameState?.phase);
  const ranked = [...teams].sort((a, b) => b.fans - a.fans || a.name.localeCompare(b.name));
  const maxFans = Math.max(1, ...teams.map((t) => t.fans));

  const answered = stats?.total ?? 0;
  const denominator = totalRegistered || totalOnline || 100;
  const progress = Math.min(100, Math.round((answered / Math.max(1, denominator)) * 100));

  const showRound = phase.value === 'IN_ROUND';
  const showVar = phase.value === 'VAR_REVIEW';
  const showLeaderboard = phase.value === 'LEADERBOARD';
  const showFinal = phase.value === 'FINAL_TIEBREAKER';
  const showPodium = phase.value === 'PODIUM';

  const finalistList =
    standings?.finalists?.length > 0 ? standings.finalists : standings?.tie?.tiedParticipants || [];

  return (
    <main className="flex min-h-full flex-col gap-8 p-10">
      <SpinOverlay />

      {/* Cabeçalho da Liga */}
      <header className="flex flex-col items-center gap-2 text-center">
        <img src="/omega-logo.png" alt="Omega Service" className="h-28 rounded-3xl bg-white p-2" />
        <h1 className="display bg-gradient-to-r from-gold via-gold-light to-silver bg-clip-text text-7xl font-bold text-transparent">
          Liga dos Campeões da Prevenção
        </h1>
        <span className="badge border-electric/50 bg-electric/15 text-xl text-electric-light">Guarda Alta</span>
        {connState !== 'online' && (
          <span
            className={`badge ${
              connState === 'reconnecting'
                ? 'border-warning/60 bg-warning/15 text-warning'
                : 'border-danger/60 bg-danger/15 text-danger'
            }`}
          >
            {connState === 'reconnecting' ? (
              <>
                <Wifi className="h-4 w-4 animate-pulse" /> reconectando…
              </>
            ) : (
              <>
                <WifiOff className="h-4 w-4" /> sem conexão com o servidor
              </>
            )}
          </span>
        )}
      </header>

      {/* Faixa de status + contadores */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className={`card flex items-center gap-4 lg:col-span-2 ${TONE_CLASSES[phase.tone]}`}>
          <Radio className="h-12 w-12 shrink-0 animate-pulse" />
          <div>
            <p className="display text-4xl font-bold">{phase.label}</p>
            <p className="text-xl text-silver/80">{gameState?.message || phase.hint}</p>
          </div>
        </div>

        <div className="card flex items-center justify-center gap-6">
          <Users className="h-14 w-14 text-safe" />
          <div className="text-center">
            <p className="display text-7xl font-bold text-white">{totalOnline}</p>
            <p className="text-lg uppercase tracking-widest text-silver/60">online de {totalRegistered}</p>
          </div>
        </div>
      </section>

      {/* Lobby: roleta + ranking por nome */}
      {phase.value === 'LOBBY' && (
        <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-2">
          <Wheel className="mx-auto w-full max-w-[34rem]" />
          <div className="card flex flex-col gap-3">
            <h2 className="display text-4xl font-bold text-gold">Ranking</h2>
            <RankingTable ranking={standings?.ranking || []} limit={10} size="md" />
          </div>
        </section>
      )}

      {/* Rodada ao vivo */}
      {showRound && (
        <section className="flex flex-col gap-6">
          {!activity ? (
            <div className="card flex items-center justify-center gap-4 py-10 text-center">
              <ShieldAlert className="h-10 w-10 animate-pulse text-electric-light" />
              <p className="display text-3xl font-bold text-white">Aguardando o próximo desafio do Host...</p>
            </div>
          ) : (
            <>
              {/* Contador ao vivo */}
              <div className="card flex items-center gap-8">
                <div className="flex-1">
                  <p className="text-lg uppercase tracking-widest text-silver/60">Respostas da rodada</p>
                  <div className="mt-2 h-6 w-full overflow-hidden rounded-full bg-night-900">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-electric to-electric-light transition-all duration-500"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
                <p className="display shrink-0 text-6xl font-bold text-electric-light">
                  {answered} <span className="text-3xl text-silver/60">/ {denominator}</span>
                </p>
              </div>

              {/* Enunciado */}
              <div
                className={`card flex flex-col gap-4 ${
                  activity.activityType === 'REGRA_OURO' ? 'border-gold/60' : ''
                }`}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <TemaBadge tema={activity.tema} className="text-2xl" />
                  <span className={`badge text-2xl ${TYPE_BADGE_CLASSES[activity.activityType]}`}>
                    {activity.activityType === 'REGRA_OURO' ? (
                      <>
                        <Trophy className="h-5 w-5" /> REGRA DE OURO
                      </>
                    ) : (
                      activityTypeInfo(activity.activityType).short
                    )}
                  </span>
                  <span className="badge border-night-600 bg-night-900/60 text-2xl text-silver/80">
                    vale {activity.pontos} pts
                  </span>
                  {activity.racCodigo && (
                    <span className="badge border-warning/50 bg-warning/10 text-2xl text-warning">
                      {activity.racCodigo}
                      {racNome(activity.racCodigo) ? ` · ${racNome(activity.racCodigo)}` : ''}
                    </span>
                  )}
                </div>

                <h2 className="display text-4xl font-bold text-white">{activity.titulo}</h2>
                {activity.enunciado && <p className="text-2xl text-silver/80">{activity.enunciado}</p>}

                {activity.activityType === 'PUZZLE_RAC' ? (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {activity.puzzle?.pistas?.length > 0 && (
                      <div className="rounded-2xl border border-night-600 bg-night-900/60 p-4">
                        <p className="text-lg uppercase tracking-widest text-warning">Pistas</p>
                        <ul className="mt-2 list-disc pl-6 text-xl text-silver/80">
                          {activity.puzzle.pistas.map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {activity.puzzle?.tipo === 'LOCK_CODE' ? (
                      <div className="rounded-2xl border border-night-600 bg-night-900/60 p-4">
                        <p className="text-lg uppercase tracking-widest text-warning">Cadeado</p>
                        <div className="mt-3 flex items-center gap-3">
                          {Array.from({ length: Number(activity.puzzle.tamanho) || 0 }).map((_, i) => (
                            <span
                              key={i}
                              className="display flex h-16 w-12 items-center justify-center rounded-xl border border-night-500 bg-night-800 text-4xl font-bold text-white"
                            >
                              ?
                            </span>
                          ))}
                        </div>
                        <p className="mt-3 text-lg text-silver/70">
                          Descubra a combinação de {activity.puzzle.tamanho} dígitos no seu celular.
                        </p>
                      </div>
                    ) : activity.puzzle?.tipo === 'PAIR_MATCH' ? (
                      <div className="rounded-2xl border border-night-600 bg-night-900/60 p-4">
                        <p className="text-lg uppercase tracking-widest text-warning">Ligue os pares</p>
                        <div className="mt-2 flex flex-col gap-4">
                          <div>
                            <p className="text-base uppercase tracking-widest text-silver/50">Itens</p>
                            <ul className="mt-1 list-disc pl-6 text-xl text-silver/80">
                              {(activity.puzzle.riscos || []).map((r, i) => (
                                <li key={i}>{r}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="text-base uppercase tracking-widest text-silver/50">Pares</p>
                            <ul className="mt-1 list-disc pl-6 text-xl text-silver/80">
                              {(activity.puzzle.controles || []).map((c, i) => (
                                <li key={i}>{c}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    ) : (
                      activity.puzzle?.itens?.length > 0 && (
                        <div className="rounded-2xl border border-night-600 bg-night-900/60 p-4">
                          <p className="text-lg uppercase tracking-widest text-warning">
                            {activity.puzzle.tipo === 'RISK_SPOTS' ? 'Pontos para analisar' : 'Etapas para ordenar'}
                          </p>
                          <ul className="mt-2 list-disc pl-6 text-xl text-silver/80">
                            {activity.puzzle.itens.map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {(activity.opcoes || []).map((opcao) => {
                      const count = stats?.distribution?.[opcao.chave] ?? 0;
                      const pct = answered > 0 ? Math.round((count / answered) * 100) : 0;
                      return (
                        <div
                          key={opcao.chave}
                          className="flex items-center gap-4 rounded-3xl border-b-4 border-black/30 p-4"
                          style={{ backgroundColor: OPTION_COLORS[opcao.chave] }}
                        >
                          <span className="display flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-2xl font-bold text-night-900">
                            {opcao.chave}
                          </span>
                          <span className="flex-1 text-2xl font-bold text-white">{opcao.texto}</span>
                          <div className="w-40 shrink-0">
                            <div className="h-3 w-full overflow-hidden rounded-full bg-night-900">
                              <div
                                className="h-full rounded-full bg-white transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="mt-1 text-right text-lg font-bold text-white">{count} respostas</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {/* Revisão do VAR */}
      {showVar && (
        <section className="flex flex-col gap-6">
          <div className="card flex items-center justify-center gap-6 border-warning/60 bg-warning/15 py-8">
            <Siren className="h-16 w-16 animate-pulse text-warning" />
            <p className="display text-6xl font-bold text-warning">CHAMANDO O VAR</p>
          </div>

          {!reveal ? (
            <div className="card text-center text-2xl text-silver/70">Analisando o lance no monitor...</div>
          ) : (
            <>
              {/* Gabarito + explicação */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className="card flex flex-col gap-4 border-safe/50">
                  <div className="flex items-center gap-3 text-safe">
                    <CheckCircle2 className="h-9 w-9" />
                    <p className="display text-3xl font-bold">
                      {reveal.puzzle?.solucao ? 'Solução Correta' : 'Alternativa Correta'}
                    </p>
                  </div>
                  {reveal.puzzle?.solucao ? (
                    <PuzzleSolution puzzle={reveal.puzzle} solucao={reveal.puzzle.solucao} size="lg" />
                  ) : (
                    (reveal.opcoes || [])
                      .filter((o) => o.chave === reveal.correctOptionKey)
                      .map((opcao) => (
                        <div key={opcao.chave} className="flex items-center gap-4">
                          <span className="display flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-safe text-4xl font-bold text-night-900">
                            {opcao.chave}
                          </span>
                          <p className="text-3xl text-white">{opcao.texto}</p>
                        </div>
                      ))
                  )}
                </div>

                <div className="card flex flex-col gap-4">
                  <div className="flex items-center gap-3 text-gold">
                    <Gavel className="h-9 w-9" />
                    <p className="display text-3xl font-bold">Placar do Lance</p>
                  </div>
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div>
                      <p className="display text-6xl font-bold text-safe">{reveal.correctCount}</p>
                      <p className="text-lg uppercase tracking-widest text-silver/60">Acertos</p>
                    </div>
                    <div>
                      <p className="display text-6xl font-bold text-gold">{reveal.yellowCards}</p>
                      <p className="text-lg uppercase tracking-widest text-silver/60">Amarelos</p>
                    </div>
                    <div>
                      <p className="display text-6xl font-bold text-danger">{reveal.redCards}</p>
                      <p className="text-lg uppercase tracking-widest text-silver/60">Vermelhos</p>
                    </div>
                  </div>
                  <p className="text-center text-xl text-silver/60">{reveal.total} respostas registradas</p>
                </div>
              </div>

              {/* Explicação do VAR (fonte grande para leitura no pátio) */}
              {reveal.explicacaoVar && (
                <div className="card flex flex-col gap-3 border-electric/40 bg-electric/5">
                  <p className="display text-3xl font-bold text-electric-light">Explicação do VAR</p>
                  <p className="text-3xl leading-relaxed text-white">{reveal.explicacaoVar}</p>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Placar: ranking geral + Torcida Campeã + destaques */}
      {showLeaderboard && (
        <section className="flex flex-col gap-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="card flex flex-col gap-3 lg:col-span-2">
              <h2 className="display text-4xl font-bold text-gold">Placar Geral — Top 15</h2>
              <RankingTable ranking={standings?.ranking || []} limit={15} size="md" />
            </div>
            <div className="card flex flex-col gap-3 border-gold/50">
              <div className="flex items-center gap-3 text-gold">
                <Crown className="h-8 w-8" />
                <h2 className="display text-3xl font-bold">Torcida Campeã</h2>
              </div>
              <TorcidaPanel torcida={standings?.torcida} limit={5} size="md" />
            </div>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="display text-3xl font-bold text-gold">Destaques da Partida</h2>
            <HighlightsPanel highlights={standings?.highlights} size="md" />
          </div>
        </section>
      )}

      {/* A FINAL — Desafio de Desempate */}
      {showFinal && (
        <section className="flex flex-col gap-6">
          <div className="card flex items-center justify-center gap-8 border-danger/60 bg-danger/15 py-8">
            <Flag className="h-20 w-20 animate-pulse text-danger" />
            <div className="text-center">
              <p className="display text-7xl font-bold text-danger">A FINAL</p>
              <p className="text-2xl uppercase tracking-[0.4em] text-silver/70">Desafio de Desempate</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="card flex flex-col gap-3">
              <h2 className="display text-3xl font-bold text-white">Finalistas em Campo</h2>
              {finalistList.length === 0 ? (
                <p className="text-xl text-silver/70">Finalistas ainda não definidos pela mesa de controle.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {finalistList.map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between rounded-xl border border-night-600 bg-night-900/60 p-4"
                    >
                      <span className="display text-3xl font-bold text-white">{p.nome}</span>
                      <span className="display text-3xl font-bold text-electric-light">{p.points}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card flex flex-col gap-3 border-gold/50">
              <h2 className="display text-3xl font-bold text-gold">Desafio Decisivo</h2>
              {activity ? (
                <>
                  <h3 className="display text-4xl font-bold text-white">{activity.titulo}</h3>
                  {activity.enunciado && <p className="text-2xl text-silver/80">{activity.enunciado}</p>}
                </>
              ) : (
                <p className="text-xl text-silver/70">Aguardando o Host selecionar o desafio da Final.</p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Pódio */}
      {showPodium && (
        <section className="flex flex-col gap-8">
          <div className="card flex items-center justify-center gap-6 border-gold/60 bg-gold/10 py-8">
            <Trophy className="h-16 w-16 text-gold" />
            <p className="display text-6xl font-bold text-gold">CERIMÔNIA DE PREMIAÇÃO</p>
          </div>

          <PodiumPanel podium={standings?.podium || []} size="lg" />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="card flex flex-col gap-3 border-gold/50">
              <div className="flex items-center gap-3 text-gold">
                <Crown className="h-8 w-8" />
                <h2 className="display text-3xl font-bold">Torcida Campeã</h2>
              </div>
              <TorcidaPanel torcida={standings?.torcida} limit={5} size="md" />
            </div>
            <div className="flex flex-col gap-3">
              <h2 className="display text-3xl font-bold text-gold">Destaques Especiais</h2>
              <HighlightsPanel highlights={standings?.highlights} size="md" />
            </div>
          </div>
        </section>
      )}

      {/* Torcidas em campo */}
      <section className="flex flex-col gap-4">
        <h2 className="display text-3xl font-bold text-gold">Torcidas em Campo</h2>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {ranked.map((team) => (
            <div key={team.id} className="card flex items-center gap-4">
              <TeamShield team={team} size={44} />
              <div className="min-w-0 flex-1">
                <p className="display truncate text-2xl font-semibold text-white">{team.name}</p>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-night-900">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-electric to-electric-light transition-all duration-500"
                    style={{ width: `${Math.round((team.fans / maxFans) * 100)}%` }}
                  />
                </div>
              </div>
              <p className="display text-4xl font-bold text-electric-light">{team.fans}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-auto text-center text-lg text-silver/40">
        RACs • Regras de Ouro • NRs • Engenharia • Omega Service
      </footer>
    </main>
  );
}
