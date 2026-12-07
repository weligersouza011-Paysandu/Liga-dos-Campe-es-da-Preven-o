/**
 * Rotas de Times (Time do Coração).
 *
 *   GET /api/teams -> lista os clubes cadastrados + totais de participantes.
 *                     Se a tabela estiver vazia, faz o seed dos clubes padrão.
 */
import { Router } from 'express';
import { query } from '../config/db.js';
import { getGameState } from '../database/gameState.js';

const router = Router();

/** Clubes clássicos usados como seed automático (Time do Coração). */
export const DEFAULT_TEAMS = [
  { name: 'Flamengo',     sigla: 'FLA', color: '#C52613', secondaryColor: '#000000' },
  { name: 'Corinthians',  sigla: 'COR', color: '#000000', secondaryColor: '#FFFFFF' },
  { name: 'Palmeiras',    sigla: 'PAL', color: '#006437', secondaryColor: '#FFFFFF' },
  { name: 'São Paulo',    sigla: 'SAO', color: '#FE0000', secondaryColor: '#000000' },
  { name: 'Vasco da Gama', sigla: 'VAS', color: '#000000', secondaryColor: '#FFFFFF' },
  { name: 'Atlético-MG',  sigla: 'CAM', color: '#0B0B0B', secondaryColor: '#FFFFFF' },
  { name: 'Grêmio',       sigla: 'GRE', color: '#0D80BF', secondaryColor: '#000000' },
  { name: 'Internacional', sigla: 'INT', color: '#C4161C', secondaryColor: '#FFFFFF' },
  { name: 'Cruzeiro',     sigla: 'CRU', color: '#0A4A9C', secondaryColor: '#FFFFFF' },
  { name: 'Botafogo',     sigla: 'BOT', color: '#111111', secondaryColor: '#FFFFFF' },
  { name: 'Fluminense',   sigla: 'FLU', color: '#7A0C2E', secondaryColor: '#00694E' },
  { name: 'Santos',       sigla: 'SAN', color: '#F2F2F2', secondaryColor: '#000000' },
];

/** Insere os clubes padrão caso a tabela `teams` esteja vazia. */
export async function ensureTeamsSeeded() {
  const { rows } = await query('SELECT COUNT(*)::int AS total FROM teams');
  if (rows[0].total > 0) return false;

  for (const team of DEFAULT_TEAMS) {
    await query(
      `INSERT INTO teams (name, sigla, color, secondary_color, is_classic, is_active)
       VALUES ($1, $2, $3, $4, TRUE, TRUE)`,
      [team.name, team.sigla, team.color, team.secondaryColor]
    );
  }
  console.log(`[DB] ${DEFAULT_TEAMS.length} times do coração cadastrados.`);
  return true;
}

/**
 * Snapshot dos times com a contagem de torcedores (participantes online
 * que escolheram o clube) + totais do evento.
 */
export async function getTeamsSnapshot() {
  const { rows } = await query(
    `SELECT t.id,
            t.name,
            t.sigla,
            t.color,
            t.secondary_color,
            t.emblem,
            t.points,
            t.is_classic,
            (COUNT(p.id) FILTER (WHERE p.is_online = TRUE))::int AS fans
       FROM teams t
       LEFT JOIN participants p ON p.team_id = t.id
      WHERE t.is_active = TRUE
      GROUP BY t.id
      ORDER BY t.name ASC`
  );

  const { rows: totals } = await query(
    `SELECT (SELECT COUNT(*)::int FROM participants WHERE is_online = TRUE) AS total_online,
            (SELECT COUNT(*)::int FROM participants)                        AS total_registered`
  );

  return {
    teams: rows.map((row) => ({
      id: row.id,
      name: row.name,
      sigla: row.sigla,
      color: row.color,
      secondaryColor: row.secondary_color,
      emblem: row.emblem,
      points: row.points,
      isClassic: row.is_classic,
      fans: row.fans,
    })),
    totalOnline: totals[0].total_online,
    totalRegistered: totals[0].total_registered,
  };
}

router.get('/', async (req, res) => {
  try {
    await ensureTeamsSeeded();
    const snapshot = await getTeamsSnapshot();
    const gameState = await getGameState();
    return res.json({ ...snapshot, gameState });
  } catch (err) {
    console.error('[Teams] Erro ao listar times:', err.message);
    return res.status(500).json({ error: 'Não foi possível carregar os times.' });
  }
});

export default router;
