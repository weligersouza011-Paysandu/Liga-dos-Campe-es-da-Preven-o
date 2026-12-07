/**
 * Health check da aplicação (usado pelo Render e por monitoramento).
 * GET /api/health
 */
import { Router } from 'express';
import { pingDb } from '../config/db.js';

const router = Router();

router.get('/', async (req, res) => {
  const payload = {
    status: 'ok',
    service: 'liga-campeoes-prevencao',
    env: process.env.NODE_ENV || 'development',
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
    db: { ok: false },
  };

  try {
    payload.db = await pingDb();
  } catch (err) {
    payload.status = 'degraded';
    payload.db = { ok: false, error: err.message };
    return res.status(503).json(payload);
  }

  return res.json(payload);
});

export default router;
