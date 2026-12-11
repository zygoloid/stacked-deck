// Chapter 2 (diamonds): Stacking the Deck. War, from a single card against
// a shoe to a rigged game on the pieces of a hand, and Flush, brought in
// after War. See docs/campaign.md for the plan.
import {
  hexRange, hexRect, makeTests, makeMixedTests, dealtTests, floorOf, source, desk, E, SE, NE,
  hv, isRed, one, suitRun, countOf, paletteThrough, finishChapter,
} from './shared.js';
import { RANKS, rankOf, isFlush, shuffled } from '../cards.js';

const seat = (at, out, n) => ({ ...source(at, out), seat: n });
const labelled = (at, n) => ({ ...desk(at), desk: n });
const between = (h) => Math.min(hv(h[0]), hv(h[2])) < hv(h[1]) && hv(h[1]) < Math.max(hv(h[0]), hv(h[2]));

// Natural (blackjack): an ace with a ten-card; deals with about a third
// blackjacks and many near misses.
const TENS = 'TJQK';
const natural = (h) => h.some((c) => rankOf(c) === 'A') && h.some((c) => TENS.includes(rankOf(c)));
const drawCard = (rand, ranks = RANKS.join('')) => ranks[Math.floor(rand() * ranks.length)] + 'SDCH'[Math.floor(rand() * 4)];
const NATURAL_SHAPES = [['A', TENS], ['A', TENS], ['A', TENS], ['A', '23456789'], ['A', '9'], ['A', 'A'],
  [TENS, TENS], [TENS, '6789'], [RANKS.join(''), RANKS.join('')]];
function blackjackDeals(rand, nTests, per) {
  return Array.from({ length: nTests }, () => Array.from({ length: per }, () => {
    const shape = NATURAL_SHAPES[Math.floor(rand() * NATURAL_SHAPES.length)];
    let h;
    do h = shuffled(shape.map((ranks) => drawCard(rand, ranks)), rand); while (h[0] === h[1]);
    return h;
  }));
}

// Crossed Wires: every hand at the desk opposite its player.
const crossed = (inputs) => inputs.flatMap((h, i) => (h ? [{ desk: 2 - (i % 3), hand: h }] : []));

// Pecking Order: three-card hands, each from a single suit (three hands of
// each suit a test, from one deck).
function suitedDeals(rand, n) {
  return Array.from({ length: n }, () => {
    const hands = [];
    for (const s of 'SHDC') {
      const cards = shuffled(RANKS.map((r) => r + s), rand);
      for (let i = 0; i < 3; i++) hands.push(cards.slice(3 * i, 3 * i + 3));
    }
    return shuffled(hands, rand);
  });
}

const F1 = [source([-2, 0], E), desk([0, 0])];
const F2 = [source([-2, 0], E), desk([0, -1])];
const F3 = [seat([-2, 0], E, 0), seat([-1, -1], SE, 1), desk([0, 0])];
const F4 = [source([-2, 0], E), desk([2, 0])];
const F5 = [source([-3, 0], E), desk([1, 0])];
const F6 = [source([-2, 0], E), desk([2, 0])];
const F7 = [source([-4, 0], E), desk([-1, 1])];
const F8 = [source([-2, 0], E), desk([0, 1])];
const F9 = [
  seat([-2, -2], E, 0), seat([-3, 0], E, 1), seat([-4, 2], E, 2),
  labelled([3, -2], 0), labelled([2, 0], 1), labelled([1, 2], 2),
];
const F10 = [source([-2, 0], E), desk([2, 0])];
const F11 = [source([-2, 0], E), desk([2, -1])];
const F12 = [source([-4, 0], E), desk([4, 0])];
const F13 = [source([-4, 0], E), desk([1, 0])];

