/**
 * Motor de respostas, pontuação e cartões (Fase 4).
 *
 * Regras exatas:
 *   - Alternativa CORRETA ............... +activity.pontos   (cartão: null)
 *   - Alternativa com cartão AMARELO .... -5  (piso 0 na pontuação total) + 1 amarelo
 *   - Alternativa com cartão VERMELHO ... -10 (piso 0 na pontuação total) + 1 vermelho
 *   - Alternativa incorreta sem cartão .. 0   (cartão: null)
 *
 * Invariantes:
 *   - Uma única resposta por (participant_id, activity_id) — idempotente.
 *   - A pontuação total do participante NUNCA fica abaixo de 0 (piso mínimo).
 *   - `buildRoundStats` NUNCA expõe o gabarito (seguro para admin/tv em IN_ROUND).
 *   - `buildReveal` expõe o gabarito e só é usado na Revisão do VAR.
 */
import { query, pool } from '../config/db.js';
import { getGameState } from '../database/gameState.js';
import { temaDe } from './wheel.js';
import { getCard } from './cards.js';
import { describeAnswer, evaluatePuzzle, normalizePuzzle, toPublicPuzzle } from './puzzle.js';

/** Penalidade (em pontos) por cartão recebido. */
export const CARD_PENALTIES = { AMARELO: -5, VERMELHO: -10 };

/** Fases em que os celulares podem responder (rodada normal e A Final). */
export const ANSWER_PHASES = ['IN_ROUND', 'FINAL_TIEBREAKER'];

/** Fases em que o gabarito já pode ser revelado publicamente. */
export const REVEAL_PHASES = ['VAR_REVIEW', 'LEADERBOARD', 'PODIUM'];

function httpError(status, message) {
  const err = new Error(message);
  err.statusCode = status;
  return err;
}

/** Converte a linha de `activities` para o formato interno. */
export function mapActivityRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    activityType: row.activity_type,
    racCodigo: row.rac_codigo,
    tema: temaDe(row),
    titulo: row.titulo || row.title || '',
    enunciado: row.enunciado || row.description || '',
    pontos: row.pontos ?? 0,
    opcoes: row.opcoes ?? [],
    explicacaoVar: row.explicacao_var || '',
    ordem: row.ordem,
    ehFinal: row.eh_final,
  };
}

/** Busca um desafio pelo id. */
export async function getActivityById(activityId) {
  if (!activityId) return null;
  const { rows } = await query('SELECT * FROM activities WHERE id = $1', [activityId]);
  return rows.length ? mapActivityRow(rows[0]) : null;
}

/** Busca o desafio ativo da rodada (a partir do estado do jogo). */
export async function getActiveActivity() {
  const state = await getGameState();
  return state.activeActivityId ? getActivityById(state.activeActivityId) : null;
}

/** Localiza a alternativa escolhida pelo participante (A–E). */
export function findOption(activity, optionKey) {
  if (!activity || activity.activityType === 'PUZZLE_RAC') return null;
  const key = String(optionKey ?? '').trim().toUpperCase();
  if (!key) return null;
  const opcoes = Array.isArray(activity.opcoes) ? activity.opcoes : [];
  return opcoes.find((o) => String(o.chave ?? '').toUpperCase() === key) || null;
}

/**
 * Versão pública de um desafio para celulares/telão durante a rodada:
 * remove `correta` e `cartao` para não vazar o gabarito.
 */
export function toPublicActivity(activity) {
  if (!activity) return null;

  if (activity.activityType === 'PUZZLE_RAC') {
    const config = normalizePuzzle(activity.opcoes);
    return {
      id: activity.id,
      activityType: activity.activityType,
      racCodigo: activity.racCodigo,
      tema: activity.tema,
      titulo: activity.titulo,
      enunciado: activity.enunciado,
      pontos: activity.pontos,
      // `toPublicPuzzle` embaralha itens/colunas e NUNCA inclui o gabarito.
      puzzle: toPublicPuzzle(config, activity.id),
      opcoes: [],
    };
  }

  const opcoes = Array.isArray(activity.opcoes) ? activity.opcoes : [];
  return {
    id: activity.id,
    activityType: activity.activityType,
    racCodigo: activity.racCodigo,
    tema: activity.tema,
    titulo: activity.titulo,
    enunciado: activity.enunciado,
    pontos: activity.pontos,
    opcoes: opcoes.map((o) => ({ chave: o.chave, texto: o.texto })),
  };
}

