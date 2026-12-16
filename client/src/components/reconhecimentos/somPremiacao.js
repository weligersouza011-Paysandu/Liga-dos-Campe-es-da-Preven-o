/**
 * Som de premiação sintetizado no navegador (Web Audio), sem arquivos.
 * Só cria o áudio depois de um clique do usuário (botão de som).
 */
let ctx = null;

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, start, len, vol, type = 'triangle') {
  const c = ac();
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(vol, c.currentTime + start + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0008, c.currentTime + start + len);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + start);
  o.stop(c.currentTime + start + len + 0.05);
}

function noise(start, len, vol, freq = 3000) {
  const c = ac();
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource();
  s.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(c.destination);
  s.start(c.currentTime + start);
}

const SONS = {
  /** Rufar crescente de tensão. */
  suspense() {
    for (let i = 0; i < 14; i += 1) tone(90 + i * 4, i * 0.11, 0.12, 0.05 + i * 0.006, 'sine');
    tone(196, 0, 1.6, 0.03, 'sawtooth');
  },
  /** Fanfarra + aplausos. */
  revelacao() {
    noise(0, 0.5, 0.25, 5000);
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, 0.12 + i * 0.14, 0.9, 0.09));
    [523.3, 659.3, 784, 1046.5].forEach((f) => tone(f, 0.75, 1.6, 0.07));
    for (let i = 0; i < 18; i += 1) noise(0.9 + Math.random() * 3, 0.12, 0.1, 2500 + Math.random() * 3000);
  },
  abertura() {
    [392, 523.3, 659.3, 784].forEach((f, i) => tone(f, i * 0.16, 1.2, 0.07));
  },
  final() {
    SONS.revelacao();
    [659.3, 784, 1046.5, 1318.5].forEach((f, i) => tone(f, 1.2 + i * 0.16, 1.4, 0.07));
  },
};

export function tocar(nome) {
  try {
    SONS[nome]?.();
  } catch {
    /* áudio indisponível: segue sem som */
  }
}

/** Libera o áudio (precisa ser chamado dentro de um clique). */
export function liberarAudio() {
  try {
    ac();
  } catch {
    /* ignora */
  }
}
