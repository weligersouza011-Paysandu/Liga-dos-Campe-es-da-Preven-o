import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Volume2, VolumeX, X } from 'lucide-react';

import api from '../services/api.js';
import { criarSocketCerimonia } from '../services/cerimoniaSocket.js';
import Palco from '../components/reconhecimentos/Palco.jsx';
import { Abertura, Encerramento, Fase, Revelacao, Suspense, VideoTela } from '../components/reconhecimentos/Telas.jsx';
import { indiceDe, montarPassos } from '../components/reconhecimentos/roteiro.js';
import { liberarAudio, tocar } from '../components/reconhecimentos/somPremiacao.js';
import '../components/reconhecimentos/cerimonia-tema.css';
import '../components/reconhecimentos/reconhecimentos.css';

const TRAVA_MS = 550; // evita que cliques rápidos pulem telas
const VOLTA = '/admin?aba=cerimonia';

/** Carrega e decodifica as fotos antes de começar (com limite de tempo). */
function precarregar(items) {
  const fotos = items.flatMap((it) => [it.foto, ...(it.homenageados || []).map((h) => h.foto)]).filter(Boolean);
  const jobs = fotos.map(
    (src) =>
      new Promise((resolve) => {
        const img = new Image();
        img.onload = img.onerror = () => resolve();
        img.src = src;
        img.decode?.().then(resolve, resolve);
      })
  );
  return Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 8000))]);
}

/**
 * Telão da Cerimônia. Segue o roteiro; pula reconhecimentos pendentes; sincroniza a
 * posição com o modo apresentador (socket /cerimonia). Nunca recebe fala nem aviso.
 */
