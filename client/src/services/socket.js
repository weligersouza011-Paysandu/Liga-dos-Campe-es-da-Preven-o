/**
 * Cliente Socket.IO compartilhado.
 * Conexão à mesma origem (em dev o Vite faz proxy de /socket.io para o Node).
 *
 * Resiliência para o pátio (Wi-Fi/4G instável):
 *   - reconexão automática agressiva (tentativas infinitas, backoff rápido);
 *   - timeout curto para detectar queda de sinal sem travar a UI;
 *   - `websocket` primeiro (menor latência) e `polling` como fallback do proxy.
 *
 * As telas devem reentrar na sala correta no evento `connect` (o Socket.IO cria
 * um novo socket.id a cada reconexão, então as salas do servidor se perdem).
 */
import { io } from 'socket.io-client';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

export const socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ['websocket', 'polling'],
  // Reconexão resiliente para o dia do evento.
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 500, // 1ª tentativa após 0,5s
  reconnectionDelayMax: 5000, // teto de 5s entre tentativas
  randomizationFactor: 0.5, // evita "thundering herd" de 100 celulares
  timeout: 10000,
});

export default socket;
