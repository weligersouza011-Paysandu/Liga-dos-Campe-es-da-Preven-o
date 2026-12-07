import { useEffect, useState } from 'react';
import { Loader2, Save, Wand2, X } from 'lucide-react';

import api from '../../services/api.js';
import {
  ACTIVITY_TYPES,
  CARD_OPTIONS,
  PUZZLE_TIPOS,
  RACS,
  activityTypeInfo,
  normalizePuzzleTipo,
  puzzleDefaultsForRac,
  puzzleModeInfo,
} from '../../constants/activities.js';

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'];

/** Cria `count` alternativas vazias. */
function blankOptions(count) {
  return Array.from({ length: count }, (_, i) => ({
    chave: OPTION_KEYS[i],
    texto: '',
    correta: false,
    cartao: null,
  }));
}

const toLines = (value) => String(value || '').split(/\r?\n/).map((v) => v.trim()).filter(Boolean);

/** Converte a RAC num estado de puzzle (strings multilinha) já pré-preenchido. */
function puzzleStateFromRac(codigo) {
  const tpl = puzzleDefaultsForRac(codigo);
  return {
    tipo: tpl.tipo,
    pistas: tpl.pistas.join('\n'),
    itens: tpl.itens.join('\n'),
    gabarito: tpl.gabarito.join('\n'),
    pares: tpl.pares.map((p) => `${p.risco};${p.controle}`).join('\n'),
  };
}

/** Formulário em branco para um tipo de desafio. */
function blankForm(type = 'PADRAO') {
  const info = activityTypeInfo(type);
  return {
    activityType: type,
    titulo: '',
    enunciado: '',
    explicacaoVar: '',
    pontos: info.points,
    ehFinal: false,
    racCodigo: RACS[0].codigo,
    puzzle: puzzleStateFromRac(RACS[0].codigo),
    opcoes: blankOptions(info.optionCount || 4),
  };
}

/** Monta o formulário a partir de um desafio existente (edição). */
function formFromActivity(activity) {
  const type = activity.activityType || 'PADRAO';
  const info = activityTypeInfo(type);
  const base = {
    ...blankForm(type),
    titulo: activity.titulo || '',
    enunciado: activity.enunciado || '',
    explicacaoVar: activity.explicacaoVar || '',
    pontos: activity.pontos || info.points,
    ehFinal: Boolean(activity.ehFinal),
    racCodigo: activity.racCodigo || RACS[0].codigo,
  };

  if (type === 'PUZZLE_RAC') {
    const o = activity.opcoes && !Array.isArray(activity.opcoes) ? activity.opcoes : {};
    base.puzzle = {
      tipo: normalizePuzzleTipo(o.tipo),
      pistas: (o.pistas || []).join('\n'),
      itens: (o.itens || []).join('\n'),
      gabarito: (o.gabarito || []).join('\n'),
      pares: (Array.isArray(o.pares) ? o.pares : []).map((p) => `${p.risco};${p.controle}`).join('\n'),
    };
  } else {
    const arr = Array.isArray(activity.opcoes) ? activity.opcoes : [];
    base.opcoes = OPTION_KEYS.slice(0, info.optionCount).map((chave, i) => ({
      chave,
      texto: arr[i]?.texto || '',
      correta: Boolean(arr[i]?.correta),
      cartao: arr[i]?.cartao || null,
    }));
  }
  return base;
}

/** Converte o textarea de pares ("risco;controle" por linha) em objetos. */
const toPairs = (value) =>
  String(value || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [risco, ...rest] = line.split(/;|\|/);
      return { risco: (risco || '').trim(), controle: rest.join(';').trim() };
    })
    .filter((p) => p.risco && p.controle);

/**
 * Aba "Novo Desafio": seletor de tipo + formulário dinâmico + Explicação do VAR.
 * Puzzles de RAC têm seletor de RAC e de modo, com modelos pré-preenchidos por RAC.
 * Salva via POST /api/admin/activities (ou PUT ao editar).
 */
