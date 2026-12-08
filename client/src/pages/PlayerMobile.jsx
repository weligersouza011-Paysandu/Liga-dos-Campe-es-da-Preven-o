import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Crown,
  Flag,
  Flame,
  Gavel,
  Hourglass,
  Info,
  Loader2,
  LogOut,
  Send,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Target,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';

import LeagueHeader from '../components/LeagueHeader.jsx';
import { TeamShield } from '../components/TeamSelector.jsx';
import { SpinOverlay, TemaBadge } from '../components/Wheel.jsx';
import { OPTION_COLORS } from '../constants/temas.js';
import BallDuo from '../components/BallDuo.jsx';
import AccessSwitch from '../components/AccessSwitch.jsx';
import PlayerAccess from '../components/PlayerAccess.jsx';
import BombCards, { CardResult } from '../components/BombCards.jsx';
import Confetti from '../components/Confetti.jsx';
import PuzzleRenderer from '../components/puzzles/PuzzleRenderer.jsx';
import PuzzleSolution from '../components/puzzles/PuzzleSolution.jsx';
import { emptySolution, isPuzzleComplete } from '../components/puzzles/puzzleUtils.js';
import {
  HighlightsPanel,
  RankingTable,
  TorcidaPanel,
} from '../components/standings/StandingsPanels.jsx';
import api from '../services/api.js';
import socket from '../services/socket.js';
import { TONE_CLASSES, phaseInfo } from '../constants/phases.js';
import { activityTypeInfo, racNome } from '../constants/activities.js';

const STORAGE_KEY = 'liga.participant';
const ID_KEY = 'liga.participantId';
const STREAK_KEY = 'liga.streak';
const STREAK_ACT_KEY = 'liga.streakActivity';

function loadStoredParticipant() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

function persistParticipant(participant) {
  if (!participant) {
    sessionStorage.removeItem(STORAGE_KEY);
    sessionStorage.removeItem(ID_KEY);
    sessionStorage.removeItem(STREAK_KEY);
    sessionStorage.removeItem(STREAK_ACT_KEY);
    return;
  }
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify(participant));
  sessionStorage.setItem(ID_KEY, participant.id);
}

