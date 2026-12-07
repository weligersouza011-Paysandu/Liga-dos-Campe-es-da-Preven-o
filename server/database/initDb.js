/**
 * Inicialização do banco de dados.
 *
 * - Aplica o schema.sql (idempotente).
 * - Cria/atualiza o usuário ADM a partir das variáveis de ambiente.
 *
 * Pode ser executado como script: `npm run db:init`
 * ou importado e chamado no boot do servidor.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';

import pool from '../config/db.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Aplica o schema.sql no banco. */
export async function applySchema() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('[DB] Schema aplicado com sucesso.');
}

/**
 * Cria/atualiza o ADM.
 * Prioridade: ADMIN_PASSWORD_HASH > ADMIN_PASSWORD (que é hasheado aqui).
 * Gera uma senha aleatória se nada for informado (impressa no log).
 */
export async function seedAdmin() {
  const username = (process.env.ADMIN_USERNAME || 'admin').trim();

  let hash = (process.env.ADMIN_PASSWORD_HASH || '').trim();
  if (!hash) {
    const plain = (process.env.ADMIN_PASSWORD || '').trim();
    if (plain) {
      hash = await bcrypt.hash(plain, 10);
    } else {
      const generated = crypto.randomBytes(6).toString('hex');
      hash = await bcrypt.hash(generated, 10);
      console.warn(`[DB] ADMIN_PASSWORD não definida. Senha temporária do ADM "${username}": ${generated}`);
    }
  }

  await pool.query(
    `INSERT INTO admins (username, password_hash)
     VALUES ($1, $2)
     ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [username, hash]
  );
  console.log(`[DB] ADM "${username}" pronto para login.`);
}

/** Executa schema + seed. Retorna true em caso de sucesso. */
export async function initDb() {
  await applySchema();
  await seedAdmin();
  return true;
}

// Execução direta via CLI: node server/database/initDb.js
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  initDb()
    .then(() => {
      console.log('[DB] Inicialização concluída.');
      return pool.end();
    })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[DB] Falha na inicialização:', err.message);
      process.exit(1);
    });
}
