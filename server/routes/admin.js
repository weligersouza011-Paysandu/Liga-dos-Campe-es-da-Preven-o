/**
 * Rotas protegidas do ADM (Fase 3).
 *
 * Todas exigem o token HMAC no header `Authorization: Bearer <token>`
 * (middleware `requireAdmin`, reaproveitado de auth.js).
 *
 * Participantes / Matrículas
 *   GET    /api/admin/participants        -> lista colaboradores (time, online, pontos, cartões)
 *   POST   /api/admin/participants        -> cadastra 1 colaborador { matricula, nome, setor }
 *   POST   /api/admin/participants/bulk   -> importa vários (array ou texto em lote)
 *   DELETE /api/admin/participants/:id    -> remove participante
 *
 * Desafios & Playlist
 *   GET    /api/admin/activities             -> lista desafios por ordem ASC, id ASC
 *   POST   /api/admin/activities             -> cria desafio (PADRAO | REGRA_OURO | PUZZLE_RAC)
 *   PUT    /api/admin/activities/reorder     -> regrava a `ordem` a partir de { orderedIds }
 *   PATCH  /api/admin/activities/:id/final   -> alterna/define `eh_final` (A Final)
 *   PUT    /api/admin/activities/:id         -> edita desafio
 *   DELETE /api/admin/activities/:id         -> exclui desafio
 *
 * Evento (Fase 7)
 *   POST   /api/admin/game/reset             -> reset pós-ensaio (zera respostas/pontos, volta ao LOBBY)
 */
import { Router } from 'express';
import { query, pool } from '../config/db.js';
import { requireAdmin } from './auth.js';
import { getTeamsSnapshot } from './teams.js';
import { getGameState } from '../database/gameState.js';
import { normalizePuzzle, validatePuzzleOrThrow } from '../services/puzzle.js';
import { publishRoundStats } from '../services/scoring.js';
import { publishStandings } from '../services/standings.js';
import { listPendingBombs, payBomb } from '../services/cards.js';
import { TEMAS, temaDe } from '../services/wheel.js';

const router = Router();

// Toda a área do ADM é protegida.
router.use(requireAdmin);

// ---------------------------------------------------------------- Constantes
const ACTIVITY_TYPES = ['PADRAO', 'REGRA_OURO', 'PUZZLE_RAC'];

/** Pontuação padrão por tipo de desafio. */
const DEFAULT_POINTS = { PADRAO: 10, REGRA_OURO: 10, PUZZLE_RAC: 10 };

/** Mapeia o tipo do desafio para o `category` legado (coluna NOT NULL da Fase 1). */
const CATEGORY_BY_TYPE = {
  PADRAO: 'pergunta_padrao',
  REGRA_OURO: 'golden_rules',
  PUZZLE_RAC: 'rac_puzzle',
};

