/**
 * Sincronia da Cerimônia entre o telão e o modo apresentador.
 * Namespace próprio (/cerimonia), isolado do jogo. Só quem tem token de ADM entra.
 *
 *   cliente -> servidor
 *     iniciar { itemId?, sub? }   começa/reinicia a posição (o telão ao abrir)
 *     ir      { itemId, sub }     move o telão
 *     video   { acao }            'alternar' play/pausa do vídeo
 *   servidor -> clientes
 *     estado  { itemId, sub }     posição atual (também ao conectar)
 *     video   { acao }
 *     lista                       o roteiro mudou: recarregar
 */
import { verifyToken } from '../routes/auth.js';

let estado = null; // { itemId, sub }

export function registerCerimoniaSocket(io) {
  const nsp = io.of('/cerimonia');

  nsp.use((socket, next) => {
    if (verifyToken(socket.handshake.auth?.token)) return next();
    return next(new Error('Não autorizado.'));
  });

  nsp.on('connection', (socket) => {
    if (estado) socket.emit('estado', estado);

    const mover = (p) => {
      const itemId = p?.itemId;
      if (itemId === undefined || itemId === null) return;
      estado = { itemId, sub: Number.isInteger(p.sub) ? p.sub : 0 };
      nsp.emit('estado', estado);
    };
    socket.on('iniciar', mover);
    socket.on('ir', mover);
    socket.on('video', (p) => nsp.emit('video', { acao: p?.acao === 'alternar' ? 'alternar' : 'alternar' }));
  });
}