/** Conta de 0 (ou do valor anterior) até o alvo. Respeita prefers-reduced-motion. */
function useCountUp(target, duration = 600) {
  const safeTarget = Number(target) || 0;
  const [display, setDisplay] = useState(safeTarget);
  const displayRef = useRef(safeTarget);

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const from = displayRef.current;
    if (reduce || from === safeTarget) {
      displayRef.current = safeTarget;
      setDisplay(safeTarget);
      return undefined;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      const next = Math.round(from + (safeTarget - from) * eased);
      displayRef.current = next;
      setDisplay(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [safeTarget, duration]);

  return display;
}

/** Número que conta até o valor e dá um "salto" quando muda. */
function AnimatedNumber({ value, className = '' }) {
  const shown = useCountUp(value);
  const [bumpKey, setBumpKey] = useState(0);
  const prevValue = useRef(Number(value) || 0);

  useEffect(() => {
    const next = Number(value) || 0;
    if (prevValue.current !== next) {
      prevValue.current = next;
      setBumpKey((k) => k + 1);
    }
  }, [value]);

  return (
    <span key={bumpKey} className={`inline-block ${bumpKey > 0 ? 'anim-bump' : ''} ${className}`}>
      {shown}
    </span>
  );
}

/** Seção recolhível (gabarito, torcida, pistas) — mantém a tela limpa. */
function Collapsible({ title, icon: Icon, children, defaultOpen = false }) {
  return (
    <details className="card group overflow-hidden p-0" open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-silver/80 transition hover:text-white">
        {Icon ? <Icon className="h-4 w-4 text-electric-light" /> : null}
        {title}
        <ChevronDown className="ml-auto h-4 w-4 transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-night-600 p-4">{children}</div>
    </details>
  );
}

/** Cartão aplicado pelo VAR, entrando com impacto. */
function CardSlam({ color, delta }) {
  const isYellow = color === 'AMARELO';
  return (
    <div
      className={`anim-slam relative flex items-center gap-4 rounded-2xl border p-5 ${
        isYellow ? 'border-gold/60 bg-gold/15' : 'border-danger/60 bg-danger/15'
      }`}
    >
      <span
        className={`h-20 w-14 shrink-0 rounded-lg shadow-lg ${
          isYellow ? 'bg-gold shadow-trophy' : 'bg-danger'
        }`}
      />
      <div>
        <p className={`display text-2xl font-bold ${isYellow ? 'text-gold' : 'text-danger'}`}>
          CARTÃO {isYellow ? 'AMARELO' : 'VERMELHO'}
        </p>
        <p className="text-sm font-semibold text-white">
          {isYellow ? 'Falta leve às Regras de Ouro' : 'Falta grave às Regras de Ouro'}
        </p>
        <p className="text-sm font-bold text-silver/80">{delta} pontos</p>
      </div>
    </div>
  );
}

/** Pastilha compacta de estatística (pontos, sequência, cartões). */
function Stat({ value, label, valueClass = 'text-white' }) {
  return (
    <div className="text-center leading-none">
      <p className={`display text-xl font-bold ${valueClass}`}>
        <AnimatedNumber value={value} />
      </p>
      <p className="mt-0.5 text-[10px] uppercase tracking-wider text-silver/50">{label}</p>
    </div>
  );
}

/**
 * Tela do participante (celular).
 * Fluxo: entrada por matrícula → Time do Coração → jogo ao vivo.
 *
 * Princípio de design: UMA ação por tela. A faixa de placar fica sempre
 * visível; o restante da tela mostra só o que importa naquele momento.
 */
export default function PlayerMobile() {
  const [participant, setParticipant] = useState(loadStoredParticipant);
  const [teams, setTeams] = useState([]);
  const [gameState, setGameState] = useState(null);
  const [error, setError] = useState('');
  // Estado de conexão (resiliente para o pátio): online | reconectando | offline.
  const [connState, setConnState] = useState(socket.connected ? 'online' : 'offline');

  // Estado da rodada (Fase 4)
  const [round, setRound] = useState(null); // { activity, myAnswer, reveal, result, participant }
  const [selected, setSelected] = useState('');
  const [solution, setSolution] = useState(null); // resposta do puzzle de RAC (Fase 5)
  const [answerState, setAnswerState] = useState('idle'); // idle | sending | sent

  // Placar/estatísticas (Fase 6)
  const [standings, setStandings] = useState(null);

  // Gamificação local: sequência de acertos (persistida na sessão).
  const [streak, setStreak] = useState(() => Number(sessionStorage.getItem(STREAK_KEY)) || 0);

  const participantRef = useRef(participant);
  useEffect(() => {
    participantRef.current = participant;
  }, [participant]);

  const lastActivityRef = useRef(null);

  /** Recarrega o estado completo da rodada para este participante. */
  const loadRound = useCallback(async () => {
    const current = participantRef.current;
    if (!current?.id) return;
    try {
      const data = await api.getCurrentRound(current.id);
      setRound(data);
      if (data.gameState) setGameState(data.gameState);
      const id = data.activity?.id ?? null;
      const changed = lastActivityRef.current !== id;
      lastActivityRef.current = id;
      if (data.myAnswer) {
        setSelected(data.myAnswer.optionKey || '');
        setAnswerState('sent');
      } else {
        if (changed) setSelected('');
        setAnswerState((prev) => (!changed && prev === 'sending' ? prev : 'idle'));
      }
    } catch {
      /* mantém o estado atual em caso de falha pontual de rede */
    }
  }, []);

  // Reinicia a solução do puzzle sempre que o desafio da rodada muda.
  const activePuzzleTipo = round?.activity?.puzzle?.tipo || null;
  const activeActivityId = round?.activity?.id || null;
  useEffect(() => {
    setSolution(activePuzzleTipo ? emptySolution(activePuzzleTipo) : null);
  }, [activeActivityId, activePuzzleTipo]);

  // Rede de segurança: mesmo se um evento se perder (tela apagada, sinal fraco),
  // o celular se atualiza a cada 4 s e quando volta para a frente.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      if (!socket.connected) socket.connect();
      loadRound();
    };
    const timer = setInterval(refresh, 4000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [loadRound]);

  // Carga inicial + listeners de Socket.IO.
  useEffect(() => {
    let active = true;

    api
      .getTeams()
      .then((data) => {
        if (!active) return;
        setTeams(data.teams || []);
        if (data.gameState) setGameState(data.gameState);
      })
      .catch(() => {});

    api.getStandings().then((data) => active && setStandings(data)).catch(() => {});

    const onConnect = () => {
      setConnState('online');
      const current = participantRef.current;
      if (current) {
        socket.emit('player:join', {
          participantId: current.id,
          name: current.name,
          teamId: current.teamId,
        });
      }
      // Recupera imediatamente o estado da partida e a rodada atual (reconexão).
      loadRound();
    };
    const onDisconnect = () => setConnState('offline');
    const onReconnectAttempt = () => setConnState('reconnecting');

    // Toda mudança de estado/fase re-sincroniza a rodada (inclui gabarito no VAR).
    const onState = (state) => {
      setGameState(state);
      loadRound();
    };
    const onReveal = (reveal) => setRound((prev) => ({ ...prev, reveal }));
    const onResult = (result) => setRound((prev) => ({ ...prev, result }));
    const onPlayerError = (payload) => setError(payload?.error || 'Erro ao enviar a resposta.');
    const onStandings = (payload) => setStandings(payload);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('reconnect_attempt', onReconnectAttempt);
    socket.on('game:state', onState);
    socket.on('game:phase', onState);
    socket.on('game:activity', onState);
    socket.on('round:reveal', onReveal);
    socket.on('player:result', onResult);
    socket.on('player:error', onPlayerError);
    socket.on('standings:updated', onStandings);

    if (!socket.connected) socket.connect();
    else onConnect();

    return () => {
      active = false;
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('reconnect_attempt', onReconnectAttempt);
      socket.off('game:state', onState);
      socket.off('game:phase', onState);
      socket.off('game:activity', onState);
      socket.off('round:reveal', onReveal);
      socket.off('player:result', onResult);
      socket.off('player:error', onPlayerError);
      socket.off('standings:updated', onStandings);
    };
  }, [loadRound]);

  // Sempre que o participante muda, reanuncia no Socket.IO e recarrega a rodada.
  useEffect(() => {
    if (!participant) {
      setRound(null);
      setSelected('');
      setAnswerState('idle');
      return;
    }
    if (socket.connected) {
      socket.emit('player:join', {
        participantId: participant.id,
        name: participant.name,
        teamId: participant.teamId,
      });
    }
    loadRound();
  }, [participant, loadRound]);

  const step = !participant ? 'access' : 'locker';
  const phase = phaseInfo(gameState?.phase);
  const myTeam = participant?.teamId != null ? teams.find((t) => t.id === participant.teamId) : null;

  const activity = round?.activity || null;
  const myAnswer = round?.myAnswer || null;
  const reveal = round?.reveal || null;
  const result = round?.result || null;

  // Placar individual (Fase 6)
  const myEntry = standings?.ranking?.find((entry) => entry.id === participant?.id) || null;
  const finalistIds = gameState?.finalistIds || standings?.gameState?.finalistIds || [];
  const isFinalist = Boolean(participant?.id && finalistIds.includes(participant.id));
  const isFinal = phase.value === 'FINAL_TIEBREAKER';
  // Na Final respondem os finalistas; sem finalistas definidos, todos.
  const canAnswer = phase.value === 'IN_ROUND' || (isFinal && (isFinalist || finalistIds.length === 0));
  const finalistList =
    standings?.finalists?.length > 0 ? standings.finalists : standings?.tie?.tiedParticipants || [];

  const currentPoints = result?.pontuacao ?? round?.participant?.points ?? participant?.points ?? 0;
  const currentYellow = result?.yellowCards ?? round?.participant?.yellowCards ?? participant?.yellowCards ?? 0;
  const currentRed = result?.redCards ?? round?.participant?.redCards ?? participant?.redCards ?? 0;

  // Atualiza a sequência de acertos uma única vez por desafio.
  useEffect(() => {
    if (!result?.answered || !activeActivityId) return;
    if (sessionStorage.getItem(STREAK_ACT_KEY) === String(activeActivityId)) return;
    sessionStorage.setItem(STREAK_ACT_KEY, String(activeActivityId));
    setStreak((s) => {
      const next = result.acertou ? s + 1 : 0;
      sessionStorage.setItem(STREAK_KEY, String(next));
      return next;
    });
  }, [result, activeActivityId]);

  // Conquistas derivadas do placar real (aparecem só quando conquistadas).
  const badges = [
    myEntry?.rank === 1 && { key: 'lider', label: 'Líder da Liga', icon: Crown, tone: 'text-gold border-gold/50 bg-gold/10' },
    isFinalist && { key: 'final', label: 'Finalista', icon: Flag, tone: 'text-danger border-danger/50 bg-danger/10' },
    myEntry?.sem_cartoes && myEntry?.total_respostas > 0 && {
      key: 'limpo',
      label: 'Jogo Limpo',
      icon: ShieldCheck,
      tone: 'text-safe border-safe/50 bg-safe/10',
    },
    myEntry?.acertos >= 5 && { key: 'artilheiro', label: 'Artilheiro', icon: Target, tone: 'text-electric-light border-electric/50 bg-electric/10' },
  ].filter(Boolean);

  function handleSelect(optionKey) {
    if (answerState !== 'idle') return; // trava a troca após o envio
    setSelected(optionKey);
    setError('');
  }

  function handleSubmit() {
    if (answerState !== 'idle') return;

    const isPuzzle = activity?.activityType === 'PUZZLE_RAC';
    if (isPuzzle) {
      if (!isPuzzleComplete(activity.puzzle, solution)) return;
    } else if (!selected) {
      return;
    }

    setAnswerState('sending');
    setError('');

    const payload = isPuzzle
      ? { participantId: participant.id, solution }
      : { participantId: participant.id, optionKey: selected };

    const finalize = (response) => {
      if (response?.ok) {
        setAnswerState('sent');
        setRound((prev) => ({
          ...prev,
          myAnswer: isPuzzle ? { solution } : { optionKey: response.optionKey || selected },
        }));
      } else {
        setAnswerState('idle');
        setError(response?.error || 'Não foi possível enviar. Tente novamente.');
      }
    };

    if (socket.connected) {
      socket.emit('player:answer', payload, (response) => finalize(response));
    } else {
      const answer = isPuzzle ? { solution } : { optionKey: selected };
      api
        .submitAnswer(participant.id, answer)
        .then((response) => finalize({ ok: true, ...response }))
        .catch((err) => finalize({ ok: false, error: err.message }));
    }
  }

  function handleExit() {
    persistParticipant(null);
    setParticipant(null);
    setError('');
    setRound(null);
    setStreak(0);
  }

  // Distância até o líder, para a barrinha de progresso.
  const leaderPoints = standings?.ranking?.[0]?.points ?? 0;
  const progressPct = leaderPoints > 0 ? Math.min(100, Math.round((currentPoints / leaderPoints) * 100)) : 0;
  const isLeader = Boolean(myEntry?.rank === 1 && currentPoints > 0);

  // ------------------------------------------------------------------ Render
  return (
    <main className="mx-auto flex min-h-full w-full max-w-md flex-col gap-4 p-4 sm:p-5">
      <SpinOverlay />
      <LeagueHeader
        size="sm"
        shine={step === 'access'}
        right={
          <span className="inline-flex items-center gap-1 text-xs font-medium">
            {connState === 'online' ? (
              <>
                <Wifi className="h-4 w-4 text-safe" />
                <span className="text-safe">online</span>
              </>
            ) : connState === 'reconnecting' ? (
              <>
                <Wifi className="h-4 w-4 animate-pulse text-warning" />
                <span className="text-warning">reconectando…</span>
              </>
            ) : (
              <>
                <WifiOff className="h-4 w-4 text-danger" />
                <span className="text-danger">offline</span>
              </>
            )}
          </span>
        }
      />

      {step === 'access' && (
        <>
          <BallDuo />
          <AccessSwitch active="player" />
          <PlayerAccess
            onEnter={(data) => {
              setParticipant(data.participant);
              persistParticipant(data.participant);
              if (data.gameState) setGameState(data.gameState);
            }}
          />
        </>
      )}

      {/* ---------------------------------------------------- Jogo */}

      {step === 'locker' && (
        <section className="flex flex-col gap-4">
          {/* Faixa de placar: sempre visível, sempre compacta */}
          <div className="card flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              {myTeam ? <TeamShield team={myTeam} size={40} /> : null}
              <div className="min-w-0 flex-1">
                <p className="display truncate text-base font-bold text-white">{participant.name}</p>
                <p className="truncate text-[11px] text-silver/60">
                  {myEntry ? `${myEntry.rank}º no ranking` : participant.sector || 'Boa sorte!'}
                </p>
              </div>
              <div className="flex items-start gap-4">
                <Stat value={currentPoints} label="Pontos" valueClass="text-electric-light" />
                <div className="text-center leading-none">
                  <p className="display flex items-center justify-center gap-1 text-xl font-bold text-gold">
                    <Flame
                      className={`h-4 w-4 transition-transform ${
                        streak > 0 ? 'anim-pulse scale-110 text-gold' : 'text-silver/30'
                      }`}
                    />
                    <AnimatedNumber value={streak} />
                  </p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-wider text-silver/50">Seguidas</p>
                </div>
                <div className="text-center leading-none">
                  <p className="display flex items-center justify-center gap-1 text-xl font-bold">
                    <span className="inline-block h-4 w-3 rounded-sm bg-gold" />
                    <AnimatedNumber value={currentYellow} />
                  </p>
                  <p className="mt-0.5 text-[10px] uppercase tracking-wider text-silver/50">
                    <span className="inline-block h-3 w-2 rounded-sm bg-danger align-middle" />{' '}
                    <AnimatedNumber value={currentRed} />
                  </p>
                </div>
              </div>
            </div>

            {leaderPoints > 0 && (
              <div className="flex flex-col gap-1">
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-night-900">
                  <div
                    className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-electric to-electric-light transition-all duration-700 ease-out"
                    style={{ width: `${progressPct}%` }}
                  >
                    <span className="anim-shimmer pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                  </div>
                </div>
                <p className="text-[11px] text-silver/60">
                  {isLeader ? (
                    'Você lidera a Liga!'
                  ) : (
                    <>
                      Faltam{' '}
                      <AnimatedNumber
                        value={leaderPoints - currentPoints}
                        className="font-bold text-white"
                      />{' '}
                      pts para o líder
                    </>
                  )}
                </p>
              </div>
            )}
          </div>

          {badges.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {badges.map((b, index) => (
                <span
                  key={b.key}
                  style={{ animationDelay: `${index * 90}ms` }}
                  className={`badge anim-pop ${b.tone}`}
                >
                  <b.icon className="h-3.5 w-3.5" />
                  {b.label}
                </span>
              ))}
            </div>
          )}

          {/* -------------------------------------------- A Final: chamada */}
          {isFinal && (
            <div
              className={`card anim-pop flex flex-col items-center gap-2 text-center ${
                canAnswer ? 'border-danger/60 bg-danger/10' : 'border-night-600'
              }`}
            >
              {canAnswer ? (
                <>
                  <Siren className="anim-pulse h-9 w-9 text-danger" />
                  <p className="display text-2xl font-bold text-danger">
                    {isFinalist ? 'VOCÊ ESTÁ NA FINAL!' : 'A FINAL!'}
                  </p>
                  <p className="text-sm text-silver/80">Desempate valendo o título. Dê o seu melhor lance!</p>
                </>
              ) : (
                <>
                  <Users className="h-8 w-8 text-silver/70" />
                  <p className="display text-xl font-bold text-white">A final está rolando</p>
                  <p className="text-sm text-silver/70">Só os finalistas respondem. Sua torcida ainda pode levar o título!</p>
                </>
              )}
            </div>
          )}

          {/* -------------------------------------------- Rodada ao vivo */}
          {canAnswer && (
            <div className="flex flex-col gap-4">
              {!activity ? (
                <div className="card flex flex-col items-center gap-3 py-10 text-center">
                  <Hourglass className="anim-pulse h-8 w-8 text-electric-light" />
                  <p className="display text-lg font-bold text-white">Bola rolando em instantes…</p>
                  <p className="text-sm text-silver/70">Aguarde o Host liberar o desafio.</p>
                </div>
              ) : activity.tema === 'DINAMICA' && !round?.card && !myAnswer ? (
                <BombCards participantId={participant.id} onPicked={(card) => setRound((prev) => ({ ...prev, card }))} />
              ) : (
                <>
                  <CardResult card={round?.card} />
                  {/* O desafio: a única ação da tela */}
                  <div
                    key={activity.id}
                    className={`card anim-rise flex flex-col gap-3 ${
                      activity.activityType === 'REGRA_OURO' ? 'border-gold/50' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <TemaBadge tema={activity.tema} className="text-sm" />
                      {activity.activityType === 'REGRA_OURO' ? (
                        <span className="badge border-gold/60 bg-gold/15 text-gold">
                          <Trophy className="h-3.5 w-3.5" /> REGRA DE OURO
                        </span>
                      ) : (
                        <span className="badge border-electric/50 bg-electric/10 text-electric-light">
                          {activityTypeInfo(activity.activityType).short}
                        </span>
                      )}
                      {activity.racCodigo && (
                        <span className="badge border-night-600 bg-night-900/60 text-silver/80">
                          {activity.racCodigo}
                        </span>
                      )}
                      <span className="badge border-night-600 bg-night-900/60 text-silver/80">
                        vale {activity.pontos} pts
                      </span>
                    </div>

                    <p className="display text-xl font-bold text-white">{activity.titulo}</p>
                    {activity.enunciado && <p className="text-sm text-silver/80">{activity.enunciado}</p>}
                    {activity.activityType === 'PUZZLE_RAC' && racNome(activity.racCodigo) && (
                      <p className="text-xs text-warning">RAC: {racNome(activity.racCodigo)}</p>
                    )}
                  </div>

                  {activity.activityType === 'PUZZLE_RAC' ? (
                    <>
                      {activity.puzzle?.pistas?.length > 0 && (
                        <Collapsible title="Pistas do caso" icon={ShieldAlert}>
                          <ul className="list-disc space-y-1 pl-5 text-sm text-silver/80">
                            {activity.puzzle.pistas.map((pista, i) => (
                              <li key={i}>{pista}</li>
                            ))}
                          </ul>
                        </Collapsible>
                      )}

                      <div className="card anim-rise flex flex-col gap-3">
                        <PuzzleRenderer
                          puzzle={activity.puzzle}
                          value={solution}
                          onChange={setSolution}
                          disabled={answerState !== 'idle'}
                        />

                        {answerState === 'sent' ? (
                          <div className="anim-pop flex items-center gap-2 rounded-xl border border-safe/40 bg-safe/10 px-3 py-3 text-sm text-safe">
                            <CheckCircle2 className="h-5 w-5" />
                            Solução enviada! O VAR está analisando…
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={!isPuzzleComplete(activity.puzzle, solution) || answerState === 'sending'}
                            className="btn-primary w-full text-lg"
                          >
                            {answerState === 'sending' ? (
                              <Loader2 className="h-5 w-5 animate-spin" />
                            ) : (
                              <Send className="h-5 w-5" />
                            )}
                            {answerState === 'sending' ? 'Enviando...' : 'Confirmar solução'}
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-col gap-2.5">
                        {(activity.opcoes || []).map((opcao, index) => {
                          const isSelected = selected === opcao.chave;
                          const locked = answerState !== 'idle';
                          return (
                            <button
                              key={opcao.chave}
                              type="button"
                              disabled={locked}
                              onClick={() => handleSelect(opcao.chave)}
                              aria-pressed={isSelected}
                              style={{ '--i': index, backgroundColor: OPTION_COLORS[opcao.chave] }}
                              className={`anim-opt flex items-center gap-3 rounded-3xl border-b-4 border-black/30 p-4 text-left transition ${
                                isSelected ? 'scale-[1.02] ring-4 ring-white' : 'active:scale-[0.98]'
                              } ${(locked || selected) && !isSelected ? 'brightness-50' : ''}`}
                            >
                              <span
                                className="display flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-lg font-bold text-night-900"
                              >
                                {isSelected ? <Check className="h-5 w-5" /> : opcao.chave}
                              </span>
                              <span className="text-base font-bold text-white">{opcao.texto}</span>
                            </button>
                          );
                        })}
                      </div>

                      {answerState === 'sent' ? (
                        <div className="anim-pop flex items-center gap-2 rounded-xl border border-safe/40 bg-safe/10 px-3 py-3 text-sm text-safe">
                          <CheckCircle2 className="h-5 w-5" />
                          Chutou! Aguardando o VAR…
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSubmit}
                          disabled={!selected || answerState === 'sending'}
                          className="btn-primary w-full text-lg"
                        >
                          {answerState === 'sending' ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            <Send className="h-5 w-5" />
                          )}
                          {answerState === 'sending' ? 'Enviando...' : 'Confirmar resposta'}
                        </button>
                      )}

                      {myAnswer?.optionKey && answerState !== 'sent' && (
                        <p className="text-center text-xs text-silver/50">
                          Resposta já registrada: alternativa {myAnswer.optionKey}
                        </p>
                      )}
                    </>
                  )}
                </>
              )}
              {error && (
                <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
              )}
            </div>
          )}

          {/* -------------------------------------------- Revisão do VAR */}
          {phase.value === 'VAR_REVIEW' && (
            <div className="flex flex-col gap-4">
              {!activity ? (
                <div className="card flex flex-col items-center gap-3 py-10 text-center">
                  <Siren className="anim-pulse h-8 w-8 text-warning" />
                  <p className="display text-lg font-bold text-warning">VAR analisando o lance…</p>
                  <p className="text-sm text-silver/70">Aguarde a decisão no telão.</p>
                </div>
              ) : (
                <>
                  {/* O veredito: a única ação da tela */}
                  {result?.answered ? (
                    <>
                      {result.cartaoRecebido === 'AMARELO' && (
                        <CardSlam color="AMARELO" delta={result.pontosDelta} />
                      )}
                      {result.cartaoRecebido === 'VERMELHO' && (
                        <CardSlam color="VERMELHO" delta={result.pontosDelta} />
                      )}

                      {!result.cartaoRecebido && result.acertou && (
                        <div className="anim-pop relative overflow-hidden rounded-2xl border border-safe/60 bg-safe/15 p-5 text-safe">
                          <Confetti />
                          <div className="relative flex items-center gap-4">
                            <CheckCircle2 className="h-11 w-11 shrink-0" />
                            <div>
                              <p className="display text-2xl font-bold">BOLA NA REDE!</p>
                              <p className="text-sm font-semibold">
                                +{result.pontosDelta} pontos · jogada limpa
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {!result.cartaoRecebido && !result.acertou && (
                        <div className="anim-shake flex items-center gap-4 rounded-2xl border border-night-600 bg-night-900/60 p-5">
                          <XCircle className="h-11 w-11 shrink-0 text-silver/60" />
                          <div>
                            <p className="display text-2xl font-bold text-white">PRA FORA!</p>
                            <p className="text-sm font-semibold text-silver/70">
                              0 pontos, mas o jogo continua. Bora na próxima!
                            </p>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center gap-4 rounded-2xl border border-night-600 bg-night-900/60 p-5">
                      <Info className="h-9 w-9 shrink-0 text-silver/60" />
                      <div>
                        <p className="display text-lg font-bold text-white">Você ficou no banco</p>
                        <p className="text-sm text-silver/70">Não registrou resposta nesta rodada.</p>
                      </div>
                    </div>
                  )}

                  {/* Detalhes só quando o jogador quiser ver */}
                  {reveal && (
                    <Collapsible title="Ver o lance (gabarito do VAR)" icon={Gavel}>
                      <div className="flex flex-col gap-3">
                        {reveal.puzzle?.solucao ? (
                          <PuzzleSolution puzzle={reveal.puzzle} solucao={reveal.puzzle.solucao} />
                        ) : (
                          <div className="flex flex-col gap-2">
                            {(reveal.opcoes || []).map((opcao) => {
                              const isCorrect = opcao.chave === reveal.correctOptionKey;
                              const isMine = opcao.chave === (result?.optionKey || myAnswer?.optionKey);
                              return (
                                <div
                                  key={opcao.chave}
                                  className={`flex items-start gap-3 rounded-xl border p-3 ${
                                    isCorrect ? 'border-safe bg-safe/15' : 'border-night-600 bg-night-900/60'
                                  }`}
                                >
                                  <span
                                    className={`display flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-base font-bold ${
                                      isCorrect
                                        ? 'border-safe bg-safe text-night-900'
                                        : 'border-night-600 bg-night-800 text-silver'
                                    }`}
                                  >
                                    {isCorrect ? <Check className="h-4 w-4" /> : opcao.chave}
                                  </span>
                                  <div className="min-w-0 flex-1 pt-1">
                                    <p className={`text-sm ${isCorrect ? 'text-white' : 'text-silver/80'}`}>
                                      {opcao.texto}
                                    </p>
                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                                      {opcao.cartao === 'AMARELO' && (
                                        <span className="badge border-gold/50 bg-gold/10 text-gold">Amarelo −5</span>
                                      )}
                                      {opcao.cartao === 'VERMELHO' && (
                                        <span className="badge border-danger/50 bg-danger/10 text-danger">
                                          Vermelho −10
                                        </span>
                                      )}
                                      {isMine && <span className="text-electric-light">sua escolha</span>}
                                      <span className="text-silver/50">{opcao.escolhas ?? 0} escolheram</span>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {reveal.explicacaoVar && (
                          <div className="rounded-xl border border-electric/30 bg-electric/5 p-3">
                            <p className="text-xs font-semibold uppercase tracking-widest text-electric-light">
                              Explicação do VAR
                            </p>
                            <p className="mt-1 text-sm text-silver/90">{reveal.explicacaoVar}</p>
                          </div>
                        )}
                      </div>
                    </Collapsible>
                  )}
                </>
              )}
            </div>
          )}

          {/* -------------------------------------------- Placar */}
          {phase.value === 'LEADERBOARD' && (
            <div className="flex flex-col gap-4">
              <div className="card anim-pop flex flex-col gap-1 border-gold/40">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-silver/60">Seu lugar na tabela</p>
                {myEntry ? (
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="display text-3xl font-bold text-white">
                        <AnimatedNumber value={myEntry.rank} />º lugar
                      </p>
                      <p className="text-sm text-silver/70">
                        {myEntry.acertos}/{myEntry.total_respostas} acertos
                        {myEntry.sem_cartoes ? ' · sem cartões' : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="display text-3xl font-bold text-electric-light">
                        <AnimatedNumber value={myEntry.points} />
                      </p>
                      <p className="text-[11px] uppercase tracking-wider text-silver/60">pontos</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-silver/70">Você ainda não pontuou nesta partida.</p>
                )}
              </div>

              <div className="card flex flex-col gap-3">
                <div className="flex items-center gap-2 text-gold">
                  <Trophy className="h-5 w-5" />
                  <p className="display text-lg font-bold">Top 5 da Liga</p>
                </div>
                <RankingTable
                  ranking={standings?.ranking || []}
                  limit={5}
                  size="sm"
                  highlightId={participant.id}
                  animate
                />
              </div>

              <Collapsible title="Torcida Campeã" icon={Users}>
                <TorcidaPanel torcida={standings?.torcida} limit={3} size="sm" animate />
              </Collapsible>
            </div>
          )}

          {/* -------------------------------------------- A Final: quem está em campo */}
          {isFinal && (
            <div className="flex flex-col gap-4">
              {!canAnswer && activity && (
                <div className="card flex flex-col gap-2 border-gold/40">
                  <p className="text-xs uppercase tracking-widest text-silver/60">Desafio decisivo</p>
                  <p className="display text-xl font-bold text-white">{activity.titulo}</p>
                  {activity.enunciado && <p className="text-sm text-silver/80">{activity.enunciado}</p>}
                </div>
              )}

              <Collapsible title="Finalistas em campo" icon={Users} defaultOpen>
                {finalistList.length === 0 ? (
                  <p className="text-sm text-silver/70">Finalistas ainda não definidos pela mesa de controle.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {finalistList.map((p, index) => (
                      <li
                        key={p.id}
                        style={{ '--i': index }}
                        className={`anim-row flex items-center justify-between rounded-lg border px-3 py-2 ${
                          p.id === participant.id
                            ? 'anim-glow border-electric/60 bg-electric/10'
                            : 'border-night-600 bg-night-900/60'
                        }`}
                      >
                        <span className="text-sm text-white">
                          {p.nome}
                          {p.id === participant.id ? ' (você)' : ''}
                        </span>
                        <span className="display text-lg font-bold text-electric-light">
                          <AnimatedNumber value={p.points} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Collapsible>
            </div>
          )}

          {/* -------------------------------------------- Pódio */}
          {phase.value === 'PODIUM' && (
            <div className="flex flex-col gap-4">
              <div className="card anim-pop flex flex-col items-center gap-2 border-gold/50 bg-gold/5 text-center">
                <Trophy className="h-11 w-11 text-gold" />
                <p className="display text-2xl font-bold text-gold">FIM DE JOGO!</p>
                <p className="text-sm text-silver/80">Confira o pódio e os destaques da Liga.</p>
              </div>

              {myEntry && (
                <div className="card anim-pop flex items-center justify-between border-electric/40 bg-electric/5">
                  <div>
                    <p className="text-xs uppercase tracking-widest text-silver/60">Sua posição final</p>
                    <p className="display text-3xl font-bold text-white">
                      <AnimatedNumber value={myEntry.rank} />º lugar
                    </p>
                  </div>
                  <p className="display text-3xl font-bold text-electric-light">
                    <AnimatedNumber value={myEntry.points} /> pts
                  </p>
                </div>
              )}

              <div className="card flex flex-col gap-3">
                <p className="display text-lg font-bold text-gold">Pódio</p>
                <RankingTable
                  ranking={standings?.podium || []}
                  limit={3}
                  size="sm"
                  highlightId={participant.id}
                  animate
                />
              </div>

              <Collapsible title="Torcida Campeã" icon={Users}>
                <TorcidaPanel torcida={standings?.torcida} limit={3} size="sm" animate />
              </Collapsible>

              <Collapsible title="Destaques da Liga" icon={Trophy}>
                <HighlightsPanel highlights={standings?.highlights} size="sm" />
              </Collapsible>
            </div>
          )}

          {/* -------------------------------------------- Demais fases */}
          {!['IN_ROUND', 'VAR_REVIEW', 'LEADERBOARD', 'FINAL_TIEBREAKER', 'PODIUM'].includes(phase.value) && (
            <div className="card anim-rise flex flex-col items-center gap-2 py-8 text-center">
              <Hourglass className="anim-pulse h-8 w-8 text-electric-light" />
              <span className={`badge ${TONE_CLASSES[phase.tone]}`}>{phase.label}</span>
              <p className="text-sm text-silver/80">{gameState?.message || phase.hint}</p>
            </div>
          )}

          <div className="flex items-center justify-between text-xs text-silver/50">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {participant.matricula}
            </span>
            <button type="button" onClick={handleExit} className="inline-flex items-center gap-1 hover:text-danger">
              <LogOut className="h-3.5 w-3.5" />
              Sair desta sessão
            </button>
          </div>
        </section>
      )}

      <footer className="mt-auto text-center text-xs text-silver/40">
        RACs • Regras de Ouro • NRs • Engenharia • Omega Service
      </footer>
    </main>
  );
}
