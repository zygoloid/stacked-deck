// Mutants and door levels for chapter 5 (the finale). See test/mutants/shared.js.
import { rankOf, suitOf, rankValue, newDeckIndex, largestSet, isFlush, isStraight } from '../../src/cards.js';
import { hv, isRed, last } from './shared.js';

const diff = (h, v) => Math.abs(v(h[0]) - v(h[1]));
const sf4 = (h4) => isFlush(h4) && isStraight([...h4, '??']);
const repair = (h, joker = '??') => [0, 1, 2, 3, 4]
  .map((i) => h.filter((_, j) => j !== i))
  .filter(sf4)
  .map((h4) => [...h4, joker]);

export const MUTANTS = {
  'mind-the-gap': {
    'within two': (h) => isStraight([...h, '?']) && rankOf(h[0]) !== rankOf(h[1]),
    'consecutive': (h) => isStraight(h),
    'aces low only': (h) => diff(h, rankValue) === 2, 'aces high only': (h) => diff(h, hv) === 2,
    'wraps K-2': (h) => [rankValue, hv].some((v) => diff(h, v) === 2) || ['K2', '2K'].includes(rankOf(h[0]) + rankOf(h[1])),
    'three apart': (h) => [rankValue, hv].some((v) => diff(h, v) === 3),
  },
  'one-card-short': {
    'sort ends only': (t) => t.flatMap((h) => {
      const s = [...h].sort((a, b) => newDeckIndex(a) - newDeckIndex(b));
      return [s.slice(1), s.slice(0, 4)].filter(sf4).map((h4) => [...h4, '??']);
    }),
    'pay the original hand': (t) => t.filter((h) => repair(h).length > 0),
    'monochrome joker': (t) => t.flatMap((h) => repair(h, '?')),
    'off-suit duds only': (t) => t.filter((h) => !isFlush(h)).flatMap((h) => repair(h)),
    'drop top card only': (t) => t.filter((h) => sf4(h.slice(1))).map((h) => [...h.slice(1), '??']),
    'any straight draw': (t) => t.flatMap((h) => [0, 1, 2, 3, 4]
      .map((i) => h.filter((_, j) => j !== i))
      .filter((h4) => isStraight([...h4, '??']))
      .slice(0, 1)
      .map((h4) => [...h4, '??'])),
  },
  'red-carpet': {
    'any pair': (h) => largestSet(h) >= 2,
    'pair with a red card': (h) => h.some((c) => isRed(c) && h.some((d) => d !== c && rankOf(d) === rankOf(c))),
    'black pair': (h) => largestSet(h.filter((c) => !isRed(c))) >= 2,
    'no black cards': (h) => h.every(isRed),
    'two red cards': (h) => h.filter(isRed).length >= 2,
  },
  'deja-vu': {
    'previous card only': (h, b) => b.length > 0 && rankOf(last(b)[0]) === rankOf(h[0]),
    'same suit before': (h, b) => b.some((x) => suitOf(x[0]) === suitOf(h[0])),
    'second time only': (h, b) => b.filter((x) => rankOf(x[0]) === rankOf(h[0])).length === 1,
    'first time': (h, b) => !b.some((x) => rankOf(x[0]) === rankOf(h[0])),
    'neighbour seen': (h, b) => b.some((x) => isStraight([x[0], h[0]])),
  },
};

export const DOOR = [];