/** Resposta já registrada de um participante para um desafio (ou null). */
export async function getParticipantAnswer(participantId, activityId) {
  if (!participantId || !activityId) return null;
  const { rows } = await query(
    `SELECT UPPER(COALESCE(payload->>'optionKey', '')) AS option_key, created_at
       FROM submissions
      WHERE participant_id = $1 AND activity_id = $2
      LIMIT 1`,
    [participantId, activityId]
  );
  if (!rows.length) return null;
  return { optionKey: rows[0].option_key || null, createdAt: rows[0].created_at };
}

/** Placar individual atual (pontos e cartões) do participante. */
export async function getParticipantSummary(participantId) {
  if (!participantId) return null;
  const { rows } = await query(
    `SELECT points, yellow_cards, red_cards FROM participants WHERE id = $1`,
    [participantId]
  );
  if (!rows.length) return null;
  return {
    points: rows[0].points ?? 0,
    yellowCards: rows[0].yellow_cards ?? 0,
    redCards: rows[0].red_cards ?? 0,
  };
}

/**
 * Estatísticas da rodada (SEM gabarito): total de respostas, distribuição por
 * alternativa e cartões emitidos. Seguro para emitir em IN_ROUND.
 */
export async function buildRoundStats(activityId) {
  if (!activityId) {
    return { activityId: null, total: 0, correct: 0, distribution: {}, yellowCards: 0, redCards: 0 };
  }

  const { rows } = await query(
    `SELECT UPPER(COALESCE(payload->>'optionKey', '?')) AS option_key,
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE is_correct)::int AS correct,
            COUNT(*) FILTER (WHERE UPPER(COALESCE(payload->>'cartao', '')) = 'AMARELO')::int  AS yellow,
            COUNT(*) FILTER (WHERE UPPER(COALESCE(payload->>'cartao', '')) = 'VERMELHO')::int AS red
       FROM submissions
      WHERE activity_id = $1
      GROUP BY 1`,
    [activityId]
  );

  const distribution = {};
  let total = 0;
  let correct = 0;
  let yellowCards = 0;
  let redCards = 0;

  for (const row of rows) {
    distribution[row.option_key] = row.total;
    total += row.total;
    correct += row.correct;
    yellowCards += row.yellow;
    redCards += row.red;
  }

  return { activityId, total, correct, distribution, yellowCards, redCards };
}

/**
 * Resolução completa do lance (COM gabarito) para a Revisão do VAR:
 * alternativa correta, explicação técnica e placar da rodada.
 */
export async function buildReveal(activityId) {
  const activity = await getActivityById(activityId);
  if (!activity) return null;

  const stats = await buildRoundStats(activityId);

  // ---- Puzzle de RAC: revela a solução correta (gabarito) do puzzle ----
  if (activity.activityType === 'PUZZLE_RAC') {
    const config = normalizePuzzle(activity.opcoes);
    return {
      activityId: activity.id,
      activityType: activity.activityType,
      racCodigo: activity.racCodigo,
      tema: activity.tema,
      titulo: activity.titulo,
      enunciado: activity.enunciado,
      pontos: activity.pontos,
      correctOptionKey: null,
      explicacaoVar: activity.explicacaoVar,
      total: stats.total,
      distribution: stats.distribution,
      correctCount: stats.correct,
      yellowCards: 0,
      redCards: 0,
      opcoes: [],
      // Itens públicos (embaralhados) + a solução correta para o VAR.
      puzzle: { ...toPublicPuzzle(config, activity.id), solucao: describeAnswer(config) },
    };
  }

  const opcoes = Array.isArray(activity.opcoes) ? activity.opcoes : [];
  const correta = opcoes.find((o) => o.correta);

  return {
    activityId: activity.id,
    activityType: activity.activityType,
    racCodigo: activity.racCodigo,
    tema: activity.tema,
    titulo: activity.titulo,
    enunciado: activity.enunciado,
    pontos: activity.pontos,
    correctOptionKey: correta ? correta.chave : null,
    explicacaoVar: activity.explicacaoVar,
    total: stats.total,
    distribution: stats.distribution,
    correctCount: stats.correct,
    yellowCards: stats.yellowCards,
    redCards: stats.redCards,
    opcoes: opcoes.map((o) => ({
      chave: o.chave,
      texto: o.texto,
      correta: Boolean(o.correta),
      cartao: o.cartao ?? null,
      escolhas: stats.distribution[String(o.chave).toUpperCase()] || 0,
    })),
  };
}

