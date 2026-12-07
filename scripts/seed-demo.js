/**
 * Seed de DEMONSTRAÇÃO — "Liga dos Campeões da Prevenção".
 *
 * Monta um cenário de evento COMPLETO para apresentação/teste:
 *   - 100 participantes fictícios (matrícula 10001..10100) distribuídos nos 12 clubes;
 *   - respostas simuladas nos 22 desafios da playlist (PADRAO / REGRA_OURO / PUZZLE_RAC);
 *   - pontuação, cartões amarelos/vermelhos e estatísticas coerentes com o motor real;
 *   - um empate proposital no topo para acionar a A Final (2 finalistas);
 *   - evento posicionado na fase PODIUM (cerimônia de premiação).
 *
 * Uso:  npm run db:demo
 *
 * ATENÇÃO: é destrutivo para o placar — apaga TODAS as `submissions` e zera a
 * pontuação/cartões dos participantes antes de simular. Use somente para
 * demonstração. Para voltar ao estado limpo, use "Resetar Partida (Pós-Ensaio)"
 * no ADM ou rode `npm run db:demo` novamente.
 *
 * Idempotente: pode ser reexecutado quantas vezes quiser (mesmo resultado, pois
 * o gerador pseudoaleatório tem semente fixa).
 */
import dotenv from 'dotenv';
import pool, { query } from '../server/config/db.js';
import { ensureTeamsSeeded } from '../server/routes/teams.js';
import { evaluatePuzzle, normalizePuzzle } from '../server/services/puzzle.js';

dotenv.config();

const TOTAL_PARTICIPANTES = 100;
const MATRICULA_BASE = 10001;
const SEED = 20261203; // semente fixa: mesma demonstração a cada execução

// ---------------------------------------------------------------- PRNG
/** PRNG determinístico (mulberry32) para uma demonstração reprodutível. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
/** Inteiro em [0, n). */
const randInt = (n) => Math.floor(rand() * n);
/** Escolhe um item aleatório. */
const pick = (arr) => arr[randInt(arr.length)];

// ---------------------------------------------------------------- Nomes fictícios
const NOMES = [
  'Ana', 'Bruno', 'Carla', 'Diego', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique',
  'Isabela', 'João', 'Karina', 'Lucas', 'Mariana', 'Nathan', 'Otávio', 'Paula',
  'Rafael', 'Sofia', 'Thiago', 'Vanessa', 'William', 'Yasmin', 'Caio', 'Larissa',
  'Murilo', 'Bianca', 'Rodrigo', 'Camila', 'Gustavo', 'Aline', 'Fábio', 'Jéssica',
  'Leandro', 'Natália', 'Pedro', 'Renata', 'Sérgio', 'Tatiane', 'Vitor', 'Cláudia',
  'Daniel', 'Elaine', 'Fernanda', 'Gabriel', 'Helena', 'Igor', 'Juliana', 'Kevin',
  'Lorenzo', 'Michele',
];

const SOBRENOMES_A = [
  'Silva', 'Souza', 'Oliveira', 'Santos', 'Pereira', 'Lima', 'Carvalho', 'Almeida',
  'Ferreira', 'Rodrigues', 'Gomes', 'Martins', 'Araújo', 'Barbosa', 'Ribeiro',
  'Rocha', 'Dias', 'Nunes', 'Mendes', 'Cardoso', 'Teixeira', 'Moreira', 'Ramos',
  'Fonseca', 'Batista', 'Campos', 'Pinto', 'Freitas',
];
const SOBRENOMES_B = [
  'Alves', 'Costa', 'Marques', 'Moraes', 'Prado', 'Luz', 'Paz', 'Melo', 'Andrade',
  'Neves', 'Machado', 'Vieira', 'Braga', 'Tavares', 'Sampaio', 'Rezende', 'Peixoto',
  'Bastos', 'Bezerra', 'Correia',
];

const SETORES = [
  'Operações - Pátio A',
  'Operações - Pátio B',
  'Operações - Sala de Controle',
  'Manutenção - Área 2',
  'Elétrica - Subestação',
  'Mecânica - Oficina Central',
  'Instrumentação - Campo',
  'Tubulação - Campo',
  'SMS - Segurança do Trabalho',
  'SMS - Brigada de Emergência',
  'Logística - Almoxarifado',
  'Qualidade - Laboratório',
  'Planejamento - PCM',
  'Utilidades - Caldeiras',
  'Civil - Estruturas',
];

