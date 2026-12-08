/**
 * Seed de conteúdo do evento — "Liga dos Campeões da Prevenção".
 *
 * Popula a tabela `activities` com as 45 perguntas da roleta + 1 desempate.
 *
 * Uso:  npm run db:seed
 *
 * Idempotente: usa `slug` fixo por desafio e faz UPSERT do conteúdo (não mexe
 * na ordem já ajustada pelo ADM). Reexecutar apenas atualiza os textos/gabaritos
 * e nunca duplica desafios.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
// CONTEÚDO — 45 perguntas da roleta (37 de múltipla escolha + 8 dinâmicas)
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

  // ---------------------------------------------------------------- RACs 02, 03 e 07 a 11
  tema('RAC', padrao('quiz-rac-02', 'RAC 02 · Veículos Leves',
    'Você vai sair com um veículo leve da empresa. Quem precisa usar o cinto de segurança?',
    'Cinto para todos os ocupantes, em qualquer trajeto. Dirigir exige treinamento e autorização.',
    ['Somente o motorista', 'Todos os ocupantes, inclusive no banco de trás', 'Apenas quem vai na frente', 'Só quem for pegar rodovia'], 1)),
  tema('RAC', padrao('quiz-rac-03', 'RAC 03 · Equipamentos Móveis',
    'Você precisa se aproximar de um equipamento móvel em operação. O que fazer antes?',
    'Só se aproxime depois do contato com o operador, com o equipamento parado e a aproximação liberada.',
    ['Passar rápido por trás dele', 'Acenar e continuar andando', 'Contatar o operador e aguardar o equipamento parar e liberar', 'Seguir pelo ponto cego para não atrapalhar'], 2)),
  tema('RAC', padrao('quiz-rac-07', 'RAC 07 · Proteção de Máquinas',
    'A proteção de uma correia transportadora atrapalha a limpeza. Qual é a atitude correta?',
    'A proteção só sai com a máquina parada e bloqueada, e volta antes de religar.',
    ['Parar, bloquear, testar zero energia e recolocar a proteção ao final', 'Retirar a proteção e limpar com a correia andando', 'Enfiar a mão pela lateral da proteção', 'Retirar a proteção e deixá-la fora para a próxima limpeza'], 0)),
  tema('RAC', padrao('quiz-rac-08', 'RAC 08 · Estabilidade de Solo',
    'Você vê trincas e pequenas pedras caindo do talude ao lado do serviço. O que fazer?',
    'Trincas e queda de material são sinais de instabilidade: saia, isole e comunique.',
    ['Continuar e olhar de vez em quando', 'Sair da área, isolar e avisar a liderança', 'Jogar água para firmar o solo', 'Terminar rápido antes que piore'], 1)),
  tema('RAC', padrao('quiz-rac-09', 'RAC 09 · Explosivos',
    'Soou o aviso de detonação e sua frente de serviço está no isolamento. O que fazer?',
    'Respeite o isolamento e só retorne depois da liberação oficial da área.',
    ['Esperar dentro do veículo no mesmo lugar', 'Terminar a tarefa, que falta pouco', 'Ficar perto para filmar a detonação', 'Parar, ir para o local seguro e só voltar após a liberação'], 3)),
  tema('RAC', padrao('quiz-rac-10', 'RAC 10 · Eletricidade',
    'Antes de intervir em um painel elétrico, qual é a condição segura?',
    'Sem o teste de ausência de tensão, o circuito deve ser tratado como energizado.',
    ['Disjuntor desligado, sem cadeado', 'Desenergizado, bloqueado, identificado e testado sem tensão', 'Apenas usar luva de raspa', 'Pedir ao colega para ninguém encostar'], 1)),
  tema('RAC', padrao('quiz-rac-11', 'RAC 11 · Metal Líquido',
    'Perto de metal líquido, qual destas situações é um perigo gravíssimo?',
    'Água em contato com metal líquido vira vapor de uma vez e pode causar explosão com projeção de metal.',
    ['Ferramentas ou recipientes úmidos', 'Usar protetor facial', 'Manter a rota de fuga livre', 'Ficar atrás da barreira de proteção'], 0)),

  // ---------------------------------------------------------------- Matriz de treinamento das RACs
  tema('RAC', padrao('quiz-trein-rac01', 'Treinamento · Altura',
    'De quanto em quanto tempo é a reciclagem de Trabalhos em Altura (RAC 01)?',
    'A cada 2 anos e sempre que ocorrerem as situações específicas previstas. Reciclagem de 8h.',
    ['1 ano', '2 anos', '3 anos', '5 anos'], 1)),
  tema('RAC', padrao('quiz-trein-rac02', 'Treinamento · Direção Preventiva',
    'De quanto em quanto tempo o condutor habitual recicla a Direção Preventiva (RAC 02)?',
    'Condutor habitual: a cada 5 anos (4h teóricas + 4h práticas). Condutor não habitual: curso online todo ano.',
    ['1 ano', '2 anos', '3 anos', '5 anos'], 3)),
  tema('RAC', padrao('quiz-trein-rac030405', 'Treinamento · RAC 03, 04 e 05',
    'Equipamentos Móveis, Bloqueio e Içamento de Carga têm o mesmo prazo de reciclagem. Qual é?',
    'RAC 03, 04 e 05: reciclagem de 4h a cada 3 anos.',
    ['3 anos', '1 ano', '5 anos', 'Não precisam reciclar'], 0)),
  tema('RAC', padrao('quiz-trein-rac06', 'Treinamento · Espaço Confinado',
    'De quanto em quanto tempo vigias e empregados autorizados reciclam Espaço Confinado (RAC 06)?',
    'RAC 06 (NR 33): reciclagem de 8h todo ano.',
    ['5 anos', '3 anos', '2 anos', '1 ano'], 3)),
  tema('RAC', padrao('quiz-trein-rac09', 'Treinamento · Explosivos',
    'De quanto em quanto tempo é a reciclagem de Prevenção de Riscos em Explosivos (RAC 09)?',
    'RAC 09: reciclagem de 4h a cada 5 anos.',
    ['1 ano', '2 anos', '5 anos', '10 anos'], 2)),
  tema('RAC', padrao('quiz-trein-sep', 'Treinamento · SEP',
    'Qual é a carga horária do curso de Segurança no Sistema Elétrico de Potência (SEP), da RAC 10?',
    'SEP: 40h de formação, com reciclagem de 8h a cada 2 anos.',
    ['8 horas', '20 horas', '40 horas', '80 horas'], 2)),
  tema('RAC', padrao('quiz-trein-nr', 'Treinamento · RAC e NR',
    'Qual Norma Regulamentadora está ligada à RAC 06?',
    'RAC 01: NR 35. RAC 06: NR 33. RAC 10: NR 10.',
    ['NR 33', 'NR 35', 'NR 10', 'NR 12'], 0)),

  // ---------------------------------------------------------------- Demais Regras de Ouro
  tema('OURO', regraOuro('quiz-ouro-altura', 'Regra de Ouro · Altura',
    'Há uma lâmpada para trocar a 2,5 m e você não é autorizado para trabalho em altura. O que fazer?',
    'Nunca trabalhe em altura (a partir de 1,8 m) sem treinamento, autorização e cinto fixado em ancoragem apropriada.', [
      { texto: 'Subir rápido numa escada, só desta vez', cartao: 'AMARELO' },
      { texto: 'Não executar e acionar quem é treinado e autorizado', correta: true },
      { texto: 'Subir em tambores empilhados', cartao: 'VERMELHO' },
      { texto: 'Pedir a um colega que também não é autorizado' },
      { texto: 'Subir sem cinto porque o serviço é curto' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-veiculos', 'Regra de Ouro · Veículos',
    'Um colega pede para você manobrar uma empilhadeira que você não é autorizado a operar. E agora?',
    'Nunca opere veículos e equipamentos móveis sem treinamento, autorização e dispositivos de segurança. Respeite o plano de trânsito.', [
      { texto: 'Manobrar devagar, só alguns metros', cartao: 'AMARELO' },
      { texto: 'Operar, porque você já viu como se faz', cartao: 'VERMELHO' },
      { texto: 'Operar sem cinto para descer mais rápido' },
      { texto: 'Recusar e chamar o operador autorizado', correta: true },
      { texto: 'Operar com o colega orientando ao lado' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-bloqueio', 'Regra de Ouro · Zero Energia',
    'Um colega já colocou o cadeado dele no equipamento e você vai ajudar na manutenção. O que fazer?',
    'Só intervenha com todas as fontes bloqueadas, identificadas e testadas com zero energia. Cada pessoa usa o próprio bloqueio.', [
      { texto: 'Aplicar o seu próprio cadeado e conferir a zero energia', correta: true },
      { texto: 'Confiar no cadeado do colega', cartao: 'AMARELO' },
      { texto: 'Tirar o cadeado dele para colocar o seu', cartao: 'VERMELHO' },
      { texto: 'Ajudar apenas segurando as peças, sem cadeado' },
      { texto: 'Começar e colocar o cadeado depois' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-carga', 'Regra de Ouro · Carga Suspensa',
    'Sua ferramenta caiu dentro da área isolada de um içamento em andamento. O que você faz?',
    'Nunca se posicione em área isolada ou sob carga suspensa, nem opere equipamentos de movimentação não certificados.', [
      { texto: 'Passar rapidinho por baixo da carga', cartao: 'VERMELHO' },
      { texto: 'Entrar só pela borda do isolamento', cartao: 'AMARELO' },
      { texto: 'Pedir ao sinaleiro para buscar com a carga no alto' },
      { texto: 'Esperar a carga ser baixada e a área ser liberada', correta: true },
      { texto: 'Levantar a fita e puxar a ferramenta com um cabo' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-confinado', 'Regra de Ouro · Espaço Confinado',
    'O vigia precisa sair por alguns minutos bem quando você vai entrar no tanque. O que fazer?',
    'Nunca trabalhe sozinho em espaço confinado, nem sem treinamento, autorização, permissão de entrada e EPI.', [
      { texto: 'Entrar e dar notícias pelo rádio', cartao: 'AMARELO' },
      { texto: 'Não entrar enquanto não houver vigia na entrada', correta: true },
      { texto: 'Entrar sozinho e terminar rápido', cartao: 'VERMELHO' },
      { texto: 'Deixar a permissão na entrada no lugar do vigia' },
      { texto: 'Pedir a quem passar para olhar de vez em quando' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-restrita', 'Regra de Ouro · Área Restrita',
    'A porta da subestação está aberta e é o caminho mais curto até o seu posto. O que fazer?',
    'Nunca entre sem autorização em áreas de produção, de rejeitos, salas elétricas, subestações ou outra área restrita.', [
      { texto: 'Atravessar sem encostar em nada', cartao: 'AMARELO' },
      { texto: 'Atravessar mexendo no celular', cartao: 'VERMELHO' },
      { texto: 'Dar a volta e avisar que a porta está aberta', correta: true },
      { texto: 'Passar junto com um eletricista conhecido' },
      { texto: 'Entrar, fechar a porta por dentro e atravessar' },
    ])),
  tema('OURO', regraOuro('quiz-ouro-analise', 'Regra de Ouro · Análise de Risco',
    'A tarefa mudou no meio do turno e surgiu um risco que não está na análise. O que fazer?',
    'Nunca realize uma atividade sem conhecer os riscos e cumprir todas as medidas de controle exigidas.', [
      { texto: 'Continuar, porque a análise já foi assinada', cartao: 'AMARELO' },
      { texto: 'Parar, revisar a análise com a equipe e aplicar os controles', correta: true },
      { texto: 'Redobrar a atenção e seguir sem avisar ninguém', cartao: 'VERMELHO' },
      { texto: 'Anotar o risco para revisar no fim do dia' },
      { texto: 'Pedir a um colega que assine por todos' },
    ])),

  // ---------------------------------------------------------------- Omega Service (dados enviados)
  tema('OMEGA', padrao('quiz-omega-data', 'Omega Service · Aniversário',
    'Em que data a Omega Service foi fundada?',
    'A Omega Service foi fundada em 7 de dezembro de 2004, em Parauapebas (PA).',
    ['15 de março de 2004', '7 de dezembro de 2004', '1º de maio de 2005', '7 de setembro de 2006'], 1)),
  tema('OMEGA', padrao('quiz-omega-atuacao', 'Omega Service · O que fazemos',
    'Qual destas é uma área de atuação da Omega Service?',
    'Serviços industriais, montagem e manutenção eletromecânica, estruturas metálicas, obras civis e elétricas e logística.',
    ['Montagem e manutenção eletromecânica', 'Transporte aéreo de passageiros', 'Produção de alimentos', 'Serviços bancários'], 0)),

  // ---------------------------------------------------------------- Dinâmicas: demais RACs
  tema('DINAMICA', puzzleRac('quiz-din-racs-2', null, 'Ligue a RAC ao tema (2)',
    'Ligue cada RAC ao assunto que ela trata.',
    'RAC 05: içamento. RAC 07: proteção de máquinas. RAC 08: estabilidade de solo. RAC 09: explosivos.',
    { tipo: 'PAIR_MATCH', pares: [
      par('RAC 05', 'Içamento de carga'), par('RAC 07', 'Proteção de máquinas'),
      par('RAC 08', 'Estabilidade de solo'), par('RAC 09', 'Explosivos')] })),
  tema('DINAMICA', puzzleRac('quiz-din-racs-3', null, 'Ligue a RAC ao tema (3)',
    'Ligue cada RAC ao assunto que ela trata.',
    'RAC 03: equipamentos móveis. RAC 10: eletricidade. RAC 11: metal líquido.',
    { tipo: 'PAIR_MATCH', pares: [
      par('RAC 03', 'Operação de equipamentos móveis'), par('RAC 10', 'Trabalhos em eletricidade'),
      par('RAC 11', 'Metal líquido')] })),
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

/** Anota que a pergunta já foi carregada uma vez (o reset não apaga este registro). */
async function remember(slug) {
  await query(
    `INSERT INTO event_log (event_type, payload)
     SELECT 'seed_question', jsonb_build_object('slug', $1::text)
      WHERE NOT EXISTS (
        SELECT 1 FROM event_log WHERE event_type = 'seed_question' AND payload->>'slug' = $1::text
      )`,
    [slug]
  );
}

