// The 2026 Advent Calendar: 25 standalone winter puzzles (1..25 December
// 2026) set at The Winterfeldt Grand, arranged in order of increasing
// difficulty.
import {
  RANKS, SUITS, fullDeck, shuffled, rankOf, suitOf, rankValue, newDeckIndex,
  isStraight, rankCounts, largestSet,
} from '../cards.js';
import {
  hexRange, hexRect, dealtTests, makeTests, makeMixedTests, floorOf,
  E, SE, NE, source, desk, hv, isRed, one, paletteThrough, paletteOf,
  finishAdvent,
} from './shared.js';

const ALL_PALETTE = paletteThrough('hand');
const NO_RIFFLES = paletteOf(
  'pass', 'suits', 'straight', 'gather', 'cut', 'shoe', 'kind', 'war',
  'flush', 'duplicate', 'set', 'deal', 'burn', 'sort', 'hand',
);

const seat = (at, out, n) => ({ at, kind: 'source', out, seat: n });
const deskAt = (at, n) => ({ at, kind: 'payout', desk: n });

// Custom deal generators for floors whose player hands come from specific
// subsets of a deck or need rare edge-case hands in check deals.
function dealSpadesHearts(rand, n) {
  return Array.from({ length: n }, () => {
    const sp = shuffled(fullDeck().filter((c) => suitOf(c) === 'S'), rand);
    const ht = shuffled(fullDeck().filter((c) => suitOf(c) === 'H'), rand);
    return Array.from({ length: 6 }, (_, i) =>
      shuffled([sp[2 * i], sp[2 * i + 1], ht[2 * i], ht[2 * i + 1]], rand));
  });
}

function dealHeartsSpadesSeated(rand, n) {
  return Array.from({ length: n }, () => {
    const hs = shuffled(fullDeck().filter((c) => suitOf(c) === 'H'), rand);
    const ss = shuffled(fullDeck().filter((c) => suitOf(c) === 'S'), rand);
    const out = [];
    for (let i = 0; i < 4; i++) {
      out.push(hs.slice(3 * i, 3 * i + 3), ss.slice(3 * i, 3 * i + 3));
    }
    return out;
  });
}

function dealSpareMitten(rand, n) {
  return Array.from({ length: n }, () => {
    const pool = shuffled(fullDeck(), rand);
    const take = (c) => pool.splice(pool.indexOf(c), 1)[0];
    const hands = [];

    // Trips with a 2-card straight-flush kicker (so Set.rest is a 2-card straight flush).
    {
      const s = SUITS[Math.floor(rand() * 4)];
      const start = Math.floor(rand() * 13);
      const sf2 = start === 12 ? ['K', 'A'] : RANKS.slice(start, start + 2);
      const rt = shuffled(RANKS.filter((r) => !sf2.includes(r)), rand)[0];
      const tripSuits = shuffled([...SUITS], rand).slice(0, 3);
      hands.push(shuffled([...tripSuits.map((ts) => take(rt + ts)), ...sf2.map((r) => take(r + s))], rand));
    }

    // One pair with a 3-card straight-flush kicker (so Set.rest is a 3-card straight flush).
    {
      const avail3 = [];
      for (const s of SUITS) {
        for (let start = 0; start < 12; start++) {
          const rs = start === 11 ? ['Q', 'K', 'A'] : RANKS.slice(start, start + 3);
          if (rs.every((r) => pool.includes(r + s))) avail3.push([s, rs]);
        }
      }
      const [s, sf3] = avail3[Math.floor(rand() * avail3.length)];
      const kCards = sf3.map((r) => take(r + s));
      const rp = shuffled(RANKS.filter((r) => !sf3.includes(r) && pool.filter((c) => rankOf(c) === r).length >= 2), rand)[0];
      const pCards = shuffled(pool.filter((c) => rankOf(c) === rp), rand).slice(0, 2).map(take);
      hands.push(shuffled([...pCards, ...kCards], rand));
    }

    // A guaranteed winner (two pair or four of a kind) from the remaining cards.
    {
      const quadsRanks = shuffled(RANKS.filter((r) => pool.filter((c) => rankOf(c) === r).length === 4), rand);
      if (quadsRanks.length && rand() < 0.25) {
        const rq = quadsRanks[0];
        const qCards = pool.filter((c) => rankOf(c) === rq).map(take);
        const odd = take(pool.find((c) => rankOf(c) !== rq));
        hands.push(shuffled([...qCards, odd], rand));
      } else {
        const [r1, r2] = shuffled(RANKS.filter((r) => pool.filter((c) => rankOf(c) === r).length >= 2), rand);
        const p1 = shuffled(pool.filter((c) => rankOf(c) === r1), rand).slice(0, 2).map(take);
        const p2 = shuffled(pool.filter((c) => rankOf(c) === r2), rand).slice(0, 2).map(take);
        const odd = take(pool.find((c) => rankOf(c) !== r1 && rankOf(c) !== r2));
        hands.push(shuffled([...p1, ...p2, odd], rand));
      }
    }

    while (hands.length < 10) hands.push(pool.splice(0, 5));
    return shuffled(hands, rand);
  });
}

function dealClubsDiamonds(rand, n) {
  return Array.from({ length: n }, () => {
    const pool = shuffled(fullDeck().filter((c) => suitOf(c) === 'C' || suitOf(c) === 'D'), rand);
    return Array.from({ length: 5 }, (_, i) => pool.slice(5 * i, 5 * i + 5));
  });
}

const MATE_SUIT = { S: 'C', C: 'S', H: 'D', D: 'H' };

