/**
 * Liga dos Campeões da Prevenção - servidor unificado.
 *
 * Um único Web Service no Render serve:
 *   - API REST          (/api/*)
 *   - Socket.IO         (/socket.io)
 *   - React buildado    (client/dist, com fallback SPA)
 */
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { Server as SocketServer } from 'socket.io';

import { initDb } from './database/initDb.js';
import { seedContent } from '../scripts/seed-content.js';
import healthRouter from './routes/health.js';
import authRouter from './routes/auth.js';
import adminRouter from './routes/admin.js';
import reconhecimentosRouter from './routes/reconhecimentos.js';
import teamsRouter, { ensureTeamsSeeded } from './routes/teams.js';
import playerRouter from './routes/player.js';
import roundRouter from './routes/round.js';
import standingsRouter from './routes/standings.js';
import { registerGameSocket } from './socket/gameSocket.js';
import { registerCerimoniaSocket } from './socket/cerimoniaSocket.js';
import { startPingPong } from './services/pingPong.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

// ---- CORS ----------------------------------------------------------------
const corsOrigin = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim())
  : true; // mesma origem (Web Service único) por padrão

// ---- App / HTTP server ---------------------------------------------------
const app = express();
const server = http.createServer(app);

const io = new SocketServer(server, {
  cors: { origin: corsOrigin, methods: ['GET', 'POST'] },
  // O Render faz proxy de WebSocket normalmente; polling é o fallback seguro.
  transports: ['websocket', 'polling'],
});

// Disponibiliza o io para as rotas (ex.: emitir eventos a partir de um handler REST).
app.set('io', io);

app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '4mb' }));

// ---- Keep-alive (ping-pong) ----------------------------------------------
// Responde "pong" sem consultar o banco. Quem chama: o próprio servidor e o
// agendador externo, para o Render não hibernar (ver PING_PONG.md).
const pong = (req, res) => res.json({ status: 'online', message: 'pong', timestamp: new Date().toISOString() });
app.get('/ping', pong);
app.get('/api/ping', pong);

// ---- Rotas da API --------------------------------------------------------
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/admin/reconhecimentos', reconhecimentosRouter);
app.use('/api/admin/cerimonia', reconhecimentosRouter);
app.use('/api/admin', adminRouter);
app.use('/api/teams', teamsRouter);
app.use('/api/participants', playerRouter);
app.use('/api/round', roundRouter);
app.use('/api/standings', standingsRouter);

app.get('/api', (req, res) => {
  res.json({ name: 'Liga dos Campeões da Prevenção API', version: '1.0.0', status: 'ok' });
});

// 404 para rotas de API inexistentes.
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota de API não encontrada.' }));

// ---- Frontend estático (React) ------------------------------------------
const clientDist = path.resolve(__dirname, '../client/dist');
const clientIndex = path.join(clientDist, 'index.html');

if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  // Fallback SPA: qualquer GET não-API devolve o index.html.
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(clientIndex, (err) => (err ? next() : undefined));
  });
} else {
  console.warn('[Server] client/dist não encontrado. Rode "npm run build" para gerar o frontend.');
}

// ---- Socket.IO -----------------------------------------------------------
registerGameSocket(io);
registerCerimoniaSocket(io);

// ---- Boot ----------------------------------------------------------------
let stopPingPong = () => {};

async function bootstrap() {
  try {
    await initDb();
    // Garante os clubes do Time do Coração (seed automático se a tabela estiver vazia).
    await ensureTeamsSeeded();
    // Na nuvem (DATABASE_URL) carrega as perguntas que faltam, mesmo que o
    // comando de start do serviço não rode o seed.
    if (process.env.DATABASE_URL) await seedContent({ onlyNew: true });
  } catch (err) {
    console.error('[Server] Falha ao inicializar o banco:', err.message);
  }

  server.listen(PORT, () => {
    console.log(`[Server] Liga dos Campeões da Prevenção rodando na porta ${PORT}`);
    console.log(`[Server] Ambiente: ${process.env.NODE_ENV || 'development'}`);
    stopPingPong = startPingPong();
  });
}

bootstrap();

// Encerramento gracioso (Render envia SIGTERM no deploy).
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM recebido. Encerrando...');
  stopPingPong();
  io.close();
  server.close(() => process.exit(0));
});

export { app, server, io };
