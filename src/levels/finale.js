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
    for (;;) {
      const pool = shuffled(fullDeck(), rand);
      const take = (c) => pool.splice(pool.indexOf(c), 1)[0];
      const hands = [];
      for (const s of shuffled([...SUITS], rand).slice(0, 3)) {
        const start = Math.floor(rand() * 10);
        const ranks5 = start === 9 ? ['T', 'J', 'Q', 'K', 'A'] : RANKS.slice(start, start + 5);
        const dropIdx = Math.floor(rand() * 5);
        const h4 = ranks5.filter((_, j) => j !== dropIdx).map((r) => take(r + s));
        const sameSuit = rand() < 0.3;
        const duds = pool.filter((c) => (sameSuit ? suitOf(c) === s : suitOf(c) !== s) &&
          validRepairs([...h4, c]).length === 1 && !(isFlush([...h4, c]) && isStraight([...h4, c])));
        const dud = duds.length ? duds[Math.floor(rand() * duds.length)] : pool.find((c) => validRepairs([...h4, c]).length === 1);
        hands.push(shuffled([...h4, take(dud)], rand));
      }
      let ok = true;
      while (hands.length < 10) {
        const h = pool.splice(0, 5);
        if ((isFlush(h) && isStraight(h)) || validRepairs(h).length > 1) { ok = false; break; }
        hands.push(h);
      }
      if (ok) return shuffled(hands, rand);
    }
  });
}

export const LEVELS = [
  {
    id: 'mind-the-gap',
    title: 'Mind the Gap',
    difficulty: 6,
    story: [
      'The morning after House Record, Dmitri signs off the final column of his probationary audit, and before noon a printers\' dray pulls up outside with a dusty reserve crate paid for before the room first closed and held in bond until the trust was satisfied. Stranger still is what you find waiting under the cash tray when you unlock the cage: a heavy cream envelope you did not type, sealed in wax with an old Ace of Spades. Inside are the building\'s unencumbered deed, a small brass key to the upstairs office, and a single line in fountain-pen ink: "Keep typing the violet notes. Let this river keep losing its money to a ghost."',
      'Your pulse hammering, you pry up the lid of the bonded crate. First out is a joker, printed in plain black. It never reaches a player, but a shoe can deal it. A joker is wild: in a set or a run it stands in for whatever card is wanted, and at War it beats everything, even an ace.',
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
      'Beneath the black joker in the crate lies a second one, printed in every colour at once. It is just as wild, and it counts as every suit, so it never spoils a flush. The plain joker has no suit at all and spoils any flush it joins.',
      'All afternoon you have stared at the fountain-pen note beside the faded luggage tag tucked inside your coat pocket: the unmistakable steady slant of the father you mourned since childhood. He faked his death that night, and he walked across your carpet this week. When Enzo Vellani leans on the rail to ask what the old man upstairs thought of this week\'s House Record, you keep a poker face while quietly scanning the room, past Dmitri\'s corner stool, the Kesslers\' old bottom dealer, and Table 4, where Old Thursday is placidly sorting penny hearts, wondering which face in this city belongs to a man thirty winters dead.',
      'Tonight, when replacing one of a five-card hand\'s cards with a colour joker makes a five-card straight flush, swap that card out and pay the repaired straight flush (four of the player\'s cards and the house\'s colour joker). Every hand tonight has at most one card that will do.',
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
        ['5S 6S 8S 9S 2H', '2D 3D 4D 8C 6D', 'AC 2C 4C 5C KD', 'AS 2S JS QS KS',
          'KH QH JH 3H AH', '5D 7D 9D TD QD', '6C 7C 8H 9H TH', '3S 4S 7S TS JC'],
        ['7S 8S 9S TS 7H', 'AD 2D 3D 4D TD', '9C TC JC QC 9D', '2H 4H 5H 6H KH',
          '2C 3C 4C 5C KC', 'AS 3S 6S QS KS', '5S 6D 7C 8H 9H', '8D JD QD KD AH'],
      ],
      nRandom: 4, seed: 152,
    }),
  },
  {
    id: 'red-carpet',
    room: 'red',
    title: 'Red Carpet',
    difficulty: 7,
    story: [
      'Wedged at the front of the crate is an advertising card printed with opening hours from the room\'s first life. It comes first in new deck order, before the ace of spades. Advertising cards are worth nothing: they lose to everything at War, and they are never part of a set, a run or a flush.',
      'Turning that old pasteboard over in your fingers, you finally understand all those years of silence, and why he still has not stepped up to the counter to claim you. Outside, the Vellanis and the Kesslers are rolling a literal red carpet through the front doors in hopes of coaxing the unseen Owner downstairs for champagne: the very men who would tear this river apart if they ever learned the old proprietor lived, or whose child stands behind the cage. You gravely accept their toast on the Owner\'s behalf, realizing the ghost you invented to haunt them is now the shield keeping both of you safe.',
      'Tonight a five-card hand wins if its red cards alone hold a pair or better. Black cards don\'t count, even when they pair.',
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
      'At the bottom of the crate rests the back advertising card, which comes after everything in new deck order, jokers included. Pencilled on its reverse in that same steady hand is one last message, meant only for whoever still carries an old pack of cards from an upriver dock: "Every card comes round again. When your floor can count and remember everything, ask Dmitri for the last packet I left in his vault, and bring the deck I told you never to shuffle."',
      'Single cards tonight: a card wins if a card of the same rank has already been played earlier in the evening. The first card of the night never wins. The house, as your violet-ribbon notes always promised and someone older believed, remembers.',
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
  'one-card-short': { croupiers: 42, rounds: 119 },
  'red-carpet': { croupiers: 12, rounds: 114 },
  'deja-vu': { croupiers: 6, rounds: 595 },
};
// END PAR
finishChapter(LEVELS, PAR, 5);
