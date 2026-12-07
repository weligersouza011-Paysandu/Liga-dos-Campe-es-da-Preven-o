/**
 * Helpers do estado do jogo (tabela singleton `game_state`).
 *
 * Compartilhado entre as rotas REST (player.js / teams.js) e a camada
 * Socket.IO (gameSocket.js) para manter o mesmo formato de payload.
 */
import { query } from '../config/db.js';

/** Fases válidas do evento (ordem de jogo). */
export const PHASES = [
  'LOBBY',
  'IN_ROUND',
  'VAR_REVIEW',
  'LEADERBOARD',
  'FINAL_TIEBREAKER',
  'PODIUM',
];

export function isValidPhase(phase) {
  return PHASES.includes(String(phase || '').toUpperCase());
}

const STATE_COLUMNS =
  'phase, round, active_activity_id, is_paused, message, updated_at, finalist_ids';

function mapGameState(row) {
  if (!row) {
    return {
      phase: 'LOBBY',
      round: 1,
      activeActivityId: null,
      isPaused: false,
      message: null,
      updatedAt: null,
      finalistIds: [],
    };
  }
  return {
    phase: row.phase,
    round: row.round,
    activeActivityId: row.active_activity_id,
    isPaused: row.is_paused,
    message: row.message,
    updatedAt: row.updated_at,
    finalistIds: Array.isArray(row.finalist_ids) ? row.finalist_ids : [],
  };
}

/** Lê o estado atual do jogo (linha id = 1). */
export async function getGameState() {
  const { rows } = await query(`SELECT ${STATE_COLUMNS} FROM game_state WHERE id = 1`);
  return mapGameState(rows[0]);
}

/**
 * Atualiza a fase do jogo.
 * @param {string} phase   uma das PHASES
 * @param {string} [message] mensagem opcional exibida no telão
 */
export async function setGamePhase(phase, message = null) {
  const normalized = String(phase || '').toUpperCase();
  if (!isValidPhase(normalized)) {
    const err = new Error(`Fase inválida: ${phase}`);
    err.statusCode = 400;
    throw err;
  }

  const { rows } = await query(
    `UPDATE game_state
        SET phase = $1,
            message = $2,
            updated_at = NOW()
      WHERE id = 1
      RETURNING ${STATE_COLUMNS}`,
    [normalized, message]
  );

  return mapGameState(rows[0]);
}

/**
 * Define o Desafio Ativo da rodada (coluna `active_activity_id`).
 * @param {number|null} activityId id da atividade ou null para limpar
 */
export async function setActiveActivity(activityId) {
  const id = activityId == null || activityId === '' ? null : Number(activityId);
  if (id != null && (!Number.isInteger(id) || id <= 0)) {
    const err = new Error(`Desafio inválido: ${activityId}`);
    err.statusCode = 400;
    throw err;
  }

  const { rows } = await query(
    `UPDATE game_state
        SET active_activity_id = $1,
            updated_at = NOW()
      WHERE id = 1
      RETURNING ${STATE_COLUMNS}`,
    [id]
  );

  return mapGameState(rows[0]);
}

/**
 * Define os finalistas de A Final (desempate).
 * @param {string[]} ids lista de UUIDs dos participantes classificados
 */
export async function setFinalists(ids) {
  const list = Array.isArray(ids)
    ? ids.map((value) => String(value ?? '').trim()).filter(Boolean)
    : [];

  const { rows } = await query(
    `UPDATE game_state
        SET finalist_ids = $1::uuid[],
            updated_at = NOW()
      WHERE id = 1
      RETURNING ${STATE_COLUMNS}`,
    [list]
  );

  // Registra o evento para auditoria da condução do desempate.
  try {
    await query(
      `INSERT INTO event_log (event_type, payload)
       VALUES ('final_tiebreaker_finalists', $1::jsonb)`,
      [JSON.stringify({ finalistIds: list })]
    );
  } catch (err) {
    console.error('[GameState] Falha ao registrar finalistas no event_log:', err.message);
  }

  return mapGameState(rows[0]);
}
