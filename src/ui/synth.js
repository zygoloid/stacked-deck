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
    let lo = 0, band = 0, lo2 = 0, band2 = 0;
    return this.add(at, secs, (t, u) => {
      const f = 2 * Math.sin((Math.PI * Math.min(lerp(f0, f1, u), RATE / 7)) / RATE);
      lo += f * band;
      band += f * (rnd() - lo - band / q);
      lo2 += f * band2;
      band2 += f * (band - lo2 - band2 / q);
      return band2;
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

// One card: the slide off the last, and the snap as it lands.
function flick(clip, at, rnd, gain = 1, pitch = 1) {
  return clip.hiss(at, 0.055, [2600 * pitch, 4600 * pitch], 1.1, rnd, { gain: gain * 0.55, attack: 0.012 })
    .hiss(at + 0.03, 0.03, 3300 * pitch, 1.6, rnd, { gain, attack: 0.0008 })
    .hiss(at + 0.03, 0.04, 520 * pitch, 1.2, rnd, { gain: gain * 0.5, attack: 0.001 });
}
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
  card: { variants: 5, make: (v) => flick(new Clip(0.09), 0, noise(11 + v), 1, 0.9 + v * 0.055).to(0.5) },
  drop: { variants: 3, make: (v) => new Clip(0.17).hiss(0, 0.15, [1100, 500], 0.8, noise(31 + v), { attack: 0.02 }).hiss(0.05, 0.1, 230, 1, noise(37 + v), { gain: 1.2 }).to(0.4) },
  riffle: {
    make: () => {
      const c = new Clip(0.62), rnd = noise(5);
      for (let i = 0, t = 0; i < 20; i++, t += 0.034 - i * 0.0009) flick(c, t, rnd, 0.55 + 0.3 * Math.sin(i * 2.4) ** 2, 0.85 + i * 0.012);
      return c.to(0.45);
    },
  },
  clash: { make: () => { const c = new Clip(0.2), rnd = noise(41); flick(c, 0, rnd, 1, 0.75); flick(c, 0.018, rnd, 1, 0.62); return thock(c, 0.034, 0.35, rnd, 1.5).to(0.5); } },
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
