/**
 * Seed de conteúdo do evento — "Liga dos Campeões da Prevenção".
 *
 * Popula a tabela `activities` com as 20 perguntas da roleta + 1 desempate.
 *
 * Uso:  npm run db:seed
 *
 * Idempotente: usa `slug` fixo por desafio e faz UPSERT do conteúdo (não mexe
 * na ordem já ajustada pelo ADM). Reexecutar apenas atualiza os textos/gabaritos
 * e nunca duplica desafios.
 */
import dotenv from 'dotenv';
import pool, { query } from '../server/config/db.js';
import { normalizePuzzle, validatePuzzleOrThrow } from '../server/services/puzzle.js';

dotenv.config();

// ---------------------------------------------------------------- Constantes
const CATEGORY_BY_TYPE = {
  PADRAO: 'pergunta_padrao',
  REGRA_OURO: 'golden_rules',
  PUZZLE_RAC: 'rac_puzzle',
};

const DEFAULT_POINTS = { PADRAO: 10, REGRA_OURO: 10, PUZZLE_RAC: 10 };

const OPTION_KEYS = {
  PADRAO: ['A', 'B', 'C', 'D'],
  REGRA_OURO: ['A', 'B', 'C', 'D', 'E'],
};

// ---------------------------------------------------------------- Builders
/** Pergunta Padrão: 4 textos + índice (0-based) da correta. */
function padrao(slug, titulo, enunciado, explicacaoVar, textos, corretaIdx) {
  const opcoes = OPTION_KEYS.PADRAO.map((chave, i) => ({
    chave,
    texto: String(textos[i] ?? '').trim(),
    correta: i === corretaIdx,
    cartao: null,
  }));
  return { slug, activityType: 'PADRAO', titulo, enunciado, explicacaoVar, opcoes };
}

/** Regra de Ouro: 5 itens { texto, correta?, cartao?: 'AMARELO'|'VERMELHO' }. */
function regraOuro(slug, titulo, enunciado, explicacaoVar, itens) {
  const opcoes = OPTION_KEYS.REGRA_OURO.map((chave, i) => ({
    chave,
    texto: String(itens[i]?.texto ?? '').trim(),
    correta: Boolean(itens[i]?.correta),
    cartao: itens[i]?.cartao ?? null,
  }));
  return { slug, activityType: 'REGRA_OURO', titulo, enunciado, explicacaoVar, opcoes };
}

/** Puzzle de RAC: `config` no formato aceito por `server/services/puzzle.js`. */
function puzzleRac(slug, racCodigo, titulo, enunciado, explicacaoVar, config) {
  return { slug, activityType: 'PUZZLE_RAC', racCodigo, titulo, enunciado, explicacaoVar, opcoes: config };
}

// ===========================================================================
// CONTEÚDO — 20 perguntas da roleta (14 de múltipla escolha + 6 dinâmicas)
// + 1 de desempate. Revisar com o SMS antes do evento.
// ===========================================================================
const tema = (t, item) => ({ ...item, tema: t });
const par = (risco, controle) => ({ risco, controle });

