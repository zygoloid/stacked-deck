// Chapter 4 (spades): The House Always Wins. Memory (a shoe that deals once,
// the champion loop), burn, shoe decks as sequences (Third Time Lucky),
// stream-gating doors (Velvet Rope, Full House), hand-tagging (Pulling Rank),
// sort and hand, flushes regrouped across hands and house hearts paid for
// spades, windows, then the big machines: Jacks or Better and House Record.
// See docs/campaign.md for the plan.
import {
  hexRange, hexRect, makeTests, dealtTests, floorOf, source, desk, E, NW, NE,
  hv, high, one, spadesOf, countOf, paletteThrough, finishChapter,
} from './shared.js';
import { SUITS, fullDeck, shuffled, rankOf, suitOf, largestSet, rankCounts, isFlush, isStraight } from '../cards.js';

const seated = (at, out, seat) => ({ ...source(at, out), seat });
const L1 = [source([-2, 0], E), desk([1, 0])];
const L2 = [source([0, 0], E), desk([3, 0])];
const L3 = [source([-2, 0], E), desk([1, 0])];
const L4 = [source([-3, 0], E), desk([2, 0])];
const L5 = [seated([-3, -1], E, 0), seated([-3, 2], E, 1), seated([-3, 0], E, 2), desk([2, -1])];
const L6 = [source([0, 0], E), desk([1, -1])];
const L7 = [source([-4, 0], E), desk([4, 0])];
const L8 = [source([1, 1], NE), desk([1, -1])];
const L9 = [source([-3, 0], E), desk([0, -1])];
const L10 = [source([-3, 0], E), desk([1, 0])];
const L11 = [source([-3, 0], E), desk([2, 0])];
const L12 = [source([-4, 0], E), desk([-2, 0])];
const L13 = [source([0, 0], NW), desk([-1, -2])];

const ALL = ['high', 'top'];
const last = (before) => before[before.length - 1];
const shape = (h) => [...rankCounts(h).values()].sort().join();
function velvetRope(inputs) {
  const qs = [[], []], calls = [];
  inputs.forEach((h, i) => {
    if (!h) return;
    if (i % 3 < 2) qs[i % 3].push(h);
    else calls.push(rankOf(h[0]) === 'A' ? 0 : 1);
  });
  const idx = [0, 0];
  return calls.map((s) => qs[s][idx[s]++]);
}
function velvetDeals(rand, nTests) {
  return Array.from({ length: nTests }, () => {
    const deck = shuffled(fullDeck(), rand);
    const aces = deck.filter((c) => rankOf(c) === 'A');
    const twos = deck.filter((c) => rankOf(c) === '2');
    const rest = deck.filter((c) => rankOf(c) !== 'A' && rankOf(c) !== '2');
    const nA = 1 + Math.floor(rand() * 4);
    const nB = Math.max(1, Math.min(4, 6 + Math.floor(rand() * 3) - nA));
    const tickets = shuffled([...aces.slice(0, nA), ...twos.slice(0, nB)], rand);
    const aHands = Array.from({ length: nA }, (_, i) => rest.slice(3 * i, 3 * i + 3));
    const bHands = Array.from({ length: nB }, (_, i) => rest.slice(3 * (nA + i), 3 * (nA + i) + 3));
    const out = [];
    for (let k = 0; k < tickets.length; k++) out.push(aHands[k] ?? null, bHands[k] ?? null, [tickets[k]]);
    return out;
  });
}
const velvetFixed = (calls, aList, bList) => {
  const out = [];
  for (let k = 0; k < calls.length; k++) out.push(aList[k] ?? null, bList[k] ?? null, calls[k]);
  return out;
};
function suited3Deals(rand, nTests) {
  return Array.from({ length: nTests }, () => {
    const deck = shuffled(fullDeck(), rand);
    const hands = [];
    for (const s of SUITS) {
      const sc = deck.filter((c) => suitOf(c) === s);
      for (let k = 0; k < 3; k++) hands.push(sc.slice(3 * k, 3 * k + 3));
    }
    return shuffled(hands, rand);
  });
}
// Every five cards of one suit, in the order played (top card first), as
// one hand; leftovers are never paid.
function flushesOf(inputs) {
  const piles = {}, out = [];
  for (const c of inputs.flat()) {
    const pile = (piles[suitOf(c)] ??= []);
    pile.push(c);
    if (pile.length === 5) out.push(pile.splice(0));
  }
  return out;
}
const jacksOrBetter = (h) => isStraight(h) || isFlush(h) || largestSet(h) >= 3 || shape(h) === '1,2,2' ||
  (shape(h) === '1,1,1,2' && h.some((c) => countOf(h, rankOf(c)) === 2 && hv(c) >= 11));

