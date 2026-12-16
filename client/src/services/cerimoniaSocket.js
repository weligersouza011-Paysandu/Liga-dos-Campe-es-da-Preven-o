/** Socket do namespace /cerimonia (telão ↔ modo apresentador). Só entra quem tem token de ADM. */
import { io } from 'socket.io-client';

import { getToken } from './api.js';

const BASE = import.meta.env.VITE_SOCKET_URL || '';

export function criarSocketCerimonia() {
  const sock = io(`${BASE}/cerimonia`, {
    auth: (cb) => cb({ token: getToken() || '' }),
    transports: ['polling', 'websocket'], // polling primeiro: funciona mesmo onde o proxy bloqueia o WebSocket; depois sobe para ele
    forceNew: true, // cada tela cria o seu: reabrir após disconnect() não reaproveita um socket já encerrado
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });
  sock.on('connect_error', (e) => console.warn('[Cerimônia] socket:', e.message));
  return sock;
}
