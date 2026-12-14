// Tiny WebAudio synth: no assets, everything is oscillators and noise.
let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (muted) return;
  try {
    const a = ac(), t = a.currentTime + delay;
    const osc = a.createOscillator(), g = a.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(a.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch { /* audio is decoration */ }
}

function noise(dur, gain = 0.08, freq = 900) {
  if (muted) return;
  try {
    const a = ac(), t = a.currentTime;
    const buf = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = a.createBufferSource(); src.buffer = buf;
    const filter = a.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = freq;
    const g = a.createGain(); g.gain.value = gain;
    src.connect(filter).connect(g).connect(a.destination);
    src.start(t);
  } catch { /* ignore */ }
}

export const sfx = {
  cast() { noise(0.35, 0.05, 2400); tone(660, 0.25, 'sine', 0.05, 1320); },
  splash() { noise(0.3, 0.12, 700); },
  bite() { tone(1180, 0.12, 'triangle', 0.14); tone(1560, 0.16, 'triangle', 0.14, null, 0.1); },
  hook() { tone(420, 0.18, 'square', 0.07, 840); noise(0.2, 0.08, 1200); },
  reelTick() { tone(1900, 0.03, 'square', 0.025); },
  snap() { noise(0.18, 0.16, 3200); tone(220, 0.3, 'sawtooth', 0.08, 90); },
  coin() { tone(1320, 0.1, 'triangle', 0.1); tone(1760, 0.18, 'triangle', 0.1, null, 0.08); },
  catchJingle(rare) {
    const notes = rare ? [659, 880, 1108, 1318, 1760] : [659, 880, 1108];
    notes.forEach((n, i) => tone(n, 0.28, 'triangle', 0.11, null, i * 0.11));
  },
  buy() { tone(880, 0.12, 'triangle', 0.1); tone(1174, 0.2, 'triangle', 0.1, null, 0.09); },
  perfect() { tone(1568, 0.14, 'triangle', 0.13); tone(2093, 0.22, 'triangle', 0.12, null, 0.07); },
  streak(n) { const base = 740 + Math.min(n, 6) * 90; tone(base, 0.12, 'triangle', 0.1); tone(base * 1.335, 0.18, 'triangle', 0.1, null, 0.08); },
  quest() { [880, 1108, 1318, 1760].forEach((n, i) => tone(n, 0.3, 'triangle', 0.11, null, i * 0.1)); },
  golden() { [659, 988, 1318, 1975].forEach((n, i) => tone(n, 0.5, 'sine', 0.1, null, i * 0.14)); },
  weather() { noise(0.7, 0.035, 500); },
  // The Moon Koi sting: a slow pentatonic harp shimmer under a moonbeam.
  legendary() {
    [587, 880, 1174, 1568, 2093, 2637].forEach((n, i) => tone(n, 0.9, 'sine', 0.09, null, i * 0.16));
    tone(293, 1.6, 'triangle', 0.07);
  },
  record() { [1046, 1318, 1568].forEach((n, i) => tone(n, 0.32, 'triangle', 0.11, null, i * 0.09)); },
  meow() { tone(720, 0.22, 'sine', 0.05, 980); tone(980, 0.18, 'sine', 0.04, 640, 0.16); },
  // A rolling drumroll while a mystery fish is on the line…
  drumroll() {
    for (let i = 0; i < 14; i++) {
      setTimeout(() => noise(0.05, 0.05 + i * 0.006, 1400), i * 85);
    }
  },
  // …and the confetti fanfare when the ??? is finally revealed.
  reveal() {
    [523, 659, 784, 1046, 1318, 1568].forEach((n, i) => tone(n, 0.42, 'triangle', 0.12, null, i * 0.09));
    noise(0.5, 0.07, 3600);
  },
  // Each easter-egg fish gets its own little chime.
  secret(kind) {
    const tunes = {
      lantern: [880, 1108, 1318], bell: [2093, 2637, 2093],
      bottle: [659, 880, 659, 988], purse: [1568, 2093, 1568, 2093, 2637],
      moon: [587, 740, 880], rainbow: [784, 988, 1174, 1568, 1975],
    };
    (tunes[kind] || tunes.lantern).forEach((n, i) => tone(n, 0.36, 'sine', 0.11, null, i * 0.13));
  },
  jump() { noise(0.22, 0.1, 900); tone(520, 0.2, 'sine', 0.06, 1040); },
  win() { [523, 659, 784, 1046, 1318].forEach((n, i) => tone(n, 0.45, 'triangle', 0.12, null, i * 0.16)); },
  lose() { [392, 330, 262].forEach((n, i) => tone(n, 0.4, 'sine', 0.1, null, i * 0.2)); },
};