/** Gera um nome fictício determinístico para o índice informado. */
function gerarNome(i) {
  return `${NOMES[i % NOMES.length]} ${SOBRENOMES_A[randInt(SOBRENOMES_A.length)]} ${SOBRENOMES_B[randInt(SOBRENOMES_B.length)]}`;
}

// ===========================================================================
// Passos
// ===========================================================================

/** Garante 100 participantes cadastrados (matrícula 10001..10100). */
async function garantirParticipantes() {
  const { rows } = await query('SELECT matricula FROM participants WHERE matricula = ANY($1::text[])', [
    Array.from({ length: TOTAL_PARTICIPANTES }, (_, i) => String(MATRICULA_BASE + i)),
  ]);
  const existentes = new Set(rows.map((r) => r.matricula));

  const faltantes = [];
  for (let i = 0; i < TOTAL_PARTICIPANTES; i += 1) {
    const matricula = String(MATRICULA_BASE + i);
    if (!existentes.has(matricula)) {
      faltantes.push({ matricula, nome: gerarNome(i), setor: SETORES[i % SETORES.length] });
    }
  }

  if (faltantes.length) {
    await query(
      `INSERT INTO participants (matricula, display_name, sector)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[])
       ON CONFLICT (matricula) DO NOTHING`,
      [faltantes.map((p) => p.matricula), faltantes.map((p) => p.nome), faltantes.map((p) => p.setor)]
    );
  }

  // Lista final (ordenada por matrícula) com os 100 participantes do evento.
  const { rows: todos } = await query(
    `SELECT id, matricula, display_name, sector
       FROM participants
      WHERE matricula = ANY($1::text[])
      ORDER BY matricula ASC`,
    [Array.from({ length: TOTAL_PARTICIPANTES }, (_, i) => String(MATRICULA_BASE + i))]
  );
  return todos;
}

/** Sorteia uma solução para um puzzle (correta ou incorreta). */
function solucaoPuzzle(config, correto) {
  switch (config.tipo) {
    case 'SEQUENCE': {
      const ordem = [...config.gabarito];
      if (!correto && ordem.length > 1) {
        const j = randInt(ordem.length - 1);
        [ordem[j], ordem[j + 1]] = [ordem[j + 1], ordem[j]];
      }
      return { ordem };
    }
    case 'RISK_SPOTS': {
      const selecionados = [...config.gabarito];
      if (!correto) {
        const distratores = config.itens.filter((i) => !config.gabarito.includes(i));
        if (selecionados.length > 1 && rand() < 0.5) selecionados.pop();
        else if (distratores.length) selecionados.push(pick(distratores));
      }
      return { selecionados };
    }
    case 'LOCK_CODE': {
      const codigo = config.gabarito[0] || '';
      if (correto) return { codigo };
      const digitos = codigo.split('');
      const j = randInt(digitos.length);
      digitos[j] = String((Number(digitos[j]) + 1 + randInt(8)) % 10);
      return { codigo: digitos.join('') };
    }
    case 'PAIR_MATCH': {
      const pares = config.pares.map((p) => ({ ...p }));
      if (!correto && pares.length > 1) {
        const j = randInt(pares.length - 1);
        const tmp = pares[j].controle;
        pares[j].controle = pares[j + 1].controle;
        pares[j + 1].controle = tmp;
      }
      return { pares };
    }
    default:
      return {};
  }
}

/**
 * Simula o evento inteiro em memória.
 * @returns {{ resultados: Array, submissions: Array }}
 */