export default function Apresentacao() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const soId = Number(params.get('item')) || null; // prévia de um item
  const deId = Number(params.get('de')) || null; // começar a partir de um item

  const [estado, setEstado] = useState('carregando'); // carregando | ok | vazio | erro
  const [erro, setErro] = useState('');
  const [items, setItems] = useState([]);
  const [config, setConfig] = useState({ aberturaAuto: false, encerramentoAuto: false });
  const [pos, setPos] = useState(null);
  const [somLigado, setSomLigado] = useState(false);
  const [parado, setParado] = useState(false);
  const trava = useRef(0);
  const somAtual = useRef(null);
  const somEscolhido = useRef(false);
  const socketRef = useRef(null);
  const videoRef = useRef(null);
  const posRef = useRef(null);
  posRef.current = pos;

  const carregar = useCallback(async () => {
    const data = await api.getReconhecimentos('telao');
    const todos = data.items || [];
    const lista = soId ? todos.filter((x) => x.id === soId) : todos;
    await precarregar(lista);
    setItems(lista);
    setConfig({ aberturaAuto: data.config?.aberturaAuto === true, encerramentoAuto: data.config?.encerramentoAuto === true });
    return { lista, cfg: data.config };
  }, [soId]);

  const passos = useMemo(() => montarPassos(items, { soUm: Boolean(soId), config }), [items, soId, config]);
  const idx = indiceDe(passos, pos);
  const passo = passos[idx];

  // Carga inicial + posição de partida + socket.
  useEffect(() => {
    let vivo = true;
    let sock = null;
    carregar()
      .then(({ lista, cfg }) => {
        if (!vivo) return;
        const ps = montarPassos(lista, { soUm: Boolean(soId), config: { aberturaAuto: cfg?.aberturaAuto === true, encerramentoAuto: cfg?.encerramentoAuto === true } });
        if (!ps.length) return setEstado('vazio');
        let inicio = ps[0];
        if (deId && !soId) inicio = ps.find((p) => p.itemId === deId) || ps[0];
        setPos({ itemId: inicio.itemId, sub: inicio.sub });
        setEstado('ok');

        if (soId) return undefined; // prévia: sem sincronia
        sock = criarSocketCerimonia();
        socketRef.current = sock;
        let primeira = true;
        sock.on('connect', () => {
          // ao abrir o telão reinicia a posição; em reconexões, reafirma a atual
          sock.emit(primeira ? 'iniciar' : 'ir', primeira ? { itemId: inicio.itemId, sub: inicio.sub } : posRef.current);
          primeira = false;
        });
        sock.on('estado', (e) => e && setPos({ itemId: e.itemId, sub: e.sub }));
        sock.on('lista', () => carregar().catch(() => {}));
        sock.on('video', () => {
          const v = videoRef.current;
          if (v) { if (v.paused) v.play(); else v.pause(); }
        });
        return undefined;
      })
      .catch((e) => {
        if (!vivo) return;
        setErro(e.message);
        setEstado('erro');
      });
    return () => {
      vivo = false;
      sock?.disconnect();
    };
  }, [carregar, soId, deId]);

  const sair = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    navigate(VOLTA);
  }, [navigate]);

  const mover = useCallback(
    (delta) => {
      const agora = performance.now();
      if (agora < trava.current) return;
      const alvo = passos[idx + delta];
      if (!alvo) return;
      trava.current = agora + TRAVA_MS;
      const nova = { itemId: alvo.itemId, sub: alvo.sub };
      setPos(nova);
      socketRef.current?.emit('ir', nova);
    },
    [passos, idx]
  );

  // Som acompanha cada tela (só se ligado).
  // O rufar de tambores segue até o clique que revela; a comemoração toca ao aparecer o reconhecido.
  useEffect(() => {
    somAtual.current?.parar();
    somAtual.current = null;
    if (!somLigado || !passo) return;
    const m = { abertura: 'abertura', final: 'final', suspense: 'suspense', revelacao: 'revelacao', fase: 'abertura' };
    if (m[passo.k]) somAtual.current = tocar(m[passo.k]);
  }, [idx, somLigado]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => somAtual.current?.parar(), []);

  // O navegador só libera o áudio após um gesto: o primeiro clique/tecla liga o som (o botão desliga).
  useEffect(() => {
    const ligar = (e) => {
      if (somEscolhido.current) return;
      somEscolhido.current = true;
      if (e.key?.toLowerCase() === 'm') return; // a tecla M já alterna o som
      if (e.target?.closest?.('button, a')) return; // clique em botão: ele decide
      liberarAudio();
      setSomLigado(true);
    };
    window.addEventListener('keydown', ligar);
    window.addEventListener('pointerdown', ligar);
    return () => {
      window.removeEventListener('keydown', ligar);
      window.removeEventListener('pointerdown', ligar);
    };
  }, []);

  // Teclado de passador de slides.
  useEffect(() => {
    const onKey = (e) => {
      if (['ArrowRight', 'PageDown', 'Enter'].includes(e.key) || (e.key === ' ' && passo?.k !== 'video')) {
        e.preventDefault();
        mover(1);
      } else if (e.key === ' ' && passo?.k === 'video') {
        e.preventDefault();
        const v = videoRef.current;
        if (v) { if (v.paused) v.play(); else v.pause(); }
      } else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) {
        e.preventDefault();
        mover(-1);
      } else if (e.key === 'Escape') sair();
      else if (e.key.toLowerCase() === 'm') setSomLigado((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mover, sair, passo?.k]);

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
    somEscolhido.current = true;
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
              <p className="max-w-xl text-lg" style={{ color: 'var(--cer-mute)' }}>Monte o roteiro na aba Cerimônia (reconhecimentos pendentes não entram) e volte aqui.</p>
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
  // a fase e suas frases compartilham a mesma tela (só entram as linhas novas)
  const chaveTela = passo.k === 'fase' || passo.k === 'frase' ? `${passo.itemId}-fase` : `${passo.itemId}-${passo.sub}`;
  const premiados = items.filter((x) => x.tipo !== 'FASE').flatMap((x) => (x.homenageados || []).filter((h) => h.nome));
  const indiceRec = (item) => items.filter((x) => x.tipo !== 'FASE' && x.homenageados?.some((h) => h.nome)).findIndex((x) => x.id === item.id);

  return (
    <div className={`rc-root cer-tema ${parado ? 'rc-idle' : ''}`} onClick={() => mover(1)} role="presentation">
      <Palco intensidade={passo.k === 'suspense' ? 1.2 : 1} />

      {/* key força a remontagem: cada tela reinicia sua animação do zero */}
      <div key={chaveTela} className="absolute inset-0">
        {passo.k === 'abertura' && <Abertura />}
        {(passo.k === 'fase' || passo.k === 'frase') && <Fase item={passo.item} frasesAte={passo.k === 'frase' ? passo.n : -1} />}
        {passo.k === 'video' && <VideoTela item={passo.item} videoRef={videoRef} />}
        {passo.k === 'suspense' && <Suspense item={passo.item} />}
        {passo.k === 'revelacao' && <Revelacao item={passo.item} indice={Math.max(0, indiceRec(passo.item))} />}
        {passo.k === 'final' && <Encerramento pessoas={premiados} />}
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
