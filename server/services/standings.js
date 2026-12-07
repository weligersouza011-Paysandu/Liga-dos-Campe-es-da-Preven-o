/**
 * Motor de Ranking, Estatísticas Esportivas, Destaques e Torcida Campeã (Fase 6).
 *
 * Fonte única de verdade do placar da partida, calculado a partir do PostgreSQL
 * (`participants`, `teams`, `activities`, `submissions`):
 *
 *   - Ranking Geral Individual (com critérios de desempate objetivos).
 *   - Destaques simbólicos:
 *       · Craque da Prevenção (MVP)      -> líder(es) do ranking.
 *       · Fair Play (Zero Cartões)       -> sem cartões e com >= 1 resposta.
 *       · Craque da Regra de Ouro        -> maior acerto em desafios REGRA_OURO.
 *       · Resumo Coletivo de Cartões     -> total de amarelos/vermelhos.
 *   - Torcida Campeã                     -> média de pontos por torcedor ativo.
 *   - Detecção de empate no topo         -> alimenta a mecânica de A Final.
 *
 * Regras de desempate do ranking (todas objetivas, na ordem):
 *   1) points DESC
 *   2) (yellow_cards + red_cards) ASC   (menos cartões vencem)
 *   3) acertos DESC
 *   4) ordem de entrada (joined_at ASC, id ASC)
 */
import { query } from '../config/db.js';
import { getGameState } from '../database/gameState.js';

/** Arredonda para 1 casa decimal (médias). */
const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;

/**
 * Concorrência (dia do evento, ~100 clientes):
 *   - `CACHE_TTL_MS`: reaproveita o último placar por um curtíssimo período,
 *     evitando recalcular dezenas de vezes quando 100 celulares entram juntos.
 *   - `DEBOUNCE_MS`: coalesce as republicações disparadas por respostas em
 *     rajada (`player:answer`), mantendo o dado sempre fresco do banco.
 */
const CACHE_TTL_MS = Number(process.env.STANDINGS_CACHE_MS ?? 1000);
const DEBOUNCE_MS = Number(process.env.STANDINGS_DEBOUNCE_MS ?? 200);

/** Cache curto do último payload computado (invalidado a cada mutação). */
let cache = null; // { at: number, payload: object }
/** Build em andamento — chamadas concorrentes aguardam a mesma promise. */
let inFlight = null;
/** Timer do debounce de republicação. */
let debounceTimer = null;
let debounceIo = null;

/** Invalida o cache curto (usado após qualquer mutação que mude o placar). */
export function invalidateStandingsCache() {
  cache = null;
}

/** URL-encoding seguro não é necessário aqui; helpers puros de formatação. */

/**
 * Sub-agregação reaproveitada: total de respostas, acertos e acertos em
 * desafios REGRA_OURO, por participante.
 */
const SUBMISSION_AGG = `
  SELECT sub.participant_id,
         COUNT(*)::int AS total_respostas,
         COUNT(*) FILTER (WHERE sub.is_correct)::int AS acertos,
         COUNT(*) FILTER (WHERE a.activity_type = 'REGRA_OURO')::int AS regra_ouro_total,
         COUNT(*) FILTER (WHERE a.activity_type = 'REGRA_OURO' AND sub.is_correct)::int AS regra_ouro_acertos
    FROM submissions sub
    JOIN activities a ON a.id = sub.activity_id
   GROUP BY sub.participant_id`;

/* ------------------------------------------------------------------ Ranking */

/**
 * Ranking geral individual ordenado pelos critérios de desempate.
 * @returns {Promise<Array>} lista de participantes com métricas completas
 */
