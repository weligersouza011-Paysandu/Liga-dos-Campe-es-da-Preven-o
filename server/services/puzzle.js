/**
 * Módulo de Puzzles de RAC (Fase 5).
 *
 * Fonte única de verdade para:
 *   - normalização da configuração do puzzle (armazenada em `activities.opcoes`);
 *   - validação no cadastro do ADM;
 *   - versão pública (SEM gabarito) para celular/telão em IN_ROUND;
 *   - avaliação determinística da solução enviada pelo participante;
 *   - descrição da solução correta para a Revisão do VAR.
 *
 * Modos suportados:
 *   SEQUENCE    -> ordenação por toque (sequência segura)
 *   LOCK_CODE   -> cadeado / combinação numérica por pistas
 *   RISK_SPOTS  -> raio-x / seleção de pontos críticos
 *   PAIR_MATCH  -> pareamento risco x controle
 */

/** Modos válidos de puzzle. */
export const PUZZLE_TIPOS = ['SEQUENCE', 'LOCK_CODE', 'RISK_SPOTS', 'PAIR_MATCH'];

/** Rótulos amigáveis de cada modo (também usados no cadastro). */
export const PUZZLE_MODE_LABELS = {
  SEQUENCE: 'Sequência Segura (ordenação por toque)',
  LOCK_CODE: 'Cadeado / Combinação por pistas',
  RISK_SPOTS: 'Raio-X (pontos críticos)',
  PAIR_MATCH: 'Pareamento Risco × Controle',
};

/** Mapeia valores legados (Fase 3) para os modos atuais. */
const LEGACY_TIPOS = {
  SEQUENCIA: 'SEQUENCE',
  SEQUENCIA_SEGURA: 'SEQUENCE',
  ORDENACAO: 'SEQUENCE',
  ASSOCIACAO: 'PAIR_MATCH',
  ASSOCIAR: 'PAIR_MATCH',
  PARES: 'PAIR_MATCH',
  MULTIPLA_ESCOLHA: 'RISK_SPOTS',
  PONTOS_CRITICOS: 'RISK_SPOTS',
  RAIO_X: 'RISK_SPOTS',
  CADEADO: 'LOCK_CODE',
  CODIGO: 'LOCK_CODE',
  COMBINACAO: 'LOCK_CODE',
};

/** Normaliza o texto para comparação determinística (sem acento/caixa/espaços extras). */
export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/** Normaliza o tipo do puzzle (aceita valores legados). */
export function normalizeTipo(tipo) {
  const key = String(tipo ?? '').trim().toUpperCase();
  if (PUZZLE_TIPOS.includes(key)) return key;
  return LEGACY_TIPOS[key] || 'SEQUENCE';
}

/** Converte arrays ou texto multilinha em lista de strings limpas. */
export function toTextArray(value) {
  if (Array.isArray(value)) return value.map((v) => String(v ?? '').trim()).filter(Boolean);
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((v) => v.trim())
      .filter(Boolean);
  }
  if (value && typeof value === 'object') {
    // aceita { texto } / { text }
    const t = value.texto ?? value.text;
    return t ? [String(t).trim()] : [];
  }
  return [];
}

/** Normaliza a lista de pares risco→controle. */
function toPairs(value) {
  if (Array.isArray(value)) {
    return value
      .map((p) => ({
        risco: String(p?.risco ?? p?.risk ?? '').trim(),
        controle: String(p?.controle ?? p?.control ?? '').trim(),
      }))
      .filter((p) => p.risco && p.controle);
  }
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [risco, ...rest] = line.split(/;|\|/);
        return { risco: (risco || '').trim(), controle: rest.join(';').trim() };
      })
      .filter((p) => p.risco && p.controle);
  }
  return [];
}

/**
 * Normaliza (de forma tolerante) a configuração de um puzzle.
 * NÃO lança exceção — use `validatePuzzleOrThrow` para validar no cadastro.
 */
