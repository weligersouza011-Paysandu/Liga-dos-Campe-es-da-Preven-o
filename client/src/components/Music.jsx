import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

/**
 * Música de abertura. Toca `public/musica.mp3` se existir; senão, um tema
 * orquestral próprio gerado no navegador. Os navegadores só liberam áudio
 * depois de um toque, então ela começa no primeiro toque na tela.
 */
const STORAGE = 'liga.mute';
const BAR = 2.4; // segundos por acorde

// Progressão em Ré maior (composição própria): acorde + melodia (Hz).
const THEME = [
  { chord: [146.8, 220, 293.7, 370], lead: [587.3, 740] },
  { chord: [110, 220, 277.2, 329.6], lead: [659.3, 554.4] },
  { chord: [123.5, 246.9, 293.7, 370], lead: [587.3, 740] },
  { chord: [98, 196, 246.9, 293.7], lead: [784, 880] },
  { chord: [146.8, 220, 293.7, 440], lead: [880, 740] },
  { chord: [98, 246.9, 293.7, 392], lead: [784, 659.3] },
  { chord: [110, 220, 329.6, 440], lead: [659.3, 880] },
  { chord: [146.8, 293.7, 370, 440], lead: [740, 587.3] },
];

function note(ctx, out, freq, start, length, volume, type) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.15);
  gain.gain.setValueAtTime(volume, start + length - 0.25);
  gain.gain.linearRampToValueAtTime(0, start + length);
  osc.connect(gain).connect(out);
  osc.start(start);
  osc.stop(start + length);
}

function startSynth() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1800;
  filter.connect(ctx.destination);

  let bar = 0;
  let next = ctx.currentTime + 0.1;
  const schedule = () => {
    while (next < ctx.currentTime + 1) {
      const { chord, lead } = THEME[bar % THEME.length];
      chord.forEach((f) => {
        note(ctx, filter, f, next, BAR, 0.035, 'sawtooth');
        note(ctx, filter, f * 1.004, next, BAR, 0.025, 'sawtooth'); // efeito coro
      });
      lead.forEach((f, i) => note(ctx, filter, f, next + (i * BAR) / 2, BAR / 2, 0.07, 'triangle'));
      next += BAR;
      bar += 1;
    }
  };
  schedule();
  const timer = setInterval(schedule, 250);
  return () => {
    clearInterval(timer);
    ctx.close();
  };
}

export default function Music() {
  const [muted, setMuted] = useState(() => localStorage.getItem(STORAGE) === '1');
  const [unlocked, setUnlocked] = useState(false);
  const stopRef = useRef(null);

  useEffect(() => {
    const unlock = () => setUnlocked(true);
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    if (!unlocked || muted) return undefined;
    let cancelled = false;
    const file = new Audio('/musica.mp3');
    file.loop = true;
    file.volume = 0.5;
    file.play().then(
      () => {
        if (cancelled) file.pause();
        else stopRef.current = () => file.pause();
      },
      () => {
        if (!cancelled) stopRef.current = startSynth();
      }
    );
    // Para quando a tela do celular apaga ou a pessoa troca de app.
    const onVisibility = () => {
      if (document.hidden) setUnlocked(false);
      if (document.hidden) window.addEventListener('pointerdown', () => setUnlocked(true), { once: true });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stopRef.current?.();
      stopRef.current = null;
    };
  }, [unlocked, muted]);

  const toggle = () => {
    setMuted((prev) => {
      localStorage.setItem(STORAGE, prev ? '0' : '1');
      return !prev;
    });
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={muted ? 'Ligar música' : 'Desligar música'}
      className="fixed bottom-4 right-4 z-[60] flex h-12 w-12 items-center justify-center rounded-full border border-white/40 bg-night-700 text-white shadow-xl"
    >
      {muted ? <VolumeX className="h-6 w-6" /> : <Volume2 className="h-6 w-6" />}
    </button>
  );
}