function simular(participantes, atividades, times) {
  const submissions = [];
  const resultados = [];

  participantes.forEach((p, idx) => {
    const timeId = times[randInt(times.length)].id;
    const habilidade = 0.4 + rand() * 0.45; // 0.40 .. 0.85
    const probResposta = 0.85 + rand() * 0.15; // 0.85 .. 1.0
    let pontos = 0;
    let amarelos = 0;
    let vermelhos = 0;
    const minhas = [];

    for (const atv of atividades) {
      if (rand() > probResposta) continue; // às vezes o participante não responde

      const dificuldade = atv.activity_type === 'PUZZLE_RAC' ? 0.8 : 1;
      const acertou = rand() < habilidade * dificuldade;
      let payload;
      let isCorrect = false;
      let pontosDelta = 0;
      let cartao = null;

      if (atv.activity_type === 'PUZZLE_RAC') {
        const config = normalizePuzzle(atv.opcoes);
        const solution = solucaoPuzzle(config, acertou);
        // Confere com o motor real para garantir consistência.
        isCorrect = evaluatePuzzle(config, solution) && acertou;
        pontosDelta = isCorrect ? atv.pontos : 0;
        payload = { solution, cartao: null };
      } else {
        const opcoes = Array.isArray(atv.opcoes) ? atv.opcoes : [];
        const corretas = opcoes.filter((o) => o.correta);
        const erradas = opcoes.filter((o) => !o.correta);

        if (acertou && corretas.length) {
          const opt = corretas[0];
          isCorrect = true;
          pontosDelta = atv.pontos;
          payload = { optionKey: opt.chave, cartao: null };
        } else {
          // Escolhe uma alternativa errada (dando chance às de cartão).
          let opt = null;
          if (atv.activity_type === 'REGRA_OURO') {
            const amarelo = erradas.find((o) => o.cartao === 'AMARELO');
            const vermelho = erradas.find((o) => o.cartao === 'VERMELHO');
            const r = rand();
            if (amarelo && r < 0.35) opt = amarelo;
            else if (vermelho && r < 0.45) opt = vermelho;
          }
          if (!opt) opt = erradas.length ? pick(erradas) : null;

          if (opt) {
            if (opt.cartao === 'AMARELO') {
              cartao = 'AMARELO';
              pontosDelta = -5;
            } else if (opt.cartao === 'VERMELHO') {
              cartao = 'VERMELHO';
              pontosDelta = -10;
            }
            payload = { optionKey: opt.chave, cartao };
          }
        }
      }

      if (!payload) continue;

      pontos += pontosDelta;
      if (cartao === 'AMARELO') amarelos += 1;
      if (cartao === 'VERMELHO') vermelhos += 1;

      minhas.push({
        activity_id: atv.id,
        participant_id: p.id,
        team_id: timeId,
        round: 1,
        payload,
        is_correct: isCorrect,
        points_awarded: pontosDelta,
        response_ms: 1500 + randInt(6500),
      });
    }

    resultados.push({
      id: p.id,
      matricula: p.matricula,
      nome: p.display_name,
      setor: p.sector,
      team_id: timeId,
      points: Math.max(0, pontos),
      yellow: amarelos,
      red: vermelhos,
      online: rand() < 0.6,
      joinedOffsetSeg: idx,
    });
    submissions.push(...minhas);
  });

  return { resultados, submissions };
}

/** Empate proposital no topo: iguala o 2º lugar à pontuação do 1º. */
function forcarEmpateNoTopo(resultados) {
  const ordenado = [...resultados].sort(
    (a, b) => b.points - a.points || a.yellow + a.red - (b.yellow + b.red)
  );
  if (ordenado.length < 2) return [];
  ordenado[1].points = ordenado[0].points; // empate exato → aciona a A Final
  return [ordenado[0].id, ordenado[1].id];
}

// ===========================================================================
// Persistência
// ===========================================================================

