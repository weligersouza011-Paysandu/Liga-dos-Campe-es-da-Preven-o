# RUNBOOK — Liga dos Campeões da Prevenção

Guia operacional para **deploy no Render**, **teste de carga (100 usuários)** e
**condução do evento no pátio**. Foco: campanha Guarda Alta, Regras de Ouro e
Puzzles de RAC — ~100 participantes simultâneos.

Arquitetura: **1 Web Service** (Node serve API + Socket.IO + React buildado de
`client/dist`) **+ 1 PostgreSQL no Neon**. Ver `render.yaml`.

---

## 1. Variáveis de ambiente obrigatórias

| Variável | Obrigatória | Origem | Observação |
| --- | --- | --- | --- |
| `DATABASE_URL` | ✅ | Manual (`sync: false`) | Connection string do Neon, com `sslmode=require`. |
| `AUTH_SECRET` | ✅ | Render (auto) | Assina os tokens do ADM (HMAC-SHA256). `generateValue: true`. **Não trocar depois de logado** (invalida sessões). |
| `ADMIN_OPEN` | — | `render.yaml` (`true`) | Mesa **sem login**: quem tiver o link comanda o jogo. |
| `ADMIN_USERNAME` | só com login | Manual | Usuário da mesa de controle. |
| `ADMIN_PASSWORD` | só com login | Manual | Senha da mesa de controle. |
| `NODE_ENV` | ✅ | `production` | Habilita SSL do banco e build otimizado. |
| `NODE_VERSION` | recomendado | `24` | Versão LTS; o `package.json` exige 20 ou mais. |
| `PORT` | opcional | Render (auto) | O Render injeta; o `server/index.js` usa `process.env.PORT`. |
| `CORS_ORIGIN` | opcional | Manual | Só se servir o front em domínio separado. No Web Service único, deixe vazio (mesma origem). |
| `DB_POOL_MAX` | opcional | Manual | Máx. de conexões do pool PG (default `20`). Ajuste backpressure sob carga. |
| `ROUND_STATS_DEBOUNCE_MS` | opcional | Manual | Coalescing do placar da rodada (default `200` ms). |
| `STANDINGS_DEBOUNCE_MS` | opcional | Manual | Coalescing do ranking/placar geral (default `200` ms). |
| `STANDINGS_CACHE_MS` | opcional | Manual | TTL do cache do placar (default `1000` ms). |

Exemplo local (`.env` na raiz):

```dotenv
NODE_ENV=development
DATABASE_URL=postgres://postgres:postgres@localhost:5432/liga_prevencao
AUTH_SECRET=troque-este-segredo
ADMIN_USERNAME=admin
ADMIN_PASSWORD=escolha-uma-senha-forte
DB_POOL_MAX=20
```

---

## 2. Deploy no Render (passo a passo)

1. **Suba o projeto para o GitHub** (branch `main`). O `render.yaml` na raiz é o
   Blueprint (Infrastructure as Code).
