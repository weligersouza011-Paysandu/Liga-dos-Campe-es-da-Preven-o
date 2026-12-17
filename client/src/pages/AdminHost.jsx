import { useCallback, useEffect, useState } from 'react';
import { Loader2, Lock, LogOut, Radio, ShieldCheck, Users, Wifi, WifiOff } from 'lucide-react';

import LeagueHeader from '../components/LeagueHeader.jsx';
import BallDuo from '../components/BallDuo.jsx';
import AccessSwitch from '../components/AccessSwitch.jsx';
import SpinTab from '../components/admin/SpinTab.jsx';
import LivePlaylistTab from '../components/admin/LivePlaylistTab.jsx';
import ActivityFormTab from '../components/admin/ActivityFormTab.jsx';
import ParticipantsTab from '../components/admin/ParticipantsTab.jsx';
import CerimoniaTab from '../components/admin/CerimoniaTab.jsx';
import SorteioTab from '../components/admin/SorteioTab.jsx';
import api, { getToken, setToken } from '../services/api.js';
import socket from '../services/socket.js';

/** Abas da mesa de controle do ADM. */
const TABS = [
  { value: 'spin', label: 'Sorteio & Ranking' },
  { value: 'live', label: 'Ao Vivo & Playlist' },
  { value: 'form', label: 'Novo Desafio' },
  { value: 'participants', label: 'Matrículas (~100)' },
  { value: 'sorteio', label: 'Sorteio de Usuários' },
  { value: 'cerimonia', label: 'Cerimônia' },
];

/**
 * Mesa de Controle do ADM (Host).
 * Login + três abas: Ao Vivo & Playlist, Novo Desafio e Matrículas.
 */
