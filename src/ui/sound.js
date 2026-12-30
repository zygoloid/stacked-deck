// Plays the game's sounds (synth.js). Browsers let a page make sound only
// once the player has pressed something, so nothing is set up until then; it
// rests when quiet or out of sight, and the button (soundButton) turns it
// off for good, remembered in this browser.
import { SOUNDS, RATE } from './synth.js';
import { h, s } from './dom.js';

const KEY = 'stacked-deck-sound';
const VOLUME = 0.6;
const REST_MS = 15000;      // quiet this long, let the audio device go
const GAP_MS = 38;          // the same sound no more often than this
const inPage = typeof window !== 'undefined';
const Context = inPage ? window.AudioContext ?? window.webkitAudioContext : undefined;

const load = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
let on = inPage && load();
let audio = null, out = null, pressed = false, restTimer = 0;
const clips = new Map(), turn = new Map(), last = new Map(), buttons = new Set();
// The last sounds asked for while on, for tests.
export const heard = [];

function wake() {
  if (!on || !pressed || !Context || document.hidden) return false;
  try {
    if (!audio) {
      audio = new Context();
      // A limiter, so that many at once don't crackle.
      const limit = audio.createDynamicsCompressor();
      Object.assign(limit.threshold, { value: -12 }); Object.assign(limit.ratio, { value: 8 }); Object.assign(limit.attack, { value: 0.002 });
      out = audio.createGain();
      out.gain.value = VOLUME;
      out.connect(limit).connect(audio.destination);
    }
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch { audio = null; return false; } // (no audio device)
  clearTimeout(restTimer);
  restTimer = setTimeout(rest, REST_MS);
  return true;
}
const rest = () => { if (audio?.state === 'running') audio.suspend().catch(() => {}); };

function clip(name) {
  const { variants = 1, make } = SOUNDS[name], v = (turn.get(name) ?? 0) % variants, key = `${name}${v}`;
  turn.set(name, v + 1);
  if (!clips.has(key)) {
    const data = make(v), buf = audio.createBuffer(1, data.length, RATE);
    buf.copyToChannel(data, 0);
    clips.set(key, buf);
  }
  return clips.get(key);
}

// Play `name` after `after` seconds, as loud as `gain`, at `speed`.
export function play(name, { gain = 1, after = 0, speed = 1 } = {}) {
  const at = performance.now() + after * 1000;
  if (Math.abs(at - (last.get(name) ?? -Infinity)) < GAP_MS || !wake()) return;
  last.set(name, at);
  heard.push(name);
  if (heard.length > 200) heard.shift();
  const src = audio.createBufferSource(), g = audio.createGain();
  src.buffer = clip(name);
  src.playbackRate.value = speed * (0.95 + Math.random() * 0.1);
  g.gain.value = gain;
  src.connect(g).connect(out);
  src.start(audio.currentTime + after);
}

// What a round sounded like. `moved`: cards that changed place; `dropped`,
// `paid`: hands; `acts`: which of the croupiers with moves of their own were
// seen making them (board.js, MOVES); `secs`: how long the cards take to move
// (0: they jump); `back`: undone. However fast the run, it stays a patter.
let lastRound = -Infinity;
export function playRound({ moved, dropped = 0, paid = 0, acts = [], secs = 0, back = false }) {
  const now = performance.now();
  if (!secs && now - lastRound < 130) return;
  lastRound = now;
  const land = secs * 0.55;
  if (acts.includes('riffle')) play('riffle', { gain: 0.6 });
  if (acts.includes('war')) play('clash', { gain: 0.7, after: Math.max(0, secs * 0.4 - 0.05) });
  // One slide as they go, a second over it if there are many: never a beat
  // for each card, and no two rounds quite alike.
  const vary = () => 0.7 + 0.5 * Math.random();
  const loud = (back ? 0.6 : 0.85) * (secs ? 1 : 0.6), speed = back ? 0.88 : secs && secs < 0.3 ? 1.15 : 1;
  if (moved) play('card', { gain: loud * vary(), after: secs * 0.15 * Math.random(), speed });
  if (moved > 6 && secs) play('card', { gain: loud * 0.6 * vary(), after: secs * (0.25 + 0.2 * Math.random()), speed: speed * 0.9 });
  if (dropped) play('drop', { gain: 0.7, after: land });
  if (paid) play('chip', { gain: secs ? 0.9 : 0.5, after: secs * 0.85 });
}

function setOn(v) {
  on = v;
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked */ }
  if (on) play('chip'); else rest();
  showButtons();
}
function showButtons() {
  for (const b of buttons) {
    if (!b.isConnected && b.shown) { buttons.delete(b); continue; }
    b.shown = true;
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Turn the sound off' : 'Turn the sound on';
    b.classList.toggle('off', !on);
  }
}
// The button that turns sound on and off.
export function soundButton(cls = '') {
  const b = h('button', { class: `sound-btn ${cls}`.trim(), 'aria-label': 'Sound', 'aria-pressed': String(on), title: on ? 'Turn the sound off' : 'Turn the sound on', onclick: (e) => { e.stopPropagation(); setOn(!on); } },
    s('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' },
      s('path', { d: 'M3 7.5v5h3.2L10.5 16V4L6.2 7.5Z', fill: 'currentColor' }),
      s('path', { class: 'waves', d: 'M13 7.4a3.8 3.8 0 0 1 0 5.2M15.2 5.2a6.9 6.9 0 0 1 0 9.6' }),
      s('path', { class: 'cross', d: 'M13 7.8l4.4 4.4M17.4 7.8L13 12.2' })));
  b.classList.toggle('off', !on);
  buttons.add(b);
  return b;
}

if (inPage) {
  // (iOS starts audio only from the end of a touch, others from its start.)
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
    window.addEventListener(t, () => { pressed = true; if (audio?.state !== 'running') wake(); }, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) rest(); });
  window.addEventListener('storage', (e) => { if (e.key === KEY) { on = load(); if (!on) rest(); showButtons(); } });
}
