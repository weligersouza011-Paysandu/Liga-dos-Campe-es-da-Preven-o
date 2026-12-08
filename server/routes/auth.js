/**
 * Rotas de autenticação do ADM.
 *
 * Token: string assinada (HMAC-SHA256) no formato `<payload>.<assinatura>`,
 * evitando dependências extras além da stack obrigatória.
 *
 *   POST /api/auth/login   -> { username, password } => { token, admin }
 *   GET  /api/auth/me      -> valida o token (header Authorization: Bearer <token>)
 */
import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';

const router = Router();

const SECRET = process.env.AUTH_SECRET || process.env.JWT_SECRET || 'dev-secret-nao-usar-em-producao';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 horas

/** `ADMIN_OPEN=true` dispensa o login: quem abrir `/admin` comanda o jogo. */
const ADMIN_OPEN = process.env.ADMIN_OPEN === 'true';

function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyToken(token) {
  if (ADMIN_OPEN) return { sub: 0, username: 'ADM', role: 'admin' };
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;

  const [body, signature] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (payload.exp && Date.now() > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Middleware de proteção para rotas do ADM. */
export function requireAdmin(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  const payload = verifyToken(token);

  if (!payload) {
    return res.status(401).json({ error: 'Não autorizado.' });
  }
  req.admin = payload;
  return next();
}

/** Handler de login do ADM (compartilhado por /login e /adm). */
async function loginHandler(req, res) {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!username || !password) {
    return res.status(400).json({ error: 'Informe usuário e senha.' });
  }

  try {
    const { rows } = await query(
      'SELECT id, username, password_hash FROM admins WHERE username = $1 LIMIT 1',
      [username]
    );
    const admin = rows[0];

    const passwordOk = admin ? await bcrypt.compare(password, admin.password_hash) : false;
    if (!admin || !passwordOk) {
      return res.status(401).json({ error: 'Credenciais inválidas.' });
    }

    const token = signToken({
      sub: admin.id,
      username: admin.username,
      role: 'admin',
      exp: Date.now() + TOKEN_TTL_MS,
    });

    return res.json({ token, admin: { id: admin.id, username: admin.username } });
  } catch (err) {
    console.error('[Auth] Erro no login:', err.message);
    return res.status(500).json({ error: 'Erro ao processar o login.' });
  }
}

router.post('/login', loginHandler);
// Alias mantido para a mesa de controle do ADM (`/api/auth/adm`).
router.post('/adm', loginHandler);

router.get('/me', requireAdmin, (req, res) => {
  res.json({ admin: { id: req.admin.sub, username: req.admin.username }, open: ADMIN_OPEN });
});

export default router;