/**
 * Resultado individual do participante em um desafio (usado no VAR).
 * Retorna null quando o participante não respondeu.
 */
export async function getParticipantResult(participantId, activityId) {
  if (!participantId || !activityId) return null;
  const { rows } = await query(
    `SELECT s.is_correct,
            s.points_awarded,
            s.payload->'solution' AS solution,
            UPPER(COALESCE(s.payload->>'cartao', ''))    AS cartao,
            UPPER(COALESCE(s.payload->>'optionKey', '')) AS option_key,
            p.points        AS pontuacao,
            p.yellow_cards  AS yellow_cards,
            p.red_cards     AS red_cards
       FROM submissions s
       JOIN participants p ON p.id = s.participant_id
      WHERE s.participant_id = $1 AND s.activity_id = $2
      LIMIT 1`,
    [participantId, activityId]
  );
  if (!rows.length) return null;

  const row = rows[0];
  const cartao = row.cartao === 'AMARELO' || row.cartao === 'VERMELHO' ? row.cartao : null;
  return {
    activityId,
    answered: true,
    optionKey: row.option_key || null,
    solution: row.solution || null,
    acertou: row.is_correct === true,
    cartaoRecebido: cartao,
    pontosDelta: row.points_awarded ?? 0,
    pontuacao: row.pontuacao ?? 0,
    yellowCards: row.yellow_cards ?? 0,
    redCards: row.red_cards ?? 0,
  };
}

/**
 * Registra a resposta do participante de forma idempotente.
 *
 * @returns {Promise<object>} resultado com `alreadyAnswered`, `activityId`,
 *          `optionKey`, `isCorrect`, `cartaoRecebido`, `pontosDelta` e `pontuacao`.
 * @throws {Error} com `statusCode` quando a rodada não está aberta / opção inválida.
 */
