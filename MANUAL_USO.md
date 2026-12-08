# Manual de Instruções — Liga dos Campeões da Prevenção

Plataforma do evento presencial de segurança operacional da Omega Service.
Reúne três frentes temáticas — **Guarda Alta**, **Regras de Ouro** e **Puzzles de
RAC** — em formato de liga gamificada, com placar ao vivo, VAR e cerimônia de
premiação.

> Guia para **iniciar e operar** a aplicação. Para deploy no Render, carga e
> contingência do dia do evento, consulte também o `RUNBOOK_EVENTO.md`.

---

## Novidade: Roleta

Na Mesa de Controle (`/admin`), clique em **Girar a roleta**. Ela gira no telão e
nos celulares, para em um tema (RAC, Ouro, NRs, Engenharia, Omega ou Desafio) e
abre a pergunta sozinha. Depois que todos responderem, clique em **Abrir VAR**
para mostrar o gabarito e em **Placar** para o ranking por nome. Uma pergunta que
já saiu não volta até você usar **Resetar Partida**.

**Torneio de perguntas:** na aba **Sorteio & Ranking**, escolha **10**, **20**,
**30** ou **Todas**. Ao atingir o número, a roleta para e aparecem o botão do
pódio e, se houver empate, o do desempate. A contagem zera em **Reiniciar jogo**.

O participante entra com **nome + matrícula**; quem não estava cadastrado é
cadastrado na hora.

Para carregar as 45 perguntas (+1 de desempate), listadas em
[PERGUNTAS.md](PERGUNTAS.md), com o banco no ar, rode `npm run db:seed`. Esse comando **apaga as 23 perguntas antigas** e as respostas
dadas a elas; use depois **Resetar Partida** para zerar os pontos de ensaio.
As seções 6 e 7 abaixo ainda descrevem o conteúdo antigo.

---

## 1. As três telas

| Tela | Endereço | Quem usa | Aparelho |
| --- | --- | --- | --- |
| **Jogador** | `/` | Participante | Celular |
| **Telão** | `/tv` | Projeção do pátio | Telão / TV em tela cheia |
| **Mesa de Controle (ADM)** | `/admin` | Operador / Host | Notebook da mesa |

Todo mundo vê o mesmo estado em tempo real (Socket.IO). Não há app para instalar:
o participante só abre o endereço no navegador do celular.

---

## 2. Iniciar a aplicação localmente

Pré-requisito: **Node.js 20 ou superior**.

O projeto usa um **PostgreSQL embarcado** para desenvolvimento (não exige
instalar Docker nem Postgres no sistema). Ele guarda os dados em `.local/pgdata`.

### Jeito rápido (um comando só)

Sobe banco + servidor no mesmo processo — ideal para o dia a dia:

```powershell
npm install        # apenas na primeira vez
npm run local      # PostgreSQL + aplicação em http://localhost:3000
```

Para parar, use `Ctrl+C`. Os passos manuais abaixo (dois terminais) são
alternativos e úteis quando você quer ver os logs separados.

### Passo 1 — Subir o banco (Terminal 1)

Na raiz do projeto:

```powershell
node .local/start-pg.mjs
```

- Sobe o Postgres em `127.0.0.1:5432`, banco `liga_prevencao`
  (usuário `postgres`, senha `postgres`).
- **Deixe este terminal aberto** durante o uso. `Ctrl+C` encerra o banco.
- Primeira vez apenas (se a pasta `.local/node_modules` não existir):

```powershell
cd .local
npm install
cd ..
```

### Passo 2 — Preparar e iniciar a aplicação (Terminal 2)

Na raiz do projeto:

```powershell
npm install        # backend + frontend (instala o client automaticamente)
npm run db:init    # aplica o schema (idempotente)
npm run db:seed    # carrega os 23 desafios do evento (idempotente)
npm run build      # gera o frontend (client/dist)
npm start          # inicia o servidor em http://localhost:3000
```

Quando aparecer `Liga dos Campeões da Prevenção rodando na porta 3000`, abra:

