/**
 * Pool de conexões PostgreSQL (node-postgres).
 *
 * Em produção (Render) a variável DATABASE_URL é injetada automaticamente
 * e a conexão exige SSL. Em desenvolvimento local, caso DATABASE_URL não
 * esteja definida, usamos as variáveis PG* separadas.
 */
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const isProduction = process.env.NODE_ENV === 'production';
const hasConnectionString = Boolean(process.env.DATABASE_URL);

const poolConfig = hasConnectionString
  ? {
      connectionString: process.env.DATABASE_URL,
      // O PostgreSQL do Render usa certificado interno; aceitamos sem validar a CA.
      ssl: isProduction ? { rejectUnauthorized: false } : false,
    }
  : {
      host: process.env.PGHOST || 'localhost',
      port: Number(process.env.PGPORT) || 5432,
      user: process.env.PGUSER || 'postgres',
      password: process.env.PGPASSWORD || 'postgres',
      database: process.env.PGDATABASE || 'liga_prevencao',
    };

/**
 * Nº máximo de conexões do pool.
 *
 * No dia do evento (~100 respostas em rajada) cada envio abre uma transação
 * curta (`SELECT ... FOR UPDATE` + INSERT + UPDATE). Um teto modesto age como
 * backpressure e evita estourar o limite de conexões do PostgreSQL do Render.
 * Ajustável por `DB_POOL_MAX` sem mexer no código.
 */
const POOL_MAX = Math.max(2, Number(process.env.DB_POOL_MAX) || 20);

export const pool = new Pool({
  ...poolConfig,
  max: POOL_MAX,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (err) => {
  console.error('[DB] Erro inesperado no cliente ocioso do pool:', err.message);
});

/** Atalho para executar uma query usando o pool. */
export const query = (text, params) => pool.query(text, params);

/** Testa se o banco está acessível (usado pelo health check). */
export async function pingDb() {
  const startedAt = Date.now();
  const { rows } = await pool.query('SELECT NOW() AS now');
  return { ok: true, serverTime: rows[0].now, latencyMs: Date.now() - startedAt };
}

export default pool;
