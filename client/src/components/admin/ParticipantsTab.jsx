import { useMemo, useState } from 'react';
import { Loader2, Plus, Search, Trash2, Upload, UserCheck, Wifi, WifiOff } from 'lucide-react';

import api from '../../services/api.js';
import { contrastColor } from '../TeamSelector.jsx';

/**
 * Aba "Matrículas (~100)": cadastro individual + importação em massa
 * (colar lista) + tabela com busca/filtro dos colaboradores.
 */
export default function ParticipantsTab({ participants, onReload }) {
  const [matricula, setMatricula] = useState('');
  const [nome, setNome] = useState('');
  const [setor, setSetor] = useState('');
  const [bulk, setBulk] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return participants;
    return participants.filter((p) =>
      [p.matricula, p.name, p.sector, p.teamName, p.teamSigla]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [participants, search]);

  const onlineCount = participants.filter((p) => p.isOnline).length;

  async function handleAdd(event) {
    event.preventDefault();
    setError('');
    setFeedback('');

    if (!matricula.trim() || !nome.trim()) {
      setError('Informe a matrícula e o nome do colaborador.');
      return;
    }

    setSaving(true);
    try {
      await api.createAdminParticipant({ matricula, nome, setor });
      setFeedback(`Colaborador "${nome.trim()}" cadastrado.`);
      setMatricula('');
      setNome('');
      setSetor('');
      await onReload();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleBulk() {
    setError('');
    setFeedback('');

    if (!bulk.trim()) {
      setError('Cole a lista de colaboradores antes de importar.');
      return;
    }

    setImporting(true);
    try {
      const result = await api.bulkAdminParticipants({ text: bulk });
      setFeedback(
        `Importação concluída: ${result.inserted} inserido(s), ${result.ignored} ignorado(s)${
          result.invalid ? `, ${result.invalid} linha(s) inválida(s)` : ''
        }.`
      );
      setBulk('');
      await onReload();
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  async function remove(participant) {
    if (!window.confirm(`Remover ${participant.name} (${participant.matricula || 'sem matrícula'})?`)) return;
    setBusyId(participant.id);
    setError('');
    try {
      await api.deleteAdminParticipant(participant.id);
      await onReload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Cadastro individual */}
      <section className="card flex flex-col gap-4">
        <h2 className="display text-xl font-bold text-white">Cadastrar Colaborador</h2>
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <label className="flex flex-col gap-1 text-sm text-silver/80">
            Matrícula
            <input value={matricula} onChange={(e) => setMatricula(e.target.value)} className="field" placeholder="10013" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-silver/80 md:col-span-2">
            Nome
            <input value={nome} onChange={(e) => setNome(e.target.value)} className="field" placeholder="Nome completo" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-silver/80">
            Setor
            <input value={setor} onChange={(e) => setSetor(e.target.value)} className="field" placeholder="Operações - Pátio A" />
          </label>
          <button type="submit" className="btn-primary md:col-span-4" disabled={saving}>
            {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
            Adicionar Colaborador
          </button>
        </form>
      </section>

      {/* Importação em massa */}
      <section className="card flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-xl font-bold text-white">Importar em Massa (~100)</h2>
          <span className="text-xs text-silver/60">Uma pessoa por linha: <code>matrícula;nome;setor</code> ou <code>matrícula,nome,setor</code></span>
        </div>
        <textarea
          value={bulk}
          onChange={(e) => setBulk(e.target.value)}
          className="field min-h-[160px] resize-y font-mono text-sm"
          placeholder={'10013;Ana Beatriz Souza;Operações - Pátio A\n10014;Bruno Carvalho Lima;Manutenção - Área 2'}
        />
        <button type="button" onClick={handleBulk} className="btn-gold w-full sm:w-auto" disabled={importing}>
          {importing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
          Importar Lista
        </button>
      </section>

      {error && (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
      )}
      {feedback && (
        <p className="rounded-xl border border-safe/40 bg-safe/10 px-3 py-2 text-sm text-safe">{feedback}</p>
      )}

      {/* Tabela */}
      <section className="card flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="display text-xl font-bold text-white">Colaboradores</h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge border-night-600 bg-night-900/60 text-silver/80">
              <UserCheck className="h-3.5 w-3.5" /> {participants.length} cadastrado(s)
            </span>
            <span className="badge border-safe/50 bg-safe/10 text-safe">
              <Wifi className="h-3.5 w-3.5" /> {onlineCount} online
            </span>
          </div>
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-night-600 bg-night-900 px-3">
          <Search className="h-4 w-4 text-silver/50" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-transparent py-2 text-sm text-white outline-none"
            placeholder="Buscar por matrícula, nome, setor ou time..."
          />
        </label>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-silver/50">
                <th className="px-3 py-2">Matrícula</th>
                <th className="px-3 py-2">Nome</th>
                <th className="px-3 py-2">Setor</th>
                <th className="px-3 py-2">Time</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Pontos</th>
                <th className="px-3 py-2 text-center">Cartões</th>
                <th className="px-3 py-2 text-right">Ação</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-silver/60">
                    Nenhum colaborador encontrado.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="border-t border-night-600/60">
                    <td className="px-3 py-2 font-mono text-silver">{p.matricula || '—'}</td>
                    <td className="px-3 py-2 text-white">{p.name}</td>
                    <td className="px-3 py-2 text-silver/80">{p.sector || '—'}</td>
                    <td className="px-3 py-2">
                      {p.teamId ? (
                        <span
                          className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold"
                          style={{ backgroundColor: p.teamColor || '#2563EB', color: contrastColor(p.teamColor || '#2563EB') }}
                        >
                          {p.teamSigla || p.teamName}
                        </span>
                      ) : (
                        <span className="text-xs text-silver/50">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {p.isOnline ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-safe">
                          <Wifi className="h-3.5 w-3.5" /> Online
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-silver/50">
                          <WifiOff className="h-3.5 w-3.5" /> Offline
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right display text-lg font-bold text-electric-light">{p.points}</td>
                    <td className="px-3 py-2 text-center text-xs">
                      {p.yellowCards || p.redCards ? (
                        <span className="inline-flex gap-2">
                          {p.yellowCards > 0 && <span className="text-warning">{p.yellowCards} 🟨</span>}
                          {p.redCards > 0 && <span className="text-danger">{p.redCards} 🟥</span>}
                        </span>
                      ) : (
                        <span className="text-silver/50">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        title="Remover"
                        disabled={busyId === p.id}
                        onClick={() => remove(p)}
                        className="btn-ghost !px-2 !py-1.5 !text-danger"
                      >
                        {busyId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
