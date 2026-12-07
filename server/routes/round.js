/**
 * Rotas da Rodada (Fase 4).
 *
 *   GET  /api/round/current?participantId=<uuid>
 *        -> estado do jogo + desafio ativo (sem gabarito) + resposta do
 *           participante + revelação do VAR (quando aplicável). Público.
 *
 *   POST /api/round/answer  { participantId, optionKey } | { participantId, solution }
 *        -> fallback REST para o envio de resposta (o caminho principal é o
 *           evento Socket.IO `player:answer`). Público.
 */
import { Router } from 'express';
import { buildRoundSnapshot, submitAnswer, publishRoundStats } from '../services/scoring.js';

import { pickCard } from '../services/cards.js';

const router = Router();

// ---------------------------------------------------------------------------
// Estado atual da rodada (celular / telão)
// ---------------------------------------------------------------------------
router.get('/current', async (req, res) => {
  try {
    const participantId = String(req.query.participantId || '').trim() || null;
    const snapshot = await buildRoundSnapshot(participantId);
    return res.json(snapshot);
  } catch (err) {
    console.error('[Round] Erro ao carregar o estado da rodada:', err.message);
    return res.status(500).json({ error: 'Não foi possível carregar a rodada.' });
  }
});

// ---------------------------------------------------------------------------
// Envio de resposta (fallback REST)
// ---------------------------------------------------------------------------
router.post('/answer', async (req, res) => {
  const participantId = String(req.body?.participantId || '').trim();
  const optionKey = req.body?.optionKey;
  const solution = req.body?.solution;

  try {
    const result = await submitAnswer({ participantId, optionKey, solution });

    if (!result.alreadyAnswered) {
      await publishRoundStats(req.app.get('io'), result.activityId);
    }

    return res.json({
      ok: true,
      alreadyAnswered: result.alreadyAnswered,
      optionKey: result.optionKey,
    });
  } catch (err) {
    const status = err.statusCode || 500;
    if (status >= 500) console.error('[Round] Erro ao registrar a resposta:', err.message);
    return res.status(status).json({ error: err.message || 'Não foi possível registrar a resposta.' });
  }
});

router.post('/card', async (req, res) => {
  try {
    const card = await pickCard(String(req.body?.participantId || '').trim(), Number(req.body?.carta));
    if (card.bomba) req.app.get('io')?.to('admin').emit('bombs:updated');
    return res.json({ card });
  } catch (err) {
    const status = err.statusCode || 500;
    if (status >= 500) console.error('[Round] Erro na carta:', err.message);
    return res.status(status).json({ error: status >= 500 ? 'Não foi possível abrir a carta.' : err.message });
  }
});

export default router;
