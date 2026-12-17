import { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, RotateCcw, Trophy, Users } from 'lucide-react';

import Confetti from '../Confetti.jsx';

/** Pontos de cada face do dado, numa grade 3x3 (índices 0..8). */
const PONTOS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
/** Rotação do cubo [x, y] que deixa cada face virada para a frente. */
const FACE_FRENTE = { 1: [0, 0], 6: [0, 180], 3: [0, -90], 4: [0, 90], 2: [-90, 0], 5: [90, 0] };
const POSICAO_FACE = {
  1: 'rotateY(0deg)',
  6: 'rotateY(180deg)',
  3: 'rotateY(90deg)',
  4: 'rotateY(-90deg)',
  2: 'rotateX(90deg)',
  5: 'rotateX(-90deg)',
};
const TAM = 150; // lado do dado (px)
const DURACAO_MS = 3400;

/** Inteiro aleatório em [0, n) com gerador criptográfico (sorteio justo). */
function aleatorio(n) {
  const a = new Uint32Array(1);
  const limite = 0x100000000 - (0x100000000 % n);
  do crypto.getRandomValues(a); while (a[0] >= limite);
  return a[0] % n;
}

function Face({ n }) {
  return (
    <div
      className="absolute grid grid-cols-3 grid-rows-3 gap-[6%] rounded-2xl border-2 border-white/80 bg-gradient-to-br from-white to-slate-200 p-[14%] shadow-inner"
      style={{ width: TAM, height: TAM, transform: `${POSICAO_FACE[n]} translateZ(${TAM / 2}px)`, backfaceVisibility: 'hidden' }}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="flex items-center justify-center">
          {PONTOS[n].includes(i) && <span className="block h-full w-full rounded-full bg-night-900 shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)]" style={{ maxWidth: '100%', aspectRatio: '1' }} />}
        </span>
      ))}
    </div>
  );
}

/**
 * Aba "Sorteio de usuários": gira um dado e, quando ele para, revela o nome
 * de um colaborador sorteado entre os cadastrados (ou só os online).
 */