- Jogador: <http://localhost:3000/>
- Telão: <http://localhost:3000/tv>
- Mesa de Controle: <http://localhost:3000/admin>

### Credenciais locais

| Campo | Valor |
| --- | --- |
| Usuário | o valor de `ADMIN_USERNAME` |
| Senha | o valor de `ADMIN_PASSWORD` |

Definidas no arquivo `.env` da raiz (`ADMIN_USERNAME` / `ADMIN_PASSWORD`).

### Observações

- **Os dados persistem** entre reinícios (ficam em `.local/pgdata`).
- **Recarregar a playlist:** rode `npm run db:seed` novamente. Ele é idempotente:
  atualiza textos/gabaritos pelo `slug`, não duplica e **preserva a ordem** que o
  ADM ajustou.
- **Modo desenvolvimento** (com recarga automática):
  `npm run dev` (servidor) em um terminal e `npm run dev:client` (front) em outro.
- **Se aparecer** `[pg-local] Falha ao iniciar o PostgreSQL: undefined`, é porque
  já existe um banco ocupando a porta 5432 (outra sessão). Feche a instância
  anterior ou apenas use o banco que já está no ar.
- **Verificação rápida:** <http://localhost:3000/api/health> deve responder
  `{"status":"ok", ... "db":{"ok":true ...}}`.

---

## 3. Mesa de Controle — `/admin`

### 3.1 Login

Informe usuário e senha (acima). A sessão fica salva no navegador; o botão
**Sair** (canto superior direito) encerra. O indicador de conexão deve estar
**online** (verde).

### 3.2 Aba "Ao Vivo & Playlist"

É o coração da condução do evento.

**Controle de Fase do Evento** — seis botões que trocam a fase para **todos** os
aparelhos de uma vez:

| Fase | O que acontece |
| --- | --- |
| **Lobby** | Tela de espera. Apresentação / aquecimento. |
| **Rodada em Andamento** | Abre as respostas no celular. |
| **Revisão do VAR** | Encerra a rodada e revela o gabarito + explicação. |
| **Placar** | Mostra o ranking, a Torcida Campeã e os destaques. |
| **Desempate Final** | A Final (desempate) em andamento. |
| **Pódio** | Cerimônia de premiação. |

**Desafio Ativo** — mostra qual desafio está na rodada. O botão **Limpar desafio
ativo** remove a seleção.

**Respostas da rodada** — contador ao vivo (quantos responderam) e os cartões
distribuídos. O botão **Abrir VAR (encerrar rodada)** vai direto para a Revisão
do VAR.

**A Final — Desafio de Desempate** — condução do desempate:

- **Atualizar placar** força o recálculo do ranking em todos os painéis.
- Alerta de empate no topo (quando houver).
- Lista de candidatos (**Selecionar todos os empatados** / **Limpar**) e
  **Salvar finalistas**.
- **Entrar em A Final** coloca o evento em `Desempate Final`, registra os
  empatados como finalistas e abre o desafio decisivo para eles responderem.
  Sem finalistas definidos, **todos** respondem. A rodada fecha sozinha quando
  todos os finalistas respondem, ou no botão **Abrir VAR**.
- **Desafio Decisivo (A Final)** mostra o desafio marcado como A Final, que
  entra na tela automaticamente.

**Playlist da Partida** — a lista dos desafios na ordem do jogo. Em cada linha:

| Ícone | Ação |
| --- | --- |
| ↑ / ↓ | Reordenar (subir / descer). |
| Troféu | Marcar / desmarcar como **A Final**. |
| Play | Definir como **Desafio Ativo**. |
| Lápis | Editar (abre a aba "Novo Desafio" preenchida). |
| Lixeira | Excluir (pede confirmação). |

**Resetar Partida (Pós-Ensaio)** — zera respostas, pontuações e cartões e devolve
o jogo ao **Lobby**, preservando cadastros, times e a playlist. Exige **dupla
confirmação** (marcar a caixa de ciência + digitar `RESETAR`). Use **somente
entre o ensaio e o evento real**; é irreversível.

### 3.3 Aba "Novo Desafio"

Criação/edição de desafios. Escolha o **tipo** no topo:

