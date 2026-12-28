// The floor: floors that have left the campaign (cut or replaced), kept so
// their ids, saves, solutions and scores carry on. They keep the card they
// had in the campaign (so the floor can hold two A♥s), and lie on the floor
// tab in no particular order. They have no `unlockAfter`: the floors list
// shows only those the player has played, and those are always open (see
// docs/campaign.md, "The floor").
// Their palettes are exactly what they had in the campaign (paletteOf), so
// no saved machine loses a croupier.
import {
  hexRange, hexRing, hexRect, makeTests, floorOf, source, desk, E, SE, NE,
  hv, high, isRed, one, suitRun, countOf, paletteOf, paletteThrough, finishChapter,
} from './shared.js';
import { rankOf, suitOf, isStraight, isFlush, largestSet } from '../cards.js';

const ranks = (s) => (h) => s.split(' ').includes(rankOf(h[0]));
const suited = (h) => isFlush(h);
const connected = (h) => isStraight(h);
const wheel = (h) => 'A2345'.split('').every((r) => countOf(h, r) === 1);
const draw = (h) => isFlush(h) && isStraight([...h, '?']);

// Chapter 1's first floors (replaced in the campaign's new introduction).
const H1 = [source([-2, 0], E), desk([2, 0])];
const H2 = [source([-3, 0], E), desk([3, 0])];
const H3 = [source([-2, 0], E), source([-2, 2], NE), desk([2, 0])];
const H4 = [source([-2, 0], E), desk([2, -1])];
const H5 = [source([-3, 1], E), desk([2, -2])];
const H6 = [source([-2, -2], E), source([-3, 0], E), source([-4, 2], E), desk([3, 0])];
const H7 = [source([-3, -1], SE), source([-3, 2], NE), desk([3, -1])];
const H8 = [source([-4, 0], E), source([-5, 2], E), desk([4, 0])];
const H9 = [source([-4, 0], E), desk([3, -1])];

// Chapter 2's floors replaced when Flush moved after War.
const D2 = [source([-3, 0], E), desk([1, 0])];
const D3 = [source([-2, 0], E), desk([2, 0])];
const D4 = [source([-3, 1], NE), desk([2, -1])];
const D7 = [source([-2, 0], E), desk([2, -1])];
const D8 = [source([-2, 0], E), desk([2, 0])];
const D9 = [source([-3, 0], E), desk([1, 0])];

// Chapters 3–5 floors replaced in the mid/late-campaign rework.
const C4 = [source([-2, 0], E), desk([2, 0])];
const S4 = [source([-2, 0], E), desk([0, 0])];
const S6 = [source([-3, 0], E), desk([2, 0])];
const F2 = [source([-3, 0], E), desk([2, 0])];

