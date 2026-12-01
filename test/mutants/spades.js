// Mutants and door levels for chapter 4 (spades). See test/mutants/shared.js.
import { SUITS, rankOf, suitOf, rankValue, largestSet, isFlush, isStraight } from '../../src/cards.js';
import { hv, high, isRed, last, countsOf, setOf, chunks, groupBy } from './shared.js';

const pairRank = (h) => hv(setOf(h)[0]);
const jacks = (h) => isStraight(h) || isFlush(h) || largestSet(h) >= 3 || countsOf(h) === '1,2,2' ||
  (countsOf(h) === '1,1,1,2' && pairRank(h) >= 11);
const suitIdx = (h) => SUITS.indexOf(suitOf(h[0]));
const velvetQueues = (t) => {
  const qs = [[], []], calls = [];
  t.forEach((h, i) => {
    if (!h) return;
    if (i % 3 < 2) qs[i % 3].push(h);
    else calls.push(rankOf(h[0]) === 'A' ? 0 : 1);
  });
  return { qs, calls };
};

export const MUTANTS = {
  'hot-streak': {
    'ties pay': (h, b) => b.length > 0 && hv(h[0]) >= hv(last(b)[0]),
    'first card pays': (h, b) => b.length === 0 || hv(h[0]) > hv(last(b)[0]),
    'beats all earlier': (h, b) => b.length > 0 && b.every((x) => hv(h[0]) > hv(x[0])),
    'aces low': (h, b) => b.length > 0 && rankValue(h[0]) > rankValue(last(b)[0]),
  },
  'high-roller': {
    'strictly beats': (h, b) => b.every((x) => high(h) > high(x)),
    'beats previous only': (h, b) => b.length === 0 || high(h) >= high(last(b)),
  },
  'burn-card': {
    'top card': (h) => hv(h[0]) > 10, 'high card': (h) => high(h) > 10, 'ties pay': (h) => hv(h[1]) >= 10,
    'third card': (h) => hv(h[2]) > 10, 'bottom card': (h) => hv(h[4]) > 10,
    'aces low': (h) => rankValue(h[1]) > 10,
  },
  'lucky-three': {
    'always top card': (t) => t.map((h) => [h[0]]),
    'always third card': (t) => t.map((h) => [h[2]]),
    '3rd, 2nd, 1st': (t) => t.map((h, i) => [h[2 - (i % 3)]]),
    '2nd, 3rd, 1st': (t) => t.map((h, i) => [h[(i + 1) % 3]]),
    'first three hands only': (t) => t.slice(0, 3).map((h, i) => [h[i]]),
    'every third hand whole': (t) => t.filter((_, i) => i % 3 === 2),
  },
  'velvet-rope': {
    'A and B swapped': (t) => {
      const { qs, calls } = velvetQueues(t);
      const idx = [0, 0];
      return calls.map((s) => qs[1 - s][idx[1 - s]++]).filter(Boolean);
    },
    'all A then all B (ignores order)': (t) => {
      const { qs } = velvetQueues(t);
      return [...qs[0], ...qs[1]];
    },
    'pay C\'s tickets too': (t) => t.filter(Boolean),
  },
  'full-house': {
    'trips or better': (h) => largestSet(h) >= 3,
    'trips and a pair, or quads': (h) => countsOf(h) === '2,3' || largestSet(h) === 4,
    'two pair': (h) => countsOf(h) === '1,2,2',
  },
  'pulling-rank': {
    'same suit pays too': (h, b) => b.length > 0 && suitIdx(h) <= suitIdx(last(b)),
    'first hand pays': (h, b) => b.length === 0 || suitIdx(h) < suitIdx(last(b)),
    'reverse suit order': (h, b) => b.length > 0 && suitIdx(h) > suitIdx(last(b)),
    'beats all earlier suits': (h, b) => b.length > 0 && b.every((x) => suitIdx(h) < suitIdx(x)),
    'high card beats previous': (h, b) => b.length > 0 && high(h) > high(last(b)),
  },
  'calling-card': {
    'top card spade': (h) => suitOf(h[0]) === 'S', 'spade flush': (h) => h.every((c) => suitOf(c) === 'S'),
    'black card': (h) => h.some((c) => !isRed(c)),
  },
  // Expected-payout floors: mutants are (inputs) => payouts.
  'suit-yourself': {
    'flushes as dealt': (t) => t.filter((h) => isFlush(h)),
    'every suit pile of each hand': (t) => t.flatMap((h) => 'SHDC'.split('').map((s) => h.filter((c) => suitOf(c) === s)).filter((p) => p.length)),
    'hands of five in order': (t) => chunks(t.flat(), 5),
    'last five of a suit': (t) => groupBy(t.flat(), suitOf).flatMap((p) => p.length >= 5 ? [p.slice(-5)] : []),
    'one flush per suit': (t) => groupBy(t.flat(), suitOf).flatMap((p) => p.length >= 5 ? [p.slice(0, 5)] : []),
  },
  'change-of-heart': {
    'pay the spades': (t) => t.filter(([c]) => suitOf(c) === 'S'),
    'hearts for hearts': (t) => t.filter(([c]) => suitOf(c) === 'H').map(([c]) => [c]),
    'next heart up': (t) => t.filter(([c]) => suitOf(c) === 'S' && rankOf(c) !== 'K').map(([c]) => ['A23456789TJQK'['A23456789TJQK'.indexOf(rankOf(c)) + 1] + 'H']),
    'every card for its heart': (t) => t.map(([c]) => [rankOf(c) + 'H']),
    'spade and heart together': (t) => t.filter(([c]) => suitOf(c) === 'S').map(([c]) => [c, rankOf(c) + 'H']),
  },
  'next-in-line': {
    'first card never pays': (h, b) => b.length > 0 && isStraight([h[0], last(b)[0]]),
    'one up only': (h, b) => hv(h[0]) === hv(b.length ? last(b)[0] : '7C') + 1 ||
      (rankOf(h[0]) === '2' && rankOf(b.length ? last(b)[0] : '7C') === 'A'),
    'pairs count': (h, b) => { const p = b.length ? last(b)[0] : '7C'; return isStraight([h[0], p]) || rankOf(h[0]) === rankOf(p); },
    'wraps K-2': (h, b) => { const p = b.length ? last(b)[0] : '7C'; return isStraight([h[0], p]) || ['K2', '2K'].includes(rankOf(h[0]) + rankOf(p)); },
    'beats the card before': (h, b) => hv(h[0]) > hv(b.length ? last(b)[0] : '7C'),
    'aces high only': (h, b) => Math.abs(hv(h[0]) - hv(b.length ? last(b)[0] : '7C')) === 1,
  },
  'jacks-or-better': {
    'any pair': (h) => largestSet(h) >= 2 || isStraight(h) || isFlush(h),
    'tens or better': (h) => jacks(h) || (countsOf(h) === '1,1,1,2' && pairRank(h) === 10),
    'queens or better': (h) => jacks(h) && !(countsOf(h) === '1,1,1,2' && pairRank(h) === 11),
    'no straights': (h) => jacks(h) && !(isStraight(h) && !isFlush(h)),
    'no flushes': (h) => jacks(h) && !(isFlush(h) && !isStraight(h)),
    'two pair needs jacks': (h) => jacks(h) && !(countsOf(h) === '1,2,2' && high(setOf(h)) < 11),
    'high card jack': (h) => jacks(h) || high(h) >= 11,
  },
  'house-record': {
    'strictly beats': (h, b) => b.every((x) => largestSet(h) > largestSet(x)),
    'beats previous only': (h, b) => b.length === 0 || largestSet(h) >= largestSet(last(b)),
    'high card record': (h, b) => b.every((x) => high(h) >= high(x)),
  },
};

export const DOOR = ['full-house', 'house-record'];
