// The game's sounds, made from scratch: each is a function that fills in a
// short piece of audio, so there are no recordings to load or to license.
// Plain arithmetic, no browser needed (test/sound.js checks every one);
// sound.js plays them. docs/architecture.md, "Sound".
export const RATE = 44100;

// (The same sound each time: seeded noise.)
const noise = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
};
const lerp = (a, b, u) => a + (b - a) * u;

// A piece of `secs` seconds that parts are added to.
class Clip {
  constructor(secs) { this.data = new Float32Array(Math.ceil(secs * RATE)); }

  // Add `fn(t)` from `at` for `secs`, eased in over `attack` and dying away
  // to a thousandth by its end (`curve` 1), or slower at first (< 1).
  add(at, secs, fn, { gain = 1, attack = 0.001, curve = 1 } = {}) {
    const i0 = Math.round(at * RATE), n = Math.min(Math.round(secs * RATE), this.data.length - i0);
    for (let i = 0; i < n; i++) {
      const t = i / RATE, u = i / n;
      this.data[i0 + i] += gain * Math.min(1, t / attack) * Math.exp(-6.9 * u ** (1 / curve)) * Math.min(1, (n - i) / 64) * fn(t, u);
    }
    return this;
  }

  // Something struck: a sine for each [Hz, loudness, seconds] it rings with.
  ring(at, modes, gain = 1, attack = 0.0006) {
    for (const [hz, a, secs] of modes) this.add(at, secs, (t) => Math.sin(2 * Math.PI * hz * t), { gain: gain * a, attack });
    return this;
  }

  // Noise through a band-pass at `hz` (or gliding, [from, to]) as wide as 1/q
  // (twice over, for steep sides).
  hiss(at, secs, hz, q, rnd, opts) {
    const [f0, f1] = Array.isArray(hz) ? hz : [hz, hz];
    const s = [0, 0, 0, 0]; // (a filter that is steady at any pitch and width)
    return this.add(at, secs, (t, u) => {
      const g = Math.tan((Math.PI * lerp(f0, f1, u)) / RATE), a = 1 / (1 + g * (g + 1 / q));
      let x = rnd();
      for (let k = 0; k < 4; k += 2) {
        const band = a * (s[k] + g * (x - s[k + 1])), low = s[k + 1] + g * band;
        s[k] = 2 * band - s[k];
        s[k + 1] = 2 * low - s[k + 1];
        x = band;
      }
      return x;
    }, opts);
  }

  // As loud as `peak` at its loudest.
  to(peak) {
    let m = 0;
    for (const v of this.data) m = Math.max(m, Math.abs(v));
    for (let i = 0; i < this.data.length; i++) this.data[i] *= peak / m;
    return this.data;
  }
}

// One card sliding over others or the cloth: a breath of paper that swells and
// dies away, uneven as it goes, and settles. Nothing in it starts sharply: a
// snap, however small, makes a run of cards sound like typing.
function slide(clip, at, secs, rnd, gain = 1, pitch = 1) {
  const waver = [0, 1, 2].map(() => [9 + 14 * Math.abs(rnd()), 3 * rnd()]);
  const part = new Clip(secs + 0.09);
  part.hiss(0, secs, [1300 * pitch, 2500 * pitch], 0.8, rnd, { attack: secs * 0.4, curve: 0.4 })
    .hiss(0, secs * 0.9, [3600 * pitch, 4800 * pitch], 0.9, rnd, { gain: 0.25, attack: secs * 0.45, curve: 0.4 })
    .hiss(secs * 0.6, 0.09, 620 * pitch, 0.6, rnd, { gain: 0.35, attack: 0.022, curve: 0.7 });
  const i0 = Math.round(at * RATE);
  for (let i = 0; i < part.data.length && i0 + i < clip.data.length; i++) {
    const t = i / RATE;
    clip.data[i0 + i] += gain * part.data[i] * (1 + 0.16 * waver.reduce((a, [hz, ph]) => a + Math.sin(2 * Math.PI * hz * t + ph), 0));
  }
  return clip;
}
// The edge of a card let go in a shuffle: short, but soft.
const flutter = (clip, at, rnd, gain, pitch) => clip.hiss(at, 0.05, [2300 * pitch, 3300 * pitch], 0.6, rnd, { gain, attack: 0.009, curve: 0.7 });
// Two clay chips meeting.
const clink = (clip, at, gain, k = 1) => clip.ring(at, [[2350 * k, 1, 0.07], [3720 * k, 0.75, 0.055], [5480 * k, 0.4, 0.035], [980 * k, 0.35, 0.03]], gain);
// Wood on boards, through a carpet.
const thock = (clip, at, gain, rnd, k = 1) => clip.ring(at, [[168 * k, 1, 0.13], [312 * k, 0.6, 0.08], [655 * k, 0.3, 0.04]], gain)
  .hiss(at, 0.035, 900 * k, 0.9, rnd, { gain: gain * 0.5 });
// A bar of a vibraphone.
const bar = (clip, at, hz, gain, secs = 1.4) => clip.ring(at, [[hz, 1, secs], [hz * 3.98, 0.16, secs * 0.3], [hz * 9.7, 0.05, 0.06]], gain, 0.002);

