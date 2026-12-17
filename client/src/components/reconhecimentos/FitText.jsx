import { useLayoutEffect, useRef } from 'react';

/**
 * Texto que se ajusta ao espaço: parte do tamanho máximo (em vmin) e reduz
 * até caber na caixa (largura e altura do contêiner), sem cortar nem estourar.
 */
export default function FitText({ children, max = 9, min = 2.2, className = '', style = {}, esquerda = false, refit = 0 }) {
  const box = useRef(null);
  const txt = useRef(null);

  useLayoutEffect(() => {
    const el = box.current;
    const t = txt.current;
    if (!el || !t) return undefined;
    const fit = () => {
      const vmin = Math.min(window.innerWidth, window.innerHeight) / 100;
      let size = max * vmin;
      const floor = min * vmin;
      t.style.fontSize = `${size}px`;
      t.style.overflowWrap = 'normal'; // palavras inteiras: reduz a fonte antes de quebrar no meio
      let guard = 60;
      // folga de ~4%: sombras/brilho e arredondamentos não encostam na borda da tela
      const maxH = el.clientHeight * 0.96;
      // (largura: o texto já ocupa 100% da caixa, então só vale a comparação exata)
      while (guard-- > 0 && size > floor && (t.scrollHeight > maxH || t.scrollWidth > el.clientWidth + 1)) {
        size *= 0.94;
        t.style.fontSize = `${size}px`;
      }
      // último recurso (palavra gigante no tamanho mínimo): quebra a palavra
      if (t.scrollWidth > el.clientWidth + 1) t.style.overflowWrap = 'anywhere';
    };
    fit();
    // As fontes só carregam quando o texto aparece pela primeira vez: refaz a medida quando chegarem
    // (senão mede com a fonte reserva, mais estreita, e a palavra estoura depois).
    document.fonts?.ready?.then(fit);
    document.fonts?.addEventListener?.('loadingdone', fit);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      document.fonts?.removeEventListener?.('loadingdone', fit);
      ro?.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [children, max, min, refit]);

  return (
    <div ref={box} className={`flex h-full w-full items-center ${esquerda ? 'justify-start' : 'justify-center'} ${className}`} style={style}>
      <div ref={txt} className={`w-full ${esquerda ? 'text-left' : 'text-center'} leading-[1.08]`} style={{ textWrap: 'balance' }}>
        {children}
      </div>
    </div>
  );
}
