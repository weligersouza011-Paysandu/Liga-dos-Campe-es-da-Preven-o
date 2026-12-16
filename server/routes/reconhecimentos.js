/**
 * Cerimônia: roteiro com FASES e RECONHECIMENTOS. Rotas protegidas do ADM.
 * Montada em /api/admin/reconhecimentos e também em /api/admin/cerimonia.
 *
 *   GET    /          -> { items, config } na ordem de apresentação
 *   POST   /          -> cria { tipo, categoria, premiado?, cargo?, info?, foto?, fotoX, fotoY, fotoZoom }
 *   PUT    /reorder   -> { orderedIds }
 *   PUT    /config    -> { aberturaAuto, encerramentoAuto }
 *   POST   /:id/duplicate -> copia o item logo abaixo do original
 *   PUT    /:id       -> edita
 *   DELETE /:id       -> exclui
 *
 * FASE: `categoria` guarda o título do letreiro; `premiado` o nome (opcional).
 */
import { Router } from 'express';
import { query, pool } from '../config/db.js';
import { requireAdmin } from './auth.js';

const router = Router();
router.use(requireAdmin);

const MAX_FOTO = 900_000; // ~900 KB de data URL (o corpo aceita até 1 MB)
const FOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const map = (r) => ({
  id: r.id,
  tipo: r.tipo,
  categoria: r.categoria,
  premiado: r.premiado || '',
  cargo: r.cargo || '',
  info: r.info || '',
  foto: r.foto || null,
  fotoX: r.foto_x,
  fotoY: r.foto_y,
  fotoZoom: r.foto_zoom,
  ordem: r.ordem,
});

/** Valida e normaliza o corpo; devolve { error } ou { value }. */
function parse(body = {}) {
  const tipo = body.tipo === 'FASE' ? 'FASE' : 'RECONHECIMENTO';
  const categoria = String(body.categoria ?? '').trim().slice(0, 160);
  const premiado = String(body.premiado ?? '').trim().slice(0, 160);
  const cargo = tipo === 'FASE' ? String(body.cargo ?? '').trim().slice(0, 160) : '';
  const info = tipo === 'FASE' ? String(body.info ?? '').trim().slice(0, 400) : '';
  if (!categoria) return { error: tipo === 'FASE' ? 'Informe o título do letreiro.' : 'Informe a categoria.' };
  if (tipo === 'RECONHECIMENTO' && !premiado) return { error: 'Informe o nome do premiado.' };

  let foto = body.foto || null;
  if (foto) {
    if (typeof foto !== 'string' || !FOTO_RE.test(foto)) return { error: 'Foto inválida.' };
    if (foto.length > MAX_FOTO) return { error: 'Foto muito grande. Use uma imagem menor.' };
  }
  const num = (v, min, max, d) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  return {
    value: {
      tipo,
      categoria,
      premiado,
      cargo,
      info,
      foto,
      fotoX: num(body.fotoX, 0, 100, 50),
      fotoY: num(body.fotoY, 0, 100, 50),
      fotoZoom: num(body.fotoZoom, 1, 4, 1),
    },
  };
}

async function list() {
  const { rows } = await query('SELECT * FROM reconhecimentos ORDER BY ordem ASC, id ASC');
  return rows.map(map);
}

async function getConfig() {
  const { rows } = await query('SELECT abertura_auto, encerramento_auto FROM cerimonia_config WHERE id = 1');
  const r = rows[0] || { abertura_auto: true, encerramento_auto: true };
  return { aberturaAuto: r.abertura_auto, encerramentoAuto: r.encerramento_auto };
}

/** Resposta padrão: itens + interruptores. */
async function payload(extra = {}) {
  return { items: await list(), config: await getConfig(), ...extra };
}

router.get('/', async (req, res) => {
  try {
    res.json(await payload());
  } catch (err) {
    console.error('[Reconhecimentos] listar:', err.message);
    res.status(500).json({ error: 'Não foi possível carregar os reconhecimentos.' });
  }
});