// Name -> how to make it. An `n` in `variants` gives as many slightly
// different ones, taken in turn.
const N = (midi) => 440 * 2 ** ((midi - 69) / 12);
export const SOUNDS = {
  // Cards.
  card: { variants: 7, make: (v) => slide(new Clip(0.31), 0, 0.17 + 0.05 * ((v * 3) % 7) / 6, noise(11 + v * 7), 1, 0.88 + 0.24 * ((v * 5) % 7) / 6).to(0.3) },
  drop: { variants: 3, make: (v) => new Clip(0.17).hiss(0, 0.15, [1100, 500], 0.8, noise(31 + v), { attack: 0.02 }).hiss(0.05, 0.1, 230, 1, noise(37 + v), { gain: 1.2 }).to(0.4) },
  riffle: {
    make: () => {
      const c = new Clip(0.62), rnd = noise(5);
      for (let i = 0, t = 0; i < 24; i++, t += 0.028 - i * 0.0007 + 0.003 * rnd()) flutter(c, t, rnd, 0.6 + 0.3 * Math.sin(i * 2.4) ** 2, 0.85 + i * 0.012);
      return slide(c, 0.4, 0.16, rnd, 0.8).to(0.32);
    },
  },
  clash: { make: () => { const c = new Clip(0.2), rnd = noise(41); slide(c, 0, 0.09, rnd, 1, 0.8); return c.hiss(0.05, 0.12, [1300, 600], 0.6, rnd, { gain: 1.6, attack: 0.008 }).to(0.4); } },
  page: { make: () => new Clip(0.4).hiss(0, 0.3, [900, 2600], 0.7, noise(51), { attack: 0.09, curve: 0.6 }).hiss(0.2, 0.16, [2400, 1300], 0.8, noise(53), { gain: 0.7, attack: 0.02 }).to(0.3) },
  // Chips.
  chip: { variants: 4, make: (v) => clink(clink(new Clip(0.17), 0, 1, 1 + v * 0.03), 0.042 + v * 0.006, 0.55, 1.07 + v * 0.02).to(0.5) },
  // Tables, and what is on them.
  place: { variants: 3, make: (v) => thock(new Clip(0.16), 0, 1, noise(61 + v), 1 + v * 0.05).to(0.6) },
  remove: { variants: 2, make: (v) => thock(new Clip(0.2).hiss(0, 0.11, [420, 900], 0.9, noise(71 + v), { gain: 0.6, attack: 0.03 }), 0.07, 0.6, noise(73 + v), 1.5).to(0.4) },
  tick: { variants: 3, make: (v) => new Clip(0.045).ring(0, [[1450 + v * 60, 1, 0.022], [2900 + v * 90, 0.4, 0.012]]).hiss(0, 0.012, 3000, 1, noise(81 + v), { gain: 0.5 }).to(0.3) },
  scrape: { make: () => thock(new Clip(0.62).hiss(0, 0.5, [260, 420], 1.4, noise(91), { attack: 0.08, curve: 0.5 }), 0.42, 1, noise(93), 0.75).to(0.6) },
  // The floor safe.
  dial: { variants: 3, make: (v) => new Clip(0.09).ring(0, [[2100 + v * 40, 1, 0.03], [3350, 0.6, 0.05], [760, 0.5, 0.03]]).ring(0.03, [[1900, 0.4, 0.025]]).to(0.35) },
  bolts: { make: () => { const c = new Clip(0.8), rnd = noise(101); for (const [t, k] of [[0, 1], [0.13, 0.92], [0.28, 0.8]]) thock(c.ring(t, [[1180 * k, 0.4, 0.2], [1770 * k, 0.25, 0.14], [2630 * k, 0.15, 0.09]]), t, 1, rnd, 0.8 * k); return c.to(0.65); } },
  // How it went.
  stamp: { make: () => { const c = new Clip(0.34); return thock(c.add(0, 0.3, (t) => Math.sin(2 * Math.PI * (62 * t + 1.6 * (1 - Math.exp(-t * 30)))), { gain: 1.5 }), 0, 0.7, noise(111), 0.8).hiss(0, 0.07, 1500, 0.8, noise(113), { gain: 0.5 }).to(0.85); } },
  wrong: { make: () => { const c = new Clip(0.5); for (const [t, k] of [[0, 1], [0.15, 0.84]]) thock(c.ring(t, [[N(51) * k, 0.9, 0.3], [N(51) * 2 * k, 0.25, 0.16]], 1, 0.004), t, 0.5, noise(121), k); return c.to(0.5); } },
  pass: { make: () => bar(bar(new Clip(0.9), 0, N(74), 0.8, 0.7), 0.1, N(79), 1, 0.78).to(0.35) },
  clear: {
    make: () => {
      const c = new Clip(2.6);
      [55, 62, 67, 71, 74, 78, 81].forEach((m, i) => bar(c, i * 0.075, N(m), 0.9 - i * 0.05, 1.9));
      return bar(c, 0.72, N(86), 0.6, 1.7).to(0.5);
    },
  },
};