2. **Crie o banco no Neon** (<https://console.neon.tech>) na região AWS US East
   (Ohio), a mesma do `render.yaml`. Copie a *connection string*.
   Depois, em **Render Dashboard → New → Blueprint**, aponte para o repositório;
   o Render cria o Web Service `liga-campeoes-prevencao` (Node, free, ohio).
3. **Preencha `DATABASE_URL`** (a do Neon), a única variável que o Render pede.
   A mesa do ADM sobe **sem login** (`ADMIN_OPEN=true`). Antes do evento, remova
   `ADMIN_OPEN` no `render.yaml` e defina `ADMIN_USERNAME` e `ADMIN_PASSWORD`.
4. **Aguarde o primeiro build.** O `buildCommand` é `npm install && npm run build`:
   - `npm install` instala o backend e, via `postinstall`, o frontend (`client/`);
   - `npm run build` gera `client/dist`.
5. **Banco**: o schema é aplicado no boot pelo `initDb()` (idempotente —
   `ALTER TABLE ... IF NOT EXISTS`), incluindo o seed do ADM (a partir de
   `ADMIN_USERNAME`/`ADMIN_PASSWORD`) e os clubes do Time do Coração. Se o banco
   não tiver perguntas, o `startCommand` também carrega o conteúdo do evento.
6. **Health check**: o Render valida `GET /api/health` (faz `pingDb()`). Se ficar
   `unhealthy`, confira `DATABASE_URL` e os logs do serviço.
7. **Validação pós-deploy**:
   - abrir `https://<app>.onrender.com/` (celular), `/tv` (telão) e `/admin` (mesa);
   - login no `/admin` com as credenciais definidas;
   - conferir no `/tv` o estado `LOBBY` e o total cadastrado.

> **Free tier**: o Web Service "dorme" após ~15 min sem tráfego. **Aqueça o app
> 15–20 min antes do evento** (abra `/api/health` e as três telas) para evitar o
> cold start no primeiro acesso do público.

---

## 3. Teste de carga (100 usuários simultâneos)

O script `scripts/load-test.js` simula N clientes: entrada por matrícula (REST),
escolha de Time do Coração, conexão Socket.IO e envio de respostas **em rajada**,
medindo latência (média/p50/p95/máx) e taxa de sucesso/erro. Ao final, limpa os
participantes de teste e, se pedido, reseta a partida.

### Pré-requisitos

```bash
npm install            # instala o backend + socket.io-client (dev)
npm run db:init        # aplica o schema (se o banco estiver vazio)
npm start              # sobe o servidor em http://localhost:3000
```

### Execução típica (100 clientes contra o servidor local)

```bash
CONCURRENCY=100 \
TARGET_URL=http://localhost:3000 \
ADMIN_USERNAME=admin ADMIN_PASSWORD=sua-senha \
npm run load-test
```

O script (com `ADMIN_USERNAME`/`ADMIN_PASSWORD`) cria 100 matrículas de teste
(`LT<run>0001`…), abre a rodada (`IN_ROUND` com o 1º desafio da playlist),
dispara a rajada e remove tudo no fim.

### Variações úteis

```bash
# Sem ADM: usar matrículas já existentes (ex.: as ~100 do evento)
MATRICULAS=10001,10002,...,10100 TARGET_URL=http://localhost:3000 npm run load-test

# Contra o ambiente do Render (aqueça o app antes)
TARGET_URL=https://<app>.onrender.com ADMIN_USERNAME=admin ADMIN_PASSWORD=... \
CONCURRENCY=100 HOLD_MS=5000 npm run load-test

# Reseta a partida ao final (apaga respostas/pontuação do ensaio)
RESET_GAME=true npm run load-test

# Usar um desafio específico e exigir 100% de sucesso
ACTIVITY_ID=3 MIN_SUCCESS_RATE=1 npm run load-test
```

### Flags principais

| Flag / env | Default | Função |
| --- | --- | --- |
| `--url` / `TARGET_URL` | `http://localhost:3000` | Servidor-alvo. |
| `--concurrency` / `CONCURRENCY` | `100` | Nº de clientes simultâneos. |
| `--matriculas` / `MATRICULAS` | — | Lista `A,B,C` de matrículas existentes (dispensa ADM). |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | — | Necessários para criar/limpar participantes de teste. |
| `--activity` / `ACTIVITY_ID` | 1º da playlist | Desafio usado na rodada. |
| `--hold` / `HOLD_MS` | `3000` | ms mantendo as conexões abertas após a rajada. |
| `--cleanup` / `CLEANUP` | `true` | Remove os participantes de teste ao final. |
| `--reset-game` / `RESET_GAME` | `false` | Chama `POST /api/admin/game/reset` ao final. |
| `--min` / `MIN_SUCCESS_RATE` | `0.99` | Taxa mínima de sucesso p/ retorno `0`. |

O script retorna **código 0 (PASSOU)** quando a taxa de sucesso ≥ mínimo e não há
falhas de entrada/conexão; caso contrário, **código 1 (REPROVOU)** — útil em
pipeline.

### Leitura do resultado

- **Conexões** com p95 alto (> 2 s) indicam rede saturada no pátio — reduza o
  intervalo dos testes ou revise o Wi-Fi.
- **Latência da resposta** p95 < ~500 ms é confortável; valores altos sugerem
  banco lento ou pool pequeno (`DB_POOL_MAX`).
- `enter` falhando em massa = matrículas inexistentes ou servidor "dormindo".

---

## 4. Checklist pré-evento

### 4.1 Infra e cadastros

- [ ] App **aquecido** (health + `/`, `/tv`, `/admin` abertos uma vez).
- [ ] Login da mesa de controle funcionando (`/admin`).
- [ ] **~100 matrículas carregadas** em `/admin → Matrículas (~100)`
      (colar em lote `matricula;nome;setor`). Confira "Total cadastrado".
- [ ] Times do Time do Coração aparecendo (12 clubes) no `/tv` e no celular.
- [ ] Telão (`/tv`) projetando em tela cheia; celular de teste fazendo o fluxo
      completo: matrícula → time → responder → ver o VAR.

### 4.2 Conteúdo da playlist (validar cada tipo)

- [ ] **Perguntas Padrão** com **4 alternativas (A–D)** e **1 correta**.
- [ ] **Regras de Ouro** com **5 alternativas (A–E)**, **1 correta**, e cartões:
      **1 amarelo (−5 pts)** e **1 vermelho (−10 pts)**.
- [ ] **Puzzles de RAC** válidos (config do puzzle validada ao salvar; código RAC
      selecionado).
- [ ] Ordem da playlist conferida (botões subir/descer).
- [ ] **A Final**: um desafio marcado como *A Final* (ícone troféu na playlist).
- [ ] Textos das perguntas e `explicacaoVar` revisados (aparecem no VAR).

### 4.3 Simulação do fluxo (ensaio geral)

- [ ] `LOBBY` → definir **Desafio Ativo** → `IN_ROUND` (respostas abrem).
- [ ] Responder no celular; conferir o contador "Respostas da rodada" na mesa.
- [ ] `VAR_REVIEW` (botão **Abrir VAR**): gabarito + explicação no telão; veredito
      individual (acertou/cartão/pontos) no celular.
- [ ] `LEADERBOARD`: ranking, Torcida Campeã e destaques.
- [ ] **A Final** (`FINAL_TIEBREAKER`): selecionar finalistas e rodar o desempate.
- [ ] `PODIUM`: pódio no telão.
- [ ] **Reset pós-ensaio** (item 5) para limpar tudo antes do público.

### 4.4 Ensaio de carga

- [ ] Rodar `load-test.js` com `CONCURRENCY=100` no ambiente real (staging/Render)
      e obter **PASSOU**.
- [ ] Testar **reconexão**: com um celular respondendo, alternar entre apps /
      recarregar a página e confirmar que o estado volta (indicador de conexão
      volta para *online* e a resposta/veredito reaparecem).

---

## 5. Resetar Partida (Pós-Ensaio)

Na mesa de controle, aba **Ao Vivo & Playlist**, seção **Resetar Partida
(Pós-Ensaio)** — com **dupla confirmação** (marcar a caixa de ciência + digitar
`RESETAR`).

O que ele faz (`POST /api/admin/game/reset`):

- apaga **todas as `submissions`**;
- zera **`points` / `yellow_cards` / `red_cards`** e `is_online` dos participantes;
- limpa os **finalistas** e devolve o `game_state` para **`LOBBY`** (rodada 1,
  sem desafio ativo);
- **preserva** matrículas, times, ADM e a playlist de desafios;
- registra o evento em `event_log` (`game_reset`) e atualiza telão/mesa/celulares
  via Socket.IO.

> Use **somente entre o ensaio e o evento real**. É irreversível.

---

## 6. Plano rápido de imprevistos no pátio

| Sintoma | Causa provável | Ação imediata |
| --- | --- | --- |
| Celular mostra **offline** e não volta | Wi-Fi/4G oscilou; reconexão em andamento | Aguarde alguns segundos (reconexão automática); se persistir, recarregue a página — o estado é reidratado do `sessionStorage`. |
| Resposta não confirmada | Rede caiu no clique | Reabra a rodada no aparelho; o app reenvia o estado atual e mostra se já respondeu. |
| Telão não atualiza | Telão perdeu o socket | O telão reentra sozinho no `tv:join`; se não voltar, pressione **F5** no navegador do telão. |
| Contador de respostas atrasado | Rajada de 100 envios | Coalescing ~200 ms; aguarde ~1 s e clique **Atualizar placar** na mesa. |
| Ranking/placar divergente | Cache curto do placar | Botão **Atualizar placar** (aba Ao Vivo) força o recálculo. |
| Mesa de controle não loga | `ADMIN_USERNAME`/`ADMIN_PASSWORD` ou token expirado (12 h) | Refaça login; confira as variáveis no Render. |
| App "dormiu" (free tier) | Sem tráfego por ~15 min | Abra `/api/health` para acordar; aguarde ~30 s. |
| Banco lento/travando | Pool saturado (`DB_POOL_MAX`) | Reduza temporariamente o ritmo; para o próximo deploy, ajuste `DB_POOL_MAX`. |
| Precisa reiniciar a partida | Ensaio com dados de teste | **Resetar Partida (Pós-Ensaio)** (seção 5). |

### Contatos e acessos

- **URL do app**: `https://<app>.onrender.com`
- **Celular**: `/` · **Telão**: `/tv` · **Mesa**: `/admin`
- **Health**: `/api/health`
- **Logs**: Render Dashboard → serviço → *Logs*.

---

## 7. Comandos de referência

```bash
npm install          # backend + frontend (postinstall) + socket.io-client (dev)
npm run db:init      # aplica o schema idempotente no banco
npm start            # servidor de produção (API + Socket.IO + React buildado)
npm run dev          # servidor em modo watch (dev)
npm run dev:client   # Vite dev server do frontend (proxy p/ :3000)
npm run build        # build de produção do frontend (client/dist)
npm run load-test    # teste de carga (ver seção 3)
```