/** Insere as respostas em blocos (multi-row VALUES). */
async function gravarSubmissions(submissions) {
  const COLS = 8;
  const CHUNK = Math.floor(60000 / COLS);
  for (let i = 0; i < submissions.length; i += CHUNK) {
    const bloco = submissions.slice(i, i + CHUNK);
    const values = [];
    const params = [];
    bloco.forEach((s, idx) => {
      const base = idx * COLS;
      values.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}::jsonb, $${base + 6}, $${base + 7}, $${base + 8})`);
      params.push(
        s.activity_id,
        s.participant_id,
        s.team_id,
        s.round,
        JSON.stringify(s.payload),
        s.is_correct,
        s.points_awarded,
        s.response_ms
      );
    });
    await query(
      `INSERT INTO submissions
         (activity_id, participant_id, team_id, round, payload, is_correct, points_awarded, response_ms)
       VALUES ${values.join(', ')}
       ON CONFLICT (participant_id, activity_id) DO NOTHING`,
      params
    );
  }
}

/** Atualiza time, placar, cartões, presença e ordem de entrada dos participantes. */
async function gravarParticipantes(resultados) {
  await query(
    `UPDATE participants p
        SET team_id      = v.team_id,
            points       = v.points,
            yellow_cards = v.yellow,
            red_cards    = v.red,
            is_online    = v.online,
            joined_at    = NOW() - (v.offset_seg || ' seconds')::interval,
            last_seen_at = NOW()
       FROM (
         SELECT * FROM unnest($1::uuid[], $2::int[], $3::int[], $4::int[], $5::int[], $6::bool[], $7::int[])
           AS t(id, team_id, points, yellow, red, online, offset_seg)
       ) v
      WHERE p.id = v.id`,
    [
      resultados.map((r) => r.id),
      resultados.map((r) => r.team_id),
      resultados.map((r) => r.points),
      resultados.map((r) => r.yellow),
      resultados.map((r) => r.red),
      resultados.map((r) => r.online),
      resultados.map((r) => r.joinedOffsetSeg),
    ]
  );
}

// ===========================================================================
// Execução
// ===========================================================================

async function main() {
  console.log('[Demo] Preparando cenário de evento concluído...');

  await ensureTeamsSeeded();
  const { rows: times } = await query('SELECT id, name, sigla FROM teams WHERE is_active = TRUE ORDER BY id');
  if (times.length < 2) throw new Error('Times insuficientes. Inicie a aplicação uma vez para o seed dos clubes.');

  const participantes = await garantirParticipantes();
  const { rows: atividades } = await query(
    `SELECT id, activity_type, pontos, opcoes
       FROM activities
      WHERE is_active = TRUE AND eh_final = FALSE
      ORDER BY ordem ASC, id ASC`
  );
  if (!atividades.length) throw new Error('Playlist vazia. Rode `npm run db:seed` antes.');

  console.log(`[Demo] ${participantes.length} participantes · ${atividades.length} desafios · ${times.length} clubes.`);

  // Simula a partida inteira em memória.
  const { resultados, submissions } = simular(participantes, atividades, times);
  const finalistas = forcarEmpateNoTopo(resultados);

  // Zera o placar anterior e regrava o cenário.
  await query('DELETE FROM submissions');
  await gravarParticipantes(resultados);
  await gravarSubmissions(submissions);

  // Posiciona o evento na cerimônia de premiação.
  await query(
    `UPDATE game_state
        SET phase              = 'PODIUM',
            round              = 1,
            active_activity_id = NULL,
            is_paused          = FALSE,
            message            = 'Cerimônia de Premiação',
            finalist_ids       = $1::uuid[],
            updated_at         = NOW()
      WHERE id = 1`,
    [finalistas]
  );

  // Resumo no console.
  const top = [...resultados].sort((a, b) => b.points - a.points).slice(0, 5);
  const amarelos = resultados.reduce((s, r) => s + r.yellow, 0);
  const vermelhos = resultados.reduce((s, r) => s + r.red, 0);

  console.log('\n[Demo] Evento concluído:');
  console.log(`  • Participantes ........ ${resultados.length}`);
  console.log(`  • Respostas gravadas ... ${submissions.length}`);
  console.log(`  • Cartões .............. ${amarelos} amarelo(s) · ${vermelhos} vermelho(s)`);
  console.log('  • Top 5:');
  top.forEach((r, i) => {
    const clube = times.find((t) => t.id === r.team_id);
    console.log(
      `      ${i + 1}) ${String(r.points).padStart(3)} pts  ${r.nome} (${r.matricula}) — ${clube?.sigla ?? '-'}`
    );
  });
  console.log(`  • Empate no topo ....... 2 finalistas (A Final)`);
  console.log(`  • Fase ................. PODIUM`);
}

main()
  .then(() => pool.end())
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error('[Demo] Falha:', err?.stack || err?.message || JSON.stringify(err) || err);
    if (err && typeof err === 'object' && !err.stack) console.error(err);
    try {
      await pool.end();
    } catch {
      /* ignore */
    }
    process.exit(1);
  });
