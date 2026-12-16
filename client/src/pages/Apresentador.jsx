import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Clock, Loader2, MonitorPlay, Pause, Plus, ScrollText, Trophy, Megaphone, Wifi, WifiOff, AlertTriangle } from 'lucide-react';

import api from '../services/api.js';
import { criarSocketCerimonia } from '../services/cerimoniaSocket.js';
import { indiceDe, montarPassos, partesDaFala, pendente } from '../components/reconhecimentos/roteiro.js';
import '../components/reconhecimentos/cerimonia-tema.css';

const nomes = (it) => (it.tipo === 'FASE' ? it.premiado : (it.homenageados || []).map((h) => h.nome).filter(Boolean).join(' e '));

function rotuloPasso(p) {
  if (!p) return '';
  if (p.k === 'abertura') return 'Abertura automática (logo)';
  if (p.k === 'final') return 'Encerramento automático (Parabéns a todos)';
  if (p.k === 'fase') return (p.item.frases || []).length ? 'Título da fase (frases a seguir)' : 'Tela da fase';
  if (p.k === 'frase') return `Frase ${p.n + 1} de ${p.item.frases.length}: “${p.item.frases[p.n]}”`;
  if (p.k === 'video') return 'Vídeo';
  if (p.k === 'suspense') return 'Suspense: só a categoria no telão';
  return 'Revelação do(s) homenageado(s)';
}

/**
 * Modo apresentador: segunda janela (notebook) sincronizada com o telão.
 * Mostra a fala privada, o próximo item e controla o telão. Os avisos internos
 * do organizador não aparecem aqui nem no telão.
 */
