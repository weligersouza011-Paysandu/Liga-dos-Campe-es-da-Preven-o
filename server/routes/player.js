/**
 * Rotas do Participante (Fase 2).
 *
 *   POST /api/participants/enter -> entrada por matrícula (sem senha)
 *   POST /api/participants/team  -> escolha do Time do Coração
 */
import { Router } from 'express';
import { query } from '../config/db.js';
import { getGameState } from '../database/gameState.js';
import { getTeamsSnapshot } from './teams.js';

const router = Router();

/** Normaliza matrícula: remove espaços e converte para maiúsculas. */
const normalizeMatricula = (value) =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

/** Converte a linha do banco para o formato consumido pelo frontend. */
function mapParticipant(row) {
  return {
    id: row.id,
    matricula: row.matricula,
    name: row.display_name,
    sector: row.sector,
    teamId: row.team_id,
    points: row.points ?? 0,
    yellowCards: row.yellow_cards ?? 0,
    redCards: row.red_cards ?? 0,
    isOnline: row.is_online,
  };
}

const SELECT_PARTICIPANT = `
  SELECT p.id, p.matricula, p.display_name, p.sector, p.team_id, p.is_online,
         COALESCE(p.points, 0)       AS points,
         COALESCE(p.yellow_cards, 0) AS yellow_cards,
         COALESCE(p.red_cards, 0)    AS red_cards
    FROM participants p`;

// ---------------------------------------------------------------------------
// Entrada por matrícula
// ---------------------------------------------------------------------------
router.post('/enter', async (req, res) => {
  const matricula = normalizeMatricula(req.body?.matricula);
  if (!matricula) {
    return res.status(400).json({ error: 'Informe a matrícula.' });
  }

  try {
    const { rows } = await query(
      `${SELECT_PARTICIPANT}
        WHERE UPPER(REPLACE(TRIM(p.matricula), ' ', '')) = $1
        LIMIT 1`,
      [matricula]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Matrícula não encontrada. Toque em "Criar minha conta".' });
    }

    const { rows: updated } = await query(
      `UPDATE participants
          SET is_online = TRUE, last_seen_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [rows[0].id]
    );

    // Reconsulta para trazer os dados já atualizados (e os pontos do time).
    const { rows: fresh } = await query(`${SELECT_PARTICIPANT} WHERE p.id = $1`, [updated[0].id]);
    const participant = mapParticipant(fresh[0]);
    const gameState = await getGameState();

    return res.json({
      participant,
      hasTeam: participant.teamId != null,
      gameState,
    });
  } catch (err) {
    console.error('[Player] Erro na entrada:', err.message);
    return res.status(500).json({ error: 'Não foi possível validar a matrícula.' });
  }
});

// ---------------------------------------------------------------------------
// Escolha do Time do Coração
// ---------------------------------------------------------------------------
router.post('/team', async (req, res) => {
  const participantId = String(req.body?.participantId || '').trim();
  const teamId = Number(req.body?.teamId);

  if (!participantId) {
    return res.status(400).json({ error: 'Participante não identificado.' });
  }
  if (!Number.isInteger(teamId) || teamId <= 0) {
    return res.status(400).json({ error: 'Time inválido.' });
  }

  try {
    const { rows: teamRows } = await query('SELECT id, name, sigla, color FROM teams WHERE id = $1', [teamId]);
    if (teamRows.length === 0) {
      return res.status(404).json({ error: 'Time não encontrado.' });
    }

    const { rows: updated } = await query(
      `UPDATE participants
          SET team_id = $2, last_seen_at = NOW()
        WHERE id = $1
        RETURNING id`,
      [participantId, teamId]
    );

    if (updated.length === 0) {
      return res.status(404).json({ error: 'Participante não encontrado.' });
    }

    const { rows: fresh } = await query(`${SELECT_PARTICIPANT} WHERE p.id = $1`, [updated[0].id]);
    const participant = mapParticipant(fresh[0]);
    const snapshot = await getTeamsSnapshot();

    // Sincroniza telão e mesa de controle com a nova distribuição de torcidas.
    const io = req.app.get('io');
    if (io) {
      io.to('tv').emit('teams:updated', snapshot);
      io.to('admin').emit('teams:updated', snapshot);
    }

    return res.json({ participant, team: teamRows[0] });
  } catch (err) {
    console.error('[Player] Erro na escolha do time:', err.message);
    return res.status(500).json({ error: 'Não foi possível registrar o time do coração.' });
  }
});

router.post('/register', async (req, res) => {
  const matricula = normalizeMatricula(req.body?.matricula);
  const clean = (v, max) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
  const nome = clean(req.body?.nome, 80);
  const empresa = clean(req.body?.empresa, 60);
  const disciplina = clean(req.body?.disciplina, 80);

  if (!matricula || matricula.length > 40 || nome.length < 3 || !empresa || !disciplina) {
    return res.status(400).json({ error: 'Preencha matrícula, nome, empresa e disciplina.' });
  }

  try {
    const { rows } = await query(
      `INSERT INTO participants (matricula, display_name, empresa, sector, is_online)
       VALUES ($1, $2, $3, $4, TRUE) ON CONFLICT (matricula) DO NOTHING RETURNING id`,
      [matricula, nome, empresa, disciplina]
    );
    if (!rows.length) {
      return res.status(409).json({ error: 'Essa matrícula já tem conta. Toque em "Já tenho conta".' });
    }
    const { rows: fresh } = await query(`${SELECT_PARTICIPANT} WHERE p.id = $1`, [rows[0].id]);
    return res.status(201).json({ participant: mapParticipant(fresh[0]), gameState: await getGameState() });
  } catch (err) {
    console.error('[Player] Erro no cadastro:', err.message);
    return res.status(500).json({ error: 'Não foi possível criar a conta.' });
  }
});

export default router;