/** Chaves de alternativa esperadas por tipo (PADRAO A–D, REGRA_OURO A–E). */
const OPTION_KEYS = {
  PADRAO: ['A', 'B', 'C', 'D'],
  REGRA_OURO: ['A', 'B', 'C', 'D', 'E'],
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------- Helpers
function httpError(status, message) {
  const err = new Error(message);
  err.statusCode = status;
  return err;
}

/** Normaliza matrícula: remove espaços e converte para maiúsculas. */
const normalizeMatricula = (value) =>
  String(value ?? '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

/** Normaliza o cartão para 'AMARELO' | 'VERMELHO' | null. */
function normalizeCard(value) {
  const v = String(value ?? '').trim().toUpperCase();
  return v === 'AMARELO' || v === 'VERMELHO' ? v : null;
}

/** Mapeia a linha de `participants` para o formato consumido pelo painel. */
function mapAdminParticipant(row) {
  return {
    id: row.id,
    matricula: row.matricula,
    name: row.display_name,
    sector: row.sector,
    teamId: row.team_id,
    teamName: row.team_name ?? null,
    teamSigla: row.team_sigla ?? null,
    teamColor: row.team_color ?? null,
    isOnline: row.is_online,
    points: row.points ?? 0,
    yellowCards: row.yellow_cards ?? 0,
    redCards: row.red_cards ?? 0,
  };
}

/** Mapeia a linha de `activities` para o formato consumido pelo painel. */
function mapActivity(row) {
  return {
    id: row.id,
    activityType: row.activity_type,
    racCodigo: row.rac_codigo,
    titulo: row.titulo || row.title || '',
    enunciado: row.enunciado || row.description || '',
    pontos: row.pontos,
    opcoes: row.opcoes ?? [],
    explicacaoVar: row.explicacao_var || '',
    ordem: row.ordem,
    ehFinal: row.eh_final,
    tema: temaDe(row),
    jogada: row.jogada,
    createdAt: row.created_at,
  };
}

const PARTICIPANT_SELECT = `
  SELECT p.id, p.matricula, p.display_name, p.sector, p.team_id, p.is_online,
         t.name  AS team_name,
         t.sigla AS team_sigla,
         t.color AS team_color,
         COALESCE(p.points, 0)::int       AS points,
         COALESCE(p.yellow_cards, 0)::int AS yellow_cards,
         COALESCE(p.red_cards, 0)::int    AS red_cards
    FROM participants p
    LEFT JOIN teams t ON t.id = p.team_id`;

const PARTICIPANT_GROUP = '';

const SELECT_PARTICIPANTS = `${PARTICIPANT_SELECT} ORDER BY p.display_name ASC`;

// ---------------------------------------------------------------- Validação de desafio

/** Valida e normaliza as alternativas (A–D / A–E) ou a config do puzzle. */
function normalizeOpcoes(activityType, raw) {
  if (activityType === 'PUZZLE_RAC') {
    // Fonte única de verdade (server/services/puzzle.js): normaliza o modo e os
    // campos (itens/pistas/gabarito/pares) e valida o gabarito do puzzle.
    const puzzle = normalizePuzzle(raw);
    validatePuzzleOrThrow(puzzle);
    return puzzle;
  }

  const keys = OPTION_KEYS[activityType];
  if (!Array.isArray(raw) || raw.length !== keys.length) {
    throw httpError(400, `O desafio ${activityType} exige ${keys.length} alternativas (${keys.join(', ')}).`);
  }

  const opcoes = keys.map((chave, index) => {
    const src = raw[index] || {};
    return {
      chave,
      texto: String(src.texto ?? src.text ?? '').trim(),
      correta: Boolean(src.correta),
      cartao: activityType === 'REGRA_OURO' ? normalizeCard(src.cartao) : null,
    };
  });

  if (opcoes.some((o) => !o.texto)) {
    throw httpError(400, 'Preencha o texto de todas as alternativas.');
  }
  if (opcoes.filter((o) => o.correta).length !== 1) {
    throw httpError(400, 'Marque exatamente 1 alternativa correta.');
  }
  if (activityType === 'REGRA_OURO') {
    if (opcoes.filter((o) => o.cartao === 'AMARELO').length > 1) {
      throw httpError(400, 'Permitido no máximo 1 cartão amarelo.');
    }
    if (opcoes.filter((o) => o.cartao === 'VERMELHO').length > 1) {
      throw httpError(400, 'Permitido no máximo 1 cartão vermelho.');
    }
  }
  return opcoes;
}

/** Valida e normaliza o payload de criação/edição de um desafio. */
function parseActivityInput(body = {}) {
  const activityType = String(body.activityType ?? body.activity_type ?? '').trim().toUpperCase();
  if (!ACTIVITY_TYPES.includes(activityType)) {
    throw httpError(400, 'Tipo de desafio inválido. Use PADRAO, REGRA_OURO ou PUZZLE_RAC.');
  }

  const titulo = String(body.titulo ?? body.title ?? '').trim();
  if (!titulo) throw httpError(400, 'Informe o título do desafio.');

  const enunciado = String(body.enunciado ?? body.description ?? '').trim();
  const explicacaoVar = String(body.explicacaoVar ?? body.explicacao_var ?? '').trim();
  const opcoes = normalizeOpcoes(activityType, body.opcoes ?? body.options);

  let pontos = Number(body.pontos ?? body.points);
  if (!Number.isInteger(pontos) || pontos <= 0) pontos = DEFAULT_POINTS[activityType];

  let racCodigo = null;
  if (activityType === 'PUZZLE_RAC') {
    racCodigo = String(body.racCodigo ?? body.rac_codigo ?? '').trim().toUpperCase() || null;
  }

  const rawOrdem = Number(body.ordem);
  const ordem = Number.isInteger(rawOrdem) ? rawOrdem : null;

  return {
    activityType,
    titulo,
    enunciado,
    explicacaoVar,
    opcoes,
    pontos,
    racCodigo,
    ehFinal: Boolean(body.ehFinal ?? body.eh_final),
    ordem,
    tema: TEMAS.includes(body.tema) ? body.tema : null,
  };
}

/** Gera um slug único a partir do título (coluna NOT NULL UNIQUE da Fase 1). */
function makeSlug(titulo) {
  const base =
    String(titulo)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'desafio';
  return `${base}-${Date.now().toString(36)}`;
}

/** Próxima posição livre da playlist. */
async function nextOrdem() {
  const { rows } = await query('SELECT COALESCE(MAX(ordem), 0) + 1 AS proxima FROM activities');
  return rows[0].proxima;
}

// ===========================================================================
// Participantes / Matrículas
// ===========================================================================
router.get('/participants', async (req, res) => {
  try {
    const { rows } = await query(SELECT_PARTICIPANTS);
    const participants = rows.map(mapAdminParticipant);
    return res.json({
      participants,
      total: participants.length,
      online: participants.filter((p) => p.isOnline).length,
    });
  } catch (err) {
    console.error('[Admin] Erro ao listar participantes:', err.message);
    return res.status(500).json({ error: 'Não foi possível listar os colaboradores.' });
  }
});

router.post('/participants', async (req, res) => {
  const matricula = normalizeMatricula(req.body?.matricula);
  const nome = String(req.body?.nome ?? req.body?.name ?? '').trim();
  const setor = String(req.body?.setor ?? req.body?.sector ?? '').trim() || null;

  if (!matricula || !nome) {
    return res.status(400).json({ error: 'Informe a matrícula e o nome do colaborador.' });
  }

  try {
    const { rows } = await query(
      `INSERT INTO participants (matricula, display_name, sector)
       VALUES ($1, $2, $3)
       ON CONFLICT (matricula) DO NOTHING
       RETURNING id`,
      [matricula, nome, setor]
    );

    if (rows.length === 0) {
      return res.status(409).json({ error: `A matrícula ${matricula} já está cadastrada.` });
    }

    const { rows: fresh } = await query(
      `${PARTICIPANT_SELECT} WHERE p.id = $1${PARTICIPANT_GROUP}`,
      [rows[0].id]
    );

    return res.status(201).json({ participant: mapAdminParticipant(fresh[0]) });
  } catch (err) {
    console.error('[Admin] Erro ao cadastrar participante:', err.message);
    return res.status(500).json({ error: 'Não foi possível cadastrar o colaborador.' });
  }
});

router.post('/participants/bulk', async (req, res) => {
  const raw = req.body?.participants ?? req.body?.items ?? req.body?.text ?? req.body?.data;

  // Monta a lista de itens a partir de array de objetos ou texto em lote.
  let items = [];
  if (Array.isArray(raw)) {
    items = raw.map((item) =>
      typeof item === 'string'
        ? splitBulkLine(item)
        : {
            matricula: item?.matricula ?? item?.matrícula,
            nome: item?.nome ?? item?.name,
            setor: item?.setor ?? item?.sector,
          }
    );
  } else if (typeof raw === 'string') {
    items = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map(splitBulkLine);
  }

  if (items.length === 0) {
    return res.status(400).json({ error: 'Nenhum colaborador informado para importação.' });
  }

  let invalid = 0;
  const unique = new Map();
  for (const item of items) {
    const matricula = normalizeMatricula(item.matricula);
    const nome = String(item.nome ?? '').trim();
    if (!matricula || !nome) {
      invalid += 1;
      continue;
    }
    if (!unique.has(matricula)) {
      unique.set(matricula, { matricula, nome, setor: String(item.setor ?? '').trim() || null });
    }
  }

  const list = Array.from(unique.values());
  if (list.length === 0) {
    return res.status(400).json({ error: 'Nenhuma linha válida (matrícula e nome são obrigatórios).', inserted: 0, ignored: invalid });
  }

  try {
    const { rows } = await query(
      `INSERT INTO participants (matricula, display_name, sector)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[])
       ON CONFLICT (matricula) DO NOTHING
       RETURNING id`,
      [list.map((i) => i.matricula), list.map((i) => i.nome), list.map((i) => i.setor)]
    );

    const inserted = rows.length;
    const ignored = list.length - inserted + invalid;

    return res.status(201).json({
      inserted,
      ignored,
      invalid,
      total: items.length,
      message: `${inserted} colaborador(es) cadastrado(s), ${ignored} ignorado(s).`,
    });
  } catch (err) {
    console.error('[Admin] Erro no cadastro em massa:', err.message);
    return res.status(500).json({ error: 'Não foi possível importar a lista de colaboradores.' });
  }
});

router.delete('/participants/:id', async (req, res) => {
  const { id } = req.params;
  if (!UUID_RE.test(id)) {
    return res.status(400).json({ error: 'Participante inválido.' });
  }

  try {
    const { rowCount } = await query('DELETE FROM participants WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Participante não encontrado.' });
    }
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('[Admin] Erro ao remover participante:', err.message);
    return res.status(500).json({ error: 'Não foi possível remover o colaborador.' });
  }
});