export const LEVELS = [
  {
    id: 'hot-streak',
    title: 'Hot Streak',
    difficulty: 5,
    story: [
      'Two blocks down the street the neon has gone dark. The Golden Palms closed last week, and its humbled owner now deals Tuesdays on your floor, still muttering that he never saw it coming. Under the tray, in faded violet ribbon, the Owner\'s note says only: "The house remembers."',
      'Single cards. A card wins if it beats the card played just before it: aces high, and a tie is no good. The first card of the night has nothing to beat, so it never wins.',
    ],
    brief: 'Pay out every card that beats the card played just before it.',
    handSize: 1,
    floor: floorOf(hexRange(2, [-1, 0]), L1),
    fixed: L1,
    croupiers: paletteThrough('deal'),
    warRules: ALL,
    pays: (h, before) => before.length > 0 && hv(h[0]) > hv(last(before)[0]),
    tests: makeTests({
      handSize: 1, handsPerTest: 16,
      fixed: [one('AS KS AD 2C 3C 3D 4H 2H AH KH'), one('2S 3S 4S 5S 6S 7S 8S 9S TS JS QS KS AS'), one('KD')],
      nRandom: 3, seed: 121,
    }),
  },
  {
    id: 'high-roller',
    title: 'High Roller',
    difficulty: 5,
    story: [
      'With The Golden Palms shuttered, the mayor has moved his evening supper table to your room. He likes records: a five-card hand wins if its high card ties or beats the high card of every hand before it tonight.',
      'He keeps his own tally on a linen napkin, glancing respectfully toward the dark upstairs gallery between deals. Your floor keeps a cleaner tally on the baize.',
    ],
    brief: 'Five-card hands. Pay out every hand whose high card ties or beats every earlier hand\'s high card.',
    handSize: 5,
    floor: floorOf(hexRange(2, [1, 0]), L2),
    fixed: L2,
    croupiers: paletteThrough('deal'),
    warRules: ALL,
    pays: (h, before) => before.every((b) => high(h) >= high(b)),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['2S 3S 4S 5S 7S', '8D 3D 4C 5C 6C', '2D 3H 4H 5H 6H', '8S 2C 3C 4D 5D',
        'KS 2H 3D 6D 7D', 'QS JS TS 9S 8H', 'KH 9D TD JD 7C', 'AS 9C TC JC QC', 'AH 2S 3S 4S 5S', 'KC QC JC TC 8C']],
      nRandom: 4, seed: 122,
    }),
  },
  {
    id: 'burn-card',
    title: 'Burn Card',
    difficulty: 3,
    story: [
      'The Palms\' former owner brought one good habit across the street: before every deal he burns a card, sliding it off the top of the pack where nobody can use it. The note on the tray approves — anything that smells like old-house ritual keeps the syndicates polite.',
      'Your new croupier burns: the top card to one port, the rest of the hand to the other. Tonight a five-card hand wins if its second card beats a 10. Aces are high, and a tie is a loss.',
    ],
    brief: 'Five-card hands. Pay out every hand whose second card (from the top) beats a 10.',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -5, 4), L3),
    fixed: L3,
    croupiers: paletteThrough('burn'),
    warRules: ALL,
    pays: (h) => hv(h[1]) > 10,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['2S JD 3C 4H 5S', 'JS 2D 3C 4H 5S', '2S TD JC QH KS', '9S AD 2C 3H 4S', 'AS 9D KC QH JS',
        'KS QD 2C 3H 4S', '3S KD AC AH AS', 'QS TS 9S 8S 7S', 'TD JS 2H 2D 2C', '5H 4H 3H 2H AH']],
      nRandom: 4, seed: 141,
    }),
  },
  {
    id: 'lucky-three',
    title: 'Third Time Lucky',
    difficulty: 5,
    story: [
      'The mayor is superstitious about threes, and tonight he is counting cards inside the hands as well as the hands themselves. On the first hand of the night the house pays out its top card, on the second hand its second card, and on the third hand its third card.',
      'Then the count goes back to one: first card on the fourth hand, second on the fifth, third on the sixth, and so on until closing time. The rest of each hand stays on the carpet.',
    ],
    brief: 'Five-card hands. Pay out the 1st (top) card of the 1st hand, the 2nd card of the 2nd hand, the 3rd card of the 3rd hand, then repeat (1st, 2nd, 3rd, ...) all night.',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -7, 5), L4),
    fixed: L4,
    croupiers: paletteThrough('burn'),
    warRules: ALL,
    expected: (inputs) => inputs.map((h, i) => [h[i % 3]]),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['AS 2D 3C 4H 5S', '6D 7C 8H 9S TD', 'JC QH KS AD 2C', '3H 4S 5D 6C 7H', '8S 9D TC JH QS',
          'KD AC 2H 3S 4D', '5C 6H 7S 8D 9C', 'TH JS QD KC AH', '2S 4C 6S 8C TS'],
        ['KH JD 9C 7H 5S', '2D 4C 6H 8S TD', 'AC 3H 5D 7C 9H', 'QS JC TH 9S 8D'],
      ],
      nRandom: 4, seed: 148,
    }),
  },
  {
    id: 'velvet-rope',
    title: 'Velvet Rope',
    difficulty: 5,
    story: [
      'A crimson velvet rope hangs across the back room now, and a doorman waits to unhook it so the city\'s power-brokers queue in turn. Players A and B have lined up at separate tables with three-card hands, and neither moves until the doorman calls their table.',
      'Player C is the doorman, dealing one card at a time: an ace waves the next hand from table A through to the chip desk, and a 2 waves the next hand from table B through. Every hand from A and B is paid in the exact order the doorman called for it.',
    ],
    brief: 'Three seated players. Players A and B hold three-card hands; player C deals single aces and 2s. For each ace from C, pay out A\'s next hand; for each 2 from C, pay out B\'s next hand, in C\'s exact order.',
    handSize: [1, 3],
    inOrder: true,
    floor: floorOf(hexRect(-3, 3, -7, 6), L5),
    fixed: L5,
    croupiers: paletteThrough('burn'),
    warRules: ALL,
    expected: velvetRope,
    tests: dealtTests({
      deal: velvetDeals,
      fixed: [
        velvetFixed(['AS', '2S', 'AD', '2D', 'AC', '2C', 'AH', '2H'],
          ['3S 4S 5S', '6D 7D 8D', '9C TC JC', 'QH KH 3H'],
          ['4D 5C 6H', '7S 8H 9D', 'TS JD QC', 'KS 3C 4H']),
        velvetFixed(['2S', '2D', '2C', '2H', 'AS', 'AD', 'AC'],
          ['3S 5D 7C', '9H JS KD', '4C 6S 8H'],
          ['TD QC KH', '3D 5S 7H', '8C TS JD', '4H 6D 9S']),
        velvetFixed(['AS', 'AD', '2C', 'AC', 'AH'],
          ['3S 4D 5C', '6H 7S 8D', '9C TH JS', 'QD KC 3H'],
          ['TS JH QC']),
      ],
      nRandom: 4, seed: 149,
    }),
  },
  {
    id: 'full-house',
    title: 'Full House',
    difficulty: 8,
    story: [
      'The city council now caucuses in your back room, tucked between the bolted mahogany bar and the string quartet. To mark the occasion, the house pays a full house: three of a kind plus a pair. Four of a kind is not a full house, and neither is two pair.',
      'Enzo Vellani swears there is a full house in every deck. Your floor intends to pay out exactly as many as there are.',
    ],
    brief: 'Five-card hands. Pay out every full house (three of a kind plus a pair).',
    handSize: 5,
    floor: floorOf(hexRect(-3, 1, -1, 12), L6),
    fixed: L6,
    croupiers: paletteThrough('burn'),
    warRules: ALL,
    pays: (h) => shape(h) === '2,3',
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['2S 2D 2C 3S 3D', 'KS KD KC KH QS', '4S 4D 4C 5S 6D', '7S 7D 8S 8D 9C',
          'TS TD JS QS KD', 'AS AD AC 9H 9S', '2H 3H 4H 5H 6H', 'JC JD JH QC QD'],
        // back-to-back trips, to catch verdicts overtaking each other
        ['2S 2D 2C 3S 3D', '4S 4D 4C 5S 6D', '7S 7D 7C 8S 8D', '9S 9D 9C TS JD',
          'QS QD QC KS KD', 'AS AD AC 3C 4C', '5D 5C 5H 6S 6C', 'JS JC JH 8C 9H',
          'TD TC TH KC KH', '2H 4H 6H 8H TH'],
        // full houses each followed by a hand that fails fast
        ['2S 2D 2C 3S 3D', '4H 5H 6C 7D 9S', 'KS KD KC QS QD', '8S 8D 9H TC JC',
          '5S 5D 5C 6S 6D', 'AH 3H 7C 9D JS', '9S 9D 9C 4S 4D', '2H 2C TH JD QC',
          'JS JD JH 7S 7D', 'AC KH 3C 6H 8D'],
      ],
      nRandom: 4, seed: 123,
    }),
  },
  {
    id: 'pulling-rank',
    title: 'Pulling Rank',
    difficulty: 7,
    story: [
      'With the council, the mayor, Commissioner Pryce and two crime families sharing the back room, somebody had to settle who sits nearer the bar. They went by the suit order on a fresh pack of cards: spades outrank diamonds, diamonds outrank clubs, and clubs outrank hearts.',
      'Three-card hands, each hand all one suit. Pay out every hand whose suit outranks the suit of the hand played just before it. Equal suits lose, and the first hand of the night has nobody to pull rank on, so it never wins.',
    ],
    brief: 'Three-card hands, each all one suit. Suits rank ♠ > ♦ > ♣ > ♥: pay out every hand whose suit strictly outranks the previous hand\'s suit. (The first hand never wins.)',
    handSize: 3,
    floor: floorOf(hexRect(-3, 3, -9, 9), L7),
    fixed: L7,
    croupiers: paletteThrough('burn'),
    warRules: ALL,
    pays: (h, before) => before.length > 0 && SUITS.indexOf(suitOf(h[0])) < SUITS.indexOf(suitOf(last(before)[0])),
    tests: dealtTests({
      deal: suited3Deals,
      fixed: [
        ['2H 5H 9H', '3C 6C TC', '4D 7D JD', '5S 8S QS', 'AS KS JS', 'AD KD QD', 'AC KC QC', 'AH KH QH', '2S 3S 4S'],
        ['KS QS JS', '2H 3H 4H', '5H 6H 7H', '2D 3D 4D', '5C 6C 7C', '8D 9D TD', '2C 3C 4C', '5S 6S 7S'],
        ['4C 8C QC', '2D 6D TD'],
      ],
      nRandom: 4, seed: 150,
    }),
  },
  {
    id: 'calling-card',
    title: 'Calling Card',
    difficulty: 6,
    story: [
      'The Vellanis and the Kesslers have buried their feud under your roof. Both crews now keep the peace for the house, and both tuck a spade into their hatbands, tipping their brims politely at the cash desk as they pass. Pay any five-card hand that holds a spade.',
      'A new croupier sorts a hand into new deck order, the way a fresh pack comes out of the box: spades ace to king, then diamonds ace to king, then clubs and hearts from king down to ace.',
    ],
    brief: 'Five-card hands. Pay out every hand that holds at least one spade.',
    handSize: 5,
    floor: floorOf(hexRect(-4, 2, -1, 9), L8),
    fixed: L8,
    croupiers: paletteThrough('sort'),
    warRules: ALL,
    pays: (h) => spadesOf(h).length > 0,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['KS 2H 3D 4C 5H', '2H 3H 4D 5C 6C', 'AH KD QC JH TD', '9D 9C 9H 2S 3D', 'AS KS QS JS TS',
          '2D 3D 4D 5D 6D', 'KC QC JC TC 9C', '6H 7H 8H 9H 2S'],
        // back-to-back spades and no-spades, to catch overtaking verdicts
        ['AS 2H 3D 4C 5H', '2H 3H 4D 5C 6C', '3S 4H 5D 6C 7H', '4H 5H 6D 7C 8C',
          '5S 6H 7D 8C 9H', '6H 7H 8D 9C TC', '7S 8S 9S TS JS', '8H 9H TD JC QC'],
        ['AS 2H 3D 4C 5H', '3S 4H 5D 6C 7H', '5S 6H 7D 8C 9H', '7S 8S 9S TS JS',
          '2H 3H 4D 5C 6C', '4H 5H 6D 7C 8C', '6H 7H 8D 9C TC', '8H 9H TD JC QC'],
      ],
      nRandom: 4, seed: 124,
    }),
  },
  {
    id: 'suit-yourself',
    title: 'Suit Yourself',
    difficulty: 4,
    story: [
      'At nine sharp Dmitri opens a wider ledger — ruled in the same neat script as the bank trust\'s monthly receipts — with one column for each suit. Every card played tonight goes into its suit\'s column, in the order it was played, top card first, and every time a column reaches five cards, those five are paid out as one flush, however many hands they came from.',
      'Then that column starts again, and any cards left in a column at closing time stay with the house. Dmitri calls it long-term bookkeeping; the Owner\'s note calls it accounting.',
      'Your newest croupier collects cards until she holds as many as you tell her, then deals the first of them out as one hand and keeps the rest for the next.',
    ],
    brief: 'Five-card hands. Every time five cards of one suit have been played (since that suit last paid), pay out those five as one hand. Cards count in the order played, top card first.',
    handSize: 5,
    floor: floorOf(hexRect(-3, 3, -7, 5), L9),
    fixed: L9,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    expected: flushesOf,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        // flushes as dealt, and flushes that take several hands to build
        ['2S 3S 4S 5S 6S', 'AH 2D 3C 4H 5D', '7H 8H 9H TH 6D', 'JS QS KS AS 7D', '8D 9D 2C 3C 4C',
          'TD 5C 6C 7C 8C', 'AC TS JD QD KD', '9C 2H 3H 4D 5H'],
        // one suit only, then nothing completes
        ['AS 2S 3S 4S 5S', '6S 7S 8S 9S TS', 'JS QS KS AH 2H', '3H 4D 5C 6H 7D'],
        ['AH KD QC JS 2H'],
      ],
      nRandom: 4, seed: 155,
    }),
  },
  {
    id: 'change-of-heart',
    title: 'Change of Heart',
    difficulty: 6,
    story: [
      'Tonight is Old Thursday\'s real birthday, and both families have chipped in for the room\'s oldest regular. Every spade played tonight is changed at the chip desk for the heart of the same rank out of the house\'s own cards: a 7 of hearts for a 7 of spades, an ace for an ace, all stacked at Table 4.',
      'The spades stay with the house, and every other card is just a card. Thursday turns the ace of hearts over in his fingers and murmurs that he swore off spades thirty winters ago — then catches your eye and covers the slip with a mild cough.',
    ],
    brief: 'Single cards. For every spade played, pay out the heart of the same rank (a house card). Nothing else is paid.',
    handSize: 1,
    floor: floorOf(hexRect(-3, 2, -7, 5), L10),
    fixed: L10,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    expected: (inputs) => inputs.filter((h) => suitOf(h[0]) === 'S').map((h) => [`${rankOf(h[0])}H`]),
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [
        one('AS KS 7S 2H 7H 2S QD TS 3C'),
        one('AH 2D 3C 4H 5D'),
        one('KS QS JS TS 9S 8S 7S 6S 5S 4S 3S 2S AS'),
        one('7S 7S 7D 7S'),
      ],
      nRandom: 4, seed: 156,
    }),
  },
  {
    id: 'next-in-line',
    title: 'Next in Line',
    difficulty: 6,
    story: [
      'The mayor\'s napkin has grown a new column. A single card wins if it is next in rank to the card played just before it, one up or one down: a 9 after an 8 or a 10.',
      'The ace sits next to both the 2 and the king, but the king and the 2 are not neighbours, and a card is never next to itself. The first card of the night is compared with a 7, because the Owner\'s note says so.',
    ],
    brief: 'Pay out every card one rank above or below the card before it (the first card is compared with a 7).',
    handSize: 1,
    floor: floorOf(hexRect(-2, 2, -7, 5), L11, [[0, 1]]),
    fixed: L11,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    pays: (h, before) => isStraight([h[0], before.length ? last(before)[0] : '7C']),
    tests: makeTests({
      handSize: 1, handsPerTest: 20,
      fixed: [
        one('8S 9S TD JC QH KS AS 2D 3C 3H 2S KD AH QS QD JD 2H'),
        one('7S 7D 6C 5H 5S AS KH 2C AD 2H'),
        one('6D'), one('KC'),
      ],
      nRandom: 4, seed: 147,
    }),
  },
  {
    id: 'jacks-or-better',
    title: 'Jacks or Better',
    difficulty: 9,
    story: [
      'The Palms\' former owner offers one last prized possession at scrap price: a gleaming video poker cabinet. The doormen wheel it beside the bar for an afternoon; overnight it is hauled out to the alley "on the Owner\'s principle" — wires can be tapped and chips can be rigged, whereas croupiers who each know one honest move give nothing away.',
      'Jacks or Better: a five-card hand wins with a pair of jacks or better (jacks, queens, kings or aces), two pair, three of a kind, a straight (aces high or low), a flush, a full house, four of a kind or a straight flush. A pair of tens wins nothing.',
    ],
    brief: 'Five-card hands. Pay out a pair of jacks or better, two pair, trips, a straight, a flush, a full house, quads or a straight flush.',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -8, 7), L12),
    fixed: L12,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    pays: jacksOrBetter,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['JS JD 2C 5H 9S', 'TS TD 2C 5H 9S', 'AS AD 3C 6H 8S', '2S 2D 3C 3H 9S', '4S 4D 4C 8H KS',
          'AS 2D 3C 4H 5S', 'TS JD QC KH AS', '2H 6H 9H JH KH', 'QS QD QC 7H 7S', '9S 9D 9C 9H 2S'],
        ['5D 6D 7D 8D 9D', '2S 5D 9C JH KS', 'KS KD 3C 6H 8S', '3S 3D 7C 7H QS', '9S TD JC QH 2S',
          'QH QC 4D 8S AS', 'AC KC QC JC TC', '7S 7D 4C 2H 9S', '2C 3D 4H 5S 7C', 'JH JC TD TS 3H'],
        // pairs that need a closer look, back to back: high pairs and two pair, then low pairs
        ['JS JD 2C 5H 9S', 'QS QD 2C 5H 9S', '2S 2D 3C 3H 9S', 'KS KD 3C 6H 8S', 'AS AD 3C 6H 8S',
          '4S 4D 9C 9H KS', '2H 2C 5D 9S KD', '3H 3C 6D TS QD', '9H 9C 4D 7S KD', 'TH TC 3D 6S 8D'],
        // alternating with hands that fail fast or pay at once
        ['JS JD 2C 5H 9S', '2S 5D 9C JH KS', 'TH TC 3D 6S 8D', '2H 6H 9H JH KH', 'QS QD 2C 5H 9S',
          '4S 4D 4C 8H KS', '9H 9C 4D 7S KD', '3S 7D 9C JH KD', '2S 2D 3C 3H 9S', 'AS 2D 3C 4H 5S'],
      ],
      nRandom: 4, seed: 148,
    }),
  },
  {
    id: 'house-record',
    title: 'House Record',
    difficulty: 10,
    story: [
      'Tonight the riverfront belongs to The Stacked Deck. The mayor, Commissioner Pryce, the council and both families sit shoulder to shoulder at one table for House Record: a five-card hand wins if its largest set ties or beats the largest set of every hand before it.',
      'Long after closing, when the street is empty, you lock the front doors and reach under the counter for your portable typewriter with the violet ribbon and your father\'s dusty box of Ace-of-Spades seals. Thirty winters ago he left you somewhere safe far upriver with a pack of cards he told you never to shuffle, then vanished into the river rather than wash dirty money through his tables for these same families. You came back under another name to take their money across clean tables in his old room — bolting the bar over his locked floor safe, and typing directives from an unseen Owner upstairs so the men who destroyed him would jump at his ghost. Then your hand stops cold. Waiting under the cash tray is a heavy cream envelope you did not type, sealed with a vintage ace of spades and addressed in his living handwriting.',
    ],
    brief: 'Five-card hands. Pay out every hand whose largest set ties or beats every earlier hand\'s.',
    handSize: 5,
    floor: floorOf(hexRect(-8, 0, -6, 9), L13),
    fixed: L13,
    croupiers: paletteThrough('hand'),
    warRules: ALL,
    pays: (h, before) => before.every((b) => largestSet(h) >= largestSet(b)),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['2S 3S 4S 5S 7S', 'AS AD 3C 4C 5C', '9S 8S 7S 6S 4D', 'KS KD QS QD 2H',
          'TS TD TC 2C 3C', 'JS JD 4H 5H 6H', '8D 8C 8H 9C 9H', 'QC QH 6D 6C 7D'],
        ['3D 4D 5D 6D 8C', 'KS KD KC KH QS', 'AS AD AC 3C 4C', '7S 7D 7C 7H 2D',
          '9S 9D TS TD JS', 'QD QC QH JD JC'],
      ],
      nRandom: 4, seed: 125,
    }),
  },
];

// Par, from the reference solutions in solutions/levels/ (croupiers including
// shoes; rounds totalled over the level's tests). test/levels.js
// checks these exactly; `node tools/write-solutions.js spades --par` rewrites
// this table from the recipes in tools/level-specs/spades.js.
// BEGIN PAR
const PAR = {
  'hot-streak': { croupiers: 4, rounds: 80 },
  'high-roller': { croupiers: 4, rounds: 91 },
  'burn-card': { croupiers: 3, rounds: 55 },
  'lucky-three': { croupiers: 13, rounds: 83 },
  'velvet-rope': { croupiers: 12, rounds: 85 },
  'full-house': { croupiers: 13, rounds: 433 },
  'pulling-rank': { croupiers: 29, rounds: 132 },
  'calling-card': { croupiers: 11, rounds: 212 },
  'suit-yourself': { croupiers: 9, rounds: 68 },
  'change-of-heart': { croupiers: 6, rounds: 696 },
  'next-in-line': { croupiers: 6, rounds: 133 },
  'jacks-or-better': { croupiers: 19, rounds: 147 },
  'house-record': { croupiers: 31, rounds: 637 },
};
// END PAR
finishChapter(LEVELS, PAR, 4);