// Fixed fixtures per day.
const D1 = [source([-2, 0], E), desk([2, 0])];
const D2 = [source([-3, 0], E), desk([1, 0])];
const D3 = [source([-2, 0], E), deskAt([2, -1], 0), deskAt([3, 0], 1)];
const D4 = [
  source([-3, 0], E),
  { at: [-2, 0], kind: 'croupier', fn: 'outshuffle', out: { out: E } },
  desk([1, 0]),
];
const D5 = [seat([-2, 0], E, 0), seat([-2, 1], E, 1), deskAt([3, 0], 0), deskAt([3, 1], 1)];
const D6 = [source([0, -2], SE), desk([1, -1])];
const D7 = [seat([-2, -1], E, 0), seat([-2, 0], E, 1), seat([-2, 1], E, 2), desk([2, 0])];
const D8 = [seat([-2, 0], E, 0), seat([-2, 1], E, 1), desk([2, 0])];
const D9 = [source([-3, 0], E), desk([3, 0])];
const D10 = [source([-4, 0], E), desk([4, 0])];
const D11 = [source([-3, 0], E), desk([2, 0])];
const D12 = [source([-3, 0], E), desk([2, 1])];
const D13 = [source([-4, 0], E), desk([4, 0])];
const D14 = [source([-3, 0], E), desk([2, -1])];
const D15 = [source([-2, 0], E), desk([0, -2])];
const D16 = [source([-4, 0], E), desk([2, 0])];
const D17 = [source([1, -2], SE), desk([2, -1])];
const D18 = [source([-4, 0], E), desk([5, 0])];
const D19 = [source([-3, 0], E), desk([0, -2])];
const D20 = [source([-4, 0], E), desk([5, 0])];
const D21 = [source([-4, 0], E), desk([4, 0])];
const D22 = [source([-5, 0], E), desk([4, 0])];
const D23 = [source([-4, 0], E), desk([4, 1])];
const D24 = [source([-3, 0], E), desk([2, 1])];
const D25 = [source([-4, 0], E), desk([2, -2])];

