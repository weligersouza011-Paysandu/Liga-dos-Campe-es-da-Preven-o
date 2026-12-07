/**
 * Rota pública do Placar (Fase 6).
 *
 *   GET /api/standings -> ranking geral, pódio, destaques, Torcida Campeã e
 *                         detecção de empate (A Final). Consumido pelo telão,
 *                         pelos celulares e pela mesa de controle.
 *
 * O mesmo payload também é transmitido em tempo real pelo Socket.IO sob o
 * evento `standings:updated`.
 */
import { Router } from 'express';
import { buildStandings } from '../services/standings.js';

const router = Router();

router.get('/', async (req, res) => {
  try {
    const standings = await buildStandings();
    return res.json(standings);
  } catch (err) {
    console.error('[Standings] Erro ao carregar o placar:', err.message);
    return res.status(500).json({ error: 'Não foi possível carregar o placar.' });
  }
});

export default router;
