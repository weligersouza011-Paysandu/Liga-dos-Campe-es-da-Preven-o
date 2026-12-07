/**
 * Constantes dos desafios (espelham as regras do backend).
 * Compartilhado entre AdminHost, os componentes de /admin, o celular e o telão.
 */

/** Tipos de desafio com metadados de exibição. */
export const ACTIVITY_TYPES = [
  {
    value: 'PADRAO',
    label: 'Pergunta Padrão (A–D)',
    short: 'Pergunta Padrão',
    points: 10,
    optionCount: 4,
    hint: 'Quiz clássico com 4 alternativas e 1 correta.',
    tone: 'electric',
  },
  {
    value: 'REGRA_OURO',
    label: 'Regra de Ouro (A–E + Cartões)',
    short: 'Regra de Ouro',
    points: 10,
    optionCount: 5,
    hint: 'Situação prática com 5 alternativas e cartões amarelo/vermelho.',
    tone: 'gold',
  },
  {
    value: 'PUZZLE_RAC',
    label: 'Puzzle de RAC',
    short: 'Puzzle RAC',
    points: 10,
    optionCount: 0,
    hint: 'Puzzle interativo de Requisito de Atividade Crítica (sequência, cadeado, raio-x ou pareamento).',
    tone: 'warning',
  },
];

/** Retorna os metadados de um tipo de desafio (fallback: PADRAO). */
export function activityTypeInfo(type) {
  const key = String(type || '').toUpperCase();
  return ACTIVITY_TYPES.find((t) => t.value === key) || ACTIVITY_TYPES[0];
}

/** Classes de cor por tipo de desafio (badges). */
export const TYPE_BADGE_CLASSES = {
  PADRAO: 'border-electric/50 bg-electric/10 text-electric-light',
  REGRA_OURO: 'border-gold/50 bg-gold/10 text-gold',
  PUZZLE_RAC: 'border-warning/50 bg-warning/10 text-warning',
};

/** Opções de cartão para as Regras de Ouro. */
export const CARD_OPTIONS = [
  { value: '', label: 'Sem cartão' },
  { value: 'AMARELO', label: 'Cartão Amarelo (−5 pts)' },
  { value: 'VERMELHO', label: 'Cartão Vermelho (−10 pts)' },
];

/**
 * Modos de puzzle de RAC (espelham `server/services/puzzle.js`).
 * `label` é usado no cadastro; `short` em badges; `hint` orienta o Host.
 */
export const PUZZLE_TIPOS = [
  {
    value: 'SEQUENCE',
    label: 'Sequência Segura (ordenação por toque)',
    short: 'Sequência',
    hint: 'O jogador toca os cartões na ordem correta do procedimento seguro.',
  },
  {
    value: 'LOCK_CODE',
    label: 'Cadeado / Combinação por pistas',
    short: 'Cadeado',
    hint: 'Pistas operacionais levam a uma combinação numérica (zero energia/LOTO).',
  },
  {
    value: 'RISK_SPOTS',
    label: 'Raio-X (pontos críticos)',
    short: 'Raio-X',
    hint: 'O jogador seleciona os desvios críticos que travam a atividade.',
  },
  {
    value: 'PAIR_MATCH',
    label: 'Pareamento Risco × Controle',
    short: 'Pareamento',
    hint: 'Cada risco crítico deve ser ligado à sua medida de controle/EPI.',
  },
];