/** Divide uma linha em lote `matricula;nome;setor` ou `matricula,nome,setor`. */
function splitBulkLine(line) {
  const delimiter = line.includes(';') ? ';' : ',';
  const parts = line.split(delimiter).map((part) => part.trim());
  return {
    matricula: parts[0],
    nome: parts[1],
    setor: parts.slice(2).join(delimiter).trim(),
  };
}

// ===========================================================================
// Desafios & Playlist
// ===========================================================================
router.get('/activities', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT * FROM activities ORDER BY ordem ASC, id ASC`
    );
    return res.json({ activities: rows.map(mapActivity) });
  } catch (err) {
    console.error('[Admin] Erro ao listar desafios:', err.message);
    return res.status(500).json({ error: 'Não foi possível listar os desafios.' });
  }
});

router.post('/activities', async (req, res) => {
  let input;
  try {
    input = parseActivityInput(req.body);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }

  try {
    const ordem = input.ordem ?? (await nextOrdem());
    const { rows } = await query(
      `INSERT INTO activities
         (slug, category, title, description, base_points, order_index,
          activity_type, rac_codigo, titulo, enunciado, pontos, opcoes, explicacao_var, ordem, eh_final, tema)
       VALUES ($1, $2, $3, $4, $5, $6,
               $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15, $16)
       RETURNING *`,
      [
        makeSlug(input.titulo),
        CATEGORY_BY_TYPE[input.activityType],
        input.titulo,
        input.enunciado,
        input.pontos,
        ordem,
        input.activityType,
        input.racCodigo,
        input.titulo,
        input.enunciado,
        input.pontos,
        JSON.stringify(input.opcoes),
        input.explicacaoVar,
        ordem,
        input.ehFinal,
        input.tema,
      ]
    );

    return res.status(201).json({ activity: mapActivity(rows[0]) });
  } catch (err) {
    console.error('[Admin] Erro ao criar desafio:', err.message);
    return res.status(500).json({ error: 'Não foi possível salvar o desafio.' });
  }
});

// Reordenar precisa vir antes de `/activities/:id` para não ser capturado como id.
router.put('/activities/reorder', async (req, res) => {
  const orderedIds = Array.isArray(req.body?.orderedIds)
    ? req.body.orderedIds.map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0)
    : [];

  if (orderedIds.length === 0) {
    return res.status(400).json({ error: 'Informe a lista `orderedIds` com os desafios na nova ordem.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (let index = 0; index < orderedIds.length; index += 1) {
      const ordem = index + 1;
      await client.query('UPDATE activities SET ordem = $1, order_index = $1 WHERE id = $2', [ordem, orderedIds[index]]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Admin] Erro ao reordenar a playlist:', err.message);
    return res.status(500).json({ error: 'Não foi possível reordenar a playlist.' });
  } finally {
    client.release();
  }

  try {
    const { rows } = await query('SELECT * FROM activities ORDER BY ordem ASC, id ASC');
    return res.json({ activities: rows.map(mapActivity) });
  } catch (err) {
    console.error('[Admin] Erro ao recarregar a playlist:', err.message);
    return res.status(500).json({ error: 'Playlist reordenada, mas falhou ao recarregar.' });
  }
});

router.patch('/activities/:id/final', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Desafio inválido.' });
  }

  const hasExplicit = typeof req.body?.ehFinal === 'boolean' || typeof req.body?.eh_final === 'boolean';
  const desired = hasExplicit ? Boolean(req.body.ehFinal ?? req.body.eh_final) : null;

  try {
    const { rows } = await query(
      `UPDATE activities
          SET eh_final = COALESCE($2::boolean, NOT eh_final)
        WHERE id = $1
        RETURNING *`,
      [id, desired]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Desafio não encontrado.' });
    }
    return res.json({ activity: mapActivity(rows[0]) });
  } catch (err) {
    console.error('[Admin] Erro ao marcar A Final:', err.message);
    return res.status(500).json({ error: 'Não foi possível marcar o desafio de desempate.' });
  }
});

router.put('/activities/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Desafio inválido.' });
  }

  let input;
  try {
    input = parseActivityInput(req.body);
  } catch (err) {
    return res.status(err.statusCode || 400).json({ error: err.message });
  }

  try {
    const existing = await query('SELECT ordem FROM activities WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ error: 'Desafio não encontrado.' });
    }
    const ordem = input.ordem ?? existing.rows[0].ordem;

    const { rows } = await query(
      `UPDATE activities
          SET category       = $2,
              title          = $3,
              description    = $4,
              base_points    = $5,
              order_index    = $6,
              activity_type  = $7,
              rac_codigo     = $8,
              titulo         = $3,
              enunciado      = $4,
              pontos         = $5,
              opcoes         = $9::jsonb,
              explicacao_var = $10,
              ordem          = $6,
              eh_final       = $11,
              tema           = COALESCE($12, tema)
        WHERE id = $1
        RETURNING *`,
      [
        id,
        CATEGORY_BY_TYPE[input.activityType],
        input.titulo,
        input.enunciado,
        input.pontos,
        ordem,
        input.activityType,
        input.racCodigo,
        JSON.stringify(input.opcoes),
        input.explicacaoVar,
        input.ehFinal,
        input.tema,
      ]
    );

    return res.json({ activity: mapActivity(rows[0]) });
  } catch (err) {
    console.error('[Admin] Erro ao editar desafio:', err.message);
    return res.status(500).json({ error: 'Não foi possível atualizar o desafio.' });
  }
});

router.delete('/activities/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'Desafio inválido.' });
  }

  try {
    const { rowCount } = await query('DELETE FROM activities WHERE id = $1', [id]);
    if (rowCount === 0) {
      return res.status(404).json({ error: 'Desafio não encontrado.' });
    }
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('[Admin] Erro ao excluir desafio:', err.message);
    return res.status(500).json({ error: 'Não foi possível excluir o desafio.' });
  }
});

// ===========================================================================
// Evento — Reset pós-ensaio
// ===========================================================================

/**
 * Reset seguro da partida (uso após ensaio geral / testes de carga).
 *
 * Preserva cadastros (`participants`, `teams`, `admins`) e a playlist
 * (`activities`). Zera:
 *   - `submissions` (todas as respostas);
 *   - `participants.points / yellow_cards / red_cards / is_online`;
 *   - `game_state` (fase LOBBY, rodada 1, sem desafio ativo, sem finalistas).
 *
 * Exige confirmação explícita no corpo: `{ "confirm": "RESETAR" }`.
 */
router.post('/game/reset', async (req, res) => {
  const confirm = String(req.body?.confirm ?? '').trim().toUpperCase();
  if (confirm !== 'RESETAR') {
    return res.status(400).json({
      error: 'Confirmação obrigatória. Envie { "confirm": "RESETAR" } para limpar a partida.',
    });
  }

  const client = await pool.connect();
  let submissionsDeleted = 0;
  let participantsReset = 0;

  try {
    await client.query('BEGIN');

    await client.query('UPDATE activities SET jogada = FALSE');
    await client.query('DELETE FROM cartas');
    const deleted = await client.query('DELETE FROM submissions');
    submissionsDeleted = deleted.rowCount ?? 0;

    const reset = await client.query(
      `UPDATE participants
          SET points       = 0,
              yellow_cards = 0,
              red_cards    = 0,
              is_online    = FALSE`
    );
    participantsReset = reset.rowCount ?? 0;

    await client.query(
      `UPDATE game_state
          SET phase              = 'LOBBY',
              round              = 1,
              active_activity_id = NULL,
              is_paused          = FALSE,
              message            = NULL,
              finalist_ids       = '{}'::uuid[],
              updated_at         = NOW()
        WHERE id = 1`
    );

    await client.query(
      `INSERT INTO event_log (event_type, payload)
       VALUES ('game_reset', $1::jsonb)`,
      [
        JSON.stringify({
          by: req.admin?.username ?? null,
          submissionsDeleted,
          participantsReset,
          at: new Date().toISOString(),
        }),
      ]
    );

    await client.query('COMMIT');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      /* transação já encerrada */
    }
    console.error('[Admin] Erro ao resetar a partida:', err.message);
    return res.status(500).json({ error: 'Não foi possível resetar a partida.' });
  } finally {
    client.release();
  }

  // Reflete o estado zerado em todos os painéis conectados (telão, mesa, celulares).
  let gameState = null;
  try {
    gameState = await getGameState();
    const io = req.app.get('io');
    if (io) {
      io.emit('game:state', gameState);
      io.emit('game:phase', gameState);
      io.emit('game:activity', gameState);
      await publishRoundStats(io, null);
      await publishStandings(io);

      const snapshot = await getTeamsSnapshot();
      io.to('tv').emit('teams:updated', snapshot);
      io.to('admin').emit('teams:updated', snapshot);
    }
  } catch (err) {
    console.error('[Admin] Falha ao emitir o reset via Socket.IO:', err.message);
  }

  console.log(
    `[Admin] Partida resetada por ${req.admin?.username ?? 'admin'}: ` +
      `${submissionsDeleted} resposta(s) apagada(s), ${participantsReset} participante(s) zerado(s).`
  );

  return res.json({
    ok: true,
    message:
      'Partida resetada. Respostas e pontuações zeradas; cadastros, times e desafios preservados.',
    submissionsDeleted,
    participantsReset,
    gameState,
  });
});

router.get('/bombs', async (req, res) => {
  try {
    return res.json({ bombs: await listPendingBombs() });
  } catch (err) {
    console.error('[Admin] Erro ao listar bombas:', err.message);
    return res.status(500).json({ error: 'Não foi possível listar as cartas bomba.' });
  }
});

router.post('/bombs/:id/paid', async (req, res) => {
  try {
    await payBomb(Number(req.params.id) || 0);
    await publishStandings(req.app.get('io'));
    return res.json({ ok: true });
  } catch (err) {
    console.error('[Admin] Erro ao confirmar prenda:', err.message);
    return res.status(500).json({ error: 'Não foi possível confirmar a prenda.' });
  }
});

export default router;
