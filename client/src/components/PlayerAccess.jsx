import { useState } from 'react';
import { Loader2, LogIn, UserPlus } from 'lucide-react';

import api from '../services/api.js';

const DISCIPLINAS = ['Andaime', 'Civil', 'Elétrica', 'Mecânica', 'Transporte', 'Qualidade', 'SSMA', 'Planejamento'];

/** Entrada do jogador: só a matrícula. "Criar minha conta" para quem é novo. */
export default function PlayerAccess({ onEnter }) {
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ matricula: '', nome: '', empresa: 'Omega', outra: '', disciplina: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = creating
        ? await api.register({
            matricula: form.matricula,
            nome: form.nome,
            empresa: form.empresa === 'Omega' ? 'Omega' : form.outra,
            disciplina: form.disciplina,
          })
        : await api.enter(form.matricula);
      onEnter(data);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card anim-intro flex flex-col gap-3" style={{ '--d': '750ms' }}>
      <h2 className="display text-center text-2xl font-bold text-white">
        {creating ? 'Criar minha conta' : 'Entrar no quiz'}
      </h2>

      <input
        value={form.matricula}
        onChange={set('matricula')}
        placeholder="Matrícula"
        aria-label="Matrícula"
        autoComplete="off"
        required
        maxLength={40}
        className="field display text-center text-2xl font-bold"
      />

      {creating && (
        <>
          <input value={form.nome} onChange={set('nome')} placeholder="Nome e sobrenome" aria-label="Nome" autoComplete="name" required minLength={3} maxLength={80} className="field" />

          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Empresa">
            {['Omega', 'Outra'].map((op) => (
              <button
                key={op}
                type="button"
                role="radio"
                aria-checked={form.empresa === op}
                onClick={() => setForm((prev) => ({ ...prev, empresa: op }))}
                className={`rounded-full border-2 py-2 font-bold ${form.empresa === op ? 'border-white bg-white text-night-900' : 'border-white/30 text-white'}`}
              >
                {op === 'Omega' ? 'Sou da Omega' : 'Outra empresa'}
              </button>
            ))}
          </div>
          {form.empresa === 'Outra' && (
            <input value={form.outra} onChange={set('outra')} placeholder="Nome da empresa" aria-label="Nome da empresa" required maxLength={60} className="field" />
          )}

          <select value={form.disciplina} onChange={set('disciplina')} aria-label="Disciplina" required className="field">
            <option value="">Sua disciplina…</option>
            {DISCIPLINAS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </>
      )}

      {error && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      <button type="submit" className="btn-primary btn-shine w-full text-lg" disabled={busy}>
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : creating ? <UserPlus className="h-5 w-5" /> : <LogIn className="h-5 w-5" />}
        {creating ? 'Criar e jogar' : 'Entrar'}
      </button>

      <button
        type="button"
        onClick={() => {
          setCreating(!creating);
          setError('');
        }}
        className="btn-ghost w-full"
      >
        {creating ? 'Já tenho conta' : 'Criar minha conta'}
      </button>
    </form>
  );
}
