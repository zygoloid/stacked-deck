// SVG rendering of a casino floor: hexes, tables, port arrows and live cards.
import { s, SUIT_GLYPH, rankText, cardText, cardClass, isSpecialCard, SPECIAL_FACE } from './dom.js';
import {
  PORT_STYLE, infoFor, chipLabel, arrowsOf, SIDE_NAMES,
} from './croupiers.js';
import { hexKey } from './model.js';
import { DIRS } from '../engine.js';
import { fixedOf, isMover, desksMove, buildable, moverFloor, addDir } from '../score.js';
import { DESK_NAMES } from './sim.js';
import { bust, farBust, plate, tableColours } from './faces.js';

export const R = 50;                       // hex circumradius
const AP = R * Math.sqrt(3) / 2;           // apothem
const CHIP = 17;                           // a portrait's radius
const TABLE = 32;                          // a table's: smaller than its hex, so there is floor between them
const DROP_OPACITY = 0.72;                 // cards resting on the floor for one turn
const rad = (d) => (d * Math.PI) / 3;      // side d -> angle (clockwise from east)
const unit = (d) => [Math.cos(rad(d)), Math.sin(rad(d))];

export const center = ([q, r]) => [R * Math.sqrt(3) * (q + r / 2), R * 1.5 * r];

function corners(r = R) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = rad(i) - Math.PI / 6;
    pts.push(`${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
const HEX = corners(R - 1);
const HEX_IN = corners(R - 5);

// Exact 10-vertex outer boundary of two horizontally adjacent pointy-top hexes
// centred at (-AP, 0) and (+AP, 0), with circumradius `r` (so every edge keeps
// the exact same perpendicular gap as `corners(r)` does on a single hex).
function doubleHexCorners(r = R) {
  const ap = (r * Math.sqrt(3)) / 2;
  const waist = r - R / 2;
  const pts = [
    [-AP, -r], [0, -waist], [AP, -r], [AP + ap, -r / 2], [AP + ap, r / 2],
    [AP, r], [0, waist], [-AP, r], [-AP - ap, r / 2], [-AP - ap, -r / 2],
  ];
  return pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
}
const DOUBLE_HEX = doubleHexCorners(R - 1);
const DOUBLE_HEX_IN = doubleHexCorners(R - 5);
const DOUBLE_HEX_SEL = doubleHexCorners(R - 2);

// Edge d runs between corners at angles 60d-30 and 60d+30.
function edge(d, r = R, shrink = 1) {
  const a1 = rad(d) - (Math.PI / 6) * shrink, a2 = rad(d) + (Math.PI / 6) * shrink;
  const k = r * (shrink === 1 ? 1 : Math.cos(Math.PI / 6) / Math.cos((Math.PI / 6) * shrink));
  return [[k * Math.cos(a1), k * Math.sin(a1)], [k * Math.cos(a2), k * Math.sin(a2)]];
}

export function axialRound(fq, fr) {
  let q = Math.round(fq), r = Math.round(fr);
  const sx = Math.round(-fq - fr);
  const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(sx - (-fq - fr));
  if (dq > dr && dq > ds) q = -r - sx;
  else if (dr > ds) r = -q - sx;
  return [q, r];
}

// Pill text widths at 7px bold: digits and the deal list's separators are
// narrower than letters.
const CHAR_W = { '·': 2.2, '-': 2.6, '…': 7 };
const textWidth = (text) => [...text].reduce((w, ch) => w + (CHAR_W[ch] ?? (/\d/.test(ch) ? 4.1 : 4.6)), 0);
const pillWidth = (text) => Math.max(12, textWidth(text) + 6);

// A deal port's positions on one side as a pill label: runs of three or more
// consecutive positions collapse to "1-6"; if that is still wider than
// `maxW`, the tail is cut to "…". Returns { text, full } (full: uncut).
export function dealLabel(positions, maxW = Infinity) {
  const parts = [];
  for (let i = 0; i < positions.length;) {
    let j = i;
    while (j + 1 < positions.length && positions[j + 1] === positions[j] + 1) j++;
    if (j - i >= 2) parts.push(`${positions[i]}-${positions[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(positions[k]));
    i = j + 1;
  }
  const full = parts.join('·');
  if (pillWidth(full) <= maxW) return { text: full, full };
  let n = parts.length - 1;
  while (n > 1 && pillWidth(`${parts.slice(0, n).join('·')}·…`) > maxW) n--;
  return { text: `${parts.slice(0, n).join('·')}·…`, full };
}

const CARD_W = 15, CARD_H = 20, CARD_STEP = 11, MAX_SHOWN = 6;
// Zoomed out so far that a hex is drawn at less than FAR px a unit, the
// croupiers' portraits give way to simpler ones and bigger labels (style.css,
// .board.far).
const FAR = 0.86;
const MOVE_MS = 250;   // croupiers' moves are acted out only in steps at least this long
const DESK_CHIPS = ['#b3243a', '#22709a', '#2f8f57', '#16181d'];
const CHIP_DROP_MS = 320;
const FADE_MS = 150; // an arrow a click would take away turning grey (style.css)
const cardCount = (n) => `${n} card${n === 1 ? '' : 's'}`;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

const JOKER_COLOURS = ['#d62f4b', '#e9a100', '#1f9d55', '#2f6fd6'];

// Shadows are drawn, not CSS filters: a filter on each card and chip made
// every frame slow to paint (more so on a phone), and more so with more
// cards on the floor. A card's: its outline 1 down, with a soft edge (what
// drop-shadow(0 1px 1px rgba(0,0,0,.45)) drew). A chip's: a disc 2 down,
// shaded by a gradient falling off as a blur of 2 does (#chip-shadow, after
// drop-shadow(0 2px 2px rgba(0,0,0,.5))).
const CARD_SHADOW = (() => {
  const r = 2.2, w = CARD_W, h = CARD_H, y = 1;
  return `M${r},${y}H${w - r}A${r},${r} 0 0 1 ${w},${y + r}V${y + h - r}A${r},${r} 0 0 1 ${w - r},${y + h}`
    + `H${r}A${r},${r} 0 0 1 0,${y + h - r}V${y + r}A${r},${r} 0 0 1 ${r},${y}Z`;
})();
const cardShadow = () => s('path', { class: 'card-shadow', d: CARD_SHADOW });
const CHIP_SHADOW_R = CHIP + 3;
const chipShadowGradient = () => s('radialGradient', { id: 'chip-shadow' },
  ...[[CHIP - 3, 0.5], [CHIP - 2, 0.49], [CHIP - 1, 0.42], [CHIP - 0.5, 0.346], [CHIP, 0.25], [CHIP + 0.5, 0.154],
    [CHIP + 1, 0.079], [CHIP + 2, 0.011], [CHIP_SHADOW_R, 0]]
    .map(([r, a]) => s('stop', { offset: (r / CHIP_SHADOW_R).toFixed(3), 'stop-color': '#000', 'stop-opacity': a })));

// Make the children of `old` (an element on the page) match those of
// `fresh` (one just built), changing only what differs: an element that is
// the same as before is left alone, so the browser doesn't paint it again.
// (Building the cards afresh each frame made every card count as removed
// and added, so the whole area under them, arrows and all, was painted
// again every frame.) Children are matched by data-k where they have one,
// else in order by tag; `fresh` is emptied.
function morphChildren(old, fresh) {
  const olds = [...old.childNodes], news = [...fresh.childNodes];
  const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-k') : null);
  const byKey = new Map();
  for (const n of olds) if (keyOf(n) !== null) byKey.set(keyOf(n), n);
  const used = new Set(), match = new Map();
  let i = 0;
  for (const f of news) {
    const k = keyOf(f);
    let m = null;
    if (k !== null) m = byKey.get(k) ?? null;
    else {
      for (let j = i; j < olds.length; j++) {
        const o = olds[j];
        if (!used.has(o) && keyOf(o) === null && o.nodeName === f.nodeName) { m = o; i = j + 1; break; }
      }
    }
    if (m && m.nodeName === f.nodeName && !used.has(m)) { used.add(m); match.set(f, m); }
  }
  for (const o of olds) if (!used.has(o)) o.remove();
  let ref = old.firstChild;
  for (const f of news) {
    const m = match.get(f);
    if (!m) { old.insertBefore(f, ref); continue; }
    if (m.nodeType === 3) { if (m.data !== f.data) m.data = f.data; } else morph(m, f);
    if (m === ref) ref = ref.nextSibling;
    else old.insertBefore(m, ref);
  }
}
function morph(old, fresh) {
  for (const a of [...old.attributes]) if (!fresh.hasAttribute(a.name)) old.removeAttribute(a.name);
  for (const a of fresh.attributes) if (old.getAttribute(a.name) !== a.value) old.setAttribute(a.name, a.value);
  // (A card's face is `drawn`: the same again, its children are the same.)
  if (fresh.drawn !== undefined && old.drawn === fresh.drawn) return;
  old.drawn = fresh.drawn;
  morphChildren(old, fresh);
}

// Where a card's rank and suit are: [rank x, y, suit's right edge, y, font size,
// width of a 10]. On its own, or covered in part by the next card of its hand,
// which leaves its left ('row') or top ('col') showing. A card on the move
// between two of these has its rank and suit part of the way (mixFace).
const FACES = {
  open: [2, 8.6, CARD_W - 2, CARD_H - 2.2, 8.4, 8.4],
  row: [1, 8.4, 5.2, 16.8, 7.6, 6.6],
  col: [1, 7, CARD_W - 1.2, 6.9, 7.6, 6.6],
};
const mixFace = (a, b, u) => (!a || a === b || u >= 1 ? b : a.map((v, i) => v + (b[i] - v) * u));

// One little card at (x, y). Special cards get a centred face and their own
// colours (style.css: .scard.sp.joker.mono / .joker.colour / .ad.front / .ad.back).
// `face`: where its rank and suit are (FACES). `rot`: in degrees.
function cardSvg(c, x, house, y = 0, opacity = 1, { face: at = FACES.open, rot = 0 } = {}) {
  const g = s('g', {
    class: `scard ${cardClass(c)}${house ? ' house' : ''}`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})${rot ? ` rotate(${rot.toFixed(1)},${CARD_W / 2},${CARD_H / 2})` : ''}`,
    opacity: opacity < 1 ? opacity.toFixed(2) : undefined,
  }, cardShadow(), s('rect', { width: CARD_W, height: CARD_H, rx: 2.2 }));
  g.drawn = `${c} ${at}`;
  if (isSpecialCard(c)) {
    const f = SPECIAL_FACE[c];
    if (c === '$$') g.append(s('rect', { class: 'sp-band', x: 1.5, y: 1.5, width: CARD_W - 3, height: CARD_H - 3, rx: 1.4 }));
    if (c === '?') g.append(s('rect', { class: 'sp-stripe', x: 1.5, y: 1.5, width: CARD_W - 3, height: 2.6 }));
    if (c === '??') {
      const w = (CARD_W - 3) / 4;
      JOKER_COLOURS.forEach((fill, k) => g.append(s('rect', { class: 'sp-stripe', x: 1.5 + k * w, y: 1.5, width: w + 0.05, height: 2.6, style: { fill } })));
    }
    if (f.pip) g.append(s('text', { x: 1.8, y: CARD_H - 1.8, class: 'pip' }, f.pip));
    // Centred on the part a following card doesn't cover.
    const face = s('text', { x: CARD_STEP / 2 + 1.2, y: 13.2, class: `face${f.face.length > 1 ? ' two' : ''}`, 'text-anchor': 'middle' });
    if (c === '??') face.append(s('tspan', { style: { fill: JOKER_COLOURS[0] } }, '?'), s('tspan', { style: { fill: JOKER_COLOURS[3] } }, '?'));
    else face.textContent = f.face;
    g.append(face);
    return g;
  }
  const [rx, ry, sx, sy, size, ten] = at.map((v) => +v.toFixed(2));
  const style = size === FACES.open[4] ? undefined : `font-size:${size}px`;
  const narrow = rankText(c).length > 1 && at !== FACES.open;
  g.append(s('text', { x: rx, y: ry, class: 'rank', style, textLength: narrow ? ten : undefined, lengthAdjust: narrow ? 'spacingAndGlyphs' : undefined }, rankText(c)),
    s('text', { x: sx, y: sy, class: 'suit', style, 'text-anchor': 'end' }, SUIT_GLYPH[c[1]]));
  return g;
}

// The card standing for the last `n` of a long hand, at (x, y).
const moreCard = (n, x, y, opacity = 1) => s('g', { class: 'scard more', transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`, opacity: opacity < 1 ? opacity.toFixed(2) : undefined },
  cardShadow(), s('rect', { width: CARD_W, height: CARD_H, rx: 2.2 }),
  s('text', { x: CARD_W / 2, y: 13, 'text-anchor': 'middle' }, `+${n}`));