router.post('/', async (req, res) => {
  const { error, value } = parse(req.body);
  if (error) return res.status(400).json({ error });
  try {
    await query(
      `INSERT INTO reconhecimentos (tipo, categoria, premiado, cargo, info, foto, foto_x, foto_y, foto_zoom, ordem)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9, COALESCE((SELECT MAX(ordem) FROM reconhecimentos), 0) + 1)`,
      [value.tipo, value.categoria, value.premiado, value.cargo, value.info, value.foto, value.fotoX, value.fotoY, value.fotoZoom]
    );
    res.status(201).json(await payload());
  } catch (err) {
    console.error('[Reconhecimentos] criar:', err.message);
    res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.put('/reorder', async (req, res) => {
  const ids = Array.isArray(req.body?.orderedIds)
    ? req.body.orderedIds.map(Number).filter((v) => Number.isInteger(v) && v > 0)
    : [];
  if (!ids.length) return res.status(400).json({ error: 'Informe `orderedIds`.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let i = 0; i < ids.length; i += 1) {
      await client.query('UPDATE reconhecimentos SET ordem = $1 WHERE id = $2', [i + 1, ids[i]]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Reconhecimentos] reordenar:', err.message);
    return res.status(500).json({ error: 'Não foi possível reordenar.' });
  } finally {
    client.release();
  }
  return res.json(await payload());
});

router.put('/config', async (req, res) => {
  try {
    await query(
      `UPDATE cerimonia_config SET abertura_auto = $1, encerramento_auto = $2 WHERE id = 1`,
      [req.body?.aberturaAuto !== false, req.body?.encerramentoAuto !== false]
    );
    res.json(await payload());
  } catch (err) {
    console.error('[Cerimônia] config:', err.message);
    res.status(500).json({ error: 'Não foi possível salvar a configuração.' });
  }
});

router.post('/:id(\\d+)/duplicate', async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT * FROM reconhecimentos WHERE id = $1', [req.params.id]);
    const o = rows[0];
    if (!o) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Item não encontrado.' });
    }
    await client.query('UPDATE reconhecimentos SET ordem = ordem + 1 WHERE ordem > $1', [o.ordem]);
    await client.query(
      `INSERT INTO reconhecimentos (tipo, categoria, premiado, cargo, info, foto, foto_x, foto_y, foto_zoom, ordem)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [o.tipo, o.categoria, o.premiado, o.cargo, o.info, o.foto, o.foto_x, o.foto_y, o.foto_zoom, o.ordem + 1]
    );
    await client.query('COMMIT');
    return res.status(201).json(await payload());
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Cerimônia] duplicar:', err.message);
    return res.status(500).json({ error: 'Não foi possível duplicar.' });
  } finally {
    client.release();
  }
});

router.put('/:id(\\d+)', async (req, res) => {
  const { error, value } = parse(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const r = await query(
      `UPDATE reconhecimentos SET tipo=$1, categoria=$2, premiado=$3, cargo=$4, info=$5, foto=$6, foto_x=$7, foto_y=$8, foto_zoom=$9 WHERE id=$10`,
      [value.tipo, value.categoria, value.premiado, value.cargo, value.info, value.foto, value.fotoX, value.fotoY, value.fotoZoom, req.params.id]
    );
    if (!r.rowCount) return res.status(404).json({ error: 'Reconhecimento não encontrado.' });
    return res.json(await payload());
  } catch (err) {
    console.error('[Reconhecimentos] editar:', err.message);
    return res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.delete('/:id(\\d+)', async (req, res) => {
  try {
    await query('DELETE FROM reconhecimentos WHERE id = $1', [req.params.id]);
    res.json(await payload());
  } catch (err) {
    console.error('[Reconhecimentos] excluir:', err.message);
    res.status(500).json({ error: 'Não foi possível excluir.' });
  }
});

export default router;