const LEVELS = [
  // --- Day 1 (Diff 2, 5 croupiers) ---
  {
    id: 'advent-weathervane',
    title: 'Weathervane',
    difficulty: 2,
    story: [
      'On the first of December the afternoon funicular brings you up to The Winterfeldt Grand, an old timber hotel perched above the pine line. Half an hour later the pass snows shut behind the mail sleigh, and the manager hands you the brass key to the parlour.',
      'Brigadier Finch, a retired cartographer who draws compass roses on his napkins, claims the corner table by the stove. Each of his four-card deals holds two spades and two hearts; he wants his lowest spade laid on top of his highest heart, with aces counting low.',
    ],
    brief: 'Four-card hands of two spades and two hearts. For each hand, pay a two-card hand with the lowest spade on top of the highest heart (aces count low, A to K).',
    handSize: 4,
    floor: floorOf(hexRange(3), D1),
    fixed: D1,
    croupiers: ALL_PALETTE,
    ordered: true,
    expected: (inputs) => inputs.map((h) => {
      const sp = h.filter((c) => suitOf(c) === 'S').sort((a, b) => rankValue(a) - rankValue(b));
      const ht = h.filter((c) => suitOf(c) === 'H').sort((a, b) => rankValue(b) - rankValue(a));
      return [sp[0], ht[0]];
    }),
    tests: dealtTests({
      deal: dealSpadesHearts,
      fixed: [
        ['AS KS AH KH', '9S 2S 3H QH', 'TS 4S JH AH', 'KS QS 2H 3H', '5S AS KH 2H', '8S 7S 8H 7H'],
        ['KS 3S AH 9H', '2S AS KH QH', 'JS TS 4H 5H', '6S 9S TH AH', 'QS 4S 2H JH', '7S 5S 6H 8H'],
      ],
      nRandom: 4, seed: 2601,
    }),
  },

  // --- Day 2 (Diff 2, 5 croupiers) ---
  {
    id: 'advent-first-frost',
    title: 'First Frost',
    difficulty: 2,
    story: [
      'Outside the parlour windows a brass thermometer hangs beside the icicles, and Clara from the night switchboard keeps a winter ledger in red ink between calls.',
      'Single cards come to the table. Black cards are ignored; a red card wins only when it drops strictly below every red card seen earlier tonight, with aces counting high.',
    ],
    brief: 'Single cards. Ignore black cards; pay out every red card that is strictly lower than every earlier red card tonight (aces high; the first red card always pays).',
    handSize: 1,
    floor: floorOf(hexRange(3), D2),
    fixed: D2,
    croupiers: ALL_PALETTE,
    pays: (h, before) => isRed(h[0]) && before.filter((b) => isRed(b[0])).every((b) => hv(h[0]) < hv(b[0])),
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [
        one('2S AH KH KD 9C 9H 9D 5S 7D 8H 3H AS 2D 2H'),
        one('3S 5C 8H JD KH AD 4D 6H 4H 2C 3D'),
        one('7D 6D 5H 4D 3H 2D'),
        one('2H 3D 4H 5D AH KS'),
      ],
      nRandom: 4, seed: 2602,
    }),
  },

  // --- Day 3 (Diff 2, 5 croupiers) ---
  {
    id: 'advent-coat-check',
    title: 'Coat Check',
    difficulty: 2,
    story: [
      'The bellboy twins run the cloakroom off the lobby, hanging matching galoshes on separate pegs and turning mismatched scarves inside out for good luck.',
      'Two-card hands arrive for two labelled desks, X and Y. Consecutive runs are turned away at the door; pairs are split between X and Y in new deck order; everything else goes to desk X turned upside down.',
    ],
    brief: 'Two-card hands, two desks X and Y. Drop two-card straights (both A-2 and Q-K count as straights). On a pair, pay the card earlier in new deck order to X and the later card to Y. On any other hand, pay the two cards in reverse order to X.',
    handSize: 2,
    floor: floorOf(hexRange(4), D3),
    fixed: D3,
    croupiers: ALL_PALETTE,
    ordered: true,
    expected: (inputs) => inputs.flatMap((h) => {
      if (isStraight(h)) return [];
      if (rankOf(h[0]) === rankOf(h[1])) {
        const s = [...h].sort((a, b) => newDeckIndex(a) - newDeckIndex(b));
        return [{ desk: 0, hand: [s[0]] }, { desk: 1, hand: [s[1]] }];
      }
      return [{ desk: 0, hand: [h[1], h[0]] }];
    }),
    tests: makeTests({
      handSize: 2, handsPerTest: 26,
      fixed: [
        ['7H 7S', '7C 7D', 'AS 2D', 'QH KC', '2H 9S', 'KD 4C', 'AC AH', 'KS 2C', '5D 6S', 'TS TD'],
        ['9H 9C', '3S 8D', 'AD 2C', 'KH AS', '4H 4D', 'JC 6S', '8C 9D', 'QD QS'],
      ],
      nRandom: 4, seed: 2603,
    }),
  },

  // --- Day 4 (Diff 3, 5 croupiers) ---
  {
    id: 'advent-tangled-ribbon',
    title: 'Tangled Ribbon',
    difficulty: 3,
    story: [
      'Lady Marjorie has brought eleven hatboxes up the mountain and insists on wrapping the tombola parcels herself. Unfortunately, an over-eager croupier who only knows the out-shuffle has been bolted right in front of her chair, and both riffle croupiers have been banished from the roster.',
      'Six-card hands pass straight through the bolted out-shuffle as they leave the table. Put every hand back into the exact order Lady Marjorie dealt it.',
    ],
    brief: 'Six-card hands, bolted player, out-shuffle and desk, with no riffle croupiers in the palette. Pay out each hand in the exact order it was originally dealt.',
    handSize: 6,
    boltDesks: true,
    floor: floorOf(hexRange(4), D4),
    fixed: D4,
    croupiers: NO_RIFFLES,
    ordered: true,
    expected: (inputs) => inputs,
    tests: makeTests({
      handSize: 6, handsPerTest: 8,
      fixed: [
        ['AS 2S 3S 4S 5S 6S', '7H 8D 9C TS JD QH', 'KC QD JS TH 9C 8D', '2C 4D 6H 8S TC QH'],
        ['AH 3C 5D 7S 9H JC', 'KS KD KC KH AS AD', '6C 5H 4S 3D 2C AH'],
      ],
      nRandom: 4, seed: 2604,
    }),
  },

  // --- Day 5 (Diff 3, 6 croupiers) ---
  {
    id: 'advent-cracker-swap',
    title: 'Cracker Swap',
    difficulty: 3,
    story: [
      'At supper the bellboy twins pull paper crackers across the tablecloth. Each keeps his own paper crown on top, but they always trade the trinkets underneath.',
      'Players A and B each deal two-card hands. Pay player A\'s top card over player B\'s bottom card to desk X, and player B\'s top card over player A\'s bottom card to desk Y.',
    ],
    brief: 'Two seated players A and B deal two-card hands; two desks X and Y. For each pair of hands, pay [A\'s top, B\'s bottom] to desk X and [B\'s top, A\'s bottom] to desk Y, in that card order.',
    handSize: 2,
    floor: floorOf(hexRange(4), D5),
    fixed: D5,
    croupiers: ALL_PALETTE,
    ordered: true,
    expected: (inputs) => {
      const out = [];
      for (let i = 0; i < inputs.length; i += 2) {
        const a = inputs[i], b = inputs[i + 1];
        out.push({ desk: 0, hand: [a[0], b[1]] }, { desk: 1, hand: [b[0], a[1]] });
      }
      return out;
    },
    tests: makeTests({
      handSize: 2, handsPerTest: 26,
      fixed: [
        ['AS 2S', 'AH 2H', 'KD QC', '7S 8D', '3C 9H', '4D TS', 'JH 5C', '6S AD'],
        ['KS KC', 'QH QD', '2C 3D', '4H 5S', '9D TC', 'JS AH'],
      ],
      nRandom: 4, seed: 2605,
    }),
  },

  // --- Day 6 (Diff 3, 6 croupiers) ---
  {
    id: 'advent-chiming-twelve',
    title: 'Chiming Twelve',
    difficulty: 3,
    story: [
      'Herr Lindqvist, the visiting clockmaker, spends Saint Nicholas\'s Day oiling the lobby\'s astronomical clock so its hands glide cleanly past midnight without catching.',
      'Three-card hands come to his table. Pay out every three-card run, including runs that turn the corner from king through ace to two.',
    ],
    brief: 'Three-card hands. Pay out every three-card straight, where K-A-2 also counts as a straight (A-2-3 and Q-K-A count too, in any card order; Q-K-2 does not).',
    handSize: 3,
    floor: floorOf(hexRange(4), D6),
    fixed: D6,
    croupiers: ALL_PALETTE,
    pays: (h) => {
      if (isStraight(h)) return true;
      const rs = new Set(h.map(rankOf));
      return rs.size === 3 && rs.has('K') && rs.has('A') && rs.has('2');
    },
    tests: makeTests({
      handSize: 3, handsPerTest: 17,
      fixed: [
        ['KS AD 2H', '2S KD AC', 'QS KD AH', 'AS 2D 3H', 'QC KD 2S', 'JS KD AH', 'KS KD 2H', '8S 9D TC'],
        ['KH AC 2D', 'AD 2C KH', '3S 4D 5H', 'JH QD KC', 'QS AD 2C', 'AS AD 2H', '7C 9D JH', '4S 5S 6D'],
      ],
      nRandom: 4, seed: 2606,
    }),
  },

  // --- Day 7 (Diff 3, 7 croupiers) ---
  {
    id: 'advent-two-courses',
    title: 'Two Courses',
    difficulty: 3,
    story: [
      'With the supply road still buried under four feet of powder, the chef serves supper in strict courses to Brigadier Finch, Lady Marjorie and Herr Lindqvist at the long oak table.',
      'Three seated players A, B and C each deal a two-card hand. Serve all three top cards together in seat order A, B, C, and all three bottom cards together in seat order A, B, C.',
    ],
    brief: 'Three seated players A, B and C deal two-card hands. For each round of deals, pay [A\'s top, B\'s top, C\'s top] and [A\'s bottom, B\'s bottom, C\'s bottom], each in seat order A, B, C.',
    handSize: 2,
    floor: floorOf(hexRange(4), D7),
    fixed: D7,
    croupiers: ALL_PALETTE,
    ordered: true,
    expected: (inputs) => {
      const out = [];
      for (let i = 0; i < inputs.length; i += 3) {
        const [a, b, c] = [inputs[i], inputs[i + 1], inputs[i + 2]];
        out.push([a[0], b[0], c[0]], [a[1], b[1], c[1]]);
      }
      return out;
    },
    tests: makeTests({
      handSize: 2, handsPerTest: 24,
      fixed: [
        ['AS 2S', 'AH 2H', 'AC 2C', 'KD QC', 'JH TD', '9S 8H', '3D 4C', '5S 6H', '7C AD'],
        ['KS 3S', 'KH 3H', 'KC 3C', '4D 9D', '5C TC', '6S JS'],
      ],
      nRandom: 4, seed: 2607,
    }),
  },

  // --- Day 8 (Diff 4, 7 croupiers) ---
  {
    id: 'advent-wish-list',
    title: 'Wish List',
    difficulty: 4,
    story: [
      'By the eighth day the guests are comparing Christmas shopping lists from memory. Clara writes hers in hearts; the Brigadier crosses off anything the hotel boutique already has in stock, which he marks in spades.',
      'Player A deals three distinct hearts and player B deals three distinct spades. Pay out the hearts from A\'s hand whose rank does not appear in B\'s hand (pay nothing when every rank matches).',
    ],
    brief: 'Player A deals three hearts; player B deals three spades. For each pair of hands, pay as one hand the cards from A whose rank B did not play (in any order; pay nothing if B matched all three).',
    handSize: 3,
    floor: floorOf(hexRange(4), D8),
    fixed: D8,
    croupiers: ALL_PALETTE,
    expected: (inputs) => {
      const out = [];
      for (let i = 0; i < inputs.length; i += 2) {
        const a = inputs[i], b = inputs[i + 1];
        const seen = new Set(b.map(rankOf));
        const keep = a.filter((c) => !seen.has(rankOf(c)));
        if (keep.length) out.push(keep);
      }
      return out;
    },
    tests: dealtTests({
      deal: dealHeartsSpadesSeated,
      fixed: [
        ['2H 5H 9H', '2S 5S 9S', '3H 6H TH', '4S 7S JS', 'AH KH QH', 'AS 8S 9S', '4H 8H JH', '4S 8S KS'],
        ['7H 8H 9H', '7S TS JS', '2H 4H 6H', '3S 4S 6S', 'JH QH KH', 'JS QS KS', 'AH 3H 5H', '2S 4S 6S'],
      ],
      nRandom: 4, seed: 2608,
    }),
  },

  // --- Day 9 (Diff 4, 8 croupiers) ---
  {
    id: 'advent-spare-mitten',
    title: 'Spare Mitten',
    difficulty: 4,
    story: [
      'A wicker basket stands beside the hearth for gloves and mittens dried after morning walks on the terrace. Whenever four of them pair up neatly, there is always one odd mitten left at the bottom.',
      'Five-card hands are dealt. When four of the five cards pair up by rank (either two pair or four of a kind), pay out the single unpaired fifth card; drop every other hand.',
    ],
    brief: 'Five-card hands. On two pair or four of a kind, pay out the lone unpaired fifth card as a one-card hand. Drop all other hands (including full houses, trips and one pair).',
    handSize: 5,
    floor: floorOf(hexRange(4), D9),
    fixed: D9,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.flatMap((h) => {
      const rc = rankCounts(h);
      const shape = [...rc.values()].sort().join(',');
      if (shape !== '1,2,2' && shape !== '1,4') return [];
      const odd = [...rc.entries()].find(([, n]) => n === 1)[0];
      return [h.filter((c) => rankOf(c) === odd)];
    }),
    tests: dealtTests({
      deal: dealSpareMitten,
      fixed: [
        ['2S 2D 5H 5C 9S', '7S 7D 7H 7C KS', '3S 3D 3H 8C 8D', 'JS JD JC QD KD',
          '4S 4D JH QH KH', 'TS TD 8H TH 9H', 'AD AC KC 6D 6C', 'AS 3C 5D 4H QS'],
        ['5S 5D 8H 8C 3D', '9S 9D 9H 9C AC', '2C 2H 2D KC QC', '6S 6D 6H AS 2S',
          'QH QD 3C 4C 5C', 'KS KD 7S 7C JS', 'TH TC TD 4H 4S', 'AH JH 7H 5H 3H'],
      ],
      nRandom: 4, seed: 2609,
    }),
  },

  // --- Day 10 (Diff 4, 10 croupiers) ---
  {
    id: 'advent-quiet-couple',
    title: 'Quiet Couple',
    difficulty: 4,
    story: [
      'Two honeymooners have taken the small table in the bay window to watch the snow settle on the pines, politely declining to join the rowdier tables when crowds or second couples pull up chairs.',
      'Five-card hands are dealt. When a hand contains strictly one pair (no trips, quads, full house or second pair), pay out just the two paired cards; drop every other hand.',
    ],
    brief: 'Five-card hands. When a hand holds strictly one pair (two cards of one rank and three other distinct ranks), pay out just those two paired cards. Drop two pair, trips, full houses, quads and pair-free hands.',
    handSize: 5,
    floor: floorOf(hexRange(5), D10),
    fixed: D10,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.flatMap((h) => {
      const rc = rankCounts(h);
      if ([...rc.values()].sort().join(',') !== '1,1,1,2') return [];
      const r = [...rc.entries()].find(([, n]) => n === 2)[0];
      return [h.filter((c) => rankOf(c) === r)];
    }),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['7S 7D 2H 5C 9S', '7S 7D 5H 5C 9S', '7S 7D 7H 5C 9S', '7S 7D 7H 5C 5S',
          '7S 7D 7H 7C 9S', '2S 4D 6H 8C TS', 'AS AD KH QC JS', '2C 2H 3D 4S 5C'],
        ['KS KD 3H 8C 9S', 'QH QD 4C 6S TD', '3S 3D 9H 9C AS', '5S 5D 5H 2C 8D',
          'AC AH 2S 7D JC', '4H 6C 8D TS QH'],
      ],
      nRandom: 4, seed: 2610,
    }),
  },

  // --- Day 11 (Diff 5, 10 croupiers) ---
  {
    id: 'advent-fresh-powder',
    title: 'Fresh Powder',
    difficulty: 5,
    story: [
      'Every morning the ski instructor tests the snowpack outside the verandah with a brass probe: if the upper crust isn\'t firmer than everything underneath it, nobody goes near the ridge.',
      'Four-card hands are dealt. Pay out every hand whose top two cards each strictly beat both of its bottom two cards (aces count high; any tie between the halves loses).',
    ],
    brief: 'Four-card hands. Pay out every hand in which both of the top two cards are strictly higher than both of the bottom two cards (aces high; ties between halves do not pay).',
    handSize: 4,
    floor: floorOf(hexRange(4), D11),
    fixed: D11,
    croupiers: ALL_PALETTE,
    pays: (h) => Math.min(hv(h[0]), hv(h[1])) > Math.max(hv(h[2]), hv(h[3])),
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [
        ['KS 9H 8D 2C', '9H KS 2C 8D', 'AS AH KD QC', 'KS 8H 8D 2C',
          'KS 7H 8D 2C', '8D 2C KS 9H', '5S 6D 4H 3C', 'TS TD 9H 9C'],
        ['AD JC TH 9S', 'QH TC 9D 2S', '7S 8D 8C 3H', '2S 9D 5C 4H',
          'KC QD JH TS', '6H 6D 5S 5C', '4C 3D 2H AS'],
      ],
      nRandom: 4, seed: 2611,
    }),
  },

  // --- Day 12 (Diff 5, 11 croupiers) ---
  {
    id: 'advent-goldilocks',
    title: 'Middle Bough',
    difficulty: 5,
    story: [
      'The lobby fir has arrived on a toboggan, and Lady Marjorie, Herr Lindqvist and the Brigadier spend an hour arguing over where to hang the star: not too high, not too low, and never when two branches sit at the same height.',
      'Three-card hands are dealt. Drop any hand with a pair or three of a kind; otherwise pay out the middle card by rank as a one-card hand (aces count high).',
    ],
    brief: 'Three-card hands. Drop any hand with a pair or three of a kind; from every hand of three distinct ranks, pay out the middle-ranked card (aces high).',
    handSize: 3,
    floor: floorOf(hexRange(4), D12),
    fixed: D12,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.filter((h) => largestSet(h) === 1).map((h) => {
      const s = [...h].sort((a, b) => hv(a) - hv(b));
      return [s[1]];
    }),
    tests: makeTests({
      handSize: 3, handsPerTest: 17,
      fixed: [
        ['2S 7D KH', 'KH 2S 7D', '7D KH 2S', 'AS 5C 9D', '5C AS 9D', '9D 5C AS',
          '7S 7D KH', '7S 7D 2C', '4H 4D 4S', '3C QD JS'],
        ['TS 2H 8D', '8D TS 2H', '2H 8D TS', 'KC AD 3S', '6H 6C 9D', '4S 9C 5H'],
      ],
      nRandom: 4, seed: 2612,
    }),
  },

  // --- Day 13 (Diff 5, 11 croupiers) ---
  {
    id: 'advent-dancing-partners',
    title: 'Dancing Partners',
    difficulty: 5,
    story: [
      'For Saint Lucia\'s evening the gramophone is wound up in the conservatory. Black evening coats pair off together (spades with clubs), and scarlet and crimson silks pair off together (hearts with diamonds).',
      'Single cards are dealt. For each card, pay out the card of the same rank in the other suit of the same colour: spades trade with clubs, and hearts trade with diamonds.',
    ],
    brief: 'Single cards. For each card, pay out the card of the same rank and the same colour\'s other suit (spades ↔ clubs, hearts ↔ diamonds).',
    handSize: 1,
    floor: floorOf(hexRange(5), D13),
    fixed: D13,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.map(([c]) => [rankOf(c) + MATE_SUIT[suitOf(c)]]),
    tests: makeTests({
      handSize: 1, handsPerTest: 12,
      fixed: [
        one('AS AC AH AD 7S 7C 7H 7D KS KC KH KD'),
        one('2D 5S 9H TC JD QS 3C 8H'),
      ],
      nRandom: 4, seed: 2613,
    }),
  },

  // --- Day 14 (Diff 5, 11 croupiers) ---
  {
    id: 'advent-opening-lead',
    title: 'Opening Lead',
    difficulty: 5,
    story: [
      'Brigadier Finch teaches whist after dinner with one peculiar house rule: the very first card turned over onto the baize sets trumps for the entire evening and stays in the Kitty.',
      'Single cards are dealt. The first card of the night sets the trump suit and is not paid; pay out every subsequent card of that suit.',
    ],
    brief: 'Single cards. The first card of the night is not paid, and sets tonight\'s suit; pay out every later card that matches the first card\'s suit.',
    handSize: 1,
    floor: floorOf(hexRange(4), D14),
    fixed: D14,
    croupiers: ALL_PALETTE,
    pays: (h, before) => before.length > 0 && suitOf(h[0]) === suitOf(before[0][0]),
    tests: makeTests({
      handSize: 1, handsPerTest: 20,
      fixed: [
        one('7H 2H 7S AH 3D KH 9C 4H QD TH'),
        one('AS 2D 3C 4H KS 9S TC JS AD QS'),
        one('3C 4C 5C 6D 7H 8S 9C'),
        one('KD 2S 5H 9C AS QH'),
      ],
      nRandom: 4, seed: 2614,
    }),
  },

  // --- Day 15 (Diff 6, 11 croupiers) ---
  {
    id: 'advent-odd-carollers',
    title: 'Odd Carollers',
    difficulty: 6,
    story: [
      'Groups of staff gather on the staircase landing to sing carols between shifts. Herr Lindqvist insists that harmony requires an odd number of voices so somebody always holds the middle part.',
      'Hands of one to five cards arrive at the table. Pay out every hand with an odd number of cards (one, three or five) and drop the two- and four-card hands.',
    ],
    brief: 'Hands of 1 to 5 cards. Pay out every hand that has an odd number of cards (1, 3 or 5 cards); drop hands of 2 or 4 cards.',
    handSize: [1, 5],
    floor: floorOf(hexRange(4), D15),
    fixed: D15,
    croupiers: ALL_PALETTE,
    pays: (h) => h.length % 2 === 1,
    tests: makeMixedTests({
      minSize: 1, maxSize: 5, handsPerTest: 12,
      fixed: [
        ['AS', '2S 3D', '4H 5C 6S', '7D 8C 9H TS', 'JD QC KH AD 2C',
          '3S', '4D 5H 6C', '7S 8D', '9C TH JS QD', 'KC AH 2D 3C 4S'],
        // all odd back to back, then all even back to back
        ['7H', '2S 5D 9C', 'AS KD QC JH TS', '4C 8D KH', '3S',
          '2H 9D', '4S 5C 6D 7H', 'AC AD', 'JS QD KC AH'],
        // alternating odd and even
        ['KS', '2C 3D', '4H 5S 6C', '7D 8H 9S TC', 'JD QC KH AS 2D', '3C 4D'],
      ],
      nRandom: 4, seed: 2615,
    }),
  },

  // --- Day 16 (Diff 6, 12 croupiers) ---
  {
    id: 'advent-silver-skate',
    title: 'Silver Skate',
    difficulty: 6,
    story: [
      'The hotel pond has frozen solid enough for heats of four skaters at a time. The winner gets a sprig of holly from Lady Marjorie, while the parlour cash desk pays out only the silver medallist, provided there was no dead heat.',
      'Four-card hands are dealt. Drop any hand containing a pair or better; from every hand of four distinct ranks, pay out the second-highest card (aces count high).',
    ],
    brief: 'Four-card hands. Drop any hand with repeated ranks; when all four ranks are distinct, pay out the second-highest card as a one-card hand (aces high).',
    handSize: 4,
    floor: floorOf(hexRange(5), D16),
    fixed: D16,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.filter((h) => largestSet(h) === 1).map((h) => {
      const s = [...h].sort((a, b) => hv(b) - hv(a));
      return [s[1]];
    }),
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [
        ['AS KS 9H 2C', '9H 2C AS KS', 'AS 2C KS 9H', '2C KS 9H AS',
          '7S 7D KH QC', 'AS AD KH QC', '4S 9D JC 2H', 'KC QD JH TS'],
        ['3S 8D 5H TC', 'QH 4C KD 7S', '6D 6H 9S AC', '2S 3D 4C 5H', 'JS AD 9C TH'],
      ],
      nRandom: 4, seed: 2616,
    }),
  },

  // --- Day 17 (Diff 6, 13 croupiers) ---
  {
    id: 'advent-pine-boughs',
    title: 'Pine Boughs',
    difficulty: 6,
    story: [
      'The groundskeeper brings armfuls of spruce, fir, holly and mistletoe in from the woods, tying a bundle for the mantelpiece only when at least three sprigs match.',
      'Five-card hands are dealt. Whenever a hand contains three or more cards of the same suit, pay out just the cards of that suit as one hand; otherwise pay nothing.',
    ],
    brief: 'Five-card hands. If three, four or all five cards share a suit, pay out just the cards of that suit as one hand (in any order). Drop hands where every suit appears at most twice.',
    handSize: 5,
    floor: floorOf(hexRange(5), D17),
    fixed: D17,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.flatMap((h) => {
      for (const s of ['S', 'D', 'C', 'H']) {
        const p = h.filter((c) => suitOf(c) === s);
        if (p.length >= 3) return [p];
      }
      return [];
    }),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['2S 5S 9S JC KS', '2H 5H 9H JH KH', '2D 5D 9D 3C 4S', '3H 4H 5H 6H 9S',
          '2C 5C 9D TD KS', 'AS AD AC AH KS', '7C 8C QC KD AH', '4S 8S JD QD KH'],
        ['AS KS QS 2H 3D', '2C 4C 6C 8C TD', '3D 7D JD KC 9S', '5H 9H 2S 6S TC',
          'AH KH QH JH TH', '2S 3S 4D 5D 6C'],
      ],
      nRandom: 4, seed: 2617,
    }),
  },

  // --- Day 18 (Diff 6, 13 croupiers) ---
  {
    id: 'advent-ledger-columns',
    title: 'Ledger Columns',
    difficulty: 6,
    story: [
      'Clara reconciles the hotel\'s December chits: bar tabs on black club cards, sleigh vouchers on red diamond cards, both filed strictly from ace up to king despite what the printer\'s deck thinks.',
      'Five-card hands made of clubs and diamonds are dealt. Pay out each hand with all its clubs first, ascending from A to K, followed by all its diamonds, also ascending from A to K.',
    ],
    brief: 'Five-card hands of clubs and diamonds only. Pay each hand ordered with all clubs first (ascending A to K) on top of all diamonds (ascending A to K).',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -9, 11), D18),
    fixed: D18,
    croupiers: ALL_PALETTE,
    ordered: true,
    expected: (inputs) => inputs.map((h) => [
      ...h.filter((c) => suitOf(c) === 'C').sort((a, b) => rankValue(a) - rankValue(b)),
      ...h.filter((c) => suitOf(c) === 'D').sort((a, b) => rankValue(a) - rankValue(b)),
    ]),
    tests: dealtTests({
      deal: dealClubsDiamonds,
      fixed: [
        ['KC 2C KD AD 5C', 'AC KC QC JC TC', 'AD KD QD JD TD', '3D AC 9D 2C JD', '7D KC 4D AC QD'],
        ['JC 3C 8C AD KD', 'TD 2D 6D KC 4C', 'QC AC 9D 5D 2D', '8D 3C KD TC AD'],
      ],
      nRandom: 4, seed: 2618,
    }),
  },

  // --- Day 19 (Diff 7, 13 croupiers) ---
  {
    id: 'advent-snow-angel',
    title: 'Paper Snowflake',
    difficulty: 7,
    story: [
      'In the reading room Herr Lindqvist folds squares of tissue paper and snips symmetrical snowflakes for the windows; if the left and right wings fail to mirror one another, the whole sheet goes into the kindling box.',
      'Five-card hands are dealt. Pay out every hand whose ranks read the same forwards and backwards: the 1st card matches the 5th in rank, and the 2nd matches the 4th.',
    ],
    brief: 'Five-card hands. Pay out every hand whose ranks form a palindrome (1st rank equals 5th rank, and 2nd rank equals 4th rank; the middle card may be any rank).',
    handSize: 5,
    floor: floorOf(hexRange(5), D19),
    fixed: D19,
    croupiers: ALL_PALETTE,
    pays: (h) => rankOf(h[0]) === rankOf(h[4]) && rankOf(h[1]) === rankOf(h[3]),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['7S 3D 9C 3H 7H', '7S 3D 9C 7H 3H', 'AS AD AC AH KS', '2S AD AC AH AS',
          '5S 5D 5C 5H 2C', 'KS QD JC QH KH', '2S 8H 8C 8D 2C', '9S 9D 4C 3H 3S'],
        // palindromes back to back, then near-misses back to back
        ['2S 4D 9C 4H 2H', '5S 6D 7C 6H 5H', '8S 9D TC 9H 8H', 'AS AD KC AH AC',
          'KS KD KC KH AS', '7S 4D 9C 5H 7H', '3S 6D 9C 6H 4H', '2C 3C 4C 5C 6C'],
      ],
      nRandom: 4, seed: 2619,
    }),
  },

  // --- Day 20 (Diff 7, 15 croupiers) ---
  {
    id: 'advent-stained-glass',
    title: 'Four Lanterns',
    difficulty: 7,
    story: [
      'Along the colonnade the porter lights sets of four coloured storm panes: emerald, ruby, amber and cobalt. A bracket is lit only when all four panes are different.',
      'Four-card hands are dealt. Pay out every rainbow hand: a hand containing one spade, one diamond, one club and one heart.',
    ],
    brief: 'Four-card hands. Pay out every hand that holds one card of each of the four suits (spades, diamonds, clubs and hearts).',
    handSize: 4,
    floor: floorOf(hexRect(-3, 2, -9, 11), D20),
    fixed: D20,
    croupiers: ALL_PALETTE,
    pays: (h) => new Set(h.map(suitOf)).size === 4,
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [
        ['AS 2D 3C 4H', 'KH QC JD TS', '7S 7D 7C 7H', '2S 3S 4D 5C',
          '2H 3H 4D 5D', 'AS KS QS JS', '9C 4H 2S KD', '5D 5C 8C 9H'],
        ['3S 6D 9C QH', 'AC KD JH 2S', '4H 8C TD AS', '2S 2D 3S 3D',
          '7H 8H 9H TC', 'KS QD JC 9C'],
      ],
      nRandom: 4, seed: 2620,
    }),
  },

  // --- Day 21 (Diff 7, 15 croupiers) ---
  {
    id: 'advent-candy-cane',
    title: 'Candy Cane',
    difficulty: 7,
    story: [
      'The confectioner in the kitchen pulls stripes of red berry sugar and dark liquorice taffy for the tree, rejecting any stick that starts on the wrong stripe or lets two stripes run together.',
      'Four-card hands are dealt. Pay out every hand whose colours strictly alternate red, black, red, black from the top card down (black-red-black-red does not pay).',
    ],
    brief: 'Four-card hands. Pay out every hand whose four cards are red, black, red, black in order from top to bottom (1st and 3rd red; 2nd and 4th black).',
    handSize: 4,
    floor: floorOf(hexRange(5), D21),
    fixed: D21,
    croupiers: ALL_PALETTE,
    pays: (h) => isRed(h[0]) && !isRed(h[1]) && isRed(h[2]) && !isRed(h[3]),
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [
        ['2H 3S 5D 9C', 'AH KC QD JS', '2S 3H 5C 9D', '2H 3H 5S 9C',
          '2H 3S 5C 9D', '7D 8S 9D TC', '4H 5C 6H 7D', 'KD QS JH AC'],
        ['3D 4C 8H JS', '9H TS JD KC', '2C 3D 4S 5H', '6H 7D 8S 9C',
          'AD AS AH AC', 'QH 2C TD 9S'],
      ],
      nRandom: 4, seed: 2621,
    }),
  },

  // --- Day 22 (Diff 7, 15 croupiers) ---
  {
    id: 'advent-royal-waltz',
    title: 'Royal Waltz',
    difficulty: 7,
    story: [
      'In the ballroom the portraits are dusted for the winter ball. Whenever a king and queen of the same house appear in the same deal, the master of ceremonies announces them together, even if two royal couples arrive in one carriage.',
      'Five-card hands are dealt. For every suit in which the hand holds both the king and the queen, pay out that suited king-and-queen pair as a two-card hand (a hand with two suited marriages pays both pairs).',
    ],
    brief: 'Five-card hands. Whenever a hand contains both the K and Q of the same suit, pay out that [K, Q] pair as a two-card hand (card order within the pair does not matter; if a hand has two such pairs, pay both).',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -11, 9), D22),
    fixed: D22,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.flatMap((h) => {
      const out = [];
      for (const s of ['S', 'D', 'C', 'H']) {
        if (h.includes('K' + s) && h.includes('Q' + s)) out.push(['K' + s, 'Q' + s]);
      }
      return out;
    }),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['KS QS 2D 5C 9H', 'KS QD 2D 5C 9H', 'KS QS KD QD 9H', 'KH QH AH JH TH',
          'KC 2C QC 8D AS', 'KS KD KC KH QS', 'QS QD QC QH KD', '2S 4D 6C 8H TS'],
        ['KD QD KC QC 2S', 'QH KH 3H 7S 9C', 'KS QH KD QC JS', 'AC KC QC JC TC',
          'AS AD AH KH QH', '9S TD JC QD KS'],
      ],
      nRandom: 4, seed: 2622,
    }),
  },

  // --- Day 23 (Diff 8, 15 croupiers) ---
  {
    id: 'advent-missing-rung',
    title: 'Missing Rung',
    difficulty: 8,
    story: [
      'To hang the mistletoe from the chandelier, the bellboys haul down the library ladder and discover that wherever four rungs almost make a five-rung span, one interior rung has been knocked out, and the ironmonger only forged spares in spades.',
      'Four-card hands are dealt. When a hand is an inside straight (four cards of a five-card straight missing its single interior rank, not an already-consecutive four-card straight), pay that missing rank in spades as a one-card hand.',
    ],
    brief: 'Four-card hands. When adding one interior rank (2 to K) completes a five-card straight (so the four cards are not already consecutive and have no pair), pay out that missing rank in spades (e.g. 4-5-7-8 pays 6♠; A-2-4-5 pays 3♠; 10-J-K-A pays Q♠).',
    handSize: 4,
    floor: floorOf(hexRange(5), D23),
    fixed: D23,
    croupiers: ALL_PALETTE,
    expected: (inputs) => inputs.flatMap((h) => {
      if (isStraight(h) || largestSet(h) > 1) return [];
      for (const r of ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K']) {
        if (!h.some((c) => rankOf(c) === r) && isStraight([...h, r + 'S'])) return [[r + 'S']];
      }
      return [];
    }),
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [
        ['4H 5C 7D 8S', 'AS 2D 4C 5H', 'TS JD KC AH', '4H 5C 6D 7S',
          '4H 4C 6D 7S', '2H 5C 8D JS', 'AS 3D 4C 5H', '9S JD QC KH'],
        // back-to-back inside straights at both ends of the deck
        ['2C 3D 5H 6S', '9H TC QD KS', 'AH 2S 3C 5D', 'TC JH QD AS',
          '3S 4D 5C 6H', '7S 8D TC JH', 'KS AD 2C 3H'],
      ],
      nRandom: 4, seed: 2623,
    }),
  },

  // --- Day 24 (Diff 8, 15 croupiers) ---
  {
    id: 'advent-storm-lantern',
    title: 'Storm Lantern',
    difficulty: 8,
    story: [
      'On Christmas Eve the night watchman walks the snowbound drive swinging a brass storm lantern for the midnight sleigh. Each ace he passes clicks the shutter from dark to lit or from lit back to dark; it starts the night dark.',
      'Single cards are dealt. Aces toggle the lantern on and off and are never paid themselves; pay out every non-ace card dealt while the lantern is on.',
    ],
    brief: 'Single cards. The lantern starts off; each ace flips it between on and off, and aces themselves are never paid. Pay out every non-ace card dealt while the lantern is on.',
    handSize: 1,
    floor: floorOf(hexRange(4), D24),
    fixed: D24,
    croupiers: ALL_PALETTE,
    pays: (h, before) => {
      if (rankOf(h[0]) === 'A') return false;
      return before.filter((b) => rankOf(b[0]) === 'A').length % 2 === 1;
    },
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [
        one('2S AS 5H 9C AD 7S KH AC 3D 4H AH KS'),
        one('AS AD AC AH 7H AS 8D'),
        one('3C 5D 7H 9S JC KD'),
        one('AC 2S 3D 4H AS 5C AD 6S 7H AH 8C'),
      ],
      nRandom: 4, seed: 2624,
    }),
  },

  // --- Day 25 (Diff 9, 14 croupiers) ---
  {
    id: 'advent-christmas-post',
    title: 'Christmas Post',
    difficulty: 9,
    letters: true,
    sealed: true,
    story: [
      'Christmas morning breaks clear and blue over the ridge, and the snowplough reaches the gate with the postbag at last. Beneath the lobby fir lies a green-ribboned packet addressed to the parlour, holding four-card hands written in the hotel\'s two-letter cipher.',
      'In each four-card hand, the top card is the key and the remaining three cards are letter cards. When the key is red, pay the second and third letter cards in order; when the key is black, pay the second letter card on top of the first. Pay the two-card hands in the order the deals arrive.',
    ],
    brief: 'Four-card hands: a top key card followed by three letter cards. If the key is red, pay [3rd card, 4th card]; if the key is black, pay [3rd card, 2nd card]. Both card order and payout order matter.',
    handSize: 4,
    floor: floorOf(hexRange(5), D25),
    fixed: D25,
    croupiers: ALL_PALETTE,
    ordered: true,
    inOrder: true,
    expected: (inputs) => inputs.map(([k, a, b, d]) => (isRed(k) ? [b, d] : [b, a])),
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [
        // Test 1 (unsealed example): spells NOEL
        ['4H 9C AD 2D', '7S QC 5H KD'],
        // Test 2 (sealed Christmas message)
        ['2H JC 8H AC', '5S 3D 3S TC', 'KD 4S QS 3C', '7C 5D 8C JD',
          'TD QC 9H 6S', '9S KH 7D 2D', 'JH KC AH 6D'],
      ],
      nRandom: 4, seed: 2625,
    }),
  },
];

