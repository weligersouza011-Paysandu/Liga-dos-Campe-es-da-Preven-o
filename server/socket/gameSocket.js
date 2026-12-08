/**
 * Camada de tempo real (Socket.IO).
 *
 * Salas:
 *   - `players` -> todos os celulares dos participantes (PlayerMobile)
 *   - `tv`      -> telão do evento (TvScreen)
 *   - `admin`   -> mesa de controle do ADM (AdminHost)
 *   - `team:<id>` -> participantes de uma equipe específica
 *
 * Eventos recebidos (cliente -> servidor):
 *   player:join   { name, teamId, participantId } -> entra como participante
 *   player:answer { participantId, optionKey }    -> envia resposta (com ack)
 *   tv:join       {}                              -> entra como telão (leitura)
 *   admin:join    {}                              -> entra como ADM
 *   state:request {}                              -> pede o estado atual do jogo
 *   admin:set-phase { token, phase, message }     -> troca a fase (ADM)
 *   admin:set-activity { token, activityId }      -> define o desafio ativo (ADM)
 *   admin:set-tournament { token, size }          -> torneio de 10/20/30 ou todas (ADM)
 *   ping:latency <clientTime>                     -> medição de latência
 *
 * Eventos emitidos (servidor -> cliente):
 *   player:joined, tv:ready, admin:ready, admin:error
 *   players:update, teams:updated, game:state, game:phase, game:activity, pong:latency
 *   round:stats  (admin/tv) -> total respondido + distribuição + cartões (SEM gabarito)
 *   round:reveal (tv/admin/players) -> resolução do lance na Revisão do VAR
 *   player:result (celular) -> resultado individual (acertou/cartão/pontuação)
 *   standings:updated (todos) -> ranking, pódio, destaques e Torcida Campeã (Fase 6)
 */
import { query } from '../config/db.js';
import {
  getGameState,
  setGamePhase,
  setActiveActivity,
  setFinalists,
  setTournamentSize,
} from '../database/gameState.js';
import { getTeamsSnapshot } from '../routes/teams.js';
import { verifyToken } from '../routes/auth.js';
import {
  ANSWER_PHASES,
  buildReveal,
  getParticipantResult,
  publishRoundStats,
  REVEAL_PHASES,
  submitAnswer,
} from '../services/scoring.js';
import { buildStandings, publishStandings, schedulePublishStandings } from '../services/standings.js';

import { drawActivity } from '../services/wheel.js';

const MAX_NAME_LEN = 80;
const SPIN_MS = 5000;
const SPIN_HOLD_MS = 1800;
const RANKING_AFTER_MS = 12000;

/** Fases em que o placar completo precisa ser republicado imediatamente. */
const STANDINGS_PHASES = ['LEADERBOARD', 'FINAL_TIEBREAKER', 'PODIUM'];

/** Janela de coalescing do placar ao vivo da rodada em rajadas de respostas. */
const ROUND_STATS_DEBOUNCE_MS = Number(process.env.ROUND_STATS_DEBOUNCE_MS ?? 200);