export default function SorteioTab({ participants }) {
  const [soOnline, setSoOnline] = useState(false);
  const [semRepetir, setSemRepetir] = useState(true);
  const [rolando, setRolando] = useState(false);
  const [rot, setRot] = useState({ x: -20, y: 25, ms: 0 });
  const [vistoso, setVistoso] = useState(null); // nome piscando durante o giro
  const [vencedor, setVencedor] = useState(null);
  const [historico, setHistorico] = useState([]);
  const [aviso, setAviso] = useState('');
  const timers = useRef([]);

  useEffect(() => () => timers.current.forEach((t) => { clearTimeout(t); clearInterval(t); }), []);

  const jaSorteados = useMemo(() => new Set(historico.map((h) => h.matricula)), [historico]);
  const base = useMemo(() => (soOnline ? participants.filter((p) => p.isOnline) : participants), [participants, soOnline]);
  const elegiveis = useMemo(
    () => (semRepetir ? base.filter((p) => !jaSorteados.has(p.matricula)) : base),
    [base, semRepetir, jaSorteados]
  );

  function sortear() {
    if (rolando) return;
    setAviso('');
    if (!elegiveis.length) {
      setAviso(
        base.length
          ? 'Todos já foram sorteados. Limpe o histórico ou desmarque "Não repetir".'
          : soOnline
            ? 'Nenhum participante online no momento.'
            : 'Não há colaboradores cadastrados.'
      );
      return;
    }
    const escolhido = elegiveis[aleatorio(elegiveis.length)];
    const face = 1 + aleatorio(6);
    const [fx, fy] = FACE_FRENTE[face];
    setVencedor(null);
    setRolando(true);
    // várias voltas completas em cada eixo + a face final virada para a frente
    setRot({ x: fx + 360 * (4 + aleatorio(3)), y: fy + 360 * (5 + aleatorio(3)), ms: DURACAO_MS });
    // nomes piscando, cada vez mais devagar
    let passo = 0;
    const piscar = () => {
      setVistoso(base[aleatorio(base.length)].name);
      passo += 1;
      const prox = 70 + passo * passo * 1.6;
      if (passo * 70 < DURACAO_MS - 250) timers.current.push(setTimeout(piscar, prox));
    };
    piscar();
    timers.current.push(
      setTimeout(() => {
        setRolando(false);
        setVistoso(null);
        setVencedor({ ...escolhido, face });
        setHistorico((h) => [{ ...escolhido, hora: new Date() }, ...h]);
        // zera o ângulo acumulado (sem animar) para o próximo giro partir da face atual
        setRot({ x: fx, y: fy, ms: 0 });
      }, DURACAO_MS)
    );
  }

  const nomeExibido = rolando ? vistoso : vencedor?.name;

  return (
    <section className="grid gap-5 lg:grid-cols-[1fr_20rem]">
      <div className="card relative flex min-h-[34rem] flex-col items-center justify-between gap-6 overflow-hidden text-center">
        {vencedor && !rolando && <Confetti key={vencedor.matricula + historico.length} count={70} />}

        <div className="flex w-full flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-silver/80">
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={soOnline} onChange={(e) => setSoOnline(e.target.checked)} disabled={rolando} />
            Só quem está online
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={semRepetir} onChange={(e) => setSemRepetir(e.target.checked)} disabled={rolando} />
            Não repetir sorteados
          </label>
          <span className="flex items-center gap-1 text-silver/60">
            <Users className="h-4 w-4" /> {elegiveis.length} no sorteio
          </span>
        </div>

        {/* dado 3D */}
        {/* a sombra (filter) fica fora: filter no elemento 3D achataria o cubo */}
        <div style={{ perspective: 900, height: TAM + 40, filter: 'drop-shadow(0 18px 18px rgba(0,0,0,0.45))' }} className="flex items-center justify-center">
          <div
            style={{
              width: TAM,
              height: TAM,
              position: 'relative',
              transformStyle: 'preserve-3d',
              transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)`,
              transition: rot.ms ? `transform ${rot.ms}ms cubic-bezier(0.15, 0.7, 0.2, 1)` : 'none',
            }}
            aria-label={vencedor ? `Dado parou no ${vencedor.face}` : 'Dado'}
          >
            {[1, 2, 3, 4, 5, 6].map((n) => <Face key={n} n={n} />)}
          </div>
        </div>

        {/* nome sorteado */}
        <div className="flex min-h-[7.5rem] w-full flex-col items-center justify-center gap-1 px-2">
          {nomeExibido ? (
            <>
              <p
                className={`display max-w-full break-words font-black uppercase leading-tight ${
                  rolando ? 'text-3xl text-silver/60 sm:text-4xl' : 'text-4xl text-gold sm:text-6xl'
                }`}
              >
                {nomeExibido}
              </p>
              {!rolando && vencedor && (
                <p className="text-sm text-silver/70">
                  Matrícula {vencedor.matricula}
                  {vencedor.sector ? ` • ${vencedor.sector}` : ''}
                  {vencedor.teamName ? ` • ${vencedor.teamName}` : ''}
                </p>
              )}
            </>
          ) : (
            <p className="text-lg text-silver/50">Clique em “Girar o dado” para sortear um colaborador.</p>
          )}
        </div>

        {aviso && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{aviso}</p>}

        <button type="button" onClick={sortear} disabled={rolando} className="btn-gold display flex items-center gap-2 px-8 py-3 text-lg disabled:opacity-60">
          <Dices className="h-6 w-6" />
          {rolando ? 'Girando…' : vencedor ? 'Girar de novo' : 'Girar o dado'}
        </button>
      </div>

      <aside className="card flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="display flex items-center gap-2 text-lg font-bold text-white">
            <Trophy className="h-5 w-5 text-gold" /> Sorteados
          </h3>
          {historico.length > 0 && (
            <button
              type="button"
              onClick={() => { setHistorico([]); setVencedor(null); setAviso(''); }}
              disabled={rolando}
              className="flex items-center gap-1 text-xs text-silver/70 hover:text-white disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Limpar
            </button>
          )}
        </div>
        {historico.length === 0 ? (
          <p className="text-sm text-silver/50">Ninguém sorteado ainda.</p>
        ) : (
          <ol className="flex max-h-[28rem] flex-col gap-1.5 overflow-y-auto pr-1">
            {historico.map((h, i) => (
              <li key={`${h.matricula}-${h.hora.getTime()}`} className="flex items-center gap-2 rounded-lg bg-night-800/70 px-3 py-2 text-sm">
                <span className="display w-6 text-right font-bold text-gold">{historico.length - i}º</span>
                <span className="min-w-0 flex-1 truncate text-white">{h.name}</span>
                <span className="text-xs text-silver/50">{h.matricula}</span>
              </li>
            ))}
          </ol>
        )}
      </aside>
    </section>
  );
}
