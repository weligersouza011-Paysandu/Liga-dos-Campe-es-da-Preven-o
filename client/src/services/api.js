/**
 * Cliente HTTP para a API REST do backend.
 * Em dev usa o proxy do Vite; em produção, mesma origem.
 */
const BASE_URL = import.meta.env.VITE_API_URL || '/api';

const TOKEN_KEY = 'liga.admin.token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, { method = 'GET', body, auth = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };

  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || `Erro HTTP ${response.status}`);
  }
  return data;
}

export const api = {
  // --- infraestrutura / ADM ---
  health: () => request('/health'),
  login: (username, password) => request('/auth/adm', { method: 'POST', body: { username, password } }),
  me: () => request('/auth/me', { auth: true }),

  // --- Fase 2: times e participantes ---
  /** Lista os times do coração + totais (online/cadastrados) + estado do jogo. */
  getTeams: () => request('/teams'),
  /** Entrada por matrícula (sem senha). */
  enter: (matricula) => request('/participants/enter', { method: 'POST', body: { matricula } }),
  register: (payload) => request('/participants/register', { method: 'POST', body: payload }),
  pickCard: (participantId, carta) => request('/round/card', { method: 'POST', body: { participantId, carta } }),
  getBombs: () => request('/admin/bombs', { auth: true }),
  payBomb: (id) => request(`/admin/bombs/${id}/paid`, { method: 'POST', auth: true }),
  /** Escolha do Time do Coração. */
  chooseTeam: (participantId, teamId) =>
    request('/participants/team', { method: 'POST', body: { participantId, teamId } }),

  // --- Fase 4: rodada, respostas e Revisão do VAR ---
  /** Estado atual da rodada (desafio sem gabarito + resposta + veredito do VAR). */
  getCurrentRound: (participantId) =>
    request(`/round/current${participantId ? `?participantId=${encodeURIComponent(participantId)}` : ''}`),
  /** Fallback REST para envio de resposta (o caminho principal é o Socket.IO).
   *  `answer` = { optionKey } para PADRAO/REGRA_OURO ou { solution } para PUZZLE_RAC. */
  submitAnswer: (participantId, answer = {}) =>
    request('/round/answer', { method: 'POST', body: { participantId, ...answer } }),

  // --- Fase 6: Ranking, destaques, Torcida Campeã e A Final ---
  /** Placar completo: ranking, pódio, destaques, torcida e empate no topo. */
  getStandings: () => request('/standings'),

  // --- Fase 3: área do ADM (protegida por token) ---
  // Matrículas / participantes
  getAdminParticipants: () => request('/admin/participants', { auth: true }),
  createAdminParticipant: (payload) =>
    request('/admin/participants', { method: 'POST', body: payload, auth: true }),
  /** Importação em massa: aceita { participants: [...] } ou { text: 'mat;nome;setor' }. */
  bulkAdminParticipants: (payload) =>
    request('/admin/participants/bulk', { method: 'POST', body: payload, auth: true }),
  deleteAdminParticipant: (id) =>
    request(`/admin/participants/${id}`, { method: 'DELETE', auth: true }),

  // Desafios & Playlist
  getAdminActivities: () => request('/admin/activities', { auth: true }),
  createAdminActivity: (activity) =>
    request('/admin/activities', { method: 'POST', body: activity, auth: true }),
  updateAdminActivity: (id, activity) =>
    request(`/admin/activities/${id}`, { method: 'PUT', body: activity, auth: true }),
  deleteAdminActivity: (id) =>
    request(`/admin/activities/${id}`, { method: 'DELETE', auth: true }),
  reorderAdminActivities: (orderedIds) =>
    request('/admin/activities/reorder', { method: 'PUT', body: { orderedIds }, auth: true }),
  setAdminActivityFinal: (id, ehFinal) =>
    request(`/admin/activities/${id}/final`, { method: 'PATCH', body: { ehFinal }, auth: true }),

  // --- Reconhecimentos (cerimônia de premiação) ---
  /** `visao: 'telao'` omite fala e aviso (privados). */
  getReconhecimentos: (visao) => request(`/admin/reconhecimentos${visao ? `?visao=${visao}` : ''}`, { auth: true }),
  createReconhecimento: (item) => request('/admin/reconhecimentos', { method: 'POST', body: item, auth: true }),
  updateReconhecimento: (id, item) =>
    request(`/admin/reconhecimentos/${id}`, { method: 'PUT', body: item, auth: true }),
  deleteReconhecimento: (id) => request(`/admin/reconhecimentos/${id}`, { method: 'DELETE', auth: true }),
  duplicateReconhecimento: (id) =>
    request(`/admin/reconhecimentos/${id}/duplicate`, { method: 'POST', auth: true }),
  saveCerimoniaConfig: (config) =>
    request('/admin/cerimonia/config', { method: 'PUT', body: config, auth: true }),
  reorderReconhecimentos: (orderedIds) =>
    request('/admin/reconhecimentos/reorder', { method: 'PUT', body: { orderedIds }, auth: true }),

  // --- Fase 7: reset pós-ensaio (dupla confirmação no cliente) ---
  /** Limpa respostas/pontuações e devolve o jogo ao LOBBY (preserva cadastros). */
  resetGame: (confirm) =>
    request('/admin/game/reset', { method: 'POST', body: { confirm }, auth: true }),
};

export default api;