const PERGUNTAS = [
  // ---------------------------------------------------------------- RAC
  tema('RAC', padrao('quiz-rac-01', 'RAC 01 · Trabalhos em Altura',
    'Pelas Regras de Ouro da Vale, a partir de qual altura são obrigatórios treinamento, autorização e cinto fixado em ponto de ancoragem?',
    'Na Vale, trabalho em altura começa em 1,8 m. A NR 35 considera acima de 2,0 m: vale sempre a regra mais rigorosa.',
    ['1,0 metro', '1,8 metro', '3,0 metros', '5,0 metros'], 1)),
  tema('RAC', padrao('quiz-rac-04', 'RAC 04 · Zero Energia',
    'Você vai fazer manutenção em um equipamento. Quando é seguro começar?',
    'Só depois que todas as fontes de energia forem bloqueadas, identificadas e testadas com zero energia.',
    ['Quando o botão de parada for acionado', 'Quando o operador avisar que desligou', 'Após bloquear, identificar e testar zero energia', 'Quando a máquina parar de se mover'], 2)),
  tema('RAC', padrao('quiz-rac-05', 'RAC 05 · Içamento de Carga',
    'Durante um içamento, onde você pode se posicionar?',
    'Nunca fique sob carga suspensa nem dentro da área isolada.',
    ['Sob a carga, para guiar com as mãos', 'Fora da área isolada, longe da projeção da carga', 'Logo abaixo, se estiver de capacete', 'Dentro do isolamento, se for rápido'], 1)),
  tema('RAC', padrao('quiz-rac-06', 'RAC 06 · Espaço Confinado',
    'Qual situação é PROIBIDA em um espaço confinado?',
    'Nunca trabalhe sozinho em espaço confinado, nem sem treinamento, autorização, permissão de entrada e EPI.',
    ['Medir os gases antes de entrar', 'Ter um vigia na entrada', 'Trabalhar sozinho, sem vigia', 'Emitir a permissão de entrada'], 2)),

  // ---------------------------------------------------------------- Regras de Ouro
  tema('OURO', regraOuro('quiz-ouro-01', 'Regra de Ouro · Celular',
    'Você está descendo uma escada na área operacional e o celular toca. O que fazer?',
    'Nunca use celular em áreas operacionais não autorizadas, em escadas ou atravessando ruas.', [
      { texto: 'Pedir a um colega para segurar o celular enquanto desce' },
      { texto: 'Atender descendo devagar', cartao: 'AMARELO' },
      { texto: 'Deixar tocar e retornar depois, em local seguro e autorizado', correta: true },
      { texto: 'Digitar a resposta descendo os degraus', cartao: 'VERMELHO' },
      { texto: 'Colocar no viva-voz e continuar descendo' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-02', 'Regra de Ouro · Ferramentas',
    'A ferramenta certa não está disponível e o serviço está atrasado. Qual é a atitude correta?',
    'Nunca use ferramentas, máquinas ou equipamentos improvisados ou defeituosos.', [
      { texto: 'Usar uma ferramenta parecida só desta vez', cartao: 'AMARELO' },
      { texto: 'Parar e solicitar a ferramenta adequada', correta: true },
      { texto: 'Fabricar uma extensão improvisada e seguir', cartao: 'VERMELHO' },
      { texto: 'Fazer o serviço sem avisar ninguém' },
      { texto: 'Pegar emprestada uma ferramenta com defeito' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-03', 'Regra de Ouro · Aptidão',
    'Um colega chega para o turno com sinais de embriaguez. O que você faz?',
    'Nunca se trabalha sob influência de álcool ou drogas. Cuidar do colega é avisar a liderança.', [
      { texto: 'Oferecer um café e liberar para o serviço' },
      { texto: 'Deixar o colega só em tarefas leves', cartao: 'AMARELO' },
      { texto: 'Encobrir para evitar punição', cartao: 'VERMELHO' },
      { texto: 'Esperar para ver se melhora até o almoço' },
      { texto: 'Avisar a liderança antes que qualquer atividade comece', correta: true },
    ])),

  // ---------------------------------------------------------------- NR
  tema('NR', padrao('quiz-nr-06', 'NR 6 · EPI',
    'De acordo com a NR 6, de quem é a obrigação de fornecer o EPI gratuitamente?',
    'A empresa fornece gratuitamente o EPI adequado; o trabalhador usa, guarda e conserva.',
    ['Do trabalhador', 'Do sindicato', 'Da empresa (organização)', 'Do governo'], 2)),
  tema('NR', padrao('quiz-nr-10', 'NR · Eletricidade',
    'Qual Norma Regulamentadora trata de segurança em instalações e serviços em eletricidade?',
    'A NR 10 é a norma de eletricidade. NR 12: máquinas. NR 33: espaço confinado. NR 35: altura.',
    ['NR 12', 'NR 10', 'NR 33', 'NR 35'], 1)),
  tema('NR', padrao('quiz-nr-05', 'NR 5 · CIPA',
    'Qual é o principal objetivo da CIPA?',
    'A CIPA atua na prevenção de acidentes e doenças relacionadas ao trabalho.',
    ['Prevenir acidentes e doenças do trabalho', 'Organizar festas da empresa', 'Controlar o ponto', 'Aprovar férias'], 0)),

  // ---------------------------------------------------------------- Engenharia
  tema('ENGENHARIA', padrao('quiz-eng-hierarquia', 'Engenharia · Hierarquia de controle',
    'Qual medida de controle de risco é a MAIS eficaz?',
    'Eliminar o perigo vem em primeiro lugar. Depois: substituição, engenharia, medidas administrativas e, por último, EPI.',
    ['Usar EPI', 'Colocar uma placa de aviso', 'Eliminar o perigo', 'Fazer um treinamento'], 2)),
  tema('ENGENHARIA', padrao('quiz-eng-fogo', 'Engenharia · Incêndio',
    'Qual extintor NÃO deve ser usado em equipamento elétrico energizado?',
    'Água conduz eletricidade. Em equipamento energizado, use CO2 ou pó químico.',
    ['CO2', 'Pó químico BC', 'Pó químico ABC', 'Água pressurizada'], 3)),

  // ---------------------------------------------------------------- Omega Service
  tema('OMEGA', padrao('quiz-omega-origem', 'Omega Service · Nossa história',
    'Em que cidade e ano a Omega Service foi fundada?',
    'A Omega Service foi fundada em Parauapebas (PA), em 2004.',
    ['Marabá, 2008', 'Parauapebas, 2004', 'São Luís, 2010', 'Belém, 1999'], 1)),
  tema('OMEGA', padrao('quiz-omega-valores', 'Omega Service · Nossos valores',
    'Qual destes é um dos valores da Omega Service?',
    'Segurança e Respeito à Vida: garantir que a segurança das pessoas seja sempre a prioridade.',
    ['Lucro acima de tudo', 'Velocidade antes de qualidade', 'Segurança e Respeito à Vida', 'Competição interna'], 2)),

  // ---------------------------------------------------------------- Dinâmicas
  tema('DINAMICA', puzzleRac('quiz-din-racs', null, 'Ligue a RAC ao tema',
    'Ligue cada RAC ao assunto que ela trata.',
    'RAC 01: altura. RAC 02: veículos leves. RAC 04: bloqueio. RAC 06: espaço confinado.',
    { tipo: 'PAIR_MATCH', pares: [
      par('RAC 01', 'Trabalhos em altura'), par('RAC 02', 'Veículos automotores leves'),
      par('RAC 04', 'Bloqueio e zero energia'), par('RAC 06', 'Espaço confinado')] })),
  tema('DINAMICA', puzzleRac('quiz-din-nrs', null, 'Ligue a NR ao assunto',
    'Cada norma no seu lugar.',
    'NR 6: EPI. NR 10: eletricidade. NR 33: espaço confinado. NR 35: altura.',
    { tipo: 'PAIR_MATCH', pares: [
      par('NR 6', 'Equipamento de proteção individual'), par('NR 10', 'Eletricidade'),
      par('NR 33', 'Espaços confinados'), par('NR 35', 'Trabalho em altura')] })),
  tema('DINAMICA', puzzleRac('quiz-din-loto', 'RAC_04', 'Coloque o bloqueio em ordem',
    'Toque nas etapas na ordem correta, antes e durante uma manutenção.',
    'Desligar, bloquear, identificar, testar zero energia e só então intervir.',
    { tipo: 'SEQUENCE',
      itens: ['Desligar o equipamento', 'Aplicar o cadeado pessoal', 'Identificar com a etiqueta', 'Testar zero energia', 'Iniciar a manutenção'],
      gabarito: ['Desligar o equipamento', 'Aplicar o cadeado pessoal', 'Identificar com a etiqueta', 'Testar zero energia', 'Iniciar a manutenção'] })),
  tema('DINAMICA', puzzleRac('quiz-din-desvios', 'RAC_01', 'Caça ao desvio: altura',
    'Marque SOMENTE o que está errado.',
    'Cinto sem conexão, escada improvisada e área sem isolamento são desvios críticos.',
    { tipo: 'RISK_SPOTS',
      itens: ['Cinto sem estar conectado à ancoragem', 'Escada improvisada com tambor', 'Área abaixo sem isolamento', 'APR assinada pela equipe', 'Cinto inspecionado antes do uso', 'Capacete com jugular'],
      gabarito: ['Cinto sem estar conectado à ancoragem', 'Escada improvisada com tambor', 'Área abaixo sem isolamento'] })),
  tema('DINAMICA', puzzleRac('quiz-din-cadeado', null, 'Abra o cadeado',
    'Cada pista é um número. Digite todos juntos, na ordem das pistas.',
    'NR 35 (altura), NR 10 (eletricidade) e NR 6 (EPI): 35106.',
    { tipo: 'LOCK_CODE', pistas: ['Número da NR de trabalho em altura', 'Número da NR de eletricidade', 'Número da NR de EPI'], gabarito: ['35106'] })),
  tema('DINAMICA', puzzleRac('quiz-din-ouro', null, 'Ligue a Regra de Ouro',
    'Ligue cada assunto ao que a Regra de Ouro exige.',
    'Cada Regra de Ouro tem uma barreira que não pode ser ignorada.',
    { tipo: 'PAIR_MATCH', pares: [
      par('Carga suspensa', 'Nunca ficar embaixo'), par('Área restrita', 'Só entrar com autorização'),
      par('Análise de risco', 'Conhecer os riscos antes de começar'), par('Veículos', 'Respeitar o plano de trânsito')] })),
];

// ---- A Final (desempate) -------------------------------------------------
const A_FINAL = tema('OURO', padrao('quiz-final', 'A FINAL · Desempate',
  'Quantas são as Regras de Ouro da Vale?',
  'São 10 Regras de Ouro.',
  ['7', '9', '10', '11'], 2));

const CONTENT = [...PERGUNTAS, A_FINAL];

/** Slugs dos desafios placeholder criados pelo schema base (sem opções). */
const LEGACY_PLACEHOLDER_SLUGS = ['regras-de-ouro', 'guarda-alta', 'puzzles-rac'];

/**
 * Remove os placeholders do schema base para deixar a playlist do evento limpa.
 * Só apaga linhas ainda sem conteúdo (`opcoes` vazio), preservando qualquer
 * desafio real que o ADM tenha criado com esses mesmos slugs.
 */
async function removePlaceholders() {
  const { rowCount } = await query(
    `DELETE FROM activities
      WHERE slug = ANY($1::text[])
        AND (opcoes IS NULL OR opcoes = '[]'::jsonb)`,
    [LEGACY_PLACEHOLDER_SLUGS]
  );
  if (rowCount) {
    console.log(`[Seed] Removido(s) ${rowCount} desafio(s) placeholder do schema base.`);
  }
}

// ===========================================================================
// Validação e carga
// ===========================================================================
function validate(item) {
  const errors = [];
  if (!item.titulo) errors.push('título ausente');
  if (!item.enunciado) errors.push('enunciado ausente');

  if (item.activityType === 'PUZZLE_RAC') {
    const config = normalizePuzzle(item.opcoes);
    validatePuzzleOrThrow(config); // lança em caso de gabarito inválido
    item.opcoes = config; // persiste a versão normalizada
  } else {
    const keys = OPTION_KEYS[item.activityType];
    if (item.opcoes.length !== keys.length) errors.push(`exige ${keys.length} alternativas`);
    if (item.opcoes.some((o) => !o.texto)) errors.push('alternativa sem texto');
    if (item.opcoes.filter((o) => o.correta).length !== 1) errors.push('deve ter exatamente 1 correta');
    if (item.activityType === 'REGRA_OURO') {
      if (item.opcoes.filter((o) => o.cartao === 'AMARELO').length > 1) errors.push('máx. 1 cartão amarelo');
      if (item.opcoes.filter((o) => o.cartao === 'VERMELHO').length > 1) errors.push('máx. 1 cartão vermelho');
    }
  }

  if (errors.length) throw new Error(`[${item.slug}] ${errors.join(', ')}`);
  return item;
}

async function upsert(item, ordem) {
  const pontos = DEFAULT_POINTS[item.activityType];
  const category = CATEGORY_BY_TYPE[item.activityType];
  const ehFinal = item.slug === A_FINAL.slug;

  const { rows } = await query(
    `INSERT INTO activities
       (slug, category, title, description, base_points, order_index,
        activity_type, rac_codigo, titulo, enunciado, pontos, opcoes, explicacao_var, ordem, eh_final, tema)
     VALUES ($1, $2, $3, $4, $5, $6,
             $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15, $16)
     ON CONFLICT (slug) DO UPDATE
       SET category       = EXCLUDED.category,
           title          = EXCLUDED.title,
           description    = EXCLUDED.description,
           base_points    = EXCLUDED.base_points,
           activity_type  = EXCLUDED.activity_type,
           rac_codigo     = EXCLUDED.rac_codigo,
           titulo         = EXCLUDED.titulo,
           enunciado      = EXCLUDED.enunciado,
           pontos         = EXCLUDED.pontos,
           opcoes         = EXCLUDED.opcoes,
           explicacao_var = EXCLUDED.explicacao_var,
           eh_final       = EXCLUDED.eh_final,
           tema           = EXCLUDED.tema
     RETURNING id, slug, activity_type, titulo`,
    [
      item.slug,
      category,
      item.titulo,
      item.enunciado,
      pontos,
      ordem,
      item.activityType,
      item.racCodigo ?? null,
      item.titulo,
      item.enunciado,
      pontos,
      JSON.stringify(item.opcoes),
      item.explicacaoVar ?? '',
      ordem,
      ehFinal,
      item.tema,
    ]
  );
  return rows[0];
}

async function main() {
  // No deploy (`--if-empty`) só carrega em banco sem perguntas, para não
  // sobrescrever o que o ADM editou.
  if (process.argv.includes('--if-empty')) {
    const { rows } = await query("SELECT 1 FROM activities WHERE opcoes <> '[]'::jsonb LIMIT 1");
    if (rows.length) {
      console.log('[Seed] Banco já tem perguntas; nada a fazer.');
      return;
    }
  }

  console.log('[Seed] Validando conteúdo...');
  CONTENT.forEach(validate);

  await removePlaceholders();
  const old = await query("DELETE FROM activities WHERE slug LIKE 'evt-%'");
  if (old.rowCount) console.log(`[Seed] Removida(s) ${old.rowCount} pergunta(s) da versão anterior.`);

  const counts = { PADRAO: 0, REGRA_OURO: 0, PUZZLE_RAC: 0 };

  for (let i = 0; i < CONTENT.length; i += 1) {
    const item = CONTENT[i];
    const ordem = i + 1;
    const row = await upsert(item, ordem);
    if (item.slug !== A_FINAL.slug) counts[item.activityType] += 1;
    console.log(`  [+] #${String(row.id).padStart(3)}  ordem ${String(ordem).padStart(2)}  ${item.activityType.padEnd(10)}  ${item.titulo}`);
  }

  console.log('\n[Seed] Concluído:');
  console.log(`  • Perguntas Padrão ..... ${counts.PADRAO}`);
  console.log(`  • Regras de Ouro ....... ${counts.REGRA_OURO}`);
  console.log(`  • Puzzles de RAC ....... ${counts.PUZZLE_RAC}`);
  console.log(`  • A Final .............. 1 (eh_final = TRUE)`);
  console.log(`  • Total ................ ${CONTENT.length} desafios`);
}

main()
  .then(() => pool.end())
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error('[Seed] Falha:', err.message);
    try {
      await pool.end();
    } catch {
      /* ignore */
    }
    process.exit(1);
  });
