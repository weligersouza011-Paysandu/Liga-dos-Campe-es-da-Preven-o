import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Volume2, VolumeX, X } from 'lucide-react';

import api from '../services/api.js';
import Palco from '../components/reconhecimentos/Palco.jsx';
import Confete from '../components/reconhecimentos/Confete.jsx';
import FitText from '../components/reconhecimentos/FitText.jsx';
import Foto from '../components/reconhecimentos/Foto.jsx';
import { EMBLEMAS } from '../components/reconhecimentos/Emblemas.jsx';
import { liberarAudio, tocar } from '../components/reconhecimentos/somPremiacao.js';
import '../components/reconhecimentos/cerimonia-tema.css';
import '../components/reconhecimentos/reconhecimentos.css';

const TRAVA_MS = 550; // evita que cliques rápidos pulem telas
const VOLTA = '/admin?aba=cerimonia';

/**
 * Sequência na ordem do roteiro. Fase = 1 tela; reconhecimento = suspense + revelação.
 * Abertura/encerramento automáticos seguem os interruptores e não entram em prévia de 1 item.
 */
function montarPassos(items, soUm, config) {
  const p = [];
  if (!soUm && config.aberturaAuto) p.push({ tipo: 'abertura' });
  items.forEach((it, i) => {
    if (it.tipo === 'FASE') p.push({ tipo: 'fase', i });
    else p.push({ tipo: 'suspense', i }, { tipo: 'revelacao', i });
  });
  if (!soUm && config.encerramentoAuto) p.push({ tipo: 'final' });
  return p;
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
      style={{ height: altura, padding: '1.2vmin', boxShadow: '0 0 0 0.5vmin #f2c14e, 0 0 6vmin rgba(255,200,100,.55)' }}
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
      <p className="rc-in rc-selo" style={{ '--d': '1.5s', '--t': '1.2s', fontSize: 'clamp(18px, 5vmin, 72px)', letterSpacing: '0.35em' }}>
        Cerimônia de Reconhecimentos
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
            <FitText max={15} min={3} className="rc-titulo font-extrabold uppercase">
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

function Fase({ item }) {
  const { w, h } = useViewport();
  const vertical = w / h < 1 || w < 760;
  const temFoto = Boolean(item.foto);
  const esquerda = temFoto && !vertical;
  const { premiado: nome, cargo, info } = item;
  const outros = Boolean(nome || cargo || info);
  return (
    <div className="rc-tela !p-0">
      <div className="rc-fase-brilho" />
      <div className={`rc-fase ${temFoto ? 'com-foto' : 'sem-foto'}`}>
        {temFoto && (
          <div className="rc-fase-foto">
            <div>
              <Foto foto={item.foto} nome={nome} x={item.fotoX} y={item.fotoY} zoom={item.fotoZoom} semAvatar />
            </div>
          </div>
        )}
        <div className="rc-fase-texto">
          <div className="rc-fase-titulo">
            <FitText esquerda={esquerda} max={temFoto ? 11 : outros ? 16 : 22} min={2.4} className="rc-prata rc-titulo">
              {item.categoria}
            </FitText>
          </div>
          {outros && <div className="rc-fase-barra" />}
          {nome && (
            <div className="rc-fase-item" style={{ '--d': '0.95s', height: '10vh' }}>
              <FitText esquerda={esquerda} max={6.5} min={2} className="font-extrabold text-white">{nome}</FitText>
            </div>
          )}
          {cargo && (
            <div className="rc-fase-item" style={{ '--d': '1.15s', height: '5vh' }}>
              <FitText esquerda={esquerda} max={3.2} min={1.5} className="rc-fase-cargo">{cargo}</FitText>
            </div>
          )}
          {info && (
            <div className="rc-fase-item" style={{ '--d': '1.35s', height: '15vh' }}>
              <FitText esquerda={esquerda} max={3.6} min={1.6} className="rc-fase-info">{info}</FitText>
            </div>
          )}
        </div>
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
          <FitText max={4} min={1.6} className="rc-selo !tracking-[0.2em] font-bold uppercase">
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
  const temGaleria = items.length > 0;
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
        {temGaleria && <div className="rc-galeria rc-in" style={{ '--d': '1s', '--sz': `${sz}px` }}>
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
        </div>}
      </div>
    </>
  );
}

export default function Apresentacao() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const soId = Number(params.get('item')) || null; // prévia de um item
  const deId = Number(params.get('de')) || null; // começar a partir de um item

  const [estado, setEstado] = useState('carregando'); // carregando | ok | vazio | erro
  const [erro, setErro] = useState('');
  const [items, setItems] = useState([]);
  const [config, setConfig] = useState({ aberturaAuto: true, encerramentoAuto: true });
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
        const cfg = { aberturaAuto: data.config?.aberturaAuto !== false, encerramentoAuto: data.config?.encerramentoAuto !== false };
        setConfig(cfg);
        setItems(lista);
        if (deId && !soId) {
          const k = montarPassos(lista, false, cfg).findIndex((x) => x.i !== undefined && lista[x.i].id === deId);
          if (k > 0) setIdx(k);
        }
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
  }, [soId, deId]);

  const passos = useMemo(() => montarPassos(items, Boolean(soId), config), [items, soId, config]);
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
    tocar({ abertura: 'abertura', final: 'final', suspense: 'suspense', fase: 'abertura' }[passo.tipo] || 'revelacao');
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
      <div className="rc-root cer-tema">
        <Palco intensidade={0.5} />
        <div className="rc-tela gap-6">
          {estado === 'carregando' && <p className="rc-selo text-xl">Preparando a cerimônia…</p>}
          {estado === 'vazio' && (
            <>
              <p className="text-4xl font-black uppercase text-white">Nada para apresentar ainda</p>
              <p className="max-w-xl text-lg" style={{ color: "var(--cer-mute)" }}>Monte o roteiro na aba Cerimônia e volte aqui.</p>
            </>
          )}
          {estado === 'erro' && (
            <>
              <p className="text-3xl font-black uppercase text-white">Não foi possível carregar</p>
              <p className="cer-erro max-w-xl text-lg"><AlertTriangle className="h-5 w-5" /><span>{erro || 'Verifique a conexão.'} Entre pela mesa de controle e abra a apresentação de lá.</span></p>
            </>
          )}
          {estado !== 'carregando' && (
            <Link to={VOLTA} className="cer-btn cer-btn-primary cer-btn-lg" onClick={() => document.fullscreenElement && document.exitFullscreen?.()}>
              Voltar para a Cerimônia
            </Link>
          )}
        </div>
      </div>
    );
  }

  const total = passos.length;
  return (
    <div
      className={`rc-root cer-tema ${parado ? 'rc-idle' : ''}`}
      onClick={() => mover(1)}
      role="presentation"
    >
      <Palco intensidade={passo.tipo === 'suspense' ? 1.2 : 1} />

      {/* key força a remontagem: cada tela reinicia sua animação do zero */}
      <div key={idx} className="absolute inset-0">
        {passo.tipo === 'abertura' && <Abertura />}
        {passo.tipo === 'suspense' && <Suspense item={items[passo.i]} />}
        {passo.tipo === 'fase' && <Fase item={items[passo.i]} />}
        {passo.tipo === 'revelacao' && <Revelacao item={items[passo.i]} indice={items.slice(0, passo.i).filter((x) => x.tipo !== 'FASE').length} />}
        {passo.tipo === 'final' && <Encerramento items={items.filter((x) => x.tipo !== 'FASE')} />}
      </div>

      <div className="rc-progresso" style={{ width: `${((idx + 1) / total) * 100}%` }} />

      <div className="rc-ctrl bottom-4 left-4 flex items-center gap-2">
        <button type="button" className="rc-btn" aria-label="Voltar" onClick={parar(() => mover(-1))} disabled={idx === 0} style={{ opacity: idx === 0 ? 0.4 : 1 }}>
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button type="button" className="rc-btn" aria-label="Avançar" onClick={parar(() => mover(1))} disabled={idx === total - 1} style={{ opacity: idx === total - 1 ? 0.4 : 1 }}>
          <ChevronRight className="h-6 w-6" />
        </button>
        <span className="ml-2 text-sm font-semibold tabular-nums text-white/90">{idx + 1} / {total}</span>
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
