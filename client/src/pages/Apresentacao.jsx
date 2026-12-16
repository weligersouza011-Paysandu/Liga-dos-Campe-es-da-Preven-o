import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Volume2, VolumeX, X } from 'lucide-react';

import api from '../services/api.js';
import Palco from '../components/reconhecimentos/Palco.jsx';
import Confete from '../components/reconhecimentos/Confete.jsx';
import FitText from '../components/reconhecimentos/FitText.jsx';
import Foto from '../components/reconhecimentos/Foto.jsx';
import { EMBLEMAS } from '../components/reconhecimentos/Emblemas.jsx';
import { liberarAudio, tocar } from '../components/reconhecimentos/somPremiacao.js';
import '../components/reconhecimentos/reconhecimentos.css';

const TRAVA_MS = 550; // evita que cliques rápidos pulem telas
const VOLTA = '/admin?aba=reconhecimentos';

/** Sequência: abertura, (suspense + revelação) por premiado, encerramento. */
function montarPassos(items, soUm) {
  if (soUm) return items.flatMap((_, i) => [{ tipo: 'suspense', i }, { tipo: 'revelacao', i }]);
  return [
    { tipo: 'abertura' },
    ...items.flatMap((_, i) => [{ tipo: 'suspense', i }, { tipo: 'revelacao', i }]),
    { tipo: 'final' },
  ];
}

/** Carrega e decodifica as fotos antes de começar (com limite de tempo). */
function precarregar(items) {
  const jobs = items
    .filter((it) => it.foto)
    .map(
      (it) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = img.onerror = () => resolve();
          img.src = it.foto;
          img.decode?.().then(resolve, resolve);
        })
    );
  return Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 8000))]);
}

