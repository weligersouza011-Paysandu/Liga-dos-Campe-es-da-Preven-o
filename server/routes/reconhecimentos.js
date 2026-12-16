/**
 * Cerimônia: roteiro com FASES e RECONHECIMENTOS. Rotas protegidas do ADM.
 * Montada em /api/admin/reconhecimentos e também em /api/admin/cerimonia.
 *
 *   GET    /            -> { items, config }   (?visao=telao omite fala e aviso)
 *   POST   /            -> cria (aceita `depoisDe`: id do item após o qual inserir)
 *   PUT    /reorder     -> { orderedIds }
 *   PUT    /config      -> { aberturaAuto, encerramentoAuto }
 *   POST   /:id/duplicate
 *   PUT    /:id
 *   DELETE /:id
 *
 * FASE: `categoria` = título do letreiro; `premiado`/`cargo`/`info`/`foto` = a pessoa.
 * RECONHECIMENTO: `homenageados` = [{nome, foto, x, y, zoom}] (0 = PENDENTE).
 * `fala` (texto do mestre de cerimônias) e `aviso` jamais vão ao telão.
 */
import { Router } from 'express';
import { query, pool } from '../config/db.js';
import { requireAdmin } from './auth.js';

const router = Router();
router.use(requireAdmin);

const MAX_FOTO = 900_000;
const MAX_FOTOS_TOTAL = 3_500_000;
const FOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** Homenageados: JSON novo; senão o par legado premiado/foto. */
function homenageadosDe(r) {
  const lista = Array.isArray(r.homenageados) ? r.homenageados : [];
  if (lista.length) {
    return lista.map((h) => ({ nome: h.nome || '', foto: h.foto || null, x: h.x ?? 50, y: h.y ?? 50, zoom: h.zoom ?? 1 }));
  }
  if (r.tipo !== 'FASE' && r.premiado) {
    return [{ nome: r.premiado, foto: r.foto || null, x: r.foto_x, y: r.foto_y, zoom: r.foto_zoom }];
  }
  return [];
}

const map = (r) => {
  const hom = r.tipo === 'FASE' ? [] : homenageadosDe(r);
  return {
    id: r.id,
    tipo: r.tipo,
    chave: r.chave || null,
    categoria: r.categoria,
    descricao: r.descricao || '',
    premiado: r.tipo === 'FASE' ? r.premiado || '' : hom.map((h) => h.nome).filter(Boolean).join(' e '),
    cargo: r.cargo || '',
    info: r.info || '',
    horario: r.horario || '',
    frases: Array.isArray(r.frases) ? r.frases : [],
    video: r.video || '',
    fala: r.fala || '',
    aviso: r.aviso || '',
    foto: r.tipo === 'FASE' ? r.foto || null : null,
    fotoX: r.foto_x,
    fotoY: r.foto_y,
    fotoZoom: r.foto_zoom,
    homenageados: hom,
    pendente: r.tipo !== 'FASE' && !hom.some((h) => h.nome),
    ordem: r.ordem,
  };
};

