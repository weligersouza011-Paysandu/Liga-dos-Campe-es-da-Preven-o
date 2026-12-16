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
      while (guard-- > 0 && size > floor && (t.scrollHeight > el.clientHeight + 1 || t.scrollWidth > el.clientWidth + 1)) {
        size *= 0.94;
        t.style.fontSize = `${size}px`;
      }
      // último recurso (palavra gigante no tamanho mínimo): quebra a palavra
      if (t.scrollWidth > el.clientWidth + 1) t.style.overflowWrap = 'anywhere';
    };
    fit();
    document.fonts?.ready?.then(fit);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [children, max, min, refit]);

  return (
    <div ref={box} className={`flex h-full w-full items-center ${esquerda ? 'justify-start' : 'justify-center'} ${className}`} style={style}>
      <div ref={txt} className={`w-full ${esquerda ? 'text-left' : 'text-center'} leading-[1.08]`} style={{ textWrap: 'balance' }}>
        {children}
      </div>
    </div>
  );
}
