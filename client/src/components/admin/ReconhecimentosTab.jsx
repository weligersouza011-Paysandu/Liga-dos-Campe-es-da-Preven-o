import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Eye, GripVertical, ImagePlus, Loader2, Pencil, Play, Plus, Trash2, X } from 'lucide-react';

import api from '../../services/api.js';
import Foto from '../reconhecimentos/Foto.jsx';
import '../reconhecimentos/reconhecimentos.css';

const VAZIO = { categoria: '', premiado: '', foto: null, fotoX: 50, fotoY: 50, fotoZoom: 1 };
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

/** Círculo de prévia: arraste para enquadrar; sliders como alternativa. */
function Enquadrador({ form, setForm }) {
  const drag = useRef(null);
  const clamp = (v) => Math.min(100, Math.max(0, v));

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
        className={`h-44 w-44 overflow-hidden rounded-full border-4 border-gold/70 bg-night-900 shadow-trophy ${form.foto ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => { drag.current = null; }}
        title={form.foto ? 'Arraste para ajustar o enquadramento' : ''}
      >
        <Foto foto={form.foto} nome={form.premiado} x={form.fotoX} y={form.fotoY} zoom={form.fotoZoom} />
      </div>
      {form.foto && (
        <div className="grid w-full max-w-[16rem] gap-1 text-xs text-silver/70">
          {[['Zoom', 'fotoZoom', 1, 3, 0.05], ['Horizontal', 'fotoX', 0, 100, 1], ['Vertical', 'fotoY', 0, 100, 1]].map(([rot, k, min, max, step]) => (
            <label key={k} className="flex items-center gap-2">
              <span className="w-16">{rot}</span>
              <input type="range" min={min} max={max} step={step} value={form[k]} onChange={(e) => setForm((s) => ({ ...s, [k]: Number(e.target.value) }))} className="flex-1 accent-[#F2C14E]" />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Aba "Reconhecimentos": monta a lista da cerimônia (categoria, premiado, foto),
 * define a ordem e inicia a apresentação em tela cheia.
 */
export default function ReconhecimentosTab() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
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

  const carregar = useCallback(async () => {
    try {
      const data = await api.getReconhecimentos();
      setItems(data.items || []);
    } catch (e) {
      setErro(e.message);
    } finally {
      setCarregando(false);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const abrirForm = (item) => {
    setErro('');
    setEditId(item?.id ?? null);
    setForm(item ? { categoria: item.categoria, premiado: item.premiado, foto: item.foto, fotoX: item.fotoX, fotoY: item.fotoY, fotoZoom: item.fotoZoom } : VAZIO);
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

  async function salvar(e) {
    e.preventDefault();
    setErro('');
    if (!form.categoria.trim()) return setErro('Informe a categoria.');
    if (!form.premiado.trim()) return setErro('Informe o nome do premiado.');
    setSalvando(true);
    try {
      const data = editId ? await api.updateReconhecimento(editId, form) : await api.createReconhecimento(form);
      setItems(data.items || []);
      fecharForm();
    } catch (err) {
      setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(item) {
    if (!window.confirm(`Excluir o reconhecimento "${item.categoria}" (${item.premiado})? Isso não pode ser desfeito.`)) return;
    try {
      const data = await api.deleteReconhecimento(item.id);
      setItems(data.items || []);
    } catch (err) {
      setErro(err.message);
    }
  }

  async function reordenar(lista) {
    const anterior = items;
    setItems(lista);
    try {
      const data = await api.reorderReconhecimentos(lista.map((x) => x.id));
      setItems(data.items || lista);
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

  const apresentar = (id) => {
    if (id) return navigate(`/reconhecimentos/apresentar?item=${id}`);
    document.documentElement.requestFullscreen?.().catch(() => {});
    return navigate('/reconhecimentos/apresentar');
  };

  return (
    <div className="flex flex-col gap-5">
      <section className="card flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="display text-xl font-bold text-white">Reconhecimentos</h2>
          <p className="text-sm text-silver/70">Monte a cerimônia, ordene os prêmios e apresente em tela cheia no telão.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="btn-ghost" onClick={() => abrirForm(null)}>
            <Plus className="h-5 w-5" /> Novo reconhecimento
          </button>
          <button type="button" className="btn-gold !px-8 !py-3.5 text-lg" disabled={!items.length} onClick={() => apresentar()}>
            <Play className="h-6 w-6" /> Apresentar
          </button>
        </div>
      </section>

      {erro && !formAberto && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}

      {formAberto && (
        <form onSubmit={salvar} className="card flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h3 className="display text-lg font-bold text-white">{editId ? 'Editar reconhecimento' : 'Novo reconhecimento'}</h3>
            <button type="button" onClick={fecharForm} className="rounded-full p-1 text-silver/70 hover:bg-night-700" aria-label="Fechar"><X className="h-5 w-5" /></button>
          </div>
          <div className="grid gap-5 md:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm text-silver/80">
                Categoria *
                <input className="field" value={form.categoria} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, categoria: e.target.value }))} placeholder="Pessoa Mais Legal" />
              </label>
              <label className="flex flex-col gap-1 text-sm text-silver/80">
                Nome do premiado *
                <input className="field" value={form.premiado} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, premiado: e.target.value }))} placeholder="Nome completo" />
              </label>
              <div className="flex flex-wrap gap-2">
                <input ref={arquivo} type="file" accept="image/*" className="hidden" onChange={escolherFoto} />
                <button type="button" className="btn-ghost !py-2" onClick={() => arquivo.current?.click()} disabled={lendo}>
                  {lendo ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                  {form.foto ? 'Trocar foto' : 'Enviar foto'}
                </button>
                {form.foto && (
                  <button type="button" className="btn-ghost !py-2" onClick={() => setForm((s) => ({ ...s, foto: null, fotoX: 50, fotoY: 50, fotoZoom: 1 }))}>
                    Remover foto
                  </button>
                )}
              </div>
              <p className="text-xs text-silver/50">A foto é reduzida automaticamente. Sem foto, a cerimônia mostra um avatar com as iniciais.</p>
            </div>
            <Enquadrador form={form} setForm={setForm} />
          </div>
          {erro && <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{erro}</p>}
          <div className="flex gap-3">
            <button type="submit" className="btn-primary" disabled={salvando || lendo}>
              {salvando && <Loader2 className="h-5 w-5 animate-spin" />} {editId ? 'Salvar alterações' : 'Adicionar'}
            </button>
            <button type="button" className="btn-ghost" onClick={fecharForm}>Cancelar</button>
          </div>
        </form>
      )}

      <section className="card flex flex-col gap-2">
        {carregando && <p className="flex items-center gap-2 text-silver/70"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p>}

        {!carregando && !items.length && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="display text-xl font-bold text-white">Nenhum reconhecimento ainda</p>
            <p className="max-w-md text-sm text-silver/70">Cadastre o primeiro: escolha a categoria (ex.: “Pessoa Mais Legal”), o nome do premiado e, se quiser, uma foto.</p>
            <button type="button" className="btn-gold" onClick={() => abrirForm(null)}><Plus className="h-5 w-5" /> Cadastrar o primeiro</button>
          </div>
        )}

        {items.map((it, i) => (
          <div
            key={it.id}
            draggable
            onDragStart={() => setArrastando(i)}
            onDragOver={(e) => { e.preventDefault(); setAlvo(i); }}
            onDragEnd={() => { setArrastando(null); setAlvo(null); }}
            onDrop={(e) => { e.preventDefault(); soltar(i); }}
            className={`rc-item-drag flex items-center gap-3 rounded-xl border border-night-600 bg-night-800/60 p-2 pr-3 ${arrastando === i ? 'rc-arrastando' : ''} ${alvo === i && arrastando != null && arrastando !== i ? (arrastando < i ? 'rc-alvo-baixo' : 'rc-alvo') : ''}`}
          >
            <GripVertical className="h-5 w-5 shrink-0 cursor-grab text-silver/40" aria-hidden="true" />
            <span className="w-6 text-center text-sm font-bold text-gold">{i + 1}</span>
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 border-gold/60" style={{ '--foto': '56px' }}>
              <Foto foto={it.foto} nome={it.premiado} x={it.fotoX} y={it.fotoY} zoom={it.fotoZoom} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold uppercase tracking-wider text-gold">{it.categoria}</p>
              <p className="truncate font-semibold text-white">{it.premiado}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" className="rounded-lg p-2 text-silver/70 hover:bg-night-700 disabled:opacity-30" aria-label="Subir" disabled={i === 0} onClick={() => mover(i, -1)}><ArrowUp className="h-4 w-4" /></button>
              <button type="button" className="rounded-lg p-2 text-silver/70 hover:bg-night-700 disabled:opacity-30" aria-label="Descer" disabled={i === items.length - 1} onClick={() => mover(i, 1)}><ArrowDown className="h-4 w-4" /></button>
              <button type="button" className="rounded-lg p-2 text-electric-light hover:bg-night-700" aria-label="Ver prévia" title="Ver prévia" onClick={() => apresentar(it.id)}><Eye className="h-4 w-4" /></button>
              <button type="button" className="rounded-lg p-2 text-silver/70 hover:bg-night-700" aria-label="Editar" onClick={() => abrirForm(it)}><Pencil className="h-4 w-4" /></button>
              <button type="button" className="rounded-lg p-2 text-danger hover:bg-night-700" aria-label="Excluir" onClick={() => excluir(it)}><Trash2 className="h-4 w-4" /></button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