export async function buildRanking() {
  const { rows } = await query(
    `SELECT p.id,
            p.matricula,
            p.display_name,
            p.sector,
            p.joined_at,
            COALESCE(p.points, 0)::int        AS points,
            COALESCE(p.yellow_cards, 0)::int  AS yellow_cards,
            COALESCE(p.red_cards, 0)::int     AS red_cards,
            t.id             AS team_id,
            t.name           AS team_name,
            t.sigla          AS team_sigla,
            t.color          AS team_color,
            t.secondary_color AS team_secondary_color,
            COALESCE(s.total_respostas, 0)::int    AS total_respostas,
            COALESCE(s.acertos, 0)::int            AS acertos,
            COALESCE(s.regra_ouro_total, 0)::int   AS regra_ouro_total,
            COALESCE(s.regra_ouro_acertos, 0)::int AS regra_ouro_acertos
       FROM participants p
       LEFT JOIN teams t ON t.id = p.team_id
       LEFT JOIN (${SUBMISSION_AGG}) s ON s.participant_id = p.id
      WHERE p.team_id IS NOT NULL
         OR COALESCE(s.total_respostas, 0) > 0
         OR COALESCE(p.points, 0) > 0
      ORDER BY points DESC,
               (COALESCE(p.yellow_cards, 0) + COALESCE(p.red_cards, 0)) ASC,
               COALESCE(s.acertos, 0) DESC,
               p.joined_at ASC,
               p.id ASC`
  );

  return rows.map((row, index) => {
    const yellowCards = row.yellow_cards;
    const redCards = row.red_cards;
    return {
      rank: index + 1,
      id: row.id,
      matricula: row.matricula || null,
      nome: row.display_name,
      setor: row.sector || null,
      points: row.points,
      yellow_cards: yellowCards,
      red_cards: redCards,
      sem_cartoes: yellowCards === 0 && redCards === 0,
      acertos: row.acertos,
      total_respostas: row.total_respostas,
      regra_ouro_acertos: row.regra_ouro_acertos,
      regra_ouro_total: row.regra_ouro_total,
      team:
        row.team_id == null
          ? null
          : {
              id: row.team_id,
              name: row.team_name,
              sigla: row.team_sigla,
              color: row.team_color,
              secondaryColor: row.team_secondary_color,
            },
    };
  });
}

/* ---------------------------------------------------------- Torcida Campeã */

/**
 * Placar coletivo por Time do Coração, com a média de pontos por torcedor ativo.
 * @returns {Promise<Array>} times ordenados (Time Campeão da Torcida em 1º)
 */
export async function buildTeamStandings() {
  const { rows } = await query(
    `SELECT t.id,
            t.name,
            t.sigla,
            t.color,
            t.secondary_color,
            COUNT(p.id)::int                                              AS fans_count,
            COUNT(p.id) FILTER (WHERE p.is_online)::int                   AS online_fans,
            COUNT(p.id) FILTER (WHERE COALESCE(s.total_respostas, 0) > 0)::int AS active_fans,
            COALESCE(SUM(p.points), 0)::int                               AS total_points,
            COALESCE(SUM(p.points) FILTER (WHERE COALESCE(s.total_respostas, 0) > 0), 0)::int AS active_points,
            COALESCE(SUM(s.acertos), 0)::int                              AS total_acertos,
            COALESCE(SUM(s.total_respostas), 0)::int                      AS total_respostas
       FROM teams t
       LEFT JOIN participants p ON p.team_id = t.id
       LEFT JOIN (${SUBMISSION_AGG}) s ON s.participant_id = p.id
      WHERE t.is_active = TRUE
      GROUP BY t.id`
  );

  const standings = rows.map((row) => {
    const fansCount = row.fans_count;
    const activeFans = row.active_fans;
    // Média por torcedor ATIVO; cai para o total de torcedores quando ninguém
    // do time respondeu ainda (fallback pedido pela regra da Torcida Campeã).
    const denominator = activeFans > 0 ? activeFans : fansCount;
    const basePoints = activeFans > 0 ? row.active_points : row.total_points;
    const avgPointsPerFan = denominator > 0 ? round1(basePoints / denominator) : 0;
    const accuracyRate =
      row.total_respostas > 0 ? round1((row.total_acertos / row.total_respostas) * 100) : 0;

    return {
      id: row.id,
      name: row.name,
      sigla: row.sigla,
      color: row.color,
      secondaryColor: row.secondary_color,
      fansCount,
      activeFans,
      onlineFans: row.online_fans,
      totalPoints: row.total_points,
      avgPointsPerFan,
      accuracyRate,
    };
  });

  standings.sort((a, b) => {
    if (b.avgPointsPerFan !== a.avgPointsPerFan) return b.avgPointsPerFan - a.avgPointsPerFan;
    if (b.accuracyRate !== a.accuracyRate) return b.accuracyRate - a.accuracyRate;
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    return String(a.name).localeCompare(String(b.name));
  });

  return standings;
}

/* ------------------------------------------------------------ Destaques */

