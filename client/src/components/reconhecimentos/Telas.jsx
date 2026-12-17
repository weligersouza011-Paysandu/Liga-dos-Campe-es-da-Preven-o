import { useEffect, useState } from 'react';

import FitText from './FitText.jsx';
import Foto from './Foto.jsx';
import Confete from './Confete.jsx';
import { EMBLEMAS } from './Emblemas.jsx';

/** Telas do telão. Nada aqui lê `fala` nem `aviso` (o servidor nem os envia ao telão). */

export function useViewport() {
  const [v, setV] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setV({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}

export function Logo({ altura }) {
  return (
    <img
      src="/omega-logo.png"
      alt="Omega Service"
      className="rounded-3xl bg-white object-contain"
      style={{ height: altura, padding: '1.2vmin', boxShadow: '0 0 0 0.5vmin #f2c14e, 0 0 6vmin rgba(255,200,100,.55)' }}
    />
  );
}

export function Abertura() {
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

export function Suspense({ item }) {
  const desc = item.descricao;
  return (
    <div className="rc-tela gap-[2.4vh]">
      <p className="rc-in rc-selo" style={{ '--d': '0.1s', fontSize: 'clamp(12px, 2.2vmin, 30px)' }}>Reconhecimento</p>
      <div style={{ width: 'min(90vw, 1600px)', height: desc ? '38vh' : '46vh' }}>
        <div className="rc-respira">
          <div className="rc-impacto h-full w-full">
            <FitText max={13} min={3} className="rc-titulo font-extrabold uppercase">{item.categoria}</FitText>
          </div>
        </div>
      </div>
      <div className="rc-in rc-linha" style={{ '--d': '0.9s' }} />
      {desc && (
        <div className="rc-in" style={{ '--d': '1.3s', width: 'min(82vw, 1300px)', height: '17vh' }}>
          <FitText max={3.1} min={1.5} className="rc-fase-info">{desc}</FitText>
        </div>
      )}
      <div className="rc-in flex gap-[1.6vmin]" style={{ '--d': desc ? '1.7s' : '1.3s' }}>
        <span className="rc-ponto" />
        <span className="rc-ponto" style={{ animationDelay: '0.25s' }} />
        <span className="rc-ponto" style={{ animationDelay: '0.5s' }} />
      </div>
    </div>
  );
}

/** Fase: uma tela solene. `frasesAte` >= 0 revela as frases (uma por clique) até esse índice. */
export function Fase({ item, frasesAte = -1 }) {
  const { w, h } = useViewport();
  const vertical = w / h < 1 || w < 760;
  const temFrases = (item.frases || []).length > 0;
  const horario = item.horario ? (
    <div className="rc-fase-item" style={{ '--d': '0.4s', height: '4.2vh' }}>
      <FitText esquerda={false} max={2.8} min={1.4} className="rc-selo !tracking-[0.35em]">{item.horario}</FitText>
    </div>
  ) : null;

  if (temFrases) {
    return (
      <div className="rc-tela !p-0">
        <div className="rc-fase-brilho" />
        <div className="rc-fase-lista">
          {horario}
          <div className="rc-fase-titulo" style={{ width: 'min(92vw, 1500px)', height: frasesAte < 0 ? '46vh' : '15vh', flex: 'none' }}>
            <FitText refit={frasesAte < 0 ? 0 : 1} max={frasesAte < 0 ? 14 : 7.5} min={2.4} className="rc-prata rc-titulo">{item.categoria}</FitText>
          </div>
          <div className="rc-fase-barra" style={{ width: 'min(40vw, 70vh)', background: 'linear-gradient(90deg, transparent, #c98f1e, #fff1c2, #c98f1e, transparent)' }} />
          <ul className="rc-frases">
            {item.frases.slice(0, frasesAte + 1).map((f, i) => (
              <li key={i} className={`rc-frase ${i === frasesAte ? 'atual' : ''}`}>
                <span className="rc-frase-marca" />
                <span>{f}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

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
          {horario}
          <div className="rc-fase-titulo">
            <FitText esquerda={esquerda} max={temFoto ? 10 : outros ? 14 : 17} min={2.4} className="rc-prata rc-titulo">{item.categoria}</FitText>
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

/** Vídeo da retrospectiva. Se não carregar, cai para a tela da fase (sem mensagem técnica no telão). */
export function VideoTela({ item, videoRef }) {
  const [falhou, setFalhou] = useState(false);
  if (falhou) return <Fase item={{ ...item, frases: [] }} />;
  return (
    <div className="rc-tela !p-0" style={{ background: '#000' }}>
      <video
        ref={videoRef}
        src={item.video}
        autoPlay
        playsInline
        preload="auto"
        onError={() => setFalhou(true)}
        onClick={(e) => {
          e.stopPropagation();
          const v = e.currentTarget;
          if (v.paused) v.play(); else v.pause();
        }}
        className="h-full w-full object-contain"
      />
    </div>
  );
}

function Pessoa({ p, n, Emblema }) {
  const foto = n === 1 ? 'min(40vh, 62vw)' : `min(${n === 2 ? 34 : 27}vh, ${Math.floor((86 / n) * 0.8)}vw)`;
  return (
    <div className="flex flex-col items-center gap-[2vh]" style={{ '--foto': foto }}>
      <div className="rc-foto-wrap">
        <div className="rc-moldura">
          <div className="rc-moldura-in">
            <Foto foto={p.foto} nome={p.nome} x={p.x} y={p.y} zoom={p.zoom} />
          </div>
        </div>
        <div className="rc-emblema"><Emblema /></div>
      </div>
      <div className="rc-nome-in" style={{ width: n === 1 ? 'min(92vw, 1600px)' : 'calc(var(--foto) * 1.5)', height: n === 1 ? '13vh' : '11vh' }}>
        <FitText max={n === 1 ? 8 : 5} min={2} className="font-extrabold text-white" style={{ textShadow: '0 0.6vmin 2.4vmin rgba(0,0,0,.7)' }}>{p.nome}</FitText>
      </div>
    </div>
  );
}

export function Revelacao({ item, indice }) {
  const Emblema = EMBLEMAS[indice % EMBLEMAS.length];
  const pessoas = (item.homenageados || []).filter((h) => h.nome);
  const n = Math.max(1, pessoas.length);
  return (
    <>
      <div className="rc-flash" />
      <Confete atraso={1.0} />
      <div className="rc-tela gap-[2vh]">
        <div className="rc-in" style={{ '--d': '0.5s', width: 'min(90vw, 1400px)', height: '6.5vh' }}>
          <FitText max={4} min={1.6} className="rc-selo !tracking-[0.2em] font-bold uppercase">{item.categoria}</FitText>
        </div>
        <div className="flex items-start justify-center" style={{ gap: '4vw' }}>
          {pessoas.map((p) => <Pessoa key={p.nome} p={p} n={n} Emblema={Emblema} />)}
        </div>
        <p className="rc-parabens rc-dourado font-black uppercase" style={{ fontSize: 'clamp(24px, 6.5vmin, 96px)', letterSpacing: '0.06em' }}>Parabéns!</p>
      </div>
    </>
  );
}

/** Encerramento automático: só os premiados (nunca quem falou nas fases). */
export function Encerramento({ pessoas }) {
  const { w, h } = useViewport();
  const n = Math.max(1, pessoas.length);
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
        {pessoas.length > 0 && (
          <div className="rc-galeria rc-in" style={{ '--d': '1s', '--sz': `${sz}px` }}>
            {pessoas.map((p, i) => (
              <div key={`${p.nome}-${i}`} className="rc-mini rc-in" style={{ '--d': `${1.1 + i * 0.07}s`, '--a': 'rc-fade' }}>
                <div className="rc-mini-foto">
                  <div style={{ '--foto': `${sz}px` }}>
                    <Foto foto={p.foto} nome={p.nome} x={p.x} y={p.y} zoom={p.zoom} />
                  </div>
                </div>
                <span className="rc-mini-nome" style={{ fontSize: Math.max(11, sz * 0.13) }}>{p.nome}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
