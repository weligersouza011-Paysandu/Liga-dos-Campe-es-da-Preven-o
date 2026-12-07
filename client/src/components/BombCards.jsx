import { useState } from 'react';
import { Bomb, ShieldCheck } from 'lucide-react';

import api from '../services/api.js';

/** As 3 cartas do Desafio. O servidor decide se a escolhida é a bomba. */
export default function BombCards({ participantId, onPicked }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick(carta) {
    setBusy(true);
    setError('');
    try {
      const { card } = await api.pickCard(participantId, carta);
      onPicked(card);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="card anim-pop flex flex-col items-center gap-4 text-center">
      <p className="display text-2xl font-bold text-white">Escolha uma carta</p>
      <p className="text-sm text-silver/80">Duas salvam você. Uma é a carta bomba!</p>
      <div className="grid w-full grid-cols-3 gap-3">
        {[1, 2, 3].map((carta) => (
          <button
            key={carta}
            type="button"
            disabled={busy}
            onClick={() => pick(carta)}
            aria-label={`Carta ${carta}`}
            className="display flex aspect-[2/3] items-center justify-center rounded-2xl border-4 border-white bg-gradient-to-br from-fuchsia-500 to-indigo-600 text-5xl font-bold text-white shadow-xl transition active:scale-95 disabled:opacity-60"
          >
            ?
          </button>
        ))}
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}

/** Resultado da carta, exibido acima do desafio. */
export function CardResult({ card }) {
  if (!card) return null;
  return card.bomba ? (
    <div className="anim-slam flex items-center gap-4 rounded-3xl border-4 border-white bg-red-700 p-5 text-white">
      <Bomb className="h-14 w-14 shrink-0" />
      <div>
        <p className="display text-2xl font-bold">CARTA BOMBA!</p>
        <p className="font-bold">Vá à frente: {card.prenda}.</p>
        <p className="text-sm">{card.paga ? 'Prenda paga: +10 pontos!' : 'Pagou a prenda, ganha 10 pontos.'}</p>
      </div>
    </div>
  ) : (
    <div className="anim-pop flex items-center gap-3 rounded-3xl bg-emerald-700 p-4 font-bold text-white">
      <ShieldCheck className="h-8 w-8 shrink-0" /> Você se salvou! Agora responda o desafio.
    </div>
  );
}
