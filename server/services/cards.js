/**
 * Cartas do Desafio: cada participante escolhe 1 de 3 cartas. Uma é a bomba:
 * quem tira a bomba vai à frente pagar a prenda e, pagando, ganha pontos.
 * O sorteio é feito no servidor (o celular não sabe onde está a bomba).
 */
import { query, pool } from '../config/db.js';
import { getGameState } from '../database/gameState.js';

export const BOMB_POINTS = 10;

// Prendas sugeridas — ajuste à vontade.
const PRENDAS = [
  'Dançar 20 segundos de uma música',
  'Ler um poema em voz alta',
  'Cantar um trecho de uma música',
  'Imitar o locutor anunciando uma Regra de Ouro',
  'Fazer uma mímica de um EPI para a turma adivinhar',
  'Dar uma dica de segurança em forma de rima',
];

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const mapCard = (row) => (row ? { carta: row.carta, bomba: row.bomba, prenda: row.prenda, paga: row.paga } : null);

export async function getCard(participantId, activityId) {
  const { rows } = await query('SELECT * FROM cartas WHERE participant_id = $1 AND activity_id = $2', [participantId, activityId]);
  return mapCard(rows[0]);
}

export async function pickCard(participantId, carta) {
  if (!participantId || ![1, 2, 3].includes(carta)) throw fail(400, 'Carta inválida.');
  const state = await getGameState();
  if (state.phase !== 'IN_ROUND' || !state.activeActivityId) throw fail(409, 'A rodada não está aberta.');

  const bomba = Math.floor(Math.random() * 3) === 0;
  const prenda = bomba ? PRENDAS[Math.floor(Math.random() * PRENDAS.length)] : null;
  // A primeira escolha vale: tocar de novo devolve a mesma carta.
  await query(
    `INSERT INTO cartas (activity_id, participant_id, carta, bomba, prenda)
     SELECT a.id, p.id, $3, $4, $5 FROM activities a, participants p
      WHERE a.id = $1 AND p.id = $2 AND a.tema = 'DINAMICA'
     ON CONFLICT (activity_id, participant_id) DO NOTHING`,
    [state.activeActivityId, participantId, carta, bomba, prenda]
  );
  const card = await getCard(participantId, state.activeActivityId);
  if (!card) throw fail(409, 'Esta rodada não tem cartas.');
  return card;
}

/** Quem tirou a bomba e ainda não pagou a prenda. */
export async function listPendingBombs() {
  const { rows } = await query(
    `SELECT c.id, c.prenda, p.display_name AS nome, p.sector AS disciplina
       FROM cartas c JOIN participants p ON p.id = c.participant_id
      WHERE c.bomba AND NOT c.paga ORDER BY c.id`
  );
  return rows;
}

/** Confirma a prenda paga e soma os pontos (uma única vez). */
export async function payBomb(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'UPDATE cartas SET paga = TRUE WHERE id = $1 AND bomba AND NOT paga RETURNING participant_id',
      [id]
    );
    if (rows.length) {
      await client.query('UPDATE participants SET points = points + $2 WHERE id = $1', [rows[0].participant_id, BOMB_POINTS]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