export const LEVELS = [
  {
    id: 'opening-night',
    card: 'AH',
    title: 'Opening Night',
    difficulty: 1,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'Congratulations on your new job as floor manager of The Stacked Deck. The pay is good, the carpet is loud, and every croupier on staff knows exactly one move.',
      'Tonight\'s game is generous: every card a player lays down wins. Have your croupiers carry each card from the player to the cashier\'s desk.',
    ],
    brief: 'Pay out every card.',
    handSize: 1,
    floor: floorOf(hexRange(2), H1),
    fixed: H1,
    croupiers: paletteOf('pass'),
    pays: () => true,
    tests: makeTests({ handSize: 1, handsPerTest: 8, nRandom: 3, seed: 101 }),
  },
  {
    id: 'around-the-bar',
    card: '2H',
    title: 'Around the Bar',
    difficulty: 1,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'The Owner, whom nobody has met, had a bar installed overnight. It sits squarely between the card table and the cashier.',
      'A note under the cash tray reads: "Do not move the bar." It is signed with a single ace of spades.',
    ],
    note: 'Do not move the bar.',
    brief: 'Pay out every card. The bar is in the way.',
    handSize: 1,
    floor: floorOf(hexRing(2), H2),
    fixed: H2,
    croupiers: paletteOf('pass'),
    pays: () => true,
    tests: makeTests({ handSize: 1, handsPerTest: 8, nRandom: 3, seed: 102 }),
  },
  {
    id: 'two-tables',
    card: '3H',
    title: 'Two Tables',
    difficulty: 2,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'The Marchetti twins insist on sitting at separate tables and insist even harder on being paid at the same desk.',
      'Cards can merge: any croupier takes cards from any side. But a croupier handles only one card a round, and the twins do not like to wait.',
    ],
    brief: 'Pay out every card from both tables.',
    handSize: 1,
    floor: floorOf(hexRange(2), H3),
    fixed: H3,
    croupiers: paletteOf('pass'),
    pays: () => true,
    tests: makeTests({ handSize: 1, handsPerTest: 16, nRandom: 3, seed: 103 }),
  },
  {
    id: 'hearts-only',
    card: '4H',
    title: 'Hearts Only',
    difficulty: 2,
    story: [
      'Old Thursday, a retired stage magician, has bet on hearts every night for forty years. Tonight the house finally agrees to pay him for them.',
      'Your new croupier splits cards by suit. Any suit you don\'t give a direction to is dropped on the carpet, and cards on the carpet are gone for good.',
    ],
    brief: 'Pay out every heart. Drop everything else.',
    handSize: 1,
    floor: floorOf(hexRange(2), H4),
    fixed: H4,
    croupiers: paletteOf('pass', 'suits'),
    pays: (h) => suitOf(h[0]) === 'H',
    tests: makeTests({
      handSize: 1, handsPerTest: 13,
      fixed: [one('AH 2S KH QD 3C 4H JH 5D 6S TH')],
      nRandom: 3, seed: 104,
    }),
  },
  {
    id: 'seeing-red',
    card: '5H',
    title: 'Seeing Red',
    difficulty: 2,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'The Vellani family runs the diamond trade across the river. Their nephew Sal is here to "see how the place works" and wants red cards paid: hearts and diamonds both.',
      'Suits that share a side leave the splitter together. Mind the roulette wheel in the middle of the floor; the Owner says it stays.',
    ],
    brief: 'Pay out every red card (hearts and diamonds).',
    handSize: 1,
    floor: floorOf(hexRange(2), H5, [[0, 0], [1, 0]]),
    fixed: H5,
    croupiers: paletteOf('pass', 'suits'),
    pays: (h) => isRed(h[0]),
    tests: makeTests({
      handSize: 1, handsPerTest: 16,
      fixed: [one('AH AD AS AC KD KH 2C 2S 7D 7H')],
      nRandom: 3, seed: 105,
    }),
  },
  {
    id: 'standing-room',
    card: '6H',
    title: 'Standing Room',
    difficulty: 3,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'Word has got around. Old Thursday has talked the Marchetti twins into a third table, and all three want paying in hearts and spades: hearts for luck, spades to be polite to the house.',
      'The Owner has had potted palms put on the floor. They are not to be moved.',
    ],
    brief: 'Pay out every heart and every spade from all three tables.',
    handSize: 1,
    floor: floorOf(hexRect(-2, 2, -5, 5), H6, [[0, 0], [-1, -1], [0, 1]]),
    fixed: H6,
    croupiers: paletteOf('pass', 'suits'),
    pays: (h) => 'HS'.includes(suitOf(h[0])),
    tests: makeTests({
      handSize: 1, handsPerTest: 24,
      fixed: [one('AH AS AD AC KH KS KD KC 2H 3S 4D 5C')],
      nRandom: 3, seed: 131,
    }),
  },
  {
    id: 'black-tie',
    card: '7H',
    title: 'Black Tie',
    difficulty: 4,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'Not to be outdone, the Kessler crew from the coal yards books both tables for a black-tie evening. Spades and clubs only, please; the red cards can stay on the carpet.',
      'The floor is cramped tonight: the Owner has rented half of it to a string quartet.',
    ],
    brief: 'Pay out every black card (spades and clubs) from both tables.',
    handSize: 1,
    floor: floorOf(hexRect(-1, 1, -7, 4), H7),
    fixed: H7,
    croupiers: paletteOf('pass', 'suits'),
    pays: (h) => !isRed(h[0]),
    tests: makeTests({
      handSize: 1, handsPerTest: 16,
      fixed: [one('AS AC AH AD KS KC 2H 2D QS 3C')],
      nRandom: 3, seed: 106,
    }),
  },
  {
    id: 'back-to-back',
    card: '8H',
    title: 'Back to Back',
    difficulty: 3,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'Business is good, so the house now deals two cards at a time, and the Marchetti twins have taken the two tables by the door. A two-card hand wins if its ranks are next to each other, like 7 and 8.',
      'Aces play high or low (A-2 and K-A both count), but a run does not wrap around the corner: K-2 is no good. A pair is not a run either.',
    ],
    brief: 'Two-card hands from both tables. Pay out every hand whose ranks are consecutive.',
    handSize: 2,
    floor: floorOf(hexRect(-2, 2, -6, 6), H8, [[0, 0], [1, -2], [-1, 2]]),
    fixed: H8,
    croupiers: paletteOf('pass', 'suits', 'straight'),
    pays: (h) => isStraight(h),
    tests: makeTests({
      handSize: 2, handsPerTest: 14,
      fixed: [['7S 8D', 'AS 2D', 'KC AH', 'KH 2C', '5S 5D', '9C TC', 'TD 8H', 'QS JD', '3H 3C', '4D 6S']],
      nRandom: 4, seed: 107,
    }),
  },
  {
    id: 'next-door',
    room: 'bare',
    card: '9H',
    title: 'Next Door',
    difficulty: 4,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'The Owner\'s next note: "The house lucky number is 7. Pay the neighbours." Back to single cards: a 6 or an 8 wins.',
      'Your new croupiers: a shoe deals the same stacked card over and over; a gatherer stacks two hands into one; a cutter splits a hand into its top half and the rest.',
      'Tonight\'s game is in the service corridor, so mind the walls.',
    ],
    note: 'The house lucky number is 7. Pay the neighbours.',
    brief: 'Pay out every 6 and every 8.',
    handSize: 1,
    floor: floorOf(hexRect(-1, 0, -7, 5), H9),
    fixed: H9,
    croupiers: paletteOf('pass', 'suits', 'straight', 'gather', 'cut', 'shoe'),
    pays: ranks('6 8'),
    tests: makeTests({
      handSize: 1, handsPerTest: 13,
      fixed: [suitRun('S'), one('7H 6D 8C 7C 6H 8S 5D 9H')],
      nRandom: 3, seed: 108,
    }),
  },
  {
    id: 'either-or',
    card: '2D',
    title: 'Either Or',
    difficulty: 3,
    story: [
      'The uncle has a second game, and opinions about it. A two-card hand wins if it is suited or if it is a run. Both at once is greedy, and greed pays nothing.',
      'Sal says his uncle is very strict about greed. Sal is wearing three gold watches.',
    ],
    brief: 'Two-card hands. Pay out every hand that is suited or consecutive, but not both.',
    handSize: 2,
    floor: floorOf(hexRect(-2, 2, -5, 4), D2, [[0, 1]]),
    fixed: D2,
    croupiers: paletteOf('pass', 'suits', 'straight', 'gather', 'cut', 'shoe', 'flush'),
    pays: (h) => suited(h) !== connected(h),
    tests: makeTests({
      handSize: 2, handsPerTest: 14,
      fixed: [['7S 8S', '7S 9S', '7S 8D', '7S 9D', 'AS 2S', 'KH AH', 'KH AD', 'AH 3H', '5C 5D', 'QC KC', 'TD 2D', '9H TS', 'KS 2S', 'KD 2C']],
      nRandom: 4, seed: 131,
    }),
  },
  {
    id: 'pair-night',
    card: '3D',
    title: 'Pair Night',
    difficulty: 3,
    story: [
      'Five-card hands tonight: the regulars like to hold something. Thursday is Pair Night, which pays a pair or two pair. Your new croupier spots n of a kind: you choose the n.',
      'Three of a kind is too much of a good thing and pays nothing on Pair Night. Nor does a full house, nor four of a kind. The regulars think this is very funny.',
    ],
    brief: 'Five-card hands. Pay out every hand whose largest set is a pair (one pair or two pair).',
    handSize: 5,
    floor: floorOf(hexRange(2), D3),
    fixed: D3,
    croupiers: paletteOf('pass', 'suits', 'straight', 'gather', 'cut', 'shoe', 'kind', 'flush'),
    pays: (h) => largestSet(h) === 2,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['2S 2D 5C 9H KS', '3S 3D 7C 7H JS', '4S 4D 4C 8H QS', '5S 5D 5C TH TS', '6S 6D 6C 6H AS',
        'AS KD QC JH 9S', 'AH AD KH KD QC', '8S 9D TC JH QS', 'KS KD KC KH QD', '2H 3H 4H 5H 7H']],
      nRandom: 4, seed: 111,
    }),
  },
  {
    id: 'inside-seven',
    card: '4D',
    title: 'Inside Seven',
    difficulty: 4,
    story: [
      'The Owner\'s note this week: "Pay any two cards that would make a run with a seven." So 5-6, 6-8 and 8-9 win.',
      'Sal asks whether a seven in his own hand counts double. It does not: a pair is never a run.',
    ],
    note: 'Pay any two cards that would make a run with a seven.',
    brief: 'Two-card hands. Pay out every hand that makes a three-card run with a 7 (5-6, 6-8, 8-9).',
    handSize: 2,
    floor: floorOf(hexRect(-2, 1, -6, 4), D4, [[0, -1]]),
    fixed: D4,
    croupiers: paletteOf('pass', 'suits', 'straight', 'gather', 'cut', 'shoe', 'kind', 'flush'),
    pays: (h) => isStraight([...h, '7C']) && !h.some((c) => rankOf(c) === '7'),
    tests: makeTests({
      handSize: 2, handsPerTest: 16,
      fixed: [['5S 6D', '6S 8D', '8S 9D', '6S 7D', '7S 8D', '4S 5D', '9S TD', '5S 8D', '6S 6D', '8H 6C', '9C 8C', '6H 5H', '7H 7D', 'AS 2D']],
      nRandom: 4, seed: 132,
    }),
  },
  {
    id: 'beat-the-dealer',
    card: '7D',
    title: 'Beat the Dealer',
    difficulty: 4,
    story: [
      'A new croupier joins: she plays War. Your card against the dealer\'s card, high card wins, aces high, and ties go to the house. Both cards come out of her ports, so you choose where the winner and loser go.',
      'Back to single cards for her first night. The dealer always plays a 9.',
    ],
    brief: 'Pay out every card that beats a 9 (10, J, Q, K, A).',
    handSize: 1,
    floor: floorOf(hexRange(2), D7),
    fixed: D7,
    croupiers: paletteOf('pass', 'suits', 'straight', 'gather', 'cut', 'shoe', 'kind', 'war', 'flush'),
    pays: (h) => hv(h[0]) > 9,
    tests: makeTests({
      handSize: 1, handsPerTest: 13,
      fixed: [suitRun('H'), one('9S 9D TS AS 2S')],
      nRandom: 3, seed: 112,
    }),
  },
  {
    id: 'ace-in-the-hole',
    card: '8D',
    title: 'Ace in the Hole',
    difficulty: 3,
    story: [
      'The Kessler crew claims the house never deals aces. To settle it, the Owner\'s note says: pay any five-card hand with an ace in it.',
      'War compares a whole hand by its highest card.',
    ],
    brief: 'Five-card hands. Pay out every hand containing an ace.',
    handSize: 5,
    floor: floorOf(hexRange(2), D8),
    fixed: D8,
    croupiers: paletteOf('pass', 'suits', 'straight', 'gather', 'cut', 'shoe', 'kind', 'war', 'flush'),
    pays: (h) => h.some((c) => rankOf(c) === 'A'),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['2S 3S AS 4S 5S', 'KS KD KC KH QS', 'KH QH JH TH AH', '2C AH AD AC AS', '2D 3D 4D 5D 7C', 'QD JD TD 9D 8D']],
      nRandom: 4, seed: 113,
    }),
  },
  {
    id: 'inside-bet',
    card: '9D',
    title: 'Inside Bet',
    difficulty: 4,
    story: [
      'Sal\'s uncle bets the middle of the deck. A five-card hand wins if its high card is a 9, 10, jack or queen: nothing too small, nothing too grand.',
      'A king, he says, attracts attention. An ace attracts the police.',
    ],
    brief: 'Five-card hands. Pay out every hand whose high card is 9, 10, J or Q.',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -5, 4), D9, [[0, 1]]),
    fixed: D9,
    croupiers: paletteOf('pass', 'suits', 'straight', 'gather', 'cut', 'shoe', 'kind', 'war', 'flush'),
    pays: (h) => high(h) >= 9 && high(h) <= 12,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['2S 3D 4C 5H 8S', '2S 3D 4C 5H 9S', '2S 3D 4C 5H TS', 'QS 3D 4C 5H 2S', '2S KD 4C 5H 8S',
        '2S 3D AC 5H 8S', 'QS QD QC 2H 3S', 'JS TD 9C 8H 7S', 'KS QD JC TH 9S', '9S 9D 9C 9H 2S']],
      nRandom: 4, seed: 135,
    }),
  },
  {
    id: 'new-rules',
    card: '4C',
    title: 'New Rules',
    difficulty: 3,
    story: [
      'The city Gaming Commission has visited. Commissioner Pryce left with a fruit basket, an envelope, and a new regulation: until further notice, War is played by the top card only.',
      'Your War croupiers can still play, but they look only at the first card of each hand.',
    ],
    brief: 'Five-card hands. Pay out every hand whose top card beats a 10. (Top-card War only.)',
    handSize: 5,
    floor: floorOf(hexRange(2), C4),
    fixed: C4,
    croupiers: paletteThrough('set'),
    warRules: ['top'],
    pays: (h) => hv(h[0]) > 10,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['TS AS AD AC AH', 'JS 2S 3S 4S 5S', 'AH 2H 3H 4H 5H', '9D KD KC KH KS', 'QC 2C 3C 4C 5C', 'TD JD QD KD AD']],
      nRandom: 4, seed: 117,
    }),
  },
  {
    id: 'third-time-lucky',
    card: '4S',
    title: 'Third Time Lucky',
    difficulty: 3,
    story: [
      'The mayor is superstitious about threes. Tonight every third hand at his table wins, whatever it holds: the third, the sixth, the ninth, and so on through the night.',
      'The council calls it a lottery. The mayor calls it a tradition, and the Owner, for once, calls it cheap.',
    ],
    brief: 'Five-card hands. Pay out the 3rd, 6th, 9th, ... hand, whatever it holds.',
    handSize: 5,
    floor: floorOf(hexRange(2, [-1, 0]), S4),
    fixed: S4,
    croupiers: paletteThrough('burn'),
    warRules: ['high', 'top'],
    pays: (h, before) => before.length % 3 === 2,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['2S 3D 4C 5H 7S', 'AS AD AC AH KS', '2D 3C 4H 5S 7D', 'KD QD JD TD 9D', '2C 3H 4S 5D 7C', 'AS KS QS JS TS', '2H 3S 4D 5C 7H'],
        ['AH KH QH JH TH', 'AS KD QC JH 9S'],
      ],
      nRandom: 4, seed: 142,
    }),
  },
  {
    id: 'the-wheel',
    card: '6S',
    title: 'The Wheel',
    difficulty: 5,
    story: [
      'Old Thursday has a new favourite hand: the wheel, the straight from the ace up to the five. A 2 3 4 5, any suits, and the ace plays low.',
      'Ten to ace is a fine straight, he says, but it is not a wheel. Neither is two to six. Thursday has been waiting for one since the casino opened.',
    ],
    brief: 'Five-card hands. Pay out every ace-to-five straight (A 2 3 4 5, any suits).',
    handSize: 5,
    floor: floorOf(hexRect(-2, 1, -7, 5), S6, [[0, 1]]),
    fixed: S6,
    croupiers: paletteThrough('burn'),
    warRules: ['high', 'top'],
    pays: wheel,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['AS 2D 3C 4H 5S', '2S 3D 4C 5H 6S', 'TS JD QC KH AS', '3H 5D AC 2H 4C', '7S 8D 9C TH JS',
          'AH 2H 3H 4H 5H', 'AS AD 2C 3H 4S', '2S 3D 4C 5H 7S', '5D 4D 3S 2S AC', '4S 5D 6C 7H 8S'],
        ['9S TD JC QH KS', '6S 5D 4C 3H 2S', 'AC 2C 3C 4C 6C', '3S 4D 5C 6H 7S', 'AD 3D 4S 5H 6C',
          '2H AH 4D 3S 5C', '5S 6D 7C 8H 9S', 'AS KD QC JH TS', '8D 9C TH JS QD', 'AH 2S 3D 4C KH'],
      ],
      nRandom: 4, seed: 143,
    }),
  },
  {
    id: 'straight-flush-draw',
    card: '??',
    title: 'One Card Short',
    difficulty: 6,
    story: [
      'Under the black joker in the box is a second one, printed in every colour at once. It is just as wild, and it counts as every suit, so it never spoils a flush. The plain joker has no suit at all and spoils any flush it joins.',
      'Sal\'s uncle, still waiting on his royal flush, has a game for the new Owner: four-card hands that are one card short. A hand wins if one wild card would make it a straight flush: four cards of one suit inside a run of five. Aces high or low.',
    ],
    brief: 'Four-card hands. Pay out every hand that one wild card would turn into a five-card straight flush.',
    handSize: 4,
    floor: floorOf(hexRect(-2, 2, -7, 5), F2, [[0, 1]]),
    fixed: F2,
    croupiers: paletteThrough('hand'),
    warRules: ['high', 'top'],
    specialCards: ['?', '??'],
    pays: draw,
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [
        ['5S 6S 7S 8S', '5S 6S 8S 9S', '5S 7S 9S JS', '5S 6S 7S 8D', 'JH QH KH AH', 'AH 2H 3H 4H', 'AH 2H 3H 5H',
          'QH KH AH 2H', 'AD 2D 4D 5D', 'AD 3D 5D 6D', '9C TC JC KC', '9C JC QC KC', '8C 9C JC QC'],
        ['2S 3S 4S 6S', '2S 4S 6S 8S', 'TD JD QD AD', 'TD JD QD KD', '3C 4C 5C 6H', '6H 7H 8H TH', '6H 7H 9H TH',
          '4D 6D 7D 9D', 'AS KS QS 9S', '7C 8D 9C TC', '2C 3C 4C 5C', 'KD QD JD 9D', '3H 5H 6H 7H'],
      ],
      nRandom: 4, seed: 152,
    }),
  },
];

