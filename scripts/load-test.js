#!/usr/bin/env node
/**
 * Teste de carga — Liga dos Campeões da Prevenção (Fase 7).
 *
 * Simula N participantes simultâneos no pátio:
 *   1. entra por matrícula (REST), escolhe o Time do Coração e conecta no Socket.IO;
 *   2. dispara as respostas em rajada (ack com medição de latência);
 *   3. ao final limpa os participantes de teste criados e (opcionalmente) reseta a partida.
 *
 * Uso (a partir da raiz do repositório):
 *   npm install                     # garante socket.io-client
 *   CONCURRENCY=100 TARGET_URL=http://localhost:3000 \
 *   ADMIN_USERNAME=admin ADMIN_PASSWORD=senha \
 *   npm run load-test
 *
 * Variáveis de ambiente / flags (--chave=valor):
 *   TARGET_URL / --url          base do servidor (default http://localhost:3000)
 *   CONCURRENCY / --concurrency nº de clientes simultâneos (default 100)
 *   ADMIN_USERNAME              usuário ADM (para criar/limpar participantes de teste)
 *   ADMIN_PASSWORD              senha ADM
 *   MATRICULAS / --matriculas   lista `A,B,C` de matrículas já existentes (dispensa o ADM)
 *   ACTIVITY_ID / --activity    id do desafio a usar na rodada (default: 1º da playlist)
 *   TEST_PREFIX / --prefix      prefixo das matrículas de teste (default LT)
 *   HOLD_MS / --hold            ms mantendo as conexões abertas após responder (default 3000)
 *   MIN_SUCCESS_RATE / --min    taxa mínima de sucesso p/ retorno 0 (default 0.99)
 *   CLEANUP / --cleanup         apaga os participantes de teste ao final (default true)
 *   RESET_GAME / --reset-game   chama POST /api/admin/game/reset ao final (default false)
 *   AUTO_ROUND / --auto-round   coloca o jogo em IN_ROUND com um desafio ativo (default true com ADM)
 */
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { io } from 'socket.io-client';

// ------------------------------------------------------------------ Config ---
function parseFlags(argv) {
  const flags = {};
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue;
    const [key, value] = raw.slice(2).split('=');
    flags[key] = value === undefined ? true : value;
  }
  return flags;
}

const FLAGS = parseFlags(process.argv.slice(2));
const pick = (flagKey, envKey, fallback) => {
  const f = FLAGS[flagKey];
  if (f !== undefined) return f === true ? fallback : f;
  const e = process.env[envKey];
  return e === undefined || e === '' ? fallback : e;
};
const bool = (value, fallback) => {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;
  return ['1', 'true', 'yes', 'on', 'sim'].includes(String(value).toLowerCase());
};

const TARGET_URL = String(pick('url', 'TARGET_URL', 'http://localhost:3000')).replace(/\/+$/, '');
const CONCURRENCY = Math.max(1, Number(pick('concurrency', 'CONCURRENCY', 100)));
const ADMIN_USERNAME = String(pick('username', 'ADMIN_USERNAME', '')).trim();
const ADMIN_PASSWORD = String(pick('password', 'ADMIN_PASSWORD', ''));
const TEST_PREFIX = String(pick('prefix', 'TEST_PREFIX', 'LT')).toUpperCase().replace(/[^A-Z0-9]/g, '');
const ACTIVITY_ID = Number(pick('activity', 'ACTIVITY_ID', 0)) || null;
const HOLD_MS = Math.max(0, Number(pick('hold', 'HOLD_MS', 3000)));
const MIN_SUCCESS_RATE = Number(pick('min', 'MIN_SUCCESS_RATE', 0.99));
const CLEANUP = bool(pick('cleanup', 'CLEANUP', true), true);
const RESET_GAME = bool(pick('reset-game', 'RESET_GAME', false), false);
const AUTO_ROUND_DEFAULT = Boolean(ADMIN_USERNAME && ADMIN_PASSWORD);
const AUTO_ROUND = bool(pick('auto-round', 'AUTO_ROUND', AUTO_ROUND_DEFAULT), AUTO_ROUND_DEFAULT);

const MATRICULAS_ARG = String(pick('matriculas', 'MATRICULAS', ''))
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

const API = (path) => `${TARGET_URL}${path}`;