export function registerGameSocket(io) {
  /** Registro em memória dos participantes conectados: socket.id -> player */
  const connectedPlayers = new Map();

  const snapshotPlayers = () => Array.from(connectedPlayers.values());

  /**
   * Coalescing do placar ao vivo da rodada (`round:stats`).
   * Numa rajada de respostas (100 celulares em poucos segundos) agenda uma única
   * republicação ~200 ms após a primeira, sempre recalculando do banco.
   */
  let roundStatsTimer = null;
  let pendingRoundStatsActivityId = null;

  const scheduleRoundStats = (activityId, delay = ROUND_STATS_DEBOUNCE_MS) => {
    pendingRoundStatsActivityId = activityId;
    if (roundStatsTimer) return; // já há uma emissão agendada (a última activityId vence).
    roundStatsTimer = setTimeout(async () => {
      roundStatsTimer = null;
      const id = pendingRoundStatsActivityId;
      pendingRoundStatsActivityId = null;
      await publishRoundStats(io, id);
    }, delay);
    if (typeof roundStatsTimer.unref === 'function') roundStatsTimer.unref();
  };

  /** Cancela um `round:stats` agendado (ex.: ao trocar o desafio ativo). */
  const cancelRoundStats = () => {
    if (roundStatsTimer) {
      clearTimeout(roundStatsTimer);
      roundStatsTimer = null;
    }
    pendingRoundStatsActivityId = null;
  };

  const broadcastPlayers = () => {
    const list = snapshotPlayers();
    io.to('tv').emit('players:update', list);
    io.to('admin').emit('players:update', list);
  };

  const broadcastTeams = async () => {
    try {
      const snapshot = await getTeamsSnapshot();
      io.to('tv').emit('teams:updated', snapshot);
      io.to('admin').emit('teams:updated', snapshot);
    } catch (err) {
      console.error('[Socket] Falha ao emitir teams:updated:', err.message);
    }
  };

  const sendGameState = async (socket) => {
    try {
      socket.emit('game:state', await getGameState());
    } catch (err) {
      console.error('[Socket] Falha ao carregar o estado do jogo:', err.message);
    }
  };

  /** Envia o placar atual (ranking/destaques/torcida) a um socket recém-conectado. */
  const sendStandings = async (socket) => {
    try {
      socket.emit('standings:updated', await buildStandings());
    } catch (err) {
      console.error('[Socket] Falha ao enviar o placar ao cliente:', err.message);
    }
  };

  /**
   * Envia a cada celular conectado o seu resultado individual do lance atual
   * (acertou, cartão recebido, delta de pontos e nova pontuação).
   */
  const sendIndividualResults = async (activityId, gamePhase) => {
    try {
      const { rows } = await query(
        `SELECT s.participant_id,
                s.is_correct,
                s.points_awarded,
                s.payload->'solution' AS solution,
                UPPER(COALESCE(s.payload->>'cartao', ''))    AS cartao,
                UPPER(COALESCE(s.payload->>'optionKey', '')) AS option_key,
                p.points       AS pontuacao,
                p.yellow_cards AS yellow_cards,
                p.red_cards    AS red_cards
           FROM submissions s
           JOIN participants p ON p.id = s.participant_id
          WHERE s.activity_id = $1`,
        [activityId]
      );
      const byParticipant = new Map(rows.map((r) => [r.participant_id, r]));

      for (const [socketId, player] of connectedPlayers.entries()) {
        if (!player.participantId) continue;
        const row = byParticipant.get(player.participantId);
        if (!row) continue;
        const cartao = row.cartao === 'AMARELO' || row.cartao === 'VERMELHO' ? row.cartao : null;
        io.to(socketId).emit('player:result', {
          activityId,
          phase: gamePhase,
          answered: true,
          optionKey: row.option_key || null,
          solution: row.solution || null,
          acertou: row.is_correct === true,
          cartaoRecebido: cartao,
          pontosDelta: row.points_awarded ?? 0,
          pontuacao: row.pontuacao ?? 0,
          yellowCards: row.yellow_cards ?? 0,
          redCards: row.red_cards ?? 0,
        });
      }
    } catch (err) {
      console.error('[Socket] Falha ao enviar resultados individuais:', err.message);
    }
  };

  /**
   * Revela a resolução do lance (Revisão do VAR): manda o gabarito + explicação
   * para tv/admin/players e o resultado individual para cada celular.
   */
  const publishReveal = async () => {
    try {
      const state = await getGameState();
      if (!state.activeActivityId) return;

      const reveal = await buildReveal(state.activeActivityId);
      if (!reveal) return;

      io.to('tv').emit('round:reveal', reveal);
      io.to('admin').emit('round:reveal', reveal);
      io.to('players').emit('round:reveal', reveal);

      await sendIndividualResults(reveal.activityId, state.phase);
    } catch (err) {
      console.error('[Socket] Falha ao publicar a Revisão do VAR:', err.message);
    }
  };

  /** Envia a um celular recém-conectado o estado atual da rodada (se revelada). */
  const sendPlayerRound = async (socket, participantId) => {
    if (!participantId) return;
    try {
      const state = await getGameState();
      if (!state.activeActivityId) return;
      if (!REVEAL_PHASES.includes(state.phase)) return;

      const reveal = await buildReveal(state.activeActivityId);
      if (reveal) socket.emit('round:reveal', reveal);

      const result = await getParticipantResult(participantId, state.activeActivityId);
      if (result) socket.emit('player:result', { ...result, phase: state.phase });
    } catch (err) {
      console.error('[Socket] Falha ao enviar a rodada ao participante:', err.message);
    }
  };

  let spinning = false;

  /** Ao entrar em A Final, coloca na tela o desafio marcado como decisivo. */
  const activateFinalActivity = async () => {
    const { activeActivityId } = await getGameState();
    const { rows } = await query(
      'SELECT id FROM activities WHERE eh_final ORDER BY (id = $1) DESC NULLS LAST, ordem, id LIMIT 1',
      [activeActivityId]
    );
    if (rows.length && rows[0].id !== activeActivityId) await setActiveActivity(rows[0].id);
  };

  /** Quando todos respondem: mostra o gabarito e depois o ranking. */
  const closeIfEveryoneAnswered = async (activityId) => {
    try {
      const { phase, finalistIds } = await getGameState();
      // Na Final com finalistas definidos, espera por eles; senão, por quem está conectado.
      const ids =
        phase === 'FINAL_TIEBREAKER' && finalistIds.length
          ? finalistIds
          : [...new Set(snapshotPlayers().map((p) => p.participantId).filter(Boolean))];
      if (!ids.length) return;
      const { rows } = await query(
        `SELECT COUNT(*)::int AS pending FROM participants p
          WHERE p.id = ANY($2::uuid[])
            AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.activity_id = $1 AND s.participant_id = p.id)`,
        [activityId, ids]
      );
      if (rows[0].pending > 0) return;

      const state = await getGameState();
      if (!ANSWER_PHASES.includes(state.phase) || state.activeActivityId !== activityId) return;

      const review = await setGamePhase('VAR_REVIEW');
      io.emit('game:phase', review);
      io.emit('game:state', review);
      await publishReveal();
      await publishStandings(io);

      setTimeout(async () => {
        try {
          const now = await getGameState();
          if (now.phase !== 'VAR_REVIEW' || now.activeActivityId !== activityId) return;
          const board = await setGamePhase('LEADERBOARD');
          io.emit('game:phase', board);
          io.emit('game:state', board);
          await publishStandings(io);
        } catch (err) {
          console.error('[Socket] Falha ao abrir o ranking:', err.message);
        }
      }, RANKING_AFTER_MS);
    } catch (err) {
      console.error('[Socket] Falha ao encerrar a rodada:', err.message);
    }
  };

  io.on('connection', (socket) => {
    console.log(`[Socket] Conectado: ${socket.id}`);

    // Envia o estado atual imediatamente após a conexão.
    sendGameState(socket);

    // --- Participante (celular) -------------------------------------------
    socket.on('player:join', async (payload = {}) => {
      const player = {
        socketId: socket.id,
        participantId: payload.participantId || null,
        name: String(payload.name || '').trim().slice(0, MAX_NAME_LEN) || 'Participante',
        teamId: payload.teamId ?? null,
        joinedAt: new Date().toISOString(),
      };

      connectedPlayers.set(socket.id, player);
      socket.join('players');
      if (player.teamId != null) socket.join(`team:${player.teamId}`);

      socket.emit('player:joined', player);
      broadcastPlayers();
      await sendStandings(socket);

      // Marca o participante como online na base (se identificado).
      if (player.participantId) {
        try {
          await query('UPDATE participants SET is_online = TRUE, last_seen_at = NOW() WHERE id = $1', [
            player.participantId,
          ]);
          await broadcastTeams();
        } catch (err) {
          console.error('[Socket] Falha ao marcar participante online:', err.message);
        }

        // Se a rodada já foi revelada, recupera o veredito do VAR para este celular.
        await sendPlayerRound(socket, player.participantId);
      }
    });

    // --- Resposta do participante (celular) -------------------------------
    socket.on('player:answer', async (payload = {}, ack) => {
      const respond = (data) => {
        if (typeof ack === 'function') ack(data);
      };

      try {
        const participantId =
          payload.participantId || connectedPlayers.get(socket.id)?.participantId || null;

        const result = await submitAnswer({
          participantId,
          optionKey: payload.optionKey,
          solution: payload.solution,
        });

        // Confirma o recebimento SEM revelar o gabarito (o veredito sai no VAR).
        respond({
          ok: true,
          alreadyAnswered: result.alreadyAnswered,
          optionKey: result.optionKey,
          activityId: result.activityId,
        });

        if (!result.alreadyAnswered) {
          // Rajada de respostas: coalesce o placar da rodada e o ranking (~200 ms).
          scheduleRoundStats(result.activityId);
          schedulePublishStandings(io);
          await closeIfEveryoneAnswered(result.activityId);
        }
      } catch (err) {
        const message = err.message || 'Não foi possível registrar a resposta.';
        respond({ ok: false, error: message });
        socket.emit('player:error', { error: message });
      }
    });

    // --- Telão ------------------------------------------------------------
    socket.on('tv:join', async () => {
      socket.join('tv');
      socket.emit('tv:ready', { socketId: socket.id });
      socket.emit('players:update', snapshotPlayers());
      await sendGameState(socket);
      await broadcastTeams();
      await sendStandings(socket);
    });

    // --- ADM --------------------------------------------------------------
    socket.on('admin:join', async () => {
      socket.join('admin');
      socket.emit('admin:ready', { socketId: socket.id });
      socket.emit('players:update', snapshotPlayers());
      await sendGameState(socket);
      await broadcastTeams();
      await sendStandings(socket);
    });

    // --- Estado do jogo ---------------------------------------------------
    socket.on('state:request', () => sendGameState(socket));

    // --- Controle de fase (ADM) -------------------------------------------
    socket.on('admin:set-phase', async (payload = {}) => {
      const { token, phase, message } = payload;

      if (!verifyToken(token)) {
        socket.emit('admin:error', { error: 'Sessão expirada. Faça login novamente.' });
        return;
      }

      try {
        const entraNaFinal = String(phase || '').toUpperCase() === 'FINAL_TIEBREAKER';
        if (entraNaFinal) await activateFinalActivity();

        const gameState = await setGamePhase(phase, message ?? null);
        io.emit('game:phase', gameState);
        io.emit('game:state', gameState);
        console.log(`[Socket] Fase alterada para ${gameState.phase} por ${socket.id}`);

        if (entraNaFinal) {
          cancelRoundStats();
          await publishRoundStats(io, gameState.activeActivityId);
        }

        // Ao abrir a Revisão do VAR, revela o lance para tv/admin/players e
        // publica o resultado individual em cada celular.
        if (gameState.phase === 'VAR_REVIEW') {
          await publishReveal();
        }

        // Fases de placar/pódio: republica o ranking para telão, mesa e celulares.
        if (STANDINGS_PHASES.includes(gameState.phase)) {
          await publishStandings(io);
        }
      } catch (err) {
        socket.emit('admin:error', { error: err.message || 'Não foi possível alterar a fase.' });
      }
    });

    // --- Desafio ativo (ADM) ----------------------------------------------
    socket.on('admin:set-activity', async (payload = {}) => {
      const { token, activityId } = payload;

      if (!verifyToken(token)) {
        socket.emit('admin:error', { error: 'Sessão expirada. Faça login novamente.' });
        return;
      }

      try {
        const gameState = await setActiveActivity(activityId ?? null);
        io.emit('game:state', gameState);
        io.emit('game:activity', gameState);
        console.log(`[Socket] Desafio ativo -> ${gameState.activeActivityId}`);

        // Zera o placar ao vivo do telão/mesa ao trocar de desafio.
        cancelRoundStats();
        await publishRoundStats(io, gameState.activeActivityId);
      } catch (err) {
        socket.emit('admin:error', { error: err.message || 'Não foi possível definir o desafio ativo.' });
      }
    });

    // --- Roleta (ADM): sorteia, anima em todas as telas e abre a rodada ----
    socket.on('admin:spin', async (payload = {}) => {
      if (!verifyToken(payload.token)) {
        socket.emit('admin:error', { error: 'Sessão expirada. Faça login novamente.' });
        return;
      }
      if (spinning) return;
      spinning = true;

      try {
        const { tournamentSize } = await getGameState();
        if (tournamentSize) {
          const { rows } = await query('SELECT COUNT(*)::int AS total FROM activities WHERE jogada AND NOT eh_final');
          if (rows[0].total >= tournamentSize) {
            spinning = false;
            socket.emit('admin:error', { error: `O torneio de ${tournamentSize} perguntas terminou.` });
            return;
          }
        }

        const draw = await drawActivity();
        if (!draw) {
          spinning = false;
          socket.emit('admin:error', { error: 'Todas as perguntas já saíram na roleta.' });
          return;
        }

        // Fecha a rodada anterior antes de girar.
        const closed = await setGamePhase('LOBBY', 'Girando a roleta...');
        io.emit('game:state', closed);
        io.emit('wheel:spin', { ...draw, durationMs: SPIN_MS, holdMs: SPIN_HOLD_MS });

        setTimeout(async () => {
          try {
            cancelRoundStats();
            await setActiveActivity(draw.activityId);
            const gameState = await setGamePhase('IN_ROUND');
            io.emit('game:state', gameState);
            io.emit('game:activity', gameState);
            await publishRoundStats(io, draw.activityId);
          } catch (err) {
            console.error('[Socket] Falha ao abrir a rodada sorteada:', err.message);
          } finally {
            spinning = false;
          }
        }, SPIN_MS + SPIN_HOLD_MS);
      } catch (err) {
        spinning = false;
        socket.emit('admin:error', { error: err.message || 'Não foi possível girar a roleta.' });
      }
    });

    // --- Torneio (ADM): quantas perguntas a partida terá -------------------
    socket.on('admin:set-tournament', async (payload = {}) => {
      if (!verifyToken(payload.token)) {
        socket.emit('admin:error', { error: 'Sessão expirada. Faça login novamente.' });
        return;
      }

      try {
        io.emit('game:state', await setTournamentSize(payload.size ?? null));
      } catch (err) {
        socket.emit('admin:error', { error: err.message || 'Não foi possível definir o torneio.' });
      }
    });

    // --- A Final: definição dos finalistas (ADM) --------------------------
    socket.on('admin:set-finalists', async (payload = {}) => {
      const { token, finalistIds } = payload;

      if (!verifyToken(token)) {
        socket.emit('admin:error', { error: 'Sessão expirada. Faça login novamente.' });
        return;
      }

      try {
        const gameState = await setFinalists(finalistIds || []);
        io.emit('game:state', gameState);
        io.emit('game:activity', gameState);
        console.log(`[Socket] Finalistas de A Final -> ${gameState.finalistIds.length}`);
        await publishStandings(io);
      } catch (err) {
        socket.emit('admin:error', { error: err.message || 'Não foi possível salvar os finalistas.' });
      }
    });

    // --- Atualização manual do placar (ADM) -------------------------------
    socket.on('admin:refresh-standings', async (payload = {}) => {
      if (!verifyToken(payload.token)) {
        socket.emit('admin:error', { error: 'Sessão expirada. Faça login novamente.' });
        return;
      }
      await publishStandings(io);
    });

    // --- Medição de latência ---------------------------------------------
    socket.on('ping:latency', (clientTime) => {
      socket.emit('pong:latency', { clientTime, serverTime: Date.now() });
    });

    // --- Saída ------------------------------------------------------------
    socket.on('disconnect', async (reason) => {
      const player = connectedPlayers.get(socket.id);
      connectedPlayers.delete(socket.id);

      if (player) {
        broadcastPlayers();

        if (player.participantId) {
          try {
            await query('UPDATE participants SET is_online = FALSE, last_seen_at = NOW() WHERE id = $1', [
              player.participantId,
            ]);
            await broadcastTeams();
          } catch (err) {
            console.error('[Socket] Falha ao marcar participante offline:', err.message);
          }
        }
      }

      console.log(`[Socket] Desconectado: ${socket.id} (${reason})`);
    });
  });
}