// A name for each card object, to tell it from others like it.
const cardIds = new WeakMap();
let lastCardId = 0;
const cardId = (card) => {
  if (!cardIds.has(card)) cardIds.set(card, `${++lastCardId}`);
  return cardIds.get(card);
};

const cardsTouch = (a, b) => Math.abs(a.x - b.x) < CARD_W && Math.abs(a.y - b.y) < CARD_H;
// The order to draw cards on the move in, back to front. `items` are in the
// order they end up in: { id, x, y, hand, from: { x, y, z } | undefined, to: { x, y } }.
// Cards on top of each other as they set off stay as they were (by z) until
// they are clear of each other, which `apart` (kept through the step) records;
// ones that never are, and end the other way round, change half way (`late`).
// A pile's cards going to different hands stay as they were all the way.
function stackOrder(items, apart, late) {
  const below = items.map(() => []);
  const byX = items.map((_, i) => i).sort((a, c) => items[a].x - items[c].x);
  const pair = (a, c) => (a.id < c.id ? `${a.id}|${c.id}` : `${c.id}|${a.id}`);
  // Pairs that set off together, and the pile each card was in.
  if (!apart.pairs) {
    const pile = apart.pile = new Map(items.map((it) => [it.id, it.id]));
    apart.pairs = items.flatMap((a, i) => items.slice(i + 1).filter((c) => a.from && c.from && cardsTouch(a.from, c.from)).map((c) => [a.id, c.id]));
    for (const [i, j] of apart.pairs) {
      const x = pile.get(i), y = pile.get(j);
      if (x !== y) for (const [k, v] of pile) if (v === y) pile.set(k, x);
    }
    apart.set = new Set(apart.pairs.map(([i, j]) => (i < j ? `${i}|${j}` : `${j}|${i}`)));
  }
  const asWas = (a, c) => {
    if (!a.from || !c.from || a.from.z === c.from.z || (late && cardsTouch(a.to, c.to))) return false;
    if (a.hand !== c.hand) return apart.pile.has(a.id) && apart.pile.get(a.id) === apart.pile.get(c.id);
    return apart.set.has(pair(a, c)) && !apart.has(pair(a, c));
  };
  const at = new Map(items.map((it) => [it.id, it]));
  for (const [i, j] of apart.pairs) {
    const a = at.get(i), c = at.get(j);
    if (a && c && !cardsTouch(a, c)) apart.add(pair(a, c));
  }
  byX.forEach((i, k) => {
    for (let m = k + 1; m < byX.length && items[byX[m]].x - items[i].x < CARD_W; m++) {
      const lo = Math.min(i, byX[m]), hi = Math.max(i, byX[m]), a = items[lo], c = items[hi];
      if (!cardsTouch(a, c)) continue;
      if (asWas(a, c) && a.from.z > c.from.z) below[lo].push(hi);
      else below[hi].push(lo);
    }
  });
  const out = [], seen = new Set();
  const visit = (i) => {
    if (seen.has(i)) return;
    seen.add(i);
    below[i].forEach(visit);
    out.push(items[i]);
  };
  items.forEach((_, i) => visit(i));
  return out;
}

// Every hand on a live cell: in its slots, waiting to be placed, or held.
function liveHands(lc) {
  const out = [];
  lc.slots.forEach((hand) => { if (hand) out.push(hand); });
  for (const [, hand] of lc.pending) out.push(hand);
  if (lc.held) {
    if (lc.fn === 'gather') out.push(lc.held[0]);
    else out.push(...Object.values(lc.held));
  }
  return out;
}

// Position for a hand sitting at side d of a hex, keeping it inside the hex.
function sidePos(d, nCards, frac = 0.58) {
  const n = Math.min(nCards, MAX_SHOWN);
  const w = CARD_W + (n - 1) * CARD_STEP;
  const [ux, uy] = unit(d);
  // keep the strip's far side inside the edge (support function of the strip along u)
  const maxD = AP - 3 - Math.abs(ux) * w / 2 - Math.abs(uy) * CARD_H / 2;
  const dist = Math.max(8, Math.min(AP * frac, maxD));
  return [ux * dist, uy * dist];
}

// How a hand passed on over side `d` of a hex, for its croupier to pick up, is
// stacked on that edge, between the two croupiers: { x, y (its middle, from
// the hex's), row or column, how far apart its cards are and how many it
// shows }. Along an upright edge a stack is a column, along a slanted one a
// row, so either way it lies along the edge and leaves the croupiers clear.
// When the edge has hands both ways (`shared`), each keeps to the side of the
// croupier it is for; with one blocked behind it (`queued`), it makes room.
function edgeStack(d, n, shared, queued) {
  const [ux, uy] = unit(d);
  const k = AP - (queued ? 7 : 0);
  if (d % 3 === 0) return { x: ux * (shared ? AP - 8.5 : k), y: 0, col: true, step: n > 4 ? 7.5 : 8, max: 5 };
  if (!shared) return { x: ux * k, y: uy * k, step: n > 4 ? 7 : 9, max: 5 };
  return { x: ux * (AP - 3) - uy * 12, y: uy * (AP - 3) + ux * 12, step: 7, max: 2 };
}
// A hand a croupier has finished with but can't pass on over side `d` yet: on
// that arrow of its own, clear of the edge.
function blockedStack(d, n) {
  const [ux, uy] = unit(d);
  if (d % 3 === 0) return { x: ux * 27, y: 0, col: true, step: n > 3 ? 7 : 8, max: 4 };
  return { x: ux * 27 + Math.sign(ux) * 8, y: uy * 26, step: 7, max: 2 };
}
const HELD = { step: 8, max: 5, y: -7.5 }; // a hand a croupier holds, over its portrait

const lerp = (a, b, u) => a + (b - a) * u;
const clamp01 = (u) => Math.max(0, Math.min(1, u));
// How a croupier's hands go from where they were to where they are going
// (style: which cards, from which croupier; see Board.findMoves). Each takes
// how far through the step it is, and gives [x, y, degrees]; `f` and `t` are
// the card's start and end, `c` the croupier's middle (less half a card).
const via = (f, c, t, u, h = 0.45) => (u < h ? [lerp(f.x, c.x, ease(u / h)), lerp(f.y, c.y, ease(u / h))]
  : [lerp(c.x, t.x, ease((u - h) / (1 - h))), lerp(c.y, t.y, ease((u - h) / (1 - h)))]);
// A hand whose cards change places goes card by card, so that they come apart
// to pass each other rather than through each other.
const restack = (f, t, c, u, { i, n }) => {
  const e = ease(clamp01((u - 0.45 * (i / Math.max(1, n - 1))) / 0.55));
  return [lerp(f.x, t.x, e), lerp(f.y, t.y, e)];
};
const MOVES = {
  // The halves part, tilted, and drop together card by card.
  riffle(f, t, c, u, { i, n }) {
    const half = i % 2 ? 1 : -1, m = Math.min(n, 6);
    const p = { x: c.x + half * 8 + (Math.min(i, m) - (m - 1) / 2) * 5, y: c.y - 5 };
    const part = ease(clamp01(u / 0.4)), go = ease(clamp01((u - 0.42 - 0.28 * (i / n)) / 0.3));
    return [lerp(lerp(f.x, p.x, part), t.x, go), lerp(lerp(f.y, p.y, part), t.y, go), half * 16 * part * (1 - go)];
  },
  // The pack splits, and each half goes its own way.
  cut(f, t, c, u, { i, n, port }) {
    const half = port === 'top' ? -1 : 1;
    const [x, y] = via(f, { x: c.x + half * 10 + (Math.min(i, 4) - (Math.min(n, 5) - 1) / 2) * 5, y: c.y + half * 4 }, t, u);
    return [x, y, half * 10 * Math.sin(Math.PI * u)];
  },
  // The top card is flicked away, spinning.
  burn(f, t, c, u, { port }) {
    if (port !== 'burn') return null;
    const e = 1 - (1 - u) ** 2;
    return [lerp(f.x, t.x, e), lerp(f.y, t.y, e) - 16 * Math.sin(Math.PI * e), -360 * (1 - e)];
  },
  // They clash in the middle, and the loser is knocked aside.
  war(f, t, c, u, { i, n, port }) {
    const won = port === 'win' || port === 'dwin', s1 = f.x < c.x || (f.x === c.x && won) ? -1 : 1;
    const [x, y] = via(f, { x: c.x + s1 * 7 + (i - (n - 1) / 2) * 4, y: c.y }, t, u, 0.4);
    const after = clamp01((u - 0.4) / 0.6);
    return [x, y, u < 0.4 ? -s1 * 14 * ease(u / 0.4) : won ? -s1 * 14 * (1 - after) : s1 * 60 * Math.sin(Math.PI * after) - s1 * 14 * (1 - after)];
  },
};

// What a room's floor is made of, for style.css (.carpet, .room-*), which has
// the colours: the house carpet, with one figure to a hex, and bare boards.
function roomPatterns() {
  const w = 2 * AP, h = 3 * R;
  const each = (at, html) => at.map(([x, y]) => `<g transform="translate(${x.toFixed(2)},${y})">${html}</g>`).join('');
  const petals = Array.from({ length: 6 }, (_, i) => `<path transform="rotate(${i * 60})" d="M0,-5C5.5,-10 5.5,-17 0,-23C-5.5,-17 -5.5,-10 0,-5Z"/>`).join('');
  const buds = Array.from({ length: 6 }, (_, i) => `<circle cx="${(19 * Math.cos(rad(i))).toFixed(1)}" cy="${(19 * Math.sin(rad(i))).toFixed(1)}" r="1.7"/>`).join('');
  const hexes = [[0, 0], [w, 0], [0, h], [w, h], [AP, h / 2]];
  const corners = [[0, R], [AP, R / 2], [w, R], [0, 2 * R], [AP, 2.5 * R], [w, 2 * R]];
  const plank = R * 0.6;
  return [
    s('pattern', { id: 'carpet', width: w.toFixed(3), height: h, patternUnits: 'userSpaceOnUse', html:
      `<rect class="cp-ground" width="${w.toFixed(2)}" height="${h}"/>${each(hexes, `<g class="cp-petal">${petals}</g><g class="cp-bud">${buds}<circle r="3"/></g>`)}${each(corners, '<circle class="cp-ring" r="6"/><circle class="cp-bud" r="1.8"/>')}` }),
    s('pattern', { id: 'boards', width: 6 * R, height: 4 * plank, patternUnits: 'userSpaceOnUse', html:
      `<rect class="bd-ground" width="${6 * R}" height="${4 * plank}"/>${[70, 215, 130, 270].map((x, i) => `<rect class="bd-${i % 2}" y="${i * plank}" width="${6 * R}" height="${plank}"/><path class="bd-gap" d="M0,${i * plank}H${6 * R}M${x},${i * plank}v${plank}"/>`).join('')}` }),
  ];
}
// A table, seen from above: its shadow, and its top in `cls`'s colours, or its
// croupier's.
function table(cls, family) {
  return [s('circle', { class: 'table-shadow', cy: 3.5, r: TABLE + 2 }),
    s('circle', { class: `table ${cls}`, r: TABLE, ...(family ? tableColours(family) : {}) })];
}
// What holds a table that can't be moved: a bolted steel foot at each corner of its hex.
const feet = () => Array.from({ length: 6 }, (_, i) => s('g', { class: 'foot', transform: `rotate(${i * 60 + 30})` },
  s('rect', { x: TABLE - 3, y: -4, width: 14, height: 8, rx: 2.5 }), s('circle', { class: 'bolt', cx: TABLE + 6.5, r: 2.1 })));