- **Pergunta Padrão (A–D):** 4 alternativas, marque **1 correta**. Vale **10 pts**.
- **Regra de Ouro (A–E + Cartões):** 5 alternativas, marque **1 correta** e, se
  quiser, **1 cartão amarelo (−5)** e **1 cartão vermelho (−10)**. Vale **15 pts**.
- **Puzzle de RAC:** escolha a **RAC** e o **modo** do puzzle. Os campos
  (pistas, itens, gabarito, pares) são preenchidos; o botão **Aplicar modelo da
  RAC** recarrega um caso pronto daquela RAC. Vale **20 pts** por padrão.

Campos comuns: **Título**, **Pontuação**, **Enunciado / situação prática** e
**Explicação do VAR** (justificativa técnica mostrada na revisão ao público).
A opção **Reservar como desafio de A Final** marca o desafio para o desempate.

### 3.4 Aba "Matrículas (~100)"

- **Cadastrar Colaborador** (individual): matrícula, nome e setor.
- **Importar em Massa:** cole uma pessoa por linha no formato
  `matrícula;nome;setor` (ou separado por vírgula) e clique **Importar Lista**.
- **Tabela de colaboradores** com busca por matrícula/nome/setor/time, indicador
  de **online/offline**, pontos e cartões. Permite remover um cadastro.

> Os clubes do **Time do Coração** são carregados automaticamente no primeiro
> boot (não precisam de cadastro manual).

---

## 4. Jogador — `/` (celular)

1. **Bilhete de Entrada:** digite a **matrícula** (sem senha) e toque em
   **Entrar em Campo**.
2. **Time do Coração:** escolha o clube que vai torcer.
3. **Vestiário:** mostra seu time, seus pontos e seus cartões.

Durante o jogo, conforme a fase:

- **Rodada em Andamento:** responda a pergunta (toque numa alternativa e
  **Confirmar Resposta**) ou resolva o **Puzzle de RAC** (sequência, cadeado,
  raio-x ou pareamento) e toque em **Confirmar Solução**. Após enviar, a resposta
  fica travada e aparece *"Aguardando o VAR..."*.
- **Revisão do VAR:** vê o veredito (acertou / errou / **cartão amarelo** /
  **cartão vermelho**), o gabarito e a **Explicação do VAR**.
- **Placar:** sua posição, o Top 5 e a Torcida Campeã.
- **Desempate Final:** os finalistas veem a pergunta decisiva com as
  alternativas e respondem; os demais acompanham a pergunta e a lista de
  finalistas.
- **Pódio:** sua posição final, o pódio, a Torcida Campeã e os destaques.

O indicador no topo (online / reconectando / offline) mostra a conexão; ao
recarregar a página, o estado é recuperado automaticamente.

---

## 5. Telão — `/tv`

Acompanha a mesma fase do jogo em fonte grande, para leitura no pátio:

| Fase | Exibição |
| --- | --- |
| **Lobby / espera** | Faixa de status, contador **online / cadastrados** e as torcidas em campo. |
| **Rodada** | Enunciado, alternativas e barra de progresso com o nº de respostas. |
| **Revisão do VAR** | Alternativa correta (ou solução do puzzle), placar do lance (acertos / amarelos / vermelhos) e a Explicação do VAR. |
| **Placar** | Top 15 do ranking, Torcida Campeã e Destaques. |
| **Desempate Final** | Selo "A FINAL", finalistas em campo e o desafio decisivo. |
| **Pódio** | Cerimônia, pódio, Torcida Campeã e destaques especiais. |

> Abra o telão em **tela cheia** (F11 no navegador). Se a conexão cair, ele se
> reconecta sozinho; se não voltar, pressione **F5**.

---

## 6. Conteúdo incluído

A playlist do evento vem com **23 desafios** prontos (carregados por
`npm run db:seed`):

- **8 Perguntas Padrão** (Guarda Alta, altura, EPI, recusa de risco grave,
  PT/APR, comunicação de risco, LOTO, quase-acidente);
- **6 Regras de Ouro** (trabalho a quente, altura, bloqueio de energia, espaço
  confinado, veículos, içamento);
