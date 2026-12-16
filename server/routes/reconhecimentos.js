/**
 * Reconhecimentos (cerimônia de premiação). Rotas protegidas do ADM.
 *
 *   GET    /api/admin/reconhecimentos          -> lista na ordem de apresentação
 *   POST   /api/admin/reconhecimentos          -> cria { categoria, premiado, foto?, fotoX, fotoY, fotoZoom }
 *   PUT    /api/admin/reconhecimentos/reorder  -> { orderedIds }
 *   PUT    /api/admin/reconhecimentos/:id      -> edita
 *   DELETE /api/admin/reconhecimentos/:id      -> exclui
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
  categoria: r.categoria,
  premiado: r.premiado,
  foto: r.foto || null,
  fotoX: r.foto_x,
  fotoY: r.foto_y,
  fotoZoom: r.foto_zoom,
  ordem: r.ordem,
});

/** Valida e normaliza o corpo; devolve { error } ou { value }. */
function parse(body = {}) {
  const categoria = String(body.categoria ?? '').trim().slice(0, 160);
  const premiado = String(body.premiado ?? '').trim().slice(0, 160);
  if (!categoria) return { error: 'Informe a categoria.' };
  if (!premiado) return { error: 'Informe o nome do premiado.' };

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
      categoria,
      premiado,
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

router.get('/', async (req, res) => {
  try {
    res.json({ items: await list() });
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
      `INSERT INTO reconhecimentos (categoria, premiado, foto, foto_x, foto_y, foto_zoom, ordem)
       VALUES ($1,$2,$3,$4,$5,$6, COALESCE((SELECT MAX(ordem) FROM reconhecimentos), 0) + 1)`,
      [value.categoria, value.premiado, value.foto, value.fotoX, value.fotoY, value.fotoZoom]
    );
    res.status(201).json({ items: await list() });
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
  return res.json({ items: await list() });
});

router.put('/:id(\\d+)', async (req, res) => {
  const { error, value } = parse(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const r = await query(
      `UPDATE reconhecimentos SET categoria=$1, premiado=$2, foto=$3, foto_x=$4, foto_y=$5, foto_zoom=$6 WHERE id=$7`,
      [value.categoria, value.premiado, value.foto, value.fotoX, value.fotoY, value.fotoZoom, req.params.id]
    );
    if (!r.rowCount) return res.status(404).json({ error: 'Reconhecimento não encontrado.' });
    return res.json({ items: await list() });
  } catch (err) {
    console.error('[Reconhecimentos] editar:', err.message);
    return res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.delete('/:id(\\d+)', async (req, res) => {
  try {
    await query('DELETE FROM reconhecimentos WHERE id = $1', [req.params.id]);
    res.json({ items: await list() });
  } catch (err) {
    console.error('[Reconhecimentos] excluir:', err.message);
    res.status(500).json({ error: 'Não foi possível excluir.' });
  }
});

export default router;