/** Valida e normaliza o corpo; devolve { error } ou { value }. */
function parse(body = {}) {
  const tipo = body.tipo === 'FASE' ? 'FASE' : 'RECONHECIMENTO';
  const txt = (v, n) => String(v ?? '').trim().slice(0, n);
  const categoria = txt(body.categoria, 160);
  if (!categoria) return { error: tipo === 'FASE' ? 'Informe o título do letreiro.' : 'Informe a categoria.' };

  const num = (v, min, max, d) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
  };
  const fotoOk = (f) => {
    if (!f) return { foto: null };
    if (typeof f !== 'string' || !FOTO_RE.test(f)) return { error: 'Foto inválida.' };
    if (f.length > MAX_FOTO) return { error: 'Foto muito grande. Use uma imagem menor.' };
    return { foto: f };
  };

  let foto = null;
  let homenageados = [];
  if (tipo === 'FASE') {
    const f = fotoOk(body.foto);
    if (f.error) return { error: f.error };
    foto = f.foto;
  } else {
    const bruto = Array.isArray(body.homenageados) ? body.homenageados.slice(0, 6) : [];
    for (const h of bruto) {
      const nome = txt(h?.nome, 160);
      if (!nome) continue; // sem nome = ainda pendente
      const f = fotoOk(h?.foto);
      if (f.error) return { error: f.error };
      homenageados.push({ nome, foto: f.foto, x: num(h.x, 0, 100, 50), y: num(h.y, 0, 100, 50), zoom: num(h.zoom, 1, 4, 1) });
    }
    if (homenageados.reduce((s, h) => s + (h.foto?.length || 0), 0) > MAX_FOTOS_TOTAL) return { error: 'Fotos grandes demais no total.' };
  }

  const frases = tipo === 'FASE' && Array.isArray(body.frases) ? body.frases.map((f) => txt(f, 240)).filter(Boolean).slice(0, 20) : [];
  let video = tipo === 'FASE' ? txt(body.video, 400) : '';
  if (video && !/^(\/|https?:\/\/)/i.test(video)) return { error: 'Vídeo: informe um caminho (/cerimonia/arquivo.mp4) ou um link http(s).' };

  return {
    value: {
      tipo,
      categoria,
      premiado: tipo === 'FASE' ? txt(body.premiado, 160) : homenageados.map((h) => h.nome).join(' e '),
      cargo: tipo === 'FASE' ? txt(body.cargo, 160) : '',
      info: tipo === 'FASE' ? txt(body.info, 400) : '',
      horario: tipo === 'FASE' ? txt(body.horario, 40) : '',
      frases,
      video,
      descricao: tipo === 'RECONHECIMENTO' ? txt(body.descricao, 700) : '',
      fala: txt(body.fala, 9000),
      aviso: txt(body.aviso, 500),
      foto,
      homenageados,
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

/** Resposta padrão: itens + interruptores. `telao` remove tudo que é privado. */
async function payload(telao = false) {
  let items = await list();
  if (telao) items = items.map(({ fala, aviso, ...resto }) => resto); // eslint-disable-line no-unused-vars
  return { items, config: await getConfig() };
}

/** Avisa telão e apresentador de que o roteiro mudou. */
function avisar(req) {
  req.app.get('io')?.of('/cerimonia').emit('lista');
}

const COLS = 'tipo, categoria, premiado, cargo, info, horario, frases, video, descricao, fala, aviso, foto, foto_x, foto_y, foto_zoom, homenageados';
const valores = (v) => [v.tipo, v.categoria, v.premiado, v.cargo, v.info, v.horario, JSON.stringify(v.frases), v.video, v.descricao, v.fala, v.aviso, v.foto, v.fotoX, v.fotoY, v.fotoZoom, JSON.stringify(v.homenageados)];

router.get('/', async (req, res) => {
  try {
    res.json(await payload(req.query.visao === 'telao'));
  } catch (err) {
    console.error('[Cerimônia] listar:', err.message);
    res.status(500).json({ error: 'Não foi possível carregar o roteiro.' });
  }
});

router.post('/', async (req, res) => {
  const { error, value } = parse(req.body);
  if (error) return res.status(400).json({ error });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let ordem;
    const depois = Number(req.body?.depoisDe);
    if (Number.isInteger(depois) && depois > 0) {
      const { rows } = await client.query('SELECT ordem FROM reconhecimentos WHERE id = $1', [depois]);
      if (rows[0]) {
        await client.query('UPDATE reconhecimentos SET ordem = ordem + 1 WHERE ordem > $1', [rows[0].ordem]);
        ordem = rows[0].ordem + 1;
      }
    }
    if (ordem === undefined) {
      const { rows } = await client.query('SELECT COALESCE(MAX(ordem), 0) + 1 AS o FROM reconhecimentos');
      ordem = rows[0].o;
    }
    const ins = await client.query(
      `INSERT INTO reconhecimentos (${COLS}, ordem) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
      [...valores(value), ordem]
    );
    await client.query('COMMIT');
    avisar(req);
    res.status(201).json({ ...(await payload()), criadoId: ins.rows[0].id });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Cerimônia] criar:', err.message);
    res.status(500).json({ error: 'Não foi possível salvar.' });
  } finally {
    client.release();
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
    console.error('[Cerimônia] reordenar:', err.message);
    return res.status(500).json({ error: 'Não foi possível reordenar.' });
  } finally {
    client.release();
  }
  avisar(req);
  return res.json(await payload());
});

router.put('/config', async (req, res) => {
  try {
    await query(`UPDATE cerimonia_config SET abertura_auto = $1, encerramento_auto = $2 WHERE id = 1`, [
      req.body?.aberturaAuto !== false,
      req.body?.encerramentoAuto !== false,
    ]);
    avisar(req);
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
    // a cópia não leva a `chave` (ela identifica o item original da carga)
    await client.query(
      `INSERT INTO reconhecimentos (${COLS}, ordem) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [o.tipo, o.categoria, o.premiado, o.cargo, o.info, o.horario, JSON.stringify(o.frases), o.video, o.descricao, o.fala, o.aviso, o.foto, o.foto_x, o.foto_y, o.foto_zoom, JSON.stringify(o.homenageados), o.ordem + 1]
    );
    await client.query('COMMIT');
    avisar(req);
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
      `UPDATE reconhecimentos SET tipo=$1, categoria=$2, premiado=$3, cargo=$4, info=$5, horario=$6, frases=$7, video=$8, descricao=$9, fala=$10, aviso=$11, foto=$12, foto_x=$13, foto_y=$14, foto_zoom=$15, homenageados=$16 WHERE id=$17`,
      [...valores(value), req.params.id]
    );
    if (!r.rowCount) return res.status(404).json({ error: 'Item não encontrado.' });
    avisar(req);
    return res.json(await payload());
  } catch (err) {
    console.error('[Cerimônia] editar:', err.message);
    return res.status(500).json({ error: 'Não foi possível salvar.' });
  }
});

router.delete('/:id(\\d+)', async (req, res) => {
  try {
    await query('DELETE FROM reconhecimentos WHERE id = $1', [req.params.id]);
    avisar(req);
    res.json(await payload());
  } catch (err) {
    console.error('[Cerimônia] excluir:', err.message);
    res.status(500).json({ error: 'Não foi possível excluir.' });
  }
});

export default router;