- **8 Puzzles de RAC**, um por RAC (ver abaixo);
- **1 desafio de A Final** (desempate).

### Pontuação e cartões

| Tipo | Alternativas | Acerto | Cartão amarelo | Cartão vermelho | Incorreta |
| --- | --- | --- | --- | --- | --- |
| **Pergunta Padrão** | A–D | **+10** | — | — | 0 |
| **Regra de Ouro** | A–E | **+15** | **−5** | **−10** | 0 |
| **Puzzle de RAC** | interativo | **+20** | — | — | 0 |

A pontuação total de um participante **nunca fica abaixo de 0**.

### Modos de Puzzle de RAC

| Modo | Como funciona |
| --- | --- |
| **Sequência (SEQUENCE)** | Toque nas etapas na ordem correta do procedimento. |
| **Cadeado (LOCK_CODE)** | As pistas levam a uma combinação numérica. |
| **Raio-X (RISK_SPOTS)** | Selecione só os desvios críticos (há distratores). |
| **Pareamento (PAIR_MATCH)** | Ligue cada risco ao seu controle. |

### RACs cobertas

`RAC_01` Trabalho em Altura · `RAC_02` Veículos Automotores · `RAC_03`
Equipamentos Móveis · `RAC_04` Bloqueio e Zero Energia (LOTO) · `RAC_05`
Içamento e Movimentação de Cargas · `RAC_06` Espaço Confinado · `RAC_07`
Trabalhos em Máquinas · `RAC_08` Explosivos e Atividades Especiais.

---

## 7. Comandos de referência

```powershell
# Banco local (Terminal 1)
node .local/start-pg.mjs    # sobe o PostgreSQL embarcado

# Aplicação (Terminal 2, na raiz)
npm install                 # dependências (backend + frontend)
npm run db:init             # aplica o schema (idempotente)
npm run db:seed             # carrega/atualiza os 23 desafios (idempotente)
npm run build               # build de produção do frontend (client/dist)
npm start                   # servidor (API + Socket.IO + React)
npm run dev                 # servidor em modo watch (desenvolvimento)
npm run dev:client          # Vite do frontend (proxy para :3000)
npm run db:demo             # cenário de demonstração (evento concluído) — ver abaixo
npm run load-test           # teste de carga (ver RUNBOOK_EVENTO.md)
```

### Cenário de demonstração (evento concluído)

`npm run db:demo` monta um evento fictício já **terminado**, ideal para apresentar
a aplicação sem digitar dados:

- 100 participantes fictícios (matrícula `10001`–`10100`) nos 12 clubes;
- respostas simuladas nos 22 desafios, com pontuação e cartões coerentes;
- **empate proposital no topo** entre 2 participantes (aciona a A Final);
- evento posicionado na fase **Podium**.

> É **destrutivo para o placar**: apaga as respostas e zera as pontuações antes de
> simular. Use só para demonstração; para voltar ao estado limpo use
> **Resetar Partida (Pós-Ensaio)** no ADM.

---

## 8. Problemas comuns

| Sintoma | Causa provável | Ação |
| --- | --- | --- |
| Celular mostra **offline** e não volta | Wi-Fi/4G oscilou | Aguarde a reconexão automática; se persistir, recarregue a página. |
| Não aparece nenhum desafio na playlist | Seed não executado | Rode `npm run db:seed`. |
| `Falha ao iniciar o PostgreSQL: undefined` | Porta 5432 já em uso | Já existe um banco no ar; use-o ou encerre a instância anterior. |
| `client/dist não encontrado` | Frontend não buildado | Rode `npm run build`. |
| Mesa não loga | Credenciais ou sessão expirada | Confira `ADMIN_USERNAME`/`ADMIN_PASSWORD` no `.env` e faça login de novo. |
| Placar desatualizado | Cache curto do placar | Use **Atualizar placar** na aba "Ao Vivo & Playlist". |
| Precisa recomeçar o ensaio | Dados de teste acumulados | **Resetar Partida (Pós-Ensaio)** com dupla confirmação. |