export async function submitAnswer({ participantId, optionKey, solution }) {
  if (!participantId) throw httpError(400, 'Participante não identificado.');

  const state = await getGameState();
  if (!ANSWER_PHASES.includes(state.phase)) {
    throw httpError(409, 'A rodada não está aberta para respostas.');
  }
  // Sem finalistas definidos pela mesa, a pergunta da Final vale para todos.
  if (state.phase === 'FINAL_TIEBREAKER' && state.finalistIds.length && !state.finalistIds.includes(participantId)) {
    throw httpError(403, 'Na Final, só os finalistas respondem.');
  }
  if (!state.activeActivityId) {
    throw httpError(409, 'Nenhum desafio ativo no momento.');
  }

  const activity = await getActivityById(state.activeActivityId);
  if (!activity) throw httpError(404, 'Desafio ativo não encontrado.');

  const isPuzzle = activity.activityType === 'PUZZLE_RAC';

  let option = null;
  if (!isPuzzle) {
    option = findOption(activity, optionKey);
    if (!option) throw httpError(400, 'Alternativa inválida para este desafio.');
  } else if (!solution || typeof solution !== 'object' || Array.isArray(solution)) {
    throw httpError(400, 'Solução do puzzle inválida.');
  }

  // 1) Resposta duplicada? Devolve o status já registrado (idempotente).
  const existing = await getParticipantAnswer(participantId, activity.id);
  if (existing) {
    const summary = await getParticipantSummary(participantId);
    return {
      alreadyAnswered: true,
      activityId: activity.id,
      optionKey: existing.optionKey,
      solution: null,
      isCorrect: null,
      cartaoRecebido: null,
      pontosDelta: 0,
      pontuacao: summary?.points ?? 0,
    };
  }

  // 2) Fórmula de pontos e cartões (piso mínimo 0 aplicado no banco).
  let pointsDelta = 0;
  let cartao = null;
  let isCorrect = false;
  let payload;

  if (isPuzzle) {
    // Puzzle de RAC: acerto vale activity.pontos, erro vale 0 e nunca há cartão.
    isCorrect = evaluatePuzzle(normalizePuzzle(activity.opcoes), solution);
    pointsDelta = isCorrect ? activity.pontos : 0;
    payload = { solution, cartao: null };
  } else {
    if (option.correta) {
      pointsDelta = activity.pontos;
      isCorrect = true;
    } else if (option.cartao === 'AMARELO') {
      pointsDelta = CARD_PENALTIES.AMARELO;
      cartao = 'AMARELO';
    } else if (option.cartao === 'VERMELHO') {
      pointsDelta = CARD_PENALTIES.VERMELHO;
      cartao = 'VERMELHO';
    }
    payload = { optionKey: option.chave, cartao };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Trava a linha do participante (evita corrida em respostas simultâneas).
    const { rows: pRows } = await client.query(
      'SELECT id, team_id FROM participants WHERE id = $1 FOR UPDATE',
      [participantId]
    );
    if (!pRows.length) {
      await client.query('ROLLBACK');
      throw httpError(404, 'Participante não encontrado.');
    }
    const participant = pRows[0];

    const { rows: insRows } = await client.query(
      `INSERT INTO submissions
         (activity_id, participant_id, team_id, round, payload, is_correct, points_awarded)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
       ON CONFLICT (participant_id, activity_id) DO NOTHING
       RETURNING id`,
      [activity.id, participantId, participant.team_id, state.round, JSON.stringify(payload), isCorrect, pointsDelta]
    );

    // Corrida: outro envio do mesmo participante venceu a disputa.
    if (!insRows.length) {
      await client.query('ROLLBACK');
      const summary = await getParticipantSummary(participantId);
      return {
        alreadyAnswered: true,
        activityId: activity.id,
        optionKey: option ? option.chave : null,
        solution: null,
        isCorrect: null,
        cartaoRecebido: null,
        pontosDelta: 0,
        pontuacao: summary?.points ?? 0,
      };
    }

    const { rows: updRows } = await client.query(
      `UPDATE participants
          SET points       = GREATEST(0, points + $2),
              yellow_cards = yellow_cards + $3,
              red_cards    = red_cards + $4,
              last_seen_at = NOW()
        WHERE id = $1
        RETURNING points, yellow_cards, red_cards`,
      [participantId, pointsDelta, cartao === 'AMARELO' ? 1 : 0, cartao === 'VERMELHO' ? 1 : 0]
    );

    await client.query('COMMIT');

    const updated = updRows[0];
    return {
      alreadyAnswered: false,
      activityId: activity.id,
      optionKey: option ? option.chave : null,
      solution: isPuzzle ? solution : null,
      isCorrect,
      cartaoRecebido: cartao,
      pontosDelta: pointsDelta,
      pontuacao: updated.points,
      yellowCards: updated.yellow_cards,
      redCards: updated.red_cards,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* transação já encerrada */
    }
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Emite `round:stats` (sem gabarito) para a mesa de controle e o telão.
 */
export async function publishRoundStats(io, activityId) {
  if (!io || !activityId) return null;
  try {
    const stats = await buildRoundStats(activityId);
    io.to('admin').emit('round:stats', stats);
    io.to('tv').emit('round:stats', stats);
    return stats;
  } catch (err) {
    console.error('[Scoring] Falha ao publicar round:stats:', err.message);
    return null;
  }
}

/**
 * Snapshot unificado do estado da rodada para uma tela (celular/telão).
 * Enquanto se responde (ANSWER_PHASES) o gabarito nunca é incluído.
 */
export async function buildRoundSnapshot(participantId = null) {
  const gameState = await getGameState();
  const activityRow = gameState.activeActivityId ? await getActivityById(gameState.activeActivityId) : null;

  const revealable = REVEAL_PHASES.includes(gameState.phase);
  const activity = activityRow ? toPublicActivity(activityRow) : null;
  const reveal = revealable && activityRow ? await buildReveal(activityRow.id) : null;

  let myAnswer = null;
  let result = null;
  let participant = null;

  if (participantId) {
    participant = await getParticipantSummary(participantId);
    if (activityRow) {
      myAnswer = await getParticipantAnswer(participantId, activityRow.id);
      if (myAnswer) result = await getParticipantResult(participantId, activityRow.id);
    }
  }

  const card = participantId && activity?.tema === 'DINAMICA' ? await getCard(participantId, activity.id) : null;

  return { gameState, activity, myAnswer, reveal, result, participant, card };
}