export class Board {
  // `room`: draw the floor of the room the tables stand in (the editor's).
  constructor(svg, level, { room = false } = {}) {
    this.svg = svg;
    this.level = level;
    const hexes = [...level.floor, ...level.fixed.map((c) => c.at)];
    const xs = hexes.map((h) => center(h)[0]), ys = hexes.map((h) => center(h)[1]);
    const pad = R * 0.35;
    this.box = {
      x: Math.min(...xs) - AP - pad, y: Math.min(...ys) - R - pad,
      w: Math.max(...xs) - Math.min(...xs) + 2 * (AP + pad), h: Math.max(...ys) - Math.min(...ys) + 2 * (R + pad),
    };
    // The carpet: every hex as one shape, with a binding round it.
    this.carpetPath = room && hexes.map((h) => {
      const [x, y] = center(h);
      return `M${HEX.split(' ').map((p) => p.split(',').map(Number)).map(([a, b]) => `${(x + a).toFixed(1)},${(y + b).toFixed(1)}`).join('L')}Z`;
    }).join('');
    this.view = { ...this.box };
    this.applyView();
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    this.floorKeys = buildable(level);
    // Arrows (pills, input marks) a click would take away, by fade key: when
    // each turned grey, and when each that was grey stopped being (so their
    // fades carry on smoothly over the next renders).
    this.fadeGone = new Map();
    this.fadeBack = new Map();
    this.coachRingKey = null;
    this.coachRingT0 = 0;
    this.coachEdgeKey = null;
    this.coachEdgeT0 = 0;
    this.alertKey = null;
    this.alertT0 = 0;
    // Whether the floor's player and desk move at all (if not, they are drawn bolted down).
    this.moves = desksMove(level);
    // Hands paid at each desk as last drawn, and when its last chip dropped.
    this.deskSeen = new Map();
    this.deskDrop = new Map();
  }

  // Follow the size the board is drawn at, so that croupiers are drawn
  // simply when they are small. Returns a function to stop.
  watchSize() {
    const ro = new ResizeObserver(([e]) => { this.px = e.contentRect; this.applyView(); });
    ro.observe(this.svg);
    return () => ro.disconnect();
  }

  applyView() {
    const v = this.view;
    if (this.px?.width) {
      const k = Math.min(this.px.width / v.w, this.px.height / v.h);
      this.svg.classList.toggle('far', k < FAR);
      // The floorboards (style.css, .board-wrap) move and scale with the carpet.
      const room = this.svg.closest('.board-wrap');
      room?.style.setProperty('--floor-u', `${k.toFixed(4)}px`);
      room?.style.setProperty('--floor-at', `${((this.px.width - v.w * k) / 2 - v.x * k).toFixed(1)}px ${((this.px.height - v.h * k) / 2 - v.y * k).toFixed(1)}px`);
    }
    this.svg.setAttribute('viewBox', `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`);
  }

  get zoomed() { return Math.abs(this.view.w - this.box.w) > 1e-6 || Math.abs(this.view.x - this.box.x) > 1e-6 || Math.abs(this.view.y - this.box.y) > 1e-6; }

  fit() { this.view = { ...this.box }; this.applyView(); }

  // Zoom by `factor` (<1 zooms in) keeping the point under (clientX, clientY) fixed.
  zoomAt(clientX, clientY, factor) {
    const v = this.view;
    const minW = Math.min(this.box.w, 7 * R), maxW = this.box.w * 1.6;
    const w = Math.min(maxW, Math.max(minW, v.w * factor));
    const f = w / v.w;
    if (f === 1) return;
    const m = this.svg.getScreenCTM();
    const p = m ? new DOMPoint(clientX, clientY).matrixTransform(m.inverse()) : { x: v.x + v.w / 2, y: v.y + v.h / 2 };
    this.view = { x: p.x - (p.x - v.x) * f, y: p.y - (p.y - v.y) * f, w, h: v.h * f };
    this.applyView();
  }

  panBy(dxPx, dyPx) {
    const m = this.svg.getScreenCTM();
    if (!m) return;
    this.view.x -= dxPx / m.a;
    this.view.y -= dyPx / m.d;
    this.applyView();
  }

