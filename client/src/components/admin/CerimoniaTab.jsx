import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowDown, ArrowUp, Clock, Copy, Eye, GripVertical, ImagePlus, Loader2, Megaphone, MonitorPlay, Pencil, Play, PlayCircle, Plus, Trash2, Trophy, X,
} from 'lucide-react';

import api from '../../services/api.js';
import Foto from '../reconhecimentos/Foto.jsx';
import comprimir from '../reconhecimentos/comprimirImagem.js';
import '../reconhecimentos/cerimonia-tema.css';
import '../reconhecimentos/reconhecimentos.css';

const HOM_VAZIO = { nome: '', foto: null, x: 50, y: 50, zoom: 1 };
const VAZIO = {
  tipo: 'RECONHECIMENTO', categoria: '', descricao: '', premiado: '', cargo: '', info: '', horario: '', frasesTxt: '', video: '',
  fala: '', aviso: '', foto: null, fotoX: 50, fotoY: 50, fotoZoom: 1, homenageados: [{ ...HOM_VAZIO }],
};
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
  const alvoFoto = useRef(null); // null = foto da fase; número = índice do homenageado
  const escolher = (alvo) => { alvoFoto.current = alvo; arquivo.current?.click(); };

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
      setForm({
        tipo: it.tipo, categoria: it.categoria, descricao: it.descricao || '', premiado: it.tipo === 'FASE' ? it.premiado : '', cargo: it.cargo, info: it.info,
        horario: it.horario || '', frasesTxt: (it.frases || []).join('\n'), video: it.video || '', fala: it.fala || '', aviso: it.aviso || '',
        foto: it.foto, fotoX: it.fotoX, fotoY: it.fotoY, fotoZoom: it.fotoZoom,
        homenageados: it.tipo === 'FASE' ? [] : (it.homenageados?.length ? it.homenageados.map((h) => ({ ...HOM_VAZIO, ...h })) : [{ ...HOM_VAZIO }]),
      });
    }
    setFormAberto(true);
  };
  const fecharForm = () => { setFormAberto(false); setEditId(null); setForm(VAZIO); setErro(''); };

  const setHom = (i, fn) => setForm((s) => ({ ...s, homenageados: s.homenageados.map((h, k) => (k === i ? fn(h) : h)) }));

  async function escolherFoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErro('');
    setLendo(true);
    try {
      const foto = await comprimir(file);
      if (alvoFoto.current === null) setForm((s) => ({ ...s, foto, fotoX: 50, fotoY: 50, fotoZoom: 1 }));
      else setHom(alvoFoto.current, (h) => ({ ...h, foto, x: 50, y: 50, zoom: 1 }));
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
    const corpo = { ...form, frases: form.frasesTxt.split('\n').map((x) => x.trim()).filter(Boolean) };
    setSalvando(true);
    try {
      aplicar(editId ? await api.updateReconhecimento(editId, corpo) : await api.createReconhecimento(corpo));
      return fecharForm();
    } catch (err) {
      return setErro(err.message);
    } finally {
      setSalvando(false);
    }
  }

  async function excluir(item) {
    const nome = item.tipo === 'FASE' ? `a fase "${item.categoria}"` : `o reconhecimento "${item.categoria}"${item.premiado ? ` (${item.premiado})` : ''}`;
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

  const abrirApresentador = () => window.open('/cerimonia/apresentador', 'cerimonia-apresentador');
  const pendentes = items.filter((x) => x.pendente);
  const comAviso = items.filter((x) => x.aviso);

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
          <button type="button" className="cer-btn cer-btn-ghost cer-btn-lg" disabled={!items.length} onClick={abrirApresentador} title="Abre a janela do mestre de cerimônias (fala, próximo item e controle do telão)">
            <MonitorPlay className="h-6 w-6" /> Modo apresentador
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

      {pendentes.length > 0 && (
        <p className="cer-erro" role="status">
          <Clock className="h-5 w-5" />
          <span>
            <strong>{pendentes.length} reconhecimento(s) pendente(s)</strong>: falta informar o homenageado ({pendentes.map((x) => x.categoria).join(', ')}).
            Enquanto não houver nome, a apresentação pula {pendentes.length === 1 ? 'este item' : 'estes itens'}.
          </span>
        </p>
      )}
      {comAviso.length > 0 && <p className="cer-sub text-xs">{comAviso.length} item(ns) com aviso interno (visível só aqui, nunca no telão).</p>}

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
          <input ref={arquivo} type="file" accept="image/*" className="hidden" onChange={escolherFoto} />
          <div className="grid gap-5 md:grid-cols-[1fr_auto]">
            <div className="flex flex-col gap-3">
              <label className="cer-label">
                {fase ? 'Título do letreiro *' : 'Categoria *'}
                <input className="cer-field" value={form.categoria} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, categoria: e.target.value }))} placeholder={fase ? 'Palavra do Gestor' : 'Pessoa Mais Legal'} />
              </label>
              {fase ? (
                <>
                  <label className="cer-label">
                    Horário <span className="cer-opt">(opcional)</span>
                    <input className="cer-field" value={form.horario} maxLength={20} onChange={(e) => setForm((s) => ({ ...s, horario: e.target.value }))} placeholder="08h30" />
                  </label>
                  <label className="cer-label">
                    Nome da pessoa <span className="cer-opt">(opcional)</span>
                    <input className="cer-field" value={form.premiado} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, premiado: e.target.value }))} placeholder="Nome completo" />
                  </label>
                  <label className="cer-label">
                    Cargo ou função <span className="cer-opt">(opcional)</span>
                    <input className="cer-field" value={form.cargo} maxLength={160} onChange={(e) => setForm((s) => ({ ...s, cargo: e.target.value }))} placeholder="Gerente de Operações" />
                  </label>
                  <label className="cer-label">
                    Informação complementar <span className="cer-opt">(opcional, texto curto)</span>
                    <textarea className="cer-field" rows={2} value={form.info} maxLength={400} onChange={(e) => setForm((s) => ({ ...s, info: e.target.value }))} placeholder="Ex.: 15 anos de Omega" />
                  </label>
                  <label className="cer-label">
                    Frases no telão <span className="cer-opt">(uma por linha; aparecem uma a cada clique)</span>
                    <textarea className="cer-field" rows={4} value={form.frasesTxt} onChange={(e) => setForm((s) => ({ ...s, frasesTxt: e.target.value }))} placeholder={'Quem já ajudou um colega?\nQuem já ensinou algo novo?'} />
                  </label>
                  <label className="cer-label">
                    Vídeo <span className="cer-opt">(opcional: caminho ou link .mp4)</span>
                    <input className="cer-field" value={form.video} maxLength={400} onChange={(e) => setForm((s) => ({ ...s, video: e.target.value }))} placeholder="/cerimonia/retrospectiva.mp4" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="cer-btn cer-btn-ghost !py-2" onClick={() => escolher(null)} disabled={lendo}>
                      {lendo ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                      {form.foto ? 'Trocar foto' : 'Enviar foto (opcional)'}
                    </button>
                    {form.foto && (
                      <button type="button" className="cer-btn cer-btn-ghost !py-2" onClick={() => setForm((s) => ({ ...s, foto: null, fotoX: 50, fotoY: 50, fotoZoom: 1 }))}>Remover foto</button>
                    )}
                  </div>
                  <p className="cer-sub text-xs">Sem foto, a tela da fase mostra só o letreiro e as informações. O vídeo fica na pasta client/public/cerimonia/ (ou use um link direto).</p>
                </>
              ) : (
                <>
                  <label className="cer-label">
                    Descrição da categoria <span className="cer-opt">(aparece resumida na tela de suspense)</span>
                    <textarea className="cer-field" rows={2} value={form.descricao} maxLength={700} onChange={(e) => setForm((s) => ({ ...s, descricao: e.target.value }))} placeholder="Esta categoria reconhece…" />
                  </label>
                  <div className="flex flex-col gap-3">
                    <p className="cer-label">Homenageado(s) <span className="cer-opt">(deixe sem nome para ficar PENDENTE; todos aparecem juntos na revelação)</span></p>
                    {form.homenageados.map((h, i) => (
                      <div key={i} className="cer-row cer-row-rec !items-start">
                        <div className="flex flex-col items-center gap-2">
                          <Enquadrador
                            form={{ tipo: 'RECONHECIMENTO', foto: h.foto, premiado: h.nome, fotoX: h.x, fotoY: h.y, fotoZoom: h.zoom }}
                            setForm={(fn) => setHom(i, (cur) => { const r = fn({ tipo: 'RECONHECIMENTO', foto: cur.foto, premiado: cur.nome, fotoX: cur.x, fotoY: cur.y, fotoZoom: cur.zoom }); return { ...cur, foto: r.foto, x: r.fotoX, y: r.fotoY, zoom: r.fotoZoom }; })}
                          />
                          <div className="flex gap-2">
                            <button type="button" className="cer-btn cer-btn-ghost !px-3 !py-1.5 text-sm" onClick={() => escolher(i)} disabled={lendo}>
                              <ImagePlus className="h-4 w-4" /> {h.foto ? 'Trocar' : 'Foto'}
                            </button>
                            {h.foto && <button type="button" className="cer-btn cer-btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setHom(i, (cur) => ({ ...cur, foto: null, x: 50, y: 50, zoom: 1 }))}>Remover</button>}
                          </div>
                        </div>
                        <label className="cer-label min-w-[12rem] flex-1">
                          Nome do homenageado {i + 1}
                          <input className="cer-field" value={h.nome} maxLength={160} onChange={(e) => setHom(i, (cur) => ({ ...cur, nome: e.target.value }))} placeholder="Nome completo" />
                        </label>
                        {form.homenageados.length > 1 && (
                          <button type="button" className="cer-icon-btn cer-perigo" aria-label="Remover homenageado" title="Remover homenageado" onClick={() => setForm((s) => ({ ...s, homenageados: s.homenageados.filter((_, k) => k !== i) }))}><Trash2 className="h-4 w-4" /><span>Remover</span></button>
                        )}
                      </div>
                    ))}
                    {form.homenageados.length < 6 && (
                      <button type="button" className="cer-btn cer-btn-ghost !py-2 self-start" onClick={() => setForm((s) => ({ ...s, homenageados: [...s.homenageados, { ...HOM_VAZIO }] }))}>
                        <Plus className="h-5 w-5" /> Adicionar outro homenageado
                      </button>
                    )}
                  </div>
                </>
              )}
              <label className="cer-label">
                Fala do mestre de cerimônias <span className="cer-opt">(privada: só no modo apresentador, nunca no telão; use [colchetes] para marcações de cena)</span>
                <textarea className="cer-field" rows={6} value={form.fala} maxLength={9000} onChange={(e) => setForm((s) => ({ ...s, fala: e.target.value }))} />
              </label>
              <label className="cer-label">
                Aviso interno <span className="cer-opt">(só aqui no organizador)</span>
                <input className="cer-field" value={form.aviso} maxLength={500} onChange={(e) => setForm((s) => ({ ...s, aviso: e.target.value }))} placeholder="Ex.: confirmar a grafia do nome" />
              </label>
            </div>
            {fase && <Enquadrador form={form} setForm={setForm} />}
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
                <div className="flex -space-x-3">
                  {(it.homenageados.length ? it.homenageados : [{ nome: '' }]).slice(0, 3).map((h, k) => (
                    <div key={k} className="cer-thumb h-14 w-14 rounded-full" style={{ '--foto': '56px' }}>
                      <Foto foto={h.foto} nome={h.nome} x={h.x} y={h.y} zoom={h.zoom} />
                    </div>
                  ))}
                </div>
              )}
              <div className="min-w-[10rem] flex-1">
                <p className={`flex flex-wrap items-center gap-2 truncate ${ehFase ? 'text-base font-bold' : 'text-xs font-bold uppercase tracking-wider'}`} style={{ color: ehFase ? '#fff' : 'var(--cer-mute)' }}>
                  <span className="truncate">{it.categoria}</span>
                  {it.horario && <span className="cer-pill"><Clock className="h-3 w-3" />{it.horario}</span>}
                  {it.pendente && <span className="cer-pill cer-pill-off">Pendente</span>}
                  {(it.frases || []).length > 0 && <span className="cer-pill">{it.frases.length} frases</span>}
                  {it.video && <span className="cer-pill">Vídeo</span>}
                </p>
                {(it.premiado || it.cargo) && (
                  <p className={`truncate ${ehFase ? 'text-sm' : 'font-semibold'}`} style={{ color: ehFase ? 'var(--cer-mute)' : '#fff' }}>
                    {it.premiado}{it.premiado && it.cargo ? ' · ' : ''}{it.cargo}
                  </p>
                )}
                {it.aviso && (
                  <p className="mt-0.5 flex items-start gap-1 text-xs" style={{ color: '#ffd2b8' }}>
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{it.aviso}</span>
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
