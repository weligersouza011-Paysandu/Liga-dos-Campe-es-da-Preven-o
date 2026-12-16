/**
 * Carga do roteiro oficial da "Manhã de Reconhecimento Ômega Service 2026".
 *
 * Os dados ficam em scripts/cerimonia-roteiro.json (editável). Uso:
 *     npm run db:cerimonia
 *
 * Idempotente e não destrutivo:
 *   - item com a mesma `chave` já carregada: não é tocado (preserva suas edições);
 *   - item já cadastrado à mão com o mesmo tipo e título: é ADOTADO (recebe a
 *     chave e só os campos vazios são preenchidos), nunca duplicado;
 *   - os demais entram ao final do roteiro, na ordem do arquivo;
 *   - nada é apagado. A abertura/encerramento automáticos só são desligados
 *     quando a carga insere itens novos.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

import pool from '../server/config/db.js';
import { applySchema } from '../server/database/initDb.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARQUIVO = path.join(__dirname, 'cerimonia-roteiro.json');

const vazio = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

export async function seedCerimonia({ log = console.log } = {}) {
  const dados = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
  await applySchema();

  let novos = 0;
  let adotados = 0;
  let mantidos = 0;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const it of dados.itens) {
      const porChave = await client.query('SELECT id FROM reconhecimentos WHERE chave = $1', [it.chave]);
      if (porChave.rows[0]) {
        mantidos += 1;
        continue;
      }
      const igual = await client.query(
        `SELECT * FROM reconhecimentos WHERE chave IS NULL AND tipo = $1 AND lower(categoria) = lower($2) ORDER BY ordem LIMIT 1`,
        [it.tipo, it.categoria]
      );
      const ex = igual.rows[0];
      if (ex) {
        const semPessoa = vazio(ex.homenageados) && vazio(ex.premiado);
        await client.query(
          `UPDATE reconhecimentos SET chave=$1,
             horario   = COALESCE(NULLIF(horario,''), $2),
             descricao = COALESCE(NULLIF(descricao,''), $3),
             fala      = COALESCE(NULLIF(fala,''), $4),
             aviso     = COALESCE(NULLIF(aviso,''), $5),
             video     = COALESCE(NULLIF(video,''), $6),
             cargo     = COALESCE(NULLIF(cargo,''), $7),
             info      = COALESCE(NULLIF(info,''), $8),
             frases    = CASE WHEN frases = '[]'::jsonb THEN $9::jsonb ELSE frases END,
             premiado  = CASE WHEN $10 AND tipo = 'FASE' THEN COALESCE(NULLIF(premiado,''), $11) ELSE premiado END,
             homenageados = CASE WHEN $10 AND tipo <> 'FASE' THEN $12::jsonb ELSE homenageados END
           WHERE id = $13`,
          [it.chave, it.horario, it.descricao, it.fala, it.aviso, it.video, it.cargo, it.info, JSON.stringify(it.frases || []),
            semPessoa, it.premiado, JSON.stringify(it.homenageados || []), ex.id]
        );
        adotados += 1;
        continue;
      }
      const { rows } = await client.query('SELECT COALESCE(MAX(ordem), 0) + 1 AS o FROM reconhecimentos');
      await client.query(
        `INSERT INTO reconhecimentos (chave, tipo, categoria, premiado, cargo, info, horario, frases, video, descricao, fala, aviso, homenageados, ordem)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [it.chave, it.tipo, it.categoria,
          it.tipo === 'FASE' ? it.premiado : (it.homenageados || []).map((h) => h.nome).join(' e '),
          it.cargo, it.info, it.horario, JSON.stringify(it.frases || []), it.video, it.descricao, it.fala, it.aviso,
          JSON.stringify(it.homenageados || []), rows[0].o]
      );
      novos += 1;
    }
    if (novos > 0 && dados.config) {
      await client.query('UPDATE cerimonia_config SET abertura_auto = $1, encerramento_auto = $2 WHERE id = 1', [
        dados.config.aberturaAuto !== false,
        dados.config.encerramentoAuto !== false,
      ]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  log(`[Cerimônia] roteiro: ${novos} novo(s), ${adotados} adotado(s), ${mantidos} já carregado(s).`);
  return { novos, adotados, mantidos };
}

const direto = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (direto) {
  seedCerimonia()
    .then(() => pool.end())
    .catch(async (err) => {
      console.error('[Cerimônia] Falha na carga:', err.message);
      await pool.end();
      process.exit(1);
    });
}