export const LEVELS = [
  {
    id: 'high-card',
    title: 'High Card',
    difficulty: 2,
    story: [
      'With the first week\'s takings safely banked, a spanner has come out before dawn to take the bolts out of the furniture, and the violet-ribbon card on the tray announces that the Owner is pleased: from tonight on, unless a note says otherwise, the floor may move the players and the cash desks wherever they suit the room.',
      'A new croupier joins too: she plays War. Your card against the dealer\'s card, high card wins, aces high, and ties go to the house. Both cards come out of her ports, so you choose where the winner and loser go.',
      'Single cards for her first night. The dealer always plays a 9.',
    ],
    brief: 'Pay out every card that beats a 9 (aces high; a tie doesn\'t beat it).',
    // Movable desks debut here: start with the player one hex west and the
    // desk one hex east while keeping F1 unchanged so earlier solutions stay valid.
    startCells: [source([-3, 0], E), desk([1, 0])],
    // A note (a one-step tutorial, src/ui/coach.js): movable players and desks.
    tutorial: [
      { say: 'Players and chip desks are no longer bolted down (unless you see bolts in their corners): you can drag them around the floor, and select a player to turn it.', until: 'next' },
    ],
    handSize: 1,
    floor: floorOf(hexRange(2, [-1, 0]), F1),
    fixed: F1,
    croupiers: paletteThrough('war'),
    pays: (h) => hv(h[0]) > 9,
    tests: makeTests({
      handSize: 1, handsPerTest: 13,
      fixed: [suitRun('H'), one('9S 9D TS AS 2S')],
      nRandom: 3, seed: 151,
    }),
  },
  {
    id: 'small-stakes',
    title: 'Small Stakes',
    difficulty: 3,
    story: [
      'Old Thursday\'s pension has run thin before the end of the month again, though he never misses a night at Table 4 and waves away any drink on the house. That evening a violet-ribbon note brings Table 4\'s low-card game onto the main floor: any card from the ace to the 4 wins.',
      'At Thursday\'s corner of the room the ace counts low. Your new War croupier, as ever, counts it high.',
    ],
    brief: 'Pay out every ace, 2, 3 and 4.',
    handSize: 1,
    floor: floorOf(hexRange(2, [-1, 0]), F2),
    fixed: F2,
    croupiers: paletteThrough('war'),
    pays: (h) => 'A234'.includes(rankOf(h[0])),
    tests: makeTests({
      handSize: 1, handsPerTest: 20,
      fixed: [suitRun('C'), one('AH KH QH 2D 5D 4S 3S 6S 5H AS')],
      nRandom: 3, seed: 152,
    }),
  },
  {
    id: 'face-off',
    title: 'Face Off',
    difficulty: 4,
    story: [
      'The Marchetti twins have given up sharing a pot and decided to settle thirty years of grievances directly across the felt. Each lays down one card a deal, and the house pays the higher card, on its own. Aces high.',
      'If the two cards are the same rank, nobody wins and nothing is paid. Both twins take a tie personally.',
    ],
    brief: 'Two players, one card each a deal. Pay out the higher of the two cards (aces high), on its own; a tie pays nothing.',
    handSize: 1,
    floor: floorOf(hexRange(2), F3),
    fixed: F3,
    croupiers: paletteThrough('war'),
    expected: (inputs) => {
      const out = [];
      for (let i = 0; i + 1 < inputs.length; i += 2) {
        const [a] = inputs[i], [b] = inputs[i + 1];
        if (hv(a) !== hv(b)) out.push([hv(a) > hv(b) ? a : b]);
      }
      return out;
    },
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [one('KS 2D 2S KD 7H 7C AS KH KC AD 9S 9H TD 3C'), one('5S 5H 5D 5C QS JS JD QD')],
      nRandom: 3, seed: 153,
    }),
  },
  {
    id: 'red-flush',
    title: 'Red Flush',
    difficulty: 3,
    story: [
      'Enzo Vellani sends word across the river at noon offering to buy out the Owner upstairs, and arrives at opening with two overcoats behind him for his answer. You hand over a violet-ribbon card declining the sale and offering his favourite game instead: three-card hands, paying any hand that is all hearts or all diamonds.',
      'Your new croupier checks for a flush: every card in the hand must be the same suit. "A heart and two diamonds is not a flush," you remind Enzo. He smiles like a man pleased to be told no properly.',
    ],
    brief: 'Three-card hands. Pay out every flush in hearts or diamonds.',
    // A note (a one-step tutorial, src/ui/coach.js): its first bonus floor.
    tutorial: [
      { say: 'Clearing some floors also opens floors in the Bonus deck, off the books.', until: 'next' },
    ],
    handSize: 3,
    floor: floorOf(hexRange(4), F4),
    fixed: F4,
    croupiers: paletteThrough('flush'),
    pays: (h) => isFlush(h) && isRed(h[0]),
    tests: makeTests({
      handSize: 3, handsPerTest: 10,
      fixed: [['2H 7H KH', '3D 9D QD', '4S 8S JS', '5C TC AC', 'AH 2D 3H', 'KD QD JH', '6H 6D 6S', 'AD KD 2D', '9S 9H 4C', 'TH JH QH']],
      nRandom: 4, seed: 110,
    }),
  },
  {
    id: 'small-change',
    title: 'Small Change',
    difficulty: 2,
    story: [
      'Impressed that the unseen Owner turned down Uncle Enzo\'s cheque, Sal Vellani has started collecting the house\'s calling card as a souvenir. Tonight, for every king played, the house hands over an ace of spades from its own stock and keeps the king.',
      'Queens, aces and everything else are just pasteboard tonight, and pay nothing.',
    ],
    brief: 'Single cards. For every king played, pay out the ace of spades (a house card). Nothing else is paid.',
    handSize: 1,
    floor: floorOf(hexRect(-2, 2, -7, 4), F5),
    fixed: F5,
    croupiers: paletteThrough('flush'),
    expected: (inputs) => inputs.filter(([c]) => rankOf(c) === 'K').map(() => ['AS']),
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [one('KS QS AS KD 2C KH JD AH KC'), one('KH KD KC KS'), one('QS AD JC 2H')],
      nRandom: 4, seed: 161,
    }),
  },
  {
    id: 'high-suit',
    title: 'High Suit',
    difficulty: 4,
    story: [
      'Enzo Vellani comes back without the overcoats, more curious now about how your floor runs without a single argument at the tables. Two-card hands: when both cards share a suit, the house pays the higher of the two on its own and keeps the other. Aces high.',
      'A hand of two suits pays nothing at all. Enzo calls that discipline.',
    ],
    brief: 'Two-card hands. For every hand whose two cards are the same suit, pay out its higher card (aces high), on its own.',
    handSize: 2,
    floor: floorOf(hexRange(2), F6),
    fixed: F6,
    croupiers: paletteThrough('flush'),
    expected: (inputs) => inputs.filter((h) => isFlush(h)).map((h) => [hv(h[0]) > hv(h[1]) ? h[0] : h[1]]),
    tests: makeTests({
      handSize: 2, handsPerTest: 20,
      fixed: [['KS 2S', '2S KS', 'AH KH', 'KH AH', '7D 8D', '8D 7D', '7C 7D', 'AS KD', 'JC TC', 'QH QD']],
      nRandom: 3, seed: 154,
    }),
  },
  {
    id: 'natural',
    title: 'Natural',
    difficulty: 4,
    story: [
      'Sal has been down the coast to look at an automated casino and come home talking about nothing but blackjack. The note under the tray briskly refuses to count to twenty-one at the tables, while granting the one hand Sal actually cares about: a two-card hand holding an ace with a 10, jack, queen or king.',
      'Two aces are a pair of aces, not a natural, and pay nothing. Sal says the coast casino also had complimentary prawn cocktails, and he is torn.',
    ],
    brief: 'Two-card hands. Pay out every blackjack: an ace with a 10, J, Q or K (two aces don\'t count).',
    handSize: 2,
    floor: floorOf(hexRect(-2, 2, -9, 5), F7),
    fixed: F7,
    croupiers: paletteThrough('flush'),
    pays: natural,
    tests: dealtTests({
      deal: (rand, n) => blackjackDeals(rand, n, 20),
      fixed: [
        ['AS TD', 'JC AH', 'AD QS', 'KH AC', 'AS AD', 'AH 9C', '2D AS', 'KS QD', 'TC TH', 'KD 9S', 'AC 5H', '7S 8D',
          'JH JS', 'QC AD'],
        // winners back to back, then losers that fail in different ways
        ['TS AS', 'AH TH', 'AC KC', 'QD AD', 'JS AH', 'AH AC', 'KD QH', 'AS 9D', '3C 4H', 'AD 2S', 'JD TC'],
      ],
      nRandom: 4, seed: 202,
    }),
  },
  {
    id: 'low-kicker',
    title: 'Low Kicker',
    difficulty: 4,
    story: [
      'Not to let the Vellanis monopolize the house\'s ear, the Kesslers bring a two-card coal-yard side bet. When the top card beats a 7 and the bottom card does not, the house pays the bottom card on its own; the top card goes on the carpet.',
      'Aces high, and a 7 does not beat a 7.',
    ],
    brief: 'Two-card hands. When the top card beats a 7 and the bottom card doesn\'t (aces high), pay out the bottom card on its own.',
    handSize: 2,
    floor: floorOf(hexRange(2, [-1, 0]), F8),
    fixed: F8,
    croupiers: paletteThrough('flush'),
    expected: (inputs) => inputs.filter(([t, b]) => hv(t) > 7 && hv(b) <= 7).map(([, b]) => [b]),
    tests: makeTests({
      handSize: 2, handsPerTest: 20,
      fixed: [['8S 7D', '7D 8S', '7S 7D', 'AS 2D', '2D AS', 'KH QH', '3C 4C', '8H 8C', 'TD 7C', '9C AD', 'AC 7H']],
      nRandom: 3, seed: 155,
    }),
  },
  {
    id: 'crossed-wires',
    title: 'Crossed Wires',
    difficulty: 4,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'Neither syndicate quite trusts that the floor isn\'t skimming for the other, so overnight three tables are bolted down one wall and three cash desks down the opposite wall, with a fresh Owner\'s note on the tray: every player is paid at the desk diametrically opposite their seat, so every payout crosses the room in plain view.',
      'Player A, at the top, is paid at desk Z, at the bottom; player B, in the middle, at desk Y; player C, at the bottom, at desk X. The Marchetti twins have brought a cousin, and all three are already arguing about the sightlines.',
    ],
    brief: 'Three players, hands of 1 to 3 cards. Pay out every hand at the desk diametrically opposite its player: A\'s at Z, B\'s at Y, C\'s at X.',
    handSize: [1, 3],
    floor: floorOf(hexRect(-4, 4, -6, 5), F9),
    fixed: F9,
    croupiers: paletteThrough('flush'),
    expected: crossed,
    tests: makeMixedTests({
      minSize: 1, maxSize: 3, handsPerTest: 15,
      fixed: [
        ['AS', '2S', '3S', 'AH 2H', 'KH QH', 'JH TH', '4D 5D 6D', '7C', '8C 9C'],
        // the same hand from every player
        ['KS QS', 'KS QS', 'KS QS', '2D', '2D', '2D'],
        ['7H 8H 9H', 'JS', '5C 4C'],
      ],
      nRandom: 4, seed: 180,
    }),
  },
  {
    id: 'top-dog',
    title: 'Top Dog',
    difficulty: 5,
    story: [
      'Even the doormen hired to keep syndicate muscle on the pavement have caught the house habit, inventing a two-card game on their break: a hand wins if its top card beats its bottom card. Aces high, and a tie is a loss, as always.',
      'Pay out the whole hand, both cards. The head doorman is very particular about that.',
    ],
    brief: 'Two-card hands. Pay out every hand whose top card beats its bottom card.',
    handSize: 2,
    floor: floorOf(hexRange(2, [1, 0]), F10),
    fixed: F10,
    croupiers: paletteThrough('flush'),
    pays: (h) => hv(h[0]) > hv(h[1]),
    tests: makeTests({
      handSize: 2, handsPerTest: 10,
      fixed: [['KS 2D', '2D KS', '7S 7H', 'AS KD', 'KD AS', '3C 2C', 'AH 2S', '2S AH', 'TD 9D', 'JC QC']],
      nRandom: 4, seed: 114,
    }),
  },
  {
    id: 'pecking-order',
    title: 'Pecking Order',
    difficulty: 6,
    story: [
      'The doormen\'s break game now has rules of seniority: three-card suited hands, each paid back in exact rank order with the highest card on top, then the middle one, then the lowest. Aces high, and the doormen check every card.',
      'At nine o\'clock Dmitri pauses behind them, watches three hands come back sorted without a word spoken on the floor, and makes a neat tick in the margin of his ledger. Your hand rests briefly against your inside coat pocket, where a worn pack from this room\'s first life still sits in the exact order it was pressed into your hands on a rainy upriver dock thirty winters ago, with strict instructions never to shuffle it.',
    ],
    brief: 'Three-card hands, each all one suit. Pay out every hand with its cards in order, highest on top (aces high; card order checked).',
    handSize: 3,
    floor: floorOf(hexRange(3), F11),
    fixed: F11,
    croupiers: paletteThrough('flush'),
    ordered: true,
    expected: (inputs) => inputs.map((h) => [...h].sort((a, b) => hv(b) - hv(a))),
    tests: dealtTests({
      deal: suitedDeals,
      fixed: [['AS KS QS', 'QS KS AS', 'KH AH QH', '2D 3D 4D', '4D 2D 3D', '3C 4C 2C', 'TH 2H 7H', '7H TH 2H', '2S 7S TS', 'JC AC 5C']],
      nRandom: 4, seed: 156,
    }),
  },
  {
    id: 'royal-flush',
    title: 'Royal Flush',
    difficulty: 7,
    story: [
      'Over a late espresso, Enzo Vellani admits he has waited forty years to see a royal flush dealt at an honest table: ten, jack, queen, king and ace, all one suit. Neither the ace-to-five straight flush nor nine-to-king is royal.',
      'From Table 4, Old Thursday remarks quietly that forty years is not so long to wait for a clean house. The two old men look at each other for a moment before turning back to their cards.',
    ],
    brief: 'Five-card hands. Pay out every royal flush: 10, J, Q, K and A of one suit.',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -7, 7), F12, [[0, -1], [-1, 1], [2, 1]]),
    fixed: F12,
    croupiers: paletteThrough('flush'),
    pays: (h) => isFlush(h) && 'TJQKA'.split('').every((r) => countOf(h, r) === 1),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['TS JS QS KS AS', 'AH 2H 3H 4H 5H', '9D TD JD QD KD', 'TC JC QC KC AD', 'AC KC QC JC TC',
          '4S 5S 6S 7S 8S', '2D 7D 9D JD KD', 'KH AH QH TH JH', 'TH JD QC KS AH', 'AS KS QS JS 9S'],
        ['2S 3S 4S 5S 6S', 'TH JH QH KH AH', '3C 4C 5C 6C 7C', 'TS JS QS KS AS', '8D 9D TD JD QD',
          'AC 2C 3C 4C 5C', '9S TS JS QS KS', 'QD KD AD JD TD', 'AD KD QD JD 2D', 'TC JC QC KC AC'],
      ],
      nRandom: 3, seed: 137,
    }),
  },
  {
    id: 'acey-deucey',
    title: 'Acey-Deucey',
    difficulty: 8,
    story: [
      'The Vellanis have booked the whole floor for one night of their family game. Three-card hands: a hand wins if its middle card falls strictly between its top card and its bottom card, regardless of which is higher.',
      'A middle card that ties either end loses, and so does any hand whose ends are a pair. Aces are high. Two blocks down the street, electricians have just switched on forty feet of pink neon over a rival doorway.',
    ],
    brief: 'Three-card hands. Pay out every hand whose middle card is strictly between its top and bottom cards.',
    handSize: 3,
    floor: floorOf(hexRect(-4, 4, -9, 9), F13),
    fixed: F13,
    croupiers: paletteThrough('flush'),
    pays: between,
    tests: makeTests({
      handSize: 3, handsPerTest: 16,
      fixed: [
        ['2S 5D 9C', '9S 5D 2C', '5S 2D 9C', '5S 9D 2C', '7S 7D 7C', '7S 8D 7C', '7S 6D 7C', '3S 4D 5C',
          'AS KD 2C', '2S KD AC', 'KS AD 2C', 'QS QD KC', 'QS KD QC', 'TS JD JC', 'JS TD QC', '2D AC KH'],
        // winners back to back, then losers back to back, to catch pieces of
        // one hand meeting pieces of another
        ['2S 5D 9C', '3S 6D TC', '4S 7D JC', '5S 8D QC', '6S 9D KC', '7S TD AC', '8S 9D TC', '9S TD JC',
          '2H 2D 9H', '3H 3D TH', '4H 4D JH', '5H 5D QH', '6H 6D KH', '7H 7D AH', '8H 9C 9H', 'TH JS JH'],
        // winners alternating with hands that fail at either end
        ['2S 5D 9C', '5S 2D 9C', '9S 5D 2C', '5H 9D 2H', '3S 3D 8C', '8S 8D 3C', '4S 7D JC', 'JS 7H 4C',
          '6S 2H TC', '7S 2C 3H', 'QS KD 5C', '5H AD QH', 'TS JD QC', 'KS 3D 9C', '2D AC KH', '6D 9S AS'],
        // runs: middle too high, winners, middle too low, winners
        ['2S KD 9C', '3S QD 8C', '4S JD 7C', '9H AD 9C', 'TS TD 5C', '5S 8D JC', 'QH 7D 3C', '2H 3D 4C',
          '9S 2D QC', 'KH 4D 6C', '8H 8D JC', '7H 7D 7C', 'AS 2C AD', 'AH KH 2S', '3H 6S TH', 'JH 9S 8C'],
      ],
      nRandom: 4, seed: 138,
    }),
  },
];

// Par, from the reference solutions in solutions/levels/ (croupiers including
// shoes; rounds totalled over the level's tests). test/levels.js
// checks these exactly; `node tools/write-solutions.js diamonds --par` rewrites
// this table from the recipes in tools/level-specs/diamonds.js.
// BEGIN PAR
const PAR = {
  'high-card': { croupiers: 2, rounds: 58 },
  'small-stakes': { croupiers: 4, rounds: 88 },
  'face-off': { croupiers: 5, rounds: 83 },
  'red-flush': { croupiers: 3, rounds: 53 },
  'small-change': { croupiers: 6, rounds: 130 },
  'high-suit': { croupiers: 4, rounds: 80 },
  'natural': { croupiers: 12, rounds: 134 },
  'low-kicker': { croupiers: 5, rounds: 76 },
  'crossed-wires': { croupiers: 14, rounds: 68 },
  'top-dog': { croupiers: 5, rounds: 78 },
  'pecking-order': { croupiers: 7, rounds: 142 },
  'royal-flush': { croupiers: 11, rounds: 66 },
  'acey-deucey': { croupiers: 21, rounds: 244 },
};
// END PAR
finishChapter(LEVELS, PAR, 2);