export function normalizePuzzle(raw = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const tipo = normalizeTipo(src.tipo);
  const pistas = toTextArray(src.pistas);
  const imagem = String(src.imagem ?? src.image ?? '').trim() || null;

  if (tipo === 'LOCK_CODE') {
    const code = String((toTextArray(src.gabarito)[0] ?? src.codigo ?? src.code ?? '')).replace(/\D/g, '');
    return { tipo, pistas, itens: [], gabarito: code ? [code] : [], pares: [], imagem };
  }

  if (tipo === 'PAIR_MATCH') {
    const pares = toPairs(src.pares);
    return { tipo, pistas, itens: pares.map((p) => p.risco), gabarito: [], pares, imagem };
  }

  // SEQUENCE e RISK_SPOTS usam itens + gabarito.
  return {
    tipo,
    pistas,
    itens: toTextArray(src.itens),
    gabarito: toTextArray(src.gabarito),
    pares: [],
    imagem: tipo === 'RISK_SPOTS' ? imagem : null,
  };
}

/** Valida a configuração de um puzzle; lança Error com `statusCode = 400`. */
export function validatePuzzleOrThrow(config) {
  const fail = (message) => {
    const err = new Error(message);
    err.statusCode = 400;
    throw err;
  };

  switch (config.tipo) {
    case 'SEQUENCE': {
      if (config.itens.length < 2) fail('Cadastre pelo menos 2 etapas para o puzzle de sequência.');
      if (config.gabarito.length !== config.itens.length) {
        fail('A ordem correta deve conter exatamente os mesmos passos listados.');
      }
      const itens = config.itens.map(normalizeText).sort().join('|');
      const gabarito = config.gabarito.map(normalizeText).sort().join('|');
      if (itens !== gabarito) {
        fail('A ordem correta deve conter exatamente os mesmos passos listados (sem itens extras).');
      }
      break;
    }
    case 'LOCK_CODE': {
      const code = config.gabarito[0] || '';
      if (!/^\d{3,8}$/.test(code)) fail('O código do cadeado deve ter de 3 a 8 dígitos numéricos.');
      if (config.pistas.length === 0) fail('Adicione ao menos 1 pista para o cadeado.');
      break;
    }
    case 'RISK_SPOTS': {
      if (config.itens.length < 2) fail('Cadastre pelo menos 2 pontos críticos para o raio-x.');
      if (config.gabarito.length < 1) fail('Selecione ao menos 1 ponto crítico correto.');
      const valid = new Set(config.itens.map(normalizeText));
      const missing = config.gabarito.filter((g) => !valid.has(normalizeText(g)));
      if (missing.length) {
        fail(`Os pontos críticos corretos devem estar na lista de opções: ${missing.join(', ')}.`);
      }
      if (config.gabarito.length >= config.itens.length) {
        fail('Inclua ao menos 1 ponto crítico distrator (nem todas as opções podem ser corretas).');
      }
      break;
    }
    case 'PAIR_MATCH': {
      if (config.pares.length < 2) fail('Cadastre pelo menos 2 pares risco;controle para o pareamento.');
      break;
    }
    default:
      fail('Modo de puzzle inválido.');
  }
}

