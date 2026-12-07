/**
 * Fases do jogo (espelham as PHASES do backend) e rótulos de exibição.
 * Compartilhado por PlayerMobile, TvScreen e AdminHost.
 */
export const PHASES = [
  { value: 'LOBBY', label: 'Lobby', hint: 'Aguardando o Host liberar a próxima rodada', tone: 'silver' },
  { value: 'IN_ROUND', label: 'Rodada em Andamento', hint: 'Responda agora no seu celular', tone: 'electric' },
  { value: 'VAR_REVIEW', label: 'Revisão do VAR', hint: 'Respostas em análise pela banca', tone: 'warning' },
  { value: 'LEADERBOARD', label: 'Placar', hint: 'Confira a classificação no telão', tone: 'gold' },
  { value: 'FINAL_TIEBREAKER', label: 'Desempate Final', hint: 'Disputa decisiva em andamento', tone: 'danger' },
  { value: 'PODIUM', label: 'Pódio', hint: 'Cerimônia de premiação', tone: 'gold' },
];

/** Classes de cor (texto/borda) associadas ao tom de cada fase. */
export const TONE_CLASSES = {
  silver: 'border-silver/40 bg-silver/10 text-silver',
  electric: 'border-electric/50 bg-electric/10 text-electric-light',
  warning: 'border-warning/50 bg-warning/10 text-warning',
  gold: 'border-gold/50 bg-gold/10 text-gold',
  danger: 'border-danger/50 bg-danger/10 text-danger',
};

/** Retorna os dados de exibição de uma fase (fallback: LOBBY). */
export function phaseInfo(phase) {
  const key = String(phase || '').toUpperCase();
  return PHASES.find((p) => p.value === key) || PHASES[0];
}
