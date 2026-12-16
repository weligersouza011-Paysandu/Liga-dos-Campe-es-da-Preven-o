-- ==========================================================================
-- Liga dos Campeões da Prevenção - Schema Base (Fase 1)
-- Idempotente: pode ser executado várias vezes com segurança.
-- ==========================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ---------------------------------------------------------------- ADM
CREATE TABLE IF NOT EXISTS admins (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(60)  UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------- EQUIPES
CREATE TABLE IF NOT EXISTS teams (
  id              SERIAL PRIMARY KEY,
  name            VARCHAR(80)  NOT NULL,
  sigla           VARCHAR(6),
  color           VARCHAR(20)  NOT NULL DEFAULT '#2563EB',
  secondary_color VARCHAR(20)  NOT NULL DEFAULT '#FFFFFF',
  emblem          VARCHAR(16),
  points          INTEGER      NOT NULL DEFAULT 0,
  is_classic      BOOLEAN      NOT NULL DEFAULT TRUE,
  is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------- PARTICIPANTES
CREATE TABLE IF NOT EXISTS participants (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  matricula    VARCHAR(40),
  display_name VARCHAR(80) NOT NULL,
  sector       VARCHAR(80),
  team_id      INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  device_token VARCHAR(120) UNIQUE,
  is_online    BOOLEAN     NOT NULL DEFAULT FALSE,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------- ATIVIDADES
-- category: golden_rules | guarda_alta | rac_puzzle
CREATE TABLE IF NOT EXISTS activities (
  id          SERIAL PRIMARY KEY,
  slug        VARCHAR(80)  UNIQUE NOT NULL,
  category    VARCHAR(40)  NOT NULL,
  title       VARCHAR(160) NOT NULL,
  description TEXT,
  base_points INTEGER      NOT NULL DEFAULT 100,
  rounds      INTEGER      NOT NULL DEFAULT 1,
  order_index INTEGER      NOT NULL DEFAULT 0,
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------- RESPOSTAS
CREATE TABLE IF NOT EXISTS submissions (
  id             BIGSERIAL PRIMARY KEY,
  activity_id    INTEGER     NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  participant_id UUID        REFERENCES participants(id) ON DELETE SET NULL,
  team_id        INTEGER     REFERENCES teams(id) ON DELETE SET NULL,
  round          INTEGER     NOT NULL DEFAULT 1,
  payload        JSONB       NOT NULL DEFAULT '{}'::jsonb,
  is_correct     BOOLEAN,
  points_awarded INTEGER     NOT NULL DEFAULT 0,
  response_ms    INTEGER,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------- ESTADO DO JOGO (singleton)
CREATE TABLE IF NOT EXISTS game_state (
  id                 INTEGER PRIMARY KEY DEFAULT 1,
  phase              VARCHAR(40) NOT NULL DEFAULT 'LOBBY',
  active_activity_id INTEGER REFERENCES activities(id) ON DELETE SET NULL,
  round              INTEGER     NOT NULL DEFAULT 1,
  is_paused          BOOLEAN     NOT NULL DEFAULT FALSE,
  message            TEXT,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT game_state_singleton CHECK (id = 1)
);

-- ---------------------------------------------------------------- LOG DE EVENTOS
CREATE TABLE IF NOT EXISTS event_log (
  id         BIGSERIAL PRIMARY KEY,
  event_type VARCHAR(60) NOT NULL,
  team_id    INTEGER     REFERENCES teams(id) ON DELETE SET NULL,
  payload    JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------- ÍNDICES
CREATE INDEX IF NOT EXISTS idx_participants_team     ON participants(team_id);
CREATE INDEX IF NOT EXISTS idx_submissions_activity  ON submissions(activity_id);
CREATE INDEX IF NOT EXISTS idx_submissions_team      ON submissions(team_id);
CREATE INDEX IF NOT EXISTS idx_submissions_created   ON submissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_event_log_type        ON event_log(event_type);
CREATE INDEX IF NOT EXISTS idx_event_log_created     ON event_log(created_at DESC);

-- ---------------------------------------------------------------- SEED
-- Estado inicial do jogo (linha única).
INSERT INTO game_state (id, phase) VALUES (1, 'LOBBY')
ON CONFLICT (id) DO NOTHING;

-- Atividades do evento: carregadas por `npm run db:seed` (scripts/seed-content.js),
-- que é idempotente (UPSERT por slug). Não há placeholder no schema para a
-- playlist do evento começar sempre limpa.

-- ==========================================================================
-- FASE 2 - Entrada por matrícula, Time do Coração e controle de fase
-- As instruções abaixo são idempotentes e também atualizam bases da Fase 1.
-- ==========================================================================

-- Colunas adicionadas na Fase 2 (para bases já existentes).
ALTER TABLE teams        ADD COLUMN IF NOT EXISTS sigla           VARCHAR(6);
ALTER TABLE teams        ADD COLUMN IF NOT EXISTS secondary_color VARCHAR(20) NOT NULL DEFAULT '#FFFFFF';
ALTER TABLE teams        ADD COLUMN IF NOT EXISTS is_classic      BOOLEAN     NOT NULL DEFAULT TRUE;
ALTER TABLE participants ADD COLUMN IF NOT EXISTS matricula       VARCHAR(40);
ALTER TABLE participants ADD COLUMN IF NOT EXISTS sector          VARCHAR(80);

-- Normaliza fases gravadas em minúsculo (Fase 1) para o padrão da Fase 2.
UPDATE game_state SET phase = UPPER(phase) WHERE phase <> UPPER(phase);

-- Índices da Fase 2.
CREATE UNIQUE INDEX IF NOT EXISTS idx_participants_matricula ON participants (matricula);
CREATE        INDEX IF NOT EXISTS idx_teams_active           ON teams (is_active);

-- Base de demonstração do evento (12 colaboradores) para testes locais.
-- Em produção, a base real substitui/estende estes registros.
INSERT INTO participants (matricula, display_name, sector, is_online) VALUES
  ('10001', 'Ana Beatriz Souza',    'Operações - Pátio A',      FALSE),
  ('10002', 'Bruno Carvalho Lima',  'Manutenção - Área 2',      FALSE),
  ('10003', 'Carla Mendes Rocha',   'Elétrica - Subestação',    FALSE),
  ('10004', 'Diego Ferreira Alves', 'Operações - Pátio B',      FALSE),
  ('10005', 'Eduarda Nunes Prado',  'SMS - Segurança do Trabalho', FALSE),
  ('10006', 'Felipe Andrade Costa', 'Mecânica - Oficina Central',  FALSE),
  ('10007', 'Gabriela Ribeiro Dias','Logística - Almoxarifado', FALSE),
  ('10008', 'Henrique Barbosa Melo','Operações - Sala de Controle', FALSE),
  ('10009', 'Isabela Martins Paz',  'Qualidade - Laboratório',  FALSE),
  ('10010', 'João Pedro Teixeira',  'Instrumentação - Campo',   FALSE),
  ('10011', 'Karina Oliveira Luz',  'SMS - Brigada de Emergência', FALSE),
  ('10012', 'Lucas Moreira Campos', 'Operações - Pátio A',      FALSE)
ON CONFLICT (matricula) DO NOTHING;

-- ==========================================================================
-- FASE 3 - Desafios (PADRAO / REGRA_OURO / PUZZLE_RAC), Playlist e A Final
-- Bloco idempotente: usa ADD COLUMN IF NOT EXISTS para não quebrar as bases
-- criadas nas Fases 1 e 2.
-- ==========================================================================

-- Colunas novas de `activities`.
--   activity_type : 'PADRAO' | 'REGRA_OURO' | 'PUZZLE_RAC'
--   rac_codigo    : ex. 'RAC_01' (apenas para PUZZLE_RAC)
--   titulo        : título do desafio na playlist (espelha `title`)
--   enunciado     : texto da pergunta / situação prática (espelha `description`)
--   pontos        : pontuação do acerto (10 PADRAO / 15 REGRA_OURO / 15-20 PUZZLE_RAC)
--   opcoes        : JSONB – alternativas A–D / A–E (com cartão) ou config do puzzle
--   explicacao_var: justificativa técnica exibida na Revisão do VAR
--   ordem         : posição na playlist principal (espelha `order_index`)
--   eh_final      : TRUE quando o desafio é reserva para A Final (desempate)
ALTER TABLE activities ADD COLUMN IF NOT EXISTS activity_type  VARCHAR(20)  NOT NULL DEFAULT 'PADRAO';
ALTER TABLE activities ADD COLUMN IF NOT EXISTS rac_codigo     VARCHAR(20);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS titulo         VARCHAR(160);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS enunciado      TEXT;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS pontos         INTEGER      NOT NULL DEFAULT 10;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS opcoes         JSONB        NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS explicacao_var TEXT;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS ordem          INTEGER      NOT NULL DEFAULT 0;
ALTER TABLE activities ADD COLUMN IF NOT EXISTS eh_final       BOOLEAN      NOT NULL DEFAULT FALSE;

-- Backfill a partir das colunas das Fases 1/2 (idempotente).
-- Só toca linhas que ainda possuem `category` legado, preservando novos registros.
UPDATE activities
   SET activity_type = CASE category
         WHEN 'golden_rules' THEN 'REGRA_OURO'
         WHEN 'rac_puzzle'   THEN 'PUZZLE_RAC'
         WHEN 'guarda_alta'  THEN 'PADRAO'
         ELSE activity_type
       END
 WHERE category IS NOT NULL;

UPDATE activities SET titulo = title       WHERE titulo IS NULL AND title IS NOT NULL;
UPDATE activities SET enunciado = description WHERE enunciado IS NULL AND description IS NOT NULL;
UPDATE activities SET ordem  = order_index WHERE ordem  = 0     AND order_index <> 0;

-- Índices da Playlist (ordenação e marcação de A Final).
CREATE INDEX IF NOT EXISTS idx_activities_ordem ON activities (ordem, id);
CREATE INDEX IF NOT EXISTS idx_activities_type  ON activities (activity_type);
CREATE INDEX IF NOT EXISTS idx_activities_final ON activities (eh_final);

-- ==========================================================================
-- FASE 4 - Motor de respostas, pontuação e cartões (piso mínimo 0)
-- Colunas de placar individual em `participants` e trava de resposta única
-- por (participante, desafio). Bloco idempotente.
-- ==========================================================================

-- Placar individual: pontos (nunca negativos) e contadores de cartões.
ALTER TABLE participants ADD COLUMN IF NOT EXISTS points       INTEGER NOT NULL DEFAULT 0;
ALTER TABLE participants ADD COLUMN IF NOT EXISTS yellow_cards INTEGER NOT NULL DEFAULT 0;
ALTER TABLE participants ADD COLUMN IF NOT EXISTS red_cards    INTEGER NOT NULL DEFAULT 0;

-- Garante que pontos nunca fiquem abaixo de zero (reforça o piso da aplicação).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'participants_points_non_negative'
  ) THEN
    ALTER TABLE participants
      ADD CONSTRAINT participants_points_non_negative CHECK (points >= 0);
  END IF;
END $$;

-- Uma única resposta por participante em cada desafio (idempotência).
CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_participant_activity
  ON submissions (participant_id, activity_id);

CREATE INDEX IF NOT EXISTS idx_submissions_participant ON submissions (participant_id);

-- ==========================================================================
-- FASE 6 - Ranking, Estatísticas, Torcida Campeã e A Final (desempate)
-- Guarda os finalistas selecionados para A Final no próprio estado do jogo e
-- registra o evento correspondente no `event_log`. Bloco idempotente.
-- ==========================================================================

-- Lista de finalistas (UUIDs) em disputa no desempate A Final.
ALTER TABLE game_state ADD COLUMN IF NOT EXISTS finalist_ids UUID[] NOT NULL DEFAULT '{}';

-- Índice para acelerar as agregações de acertos por desafio (ranking/destaques).
CREATE INDEX IF NOT EXISTS idx_submissions_correct ON submissions (activity_id, is_correct);

-- Consulta de estatística: acertos por participante (usada pelo ranking).
CREATE INDEX IF NOT EXISTS idx_activities_type_points ON activities (activity_type, pontos);



-- ==========================================================================
-- FASE 7 - Roleta: tema de cada pergunta e controle do que já foi sorteado.
-- ==========================================================================
ALTER TABLE activities ADD COLUMN IF NOT EXISTS tema   VARCHAR(20);
ALTER TABLE activities ADD COLUMN IF NOT EXISTS jogada BOOLEAN NOT NULL DEFAULT FALSE;

-- Torneio: quantas perguntas a partida terá (NULL = todas).
ALTER TABLE game_state ADD COLUMN IF NOT EXISTS tournament_size INTEGER;

-- Cartas do Desafio (carta bomba) e empresa do participante.
ALTER TABLE participants ADD COLUMN IF NOT EXISTS empresa VARCHAR(60);
CREATE TABLE IF NOT EXISTS cartas (
  id             SERIAL PRIMARY KEY,
  activity_id    INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  participant_id UUID    NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  carta          INTEGER NOT NULL,
  bomba          BOOLEAN NOT NULL,
  prenda         TEXT,
  paga           BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (activity_id, participant_id)
);

-- ==========================================================================
-- RECONHECIMENTOS - cerimônia de premiação (aba "Reconhecimentos").
-- A foto fica em `foto` como data URL JPEG já reduzida pelo navegador.
-- ==========================================================================
CREATE TABLE IF NOT EXISTS reconhecimentos (
  id         SERIAL PRIMARY KEY,
  categoria  VARCHAR(160) NOT NULL,
  premiado   VARCHAR(160) NOT NULL,
  foto       TEXT,
  foto_x     REAL NOT NULL DEFAULT 50,
  foto_y     REAL NOT NULL DEFAULT 50,
  foto_zoom  REAL NOT NULL DEFAULT 1,
  ordem      INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reconhecimentos_ordem ON reconhecimentos (ordem, id);

-- ==========================================================================
-- CERIMÔNIA - roteiro com fases e reconhecimentos (evolui `reconhecimentos`).
-- Idempotente e sem perda: itens existentes continuam como RECONHECIMENTO.
--   tipo = 'FASE'          -> categoria = título do letreiro, premiado = nome (opcional)
--   tipo = 'RECONHECIMENTO'-> categoria + premiado, como antes
-- ==========================================================================
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS tipo  VARCHAR(20) NOT NULL DEFAULT 'RECONHECIMENTO';
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS cargo VARCHAR(160);
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS info  VARCHAR(400);
ALTER TABLE reconhecimentos ALTER COLUMN premiado DROP NOT NULL;

CREATE TABLE IF NOT EXISTS cerimonia_config (
  id                 INTEGER PRIMARY KEY DEFAULT 1,
  abertura_auto      BOOLEAN NOT NULL DEFAULT TRUE,
  encerramento_auto  BOOLEAN NOT NULL DEFAULT TRUE,
  CONSTRAINT cerimonia_config_singleton CHECK (id = 1)
);
INSERT INTO cerimonia_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ==========================================================================
-- CERIMÔNIA - roteiro oficial (Manhã de Reconhecimento): horário, frases,
-- vídeo, descrição, homenageados múltiplos, fala privada e avisos internos.
-- Só acrescenta colunas. Itens antigos continuam válidos: sem `homenageados`,
-- a leitura usa premiado/foto legados como único homenageado.
-- ==========================================================================
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS horario      VARCHAR(40);
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS frases       JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS video        VARCHAR(400);
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS descricao    TEXT;
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS homenageados JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS fala         TEXT;   -- privada: nunca vai ao telão
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS aviso        TEXT;   -- interno: só no organizador
ALTER TABLE reconhecimentos ADD COLUMN IF NOT EXISTS chave        VARCHAR(60); -- identifica itens da carga do roteiro
CREATE UNIQUE INDEX IF NOT EXISTS idx_reconhecimentos_chave ON reconhecimentos (chave) WHERE chave IS NOT NULL;