/** Monta os destaques/prêmios simbólicos a partir do ranking. */
function buildHighlights(ranking) {
  const topPoints = ranking[0]?.points ?? 0;

  const mvp =
    topPoints > 0
      ? { points: topPoints, participants: ranking.filter((p) => p.points === topPoints) }
      : null;

  const fairPlay = ranking
    .filter((p) => p.sem_cartoes && p.total_respostas > 0)
    .sort((a, b) => b.points - a.points || b.acertos - a.acertos)
    .slice(0, 5);

  const regraOuroCandidates = ranking
    .filter((p) => p.regra_ouro_acertos > 0)
    .sort((a, b) => b.regra_ouro_acertos - a.regra_ouro_acertos || b.points - a.points);
  const reiRegraOuro = regraOuroCandidates.length
    ? {
        participant: regraOuroCandidates[0],
        acertos: regraOuroCandidates[0].regra_ouro_acertos,
        total: regraOuroCandidates[0].regra_ouro_total,
      }
    : null;

  const cards = ranking.reduce(
    (acc, p) => {
      acc.yellowCards += p.yellow_cards;
      acc.redCards += p.red_cards;
      return acc;
    },
    { yellowCards: 0, redCards: 0 }
  );
  cards.total = cards.yellowCards + cards.redCards;

  return { mvp, fairPlay, reiRegraOuro, cards };
}

/* --------------------------------------------------- Empate / A Final */

/** Detecta empate na liderança (ou no topo) para a condução de A Final. */
function detectTie(ranking) {
  const topPoints = ranking[0]?.points ?? 0;
  const tiedParticipants = topPoints > 0 ? ranking.filter((p) => p.points === topPoints) : [];
  return {
    hasTie: tiedParticipants.length > 1,
    topPoints,
    count: tiedParticipants.length,
    tiedParticipants,
  };
}

/* ------------------------------------------------------------ Payload */

/** Considerado "quem respondeu ao menos uma vez" para o contador do evento. */
function countResponders(ranking) {
  return ranking.filter((p) => p.total_respostas > 0).length;
}

/**
 * Snapshot completo do placar da partida (ranking + destaques + torcida + tie).
 * Caminho "cru": sempre consulta o banco. Prefira `buildStandings()`.
 */
async function computeStandings() {
  const [gameState, ranking, torcidaRanking] = await Promise.all([
    getGameState(),
    buildRanking(),
    buildTeamStandings(),
  ]);

  const highlights = buildHighlights(ranking);
  const tie = detectTie(ranking);
  const finalistIds = Array.isArray(gameState.finalistIds) ? gameState.finalistIds : [];

  // Resolve os finalistas na ordem em que foram selecionados.
  const finalists = finalistIds
    .map((id) => ranking.find((entry) => entry.id === id))
    .filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    gameState,
    totalResponders: countResponders(ranking),
    ranking,
    podium: ranking.slice(0, 3),
    torcida: {
      champion: torcidaRanking.length && torcidaRanking[0].fansCount > 0 ? torcidaRanking[0] : null,
      ranking: torcidaRanking,
    },
    highlights,
    tie,
    finalists,
  };
}

/**
 * Snapshot do placar com proteção de concorrência:
 *   - dedupe de builds simultâneos (1 consulta para N chamadas concorrentes);
 *   - cache curto de `CACHE_TTL_MS` para absorver a "rajada" de entradas.
 * Use `{ fresh: true }` para forçar a releitura do banco (após mutações).
 */
export async function buildStandings({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < CACHE_TTL_MS) {
    return cache.payload;
  }
  if (inFlight) return inFlight;

  inFlight = computeStandings()
    .then((payload) => {
      cache = { at: Date.now(), payload };
      return payload;
    })
    .finally(() => {
      inFlight = null;
    });

  return inFlight;
}

/**
 * Calcula (forçando leitura fresca) e transmite o placar para todos os clientes.
 * Usado após mutações e em ações explícitas do ADM.
 * @param {import('socket.io').Server} io
 * @returns {Promise<object|null>} o payload emitido (ou null em falha)
 */
export async function publishStandings(io) {
  try {
    invalidateStandingsCache();
    const standings = await buildStandings({ fresh: true });
    if (io) io.emit('standings:updated', standings);
    return standings;
  } catch (err) {
    console.error('[Standings] Falha ao publicar o placar:', err.message);
    return null;
  }
}

/**
 * Republica o placar com debounce/coalescing (~200 ms), ideal para rajadas de
 * respostas (`player:answer`). Várias chamadas em sequência geram UMA emissão,
 * sempre recalculada a partir do banco (dado fresco).
 * @param {import('socket.io').Server} io
 * @param {number} [delay] atraso em ms (padrão `STANDINGS_DEBOUNCE_MS`)
 */
export function schedulePublishStandings(io, delay = DEBOUNCE_MS) {
  if (io) debounceIo = io;
  if (debounceTimer) return; // já existe uma publicação agendada: coalesce

  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    const target = debounceIo;
    debounceIo = null;
    publishStandings(target).catch(() => {});
  }, delay);

  // Não impede o encerramento gracioso do processo (SIGTERM no Render).
  if (typeof debounceTimer.unref === 'function') debounceTimer.unref();
}