function useViewport() {
  const [v, setV] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setV({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}

function Logo({ altura }) {
  return (
    <img
      src="/omega-logo.png"
      alt="Omega Service"
      className="rounded-3xl bg-white object-contain"
      style={{ height: altura, padding: '1.2vmin', boxShadow: '0 0 5vmin rgba(255,226,140,.45)' }}
    />
  );
}

function Abertura() {
  return (
    <div className="rc-tela gap-[3vh]">
      <div className="rc-in" style={{ '--d': '0.1s', '--t': '1.2s' }}>
        <Logo altura="17vh" />
      </div>
      <div className="rc-in" style={{ '--d': '0.7s', width: 'min(92vw, 1500px)', height: '16vh' }}>
        <FitText max={8} className="rc-prata">Liga dos Campeões da Prevenção</FitText>
      </div>
      <div className="rc-in rc-linha" style={{ '--d': '1.2s' }} />
      <p className="rc-in rc-selo rc-dourado" style={{ '--d': '1.5s', '--t': '1.2s', fontSize: 'clamp(22px, 6.2vmin, 90px)' }}>
        Reconhecimentos
      </p>
    </div>
  );
}

function Suspense({ item }) {
  return (
    <div className="rc-tela gap-[3vh]">
      <p className="rc-in rc-selo" style={{ '--d': '0.1s', fontSize: 'clamp(12px, 2.2vmin, 30px)' }}>
        Reconhecimento
      </p>
      <div style={{ width: 'min(90vw, 1600px)', height: '46vh' }}>
        <div className="rc-respira">
          <div className="rc-impacto h-full w-full">
            <FitText max={15} min={3} className="rc-dourado font-extrabold uppercase">
              {item.categoria}
            </FitText>
          </div>
        </div>
      </div>
      <div className="rc-in rc-linha" style={{ '--d': '0.9s' }} />
      <div className="rc-in flex gap-[1.6vmin]" style={{ '--d': '1.3s' }}>
        <span className="rc-ponto" />
        <span className="rc-ponto" style={{ animationDelay: '0.25s' }} />
        <span className="rc-ponto" style={{ animationDelay: '0.5s' }} />
      </div>
    </div>
  );
}

function Revelacao({ item, indice }) {
  const Emblema = EMBLEMAS[indice % EMBLEMAS.length];
  return (
    <>
      <div className="rc-flash" />
      <Confete atraso={1.0} />
      <div className="rc-tela gap-[2vh]" style={{ '--foto': 'min(40vh, 62vw)' }}>
        <div className="rc-in" style={{ '--d': '0.5s', width: 'min(90vw, 1400px)', height: '6.5vh' }}>
          <FitText max={4} min={1.6} className="rc-selo rc-dourado !tracking-[0.2em] font-bold uppercase">
            {item.categoria}
          </FitText>
        </div>
        <div className="rc-foto-wrap">
          <div className="rc-moldura">
            <div className="rc-moldura-in">
              <Foto foto={item.foto} nome={item.premiado} x={item.fotoX} y={item.fotoY} zoom={item.fotoZoom} />
            </div>
          </div>
          <div className="rc-emblema">
            <Emblema />
          </div>
        </div>
        <div className="rc-nome-in" style={{ width: 'min(92vw, 1600px)', height: '13vh' }}>
          <FitText max={9} min={2.4} className="font-extrabold text-white" style={{ textShadow: '0 0.6vmin 2.4vmin rgba(0,0,0,.7)' }}>
            {item.premiado}
          </FitText>
        </div>
        <p className="rc-parabens rc-dourado font-black uppercase" style={{ fontSize: 'clamp(24px, 6.5vmin, 96px)', letterSpacing: '0.06em' }}>
          Parabéns!
        </p>
      </div>
    </>
  );
}

function Encerramento({ items }) {
  const { w, h } = useViewport();
  const n = Math.max(1, items.length);
  const celula = Math.sqrt((w * 0.92 * h * 0.5) / n);
  const sz = Math.max(48, Math.min(280, celula * 0.7));
  return (
    <>
      <Confete atraso={0.6} />
      <div className="rc-tela gap-[2.4vh]">
        <div className="rc-in" style={{ '--d': '0.1s', width: 'min(92vw, 1500px)', height: '12vh' }}>
          <FitText max={9} className="rc-dourado font-black uppercase">Parabéns a todos!</FitText>
        </div>
        <div className="rc-in" style={{ '--d': '0.6s' }}>
          <Logo altura="11vh" />
        </div>
        <div className="rc-galeria rc-in" style={{ '--d': '1s', '--sz': `${sz}px` }}>
          {items.map((it, i) => (
            <div key={it.id} className="rc-mini rc-in" style={{ '--d': `${1.1 + i * 0.07}s`, '--a': 'rc-fade' }}>
              <div className="rc-mini-foto">
                <div style={{ '--foto': `${sz}px` }}>
                  <Foto foto={it.foto} nome={it.premiado} x={it.fotoX} y={it.fotoY} zoom={it.fotoZoom} />
                </div>
              </div>
              <span className="rc-mini-nome" style={{ fontSize: Math.max(11, sz * 0.13) }}>{it.premiado}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export default function Apresentacao() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const soId = Number(params.get('item')) || null;

  const [estado, setEstado] = useState('carregando'); // carregando | ok | vazio | erro
  const [erro, setErro] = useState('');
  const [items, setItems] = useState([]);
  const [idx, setIdx] = useState(0);
  const [somLigado, setSomLigado] = useState(false);
  const [parado, setParado] = useState(false);
  const trava = useRef(0);

  // Carga + pré-carregamento das fotos.
  useEffect(() => {
    let vivo = true;
    api
      .getReconhecimentos()
      .then(async (data) => {
        const todos = data.items || [];
        const lista = soId ? todos.filter((x) => x.id === soId) : todos;
        if (!lista.length) return vivo && setEstado('vazio');
        await precarregar(lista);
        if (!vivo) return undefined;
        setItems(lista);
        return setEstado('ok');
      })
      .catch((e) => {
        if (!vivo) return;
        setErro(e.message);
        setEstado('erro');
      });
    return () => {
      vivo = false;
    };
  }, [soId]);

  const passos = useMemo(() => montarPassos(items, Boolean(soId)), [items, soId]);
  const passo = passos[idx];

  const sair = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    navigate(VOLTA);
  }, [navigate]);

  const mover = useCallback(
    (delta) => {
      const agora = performance.now();
      if (agora < trava.current) return;
      const alvo = idx + delta;
      if (alvo < 0) return;
      if (alvo >= passos.length) {
        if (delta > 0 && estado === 'ok') {
          trava.current = agora + TRAVA_MS;
        }
        return;
      }
      trava.current = agora + TRAVA_MS;
      setIdx(alvo);
    },
    [idx, passos.length, estado]
  );

  // Som acompanha cada tela (só se ligado).
  useEffect(() => {
    if (!somLigado || !passo) return;
    tocar(passo.tipo === 'abertura' ? 'abertura' : passo.tipo === 'final' ? 'final' : passo.tipo === 'suspense' ? 'suspense' : 'revelacao');
  }, [idx, somLigado]); // eslint-disable-line react-hooks/exhaustive-deps

  // Teclado de passador de slides.
  useEffect(() => {
    const onKey = (e) => {
      if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) {
        e.preventDefault();
        mover(1);
      } else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        mover(-1);
      } else if (e.key === 'Escape') sair();
      else if (e.key.toLowerCase() === 'm') setSomLigado((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mover, sair]);

  // Sair da tela cheia pelo Esc do navegador também encerra a apresentação.
  useEffect(() => {
    let entrou = Boolean(document.fullscreenElement);
    const on = () => {
      if (document.fullscreenElement) entrou = true;
      else if (entrou) navigate(VOLTA);
    };
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, [navigate]);

  // Controles e cursor somem quando o mouse para.
  useEffect(() => {
    let t;
    const acordar = () => {
      setParado(false);
      clearTimeout(t);
      t = setTimeout(() => setParado(true), 2500);
    };
    acordar();
    window.addEventListener('mousemove', acordar);
    window.addEventListener('touchstart', acordar, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('mousemove', acordar);
      window.removeEventListener('touchstart', acordar);
    };
  }, []);

  const alternarSom = (e) => {
    e.stopPropagation();
    if (!somLigado) liberarAudio();
    setSomLigado((v) => !v);
  };
  const parar = (fn) => (e) => {
    e.stopPropagation();
    fn(e);
  };

  if (estado !== 'ok') {
    return (
      <div className="rc-root">
        <Palco intensidade={0.5} />
        <div className="rc-tela gap-6">
          {estado === 'carregando' && <p className="rc-selo text-xl">Preparando a cerimônia…</p>}
          {estado === 'vazio' && (
            <>
              <p className="rc-dourado text-4xl font-black uppercase">Nada para apresentar ainda</p>
              <p className="max-w-xl text-lg text-silver/80">Cadastre o primeiro reconhecimento na aba Reconhecimentos e volte aqui.</p>
            </>
          )}
          {estado === 'erro' && (
            <>
              <p className="rc-dourado text-3xl font-black uppercase">Não foi possível carregar</p>
              <p className="max-w-xl text-lg text-silver/80">{erro || 'Verifique a conexão.'} Entre pela mesa de controle e abra a apresentação de lá.</p>
            </>
          )}
          {estado !== 'carregando' && (
            <Link to={VOLTA} className="btn-gold" onClick={() => document.fullscreenElement && document.exitFullscreen?.()}>
              Voltar para Reconhecimentos
            </Link>
          )}
        </div>
      </div>
    );
  }

  const total = passos.length;
  return (
    <div
      className={`rc-root ${parado ? 'rc-idle' : ''}`}
      onClick={() => mover(1)}
      role="presentation"
    >
      <Palco intensidade={passo.tipo === 'suspense' ? 1.2 : 1} />

      {/* key força a remontagem: cada tela reinicia sua animação do zero */}
      <div key={idx} className="absolute inset-0">
        {passo.tipo === 'abertura' && <Abertura />}
        {passo.tipo === 'suspense' && <Suspense item={items[passo.i]} />}
        {passo.tipo === 'revelacao' && <Revelacao item={items[passo.i]} indice={passo.i} />}
        {passo.tipo === 'final' && <Encerramento items={items} />}
      </div>

      <div className="rc-progresso" style={{ width: `${((idx + 1) / total) * 100}%` }} />

      <div className="rc-ctrl bottom-4 left-4 flex items-center gap-2">
        <button type="button" className="rc-btn" aria-label="Voltar" onClick={parar(() => mover(-1))} disabled={idx === 0} style={{ opacity: idx === 0 ? 0.4 : 1 }}>
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button type="button" className="rc-btn" aria-label="Avançar" onClick={parar(() => mover(1))} disabled={idx === total - 1} style={{ opacity: idx === total - 1 ? 0.4 : 1 }}>
          <ChevronRight className="h-6 w-6" />
        </button>
        <span className="ml-2 text-sm font-semibold tabular-nums text-silver/80">{idx + 1} / {total}</span>
      </div>
      <div className="rc-ctrl right-4 top-4 flex items-center gap-2">
        <button type="button" className="rc-btn" aria-label={somLigado ? 'Desligar som' : 'Ligar som'} aria-pressed={somLigado} onClick={alternarSom}>
          {somLigado ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </button>
        <button type="button" className="rc-btn" aria-label="Sair da apresentação (Esc)" onClick={parar(sair)}>
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
