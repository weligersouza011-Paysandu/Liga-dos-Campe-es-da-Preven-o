import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowDown, ArrowUp, Copy, Eye, GripVertical, ImagePlus, Loader2, Megaphone, Pencil, Play, PlayCircle, Trash2, Trophy, X,
} from 'lucide-react';

import api from '../../services/api.js';
import Foto from '../reconhecimentos/Foto.jsx';
import '../reconhecimentos/cerimonia-tema.css';
import '../reconhecimentos/reconhecimentos.css';

const VAZIO = { tipo: 'RECONHECIMENTO', categoria: '', premiado: '', cargo: '', info: '', foto: null, fotoX: 50, fotoY: 50, fotoZoom: 1 };
const MAX_LADO = 900;

/** Reduz a imagem escolhida para um JPEG leve (cabe no limite do servidor). */
async function comprimir(file) {
  if (!file.type.startsWith('image/')) throw new Error('Escolha um arquivo de imagem.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => no(new Error('Não foi possível ler a imagem.'));
      i.src = url;
    });
    const k = Math.min(1, MAX_LADO / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let q = 0.86;
    let out = c.toDataURL('image/jpeg', q);
    while (out.length > 600_000 && q > 0.4) {
      q -= 0.12;
      out = c.toDataURL('image/jpeg', q);
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Erro({ children }) {
  return (
    <p className="cer-erro" role="alert">
      <AlertTriangle className="h-5 w-5" />
      <span>{children}</span>
    </p>
  );
}

/** Prévia de enquadramento: arraste para ajustar; sliders como alternativa. Fase = retrato, reconhecimento = círculo. */
function Enquadrador({ form, setForm }) {
  const drag = useRef(null);
  const clamp = (v) => Math.min(100, Math.max(0, v));
  const fase = form.tipo === 'FASE';

  const onDown = (e) => {
    if (!form.foto) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, fx: form.fotoX, fy: form.fotoY };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const f = 0.35 / form.fotoZoom;
    setForm((s) => ({ ...s, fotoX: clamp(d.fx - (e.clientX - d.x) * f), fotoY: clamp(d.fy - (e.clientY - d.y) * f) }));
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className={`overflow-hidden border-4 ${fase ? 'h-48 w-[9.6rem] rounded-xl' : 'h-44 w-44 rounded-full'} ${form.foto ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
        style={{ borderColor: '#fff', background: 'var(--cer-red-deep)', '--foto': '176px' }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => { drag.current = null; }}
        title={form.foto ? 'Arraste para ajustar o enquadramento' : ''}
      >
        {fase && !form.foto ? (
          <div className="cer-vazio flex h-full w-full items-center justify-center p-3 text-center text-xs">Sem foto: a tela mostra só o letreiro</div>
        ) : (
          <Foto foto={form.foto} nome={form.premiado} x={form.fotoX} y={form.fotoY} zoom={form.fotoZoom} />
        )}
      </div>
      {form.foto && (
        <div className="grid w-full max-w-[16rem] gap-1 text-xs cer-sub">
          {[['Zoom', 'fotoZoom', 1, 3, 0.05], ['Horizontal', 'fotoX', 0, 100, 1], ['Vertical', 'fotoY', 0, 100, 1]].map(([rot, k, min, max, step]) => (
            <label key={k} className="flex items-center gap-2">
              <span className="w-16">{rot}</span>
              <input type="range" min={min} max={max} step={step} value={form[k]} onChange={(e) => setForm((s) => ({ ...s, [k]: Number(e.target.value) }))} className="flex-1" style={{ accentColor: 'var(--cer-red-light)' }} />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function Etiqueta({ fase }) {
  return fase ? (
    <span className="cer-chip cer-chip-fase"><Megaphone className="h-3.5 w-3.5" />Fase</span>
  ) : (
    <span className="cer-chip cer-chip-rec"><Trophy className="h-3.5 w-3.5" />Reconhecimento</span>
  );
}

/**
 * Aba "Cerimônia": roteiro único com FASES (momentos/falas) e RECONHECIMENTOS,
 * ordenável, com prévia e apresentação em tela cheia. Tema Omega isolado (.cer-tema).
 */
export default function CerimoniaTab() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [config, setConfig] = useState({ aberturaAuto: true, encerramentoAuto: true });
  const [carregando, setCarregando] = useState(true);
  const [form, setForm] = useState(VAZIO);
  const [editId, setEditId] = useState(null);
  const [formAberto, setFormAberto] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState('');
  const [arrastando, setArrastando] = useState(null);
  const [alvo, setAlvo] = useState(null);
  const arquivo = useRef(null);

  const aplicar = (data) => {
    if (data.items) setItems(data.items);
    if (data.config) setConfig(data.config);
  };

  const carregar = useCallback(async () => {
    try {
      aplicar(await api.getReconhecimentos());
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const abrirForm = (tipoOuItem) => {
    setErro('');
    if (typeof tipoOuItem === 'string') {
      setEditId(null);
      setForm({ ...VAZIO, tipo: tipoOuItem });
    } else {
      const it = tipoOuItem;
      setEditId(it.id);
      setForm({ tipo: it.tipo, categoria: it.categoria, premiado: it.premiado, cargo: it.cargo, info: it.info, foto: it.foto, fotoX: it.fotoX, fotoY: it.fotoY, fotoZoom: it.fotoZoom });
    }
    setFormAberto(true);
  };
  const fecharForm = () => { setFormAberto(false); setEditId(null); setForm(VAZIO); setErro(''); };

  async function escolherFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErro('');
    setLendo(true);
    try {
      const foto = await comprimir(file);
      setForm((s) => ({ ...s, foto, fotoX: 50, fotoY: 50, fotoZoom: 1 }));
    } catch (err) {
      setErro(err.message);
    } finally {
      setLendo(false);
    }
  }

  const fase = form.tipo === 'FASE';

  async function salvar(e) {
    e.preventDefault();
    setErro('');
    if (!form.categoria.trim()) return setErro(fase ? 'Informe o título do letreiro.' : 'Informe a categoria.');
    if (!fase && !form.premiado.trim()) return setErro('Informe o nome do premiado.');
    setSalvando(true);
    try {
      aplicar(editId ? await api.updateReconhecimento(editId, form) : await api.createReconhecimento(form));
      return fecharForm();
    } catch (err) {
      return setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(item) {
    const nome = item.tipo === 'FASE' ? `a fase "${item.categoria}"` : `o reconhecimento "${item.categoria}" (${item.premiado})`;
    if (!window.confirm(`Excluir ${nome}? Isso não pode ser desfeito.`)) return;
    try {
      aplicar(await api.deleteReconhecimento(item.id));
    } catch (err) {
      setErro(err.message);
    }
  }

  async function duplicar(item) {
    setErro('');
    try {
      aplicar(await api.duplicateReconhecimento(item.id));
    } catch (err) {
      setErro(err.message);
    }
  }

  async function reordenar(lista) {
    const anterior = items;
    setItems(lista);
    try {
      aplicar(await api.reorderReconhecimentos(lista.map((x) => x.id)));
    } catch (err) {
      setItems(anterior);
      setErro(err.message);
    }
  }

  const mover = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const l = [...items];
    [l[i], l[j]] = [l[j], l[i]];
    reordenar(l);
  };

  const soltar = (para) => {
    if (arrastando == null || arrastando === para) { setArrastando(null); setAlvo(null); return; }
    const l = [...items];
    const [mov] = l.splice(arrastando, 1);
    l.splice(para, 0, mov); // o item assume a posição da linha onde foi solto
    setArrastando(null);
    setAlvo(null);
    reordenar(l);
  };

  async function alternar(chave) {
    const novo = { ...config, [chave]: !config[chave] };
    setConfig(novo);
    try {
      aplicar(await api.saveCerimoniaConfig(novo));
    } catch (err) {
      setConfig(config);
      setErro(err.message);
    }
  }

  /** modo: 'tudo' | 'de' (a partir do item) | 'previa' (só o item). */
  const apresentar = (modo = 'tudo', id = null) => {
    if (modo !== 'previa') document.documentElement.requestFullscreen?.().catch(() => {});
    const q = modo === 'previa' ? `?item=${id}` : modo === 'de' ? `?de=${id}` : '';
    navigate(`/cerimonia/apresentar${q}`);
  };

  return (
    <div className="cer-tema cer-wrap">
      <section className="cer-panel flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="cer-h cer-h-ouro text-2xl">Cerimônia</h2>
          <p className="cer-sub">Monte o roteiro com fases e reconhecimentos, ordene e apresente em tela cheia no telão.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="cer-btn cer-btn-ghost" onClick={() => abrirForm('FASE')}>
            <Megaphone className="h-5 w-5" /> Adicionar fase
          </button>
          <button type="button" className="cer-btn cer-btn-ghost" onClick={() => abrirForm('RECONHECIMENTO')}>
            <Trophy className="h-5 w-5" /> Adicionar reconhecimento
          </button>
          <button type="button" className="cer-btn cer-btn-primary cer-btn-lg" disabled={!items.length} onClick={() => apresentar()}>
            <Play className="h-6 w-6" /> Apresentar
          </button>
        </div>
      </section>

      <section className="cer-panel flex flex-wrap items-center gap-x-8 gap-y-2">
        <span className="cer-sub font-bold uppercase tracking-wider">Telas automáticas com a logo</span>
        <label className="cer-switch">
          <input type="checkbox" checked={config.aberturaAuto} onChange={() => alternar('aberturaAuto')} /> Abertura no início
        </label>
        <label className="cer-switch">
          <input type="checkbox" checked={config.encerramentoAuto} onChange={() => alternar('encerramentoAuto')} /> Encerramento “Parabéns a todos!” no fim
        </label>
        <span className="cer-sub text-xs">Desligue se você criar essas fases no roteiro.</span>
      </section>

      {erro && !formAberto && <Erro>{erro}</Erro>}

      {formAberto && (
        <form onSubmit={salvar} className="cer-panel flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="cer-h flex items-center gap-3 text-lg">
              <Etiqueta fase={fase} />
              {editId ? 'Editar' : 'Novo'} {fase ? 'fase' : 'reconhecimento'}
            </h3>
            <button type="button" onClick={fecharForm} className="cer-icon-btn" aria-label="Fechar"><X className="h-5 w-5" /></button>
          </div>
          <div className="grid gap-5 md:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-3">
              <label className="cer-label">
                {fase ? 'Título do letreiro *' : 'Categoria *'}
                <input className="cer-field" value={form.categoria} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, categoria: e.target.value }))} placeholder={fase ? 'Palavra do Gestor' : 'Pessoa Mais Legal'} />
              </label>
              <label className="cer-label">
                {fase ? <>Nome da pessoa <span className="cer-opt">(opcional)</span></> : 'Nome do premiado *'}
                <input className="cer-field" value={form.premiado} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, premiado: e.target.value }))} placeholder="Nome completo" />
              </label>
              {fase && (
                <>
                  <label className="cer-label">
                    Cargo ou função <span className="cer-opt">(opcional)</span>
                    <input className="cer-field" value={form.cargo} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, cargo: e.target.value }))} placeholder="Gerente de Operações" />
                  </label>
                  <label className="cer-label">
                    Informação complementar <span className="cer-opt">(opcional, texto curto)</span>
                    <textarea className="cer-field" rows={2} value={form.info} maxLength={400} onChange={(e) => setForm((s) => ({ ...s, info: e.target.value }))} placeholder="Ex.: 15 anos de Omega" />
                  </label>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                <input ref={arquivo} type="file" accept="image/*" className="hidden" onChange={escolherFoto} />
                <button type="button" className="cer-btn cer-btn-ghost !py-2" onClick={() => arquivo.current?.click()} disabled={lendo}>
                  {lendo ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                  {form.foto ? 'Trocar foto' : fase ? 'Enviar foto (opcional)' : 'Enviar foto'}
                </button>
                {form.foto && (
                  <button type="button" className="cer-btn cer-btn-ghost !py-2" onClick={() => setForm((s) => ({ ...s, foto: null, fotoX: 50, fotoY: 50, fotoZoom: 1 }))}>
                    Remover foto
                  </button>
                )}
              </div>
              <p className="cer-sub text-xs">
                A foto é reduzida automaticamente.{' '}
                {fase ? 'Sem foto, a tela da fase mostra só o letreiro e as informações.' : 'Sem foto, a cerimônia mostra um avatar com as iniciais.'}
              </p>
            </div>
            <Enquadrador form={form} setForm={setForm} />
          </div>
          {erro && <Erro>{erro}</Erro>}
          <div className="flex gap-3">
            <button type="submit" className="cer-btn cer-btn-primary" disabled={salvando || lendo}>
              {salvando && <Loader2 className="h-5 w-5 animate-spin" />} {editId ? 'Salvar alterações' : 'Adicionar'}
            </button>
            <button type="button" className="cer-btn cer-btn-ghost" onClick={fecharForm}>Cancelar</button>
          </div>
        </form>
      )}

      <section className="cer-panel flex flex-col gap-2">
        {carregando && <p className="cer-sub flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p>}

        {!carregando && !items.length && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="cer-h text-xl">Roteiro vazio</p>
            <p className="cer-sub max-w-md">Comece pelo primeiro item: uma fase (ex.: “Palavra do Gestor”) ou um reconhecimento (ex.: “Pessoa Mais Legal”).</p>
            <div className="flex flex-wrap justify-center gap-3">
              <button type="button" className="cer-btn cer-btn-ghost" onClick={() => abrirForm('FASE')}><Megaphone className="h-5 w-5" /> Adicionar fase</button>
              <button type="button" className="cer-btn cer-btn-primary" onClick={() => abrirForm('RECONHECIMENTO')}><Trophy className="h-5 w-5" /> Adicionar reconhecimento</button>
            </div>
          </div>
        )}

        {items.map((it, i) => {
          const ehFase = it.tipo === 'FASE';
          return (
            <div
              key={it.id}
              draggable
              onDragStart={() => setArrastando(i)}
              onDragOver={(e) => { e.preventDefault(); setAlvo(i); }}
              onDragEnd={() => { setArrastando(null); setAlvo(null); }}
              onDrop={(e) => { e.preventDefault(); soltar(i); }}
              className={`cer-row ${ehFase ? 'cer-row-fase' : 'cer-row-rec'} ${arrastando === i ? 'cer-arrastando' : ''} ${alvo === i && arrastando != null && arrastando !== i ? (arrastando < i ? 'cer-alvo-baixo' : 'cer-alvo') : ''}`}
            >
              <GripVertical className="h-5 w-5 shrink-0 cursor-grab" style={{ color: 'var(--cer-mute)' }} aria-hidden="true" />
              <span className="cer-num">{i + 1}</span>
              <div className="w-[9.5rem] shrink-0"><Etiqueta fase={ehFase} /></div>
              {ehFase ? (
                it.foto && (
                  <div className="cer-thumb h-10 w-8 rounded-md" style={{ '--foto': '40px' }}>
                    <Foto foto={it.foto} nome={it.premiado} x={it.fotoX} y={it.fotoY} zoom={it.fotoZoom} semAvatar />
                  </div>
                )
              ) : (
                <div className="cer-thumb h-14 w-14 rounded-full" style={{ '--foto': '56px' }}>
                  <Foto foto={it.foto} nome={it.premiado} x={it.fotoX} y={it.fotoY} zoom={it.fotoZoom} />
                </div>
              )}
              <div className="min-w-[10rem] flex-1">
                <p className={`truncate ${ehFase ? 'text-base font-bold' : 'text-xs font-bold uppercase tracking-wider'}`} style={{ color: ehFase ? '#fff' : 'var(--cer-mute)' }}>{it.categoria}</p>
                {(it.premiado || it.cargo) && (
                  <p className={`truncate ${ehFase ? 'text-sm' : 'font-semibold'}`} style={{ color: ehFase ? 'var(--cer-mute)' : '#fff' }}>
                    {it.premiado}{it.premiado && it.cargo ? ' · ' : ''}{it.cargo}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button type="button" className="cer-icon-btn" aria-label="Subir" title="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp className="h-4 w-4" /></button>
                <button type="button" className="cer-icon-btn" aria-label="Descer" title="Descer" disabled={i === items.length - 1} onClick={() => mover(i, 1)}><ArrowDown className="h-4 w-4" /></button>
                <button type="button" className="cer-icon-btn" aria-label="Apresentar a partir daqui" title="Apresentar a partir daqui" onClick={() => apresentar('de', it.id)}><PlayCircle className="h-4 w-4" /></button>
                <button type="button" className="cer-icon-btn" aria-label="Ver prévia" title="Ver prévia" onClick={() => apresentar('previa', it.id)}><Eye className="h-4 w-4" /></button>
                <button type="button" className="cer-icon-btn" aria-label="Editar" title="Editar" onClick={() => abrirForm(it)}><Pencil className="h-4 w-4" /></button>
                <button type="button" className="cer-icon-btn" aria-label="Duplicar" title="Duplicar" onClick={() => duplicar(it)}><Copy className="h-4 w-4" /></button>
                <button type="button" className="cer-icon-btn cer-perigo" aria-label="Excluir" title="Excluir" onClick={() => excluir(it)}><Trash2 className="h-4 w-4" /><span>Excluir</span></button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
