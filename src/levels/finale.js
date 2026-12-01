// Chapter 5 (the finale): The Envelope. Four floors, one per special card:
// '?', '??', '$', '$$'. Jokers as wild reference cards, advertising cards as
// markers and seeds that nothing can pair with. See docs/campaign.md.
import {
  hexRect, makeTests, dealtTests, floorOf, source, desk, E, NE,
  hv, isRed, one, paletteThrough, finishChapter,
} from './shared.js';
import {
  RANKS, SUITS, fullDeck, shuffled, rankOf, suitOf, rankValue, largestSet, isFlush, isStraight,
} from '../cards.js';

const F1 = [source([-3, 0], E), desk([2, 0])];
const F2 = [source([-5, -2], E), desk([4, 3])];
const F3 = [source([1, 1], NE), desk([1, -1])];
const F4 = [source([-3, 0], E), desk([1, 0])];

const ALL = ['high', 'top'];
// Ranks exactly two apart, aces high or low, no wrapping.
const gap = (h) => [rankValue, hv].some((v) => Math.abs(v(h[0]) - v(h[1])) === 2);
// Replacing one card with a colour joker makes a five-card straight flush.
function validRepairs(h) {
  if (isFlush(h) && isStraight(h)) return [];
  const out = [];
  for (let i = 0; i < 5; i++) {
    const h4 = h.filter((_, j) => j !== i);
    if (isFlush(h4) && isStraight([...h4, '??'])) out.push([...h4, '??']);
  }
  return out;
}
function drawDeals(rand, nTests) {
  return Array.from({ length: nTests }, () => {
    const hands = [];
    while (hands.length < 10) {
      const deck = shuffled(fullDeck(), rand);
      let h;
      if (rand() < 0.35) {
        const s = SUITS[Math.floor(rand() * 4)];
        const sc = deck.filter((c) => suitOf(c) === s);
        const start = Math.floor(rand() * 10);
        const window5 = start === 9 ? ['T', 'J', 'Q', 'K', 'A'].map((r) => r + s)
          : sc.filter((c) => { const idx = RANKS.indexOf(rankOf(c)); return idx >= start && idx < start + 5; });
        const dropIdx = Math.floor(rand() * 5);
        const h4 = window5.filter((_, j) => j !== dropIdx);
        const dudPool = rand() < 0.3 ? sc.filter((c) => !h4.includes(c)) : deck.filter((c) => suitOf(c) !== s);
        h = shuffled([...h4, dudPool[Math.floor(rand() * dudPool.length)]], rand);
      } else {
        h = deck.slice(0, 5);
      }
      if (isFlush(h) && isStraight(h)) continue;
      if (validRepairs(h).length > 1) continue;
      hands.push(h);
    }
    return hands;
  });
}