/** Mapeia valores legados (Fase 3) para os modos atuais. */
const LEGACY_PUZZLE_TIPOS = {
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

/** Normaliza o modo do puzzle (aceita valores legados do banco). */
export function normalizePuzzleTipo(tipo) {
  const key = String(tipo || '').trim().toUpperCase();
  if (PUZZLE_TIPOS.some((t) => t.value === key)) return key;
  return LEGACY_PUZZLE_TIPOS[key] || 'SEQUENCE';
}

/** Rótulo curto de um modo de puzzle. */
export function puzzleModeInfo(tipo) {
  const key = normalizePuzzleTipo(tipo);
  return PUZZLE_TIPOS.find((t) => t.value === key) || PUZZLE_TIPOS[0];
}

/** RACs (Requisitos de Atividades Críticas) do evento. */
export const RACS = [
  'Trabalhos em Altura',
  'Veículos Automotores Leves',
  'Equipamentos Móveis',
  'Bloqueio, Identificação e Zero Energia',
  'Içamento de Carga',
  'Espaço Confinado',
  'Proteção de Máquinas',
  'Estabilidade de Solo',
  'Explosivos',
  'Trabalhos em Eletricidade',
  'Metal Líquido',
].map((nome, i) => ({ codigo: `RAC_${String(i + 1).padStart(2, '0')}`, nome }));

/** Descreve uma RAC em uma linha curta ("RAC_01 - Trabalho em Altura"). */
export function racLabel(codigo) {
  if (!codigo) return '';
  const found = RACS.find((r) => r.codigo === String(codigo).toUpperCase());
  return found ? `${found.codigo} - ${found.nome}` : codigo;
}

/** Nome amigável de uma RAC (ou o próprio código quando desconhecida). */
export function racNome(codigo) {
  const found = RACS.find((r) => r.codigo === String(codigo || '').toUpperCase());
  return found ? found.nome : '';
}

/** Modo de puzzle sugerido por RAC (valores padrão para cadastro rápido). */
export const RAC_DEFAULT_PUZZLE = {
  RAC_01: 'SEQUENCE',
  RAC_02: 'RISK_SPOTS',
  RAC_03: 'RISK_SPOTS',
  RAC_04: 'LOCK_CODE',
  RAC_05: 'RISK_SPOTS',
  RAC_06: 'SEQUENCE',
  RAC_07: 'RISK_SPOTS',
  RAC_08: 'PAIR_MATCH',
};

/**
 * Modelos prontos por RAC: preenchem o formulário do ADM com um caso realista
 * (itens/pistas/gabarito/pares já no formato correto) para agilizar o cadastro.
 */
export const RAC_PUZZLE_DEFAULTS = {
  RAC_01: {
    tipo: 'SEQUENCE',
    pistas: [
      'Ponto de ancoragem com resistência mínima de 2× a distância da queda.',
      'Trava-quedas conectado a uma linha de vida independente.',
    ],
    itens: [
      'Isolar a área de projeção abaixo',
      'Inspecionar cinto e trava-quedas',
      'Verificar o ponto de ancoragem',
      'Conectar a linha de vida dupla',
      'Subir e travar na posição de trabalho',
    ],
    gabarito: [
      'Isolar a área de projeção abaixo',
      'Inspecionar cinto e trava-quedas',
      'Verificar o ponto de ancoragem',
      'Conectar a linha de vida dupla',
      'Subir e travar na posição de trabalho',
    ],
  },
  RAC_02: {
    tipo: 'RISK_SPOTS',
    pistas: ['Selecione somente os desvios críticos que impedem a liberação do veículo.'],
    itens: [
      'Excesso de velocidade',
      'Cinto de segurança não afivelado',
      'Uso de celular ao volante',
      'Checklist diário do veículo assinado',
      'Pressão dos pneus verificada',
      'Sinalização da via respeitada',
    ],
    gabarito: ['Excesso de velocidade', 'Cinto de segurança não afivelado', 'Uso de celular ao volante'],
  },
  RAC_03: {
    tipo: 'RISK_SPOTS',
    pistas: ['Identifique os desvios que travam a operação segura de equipamentos móveis.'],
    itens: [
      'Operador sem certificação válida',
      'Alarme de ré e buzina inoperantes',
      'Pedestres dentro da zona de exclusão',
      'Checklist pré-operacional assinado',
      'Sinalização de tráfego atualizada',
    ],
    gabarito: [
      'Operador sem certificação válida',
      'Alarme de ré e buzina inoperantes',
      'Pedestres dentro da zona de exclusão',
    ],
  },
  RAC_04: {
    tipo: 'LOCK_CODE',
    pistas: [
      '1 cadeado pessoal aplicado por executante.',
      '2 travas: chave de bloqueio + etiqueta (TAG) nominal.',
      '3 pontos de teste de ausência de energia.',
      '0 energia confirmada no multímetro.',
    ],
    itens: [],
    gabarito: ['1230'],
  },
  RAC_05: {
    tipo: 'RISK_SPOTS',
    pistas: ['Selecione os desvios críticos que impedem o içamento seguro da carga.'],
    itens: [
      'Carga suspensa sobre pessoas',
      'Gancho sem trava de segurança',
      'Cabo de aço com fios rompidos',
      'Cálculo de carga e ângulo conferido',
      'Rádio de comunicação testado',
    ],
    gabarito: ['Carga suspensa sobre pessoas', 'Gancho sem trava de segurança', 'Cabo de aço com fios rompidos'],
  },
  RAC_06: {
    tipo: 'SEQUENCE',
    pistas: [
      'A atmosfera só pode ser medida após a ventilação.',
      'Nenhuma entrada é permitida sem o vigia posicionado.',
    ],
    itens: [
      'Emitir a PET/APR do espaço confinado',
      'Ventilar mecanicamente o espaço',
      'Medir a atmosfera (O2 e gases)',
      'Posicionar o vigia na entrada',
      'Entrar com monitoramento contínuo',
    ],
    gabarito: [
      'Emitir a PET/APR do espaço confinado',
      'Ventilar mecanicamente o espaço',
      'Medir a atmosfera (O2 e gases)',
      'Posicionar o vigia na entrada',
      'Entrar com monitoramento contínuo',
    ],
  },
  RAC_07: {
    tipo: 'RISK_SPOTS',
    pistas: ['Aponte os desvios que impedem a intervenção segura em máquinas.'],
    itens: [
      'Proteção fixa da máquina removida',
      'Intervenção em máquina energizada',
      'Botão de emergência obstruído',
      'Ferramenta adequada à tarefa',
      'Uso de EPI conforme a tarefa',
    ],
    gabarito: [
      'Proteção fixa da máquina removida',
      'Intervenção em máquina energizada',
      'Botão de emergência obstruído',
    ],
  },
  RAC_08: {
    tipo: 'PAIR_MATCH',
    pistas: ['Todo explosivo exige controle de acesso, aterramento e autorização formal.'],
    pares: [
      { risco: 'Faísca em área classificada', controle: 'Aterramento e equipamentos à prova de explosão' },
      { risco: 'Transporte inadequado de explosivos', controle: 'Veículo autorizado e sinalizado' },
      { risco: 'Estocagem acima do limite permitido', controle: 'Controle de inventário e limite no paiol' },
      { risco: 'Pessoas não autorizadas no raio', controle: 'Isolamento do perímetro e controle de acesso' },
    ],
  },
};

/**
 * Devolve o modelo padrão (modo + conteúdo) para uma RAC.
 * Retorna `{ tipo, pistas, itens, gabarito, pares }` com os campos aplicáveis.
 */
export function puzzleDefaultsForRac(codigo) {
  const key = String(codigo || '').toUpperCase();
  const template = RAC_PUZZLE_DEFAULTS[key];
  const tipo = template?.tipo || RAC_DEFAULT_PUZZLE[key] || 'SEQUENCE';
  return {
    tipo,
    pistas: template?.pistas || [],
    itens: template?.itens || [],
    gabarito: template?.gabarito || [],
    pares: template?.pares || [],
  };
}