// ----------------------------------------------------------------- Helpers ---
async function apiFetch(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const response = await fetch(API(path), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch (err) {
    return { ok: false, status: 0, data: {}, networkError: err.message };
  }
}

/** Aguarda um único evento do socket (com timeout). */
function waitForEvent(socket, event, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timeout aguardando '${event}'`));
    }, timeoutMs);

    function onEvent(...args) {
      clearTimeout(timer);
      socket.off(event, onEvent);
      resolve(args.length > 1 ? args : args[0]);
    }

    socket.once(event, onEvent);
  });
}

/** Conecta o socket e rejeita rápido em `connect_error` (não espera o timeout). */
function connectSocket(socket, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('timeout de conexão'));
    }, timeoutMs);

    function cleanup() {
      clearTimeout(timer);
      socket.off('connect', onOk);
      socket.off('connect_error', onErr);
    }
    function onOk() {
      cleanup();
      resolve();
    }
    function onErr(err) {
      cleanup();
      reject(new Error(err?.message || 'connect_error'));
    }

    socket.once('connect', onOk);
    socket.once('connect_error', onErr);
    socket.connect();
  });
}

/** Dispara a resposta e mede a latência do ack (ms). */
function sendAnswer(socket, payload, timeoutMs = 15000) {
  return new Promise((resolve) => {
    const start = performance.now();
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, ms: performance.now() - start, error: 'timeout do ack' });
    }, timeoutMs);

    socket.emit('player:answer', payload, (response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: Boolean(response?.ok),
        ms: performance.now() - start,
        error: response?.error || null,
        alreadyAnswered: Boolean(response?.alreadyAnswered),
      });
    });
  });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[index];
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    n: sorted.length,
    avg: sorted.length ? sum / sorted.length : 0,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    max: sorted.length ? sorted[sorted.length - 1] : 0,
  };
}

const fmt = (value) => `${value.toFixed(0)} ms`;

// --------------------------------------------------------------- Bootstrap ---
function printConfig(matriculas, created) {
  console.log('=========================================================');
  console.log(' Liga dos Campeões da Prevenção — Teste de Carga (Fase 7)');
  console.log('=========================================================');
  console.log(`  Servidor ............. ${TARGET_URL}`);
  console.log(`  Clientes simultâneos . ${matriculas.length}`);
  console.log(`  Matrículas ........... ${created ? `${TEST_PREFIX}<run>0001..${String(matriculas.length).padStart(4, '0')}` : 'lista fornecida'}`);
  console.log(`  Desafio ativo ........ ${ACTIVITY_ID ?? '1º da playlist'}`);
  console.log(`  Auto-rodada .......... ${AUTO_ROUND && (ADMIN_USERNAME && ADMIN_PASSWORD) ? 'sim' : 'não'}`);
  console.log(`  Limpar participantes . ${created && CLEANUP ? 'sim' : 'não'}`);
  console.log(`  Resetar partida ...... ${RESET_GAME ? 'sim' : 'não'}`);
  console.log('=========================================================\n');
}

async function main() {
  const runId = Date.now().toString(36).toUpperCase().slice(-5);
  let token = null;
  let created = false;
  let matriculas = [];
  const metrics = {
    enter: [],
    connect: [],
    answer: [],
    enterFailures: 0,
    connectFailures: 0,
    answerFailures: 0,
    answerOk: 0,
    errors: [],
  };

  // 1) Autenticação ADM (necessária para criar/limpar participantes de teste) ---
  if (ADMIN_USERNAME && ADMIN_PASSWORD) {
    const login = await apiFetch('/api/auth/adm', {
      method: 'POST',
      body: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD },
    });
    if (login.ok && login.data?.token) {
      token = login.data.token;
      console.log(`[OK] Login ADM como "${ADMIN_USERNAME}".`);
    } else {
      console.warn(`[AVISO] Falha no login ADM (${login.status}). Prosseguindo sem token.`);
    }
  }

  // 2) Definição das matrículas ---------------------------------------------
  if (MATRICULAS_ARG.length > 0) {
    matriculas = MATRICULAS_ARG;
    console.log(`[OK] Usando ${matriculas.length} matrícula(s) existente(s) informada(s).`);
  } else if (token) {
    matriculas = Array.from(
      { length: CONCURRENCY },
      (_, i) => `${TEST_PREFIX}${runId}${String(i + 1).padStart(4, '0')}`
    );
    const bulk = await apiFetch('/api/admin/participants/bulk', {
      method: 'POST',
      token,
      body: {
        participants: matriculas.map((matricula, i) => ({
          matricula,
          nome: `Carga ${String(i + 1).padStart(3, '0')}`,
          setor: 'TESTE-CARGA',
        })),
      },
    });
    if (!bulk.ok) {
      throw new Error(`Falha ao criar participantes de teste (${bulk.status}): ${bulk.data?.error || ''}`);
    }
    created = true;
    console.log(`[OK] ${bulk.data.inserted ?? matriculas.length} participante(s) de teste criado(s).`);
  } else {
    throw new Error(
      'Informe ADMIN_USERNAME/ADMIN_PASSWORD (para criar participantes) ou MATRICULAS=A,B,C (matrículas existentes).'
    );
  }

  printConfig(matriculas, created);

  // 3) Times e estado do jogo ----------------------------------------------
  const teamsRes = await apiFetch('/api/teams');
  const teams = teamsRes.data?.teams || [];
  if (teams.length === 0) console.warn('[AVISO] Nenhum time disponível para escolher.');

  // 4) Rodada ativa + alternativas válidas (via snapshot público) -----------
  let activityType = null;
  let validKeys = [];
  const roundRes = await apiFetch('/api/round/current');
  if (roundRes.data?.activity) {
    activityType = roundRes.data.activity.activityType;
    validKeys = (roundRes.data.activity.opcoes || []).map((o) => o.chave).filter(Boolean);
  }

  // 5) Auto-rodada: garante IN_ROUND + desafio ativo (requer ADM) -----------
  let adminSocket = null;
  let activeActivityId = ACTIVITY_ID;
  if (AUTO_ROUND && token) {
    if (!activeActivityId) {
      const list = await apiFetch('/api/admin/activities', { token });
      activeActivityId = list.data?.activities?.[0]?.id ?? null;
    }
    if (!activeActivityId) {
      console.warn('[AVISO] Nenhum desafio na playlist — as respostas podem falhar (sem desafio ativo).');
    } else {
      adminSocket = io(TARGET_URL, { transports: ['websocket', 'polling'], reconnection: false });
      await connectSocket(adminSocket, 10000);
      adminSocket.emit('admin:join');

      const activityDone = waitForEvent(adminSocket, 'game:state', 8000).catch(() => null);
      adminSocket.emit('admin:set-activity', { token, activityId: activeActivityId });
      await activityDone;

      const phaseDone = waitForEvent(adminSocket, 'game:phase', 8000).catch(() => null);
      adminSocket.emit('admin:set-phase', { token, phase: 'IN_ROUND' });
      await phaseDone;
      console.log(`[OK] Rodada aberta (IN_ROUND) com o desafio #${activeActivityId}.`);
    }
  }

  // Recarrega o snapshot já na fase IN_ROUND para conhecer as alternativas válidas.
  const roundNow = await apiFetch('/api/round/current');
  if (roundNow.data?.activity) {
    activityType = roundNow.data.activity.activityType;
    validKeys = (roundNow.data.activity.opcoes || []).map((o) => o.chave).filter(Boolean);
  }

  const isPuzzle = activityType === 'PUZZLE_RAC';
  const makeAnswer = (participantId) =>
    isPuzzle || validKeys.length === 0
      ? { participantId, solution: {} }
      : {
          participantId,
          optionKey: validKeys[Math.floor(Math.random() * validKeys.length)],
        };

  console.log(
    `[INFO] Desafio: ${activityType || 'desconhecido'} · ${
      isPuzzle ? 'puzzle (solução simulada)' : `${validKeys.length} alternativa(s): ${validKeys.join(', ') || '—'}`
    }\n`
  );

  // 6) Fase A — entrada + conexão + escolha de time ------------------------
  console.log(`[1/2] Conectando ${matriculas.length} cliente(s) e escolhendo times...`);
  const seats = await Promise.all(
    matriculas.map(async (matricula, index) => {
      const team = teams.length ? teams[index % teams.length] : null;

      const enterStart = performance.now();
      const enter = await apiFetch('/api/participants/enter', { method: 'POST', body: { matricula } });
      const enterMs = performance.now() - enterStart;

      if (!enter.ok || !enter.data?.participant) {
        metrics.enterFailures += 1;
        metrics.errors.push(
          `enter ${matricula}: ${enter.data?.error || enter.networkError || `HTTP ${enter.status}`}`
        );
        return null;
      }
      metrics.enter.push(enterMs);
      const participant = enter.data.participant;

      const socket = io(TARGET_URL, {
        autoConnect: false,
        transports: ['websocket', 'polling'],
        reconnection: false,
        timeout: 10000,
      });
      const connectStart = performance.now();
      try {
        await connectSocket(socket, 10000);
      } catch (err) {
        metrics.connectFailures += 1;
        metrics.errors.push(`connect ${matricula}: ${err.message}`);
        socket.close();
        return null;
      }
      metrics.connect.push(performance.now() - connectStart);

      socket.emit('player:join', {
        participantId: participant.id,
        name: participant.name,
        teamId: participant.teamId ?? team?.id ?? null,
      });

      // Escolhe o Time do Coração apenas se ainda não tiver time.
      if (participant.teamId == null && team) {
        await apiFetch('/api/participants/team', {
          method: 'POST',
          body: { participantId: participant.id, teamId: team.id },
        });
      }

      return { socket, participantId: participant.id };
    })
  );

  const activeSeats = seats.filter(Boolean);
  console.log(`      ${activeSeats.length}/${matriculas.length} cliente(s) prontos.\n`);

  // 7) Fase B — rajada de respostas simultâneas ----------------------------
  if (activeSeats.length > 0) {
    console.log('[2/2] Disparando respostas em rajada...');
    const burstStart = performance.now();
    const answers = await Promise.all(
      activeSeats.map(async ({ socket, participantId }) => {
        const outcome = await sendAnswer(socket, makeAnswer(participantId));
        if (outcome.ok) {
          metrics.answer.push(outcome.ms);
          metrics.answerOk += 1;
        } else {
          metrics.answerFailures += 1;
          metrics.errors.push(`answer ${participantId.slice(0, 8)}: ${outcome.error || 'erro'}`);
        }
        return outcome;
      })
    );
    const burstMs = performance.now() - burstStart;
    console.log(`      Rajada concluída em ${fmt(burstMs)}.\n`);

    // Mantém as conexões abertas para validar estabilidade sob carga.
    if (HOLD_MS > 0) {
      console.log(`      Mantendo ${activeSeats.length} conexões abertas por ${HOLD_MS} ms...`);
      await sleep(HOLD_MS);
    }

    for (const seat of activeSeats) seat.socket.disconnect();
    console.log('      Conexões encerradas.');
  }

  // 8) Limpeza -------------------------------------------------------------
  if (created && CLEANUP && token) {
    console.log('\n[Limpeza] Removendo participantes de teste...');
    let removed = 0;
    for (const seat of activeSeats) {
      const del = await apiFetch(`/api/admin/participants/${seat.participantId}`, {
        method: 'DELETE',
        token,
      });
      if (del.ok) removed += 1;
    }
    console.log(`      ${removed} participante(s) de teste removido(s).`);
  }

  if (RESET_GAME && token) {
    console.log('\n[Limpeza] Resetando a partida (POST /api/admin/game/reset)...');
    const reset = await apiFetch('/api/admin/game/reset', {
      method: 'POST',
      token,
      body: { confirm: 'RESETAR' },
    });
    console.log(`      ${reset.ok ? 'Partida resetada.' : `Falha: ${reset.data?.error || reset.status}`}`);
  }

  if (adminSocket) adminSocket.disconnect();

  // 9) Relatório -----------------------------------------------------------
  const connectStats = summarize(metrics.connect);
  const answerStats = summarize(metrics.answer);
  const enterStats = summarize(metrics.enter);
  const attempts = metrics.answerOk + metrics.answerFailures;
  const successRate = attempts > 0 ? metrics.answerOk / attempts : 0;

  console.log('\n=========================================================');
  console.log(' Resultado do Teste de Carga');
  console.log('=========================================================');
  console.log(`  Entradas (REST) ...... ${enterStats.n} ok · média ${fmt(enterStats.avg)} · p95 ${fmt(enterStats.p95)} · máx ${fmt(enterStats.max)}`);
  console.log(`  Conexões (Socket.IO) . ${connectStats.n} ok · média ${fmt(connectStats.avg)} · p95 ${fmt(connectStats.p95)} · máx ${fmt(connectStats.max)}`);
  console.log(`  Respostas ............ ${metrics.answerOk}/${attempts} ok (${(successRate * 100).toFixed(1)}%)`);
  console.log(`  Latência resposta .... média ${fmt(answerStats.avg)} · p50 ${fmt(answerStats.p50)} · p95 ${fmt(answerStats.p95)} · máx ${fmt(answerStats.max)}`);
  console.log(`  Falhas ............... enter ${metrics.enterFailures} · connect ${metrics.connectFailures} · answer ${metrics.answerFailures}`);
  console.log('=========================================================');

  if (metrics.errors.length > 0) {
    console.log('\nAmostra de erros (até 10):');
    for (const line of metrics.errors.slice(0, 10)) console.log(`  - ${line}`);
  }

  const passed = successRate >= MIN_SUCCESS_RATE && metrics.connectFailures === 0 && metrics.enterFailures === 0;
  console.log(`\n${passed ? 'RESULTADO: PASSOU' : 'RESULTADO: REPROVOU'} (mínimo de sucesso: ${(MIN_SUCCESS_RATE * 100).toFixed(0)}%)`);
  process.exitCode = passed ? 0 : 1;
}

main().catch((err) => {
  console.error(`\n[FALHA] ${err.message}`);
  process.exitCode = 1;
});