/** PRNG determinístico (mulberry32) para embaralhar de forma estável por desafio. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Embaralha uma lista com semente estável (mesmo resultado a cada carga). */
export function shuffleSeeded(items, seed) {
  const out = [...items];
  const rand = mulberry32(Number(seed) || 1);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Embaralha para exibição evitando que o resultado coincida com a resposta
 * correta (evita vazar o gabarito quando o ADM cadastrou na ordem certa).
 */
function shuffledForDisplay(items, seed, avoidOrder = null) {
  const out = shuffleSeeded(items, seed);
  if (avoidOrder && out.length > 2) {
    const shown = out.map(normalizeText).join('|');
    const wanted = avoidOrder.map(normalizeText).join('|');
    if (shown === wanted) out.push(out.shift());
  }
  return out;
}

/**
 * Versão PÚBLICA do puzzle (SEM gabarito) para o celular e o telão em IN_ROUND.
 * Para SEQUENCE/RISK_SPOTS os itens são embaralhados; para PAIR_MATCH as colunas
 * são embaralhadas de forma independente — o pareamento correto nunca é exposto.
 */
export function toPublicPuzzle(config, activityId) {
  const base = { tipo: config.tipo, pistas: config.pistas, imagem: config.imagem };
  const seed = Number(activityId) || 1;

  switch (config.tipo) {
    case 'SEQUENCE':
      return { ...base, itens: shuffledForDisplay(config.itens, seed, config.gabarito) };
    case 'RISK_SPOTS':
      return { ...base, itens: shuffleSeeded(config.itens, seed) };
    case 'LOCK_CODE':
      return { ...base, tamanho: (config.gabarito[0] || '').length };
    case 'PAIR_MATCH':
      return {
        ...base,
        riscos: shuffleSeeded(config.pares.map((p) => p.risco), seed + 1),
        controles: shuffleSeeded(config.pares.map((p) => p.controle), seed + 2),
      };
    default:
      return base;
  }
}

/** Descrição da solução correta (para a Revisão do VAR). */
export function describeAnswer(config) {
  switch (config.tipo) {
    case 'SEQUENCE':
      return { tipo: 'SEQUENCE', ordem: config.gabarito };
    case 'RISK_SPOTS':
      return { tipo: 'RISK_SPOTS', selecionados: config.gabarito };
    case 'LOCK_CODE':
      return { tipo: 'LOCK_CODE', codigo: config.gabarito[0] || '' };
    case 'PAIR_MATCH':
      return { tipo: 'PAIR_MATCH', pares: config.pares };
    default:
      return { tipo: config.tipo };
  }
}

/** Converte a solução recebida em um mapa normalizado risco→controle. */
function buildPairMap(solution) {
  const src = solution?.respostas ?? solution?.pares ?? solution;
  const map = {};
  if (Array.isArray(src)) {
    for (const item of src) {
      const risco = normalizeText(item?.risco ?? item?.risk);
      const controle = normalizeText(item?.controle ?? item?.control);
      if (risco) map[risco] = controle;
    }
    return map;
  }
  if (src && typeof src === 'object') {
    for (const [risco, controle] of Object.entries(src)) {
      const key = normalizeText(risco);
      if (key) map[key] = normalizeText(controle);
    }
  }
  return map;
}

/**
 * Avalia de forma objetiva e determinística a solução enviada pelo participante.
 * @returns {boolean} true quando a solução corresponde exatamente ao gabarito.
 */
export function evaluatePuzzle(config, solution) {
  if (!config || !solution || typeof solution !== 'object') return false;

  switch (config.tipo) {
    case 'SEQUENCE': {
      const submitted = toTextArray(solution.ordem ?? solution.sequence);
      const expected = config.gabarito;
      if (expected.length === 0 || submitted.length !== expected.length) return false;
      return submitted.every((item, i) => normalizeText(item) === normalizeText(expected[i]));
    }
    case 'RISK_SPOTS': {
      const submitted = toTextArray(solution.selecionados ?? solution.spots ?? solution.itens);
      const expected = config.gabarito;
      if (expected.length === 0 || submitted.length !== expected.length) return false;
      const a = submitted.map(normalizeText).sort().join('|');
      const b = expected.map(normalizeText).sort().join('|');
      return a === b;
    }
    case 'LOCK_CODE': {
      const code = String(solution.codigo ?? solution.code ?? '').replace(/\D/g, '');
      const expected = config.gabarito[0] || '';
      return Boolean(expected) && code === expected;
    }
    case 'PAIR_MATCH': {
      if (config.pares.length === 0) return false;
      const map = buildPairMap(solution);
      return config.pares.every((p) => {
        const given = map[normalizeText(p.risco)];
        return given !== undefined && given === normalizeText(p.controle);
      });
    }
    default:
      return false;
  }
}
