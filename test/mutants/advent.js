// Mutants for the 2026 Advent Calendar. See test/mutants/shared.js.
import {
  rankOf, suitOf, rankValue, newDeckIndex, isFlush, isStraight, largestSet, rankCounts,
} from '../../src/cards.js';
import { hv, isRed, countsOf, setOf } from './shared.js';

const NEXT_SUIT = { S: 'D', D: 'C', C: 'H', H: 'S' };
const OPP_SUIT = { S: 'H', H: 'S', D: 'C', C: 'D' };

export const MUTANTS = {
  'advent-weathervane': {
    'aces high': (t) => t.map((h) => {
      const sp = h.filter((c) => suitOf(c) === 'S').sort((a, b) => hv(a) - hv(b));
      const ht = h.filter((c) => suitOf(c) === 'H').sort((a, b) => hv(b) - hv(a));
      return [sp[0], ht[0]];
    }),
    'heart on top': (t) => t.map((h) => {
      const sp = h.filter((c) => suitOf(c) === 'S').sort((a, b) => rankValue(a) - rankValue(b));
      const ht = h.filter((c) => suitOf(c) === 'H').sort((a, b) => rankValue(b) - rankValue(a));
      return [ht[0], sp[0]];
    }),
    'both lowest': (t) => t.map((h) => {
      const sp = h.filter((c) => suitOf(c) === 'S').sort((a, b) => rankValue(a) - rankValue(b));
      const ht = h.filter((c) => suitOf(c) === 'H').sort((a, b) => rankValue(a) - rankValue(b));
      return [sp[0], ht[0]];
    }),
    'both highest': (t) => t.map((h) => {
      const sp = h.filter((c) => suitOf(c) === 'S').sort((a, b) => rankValue(b) - rankValue(a));
      const ht = h.filter((c) => suitOf(c) === 'H').sort((a, b) => rankValue(b) - rankValue(a));
      return [sp[0], ht[0]];
    }),
  },

  'advent-first-frost': {
    'ties pay': (h, b) => isRed(h[0]) && b.filter((x) => isRed(x[0])).every((x) => hv(h[0]) <= hv(x[0])),
    'black cards count in record': (h, b) => isRed(h[0]) && b.every((x) => hv(h[0]) < hv(x[0])),
    'aces low': (h, b) => isRed(h[0]) && b.filter((x) => isRed(x[0])).every((x) => rankValue(h[0]) < rankValue(x[0])),
    'previous red only': (h, b) => {
      if (!isRed(h[0])) return false;
      const reds = b.filter((x) => isRed(x[0]));
      return !reds.length || hv(h[0]) < hv(reds[reds.length - 1][0]);
    },
    'first red skipped': (h, b) => {
      if (!isRed(h[0])) return false;
      const reds = b.filter((x) => isRed(x[0]));
      return reds.length > 0 && reds.every((x) => hv(h[0]) < hv(x[0]));
    },
  },

  'advent-coat-check': {
    'keep straights': (t) => t.flatMap((h) => {
      if (rankOf(h[0]) === rankOf(h[1])) {
        const s = [...h].sort((a, b) => newDeckIndex(a) - newDeckIndex(b));
        return [{ desk: 0, hand: [s[0]] }, { desk: 1, hand: [s[1]] }];
      }
      return [{ desk: 0, hand: [h[1], h[0]] }];
    }),
    'unreversed non-pairs': (t) => t.flatMap((h) => {
      if (isStraight(h)) return [];
      if (rankOf(h[0]) === rankOf(h[1])) {
        const s = [...h].sort((a, b) => newDeckIndex(a) - newDeckIndex(b));
        return [{ desk: 0, hand: [s[0]] }, { desk: 1, hand: [s[1]] }];
      }
      return [{ desk: 0, hand: h }];
    }),
    'pair split in hand order': (t) => t.flatMap((h) => {
      if (isStraight(h)) return [];
      if (rankOf(h[0]) === rankOf(h[1])) return [{ desk: 0, hand: [h[0]] }, { desk: 1, hand: [h[1]] }];
      return [{ desk: 0, hand: [h[1], h[0]] }];
    }),
    'swapped desks on pairs': (t) => t.flatMap((h) => {
      if (isStraight(h)) return [];
      if (rankOf(h[0]) === rankOf(h[1])) {
        const s = [...h].sort((a, b) => newDeckIndex(a) - newDeckIndex(b));
        return [{ desk: 1, hand: [s[0]] }, { desk: 0, hand: [s[1]] }];
      }
      return [{ desk: 0, hand: [h[1], h[0]] }];
    }),
  },

  'advent-tangled-ribbon': {
    'reversed': (t) => t.map((h) => [...h].reverse()),
    'halves swapped': (t) => t.map((h) => [...h.slice(3), ...h.slice(0, 3)]),
    'still outshuffled': (t) => t.map(([a, b, c, d, e, f]) => [a, d, b, e, c, f]),
    'each half reversed': (t) => t.map(([a, b, c, d, e, f]) => [c, b, a, f, e, d]),
  },

  'advent-cracker-swap': {
    'swap top cards instead': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 2) {
        const a = t[i], b = t[i + 1];
        out.push({ desk: 0, hand: [b[0], a[1]] }, { desk: 1, hand: [a[0], b[1]] });
      }
      return out;
    },
    'bottom card on top at Y': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 2) {
        const a = t[i], b = t[i + 1];
        out.push({ desk: 0, hand: [a[0], b[1]] }, { desk: 1, hand: [a[1], b[0]] });
      }
      return out;
    },
    'no swap': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 2) {
        out.push({ desk: 0, hand: t[i] }, { desk: 1, hand: t[i + 1] });
      }
      return out;
    },
  },

  'advent-chiming-twelve': {
    'ordinary straight only': (h) => isStraight(h),
    'Q-K-2 also counts': (h) => {
      if (isStraight(h)) return true;
      const rs = new Set(h.map(rankOf));
      return rs.size === 3 && ((rs.has('K') && rs.has('A') && rs.has('2')) || (rs.has('Q') && rs.has('K') && rs.has('2')));
    },
    'K-A-2 only': (h) => {
      const rs = new Set(h.map(rankOf));
      return rs.size === 3 && rs.has('K') && rs.has('A') && rs.has('2');
    },
    'allows pairs near wrap': (h) => isStraight(h) || h.every((c) => ['K', 'A', '2'].includes(rankOf(c))),
  },

  'advent-two-courses': {
    'reversed seat order': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 3) {
        const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
        out.push([c[0], b[0], a[0]], [c[1], b[1], a[1]]);
      }
      return out;
    },
    'B and C swapped': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 3) {
        const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
        out.push([a[0], c[0], b[0]], [a[1], c[1], b[1]]);
      }
      return out;
    },
    'diagonal mix': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 3) {
        const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
        out.push([a[0], b[1], c[0]], [a[1], b[0], c[1]]);
      }
      return out;
    },
  },

  'advent-wish-list': {
    'intersection instead': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 2) {
        const a = t[i], b = t[i + 1];
        const seen = new Set(b.map(rankOf));
        const keep = a.filter((c) => seen.has(rankOf(c)));
        if (keep.length) out.push(keep);
      }
      return out;
    },
    'symmetric difference': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 2) {
        const a = t[i], b = t[i + 1];
        const sa = new Set(a.map(rankOf)), sb = new Set(b.map(rankOf));
        const keep = [...a.filter((c) => !sb.has(rankOf(c))), ...b.filter((c) => !sa.has(rankOf(c)))];
        if (keep.length) out.push(keep);
      }
      return out;
    },
    'B minus A': (t) => {
      const out = [];
      for (let i = 0; i < t.length; i += 2) {
        const a = t[i], b = t[i + 1];
        const seen = new Set(a.map(rankOf));
        const keep = b.filter((c) => !seen.has(rankOf(c)));
        if (keep.length) out.push(keep);
      }
      return out;
    },
  },

  'advent-spare-mitten': {
    'two pair only': (t) => t.flatMap((h) => {
      if (countsOf(h) !== '1,2,2') return [];
      const rc = rankCounts(h);
      return [h.filter((c) => rc.get(rankOf(c)) === 1)];
    }),
    'quads only': (t) => t.flatMap((h) => {
      if (countsOf(h) !== '1,4') return [];
      const rc = rankCounts(h);
      return [h.filter((c) => rc.get(rankOf(c)) === 1)];
    }),
    'trips kickers too': (t) => t.flatMap((h) => {
      const s = countsOf(h);
      if (s !== '1,2,2' && s !== '1,4' && s !== '1,1,3') return [];
      const rc = rankCounts(h);
      return [h.filter((c) => rc.get(rankOf(c)) === 1)];
    }),
    'pay whole hand': (t) => t.filter((h) => ['1,2,2', '1,4'].includes(countsOf(h))),
    'set rest straight flush': (t) => t.flatMap((h) => {
      const s = setOf(h), r = h.filter((c) => !s.includes(c));
      return r.length && isStraight(r) && isFlush(r) ? [r] : [];
    }),
    'no-trips set rest straight flush': (t) => t.flatMap((h) => {
      if (largestSet(h) === 3) return [];
      const s = setOf(h), r = h.filter((c) => !s.includes(c));
      return r.length && isStraight(r) && isFlush(r) ? [r] : [];
    }),
    'no-trips set rest cut-bottom straight flush': (t) => t.flatMap((h) => {
      if (largestSet(h) === 3) return [];
      const s = setOf(h), r = h.filter((c) => !s.includes(c));
      const b = r.slice(Math.floor(r.length / 2));
      return b.length && isStraight(b) && isFlush(b) ? [b] : [];
    }),
  },

  'advent-quiet-couple': {
    'two pair also pays': (t) => t.filter((h) => ['1,1,1,2', '1,2,2'].includes(countsOf(h))).map(setOf),
    'trips also pay': (t) => t.filter((h) => ['1,1,1,2', '1,1,3'].includes(countsOf(h))).map(setOf),
    'pay whole hand': (t) => t.filter((h) => countsOf(h) === '1,1,1,2'),
    'pay kickers instead': (t) => t.flatMap((h) => {
      if (countsOf(h) !== '1,1,1,2') return [];
      const rc = rankCounts(h);
      return [h.filter((c) => rc.get(rankOf(c)) === 1)];
    }),
  },

  'advent-fresh-powder': {
    'ties allowed': (h) => Math.min(hv(h[0]), hv(h[1])) >= Math.max(hv(h[2]), hv(h[3])),
    'max beats max only': (h) => Math.max(hv(h[0]), hv(h[1])) > Math.max(hv(h[2]), hv(h[3])),
    'aces low': (h) => Math.min(rankValue(h[0]), rankValue(h[1])) > Math.max(rankValue(h[2]), rankValue(h[3])),
    'bottom beats top': (h) => Math.min(hv(h[2]), hv(h[3])) > Math.max(hv(h[0]), hv(h[1])),
    'cardwise only': (h) => hv(h[0]) > hv(h[2]) && hv(h[1]) > hv(h[3]),
  },

  'advent-goldilocks': {
    'aces low': (t) => t.filter((h) => largestSet(h) === 1).map((h) => [[...h].sort((a, b) => rankValue(a) - rankValue(b))[1]]),
    'highest card': (t) => t.filter((h) => largestSet(h) === 1).map((h) => [[...h].sort((a, b) => hv(a) - hv(b))[2]]),
    'lowest card': (t) => t.filter((h) => largestSet(h) === 1).map((h) => [[...h].sort((a, b) => hv(a) - hv(b))[0]]),
    'keep pairs': (t) => t.map((h) => [[...h].sort((a, b) => hv(a) - hv(b))[1]]),
  },

  'advent-dancing-partners': {
    'clockwise suit': (t) => t.map(([c]) => [rankOf(c) + NEXT_SUIT[suitOf(c)]]),
    'opposite colour': (t) => t.map(([c]) => [rankOf(c) + OPP_SUIT[suitOf(c)]]),
    'same card': (t) => t,
  },

  'advent-opening-lead': {
    'first card also pays': (h, b) => !b.length || suitOf(h[0]) === suitOf(b[0][0]),
    'matches previous card': (h, b) => b.length > 0 && suitOf(h[0]) === suitOf(b[b.length - 1][0]),
    'matches first colour': (h, b) => b.length > 0 && isRed(h[0]) === isRed(b[0][0]),
    'matches first rank': (h, b) => b.length > 0 && rankOf(h[0]) === rankOf(b[0][0]),
  },

  'advent-odd-carollers': {
    'even sizes': (h) => h.length % 2 === 0,
    'size 1 or 3 only': (h) => h.length === 1 || h.length === 3,
    'size 3 or 5 only': (h) => h.length === 3 || h.length === 5,
    'odd top rank': (h) => rankValue(h[0]) % 2 === 1,
  },

  'advent-silver-skate': {
    'highest card': (t) => t.filter((h) => largestSet(h) === 1).map((h) => [[...h].sort((a, b) => hv(b) - hv(a))[0]]),
    'third highest': (t) => t.filter((h) => largestSet(h) === 1).map((h) => [[...h].sort((a, b) => hv(b) - hv(a))[2]]),
    'aces low': (t) => t.filter((h) => largestSet(h) === 1).map((h) => [[...h].sort((a, b) => rankValue(b) - rankValue(a))[1]]),
    'keep pairs': (t) => t.map((h) => [[...h].sort((a, b) => hv(b) - hv(a))[1]]),
  },

  'advent-pine-boughs': {
    'drop five-card flushes': (t) => t.flatMap((h) => {
      if (isFlush(h)) return [];
      for (const s of ['S', 'D', 'C', 'H']) {
        const p = h.filter((c) => suitOf(c) === s);
        if (p.length >= 3) return [p];
      }
      return [];
    }),
    'exactly three only': (t) => t.flatMap((h) => {
      for (const s of ['S', 'D', 'C', 'H']) {
        const p = h.filter((c) => suitOf(c) === s);
        if (p.length === 3) return [p];
      }
      return [];
    }),
    'pay whole hand': (t) => t.filter((h) => ['S', 'D', 'C', 'H'].some((s) => h.filter((c) => suitOf(c) === s).length >= 3)),
  },

  'advent-ledger-columns': {
    'new deck order (clubs K..A)': (t) => t.map((h) => [
      ...h.filter((c) => suitOf(c) === 'C').sort((a, b) => rankValue(b) - rankValue(a)),
      ...h.filter((c) => suitOf(c) === 'D').sort((a, b) => rankValue(a) - rankValue(b)),
    ]),
    'diamonds on top': (t) => t.map((h) => [
      ...h.filter((c) => suitOf(c) === 'D').sort((a, b) => rankValue(a) - rankValue(b)),
      ...h.filter((c) => suitOf(c) === 'C').sort((a, b) => rankValue(a) - rankValue(b)),
    ]),
    'aces high': (t) => t.map((h) => [
      ...h.filter((c) => suitOf(c) === 'C').sort((a, b) => hv(a) - hv(b)),
      ...h.filter((c) => suitOf(c) === 'D').sort((a, b) => hv(a) - hv(b)),
    ]),
  },

  'advent-snow-angel': {
    'outer ends only': (h) => rankOf(h[0]) === rankOf(h[4]),
    'inner pair only': (h) => rankOf(h[1]) === rankOf(h[3]),
    'any two pair': (h) => ['1,2,2', '1,4', '2,3'].includes(countsOf(h)),
    'exact suit palindrome': (h) => h[0] === h[4] && h[1] === h[3],
  },

  'advent-stained-glass': {
    'two red two black': (h) => h.filter(isRed).length === 2,
    'at least three suits': (h) => new Set(h.map(suitOf)).size >= 3,
    'distinct ranks instead': (h) => largestSet(h) === 1,
  },

  'advent-candy-cane': {
    'either alternating phase': (h) => isRed(h[0]) !== isRed(h[1]) && isRed(h[1]) !== isRed(h[2]) && isRed(h[2]) !== isRed(h[3]),
    'black red black red': (h) => !isRed(h[0]) && isRed(h[1]) && !isRed(h[2]) && isRed(h[3]),
    'two red two black any order': (h) => h.filter(isRed).length === 2,
    'first three only': (h) => isRed(h[0]) && !isRed(h[1]) && isRed(h[2]),
  },

  'advent-royal-waltz': {
    'any K and Q': (t) => t.flatMap((h) => {
      const k = h.find((c) => rankOf(c) === 'K'), q = h.find((c) => rankOf(c) === 'Q');
      return k && q ? [[k, q]] : [];
    }),
    'at most one marriage per hand': (t) => t.flatMap((h) => {
      for (const s of ['S', 'D', 'C', 'H']) {
        if (h.includes('K' + s) && h.includes('Q' + s)) return [['K' + s, 'Q' + s]];
      }
      return [];
    }),
    'same colour K and Q': (t) => t.flatMap((h) => {
      const out = [];
      const rk = h.find((c) => rankOf(c) === 'K' && isRed(c)), rq = h.find((c) => rankOf(c) === 'Q' && isRed(c));
      const bk = h.find((c) => rankOf(c) === 'K' && !isRed(c)), bq = h.find((c) => rankOf(c) === 'Q' && !isRed(c));
      if (rk && rq) out.push([rk, rq]);
      if (bk && bq) out.push([bk, bq]);
      return out;
    }),
  },

  'advent-missing-rung': {
    'also pays end draws': (t) => t.flatMap((h) => {
      if (largestSet(h) > 1) return [];
      for (const r of ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A']) {
        if (!h.some((c) => rankOf(c) === r) && isStraight([...h, r + 'S'])) return [[r + 'S']];
      }
      return [];
    }),
    'no aces low draw': (t) => t.flatMap((h) => {
      if (isStraight(h) || largestSet(h) > 1) return [];
      for (const r of ['3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K']) {
        if (r === '3' && h.some((c) => rankOf(c) === 'A')) continue;
        if (!h.some((c) => rankOf(c) === r) && isStraight([...h, r + 'S'])) return [[r + 'S']];
      }
      return [];
    }),
    'pay whole hand': (t) => t.filter((h) => !isStraight(h) && largestSet(h) === 1 && isStraight([...h, '?'])),
  },

  'advent-storm-lantern': {
    'starts on': (h, b) => rankOf(h[0]) !== 'A' && b.filter((x) => rankOf(x[0]) === 'A').length % 2 === 0,
    'aces also pay': (h, b) => b.filter((x) => rankOf(x[0]) === 'A').length % 2 === 1,
    'stays on after first ace': (h, b) => rankOf(h[0]) !== 'A' && b.some((x) => rankOf(x[0]) === 'A'),
    'only right after an ace': (h, b) => rankOf(h[0]) !== 'A' && b.length > 0 && rankOf(b[b.length - 1][0]) === 'A',
  },

  'advent-christmas-post': {
    'swapped red and black rules': (t) => t.map(([k, a, b, d]) => (isRed(k) ? [b, a] : [b, d])),
    'black pays [a, b]': (t) => t.map(([k, a, b, d]) => (isRed(k) ? [b, d] : [a, b])),
    'red pays [d, b]': (t) => t.map(([k, a, b, d]) => (isRed(k) ? [d, b] : [b, a])),
    'reverse payout order': (t) => [...t].reverse().map(([k, a, b, d]) => (isRed(k) ? [b, d] : [b, a])),
  },
};

export const DOOR = [];