// Par, from the reference solutions in solutions/levels/ (croupiers including
// shoes; rounds totalled over the level's tests). test/levels.js checks these
// exactly; `node tools/write-solutions.js floor --par` rewrites this table
// from the recipes in tools/level-specs/floor.js.
// BEGIN PAR
const PAR = {
  'opening-night': { croupiers: 3, rounds: 33 },
  'around-the-bar': { croupiers: 7, rounds: 45 },
  'two-tables': { croupiers: 4, rounds: 57 },
  'hearts-only': { croupiers: 3, rounds: 55 },
  'seeing-red': { croupiers: 4, rounds: 69 },
  'standing-room': { croupiers: 10, rounds: 104 },
  'black-tie': { croupiers: 7, rounds: 76 },
  'back-to-back': { croupiers: 9, rounds: 88 },
  'next-door': { croupiers: 7, rounds: 75 },
  'either-or': { croupiers: 5, rounds: 84 },
  'pair-night': { croupiers: 3, rounds: 60 },
  'inside-seven': { croupiers: 5, rounds: 82 },
  'beat-the-dealer': { croupiers: 4, rounds: 69 },
  'ace-in-the-hole': { croupiers: 4, rounds: 52 },
  'inside-bet': { croupiers: 5, rounds: 60 },
  'new-rules': { croupiers: 4, rounds: 53 },
  'third-time-lucky': { croupiers: 2, rounds: 49 },
  'the-wheel': { croupiers: 6, rounds: 63 },
  'straight-flush-draw': { croupiers: 5, rounds: 86 },
};
// END PAR
finishChapter(LEVELS, PAR);
