/**
 * Sons da cerimônia sintetizados no navegador (Web Audio), sem arquivos.
 * Só cria o áudio depois de um clique/tecla do usuário.
 *
 * `tocar(nome)` devolve `{ parar() }`: o rufar de tambores (suspense) continua
 * até o clique que revela o reconhecido, e a comemoração (revelação) toca
 * junto com o aparecimento da pessoa.
 */
let ctx = null;
let ruidoBuf = null;

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Barramento próprio de cada som, para poder silenciá-lo de uma vez. */
function barramento(vol = 1) {
  const c = ac();
  const g = c.createGain();
  g.gain.value = vol;
  g.connect(c.destination);
  return g;
}

function ruido() {
  const c = ac();
  if (!ruidoBuf) {
    ruidoBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = ruidoBuf.getChannelData(0);
    for (let i = 0; i < d.length; i += 1) d[i] = Math.random() * 2 - 1;
  }
  return ruidoBuf;
}

/** Nota com ataque curto e queda exponencial. `t` é tempo absoluto do contexto. */
function nota(out, freq, t, len, vol, type = 'triangle', filtro = 0) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  if (filtro) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filtro;
    o.connect(f).connect(g);
  } else {
    o.connect(g);
  }
  g.connect(out);
  o.start(t);
  o.stop(t + len + 0.05);
}

/** Rajada de ruído filtrada (caixa, prato, palmas). */
function chiado(out, t, len, vol, freq, tipo = 'bandpass', q = 0.8) {
  const c = ac();
  const s = c.createBufferSource();
  s.buffer = ruido();
  const f = c.createBiquadFilter();
  f.type = tipo;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 1.5);
  s.stop(t + len + 0.02);
}

/** Batida de caixa (tarola). */
function caixa(out, t, vol) {
  chiado(out, t, 0.09, vol, 2400, 'bandpass', 0.7);
  nota(out, 190, t, 0.07, vol * 0.5, 'triangle');
}

/** Tímpano grave. */
function timpano(out, t, vol, len = 0.7) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(58, t + 0.25);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len + 0.05);
}

function prato(out, t, vol, len = 1.8) {
  chiado(out, t, len, vol, 6500, 'highpass', 0.5);
}

/** Palmas: muitas batidas curtas, crescendo e esvaziando. */
function palmas(out, t, dur, vol) {
  const n = Math.floor(dur * 55);
  for (let i = 0; i < n; i += 1) {
    const x = i / n;
    const dens = Math.sin(Math.PI * Math.min(1, x * 1.15)) ** 0.7; // sobe rápido, desce no fim
    if (Math.random() > dens) continue;
    chiado(out, t + x * dur + Math.random() * 0.03, 0.05 + Math.random() * 0.05, vol * (0.5 + Math.random() * 0.5), 1500 + Math.random() * 3500, 'bandpass', 1.2);
  }
}

/** Assobio de torcida (sobe e vibra). */
function assobio(out, t, vol) {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  const lfo = c.createOscillator();
  const lg = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(1700, t);
  o.frequency.exponentialRampToValueAtTime(2700, t + 0.5);
  lfo.frequency.value = 22;
  lg.gain.value = 60;
  lfo.connect(lg).connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.7);
  o.connect(g).connect(out);
  o.start(t);
  lfo.start(t);
  o.stop(t + 0.75);
  lfo.stop(t + 0.75);
}

/** Acorde de metais (dó maior) a partir de `t`. */
function metais(out, t, len, vol, notas) {
  notas.forEach((f) => nota(out, f, t, len, vol, 'sawtooth', 2400));
}

function handle(bus, extra) {
  return {
    parar() {
      try {
        extra?.();
        const c = ac();
        bus.gain.cancelScheduledValues(c.currentTime);
        bus.gain.setValueAtTime(bus.gain.value, c.currentTime);
        bus.gain.linearRampToValueAtTime(0.0001, c.currentTime + 0.12);
      } catch {
        /* ignora */
      }
    },
  };
}