// BEGIN PAR
const PAR = {
  'advent-weathervane': { croupiers: 5, rounds: 60 },
  'advent-first-frost': { croupiers: 5, rounds: 190 },
  'advent-coat-check': { croupiers: 5, rounds: 139 },
  'advent-tangled-ribbon': { croupiers: 5, rounds: 73 },
  'advent-cracker-swap': { croupiers: 6, rounds: 89 },
  'advent-chiming-twelve': { croupiers: 6, rounds: 584 },
  'advent-two-courses': { croupiers: 7, rounds: 67 },
  'advent-wish-list': { croupiers: 7, rounds: 53 },
  'advent-spare-mitten': { croupiers: 8, rounds: 88 },
  'advent-quiet-couple': { croupiers: 10, rounds: 138 },
  'advent-fresh-powder': { croupiers: 10, rounds: 103 },
  'advent-goldilocks': { croupiers: 11, rounds: 137 },
  'advent-dancing-partners': { croupiers: 11, rounds: 3588 },
  'advent-opening-lead': { croupiers: 11, rounds: 559 },
  'advent-odd-carollers': { croupiers: 11, rounds: 224 },
  'advent-silver-skate': { croupiers: 12, rounds: 113 },
  'advent-pine-boughs': { croupiers: 13, rounds: 453 },
  'advent-ledger-columns': { croupiers: 13, rounds: 118 },
  'advent-snow-angel': { croupiers: 13, rounds: 415 },
  'advent-stained-glass': { croupiers: 15, rounds: 252 },
  'advent-candy-cane': { croupiers: 15, rounds: 280 },
  'advent-royal-waltz': { croupiers: 15, rounds: 417 },
  'advent-missing-rung': { croupiers: 15, rounds: 291 },
  'advent-storm-lantern': { croupiers: 15, rounds: 1040 },
  'advent-christmas-post': { croupiers: 14, rounds: 103 },
};
// END PAR
finishAdvent(LEVELS, PAR);

export { LEVELS };
