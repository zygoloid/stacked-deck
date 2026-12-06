// Helpers shared by the chapter modules in src/levels/. See docs/campaign.md
// for the campaign plan and docs/architecture.md for the level format.
import {
  randomDeals, mixedDeals, rng, rankOf, suitOf, highValue, RANKS, SUITS,
} from '../cards.js';

// All hexes within `radius` of [cq, cr].
export function hexRange(radius, [cq, cr] = [0, 0]) {
  const out = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
      out.push([cq + q, cr + r]);
    }
  }
  return out;
}

// Hexes exactly `radius` away from [cq, cr].
export function hexRing(radius, [cq, cr] = [0, 0]) {
  const dist = ([q, r]) => (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
  return hexRange(radius).filter((h) => dist(h) === radius).map(([q, r]) => [cq + q, cr + r]);
}

// A screen rectangle: rows r0..r1, and in each row the hexes whose screen
// column x = 2q + r lies in x0..x1 (rows are offset by half a hex, as drawn).
export function hexRect(r0, r1, x0, x1) {
  const out = [];
  for (let r = r0; r <= r1; r++) {
    for (let x = x0; x <= x1; x++) if (((x - r) % 2 + 2) % 2 === 0) out.push([(x - r) / 2, r]);
  }
  return out;
}

// A floor's tests: the fixed ones (hands as strings like 'AS 2S'), then
// `nRandom` dealt by `deal(rand, n)`, which returns n tests. The list also
// records `deal` (`tests.deal`, not enumerable), so the floor's check deals
// (src/score.js) are dealt the same way, from a generator seeded by the
// machine. Every floor's tests are made by this.
export function dealtTests({ deal, fixed = [], nRandom = 4, seed = 1 }) {
  // (null: a missing hand, on a floor whose players have different numbers of hands)
  const tests = [...fixed.map((t) => t.map((h) => h && h.split(' '))), ...deal(rng(seed), nRandom)];
  Object.defineProperty(tests, 'deal', { value: deal });
  Object.defineProperty(tests, 'fixedCount', { value: fixed.length });
  return tests;
}

// Tests of `handsPerTest` hands of `handSize` cards, each test dealt from one
// shuffled deck.
export function makeTests({ handSize, handsPerTest, ...rest }) {
  return dealtTests({ deal: (rand, n) => randomDeals(rand, n, handsPerTest, handSize), ...rest });
}

// Like makeTests, for hands of mixed sizes: each hand's size is drawn from
// minSize..maxSize.
export function makeMixedTests({ minSize, maxSize, handsPerTest, ...rest }) {
  return dealtTests({ deal: (rand, n) => mixedDeals(rand, n, handsPerTest, minSize, maxSize), ...rest });
}

// Floor helpers: remove hexes (fixed cells, pillars) from a list of hexes.
const k = ([q, r]) => `${q},${r}`;
export function without(hexes, ...remove) {
  const gone = new Set(remove.flat().map((x) => k(Array.isArray(x) ? x : x.at)));
  const seen = new Set();
  return hexes.filter((h) => !gone.has(k(h)) && !seen.has(k(h)) && seen.add(k(h)));
}
export const floorOf = (hexes, fixed, ...holes) => without(hexes, fixed, ...holes);

// Sides and fixed cells.
export const E = 0, SE = 1, SW = 2, W = 3, NW = 4, NE = 5;
export const source = (at, out) => ({ at, kind: 'source', out });
export const desk = (at) => ({ at, kind: 'payout' });

// Hand predicates.
export const hv = highValue;
export const high = (h) => Math.max(...h.map(hv));
export const low = (h) => Math.min(...h.map(hv));
export const isRed = (c) => suitOf(c) === 'H' || suitOf(c) === 'D';
export const one = (s) => s.split(' ');            // '2S 3S' -> ['2S', '3S'] (1-card hands)
export const spadesOf = (h) => h.filter((c) => suitOf(c) === 'S');
export const countOf = (h, rank) => h.filter((c) => rankOf(c) === rank).length;

// Every 1-card hand of one suit, A..K.
export const suitRun = (s) => RANKS.map((r) => r + s);

// The palette grows in this order over the campaign; a level's palette is
// everything up to and including its newest croupier (see docs/campaign.md
// for which floor introduces each one). Groups are introduced together.
const INTRODUCED = [
  ['pass'], ['suits'], ['straight'], ['gather'], ['cut'], ['shoe'], ['kind'], ['war'], ['flush'],
  ['duplicate'], ['set'], ['inshuffle', 'outshuffle'], ['deal'], ['burn'], ['sort'], ['hand'],
];
// Exactly these croupiers, in the order they are introduced: for floors that
// left the campaign or moved within it, whose palette must never lose a
// croupier (a player's saved machine may use any of them) whatever the
// campaign introduces when.
export function paletteOf(...names) {
  const order = INTRODUCED.flat();
  for (const n of names) if (!order.includes(n)) throw new Error(`unknown croupier ${n}`);
  return order.filter((n) => names.includes(n));
}

export function paletteThrough(newest) {
  const i = INTRODUCED.findIndex((g) => g.includes(newest));
  if (i < 0) throw new Error(`unknown croupier ${newest}`);
  return INTRODUCED.slice(0, i + 1).flat();
}

export const CHAPTER_SUITS = { 1: 'H', 2: 'D', 3: 'C', 4: 'S', 5: null };
export const FINALE_CARDS = ['?', '??', '$', '$$'];
// The bonus deck's suits (A..K of each in turn, in BONUS order), matching
// SUITS (new deck suit order) and the order the level select groups them in.
export const BONUS_SUITS = SUITS;

// Attach par (from the module's PAR table), chapter/card numbers and defaults.
export function finishChapter(levels, par, chapter) {
  const suit = chapter !== undefined ? CHAPTER_SUITS[chapter] : undefined;
  levels.forEach((level, i) => {
    if (chapter !== undefined) {
      level.chapter = chapter;
      level.card ??= suit ? (i < RANKS.length ? RANKS[i] + suit : undefined) : FINALE_CARDS[i];
    }
    level.par = par[level.id];
    level.specialCards ??= [];
    level.warRules ??= ['high'];
  });
  return levels;
}

// The bonus deck is played at any time, with the house deck as it is now:
// every bonus floor allows all four special cards (offered once reached in
// the campaign: specialCardsFor in src/ui/model.js), and its card follows
// BONUS order (A..K of each of BONUS_SUITS, then FINALE_CARDS).
export function finishBonus(levels, par) {
  const nSuit = RANKS.length * BONUS_SUITS.length;
  levels.forEach((level, i) => {
    level.card ??= i < nSuit ? RANKS[i % RANKS.length] + BONUS_SUITS[Math.floor(i / RANKS.length)] : FINALE_CARDS[i - nSuit];
    level.specialCards ??= ['?', '??', '$', '$$'];
  });
  return finishChapter(levels, par);
}

// The 2026 Advent Calendar: 25 floors (1..25 December 2026), ordered by
// difficulty, with the full croupier palette and house deck available.
export function finishAdvent(levels, par) {
  levels.forEach((level, i) => {
    level.day = i + 1;
    level.specialCards ??= ['?', '??', '$', '$$'];
    level.warRules ??= ['high', 'top'];
  });
  return finishChapter(levels, par);
}