const SONS = {
  /** Rufar de tambores: caixa acelerando e ficando mais forte, com tímpanos, até ser interrompido. */
  suspense() {
    const c = ac();
    const bus = barramento(1);
    const t0 = c.currentTime + 0.05;
    let prox = t0;
    let proxTimp = t0;
    let par = 0;
    const agendar = () => {
      const limite = c.currentTime + 0.3;
      while (prox < limite) {
        const el = prox - t0;
        const forca = Math.min(1, 0.3 + el * 0.09);
        par += 1;
        caixa(bus, prox, 0.32 * forca * (par % 2 ? 1 : 0.85));
        const taxa = Math.min(24, 10 + el * 2.2); // batidas por segundo
        prox += (1 / taxa) * (0.9 + Math.random() * 0.2);
      }
      while (proxTimp < limite) {
        const el = proxTimp - t0;
        timpano(bus, proxTimp, 0.32 * Math.min(1, 0.5 + el * 0.08), 0.6);
        proxTimp += Math.max(0.35, 1.0 - el * 0.08);
      }
    };
    agendar();
    const id = setInterval(agendar, 90);
    return handle(bus, () => clearInterval(id));
  },

  /** Comemoração: batida + prato, fanfarra, aplausos e assobios; fecha junto do "Parabéns!". */
  revelacao() {
    const c = ac();
    const t = c.currentTime + 0.02;
    const bus = barramento(1);
    // impacto da revelação
    timpano(bus, t, 0.7, 1.2);
    prato(bus, t, 0.35, 2.2);
    // "tã-tã-tã-TÃÃ": fanfarra
    const dó = [261.6, 329.6, 392];
    metais(bus, t + 0.05, 0.28, 0.07, [392, 523.3]);
    metais(bus, t + 0.3, 0.28, 0.07, [392, 523.3]);
    metais(bus, t + 0.55, 0.28, 0.07, [440, 587.3]);
    metais(bus, t + 0.85, 2.4, 0.09, [...dó, 523.3, 659.3, 784]);
    // brilho de campainhas subindo
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => nota(bus, f, t + 0.9 + i * 0.09, 1.4, 0.04, 'sine'));
    // aplausos + assobios
    palmas(bus, t + 0.2, 7.5, 0.16);
    [0.6, 1.4, 2.3, 3.4].forEach((d) => assobio(bus, t + d, 0.04));
    // Parabéns! (entra junto da animação do texto)
    timpano(bus, t + 1.8, 0.5, 0.9);
    prato(bus, t + 1.8, 0.2, 1.4);
    return handle(bus);
  },

  abertura() {
    const c = ac();
    const bus = barramento(1);
    [392, 523.3, 659.3, 784].forEach((f, i) => nota(bus, f, c.currentTime + i * 0.16, 1.2, 0.07));
    return handle(bus);
  },

  final() {
    const c = ac();
    const bus = barramento(1);
    const t = c.currentTime + 0.02;
    timpano(bus, t, 0.7, 1.2);
    prato(bus, t, 0.35, 2.4);
    metais(bus, t + 0.05, 0.3, 0.07, [392, 523.3]);
    metais(bus, t + 0.3, 0.3, 0.07, [523.3, 659.3]);
    metais(bus, t + 0.6, 3, 0.09, [261.6, 329.6, 392, 523.3, 659.3, 784, 1046.5]);
    [1046.5, 1318.5, 1568, 2093].forEach((f, i) => nota(bus, f, t + 1.0 + i * 0.12, 1.8, 0.04, 'sine'));
    palmas(bus, t + 0.2, 9, 0.17);
    [0.7, 1.8, 3.1, 4.4].forEach((d) => assobio(bus, t + d, 0.04));
    return handle(bus);
  },
};

/** Toca um som e devolve `{ parar() }` (ou null se não houver áudio). */
export function tocar(nome) {
  try {
    return SONS[nome]?.() || null;
  } catch {
    return null; // áudio indisponível: segue sem som
  }
}

/** Libera o áudio (precisa ser chamado dentro de um clique/tecla). */
export function liberarAudio() {
  try {
    ac();
  } catch {
    /* ignora */
  }
}