export default function Apresentador() {
  const [items, setItems] = useState([]);
  const [config, setConfig] = useState({ aberturaAuto: false, encerramentoAuto: false });
  const [pos, setPos] = useState(null);
  const [online, setOnline] = useState(false);
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const socketRef = useRef(null);
  const cadeia = useRef({ base: null, last: null });

  const carregar = useCallback(async () => {
    try {
      const data = await api.getReconhecimentos();
      setItems(data.items || []);
      setConfig({ aberturaAuto: data.config?.aberturaAuto === true, encerramentoAuto: data.config?.encerramentoAuto === true });
      setErro('');
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    const sock = criarSocketCerimonia();
    socketRef.current = sock;
    sock.on('connect', () => setOnline(true));
    sock.on('disconnect', () => setOnline(false));
    sock.on('estado', (e) => e && setPos({ itemId: e.itemId, sub: e.sub }));
    sock.on('lista', carregar);
    return () => sock.disconnect();
  }, [carregar]);

  const passos = useMemo(() => montarPassos(items, { config }), [items, config]);
  const idx = indiceDe(passos, pos);
  const passo = passos[idx];
  const proximo = passos[idx + 1];
  const proximoItem = passos.slice(idx + 1).find((p) => p.itemId !== passo?.itemId);
  const pendentes = items.filter(pendente);

  const ir = useCallback((p) => {
    if (!p) return;
    const nova = { itemId: p.itemId, sub: p.sub };
    setPos(nova);
    socketRef.current?.emit('ir', nova);
  }, []);

  const mover = useCallback((d) => ir(passos[idx + d]), [ir, passos, idx]);

  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); mover(1); }
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); mover(-1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mover]);

  // ---- incluir reconhecimento na hora (logo após o ponto atual, sem perder o lugar)
  const [nova, setNova] = useState({ categoria: '', n1: '', n2: '' });
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState('');

  async function incluir(e) {
    e.preventDefault();
    setMsg('');
    if (!nova.categoria.trim()) return setMsg('Informe a categoria.');
    const atual = typeof passo?.itemId === 'number' ? passo.itemId : null;
    if (cadeia.current.base !== atual) cadeia.current = { base: atual, last: atual };
    setSalvando(true);
    try {
      const hom = [nova.n1, nova.n2].map((n) => n.trim()).filter(Boolean).map((nome) => ({ nome }));
      const data = await api.createReconhecimento({ tipo: 'RECONHECIMENTO', categoria: nova.categoria, homenageados: hom, depoisDe: cadeia.current.last || undefined });
      cadeia.current.last = data.criadoId;
      setItems(data.items || []);
      setNova({ categoria: '', n1: '', n2: '' });
      setMsg(hom.length ? 'Incluído logo após o item atual. O ponto da apresentação foi mantido.' : 'Incluído como PENDENTE (sem nome): será pulado até receber um nome.');
    } catch (err) {
      setMsg(err.message);
    } finally {
      setSalvando(false);
    }
  }

  if (carregando) {
    return <div className="cer-tema cer-pres flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;
  }
  if (erro && !items.length) {
    return (
      <div className="cer-tema cer-pres flex flex-col items-center justify-center gap-4 text-center">
        <p className="cer-erro max-w-xl"><AlertTriangle className="h-5 w-5" /><span>{erro} Abra esta janela pela mesma conta de ADM da mesa de controle.</span></p>
        <Link to="/admin?aba=cerimonia" className="cer-btn cer-btn-primary">Voltar para a Cerimônia</Link>
      </div>
    );
  }
  if (!passos.length) {
    return <div className="cer-tema cer-pres flex items-center justify-center text-center text-xl">Roteiro vazio (ou só com itens pendentes). Monte-o na aba Cerimônia.</div>;
  }

  const item = passo?.item;
  const fala = item?.fala || '';

  return (
    <div className="cer-tema cer-pres">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img src="/omega-logo.png" alt="Omega Service" className="h-10 rounded-lg bg-white p-1" />
          <div>
            <h1 className="cer-h cer-h-ouro text-xl">Modo apresentador</h1>
            <p className="cer-sub">Passo {idx + 1} de {passos.length}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendentes.length > 0 && <span className="cer-pill cer-pill-off"><Clock className="h-3.5 w-3.5" />{pendentes.length} pendente(s) pulado(s)</span>}
          <span className={`cer-pill ${online ? 'cer-pill-ok' : 'cer-pill-off'}`}>{online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}{online ? 'Sincronizado' : 'Sem conexão'}</span>
          <button type="button" className="cer-btn cer-btn-ghost !py-1.5" onClick={() => window.open('/cerimonia/apresentar', 'cerimonia-telao')}>
            <MonitorPlay className="h-4 w-4" /> Abrir telão
          </button>
        </div>
      </header>

      <div className="cer-pres-grid">
        <div className="flex flex-col gap-4">
          <section className="cer-panel">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {item && (item.tipo === 'FASE'
                ? <span className="cer-chip cer-chip-fase"><Megaphone className="h-3.5 w-3.5" />Fase</span>
                : <span className="cer-chip cer-chip-rec"><Trophy className="h-3.5 w-3.5" />Reconhecimento</span>)}
              {item?.horario && <span className="cer-pill"><Clock className="h-3.5 w-3.5" />{item.horario}</span>}
              <span className="cer-sub">{rotuloPasso(passo)}</span>
            </div>
            <h2 className="cer-h text-3xl leading-tight">{item ? item.categoria : rotuloPasso(passo)}</h2>
            {item && nomes(item) && <p className="cer-pres-nome mt-2">{nomes(item)}{item.tipo === 'FASE' && item.cargo ? <span className="cer-sub ml-3 text-base font-semibold">{item.cargo}</span> : null}</p>}
          </section>

          <section className="cer-panel">
            <h3 className="cer-sub mb-2 flex items-center gap-2 font-bold uppercase tracking-wider"><ScrollText className="h-4 w-4" />Fala do mestre de cerimônias (não aparece no telão)</h3>
            {fala ? (
              <p className="cer-fala">
                {partesDaFala(fala).map((p, i) => (p.cena ? <span key={i} className="cer-cena">{p.t}</span> : <span key={i}>{p.t}</span>))}
              </p>
            ) : (
              <p className="cer-sub">Sem fala cadastrada para este passo.</p>
            )}
          </section>

          <div className="flex flex-wrap gap-3">
            <button type="button" className="cer-btn cer-btn-ghost cer-btn-lg" onClick={() => mover(-1)} disabled={idx === 0}><ChevronLeft className="h-6 w-6" /> Voltar</button>
            <button type="button" className="cer-btn cer-btn-primary cer-btn-lg flex-1" onClick={() => mover(1)} disabled={idx === passos.length - 1}>Avançar <ChevronRight className="h-6 w-6" /></button>
            {passo?.k === 'video' && (
              <button type="button" className="cer-btn cer-btn-ghost cer-btn-lg" onClick={() => socketRef.current?.emit('video', { acao: 'alternar' })}><Pause className="h-5 w-5" /> Play/Pausa do vídeo</button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <section className="cer-panel">
            <h3 className="cer-sub mb-2 font-bold uppercase tracking-wider">Próximo</h3>
            {proximo ? (
              <p className="mb-2 text-sm">{rotuloPasso(proximo)}{proximo.itemId === passo?.itemId ? '' : ''}</p>
            ) : <p className="cer-sub mb-2">Fim do roteiro.</p>}
            {proximoItem && (
              <div className="rounded-lg border p-2" style={{ borderColor: 'var(--cer-line)' }}>
                <p className="cer-sub text-xs uppercase">Próximo item</p>
                <p className="font-bold">{proximoItem.item ? proximoItem.item.categoria : rotuloPasso(proximoItem)}</p>
                {proximoItem.item && nomes(proximoItem.item) && <p style={{ color: 'var(--cer-gold-light)' }}>{nomes(proximoItem.item)}</p>}
                {proximoItem.item?.horario && <p className="cer-sub text-sm">{proximoItem.item.horario}</p>}
              </div>
            )}
          </section>

          <section className="cer-panel">
            <h3 className="cer-sub mb-2 flex items-center gap-2 font-bold uppercase tracking-wider"><Plus className="h-4 w-4" />Incluir reconhecimento agora</h3>
            <form onSubmit={incluir} className="flex flex-col gap-2">
              <input className="cer-field" placeholder="Categoria" value={nova.categoria} onChange={(e) => setNova((s) => ({ ...s, categoria: e.target.value }))} />
              <input className="cer-field" placeholder="Homenageado(a)" value={nova.n1} onChange={(e) => setNova((s) => ({ ...s, n1: e.target.value }))} />
              <input className="cer-field" placeholder="Segundo(a) homenageado(a) (opcional)" value={nova.n2} onChange={(e) => setNova((s) => ({ ...s, n2: e.target.value }))} />
              <button type="submit" className="cer-btn cer-btn-primary !py-2" disabled={salvando}>{salvando && <Loader2 className="h-4 w-4 animate-spin" />} Incluir após o item atual</button>
              {msg && <p className="cer-sub text-sm" role="status">{msg}</p>}
              <p className="cer-sub text-xs">Entra logo depois do item em que você está e a apresentação continua de onde estava. Fotos: edite na aba Cerimônia.</p>
            </form>
          </section>

          <section className="cer-panel">
            <h3 className="cer-sub mb-2 font-bold uppercase tracking-wider">Ir para</h3>
            <div className="flex max-h-[42vh] flex-col gap-1 overflow-auto">
              {items.map((it, i) => {
                const pend = pendente(it);
                const primeiro = passos.find((p) => p.itemId === it.id);
                return (
                  <button key={it.id} type="button" disabled={pend} className={`cer-lista-item ${passo?.itemId === it.id ? 'cer-atual' : ''}`} onClick={() => ir(primeiro)}>
                    <span className="cer-num">{i + 1}</span>
                    {it.tipo === 'FASE' ? <Megaphone className="h-4 w-4 shrink-0" /> : <Trophy className="h-4 w-4 shrink-0" style={{ color: 'var(--cer-gold)' }} />}
                    <span className="min-w-0 flex-1 truncate">{it.categoria}{nomes(it) ? ` · ${nomes(it)}` : ''}</span>
                    {pend && <span className="cer-pill cer-pill-off">Pendente</span>}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