export default function AdminHost() {
  const [authenticated, setAuthenticated] = useState(Boolean(getToken()));
  const [openAccess, setOpenAccess] = useState(false); // servidor sem login
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);

  const [teams, setTeams] = useState([]);
  const [totalOnline, setTotalOnline] = useState(0);
  const [totalRegistered, setTotalRegistered] = useState(0);
  const [gameState, setGameState] = useState(null);
  const [standings, setStandings] = useState(null); // Placar/destaques (Fase 6)
  const [connState, setConnState] = useState(socket.connected ? 'online' : 'offline');

  const [tab, setTab] = useState(() =>
    ['cerimonia', 'reconhecimentos'].includes(new URLSearchParams(window.location.search).get('aba')) ? 'cerimonia' : 'spin'
  );
  const [activities, setActivities] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [editingActivity, setEditingActivity] = useState(null);

  // --- Carregamentos -------------------------------------------------------
  const reloadActivities = useCallback(async () => {
    const data = await api.getAdminActivities();
    const list = data.activities || [];
    setActivities(list);
    return list;
  }, []);

  const reloadParticipants = useCallback(async () => {
    const data = await api.getAdminParticipants();
    const list = data.participants || [];
    setParticipants(list);
    return list;
  }, []);

  /** Recarrega o snapshot de times/totais + estado do jogo. */
  const reloadTeams = useCallback(async () => {
    const data = await api.getTeams();
    setTeams(data.teams || []);
    setTotalOnline(data.totalOnline ?? 0);
    setTotalRegistered(data.totalRegistered ?? 0);
    if (data.gameState) setGameState(data.gameState);
    return data;
  }, []);

  /** Após o reset pós-ensaio: recarrega cadastros, playlist, times e placar. */
  const handleAfterReset = useCallback(async () => {
    setStandings(null);
    await Promise.allSettled([
      reloadActivities(),
      reloadParticipants(),
      reloadTeams(),
      api.getStandings().then(setStandings),
    ]);
  }, [reloadActivities, reloadParticipants, reloadTeams]);

  // Ao abrir a tela, entra direto se o token salvo valer ou se não houver login.
  useEffect(() => {
    const saved = getToken();
    api.me().then(
      (data) => {
        setOpenAccess(Boolean(data.open));
        setAuthenticated(true);
      },
      () => {
        if (!saved) return;
        setToken(null);
        setAuthenticated(false);
      }
    );
  }, []);

  // Conexão, assinatura dos eventos e carga inicial após autenticar.
  useEffect(() => {
    if (!authenticated) return undefined;

    const applySnapshot = (snapshot) => {
      if (!snapshot) return;
      setTeams(snapshot.teams || []);
      setTotalOnline(snapshot.totalOnline ?? 0);
      setTotalRegistered(snapshot.totalRegistered ?? 0);
    };
    const onTeams = (snapshot) => applySnapshot(snapshot);
    const onState = (state) => setGameState(state);
    const onStandings = (payload) => setStandings(payload);
    const onAdminError = (payload) => setError(payload?.error || 'Erro na operação.');

    // Reentra na sala `admin` e revisa o estado a cada (re)conexão.
    const onConnect = () => {
      setConnState('online');
      socket.emit('admin:join');
      api
        .getTeams()
        .then((data) => {
          applySnapshot(data);
          if (data.gameState) setGameState(data.gameState);
        })
        .catch(() => {});
      api.getStandings().then(setStandings).catch(() => {});
    };
    const onDisconnect = () => setConnState('offline');
    const onReconnectAttempt = () => setConnState('reconnecting');

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('reconnect_attempt', onReconnectAttempt);
    socket.on('teams:updated', onTeams);
    socket.on('game:state', onState);
    socket.on('game:phase', onState);
    socket.on('game:activity', onState);
    socket.on('standings:updated', onStandings);
    socket.on('admin:error', onAdminError);

    if (!socket.connected) socket.connect();
    else onConnect();

    api
      .getTeams()
      .then((data) => {
        applySnapshot(data);
        if (data.gameState) setGameState(data.gameState);
      })
      .catch(() => {});

    api.getStandings().then(setStandings).catch(() => {});

    reloadActivities().catch((err) => setError(err.message));
    reloadParticipants().catch((err) => setError(err.message));

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('reconnect_attempt', onReconnectAttempt);
      socket.off('teams:updated', onTeams);
      socket.off('game:state', onState);
      socket.off('game:phase', onState);
      socket.off('game:activity', onState);
      socket.off('standings:updated', onStandings);
      socket.off('admin:error', onAdminError);
    };
  }, [authenticated, reloadActivities, reloadParticipants]);

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { token } = await api.login(username, password);
      setToken(token);
      setAuthenticated(true);
      setPassword('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    setToken(null);
    setAuthenticated(false);
    setTeams([]);
    setGameState(null);
    setStandings(null);
    setActivities([]);
    setParticipants([]);
    setEditingActivity(null);
    setTab('live');
    setFeedback('');
    setError('');
  }

  function handleEditActivity(activity) {
    setEditingActivity(activity);
    setFeedback('');
    setTab('form');
  }

  function handleSaved(message) {
    const wasEditing = Boolean(editingActivity?.id);
    setEditingActivity(null);
    setFeedback(message);
    setError('');
    reloadActivities().catch((err) => setError(err.message));
    if (wasEditing) setTab('live');
  }

  if (!authenticated) {
    return (
      <main className="mx-auto flex min-h-full w-full max-w-md items-center justify-center p-5">
        <form onSubmit={handleLogin} className="card flex w-full flex-col gap-4">
          <LeagueHeader size="sm" shine />
          <BallDuo />
          <AccessSwitch active="adm" />
          <div className="flex items-center gap-2 border-t border-night-600 pt-4 text-gold">
            <Lock className="h-5 w-5" />
            <h2 className="display text-lg font-bold">Mesa de Controle do ADM</h2>
          </div>

          <label className="flex flex-col gap-1 text-sm text-silver/80">
            Usuário / Matrícula
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="field"
              autoComplete="username"
              placeholder="admin"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-silver/80">
            Senha
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field"
              autoComplete="current-password"
              placeholder="••••••••"
            />
          </label>

          {error && (
            <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
          )}

          <button type="submit" className="btn-primary btn-shine w-full" disabled={loading}>
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ShieldCheck className="h-5 w-5" />}
            {loading ? 'Entrando...' : 'Acessar Mesa de Controle'}
          </button>
        </form>
      </main>
    );
  }

  const onlineTeams = teams.filter((t) => t.fans > 0).length;

  return (
    <main className="mx-auto flex min-h-full w-full max-w-[100rem] flex-col gap-5 p-5">
      <LeagueHeader
        size="md"
        right={
          <div className="flex items-center gap-2">
            {connState === 'online' ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-safe">
                <Wifi className="h-4 w-4" /> online
              </span>
            ) : connState === 'reconnecting' ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
                <Wifi className="h-4 w-4 animate-pulse" /> reconectando…
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-danger">
                <WifiOff className="h-4 w-4" /> offline
              </span>
            )}
            {!openAccess && (
              <button type="button" onClick={handleLogout} className="btn-ghost !px-3 !py-2 text-sm">
                <LogOut className="h-4 w-4" />
                Sair
              </button>
            )}
          </div>
        }
      />

      {/* Resumo */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card flex items-center gap-4">
          <Users className="h-9 w-9 text-safe" />
          <div>
            <p className="display text-4xl font-bold text-white">{totalOnline}</p>
            <p className="text-xs uppercase tracking-widest text-silver/60">Participantes online</p>
          </div>
        </div>
        <div className="card flex items-center gap-4">
          <ShieldCheck className="h-9 w-9 text-electric-light" />
          <div>
            <p className="display text-4xl font-bold text-white">{totalRegistered}</p>
            <p className="text-xs uppercase tracking-widest text-silver/60">Total cadastrado</p>
          </div>
        </div>
        <div className="card flex items-center gap-4">
          <Radio className="h-9 w-9 text-gold" />
          <div>
            <p className="display text-4xl font-bold text-white">{onlineTeams}</p>
            <p className="text-xs uppercase tracking-widest text-silver/60">Times com torcida</p>
          </div>
        </div>
      </section>

      {/* Abas */}
      <nav className="flex flex-wrap gap-2 rounded-2xl border border-night-600 bg-night-800/60 p-2">
        {TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => {
              setTab(item.value);
              if (item.value !== 'form') setEditingActivity(null);
            }}
            className={`display flex-1 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === item.value ? 'bg-electric text-white shadow-glow' : 'text-silver/70 hover:bg-night-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {feedback && (
        <p className="rounded-xl border border-safe/40 bg-safe/10 px-3 py-2 text-sm text-safe">{feedback}</p>
      )}
      {error && (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
      )}

      {tab === 'spin' && (
        <SpinTab
          gameState={gameState}
          standings={standings}
          activities={activities}
          totalOnline={totalOnline}
          onReloadActivities={reloadActivities}
          onAfterReset={handleAfterReset}
        />
      )}

      {tab === 'live' && (
        <LivePlaylistTab
          gameState={gameState}
          standings={standings}
          activities={activities}
          onReloadActivities={reloadActivities}
          onEditActivity={handleEditActivity}
          onAfterReset={handleAfterReset}
        />
      )}

      {tab === 'form' && (
        <ActivityFormTab
          editing={editingActivity}
          onSaved={handleSaved}
          onCancelEdit={() => {
            setEditingActivity(null);
            setTab('live');
          }}
        />
      )}

      {tab === 'participants' && (
        <ParticipantsTab participants={participants} onReload={reloadParticipants} />
      )}

      {tab === 'sorteio' && <SorteioTab participants={participants} />}

      {tab === 'cerimonia' && <CerimoniaTab />}
    </main>
  );
}