  // Client point -> { at, side, dist } (dist in units of R from the hex centre).
  locate(clientX, clientY) {
    const m = this.svg.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    const fq = ((Math.sqrt(3) / 3) * p.x - p.y / 3) / R, fr = ((2 / 3) * p.y) / R;
    const at = axialRound(fq, fr);
    const [cx, cy] = center(at);
    const dx = p.x - cx, dy = p.y - cy;
    const side = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 3)) % 6) + 6) % 6;
    return { at, side, dist: Math.hypot(dx, dy) / R };
  }

  isBuildable(at) { return this.floorKeys.has(hexKey(at)); }

  canMoverStand(cell, at) { return moverFloor(this.level, cell, this.floorKeys).has(hexKey(at)); }

  // Whether `cell` (one of `cells`) could be dropped on `at`: on a buildable
  // hex, a croupier in place of a croupier there (never a player or desk), and
  // a player or desk only where nothing else stands (and within its room).
  canDrop(cell, at, cells) {
    if (!this.isBuildable(at)) return false;
    const k = hexKey(at);
    const under = cells.find((c) => c !== cell && hexKey(c.at) === k);
    if (cell && isMover(cell)) return this.canMoverStand(cell, at) && !under;
    return !(under && isMover(under));
  }

  // state: { cells, selected (key), activePort, hover {at, side, edge}, live (Floor), alert (key), ghost {at, tool}, pickHint {at, side},
  //   anim {from, t, back} }
  // anim moves the live cards from where they were drawn before the last step
  // (`from`: this.positions then) toward where they are now, t from 0 to 1.
  // After a step back, `back` is what Sim.back returned ({ copiedFrom }: the
  // copies Duplicate made in the round undone), and live may be none (back
  // at the start).
  //
  // With `runOnly`, the caller says that since the last render only the run
  // has moved on (a step, or the cards' animation): the floor, the
  // croupiers' tables and their arrows stay as they are, and only what the
  // run changes is drawn again (the cards, and a cell whose facing or count
  // changed). That saves building it all every frame, and lets the browser
  // repaint just what changed. (If the state's other parts have changed
  // after all, it draws everything.)
  render(state, { runOnly = false } = {}) {
    const { cells, live } = state;
    if (runOnly && this.drawn && this.sameScene(state)) {
      this.peeks.length = this.staticPeeks;
      this.bodies.forEach((b) => {
        const key = this.bodyKey(b.cell, state);
        if (key === b.key) return;
        const el = this.cellBody(b.cell, state);
        b.el.replaceWith(el);
        Object.assign(b, { el, key });
      });
      this.staticPeeks = this.peeks.length;
      this.renderCards(state);
      return;
    }
    this.drawn = state;
    if (!state.alert) this.alertKey = null;
    else if (this.alertKey !== state.alert) { this.alertKey = state.alert; this.alertT0 = performance.now(); }
    // What a collapsed stack or label holds ([data-peek] indexes this): the
    // labels' entries first, then the stacks' (redrawn with the cards).
    this.peeks = [];
    const svg = this.svg;
    svg.replaceChildren(s('defs', {}, s('filter', {
      id: 'desaturate', filterUnits: 'userSpaceOnUse', x: -2 * R, y: -2 * R, width: 4 * R, height: 4 * R,
    }, s('feColorMatrix', { type: 'saturate', values: '0' })), chipShadowGradient()));
    this.nextGone = new Map();
    this.nextBack = new Map();
    const gFloor = s('g', { class: 'l-floor' }), gBody = s('g', { class: 'l-body' });
    if (this.carpetPath) {
      svg.querySelector('defs').append(...roomPatterns());
      for (const cls of ['carpet-shadow', 'carpet-binding', 'carpet-line', 'carpet']) gFloor.append(s('path', { class: cls, d: this.carpetPath }));
    }
    const gArrow = s('g', { class: 'l-arrows' }), gCards = s('g', { class: 'l-cards' }), gOver = s('g', { class: 'l-over' });
    // A picked-up group floats over everything on the floor, ports and all.
    const gLift = s('g', { class: 'l-lift' });
    svg.append(gFloor, gBody, gArrow, gCards, gLift, gOver);

    for (const k of this.floorKeys) {
      const [x, y] = center(k.split(',').map(Number));
      gFloor.append(s('polygon', { class: 'hex floor', points: HEX, transform: `translate(${x},${y})`, 'data-at': k }));
    }
    if (state.barSafe) {
      // Under the bar's [0, 0]–[1, 0] home: [1, 0] is the bare bar-rest floor hex
      // (with its six old bolt-marks) and [0, 0] holds the sunken 1-hex floor safe.
      const [rx, ry] = center([1, 0]);
      const rest = s('g', { class: 'bar-rest-cell', transform: `translate(${rx.toFixed(2)},${ry.toFixed(2)})` },
        s('polygon', { class: 'hex floor bar-rest', points: HEX }));
      for (let i = 0; i < 6; i++) {
        const a = rad(i) - Math.PI / 6;
        rest.append(s('circle', { class: 'bolt-mark', cx: ((R - 7) * Math.cos(a)).toFixed(2), cy: ((R - 7) * Math.sin(a)).toFixed(2), r: 2 }));
      }
      gFloor.append(rest);
      if (!state.barSafe.safeCovered) gBody.append(this.floorSafeSvg(state.barSafe));
    }
    const fixed = fixedOf(this.level, cells);

    const all = [...fixed, ...cells.filter((c) => !isMover(c))];
    // The live cells' hexes, in drawing order, for renderCards; each cell's
    // table as drawn, and what it showed (bodyKey), for a runOnly render.
    this.cardCells = [];
    this.bodies = [];
    for (const cell of all) {
      const k = hexKey(cell.at);
      const [x, y] = center(cell.at);
      const t = `translate(${x.toFixed(2)},${y.toFixed(2)})`;
      const selected = state.selected === k;
      const body = this.cellBody(cell, state);
      this.bodies.push({ cell, el: body, key: this.bodyKey(cell, state) });
      // A picked-up group floats over the floor, red where croupiers can't go
      // and marked where they would replace a croupier; that croupier's ports
      // are hidden (they would only show round the edges).
      // (With the pointer on an edge of the selected croupier: what a click there would do.)
      const preview = selected && state.preview;
      const arrows = preview ? this.arrowsSvg(preview, t, state.activePort, { was: cell, key: k })
        : this.arrowsSvg(cell, t, selected ? state.activePort : null, { key: k });
      if (state.lifted?.cells.has(cell)) {
        const bad = !isMover(cell) && state.lifted.bad.has(k);
        const under = bad ? null : state.lifted.covers.get(k);
        const nudged = isMover(cell) && state.lifted.nudged?.has(k);
        body.classList.add('lifted', ...(bad ? ['bad'] : []), ...(under || nudged ? ['covers'] : []));
        gLift.append(body, arrows);
        if (under) gLift.append(this.coverTag(under, t));
      } else {
        gBody.append(body);
        if (state.lifted?.covers.get(k) !== cell) gArrow.append(arrows);
      }
      this.cardCells.push([k, t, [x, y]]);
    }
    if (state.barSafe) {
      gBody.append(this.mahoganyBarSvg(state.barSafe));
    }
    this.gCards = gCards;

    // The tutorial's ring (src/ui/coach.js): a hex to use, and the edge to point.
    // Keep each animation's start time across full renders so hovering the board
    // doesn't reset the marching ants or edge pulse.
    if (state.coach) {
      const now = performance.now();
      const rk = hexKey(state.coach.at);
      if (this.coachRingKey !== rk) { this.coachRingKey = rk; this.coachRingT0 = now; }
      const [x, y] = center(state.coach.at);
      const ring = s('polygon', {
        class: 'hex coach-ring', points: HEX_IN,
        style: `--ring-t: -${((now - this.coachRingT0) % 6000).toFixed(1)}ms`,
      });
      const g = s('g', { class: 'coach-mark', transform: `translate(${x},${y})` }, ring);
      if (state.coach.side !== null && state.coach.side !== undefined) {
        const ek = `${rk}|${state.coach.side}`;
        if (this.coachEdgeKey !== ek) { this.coachEdgeKey = ek; this.coachEdgeT0 = now; }
        const [[x1, y1], [x2, y2]] = edge(state.coach.side, R - 5, 0.8);
        g.append(s('line', {
          class: 'coach-edge', x1, y1, x2, y2,
          style: `--edge-t: -${((now - this.coachEdgeT0) % 1200).toFixed(1)}ms`,
        }));
      } else {
        this.coachEdgeKey = null;
      }
      gOver.append(g);
    } else {
      this.coachRingKey = null;
      this.coachEdgeKey = null;
    }
    // The empty hex the croupier picker is open for, and the edge its first port will point at.
    if (state.pick) {
      const [x, y] = center(state.pick.at);
      const g = s('g', { class: 'pick', transform: `translate(${x},${y})` }, s('polygon', { class: 'hex pick-hex', points: HEX_IN }));
      if (state.pick.side !== undefined) g.append(this.arrowsSvg({ kind: 'shoe', out: state.pick.side }, undefined, null, { ghost: true }));
      gOver.append(g);
    }
    // With the pointer by an edge of an empty hex: the first port a click
    // there would point (opening the picker), see-through.
    if (state.pickHint) {
      const t = `translate(${center(state.pickHint.at).join(',')})`;
      gOver.append(this.arrowsSvg({ kind: 'shoe', out: state.pickHint.side }, t, null, { ghost: true }));
    }
    // Selection overlay and edge hints.
    if (state.selected) {
      const cell = cells.find((c) => hexKey(c.at) === state.selected);
      if (cell) {
        const [x, y] = center(cell.at);
        const g = s('g', { transform: `translate(${x},${y})`, class: 'sel' });
        g.append(s('polygon', { class: 'sel-ring', points: corners(R - 2) }));
        const st = PORT_STYLE[state.activePort] ?? PORT_STYLE.out;
        // (A chip desk has no ports: no edges to point.)
        for (let d = 0; d < (cell.kind === 'payout' ? 0 : 6); d++) {
          const [[x1, y1], [x2, y2]] = edge(d, R - 3, 0.7);
          // (Lit on the edge the pointer is on when a click there changes
          // nothing: the arrows show what one that does change something will do.)
          const hot = !state.preview && state.hover && hexKey(state.hover.at) === state.selected && state.hover.edge && state.hover.side === d;
          g.append(s('line', {
            class: `edge-hint${hot ? ' hot' : ''}`, x1, y1, x2, y2, stroke: hot ? st.color : undefined,
          }));
        }
        gOver.append(g);
      }
    }
    if (state.barSafe?.selectedProp === 'bar') {
      const { barAt, barDir = 0 } = state.barSafe;
      const [x0, y0] = center(barAt), [x1, y1] = center(addDir(barAt, barDir));
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      gOver.append(s('g', { transform: `translate(${mx.toFixed(2)},${my.toFixed(2)}) rotate(${barDir * 60})`, class: 'sel' },
        s('polygon', { class: 'sel-ring', points: DOUBLE_HEX_SEL })));
    } else if (state.barSafe?.selectedProp === 'safe' && !state.barSafe.safeCovered) {
      const [sx, sy] = center([0, 0]);
      gOver.append(s('g', { transform: `translate(${sx.toFixed(2)},${sy.toFixed(2)})`, class: 'sel safe-sel' },
        s('polygon', { class: 'sel-ring', points: corners(R - 2) })));
    }
    const barCovered = (at) => !!state.barSafe?.coveredKeys?.has(hexKey(at));
    if (state.hover && !state.drag && this.isBuildable(state.hover.at) && !barCovered(state.hover.at) && state.tool &&
      !cells.some((c) => hexKey(c.at) === hexKey(state.hover.at))) {
      const [x, y] = center(state.hover.at);
      gOver.append(s('polygon', { class: 'hex ghost', points: HEX_IN, transform: `translate(${x},${y})` }));
    }
    // The croupier a click (or a drop from the palette) would place, see-through.
    if (state.ghost) {
      const t = `translate(${center(state.ghost.at).join(',')})`;
      const body = this.bodySvg(state.ghost, t, false, false, null);
      body.classList.add('ghost-cell');
      body.removeAttribute('data-at');
      gOver.append(body, this.arrowsSvg(state.ghost, t, null, { ghost: true }));
    }
    // Where a dragged croupier (or a new one from the palette) would go:
    // onto another, it replaces it (marked as a group's does).
    if (state.drag && state.drag.over) {
      const [x, y] = center(state.drag.over);
      const k = hexKey(state.drag.over);
      const under = k === state.drag.key ? null : cells.find((c) => hexKey(c.at) === k);
      const dragged = state.drag.key ? cells.find((c) => hexKey(c.at) === state.drag.key) : null;
      const blocked = (!this.canDrop(dragged, state.drag.over, cells) || barCovered(state.drag.over)) && k !== state.drag.key;
      const cls = blocked ? 'bad' : under ? 'covers' : 'ok';
      const t = `translate(${x},${y})`;
      gOver.append(s('polygon', { class: `hex drop ${cls}`, points: HEX_IN, transform: t }));
      if (cls === 'covers') gOver.append(this.coverTag(under, t));
    }
    if (state.barSafe?.dragOver) {
      const { barAt, barDir = 0, dragOver, dragValid } = state.barSafe;
      const same = dragOver[0] === barAt[0] && dragOver[1] === barAt[1];
      const [x0, y0] = center(dragOver), [x1, y1] = center(addDir(dragOver, barDir));
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      if (!dragValid) {
        gOver.append(s('polygon', {
          class: 'hex drop bad', points: DOUBLE_HEX_IN,
          transform: `translate(${mx.toFixed(2)},${my.toFixed(2)}) rotate(${barDir * 60})`,
        }));
      } else if (!same) {
        const ghostBar = this.mahoganyBarSvg({ barAt: dragOver, barDir, barMovable: true });
        ghostBar.classList.add('ghost-cell');
        ghostBar.removeAttribute('data-at');
        ghostBar.removeAttribute('data-prop');
        gOver.append(ghostBar);
        for (const h of [dragOver, addDir(dragOver, barDir)]) {
          const k = hexKey(h);
          const under = cells.find((c) => hexKey(c.at) === k);
          const [hx, hy] = center(h);
          const t = `translate(${hx.toFixed(2)},${hy.toFixed(2)})`;
          gOver.append(s('polygon', { class: `hex drop ${under ? 'covers' : 'ok'}`, points: HEX_IN, transform: t }));
          if (under) gOver.append(this.coverTag(under, t));
        }
      }
    }
    this.fadeGone = this.nextGone;
    this.fadeBack = this.nextBack;
    this.staticPeeks = this.peeks.length;
    this.renderCards(state);
  }

  // Whether `state` would draw the floor, the croupiers' tables and their
  // arrows as the last full render did, but for what the run changes: the
  // same objects. (Previews and ghosts are made afresh for each render, so
  // any is a change.)
  sameScene(state) {
    const d = this.drawn;
    const keys = ['cells', 'selected', 'activePort', 'hover', 'tool', 'drag', 'pick', 'pickHint', 'preview', 'ghost', 'lifted'];
    return keys.every((k) => (state[k] ?? null) === (d[k] ?? null)) && !state.preview && !state.ghost && !state.pickHint && !state.lifted
      // (The tutorial's ring is made afresh for each render too, but is shown
      // while playing: compared by where it is.)
      && JSON.stringify(state.coach ?? null) === JSON.stringify(d.coach ?? null)
      && JSON.stringify(state.barSafe ?? null) === JSON.stringify(d.barSafe ?? null);
  }

  // A cell's table, chip and labels (bodySvg), with the alert ring.
  cellBody(cell, state) {
    const k = hexKey(cell.at);
    const [x, y] = center(cell.at);
    if (cell.kind === 'payout') {
      // The chip for a hand just paid drops onto the stack, in a step that moves.
      const paid = this.paidHere(cell, state.live), seen = this.deskSeen.get(k) ?? 0;
      if (paid !== seen) {
        this.deskSeen.set(k, paid);
        this.deskDrop.set(k, paid > seen && state.anim && !state.anim.back ? performance.now() : -Infinity);
      }
    }
    const body = this.bodySvg(cell, `translate(${x.toFixed(2)},${y.toFixed(2)})`, state.selected === k, state.alert === k, state.live);
    // The alert (the desk after a wrong payout): a red ring over the hex
    // whose opacity pulses. (Animating the hex's own stroke width made the
    // page lay itself out again every frame, which on a phone made a long
    // page, the payout lists of 21-card hands, lag for seconds.)
    if (state.alert === k) {
      const dt = this.alertKey === k ? (performance.now() - this.alertT0) % 1800 : 0;
      body.append(s('polygon', { class: 'alert-ring', points: HEX, style: `--alert-t: -${dt.toFixed(1)}ms` }));
    }
    return body;
  }

  // What of a cell's body the run changes (a runOnly render draws the body
  // again when this changes): the alert, a croupier's facing, the hands a
  // player has still to deal, the hands paid at a desk.
  bodyKey(cell, { live, alert }) {
    const k = hexKey(cell.at);
    const what = cell.kind === 'croupier' ? this.facing(cell, live)
      : cell.kind === 'source' ? this.handsLeft(cell, live)
        : cell.kind === 'payout' ? this.paidHere(cell, live) : null;
    return `${alert === k}|${what}`;
  }

  facing(cell, live) {
    return (live ? live.cells.get(hexKey(cell.at))?.facing : cell.facing) ?? 0;
  }

  // Hands still to come from a player (a lone player's, or a seated
  // player's own), or null when not shown.
  handsLeft(cell, live) {
    const seated = cell.seat !== undefined;
    if (!live || !(seated || this.level.fixed.filter((c) => c.kind === 'source').length === 1)) return null;
    const st = live.cells.get(hexKey(cell.at));
    const mine = seated ? live.inputs.filter((x, i) => x && i % live.seats === cell.seat).length : live.total;
    return mine - (seated ? st.pos : live.inputPos) + st.pending.length;
  }

  // Hands paid at a chip desk.
  paidHere(cell, live) {
    const here = hexKey(cell.at);
    return live ? live.paidHex.filter((k) => k === here).length : 0;
  }

  // The live cards, drawn afresh into their layer.
  renderCards(state) {
    if (this.sweeping) return; // the cards are flying to the desk (sweep)
    const { live } = state;
    this.paidNow = state.paidNow;
    this.paidNowHex = state.paidNowHex;
    this.paidWrong = state.paidWrong;
    this.anim = live || state.anim?.back ? state.anim : null;
    // New copies come from the card they copy (not when going back: the
    // cards that are there now were there before the round undone).
    this.copiedFrom = this.anim?.back ? null : live?.copiedFrom;
    const dropped = live?.justDropped ?? [];
    if (this.anim && !this.anim.vanished) {
      // Cards that left the floor in the step without reaching the chip desk
      // or landing on the floor this round, or that a step back unmade: they
      // fade out where they were, except that copies unmade go back into
      // the cards they copy.
      const present = new Set(state.paidNow);
      if (live) {
        for (const lc of live.cells.values()) for (const hand of liveHands(lc)) hand.forEach((x) => present.add(x));
        for (const d of dropped) d.hand.forEach((x) => present.add(x));
      }
      this.anim.vanished = [...this.anim.from].filter(([x]) => !present.has(x));
    }
    // Card object -> where it is drawn (for the next step's animation);
    // card object -> where it is going (where the animation ends).
    this.positions = new Map();
    this.landing = new Map();
    this.peeks.length = this.staticPeeks;
    const items = [];
    // Cards on the move are drawn over all the hands' trays, in an order of
    // their own (stackOrder), not hand by hand.
    this.flying = this.anim && this.anim.t < 1 ? [] : null;
    this.mores = new Set();
    if (this.anim && live) this.anim.moves ??= this.findMoves(live, dropped);
    this.liveCells = live?.cells;
    if (live) {
      dropped.forEach((d, i) => items.push(this.droppedSvg(d, live, i)));
      for (const [k, t, xy] of this.cardCells) {
        const lc = live.cells.get(k);
        if (lc) items.push(this.liveSvg(lc, t, xy));
      }
    }
    // Vanished cards fade out where they were; unmade copies slide into their originals.
    if (this.anim && this.anim.t < 1) {
      const e = ease(this.anim.t), copied = this.anim.back?.copiedFrom;
      for (const [card, p] of this.anim.vanished) {
        const to = copied && this.landing.get(copied.get(card));
        const x = to ? p.x + (to.x - p.x) * e : p.x, y = to ? p.y + (to.y - p.y) * e : p.y;
        this.flying.push({ id: cardId(card), card, x, y, from: p, to: to ?? p, el: cardSvg(p.c, x, p.house, y, to ? 1 : (p.op ?? 1) * (1 - e), { face: to ? mixFace(p.face, to.face ?? FACES.open, e) : p.face }) });
      }
      // A "+n" whose cards are out from under it fades, going with the first.
      const at = new Map(this.flying.map((f) => [f.card, f]));
      for (const [card, p] of this.anim.from) {
        const m = p.more;
        if (!m || this.mores.has(m)) continue;
        this.mores.add(m);
        const f = at.get(card);
        if (f) this.flying.push({ id: `o${f.id}`, x: f.x, y: f.y, from: m, to: f.to, el: moreCard(m.n, f.x, f.y, (p.op ?? 1) * (1 - e)) });
      }
      stackOrder(this.flying, this.anim.apart ??= new Set(), this.anim.t >= 0.5).forEach((f, z) => {
        f.el.setAttribute('data-k', `c${f.id}`);
        items.push(f.el);
        const p = this.positions.get(f.card);
        if (p) p.z = z;
        if (f.more) f.more.z = z;
      });
    }
    // Where a War's cards meet, a spark.
    const u = this.anim?.t ?? 1;
    if (u > 0.36 && u < 0.85) {
      for (const { x, y } of this.anim.moves?.sparks ?? []) {
        const f = 1 - (u - 0.36) / 0.49;
        items.push(s('path', {
          class: 'spark', 'data-k': `spark|${x.toFixed(0)}|${y.toFixed(0)}`, d: 'M0,-15 3,-5 13,-9 6,0 13,9 3,5 0,15 -3,5 -13,9 -6,0 -13,-9 -3,-5Z',
          opacity: f.toFixed(2), transform: `translate(${x.toFixed(1)},${(y - 4).toFixed(1)}) scale(${(1.2 - f * 0.5).toFixed(2)})`,
        }));
      }
    }
    // (rebuildCards: the dev frame meter's switch, for comparing.)
    if (this.rebuildCards) this.gCards.replaceChildren(...items);
    else morphChildren(this.gCards, s('g', {}, items));
  }

  // How many cards are going somewhere else than where `from` (this.positions
  // of the draw before) had them, new ones too.
  moved(from) {
    let n = 0;
    for (const [card, to] of this.landing) {
      const p = from.get(card);
      if (!p || Math.abs(p.x - to.x) + Math.abs(p.y - to.y) > 4) n++;
    }
    return n;
  }
  // The names (in MOVES) of the moves now being made.
  acts() {
    const now = new Set([...this.anim?.moves?.values() ?? []].map((m) => m.move));
    return Object.keys(MOVES).filter((k) => now.has(MOVES[k]));
  }

  // Which cards a croupier with a move of its own (MOVES) has just handed on:
  // a Map from card to { move, c: the croupier's middle, port, i, n }, and
  // which hands' cards change places (restack), with
  // where Wars were fought as its `sparks`. Only for steps slow enough to see.
  findMoves(live, dropped) {
    const moves = new Map(), wars = new Map();
    moves.sparks = [];
    if (!(this.anim.dur >= MOVE_MS)) return moves;
    // (x, y: the middle of the edge it is to cross, or has.)
    const add = (from, side, hand, x, y) => {
      const old = hand.map((v) => this.cameFrom(v));
      if (old.some((p, i) => p && old.some((q, j) => q && j > i && p.z > q.z && cardsTouch(p, q)))) hand.forEach((v, i) => moves.set(v, { move: restack, i, n: hand.length }));
      if (this.anim.back) return;
      if (from?.kind !== 'croupier') return;
      const move = MOVES[from.fn === 'inshuffle' || from.fn === 'outshuffle' ? 'riffle' : from.fn];
      if (!move) return;
      // A hand that was on that edge, or blocked on the way to it, hasn't just been dealt.
      const was = hand.map((v) => this.anim.from.get(v)).filter(Boolean);
      if (!was.length) return;
      const mean = (k) => was.reduce((a, p) => a + p[k], 0) / was.length;
      const mx = mean('x') + CARD_W / 2, my = mean('y') + CARD_H / 2;
      const [cx, cy] = center([from.q, from.r]);
      const b = side === null ? null : blockedStack(side, hand.length);
      if (Math.hypot(mx - x, my - y) < 15 || (b && Math.hypot(mx - cx - b.x, my - cy - b.y) < 12)) return;
      const ports = arrowsOf(from).filter(([d]) => d === side).map(([, p]) => p);
      let port = ports[0];
      if (from.fn === 'burn' && (side === null || ports.length > 1)) port = hand.length === 1 ? 'burn' : 'rest';
      hand.forEach((v, i) => moves.set(v, { move, c: { x: cx - CARD_W / 2, y: cy - CARD_H / 2 - 4 }, port, i, n: hand.length }));
      if (from.fn === 'war') wars.set(from, { x: cx, y: cy });
    };
    for (const lc of live.cells.values()) {
      const [x, y] = center([lc.q, lc.r]);
      lc.slots.forEach((hand, d) => {
        if (hand) add(live.cells.get(hexKey([lc.q + DIRS[d][0], lc.r + DIRS[d][1]])), (d + 3) % 6, hand, x + unit(d)[0] * AP, y + unit(d)[1] * AP);
      });
      if (lc.held) for (const hand of liveHands({ ...lc, slots: [], pending: [] })) add(null, null, hand);
      for (const [d, hand] of lc.pending) if (hand.length) add(lc, d, hand, x + unit(d)[0] * AP, y + unit(d)[1] * AP);
    }
    for (const { at, side, hand } of dropped) add(live.cells.get(hexKey(at)), side, hand, Infinity, 0);
    moves.sparks = [...wars.values()];
    return moves;
  }

  // The clear: every card left on the floor flies to the nearest chip desk.
  // Calls `done` when they are in; returns a function to stop at once.
  sweep(done) {
    const desks = fixedOf(this.level, this.drawn.cells).filter((c) => c.kind === 'payout').map((c) => center(c.at));
    const cards = [...this.positions.values()].filter((p) => (p.op ?? 1) > 0).map((p) => ({
      ...p, to: desks.reduce((a, b2) => (Math.hypot(b2[0] - p.x, b2[1] - p.y) < Math.hypot(a[0] - p.x, a[1] - p.y) ? b2 : a)),
    }));
    this.sweeping = true;
    const gap = Math.min(40, 400 / (cards.length || 1)), t0 = performance.now(), end = cards.length ? 360 + gap * cards.length : 0;
    let raf = 0;
    const frame = () => {
      const now = performance.now() - t0;
      const g = s('g', {});
      cards.forEach((p, i) => {
        const u = clamp01((now - i * gap) / 360), e = u * u * (3 - 2 * u);
        if (u >= 1) return;
        const el = cardSvg(p.c, lerp(p.x, p.to[0] - CARD_W / 2, e), p.house, lerp(p.y, p.to[1] - CARD_H / 2, e) - 22 * Math.sin(u * Math.PI), 1, { face: mixFace(p.face, FACES.open, e) });
        el.setAttribute('data-k', `sweep${i}`);
        g.append(el);
      });
      morphChildren(this.gCards, g);
      if (now < end) raf = requestAnimationFrame(frame);
      else done();
    };
    frame();
    return () => { cancelAnimationFrame(raf); this.sweeping = false; };
  }

  bodySvg(cell, t, selected, alert, live) {
    const g = s('g', { class: `cell ${cell.kind}${selected ? ' selected' : ''}${alert ? ' alert' : ''}`, transform: t, 'data-at': hexKey(cell.at) });
    const moveHint = !this.moves ? '. Bolted to the floor here: it can\'t be moved.'
      : this.level.stayInRoom ? '. Drag to move it within its room.' : '. Drag to move it.';
    if (cell.kind === 'source') {
      if (!this.moves) { g.classList.add('bolted'); g.append(...feet()); }
      g.append(...table('src'),
        s('rect', { class: 'cardback', x: -11, y: -22, width: 22, height: 30, rx: 3 }),
        s('rect', { class: 'cardback-inner', x: -8, y: -19, width: 16, height: 24, rx: 2 }),
        s('text', { class: 'fixed-label', y: 20, 'text-anchor': 'middle' }, cell.seat === undefined ? 'PLAYER' : `PLAYER ${'ABCDEF'[cell.seat]}`));
      // Hands still to come: a lone player's, or a seated player's own.
      const seated = cell.seat !== undefined;
      const left = this.handsLeft(cell, live);
      if (left !== null) g.append(s('text', { class: 'src-count', y: -3, 'text-anchor': 'middle' }, String(left)));
      g.append(s('title', {}, (seated ? `Player ${'ABCDEF'[cell.seat]}: hands out their own test hands (marked ${'ABCDEF'[cell.seat]} in the list)` : 'Card player: hands out the test hands')
        + moveHint));
      return g;
    }
    if (cell.kind === 'payout') {
      if (!this.moves) { g.classList.add('bolted'); g.append(...feet()); }
      g.append(...table('desk'));
      const paid = this.paidHere(cell, live);
      g.append(s('ellipse', { class: 'desk-tray', cy: 5, rx: 29, ry: 14 }));
      if (paid) g.append(...this.deskChips(paid, performance.now() - (this.deskDrop.get(hexKey(cell.at)) ?? -Infinity)));
      else g.append(s('text', { class: 'desk-sign', y: 11, 'text-anchor': 'middle' }, '$'));
      g.append(s('text', { class: 'fixed-label dark', y: 23, 'text-anchor': 'middle' }, cell.desk === undefined ? 'CHIP DESK' : `DESK ${DESK_NAMES[cell.desk]}`));
      // Hands paid at this desk.
      if (paid) {
        g.append(s('circle', { class: 'paid-badge', cx: 24, cy: -22, r: 10 }),
          s('text', { class: 'paid-badge-t', x: 24, y: -18.5, 'text-anchor': 'middle' }, String(paid)));
      }
      g.append(s('title', {}, (cell.desk === undefined ? 'Chip desk: hands that reach it are paid out'
        : `Chip desk ${DESK_NAMES[cell.desk]}: hands that reach it are paid out here (marked → ${DESK_NAMES[cell.desk]} in the expected payouts)`)
        + moveHint));
      return g;
    }
    const info = infoFor(cell) ?? { family: '#555', name: cell.fn };
    // A shoe or croupier the floor bolts down (part of the level's fixed
    // cells): drawn with its table's feet bolted down.
    const bolted = this.level.fixed.includes(cell);
    if (bolted) g.classList.add('bolted');
    // The table and croupier (a group of their own, for a bolted one's tooltip).
    const face = s('g', {});
    g.append(face);
    if (bolted) face.append(...feet());
    face.append(...table('of-croupier', info.family),
      // (Far off, a simpler figure and a bigger label: style.css.)
      s('g', { class: 'chip', transform: 'translate(0,-5.5) scale(1.2)' }, bust(cell, { side: cell.kind === 'croupier' ? this.facing(cell, live) : null })),
      farBust(cell), plate(cell));
    if (cell.kind === 'croupier') {
      // A small chevron showing which side the croupier faces (it looks there
      // first, then clockwise), as its eyes do.
      const d = this.facing(cell, live);
      g.append(s('polyline', {
        class: 'facing', points: `${CHIP + 2},-4 ${CHIP + 6},0 ${CHIP + 2},4`, transform: `rotate(${d * 60})`,
      }, s('title', {}, 'Facing: looks for cards on this side first, then clockwise')));
    }
    if (cell.kind === 'shoe') {
      const deck = cell.deck ?? [];
      const prev = deck.length ? deck.slice(0, 3).map(cardText).join(' ') + (deck.length > 3 ? ' …' : '') : 'empty';
      const label = s('text', { class: 'shoe-deck', y: CHIP + 7.5, 'text-anchor': 'middle' }, prev + (cell.once ? ' ¹' : ''));
      if (deck.length) {
        // The whole deck on hover or tap (an invisible hit area: text ignores the pointer).
        const w = [...label.textContent].length * 4.2 + 6;
        g.append(s('g', { class: 'peekable', 'data-peek': this.peek({ cards: deck, title: `Shoe deck (${cardCount(deck.length)}, top first)` }) },
          s('rect', { class: 'peek-hit', x: -w / 2, y: CHIP + 1, width: w, height: 9 }), label));
      } else g.append(label);
    }
    // A placed croupier is explained by its panel when selected, so it has
    // no tooltip (one would cover the cards shown on hover). A bolted one
    // can't be selected: it has one on its table and chip, not on the shoe
    // deck under it.
    if (bolted) face.append(s('title', {}, `Bolted to the floor (part of the floor: it can't be moved or changed, and doesn't count as one of your croupiers). ${info.name}: ${info.desc}`));
    return g;
  }

  // The chips on a desk: one for each hand paid, in up to four stacks of five
  // (the badge has the count), the newest still dropping `ms` after it was paid.
  deskChips(paid, ms) {
    const shown = Math.min(paid, 20), stacks = Math.ceil(shown / 5);
    const at = [[[0, 8]], [[-10, 8], [10, 8]], [[-13, 5], [13, 5], [0, 12]], [[-19, 7], [0, 3], [19, 7], [0, 13]]][stacks - 1];
    const out = [];
    for (const n of Array.from({ length: shown }, (_, i) => i).sort((a, b2) => at[Math.floor(a / 5)][1] - at[Math.floor(b2 / 5)][1] || a - b2)) {
      const c = Math.floor(n / 5), [x, y0] = at[c], y = y0 - (n % 5) * 4.4;
      const dropping = n === shown - 1 && paid <= 20 && ms < CHIP_DROP_MS;
      out.push(s('g', { class: `deskchip${dropping ? ' drop' : ''}`, style: dropping ? `--drop-t: -${ms.toFixed(0)}ms` : undefined },
        s('path', { class: 'dc-side', d: `M${x - 9},${y}v3.4a9,3.8 0 0 0 18,0v-3.4Z`, fill: DESK_CHIPS[c] }),
        s('ellipse', { class: 'dc-top', cx: x, cy: y, rx: 9, ry: 3.8, fill: DESK_CHIPS[c] })));
    }
    return out;
  }

  // An arrow, pill or input mark `el` that a click would take away (`gone`)
  // turns grey, fading quickly; one that was grey fades back. Elsewhere `el`
  // is drawn as it is. `k` names it across renders (fade keys, arrowsSvg).
  fade(el, k, gone) {
    const now = performance.now();
    const grey = (x) => { x.classList.add('fade-grey'); x.setAttribute('filter', 'url(#desaturate)'); return x; };
    const plain = (x) => { x.classList.add('fade-plain'); return x; };
    if (gone) {
      const t0 = this.fadeGone.get(k) ?? now;
      this.nextGone.set(k, t0);
      const e = now - t0, g = s('g', { class: 'gone' });
      if (e < FADE_MS) {
        g.classList.add('fading');
        g.setAttribute('style', `--fade-t: -${e.toFixed(0)}ms`);
        g.append(plain(el.cloneNode(true)));
      }
      g.append(grey(el));
      return g;
    }
    const t0 = this.fadeGone.has(k) ? now : this.fadeBack.get(k);
    if (t0 === undefined || now - t0 >= FADE_MS) return el;
    this.nextBack.set(k, t0);
    return s('g', { class: 'back', style: `--fade-t: -${(now - t0).toFixed(0)}ms` }, grey(el.cloneNode(true)), plain(el));
  }

  // A cell's port arrows. With `was` (the same cell as it is now), `cell` is
  // how a click would leave it, and the arrows show the difference: what the
  // click adds is drawn see-through, at once; what it takes away turns grey
  // (fade). With `ghost`, every arrow is drawn see-through (a croupier not
  // yet placed). `key` (the cell's) lets fades carry over between renders.
  arrowsSvg(cell, t, activePort, { was = null, ghost = false, key = null } = {}) {
    const fade = (el, k, gone) => (key === null ? el : this.fade(el, `${key}|${k}`, gone));
    const g = s('g', { transform: t, class: 'arrows' });
    const keyOf = ([side, port, idx]) => `${side}|${port}|${idx ?? ''}`;
    const now = arrowsOf(cell);
    const marked = ([side, port, idx], mark) => [side, port, idx, mark];
    let entries = now.map((a) => marked(a, ghost ? 'new' : null));
    if (was) {
      const before = arrowsOf(was), had = new Set(before.map(keyOf)), has = new Set(now.map(keyOf));
      entries = now.map((a) => marked(a, had.has(keyOf(a)) ? null : 'new'))
        .concat(before.filter((a) => !has.has(keyOf(a))).map((a) => marked(a, 'gone')));
    }
    // Input markers (war dealer side, gather under side): a bar on the edge
    // and a lettered badge.
    for (const p of ['dealer', 'under']) {
      if (cell.kind !== 'croupier' || !(p === 'dealer' ? cell.fn === 'war' : cell.fn === 'gather')) continue;
      const sides = [];
      if (was && was[p] !== undefined && was[p] !== cell[p]) sides.push([was[p], 'gone']);
      if (cell[p] !== undefined) sides.push([cell[p], ghost || (was && was[p] !== cell[p]) ? 'new' : null]);
      for (const [d, mark] of sides) {
        const st = PORT_STYLE[p];
        const [[x1, y1], [x2, y2]] = edge(d, R - 4, 0.62);
        const [ux, uy] = unit(d);
        const m = s('g', { class: mark === 'new' ? 'new' : '' });
        m.append(s('line', { class: 'in-mark', x1, y1, x2, y2, stroke: st.color }));
        const bx = ux * (AP - 16), by = uy * (AP - 16);
        m.append(s('g', { class: `badge${activePort === p && mark !== 'gone' ? ' active' : ''}`, transform: `translate(${bx.toFixed(1)},${by.toFixed(1)})` },
          s('title', {}, `${st.label} side`),
          s('circle', { r: 6, fill: st.color }),
          s('text', { y: 2.6, 'text-anchor': 'middle' }, st.short)));
        g.append(mark === 'new' ? m : fade(m, `${p}|${d}`, mark === 'gone'));
      }
    }
    const groups = new Map();
    for (const [side, port, idx, mark] of entries) {
      if (!groups.has(side)) groups.set(side, []);
      groups.get(side).push([port, idx, mark]);
    }
    const isFixed = cell.kind === 'source';
    for (const [side, ports] of groups) {
      // The arrow itself is new, or going, only if all its ports are.
      const mark = ports.every((p) => p[2] === 'new') ? 'new' : ports.every((p) => p[2] === 'gone') ? 'gone' : null;
      const staying = ports.filter((p) => p[2] !== 'gone');
      const st = PORT_STYLE[(staying[0] ?? ports[0])[0]];
      const [ux, uy] = unit(side);
      const r0 = isFixed ? 16 : CHIP + 1, r1 = AP + 1;
      const a = s('g', { class: mark === 'new' ? 'new' : '' });
      // (Faded once it is all drawn: fade copies it.)
      const done = () => g.append(mark === 'new' ? a : fade(a, side, mark === 'gone'));
      const line = { x1: ux * r0, y1: uy * r0, x2: ux * (r1 - 6), y2: uy * (r1 - 6) };
      // arrowhead straddling the edge
      const bx = ux * (r1 - 7), by = uy * (r1 - 7), tx = ux * (r1 + 6), ty = uy * (r1 + 6);
      const px = -uy * 6, py = ux * 6;
      const head = `${bx + px},${by + py} ${tx},${ty} ${bx - px},${by - py}`;
      a.append(s('line', { class: 'port-line', ...line, stroke: st.color }),
        s('polygon', { class: 'port-head', fill: st.color, points: head }));
      if (isFixed || (ports.length === 1 && ports[0][0] === 'out')) { done(); continue; }
      // One pill per port (deal: one pill listing the deal positions,
      // collapsed to fit the hex), laid side by side along the edge.
      const horizontal = Math.abs(uy) > 0.1; // tangent mostly horizontal for the slanted sides
      let pills;
      if (ports[0][0] === 'to') {
        const shown = staying.length ? staying : ports;
        const { text, full } = dealLabel(shown.map(([, i]) => i), horizontal ? 40 : 26);
        const peek = text === full ? null : this.peek({ text: `Deals cards ${full.replace(/·/g, ', ')} to ${SIDE_NAMES[side]}` });
        // (A deal pill that gains a position is see-through.)
        pills = [[text, st.color, activePort === 'to', peek, !mark && ports.some((p) => p[2] === 'new') ? 'new' : null]];
      } else {
        pills = ports.map(([p, idx, m]) => [PORT_STYLE[p].short, PORT_STYLE[p].color, p === activePort && m !== 'gone', null, mark ? null : m, `${side}|${p}|${idx ?? ''}`]);
      }
      const widths = pills.map(([text]) => pillWidth(text));
      const gap = 2;
      const along = horizontal ? widths : widths.map(() => 12);
      const total = along.reduce((x, y) => x + y, 0) + gap * (pills.length - 1);
      const rr = AP - 16; // (clear of a hand waiting on the edge)
      const cx = ux * rr, cy = uy * rr;
      let off = -total / 2;
      pills.forEach(([text, color, active, peek, pm, pk], i) => {
        const mid = off + along[i] / 2;
        off += along[i] + gap;
        // (Pills one above another sit a little high, off the croupier's label.)
        const x = horizontal ? cx + mid : cx, y = horizontal ? cy : cy + mid - (pills.length > 1 ? 5 : 0);
        const pill = this.pill(text, color, x, y, active, peek);
        if (pm === 'new') pill.classList.add('new');
        // (A port leaving an arrow that stays: its pill alone turns grey.)
        a.append(pm === 'new' || !pk || mark ? pill : fade(pill, pk, pm === 'gone'));
      });
      done();
    }
    return g;
  }

  pill(text, color, x, y, active, peek = null) {
    const w = pillWidth(text);
    return s('g', {
      class: `pill${active ? ' active' : ''}${peek !== null ? ' peekable' : ''}`, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})`,
      'data-peek': peek ?? undefined,
    },
    s('rect', { x: -w / 2, y: -5.5, width: w, height: 11, rx: 5.5, fill: color }),
    s('text', { y: 2.5, 'text-anchor': 'middle' }, text));
  }

  // Over the top corner of a picked-up croupier: the one it would replace.
  coverTag(under, t) {
    const text = `replaces ${chipLabel(under)}`;
    const w = pillWidth(text) + 4;
    return s('g', { class: 'cover-tag', transform: t },
      s('title', {}, `Put down here, it replaces the ${infoFor(under).name} under it`),
      s('rect', { x: -w / 2, y: -R - 6, width: w, height: 12, rx: 6 }),
      s('text', { y: -R + 2.6, 'text-anchor': 'middle' }, text));
  }

  // Register what a stack or cut-short label holds; returns its [data-peek] index.
  peek(item) {
    this.peeks.push(item);
    return this.peeks.length - 1;
  }

  // Where a card drawn at (ax, ay) (board coordinates) is during the step
  // animation: [dx, dy, opacity, degrees]. Cards that were on the floor before
  // (including the chip desk's, just paid, or ones that fell on the floor)
  // slide from there, matched by card object so copies of a card each come
  // from their own place; cards Duplicate just made come from the card they
  // copy; new cards fade in (or slide from `fallbackFrom`).
  motion(card, ax, ay, targetOp = 1, fallbackFrom = null) {
    const a = this.anim;
    if (!a || a.t >= 1) return [0, 0, targetOp];
    const from = this.cameFrom(card) ?? fallbackFrom;
    const e = ease(a.t);
    if (!from) return [0, 0, targetOp * e];
    const k = 1 - e, op0 = from.op ?? 1;
    const how = a.moves?.get(card);
    const p = how?.move(from, { x: ax, y: ay }, how.c, a.t, how);
    if (p) return [p[0] - ax, p[1] - ay, op0 + (targetOp - op0) * e, p[2]];
    return [(from.x - ax) * k, (from.y - ay) * k, op0 + (targetOp - op0) * e];
  }

  // Where a card (or the one it is a copy of) was drawn before this step.
  cameFrom(card) {
    return card && typeof card === 'object' ? this.anim?.from.get(card) ?? this.anim?.from.get(this.copiedFrom?.get(card)) : undefined;
  }

  // A hand as little cards centred on (x, y) in a cell at `origin` (board
  // coordinates). Live hands are [{c, src}]. Long hands show their first
  // cards and a "+n" card; hovering or tapping any hand shows it all. A row
  // of cards, or with `col` a column; `step` apart, `max` of them at most.
  handSvg(hand, x, y, cls, [ox, oy], { targetOp = 1, fallbackFrom = null, step = CARD_STEP, max = MAX_SHOWN, col = false } = {}) {
    const cards = hand.map((v) => (typeof v === 'string' ? v : v.c));
    const house = hand.map((v) => typeof v !== 'string' && v.src === 'house');
    const shown = cards.length > max ? max - 1 : cards.length;
    const n = shown + (cards.length > shown ? 1 : 0);
    const w = CARD_W + (col ? 0 : (n - 1) * step), hh = CARD_H + (col ? (n - 1) * step : 0);
    const x0 = x - w / 2, y0 = y - hh / 2;
    const cx = (i) => (col ? 0 : i * step), cy = (i) => (col ? i * step : 0);
    // (A card under the next, its corner still showing: only when they are close.)
    const faceAt = (i) => (step < CARD_STEP && i < n - 1 ? FACES[col ? 'col' : 'row'] : FACES.open);
    const collapsed = cards.length > shown;
    const dropped = cls.includes('dropped');
    // Every hand shows in full, in bigger cards, on hover or tap (a short one
    // can be small to read, or partly under another).
    const countText = `${cardCount(cards.length)}${cards.length > 1 ? ', top first' : ''}${house.some(Boolean) ? ' (house cards dashed)' : ''}`;
    const g = s('g', {
      class: `hand ${cls} peekable`, transform: `translate(${x0.toFixed(1)},${y0.toFixed(1)})`,
      'data-peek': this.peek({ cards, house, title: dropped ? `Dropped on the floor: ${countText}` : countText }),
    });
    let deco = null;
    if (cls.includes('pending')) {
      deco = s('rect', { class: 'hand-glow', x: -3, y: -3, width: w + 6, height: hh + 6, rx: 4 });
    } else if (cls.includes('slot')) {
      deco = s('rect', { class: 'hand-tray', x: -2.5, y: -2.5, width: w + 5, height: hh + 5, rx: 3.5 });
    } else if (cls.includes('held')) {
      deco = s('rect', { class: 'hand-plate', x: -3, y: -3, width: w + 6, height: hh + 6, rx: 4 });
    } else if (dropped) {
      deco = s('rect', { class: 'hand-drop', x: -2.5, y: -2.5, width: w + 5, height: hh + 5, rx: 3.5 });
    }
    if (deco) g.append(deco);
    // Draws one with its corner at (x, y): in the hand, or as a card on the move.
    const [hx, hy] = this.flying ? [ox + x0, oy + y0] : [0, 0];
    const put = (id, el, x, y, more = {}) => {
      if (!this.flying) { g.append(el); return; }
      el.setAttribute('class', `${el.getAttribute('class')} peekable to-${cls}`);
      el.setAttribute('data-peek', g.getAttribute('data-peek'));
      this.flying.push({ id, hand: g, x, y, ...more, el });
    };
    const place = (i) => {
      const at = Math.min(i, shown);
      const ax = ox + x0 + cx(at), ay = oy + y0 + cy(at);
      const fb = fallbackFrom ? { x: fallbackFrom.x - w / 2 + cx(at), y: fallbackFrom.y - hh / 2 + cy(at), op: 0 } : null;
      const [dx, dy, op, rot = 0] = this.motion(hand[i], ax, ay, targetOp, fb);
      const to = i < shown ? faceAt(i) : FACES.open, from = this.cameFrom(hand[i]);
      const face = this.anim ? mixFace(from?.face, to, ease(Math.min(1, this.anim.t))) : to;
      if (typeof hand[i] === 'object') {
        this.positions.set(hand[i], { x: ax + dx, y: ay + dy, c: cards[i], house: house[i], op, face, z: this.positions.size });
        this.landing.set(hand[i], { x: ax, y: ay, face: to });
      }
      return { dx, dy, op, rot, face, from, to: { x: ax, y: ay }, id: typeof hand[i] === 'object' ? cardId(hand[i]) : `${this.peeks.length}.${i}` };
    };
    // Whether the hand is arriving: its tray, plate or glow (and what the
    // cell draws with it, this.arriving) fades in as its cards move.
    this.arriving = 1;
    let under = null;
    for (let i = 0; i < cards.length; i++) {
      const p = place(i), { dx, dy, op } = p;
      if (i === 0 && this.anim && this.anim.t < 1 && (Math.abs(dx) + Math.abs(dy) > 0.5 || op < targetOp - 0.01)) this.arriving = ease(this.anim.t);
      const at = Math.min(i, shown);
      if (i >= shown) {
        // Going under the "+n": seen until it is there, unless it was under one.
        if (i === shown || (!under.from?.more && p.from?.more)) under = p;
        if (!this.flying || !p.from || p.from.more) continue;
      }
      const X = hx + cx(at) + dx, Y = hy + cy(at) + dy;
      put(p.id, cardSvg(cards[i], X, house[i], Y, op, { face: p.face, rot: p.rot }), X, Y, { card: hand[i], from: p.from, to: p.to });
    }
    if (deco && this.arriving < 1) deco.setAttribute('opacity', this.arriving.toFixed(2));
    if (collapsed) {
      const { dx, dy, op, from } = under, n = cards.length - shown, was = from?.more;
      if (was) this.mores.add(was);
      const o = this.flying && from && !was ? op * ease(this.anim.t) : op;
      const more = { n, x: ox + x0 + cx(shown) + dx, y: oy + y0 + cy(shown) + dy, z: this.positions.size - 0.5 };
      if (o > 0.5) for (const v of hand.slice(shown)) if (typeof v === 'object') this.positions.get(v).more = more;
      const X = hx + cx(shown) + dx, Y = hy + cy(shown) + dy;
      put(`n${under.id}`, moreCard(n, X, Y, o), X, Y, { from: was, to: under.to, more });
    }
    if (dropped) {
      g.append(s('g', {
        class: 'drop-badge', transform: `translate(${(w + 1).toFixed(1)},-2)`,
        opacity: this.arriving < 1 ? this.arriving.toFixed(2) : undefined,
      }, s('circle', { r: 4.5 }), s('text', { y: 2.1, 'text-anchor': 'middle' }, '✕')));
    }
    return g;
  }

  // A hand that fell on the floor in the last step, kept visible for one turn.
  droppedSvg({ at, side, hand }, live, idx) {
    const k = hexKey(at), lc = live.cells.get(k);
    const [ox, oy] = center(at);
    let gx, gy, fallbackFrom = null;
    if (side !== null) {
      const nb = [at[0] + DIRS[side][0], at[1] + DIRS[side][1]], nbKey = hexKey(nb);
      const [nx, ny] = center(nb);
      const opp = ((side + 3) % 6 + 6) % 6;
      if (live.cells.has(nbKey)) {
        const [sx, sy] = sidePos(opp, hand.length, 0.64);
        gx = nx + sx; gy = ny + sy;
      } else if (!this.floorKeys.size || this.floorKeys.has(nbKey)) {
        const [sx, sy] = sidePos(opp, hand.length, 0.38);
        gx = nx + sx; gy = ny + sy;
      } else {
        const [ux, uy] = unit(side);
        const shownN = Math.min(hand.length, MAX_SHOWN);
        const hw = (CARD_W + (shownN - 1) * CARD_STEP) / 2 + 4, hh = CARD_H / 2 + 4;
        gx = Math.max(this.box.x + hw, Math.min(this.box.x + this.box.w - hw, ox + ux * (AP + 10)));
        gy = Math.max(this.box.y + hh, Math.min(this.box.y + this.box.h - hh, oy + uy * (AP + 10)));
      }
      if (!this.anim?.back) {
        const [fx, fy] = sidePos(side, hand.length, 0.45);
        fallbackFrom = { x: ox + fx, y: oy + fy };
      }
    } else {
      const busy = new Set();
      if (lc) {
        for (const [d] of arrowsOf(lc)) busy.add(d);
        for (const p of ['dealer', 'under']) if (lc[p] !== undefined) busy.add(lc[p]);
        lc.slots.forEach((s, d) => { if (s) busy.add(d); });
        for (const [d] of lc.pending) busy.add(d);
      }
      const free = [1, 2, 0, 3, 5, 4].find((d) => !busy.has(d));
      const [sx, sy] = free !== undefined ? sidePos(free, hand.length, 0.58) : [0, 10];
      gx = ox + sx; gy = oy + sy;
    }
    const el = this.handSvg(hand, gx, gy, 'dropped', [0, 0], { targetOp: DROP_OPACITY, fallbackFrom });
    el.setAttribute('data-k', `drop|${k}|${side ?? 'x'}|${idx}`);
    return el;
  }

  // (Keyed with data-k, so that each frame's cards match the last's: morph.)
  liveSvg(lc, t, origin) {
    const g = s('g', { transform: t, class: 'live', 'data-k': `${lc.q},${lc.r}` });
    const hand = (cards, x, y, cls, key, how) => {
      const el = this.handSvg(cards, x, y, cls, origin, how);
      el.setAttribute('data-k', key);
      return el;
    };
    if (lc.kind === 'payout') {
      // (Only at the desk it was paid at.)
      if (this.paidNow && this.paidNowHex === `${lc.q},${lc.r}`) g.append(hand(this.paidNow, 0, -2, `paid-now${this.paidWrong ? ' wrong' : ''}`, 'paid'));
      return g;
    }
    // Hands passed on but not picked up yet: on the edge they came over, with
    // a notch pointing at the croupier that will take them.
    const across = (d) => this.liveCells?.get(hexKey([lc.q + DIRS[d][0], lc.r + DIRS[d][1]]));
    const notch = (key, x, y, st, n, [ux, uy]) => {
      const m = Math.min(n, st.max) - 1;
      const w = CARD_W + (st.col ? 0 : m * st.step), hh = CARD_H + (st.col ? m * st.step : 0);
      // Where the tray's edge meets the line to the centre, and a notch from there.
      const k = Math.min((w / 2 + 2.5) / (Math.abs(ux) || 1e-9), (hh / 2 + 2.5) / (Math.abs(uy) || 1e-9));
      const bx = x - ux * k, by = y - uy * k, px = -uy * 3.2, py = ux * 3.2;
      return s('polygon', {
        class: 'tray-notch', 'data-k': key, opacity: this.arriving < 1 ? this.arriving.toFixed(2) : undefined,
        points: `${(bx + px).toFixed(1)},${(by + py).toFixed(1)} ${(bx - ux * 4).toFixed(1)},${(by - uy * 4).toFixed(1)} ${(bx - px).toFixed(1)},${(by - py).toFixed(1)}`,
      });
    };
    lc.slots.forEach((cards, d) => {
      if (!cards) return;
      const from = across(d), back = (d + 3) % 6;
      const st = edgeStack(d, cards.length, !!from?.slots?.[back], !!from?.pending?.some(([p, h]) => p === back && h.length));
      const tray = hand(cards, st.x, st.y, 'slot', `s${d}`, st);
      g.append(notch(`n${d}`, st.x, st.y, st, cards.length, unit(d)), tray);
    });
    // Hands it has finished with but can't pass on yet: on that arrow.
    for (const [side, cards] of lc.pending) {
      if (!cards.length) continue;
      const st = blockedStack(side, cards.length);
      g.append(hand(cards, st.x, st.y, 'pending', `p${side}`, st));
    }
    // Hands a croupier holds while it waits for more: on a plate over
    // its portrait (its label stays clear), with a badge saying what it is
    // waiting with.
    const held = (cards, cls, tag) => {
      g.append(hand(cards, 0, HELD.y, `held ${cls}`, `h${tag}`, HELD));
      const w = tag.length * 4.6 + 8;
      g.append(s('g', { class: 'held-badge', 'data-k': `b${tag}`, transform: 'translate(0,-22.5)', opacity: this.arriving < 1 ? this.arriving.toFixed(2) : undefined },
        s('rect', { x: -w / 2, y: -4.5, width: w, height: 9, rx: 4.5 }),
        s('text', { class: 'held-tag', y: 2.1, 'text-anchor': 'middle' }, tag)));
    };
    if (lc.held) {
      if (lc.fn === 'gather') {
        held(lc.held[0], '', 'held');
      } else if (lc.fn === 'war') {
        const { player, dealer } = lc.held;
        if (player) held(player, '', 'player');
        if (dealer) held(dealer, 'dealer', 'dealer');
      } else if (lc.fn === 'hand' && lc.held.buffer?.length) {
        // The cards a Hand croupier is collecting, with how many it needs.
        const buf = lc.held.buffer, n = lc.n ?? 5;
        held(buf, `hand-buffer${buf.length >= n ? ' full' : ''}`, `held ${buf.length}/${n}`);
      }
    }
    return g;
  }

  // Sunken 1-hex brass floor safe set into [0, 0] under Opening Night's bar.
  floorSafeSvg({ safeAngle = 0, safeOpen = false, selectedProp = null }) {
    const [x, y] = center([0, 0]);
    const g = s('g', {
      class: `cell prop-safe bolted${safeOpen ? ' open' : ''}${selectedProp === 'safe' ? ' selected' : ''}`,
      transform: `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${safeOpen ? 0 : safeAngle})`,
      'data-prop': 'safe', 'data-at': '0,0', 'data-angle': String(safeAngle),
    });
    g.append(
      s('polygon', { class: 'hex safe', points: HEX }),
      s('polygon', { class: 'hex table-in', points: HEX_IN }));
    for (let i = 0; i < 6; i++) {
      const a = rad(i) - Math.PI / 6;
      g.append(s('circle', { class: 'bolt', cx: ((R - 7) * Math.cos(a)).toFixed(2), cy: ((R - 7) * Math.sin(a)).toFixed(2), r: 2 }));
    }
    g.append(s('circle', { class: 'chip-shadow', cy: -2, r: CHIP_SHADOW_R, fill: 'url(#chip-shadow)' }));
    if (safeOpen) {
      const seven = cardSvg('7H', 0, false, 0);
      g.append(
        s('circle', { class: 'safe-rim', cy: -4, r: 18 }),
        s('circle', { class: 'safe-interior', cy: -4, r: 14.5 }),
        s('rect', { class: 'safe-packet', x: -8, y: -11, width: 15, height: 18, rx: 2, transform: 'translate(0,-4) rotate(-8)' }),
        s('line', { class: 'safe-twine', x1: -8, y1: -2, x2: 7, y2: -2, transform: 'translate(0,-4) rotate(-8)' }),
        s('g', { transform: 'translate(-2,-10) rotate(8) scale(0.58)' }, seven),
        s('ellipse', { class: 'safe-door-ajar', cx: -16, cy: -4, rx: 4, ry: 14.5 }),
        s('text', { class: 'fixed-label', y: 25, 'text-anchor': 'middle' }, 'FLOOR SAFE'),
        s('title', {}, 'Floor safe (open): holds an oiled-silk packet sealed thirty winters ago.'));
      return g;
    }
    g.append(
      s('circle', { class: 'safe-rim', cy: -4, r: 18 }),
      s('circle', { class: 'safe-door', cy: -4, r: 14.8 }));
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const r0 = i % 3 === 0 ? 10.6 : 11.8, r1 = 13.6;
      g.append(s('line', {
        class: `safe-tick${i === 0 ? ' top' : ''}`,
        x1: (r0 * Math.sin(a)).toFixed(1), y1: (-4 - r0 * Math.cos(a)).toFixed(1),
        x2: (r1 * Math.sin(a)).toFixed(1), y2: (-4 - r1 * Math.cos(a)).toFixed(1),
      }));
    }
    const dial = s('g', { class: 'safe-dial', transform: 'translate(0,-4)' },
      s('circle', { class: 'safe-knob', r: 7.4 }),
      s('polygon', { class: 'safe-pointer', points: '0,-13.2 -2.6,-6.4 2.6,-6.4' }),
      s('circle', { class: 'safe-cap', r: 2.4 }));
    g.append(dial,
      s('text', { class: 'fixed-label', y: 25, 'text-anchor': 'middle' }, 'FLOOR SAFE'),
      s('title', {}, 'Floor safe: select it to turn it.'));
    return g;
  }

  // 2-hex mahogany bar spanning `barAt` and `addDir(barAt, barDir)` as a native double-hex cell.
  mahoganyBarSvg({ barAt = [0, 0], barDir = 0, barMovable = false, selectedProp = null }) {
    const [x0, y0] = center(barAt), [x1, y1] = center(addDir(barAt, barDir));
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const bolted = !barMovable;
    const g = s('g', {
      class: `cell prop-bar${bolted ? ' bolted' : ''}${selectedProp === 'bar' ? ' selected' : ''}`,
      transform: `translate(${mx.toFixed(2)},${my.toFixed(2)}) rotate(${barDir * 60})`,
      'data-prop': 'bar', 'data-at': hexKey(barAt), 'data-dir': String(barDir),
    });
    g.append(
      s('polygon', { class: 'hex bar', points: DOUBLE_HEX }),
      s('polygon', { class: 'hex table-in', points: DOUBLE_HEX_IN }),
      // Flat clean bar counter top and brass rail in the same vector idiom as PLAYER and CHIP DESK.
      s('rect', { class: 'bar-counter', x: -50, y: -15, width: 100, height: 22, rx: 5.5 }),
      s('line', { class: 'bar-rail', x1: -43, y1: -4, x2: 43, y2: -4 }),
      s('circle', { class: 'bar-glass', cx: -27, cy: -4, r: 4.6 }),
      s('circle', { class: 'bar-glass', cx: 27, cy: -4, r: 4.6 }));
    if (bolted) {
      const br = R - 7;
      for (const [ox, sides] of [[-AP, [2, 3, 4, 5]], [AP, [0, 1, 2, 5]]]) {
        for (const i of sides) {
          const a = rad(i) - Math.PI / 6;
          g.append(s('circle', { class: 'bolt', cx: (ox + br * Math.cos(a)).toFixed(2), cy: (br * Math.sin(a)).toFixed(2), r: 2 }));
        }
      }
    }
    const labelRot = barDir === 2 ? 180 : 0;
    g.append(
      s('text', {
        class: 'fixed-label', y: labelRot ? -18 : 22, 'text-anchor': 'middle',
        transform: labelRot ? `rotate(${labelRot})` : undefined,
      }, 'THE BAR'),
      s('title', {}, bolted
        ? 'Mahogany bar: bolted to the floor here ("Do not move the bar").'
        : 'Mahogany bar: drag onto other floor hexes to move it aside.'));
    return g;
  }
}