export const LEVELS = [
  {
    id: 'mind-the-gap',
    title: 'Mind the Gap',
    difficulty: 6,
    story: [
      'The envelope holds the deeds to The Stacked Deck, the key to the cash tray, and a note in handwriting very like your own: you are the Owner now. The house deck has been back to the printers, and the new edition has extras nobody ordered.',
      'The first is a joker, printed in plain black. It never reaches a player, but a shoe can deal it. A joker is wild: in a set or a run it stands in for whatever card is wanted, and at War it beats everything, even an ace.',
      'Tonight\'s game is in its honour: two-card hands whose ranks are exactly two apart, like 5 and 7. Aces play high or low, so Q-A and A-3 both count, but nothing wraps past the ace: K-2 is no good.',
    ],
    brief: 'Two-card hands. Pay out every hand whose ranks are exactly two apart (aces high or low, no wrapping).',
    handSize: 2,
    floor: floorOf(hexRect(-2, 2, -7, 5), F1, [[0, 1]]),
    fixed: F1,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    specialCards: ['?'],
    pays: gap,
    tests: makeTests({
      handSize: 2, handsPerTest: 26,
      fixed: [['5S 7D', '7D 5S', 'QS AD', 'AS 3D', 'KS 2D', 'AS 2D', '5S 5D', '5S 6D', '5S 8D', '2S 4D',
        'JS KD', 'TC QH', 'KS AD', '3S AD', 'AH KH', '9C JC', '8H 6H', '4C 7C', '2H AC', 'KC JD']],
      nRandom: 4, seed: 151,
    }),
  },
  {
    id: 'one-card-short',
    title: 'One Card Short',
    difficulty: 8,
    story: [
      'Under the black joker in the box is a second one, printed in every colour at once. It is just as wild, and it counts as every suit, so it never spoils a flush. The plain joker has no suit at all and spoils any flush it joins.',
      'Sal\'s uncle, still waiting on his royal flush, has a game for the new Owner: five-card hands that are one bad card away from a straight flush. When replacing one of a hand\'s five cards with a colour joker makes a five-card straight flush, swap that card out and pay the repaired straight flush — four of the player\'s cards and the house\'s colour joker. (Every hand tonight has at most one card that will do.)',
    ],
    brief: 'Five-card hands. Whenever replacing one card of a hand with a colour joker (??) makes a five-card straight flush, pay out that straight flush (the other four cards plus ??).',
    handSize: 5,
    floor: floorOf(hexRect(-3, 3, -10, 11), F2),
    fixed: F2,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    specialCards: ['?', '??'],
    expected: (inputs) => inputs.flatMap(validRepairs),
    tests: dealtTests({
      deal: drawDeals,
      fixed: [
        ['5S 6S 8S 9S 2H', '2D 3D 4D 5C 6D', 'AH 2H 4H 5H KS', 'TC JC KC AC 3D',
          'AS 2S JS QS KS', 'KH QH JH 3H AH', '2C 3C 4C 5C KC',
          '5S 6S 7S 8H 9H', '4D 6D 9D TD KD', 'QS KS AS 2S 9H'],
        ['7S 8S 9S TS 7H', 'AD 2D 3D 4D TD', '9C TC JC QC 9D', '2H 4H 5H 6H AH',
          'AS 3S TS QS KS', '6S 7D 8C 9H TS', '3S 3D 4S 5S 6S', 'JC QC KC AC 4C'],
      ],
      nRandom: 4, seed: 152,
    }),
  },
  {
    id: 'red-carpet',
    title: 'Red Carpet',
    difficulty: 7,
    story: [
      'The printers have also put an advertising card at each end of the box. The front one shows the casino\'s opening hours and comes first in new deck order, before the ace of spades. Advertising cards are worth nothing: they lose to everything at War, and they are never part of a set, a run or a flush.',
      'The Vellanis are throwing a party for the new Owner and have rolled out the red carpet. A five-card hand wins if its red cards alone hold a pair or better. Black cards don\'t count tonight, even when they pair.',
    ],
    brief: 'Five-card hands. Pay out every hand whose red cards (hearts and diamonds) include a pair or better.',
    handSize: 5,
    floor: floorOf(hexRect(-5, 2, -1, 9), F3),
    fixed: F3,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    specialCards: ['?', '??', '$'],
    pays: (h) => largestSet(h.filter(isRed)) >= 2,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['7H 7D 2S 5C 9S', '7H 7S 2D 5C 9S', '2S 2C 5S 5C 9S', 'AS KS QC JC 9S', 'AH KH QD JD 9H',
          '3H 3D 3S 8C 8S', 'KH KD QH QD 2S', '4S 4C 4H 9D 9C', 'JH JD JC JS 2H', '6D 6H 9D 9H 9S'],
        // red pairs back to back, then hands without one back to back
        ['7H 7D 2S 5C 9S', 'KH KD QS 3C 4S', '2H 2D 2C 7S 8S', '9D 9H TD TH JS', 'AH AD 3S 4S 5C',
          '7H 7S 2D 5C 9S', '2S 2C 5S 5C 9S', 'AS KS QC JC 9S', '8H 8C 8S 3D 4D', 'QD JD TH 9H 8C'],
        // alternating, with all-black and all-red hands
        ['7H 7D 2S 5C 9S', 'AS KS QC JC 9S', 'KH KD QS 3C 4S', '2S 2C 5S 5C 9S', '2H 2D 2C 7S 8S',
          'AH KH QD JD 9H', '9D 9H TD TH JS', '7H 7S 2D 5C 9S', 'AH AD 3S 4S 5C', '3C 4C 5C 6C 7C'],
      ],
      nRandom: 4, seed: 153,
    }),
  },
  {
    id: 'deja-vu',
    title: 'Déjà Vu',
    difficulty: 8,
    story: [
      'The last card in the box is the back advertising card, which comes after everything in new deck order, jokers included. Taped to its back is a note sealed with an ace of spades, and the note is signed with your name.',
      'It describes a game the whole city has been playing since opening night without knowing it. Single cards: a card wins if a card of the same rank has already been played tonight. The first card of the night never wins. The house, as the Owner always said, remembers.',
    ],
    brief: 'Pay out every card whose rank has already been played tonight.',
    handSize: 1,
    floor: floorOf(hexRect(-3, 2, -7, 4), F4, [[-1, 1]]),
    fixed: F4,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    specialCards: ['?', '??', '$', '$$'],
    pays: (h, before) => before.some((b) => rankOf(b[0]) === rankOf(h[0])),
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [
        one('7S 7D 2C 3H 2S 7C KD AS KH AD 3S 7H 9C'),
        one('AS 2S 3S 4S 5S 6S 7S 8S 9S TS JS QS KS AD 2D 3D 4D 5D 6D 7D 8D 9D TD JD QD KD'),
        one('5C'), one('QH QS QD QC'),
      ],
      nRandom: 4, seed: 154,
    }),
  },
];

// Par, from the reference solutions in solutions/levels/ (croupiers including
// shoes; rounds totalled over the level's tests). test/levels.js
// checks these exactly; `node tools/write-solutions.js finale --par` rewrites
// this table from the recipes in tools/level-specs/finale.js.
// BEGIN PAR
const PAR = {
  'mind-the-gap': { croupiers: 5, rounds: 129 },
  'one-card-short': { croupiers: 42, rounds: 130 },
  'red-carpet': { croupiers: 12, rounds: 114 },
  'deja-vu': { croupiers: 6, rounds: 595 },
};
// END PAR
finishChapter(LEVELS, PAR, 5);
