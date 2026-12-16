/**
 * Modelo de passos da Cerimônia, compartilhado por telão, modo apresentador e organizador.
 * Posição = { itemId, sub }: id do item + índice do passo dentro dele. Como usa o id
 * (e não o número da tela), incluir ou mover itens na hora não desloca o ponto atual.
 */
export const pendente = (it) => it.tipo !== 'FASE' && !(it.homenageados || []).some((h) => h.nome);

/** Passos de um item. Fase: tela + uma por frase + vídeo. Reconhecimento: suspense + revelação. */
export function subpassos(it) {
  if (it.tipo === 'FASE') {
    const s = [{ k: 'fase' }];
    (it.frases || []).forEach((_, n) => s.push({ k: 'frase', n }));
    if (it.video) s.push({ k: 'video' });
    return s;
  }
  return [{ k: 'suspense' }, { k: 'revelacao' }];
}

/** Sequência completa; pendentes são pulados. `soUm` = prévia de um item (sem abertura/encerramento). */
export function montarPassos(items, { soUm = false, config = {} } = {}) {
  const p = [];
  if (!soUm && config.aberturaAuto) p.push({ itemId: 'abertura', sub: 0, k: 'abertura' });
  items.forEach((it) => {
    if (pendente(it)) return;
    subpassos(it).forEach((s, sub) => p.push({ itemId: it.id, sub, ...s, item: it }));
  });
  if (!soUm && config.encerramentoAuto) p.push({ itemId: 'final', sub: 0, k: 'final' });
  return p;
}

/** Índice do passo correspondente à posição (tolera item removido ou passo inexistente). */
export function indiceDe(passos, pos) {
  if (!pos || !passos.length) return 0;
  const exato = passos.findIndex((p) => p.itemId === pos.itemId && p.sub === pos.sub);
  if (exato >= 0) return exato;
  const doItem = passos.findIndex((p) => p.itemId === pos.itemId);
  return doItem >= 0 ? doItem : 0;
}

/** Divide a fala destacando os [avisos de cena] (aparecem só no modo apresentador). */
export function partesDaFala(texto = '') {
  return texto.split(/(\[[^\]]+\])/g).filter(Boolean).map((t) => ({ cena: /^\[[^\]]+\]$/.test(t), t }));
}