/**
 * Carrega as perguntas. Com `onlyNew` (deploy) só entra o que nunca foi
 * carregado: não sobrescreve o que o ADM editou nem traz de volta o que apagou.
 */
export async function seedContent({ onlyNew = false } = {}) {
  console.log('[Seed] Validando conteúdo...');
  CONTENT.forEach(validate);

  const known = new Set();
  if (onlyNew) {
    const { rows } = await query(
      `SELECT slug FROM activities
        UNION SELECT payload->>'slug' FROM event_log WHERE event_type = 'seed_question'`
    );
    rows.forEach((row) => known.add(row.slug));
  } else {
    await removePlaceholders();
    const old = await query("DELETE FROM activities WHERE slug LIKE 'evt-%'");
    if (old.rowCount) console.log(`[Seed] Removida(s) ${old.rowCount} pergunta(s) da versão anterior.`);
  }

  const counts = { PADRAO: 0, REGRA_OURO: 0, PUZZLE_RAC: 0 };
  let loaded = 0;

  for (let i = 0; i < CONTENT.length; i += 1) {
    const item = CONTENT[i];
    const ordem = i + 1;
    if (!known.has(item.slug)) {
      const row = await upsert(item, ordem);
      loaded += 1;
      if (item.slug !== A_FINAL.slug) counts[item.activityType] += 1;
      console.log(`  [+] #${String(row.id).padStart(3)}  ordem ${String(ordem).padStart(2)}  ${item.activityType.padEnd(10)}  ${item.titulo}`);
    }
    await remember(item.slug);
  }

  console.log('\n[Seed] Concluído:');
  console.log(`  • Perguntas Padrão ..... ${counts.PADRAO}`);
  console.log(`  • Regras de Ouro ....... ${counts.REGRA_OURO}`);
  console.log(`  • Puzzles de RAC ....... ${counts.PUZZLE_RAC}`);
  console.log(`  • Total carregado ...... ${loaded} de ${CONTENT.length} desafios`);
}

// Execução direta via CLI: node scripts/seed-content.js [--only-new]
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  seedContent({ onlyNew: process.argv.includes('--only-new') })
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
}