export default function ActivityFormTab({ editing, onSaved, onCancelEdit }) {
  const [form, setForm] = useState(blankForm('PADRAO'));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isEditing = Boolean(editing?.id);
  const isPuzzle = form.activityType === 'PUZZLE_RAC';
  const isGolden = form.activityType === 'REGRA_OURO';
  const puzzleTipo = form.puzzle.tipo;

  // Carrega o desafio em edição (ou limpa ao voltar para "novo").
  useEffect(() => {
    setForm(editing ? formFromActivity(editing) : blankForm('PADRAO'));
    setError('');
  }, [editing]);

  function setField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function handleTypeChange(nextType) {
    const info = activityTypeInfo(nextType);
    setForm((prev) => {
      const previousDefault = activityTypeInfo(prev.activityType).points;
      const keepPoints = prev.pontos && Number(prev.pontos) !== previousDefault;
      const opcoes = OPTION_KEYS.slice(0, info.optionCount || 4).map((chave, i) => ({
        chave,
        texto: prev.opcoes[i]?.texto || '',
        correta: false,
        cartao: prev.opcoes[i]?.cartao || null,
      }));
      return {
        ...prev,
        activityType: nextType,
        pontos: keepPoints ? prev.pontos : info.points,
        opcoes,
      };
    });
    setError('');
  }

  function setOptionText(index, value) {
    setForm((prev) => ({
      ...prev,
      opcoes: prev.opcoes.map((o, i) => (i === index ? { ...o, texto: value } : o)),
    }));
  }

  function setCorrect(index) {
    setForm((prev) => ({
      ...prev,
      opcoes: prev.opcoes.map((o, i) => ({ ...o, correta: i === index })),
    }));
  }

  function setOptionCard(index, card) {
    setForm((prev) => ({
      ...prev,
      opcoes: prev.opcoes.map((o, i) => {
        if (i === index) return { ...o, cartao: o.cartao === card ? null : card };
        if (card && o.cartao === card) return { ...o, cartao: null };
        return o;
      }),
    }));
  }

  function setPuzzle(name, value) {
    setForm((prev) => ({ ...prev, puzzle: { ...prev.puzzle, [name]: value } }));
  }

  /** Troca a RAC e pré-preenche o puzzle com o modelo sugerido daquela RAC. */
  function handleRacChange(codigo) {
    setForm((prev) => ({ ...prev, racCodigo: codigo, puzzle: puzzleStateFromRac(codigo) }));
    setError('');
  }

  /** Reaplica o modelo sugerido da RAC atual (útil após editar manualmente). */
  function applyRacTemplate() {
    setForm((prev) => ({ ...prev, puzzle: puzzleStateFromRac(prev.racCodigo) }));
  }

  function buildPayload() {
    return {
      activityType: form.activityType,
      titulo: form.titulo.trim(),
      enunciado: form.enunciado.trim(),
      explicacaoVar: form.explicacaoVar.trim(),
      pontos: Number(form.pontos) || activityTypeInfo(form.activityType).points,
      ehFinal: Boolean(form.ehFinal),
      racCodigo: isPuzzle ? String(form.racCodigo).trim().toUpperCase() : null,
      opcoes: isPuzzle
        ? {
            tipo: form.puzzle.tipo,
            pistas: toLines(form.puzzle.pistas),
            itens: toLines(form.puzzle.itens),
            gabarito: toLines(form.puzzle.gabarito),
            pares: toPairs(form.puzzle.pares),
          }
        : form.opcoes.map((o, i) => ({
            chave: OPTION_KEYS[i],
            texto: o.texto.trim(),
            correta: Boolean(o.correta),
            cartao: isGolden ? o.cartao || null : null,
          })),
    };
  }

  /** Validação rápida do puzzle no cliente (o backend reforça as regras). */
  function validatePuzzle(payload) {
    const p = payload.opcoes;
    if (!p.pistas.length) return 'Adicione ao menos 1 pista para o puzzle.';
    if (p.tipo === 'SEQUENCE' || p.tipo === 'RISK_SPOTS') {
      if (p.itens.length < 2) return 'Cadastre pelo menos 2 itens/opções para o puzzle.';
      if (!p.gabarito.length) return 'Informe a ordem/pontos corretos no gabarito.';
    }
    if (p.tipo === 'LOCK_CODE' && !/^\d{3,8}$/.test(p.gabarito[0] || '')) {
      return 'O código do cadeado deve ter de 3 a 8 dígitos numéricos.';
    }
    if (p.tipo === 'PAIR_MATCH' && p.pares.length < 2) {
      return 'Cadastre pelo menos 2 pares no formato "risco;controle".';
    }
    return null;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const payload = buildPayload();
    if (!payload.titulo) {
      setError('Informe o título do desafio.');
      return;
    }

    if (isPuzzle) {
      if (!payload.racCodigo) {
        setError('Selecione o código da RAC.');
        return;
      }
      const puzzleError = validatePuzzle(payload);
      if (puzzleError) {
        setError(puzzleError);
        return;
      }
    } else {
      if (payload.opcoes.some((o) => !o.texto)) {
        setError('Preencha o texto de todas as alternativas.');
        return;
      }
      if (payload.opcoes.filter((o) => o.correta).length !== 1) {
        setError('Marque exatamente 1 alternativa correta.');
        return;
      }
    }

    setSaving(true);
    try {
      if (isEditing) {
        await api.updateAdminActivity(editing.id, payload);
        onSaved?.(`Desafio "${payload.titulo}" atualizado.`);
      } else {
        await api.createAdminActivity(payload);
        setForm(blankForm(form.activityType));
        onSaved?.(`Desafio "${payload.titulo}" criado.`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="display text-xl font-bold text-white">
          {isEditing ? `Editar Desafio #${editing.id}` : 'Novo Desafio'}
        </h2>
        {isEditing && (
          <button type="button" onClick={onCancelEdit} className="btn-ghost !px-3 !py-2 text-sm">
            <X className="h-4 w-4" /> Cancelar edição
          </button>
        )}
      </div>

      {/* Seletor de tipo */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {ACTIVITY_TYPES.map((type) => {
          const selected = form.activityType === type.value;
          return (
            <button
              key={type.value}
              type="button"
              onClick={() => handleTypeChange(type.value)}
              className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition ${
                selected
                  ? 'border-electric bg-electric/10 ring-2 ring-electric/40'
                  : 'border-night-600 bg-night-900/60 hover:border-electric/60'
              }`}
            >
              <span className="display text-sm font-semibold text-white">{type.label}</span>
              <span className="text-[11px] text-silver/60">{type.hint}</span>
            </button>
          );
        })}
      </div>

      {/* Campos comuns */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm text-silver/80 md:col-span-2">
          Título
          <input
            value={form.titulo}
            onChange={(e) => setField('titulo', e.target.value)}
            className="field"
            placeholder="Ex.: Bloqueio e Zero Energia na linha de vapor"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-silver/80">
          Pontuação
          <input
            type="number"
            min="1"
            value={form.pontos}
            onChange={(e) => setField('pontos', e.target.value)}
            className="field"
          />
          {isPuzzle && <span className="text-[11px] text-silver/50">Sugestão para puzzles: 15 ou 20 pts.</span>}
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm text-silver/80">
        Enunciado / situação prática
        <textarea
          value={form.enunciado}
          onChange={(e) => setField('enunciado', e.target.value)}
          className="field min-h-[90px] resize-y"
          placeholder="Descreva a pergunta ou a situação apresentada ao participante."
        />
      </label>

      {isPuzzle ? (
        /* ---------- Puzzle de RAC ---------- */
        <div className="flex flex-col gap-4 rounded-xl border border-night-600 bg-night-900/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs uppercase tracking-widest text-silver/60">Puzzle de RAC</p>
            <button
              type="button"
              onClick={applyRacTemplate}
              className="inline-flex items-center gap-1 rounded-lg border border-electric/40 bg-electric/10 px-2.5 py-1.5 text-xs font-semibold text-electric-light hover:border-electric"
            >
              <Wand2 className="h-3.5 w-3.5" /> Aplicar modelo da RAC
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-silver/80">
              RAC (Requisito de Atividade Crítica)
              <select
                value={form.racCodigo}
                onChange={(e) => handleRacChange(e.target.value)}
                className="field"
              >
                {RACS.map((rac) => (
                  <option key={rac.codigo} value={rac.codigo} className="bg-night-900">
                    {`${rac.codigo} - ${rac.nome}`}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-silver/50">
                Trocar a RAC recarrega o modelo sugerido no puzzle abaixo.
              </span>
            </label>

            <label className="flex flex-col gap-1 text-sm text-silver/80">
              Modo do puzzle
              <select value={puzzleTipo} onChange={(e) => setPuzzle('tipo', e.target.value)} className="field">
                {PUZZLE_TIPOS.map((t) => (
                  <option key={t.value} value={t.value} className="bg-night-900">
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <p className="rounded-lg border border-electric/30 bg-electric/5 px-3 py-2 text-xs text-silver/75">
            {puzzleModeInfo(puzzleTipo).hint}
          </p>

          <label className="flex flex-col gap-1 text-sm text-silver/80">
            Pistas (1 por linha)
            <textarea
              value={form.puzzle.pistas}
              onChange={(e) => setPuzzle('pistas', e.target.value)}
              className="field min-h-[90px] resize-y"
              placeholder={'Pista 1\nPista 2'}
            />
          </label>

          {(puzzleTipo === 'SEQUENCE' || puzzleTipo === 'RISK_SPOTS') && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm text-silver/80">
                {puzzleTipo === 'SEQUENCE' ? 'Passos (1 por linha)' : 'Pontos/opções (1 por linha)'}
                <textarea
                  value={form.puzzle.itens}
                  onChange={(e) => setPuzzle('itens', e.target.value)}
                  className="field min-h-[130px] resize-y"
                  placeholder={puzzleTipo === 'SEQUENCE' ? 'Passo A\nPasso B\nPasso C' : 'Inclua os pontos críticos e alguns distratores'}
                />
                {puzzleTipo === 'RISK_SPOTS' && (
                  <span className="text-[11px] text-silver/50">
                    Inclua alguns itens distratores — o jogador deve achar só os críticos.
                  </span>
                )}
              </label>
              <label className="flex flex-col gap-1 text-sm text-silver/80">
                {puzzleTipo === 'SEQUENCE' ? 'Ordem correta (1 passo por linha)' : 'Pontos críticos corretos (1 por linha)'}
                <textarea
                  value={form.puzzle.gabarito}
                  onChange={(e) => setPuzzle('gabarito', e.target.value)}
                  className="field min-h-[130px] resize-y"
                  placeholder={puzzleTipo === 'SEQUENCE' ? 'Passo B\nPasso A\nPasso C' : 'Só os itens corretos, na lista acima'}
                />
              </label>
            </div>
          )}

          {puzzleTipo === 'LOCK_CODE' && (
            <label className="flex flex-col gap-1 text-sm text-silver/80 md:max-w-xs">
              Código do cadeado (3 a 8 dígitos)
              <input
                inputMode="numeric"
                value={form.puzzle.gabarito}
                onChange={(e) => setPuzzle('gabarito', e.target.value)}
                className="field display text-center text-2xl tracking-[0.3em]"
                placeholder="1230"
              />
              <span className="text-[11px] text-silver/50">
                As pistas acima devem levar os jogadores até esta combinação.
              </span>
            </label>
          )}

          {puzzleTipo === 'PAIR_MATCH' && (
            <label className="flex flex-col gap-1 text-sm text-silver/80">
              Pares <span className="text-silver/50">risco;controle</span> (1 por linha)
              <textarea
                value={form.puzzle.pares}
                onChange={(e) => setPuzzle('pares', e.target.value)}
                className="field min-h-[140px] resize-y"
                placeholder={'Risco 1;Controle do risco 1\nRisco 2;Controle do risco 2'}
              />
              <span className="text-[11px] text-silver/50">
                Separe risco e controle por ponto e vírgula (;). Mínimo de 2 pares.
              </span>
            </label>
          )}
        </div>
      ) : (
        /* ---------- Alternativas A–D / A–E ---------- */
        <div className="flex flex-col gap-3 rounded-xl border border-night-600 bg-night-900/40 p-4">
          <p className="text-xs uppercase tracking-widest text-silver/60">
            Alternativas ({isGolden ? 'A–E · marque correta + 1 amarelo + 1 vermelho' : 'A–D · marque a correta'})
          </p>
          {form.opcoes.map((opt, index) => {
            const tone = opt.correta
              ? 'border-safe/60 bg-safe/5'
              : opt.cartao === 'AMARELO'
                ? 'border-warning/60 bg-warning/5'
                : opt.cartao === 'VERMELHO'
                  ? 'border-danger/60 bg-danger/5'
                  : 'border-night-600';
            return (
              <div key={opt.chave} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${tone}`}>
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-night-600 bg-night-800 text-sm font-bold text-silver">
                  {opt.chave}
                </span>

                <input
                  value={opt.texto}
                  onChange={(e) => setOptionText(index, e.target.value)}
                  className="field flex-1"
                  placeholder={`Texto da alternativa ${opt.chave}`}
                />

                <label className="flex items-center gap-2 text-xs text-silver/80">
                  <input
                    type="radio"
                    name="correta"
                    checked={opt.correta}
                    onChange={() => setCorrect(index)}
                    className="h-4 w-4 accent-safe"
                  />
                  Correta
                </label>

                {isGolden && (
                  <select
                    value={opt.cartao || ''}
                    onChange={(e) => setOptionCard(index, e.target.value || null)}
                    className="field !w-auto !py-2 text-sm"
                  >
                    {CARD_OPTIONS.map((c) => (
                      <option key={c.value || 'none'} value={c.value} className="bg-night-900">
                        {c.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Explicação do VAR + A Final */}
      <label className="flex flex-col gap-1 text-sm text-silver/80">
        Explicação do VAR (justificativa técnica exibida na revisão)
        <textarea
          value={form.explicacaoVar}
          onChange={(e) => setField('explicacaoVar', e.target.value)}
          className="field min-h-[90px] resize-y"
          placeholder="Explique por que a alternativa correta é a esperada, citando a norma/regra."
        />
      </label>

      <label className="flex items-center gap-2 text-sm text-silver/80">
        <input
          type="checkbox"
          checked={form.ehFinal}
          onChange={(e) => setField('ehFinal', e.target.checked)}
          className="h-4 w-4 accent-danger"
        />
        Reservar como desafio de A Final (desempate)
      </label>

      {error && (
        <p className="rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>
      )}

      <button type="submit" className="btn-primary w-full sm:w-auto" disabled={saving}>
        {saving ? <Loader2 className="h-5 w-5 animate-spin" /> : <Save className="h-5 w-5" />}
        {isEditing ? 'Salvar Alterações' : 'Criar Desafio'}
      </button>
    </form>
  );
}
