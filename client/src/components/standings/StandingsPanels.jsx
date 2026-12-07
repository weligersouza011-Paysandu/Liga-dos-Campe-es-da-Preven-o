/**
 * Painéis reutilizáveis do Placar (Fase 6): ranking, Torcida Campeã, destaques,
 * pódio e alerta de empate. Compartilhados por TvScreen, PlayerMobile e a mesa
 * de controle do ADM para manter o mesmo visual em todas as telas.
 */
import { AlertTriangle, Crown, Handshake, Medal, ShieldCheck, Trophy, Users } from 'lucide-react';

import { contrastColor } from '../TeamSelector.jsx';

/** Medalha/cor simbólica por posição do pódio (1º, 2º, 3º). */
const PODIUM_META = {
  1: { emoji: '🥇', color: '#FBBF24', label: 'Campeão' },
  2: { emoji: '🥈', color: '#CBD5E1', label: 'Vice-Campeão' },
  3: { emoji: '🥉', color: '#CD7F32', label: '3º Lugar' },
};

/** Escudo compacto do Time do Coração com contraste automático. */
export function TeamBadge({ team, className = '' }) {
  if (!team) return <span className="text-xs text-silver/50">—</span>;
  const color = team.color || '#2563EB';
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold ${className}`}
      style={{ backgroundColor: color, color: contrastColor(color) }}
    >
      {team.sigla || team.name}
    </span>
  );
}

/**
 * Ranking geral individual.
 * @param {{ ranking: Array, limit?: number, highlightId?: string, size?: 'sm'|'md'|'lg', animate?: boolean }} props
 */
export function RankingTable({ ranking = [], limit = 10, highlightId = null, size = 'md', animate = false }) {
  const rows = ranking.slice(0, limit);
  const textRank = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-sm' : 'text-base';
  const textName = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-sm' : 'text-base';
  const textPts = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-lg' : 'text-xl';

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-night-600 bg-night-900/60 p-4 text-sm text-silver/70">
        Ainda não há pontuação registrada.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {rows.map((entry, index) => {
        const isMe = highlightId && entry.id === highlightId;
        const isLeader = entry.rank === 1;
        return (
          <li
            key={entry.id}
            style={animate ? { '--i': index } : undefined}
            className={`${animate ? 'anim-row' : ''} ${isMe ? 'anim-glow' : ''} flex items-center gap-3 rounded-xl border p-3 ${
              isMe
                ? 'border-electric/60 bg-electric/10'
                : isLeader
                  ? 'border-gold/50 bg-gold/5'
                  : 'border-night-600 bg-night-900/60'
            }`}
          >
            <span
              className={`display flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-bold ${textRank} ${
                isLeader ? 'border-gold bg-gold text-night-900' : 'border-night-600 bg-night-800 text-silver'
              }`}
            >
              {entry.rank}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className={`display truncate font-semibold text-white ${textName}`}>{entry.nome}</span>
              <span className="flex flex-wrap items-center gap-2 text-xs text-silver/60">
                <TeamBadge team={entry.team} />
                {entry.matricula ? <span className="font-mono">{entry.matricula}</span> : null}
                {entry.sem_cartoes ? (
                  <span className="text-safe">sem cartões</span>
                ) : (
                  <span>
                    {entry.yellow_cards > 0 && <span className="text-warning">{entry.yellow_cards} 🟨 </span>}
                    {entry.red_cards > 0 && <span className="text-danger">{entry.red_cards} 🟥</span>}
                  </span>
                )}
              </span>
            </div>
            <span className={`display shrink-0 font-bold text-electric-light ${textPts}`}>{entry.points}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Placar das Torcidas (média de pontos por torcedor ativo).
 * @param {{ torcida: { champion: object|null, ranking: Array }, limit?: number, size?: 'sm'|'md'|'lg', animate?: boolean }} props
 */
export function TorcidaPanel({ torcida, limit = 5, size = 'md', animate = false }) {
  const list = (torcida?.ranking || []).filter((t) => t.fansCount > 0).slice(0, limit);
  const championId = torcida?.champion?.id ?? null;
  const textName = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-sm' : 'text-lg';
  const textAvg = size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-lg' : 'text-2xl';

  if (list.length === 0) {
    return (
      <p className="rounded-xl border border-night-600 bg-night-900/60 p-4 text-sm text-silver/70">
        Nenhuma torcida cadastrada ainda.
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {list.map((team, index) => {
        const isChampion = team.id === championId;
        return (
          <li
            key={team.id}
            style={animate ? { '--i': index } : undefined}
            className={`${animate ? 'anim-row' : ''} flex items-center gap-3 rounded-xl border p-3 ${
              isChampion ? 'border-gold/60 bg-gold/10' : 'border-night-600 bg-night-900/60'
            }`}
          >
            {isChampion ? <Crown className="h-6 w-6 shrink-0 text-gold" /> : <TeamBadge team={team} />}
            <div className="flex min-w-0 flex-1 flex-col">
              <span className={`display truncate font-bold text-white ${textName}`}>{team.name}</span>
              <span className="text-xs text-silver/60">
                {team.activeFans > 0 ? `${team.activeFans} torcedor(es) ativo(s)` : 'aguardando respostas'}
                {team.accuracyRate > 0 ? ` · ${team.accuracyRate}% de acerto` : ''}
              </span>
            </div>
            <div className="shrink-0 text-right">
              <span className={`display block font-bold text-electric-light ${textAvg}`}>{team.avgPointsPerFan}</span>
              <span className="text-[11px] uppercase tracking-widest text-silver/50">pts / torcedor</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Cartão de destaque genérico (ícone + rótulo + conteúdo). */
function HighlightCard({ icon: Icon, label, tone, children }) {
  return (
    <div className={`card flex flex-col gap-2 border ${tone}`}>
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5" />
        <p className="text-xs uppercase tracking-widest text-silver/70">{label}</p>
      </div>
      {children}
    </div>
  );
}

/** Resumo dos destaques simbólicos (MVP, Fair Play, Regra de Ouro, cartões). */
export function HighlightsPanel({ highlights, size = 'md' }) {
  const h = highlights || {};
  const nameCls = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-sm' : 'text-lg';

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <HighlightCard icon={Trophy} label="Craque da Prevenção (MVP)" tone="border-gold/50 bg-gold/5 text-gold">
        {h.mvp ? (
          <div className="flex flex-col gap-1">
            {h.mvp.participants.map((p) => (
              <span key={p.id} className={`display font-bold text-white ${nameCls}`}>
                {p.nome}
              </span>
            ))}
            <span className="text-xs text-silver/60">{h.mvp.points} pontos</span>
          </div>
        ) : (
          <span className="text-sm text-silver/60">Sem pontuação ainda.</span>
        )}
      </HighlightCard>

      <HighlightCard
        icon={ShieldCheck}
        label="Rei da Regra de Ouro"
        tone="border-electric/50 bg-electric/5 text-electric-light"
      >
        {h.reiRegraOuro ? (
          <div className="flex flex-col gap-1">
            <span className={`display font-bold text-white ${nameCls}`}>{h.reiRegraOuro.participant.nome}</span>
            <span className="text-xs text-silver/60">
              {h.reiRegraOuro.acertos}/{h.reiRegraOuro.total} acertos em Regras de Ouro
            </span>
          </div>
        ) : (
          <span className="text-sm text-silver/60">Nenhum acerto registrado.</span>
        )}
      </HighlightCard>

      <HighlightCard icon={Handshake} label="Fair Play (Zero Cartões)" tone="border-safe/50 bg-safe/5 text-safe">
        {h.fairPlay && h.fairPlay.length > 0 ? (
          <ul className="flex flex-col gap-0.5">
            {h.fairPlay.slice(0, 3).map((p) => (
              <li key={p.id} className="truncate text-sm text-white">
                {p.nome} <span className="text-silver/50">· {p.points} pts</span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-sm text-silver/60">Ninguém com cartão zero ainda.</span>
        )}
      </HighlightCard>

      <HighlightCard icon={Users} label="Cartões da partida" tone="border-warning/50 bg-warning/5 text-warning">
        <div className="flex items-center gap-3">
          <span className={`display font-bold text-white ${nameCls}`}>{h.cards?.yellowCards ?? 0} 🟨</span>
          <span className={`display font-bold text-white ${nameCls}`}>{h.cards?.redCards ?? 0} 🟥</span>
        </div>
        <span className="text-xs text-silver/60">Total: {h.cards?.total ?? 0} cartões</span>
      </HighlightCard>
    </div>
  );
}

/** Pódio simbólico (1º, 2º e 3º lugares). */
export function PodiumPanel({ podium = [], size = 'md' }) {
  if (podium.length === 0) {
    return (
      <p className="rounded-xl border border-night-600 bg-night-900/60 p-4 text-sm text-silver/70">
        Pódio ainda não definido.
      </p>
    );
  }
  const heightCls = size === 'lg' ? 'h-40' : 'h-28';
  const nameCls = size === 'lg' ? 'text-3xl' : 'text-lg';

  return (
    <div className="flex items-end justify-center gap-3">
      {[podium[1], podium[0], podium[2]].filter(Boolean).map((entry) => {
        const meta = PODIUM_META[entry.rank] || PODIUM_META[3];
        const isFirst = entry.rank === 1;
        return (
          <div key={entry.id} className="flex w-full max-w-[220px] flex-col items-center gap-2">
            <Medal className="h-8 w-8" style={{ color: meta.color }} />
            <span className={`display text-center font-bold text-white ${nameCls}`}>{entry.nome}</span>
            <TeamBadge team={entry.team} />
            <div
              className={`flex w-full ${heightCls} flex-col items-center justify-center rounded-t-2xl border-t-4 bg-night-800/80 ${
                isFirst ? 'border-gold' : 'border-night-500'
              }`}
            >
              <span className="text-3xl">{meta.emoji}</span>
              <span className="display text-2xl font-bold text-white">{entry.points}</span>
              <span className="text-[11px] uppercase tracking-widest text-silver/60">{meta.label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Alerta de empate no topo + atalho para A Final (mesa de controle). */
export function TieAlert({ tie, onStartFinal }) {
  if (!tie?.hasTie) return null;
  return (
    <div className="card flex flex-col gap-3 border-warning/50 bg-warning/5">
      <div className="flex items-center gap-2 text-warning">
        <AlertTriangle className="h-6 w-6" />
        <p className="display text-lg font-bold">Empate na liderança — A Final necessária!</p>
      </div>
      <p className="text-sm text-silver/80">
        {tie.count} participantes empatados com <strong className="text-white">{tie.topPoints} pontos</strong>:
      </p>
      <ul className="flex flex-wrap gap-2">
        {tie.tiedParticipants.map((p) => (
          <li key={p.id} className="badge border-night-600 bg-night-900/60 text-silver/90">
            {p.nome} <TeamBadge team={p.team} className="ml-1" />
          </li>
        ))}
      </ul>
      {onStartFinal && (
        <button type="button" onClick={onStartFinal} className="btn-gold w-full sm:w-auto">
          <Trophy className="h-5 w-5" />
          Entrar em A Final (Desempate)
        </button>
      )}
    </div>
  );
}
