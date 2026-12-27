// Chapter 3 (clubs): House Rules. Copies of a hand (duplicate), sets,
// riffles on Upside Down (4♣), Commissioner Pryce's top-card regulation
// (5♣ to 8♣) and the deal it calls for, lifting the regulation on Four Sevens
// (9♣, where top-card and high-card War work together), Ace Count, and finally
// verdict cards: a copy decides, a released card carries the verdict, the
// original is paid at a gate. See docs/campaign.md for the plan.
import {
  hexRange, hexRect, makeTests, dealtTests, floorOf, source, desk, E,
  hv, high, spadesOf, paletteThrough, finishChapter,
} from './shared.js';
import { RANKS, fullDeck, shuffled, rankOf, rankCounts, largestSet } from '../cards.js';

const F1 = [source([-2, 0], E), desk([2, 0])];
const F2 = [source([-3, 0], E), desk([1, 0])];
const F3 = [source([-3, 0], E), desk([2, 0])];
const F4 = [source([-3, 0], E), desk([1, 0])];
const F5 = [source([-3, 0], E), desk([2, 0])];
const F6 = [source([-3, 0], E), desk([1, 0])];
const F7 = [source([-1, 0], E), desk([-2, -1])];
const F8 = [source([-3, 0], E), desk([3, 0])];
const F9 = [source([-4, 0], E), desk([3, -1])];
const F10 = [source([-3, 0], E), desk([1, -2])];
const F11 = [source([-2, -1], E), desk([3, -2])];
const F12 = [source([-4, -1], E), desk([3, -2])];
const F13 = [source([-3, -1], E), desk([3, -2])];

// Rank counts as a sorted shape, e.g. '1,2,2' for two pair.
const shape = (h) => [...rankCounts(h).values()].sort().join();
const paired = (h) => { const n = rankCounts(h); return h.filter((c) => n.get(rankOf(c)) >= 2); };
function beatsFourSevens(h) {
  const ls = largestSet(h);
  if (ls >= 5) return true;
  if (ls < 4) return false;
  const q = [...rankCounts(h).entries()].find(([, n]) => n === 4)[0];
  const v = hv(q + 'S');
  return v > 7 || (v === 7 && high(h) > 9);
}
function quadDeals(rand, nTests) {
  const FIVE_RANKS = RANKS.filter((r) => r !== '7');
  const QUAD_FOCUS = ['5', '6', '7', '7', '7', '8', '9', 'K', 'A'];
  return Array.from({ length: nTests }, () => {
    const pool = shuffled([...fullDeck(), ...fullDeck()], rand);
    // The house's hand (four 7s and a 9) has already been dealt from the shoe.
    for (const r of ['7', '7', '7', '7', '9']) {
      pool.splice(pool.findIndex((c) => rankOf(c) === r), 1);
    }
    const take = (pred) => { const i = pool.findIndex(pred); return i >= 0 ? pool.splice(i, 1)[0] : null; };
    const countInPool = (r) => pool.reduce((n, c) => n + (rankOf(c) === r ? 1 : 0), 0);
    const hands = [];
    for (let k = 0; k < 10; k++) {
      const roll = rand();
      const h = [];
      if (roll < 0.15) {
        const avail = FIVE_RANKS.filter((r) => countInPool(r) >= 5);
        if (avail.length) {
          const r = avail[Math.floor(rand() * avail.length)];
          for (let m = 0; m < 5; m++) h.push(take((c) => rankOf(c) === r));
        }
      } else if (roll < 0.65) {
        const avail = QUAD_FOCUS.filter((r) => countInPool(r) >= 4);
        if (avail.length) {
          const r = avail[Math.floor(rand() * avail.length)];
          for (let m = 0; m < 4; m++) h.push(take((c) => rankOf(c) === r));
          const kickRanks = r === '7' ? '6899TJA' : RANKS.join('');
          const kr = kickRanks[Math.floor(rand() * kickRanks.length)];
          const kx = take((c) => rankOf(c) !== r && rankOf(c) === kr) ?? take((c) => rankOf(c) !== r);
          if (kx) h.push(kx);
        }
      }
      while (h.length < 5) h.push(pool.pop());
      hands.push(shuffled(h, rand));
    }
    return hands;
  });
}

export const LEVELS = [
  {
    id: 'upper-hand',
    title: 'Upper Hand',
    difficulty: 4,
    story: [
      'Two blocks down the street, The Golden Palms opened last night with brass bands, blinking cabinets and free shrimp, and half your regulars wandered over for a look. Under the cash tray, in that same faded violet ribbon, the morning\'s card says only: "Be generous."',
      'Tonight\'s house game: a five-card hand wins if its highest card is one of its top two cards. If the highest rank turns up twice, one of them in the top two is enough. A new croupier makes perfect copies of a hand.',
    ],
    note: 'Be generous.',
    brief: 'Five-card hands. Pay out every hand whose highest card is one of its top two cards (ties count).',
    handSize: 5,
    floor: floorOf(hexRange(2), F1),
    fixed: F1,
    croupiers: paletteThrough('duplicate'),
    pays: (h) => Math.max(hv(h[0]), hv(h[1])) >= high(h),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['AS 2D 3C 4H 5S', '2D AS 3C 4H 5S', '2D 3C AS 4H 5S', '2D 3C 4H 5S AS', 'KS 2D KH 3C 4H',
          '2D 3C KH KS 4H', 'KS 2D AC 3H 4S', '9S 9D 9C 2H 3S', '7S 7D 2C 3H 4S', 'TS 2D 3C 4H JS'],
        // winners back to back, then losers back to back
        ['AS KS 2D 3D 4D', 'KH AH 2C 3C 4C', 'QS 2H 3H 4H 5H', '2S QD 3S 4S 5S', 'JC 9C 8C 7C 6C',
          '2C 3C JD 4H 5H', '3S 4D 5C AD 2H', '6S 7S 8S 9S TS', '2H 3H 4H 5H KC', '4C 5D 6H 7S 8C'],
      ],
      nRandom: 4, seed: 140,
    }),
  },
  {
    id: 'high-spade',
    title: 'High Spade',
    difficulty: 6,
    story: [
      'Today\'s proclamation names it the Owner\'s birthday, though nobody on the staff knows the date. You pin the morning\'s Ace-of-Spades card over the cash desk: tonight any five-card hand whose best card is a spade wins.',
      'If the best rank is shared, a spade holding it is enough. From Table 4, Old Thursday lifts his glass straight at you across the room, and by ten o\'clock the shrimp-hunters are drifting home.',
    ],
    brief: 'Five-card hands. Pay out every hand where no card outranks its best spade.',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -7, 3), F2),
    fixed: F2,
    croupiers: paletteThrough('duplicate'),
    pays: (h) => spadesOf(h).length > 0 && high(spadesOf(h)) >= high(h),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['AS 2H 3D 4C 5H', 'KH KS 2D 3C 4D', 'KH QS 2D 3C 4D', '2H 3H 4D 5C 6C', '2S 2H 2D 2C 3H',
          '2S 3H 4D 5C 6S', 'AH AS KS QS JS', 'AD KS QS JS TS', '7S 3H 4D 5C 6D', '9H 8D 7C 6H 5S'],
        // winners back to back, then losers (with and without spades)
        ['AS 2H 3D 4C 5H', 'KS 2D 3C 4H 5D', '9S 9H 2D 3C 4C', '6S 2S 3H 4D 5C', 'QS JS TS 9S 8S',
          'AH KS 2D 3C 4D', '2H 3H 4D 5C 6C', 'JD TS 2C 3H 4S', '9H 8D 7C 6H 5D', 'KC QS JS TS 9S'],
      ],
      nRandom: 4, seed: 141,
    }),
  },
  {
    id: 'top-pair',
    title: 'Top Pair',
    difficulty: 6,
    story: [
      'The Golden Palms has started paying pairs at noisy electronic tables. The Owner\'s typed reply on the tray is Top Pair: a five-card hand wins if it holds a pair or better and its highest card is part of its biggest set.',
      'Two pair counts both pairs as the set; a full house counts only the three of a kind. A new croupier pulls out exactly that set: every card of the most common rank, or ranks, one way, and the rest the other.',
    ],
    brief: 'Five-card hands. Pay out every hand with a pair or better whose highest card is part of its largest set.',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -7, 5), F3),
    fixed: F3,
    croupiers: paletteThrough('set'),
    pays: (h) => {
      const counts = rankCounts(h);
      const max = Math.max(...counts.values());
      return max >= 2 && high(h.filter((c) => counts.get(rankOf(c)) === max)) === high(h);
    },
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['KS KD 2C 3H 4S', '2S 2D KC 3H 4S', 'AS AD KC KH 2S', 'KS KD AC 2H 2S', 'QS QD 9C 9H KS',
          '9S 9D 9C KH KS', 'KS KD KC 9H 9S', '5S 5D 5C 5H KS', 'AS KD QC JH 9S', 'AS AD AC 4H 2D'],
        // winners back to back, then losers that need the set to decide
        ['AS AD 2C 3H 4S', 'KS 2D KC 3H 4S', 'QS QD 2C 2H 3S', 'JS 2D 3C 4H JD', 'TS TD TC 2H 3S',
          '2S 2D AC 3H 4S', '3S 3D 3C KH 2S', 'JS JD QC QH AS', '5S 5D 5C 5H 6S', '4S 4D 2C 2H 9S'],
      ],
      nRandom: 4, seed: 142,
    }),
  },
  {
    id: 'upside-down',
    title: 'Upside Down',
    difficulty: 4,
    story: [
      'The Kessler crew still prefer human hands they can watch, and on Sundays they bring an old coal-yard mechanic who deals off the bottom of the pack. He asks for every five-card hand to reach him upside down, so the card he deals first is the one that came last.',
      'Tonight the chip desk pays every five-card hand in reverse order: bottom card on top, top card at the bottom, and the cashier checks the order of every card.',
      'A new croupier riffles a hand: it splits the hand in half and interleaves the halves perfectly. You choose the shuffle: an out-shuffle keeps the top card on top; an in-shuffle does not.',
    ],
    brief: 'Five-card hands. Pay out every hand upside down: its cards in reverse order, the bottom card on top. (Order counts.)',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -7, 5), F4),
    fixed: F4,
    croupiers: paletteThrough('inshuffle'),
    expected: (inputs) => inputs.map((h) => [...h].reverse()),
    ordered: true,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['2S 3D 4C 5H 6S', 'AS KD QC JH TS', '7S 7D 7C 7H 2S', 'AH 2H 3H 4H 5H', 'KS 2D KC 3H KD',
        '9S 8D 7C 6H 5S', 'JS 2D 3C 4H JD', 'QS QD 2C 3H 4S']],
      nRandom: 4, seed: 144,
    }),
  },
  {
    id: 'bottom-dealer',
    title: 'Bottom Dealer',
    difficulty: 4,
    story: [
      'Fresh from lunch at The Golden Palms, City Gaming Commissioner Pryce drops by expecting a matching brown envelope from your mysterious Owner, and leaves stone-faced with only a fruit basket after you blame upstairs accounting. By five o\'clock his clerk nails a new regulation to your door: until further notice, War is played by the top card only. Your War croupiers look only at the first card of each hand.',
      'Across the room, Old Thursday eyes Pryce\'s signature on the notice with old distaste. Rather than appeal, the evening\'s note under the tray thumbs its nose at the rule: four-card hands, paying every hand whose bottom card beats a 10.',
    ],
    brief: 'Four-card hands. Pay out every hand whose bottom card beats a 10. (Top-card War only.)',
    handSize: 4,
    floor: floorOf(hexRect(-2, 2, -7, 5), F5),
    fixed: F5,
    croupiers: paletteThrough('inshuffle'),
    warRules: ['top'],
    pays: (h) => hv(h[3]) > 10,
    tests: makeTests({
      handSize: 4, handsPerTest: 13,
      fixed: [['2S 3S 4S JS', '2H 3H 4H AH', 'KD KC KH 9D', '2C 3C AC 4C', 'AD KD QD TD', 'TS 2D 3C QH', 'QS 2D 3C 4H',
        '2S KD 3C 4H', 'AS 2S 3S 4S', 'JC 2D 3H TS', '5S 6S 7S KS', '9C 8C 7C 6C', 'KH QH JH AS']],
      nRandom: 4, seed: 143,
    }),
  },
  {
    id: 'second-fiddle',
    title: 'Second Fiddle',
    difficulty: 5,
    story: [
      'Word spreads fast that the house didn\'t fold under Pryce\'s notice, and even the string quartet comes back from The Golden Palms, though the second violin still nurses a grievance. To keep harmony on the bandstand, tonight\'s game is his: a five-card hand wins if its top card beats the card just below it.',
      'Aces high, and a tie goes to the house, as always. The first violin finds the whole evening hilarious.',
    ],
    brief: 'Five-card hands. Pay out every hand whose top card beats its second card. (Top-card War only.)',
    handSize: 5,
    floor: floorOf(hexRect(-2, 2, -7, 5), F6),
    fixed: F6,
    croupiers: paletteThrough('inshuffle'),
    warRules: ['top'],
    pays: (h) => hv(h[0]) > hv(h[1]),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['KS 2D 3C 4H 5S', '2S KD 3C 4H 5S', '7S 7D 2C 3H 4S', 'AS KD 2C 3H 4S', 'KS AD 2C 3H 4S',
          '3S 2D AC KH QS', '5S 4D 6C 7H 8S', '9S TD 2C 3H 4S', '2S 3D 4C 5H AS', 'AH 2H 3H 4H 5H'],
        // winners back to back, then losers, then alternating
        ['AS 2D 3C 4H 5S', 'KS QD 2C 3H 4S', '9S 8D AC KH QS', '3S 2D 4C 5H 6S', '2S 3D 4C 5H 6S',
          'QS KD AC 2H 3S', '5S 5D 2C 3H 4S', 'JS 2D 3C 4H 5S', '2H JH 3C 4C 5C', 'TS 9D 8C 7H 6S'],
      ],
      nRandom: 4, seed: 145,
    }),
  },
  {
    id: 'knockout',
    title: 'Knockout',
    difficulty: 6,
    story: [
      'The Kesslers grumble that Pryce\'s top-card rule lets a crooked house bury aces in the middle of a hand. The note on the tray answers briskly: tonight any five-card hand holding an ace wins, wherever that ace is hiding.',
      'A new croupier deals a hand out one card at a time, round the table, to whichever sides you list.',
    ],
    brief: 'Five-card hands. Pay out every hand containing an ace. (Top-card War only.)',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -6, 5), F7),
    fixed: F7,
    croupiers: paletteThrough('deal'),
    warRules: ['top'],
    pays: (h) => h.some((c) => rankOf(c) === 'A'),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['2S 3S AS 4S 5S', 'KS KD KC KH QS', 'KH QH JH TH AH', '2C AH AD AC AS', '2D 3D 4D 5D 7C',
          'QD JD TD 9D 8D', '3C 4C 5C 6C AD', 'AC 2H 3H 4H 5H', '2S 3S 4S 5S AS', '2H AH 3D 4D 5D'],
        // aces back to back, then none
        ['AS 2D 3C 4H 5S', '2S AD 3C 4H 5S', '2S 3D AC 4H 5S', '2S 3D 4C AH 5S', '2S 3D 4C 5H AS',
          'KS 2D 3C 4H 5S', '2S KD 3C 4H 5S', '2S 3D KC 4H 5S', '2S 3D 4C KH 5S', '2S 3D 4C 5H KS'],
      ],
      nRandom: 4, seed: 119,
    }),
  },
  {
    id: 'low-ball',
    title: 'Low Ball',
    difficulty: 7,
    story: [
      'Every Tuesday night Commissioner Pryce plays a private vanity game at clubs that want his favour, and are diplomatic enough to miscount when he trails. Thirty winters ago, when your father ran this room and refused to wash syndicate money through his tables, the Commission looked the other way while two crime families drove him into the river.',
      'Tonight a polite invitation goes over in the Owner\'s name offering Pryce\'s exact game at your high table: a five-card hand wins only if every one of its cards beats a 5, aces high. You came back under another name to take their money across clean baize, and as Pryce sits down smiling, certain your floor is still crippled by his top-card rule, your croupiers do not miscount.',
    ],
    brief: 'Five-card hands. Pay out every hand in which every card beats a 5. (Top-card War only.)',
    handSize: 5,
    floor: floorOf(hexRect(-3, 3, -8, 7), F8),
    fixed: F8,
    croupiers: paletteThrough('deal'),
    warRules: ['top'],
    pays: (h) => h.every((c) => hv(c) > 5),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['6S 7S 8S 9S TS', '5S 6D 7D 8D 9D', '6H 7H 8H 9H 5C', 'AS KS QS JS TS', 'AD 2D KD QD JD',
          '6C 6D 6H 6S AH', 'KC QC JC TC 4C', 'JH 3H QH KH AC', '9C 8C 7C 6C 5D', 'AH 7D 8C 9H TH'],
        // winners back to back, then hands that fail late, then early
        ['6S 7S 8S 9S TS', 'AS KS QS JS TS', '7D 8D 9D TD JD', 'QH KH AH 6H 7H', '9C TC JC QC KC',
          '6D 7D 8D 9D 2C', '7H 8H 9H 2D TH', 'KS QS 3D JS TS', '9S 4H 8S 7S 6S', '5C 6C 7C 8C 9C'],
      ],
      nRandom: 4, seed: 120,
    }),
  },
  {
    id: 'four-sevens',
    title: 'Four Sevens',
    difficulty: 6,
    story: [
      'Commissioner Pryce walked out at midnight lighter by his pocket-watch, and by nine on Wednesday his top-card regulation was withdrawn "pending administrative review". War croupiers may play by the high card or by the top card again, whichever you ask for.',
      'To celebrate, the house has shuffled two decks together for a high-stakes table and dealt itself four 7s and a 9. Any hand that beats it, with a better four or five of a kind, wins. Aces are high, and Old Thursday applauds quietly from Table 4.',
    ],
    brief: 'Five-card hands from two decks (after the house\'s four 7s and a 9). Pay out every four or five of a kind that beats four 7s with a 9: five of a kind, four 8s or better, or the other four 7s with a kicker above 9.',
    handSize: 5,
    decks: 2,
    floor: floorOf(hexRect(-2, 2, -8, 8), F9),
    fixed: F9,
    croupiers: paletteThrough('deal'),
    warRules: ['high', 'top'],
    pays: beatsFourSevens,
    tests: dealtTests({
      deal: quadDeals,
      fixed: [
        ['7S 7D 7C 7H TS', '8S 8S 8D 8H 2S', '6S 6D 6C 6H AS', '2D 2C 2H 2D 2C', '5S 5D 5C 5H KS',
          'KS KD KC KH QS', '9S 9D 9C TH TC', 'AH 4S 4D 4C 4H', '3D JS JD JC JH', 'AC AD QH QD 3S'],
        ['9H 7S 7D 7C 7H', '6S 6D 6C 6H 6S', '2D 8S 8D 8C 8H', '3S 3D 3C 4H 5S', '9C 9D 9H 9S 2C',
          'AS AD AC KH KS', 'TS TD TC TH 3H', 'AH 5C 5D 5H 5S', 'QS QD QC QH 4C', 'JC JD JH KC KD'],
        ['7C 8C 7D 7H 7S', '4S 4D 4C 4H 4S', '6C 6D 6H 6S TD', '8S 8D 8H 8D 8S', 'AD 5S 5D 5C 5H',
          'JS JD JC JH 2H', 'KS KD KC 2S 2D', 'AS AD AC AH 3S', 'QS QD QC 9C TS', '3C 3D 3H 3S KC'],
        // winners back to back, then losers back to back
        ['AS 7S 7S 7D 7H', '3S 3D 3C 3H 3S', '2C 8S 8D 8C 8H', '9S 9D 9C 9H 4D', 'TS TD TC TH 5C',
          'AH 6S 6D 6C 6H', 'KS 5D 5C 5H 5S', 'QD 4S 4C 4H 4D', 'AC AD AH KH KD', 'QS QC QH JC JD'],
      ],
      nRandom: 4, seed: 147,
    }),
  },
  {
    id: 'ace-count',
    title: 'Ace Count',
    difficulty: 5,
    story: [
      'After watching Pryce get fleeced on an honest count, the Kesslers have stopped asking whether the house hides aces and started betting on how many turn up. Tonight a three-card hand is paid out once for every ace in it.',
      'Two aces mean two payouts of the same hand; no aces mean nothing. With the regulation gone, nobody asks which card you looked at.',
    ],
    brief: 'Three-card hands. Pay out every hand once for each ace it holds (a hand with two aces is paid out twice).',
    handSize: 3,
    floor: floorOf(hexRect(-3, 2, -8, 6), F10),
    fixed: F10,
    croupiers: paletteThrough('deal'),
    warRules: ['high', 'top'],
    expected: (inputs) => inputs.flatMap((h) => h.filter((c) => rankOf(c) === 'A').map(() => h)),
    tests: makeTests({
      handSize: 3, handsPerTest: 17,
      fixed: [
        ['AS 2D 3C', '2D AS 3C', '2D 3C AS', 'AS AD 5C', '5C AS AD', 'AH 5C AD', 'AS AD AC', 'KS QD JC',
          'KH AH 2S', '9S 9D 9C'],
        // aces back to back, then none, then alternating
        ['AS AD AC', 'AH 2S 3S', 'AC AD 4S', '5S AS 6D', '7S 8D AH', 'KS QD JC', '2S 3D 4C', '9H TH JH',
          'AS 2D AC', '6S 7D 8C', '3H AH 4H', 'QS KD 5C'],
      ],
      nRandom: 4, seed: 146,
    }),
  },
  {
    id: 'bottom-pair',
    title: 'Bottom Pair',
    difficulty: 6,
    story: [
      'The Kesslers\' Sunday bottom dealer has been practising all week to prove he can still stump your room. Tonight he wants a five-card hand paid whenever its bottom two cards are a pair: two cards of the same rank, one on top of the other at the very bottom.',
      'A third card of that rank higher up in the hand is no trouble. The note on the cash tray reminds him that the house is always happy to oblige, provided the count is exact.',
    ],
    brief: 'Five-card hands. Pay out every hand whose bottom two cards are of the same rank.',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -7, 7), F11),
    fixed: F11,
    croupiers: paletteThrough('deal'),
    warRules: ['high', 'top'],
    pays: (h) => rankOf(h[3]) === rankOf(h[4]),
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['2S 3D 4C KH KS', 'KS KD 2C 3H 4S', '2S KD 3C 4H KS', 'AS 2D 3C 5H 5S', '5S 5D 5C 2H 3S',
          '2S 3D 5C 5H 5S', '2S 3D 4C 4H 5S', '9S 9D 2C 7H 7S', '2S AD AC AH AS', 'QS JD TC 9H 8S'],
        // winners back to back, then losers back to back
        ['2S 3D 4C KH KS', 'AS 2D 3C 5H 5D', '9S 8D 7C 6H 6S', 'JS QD KC AH AD', '2H 2D 3C 3H 3S',
          '2S 3D 4C 5H 6S', 'KS KD 2C 3H 4S', '7S 8D 7C 9H 8S', 'QS JD QC TH 9S', 'AS 4D 4C 4H 5S'],
        // alternating, then runs of each
        ['2S 3D 4C KH KS', '2S 3D 4C 5H 6S', 'AS 2D 3C 5H 5D', 'KS KD 2C 3H 4S', '9S 8D 7C 6H 6S',
          '7S 8D 7C 9H 8S', 'JS QD KC AH AD', 'QS JD QC TH 9S', '2H 2D 3C 3H 3S', 'AS 4D 4C 4H 5S'],
      ],
      nRandom: 4, seed: 147,
    }),
  },
  {
    id: 'small-pairs',
    title: 'Small Pairs',
    difficulty: 7,
    story: [
      'Old Thursday took an evening stroll down to scout The Golden Palms and came back shaking his head: noisy cabinets, nervous dealers, and very small shrimp. Settling back into Table 4, he asks for Small Pairs: a five-card hand wins if its biggest set is a pair (one pair or two) and every paired card is a 6 or lower.',
      'Aces are high, so a pair of aces is not small. Three of a kind is not a pair, and neither is a full house.',
    ],
    brief: 'Five-card hands. Pay out every hand whose largest set is a pair (one pair or two pair) with every paired card 6 or lower (aces high).',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -10, 7), F12),
    fixed: F12,
    croupiers: paletteThrough('deal'),
    warRules: ['high', 'top'],
    pays: (h) => { const p = paired(h); return Math.max(...rankCounts(h).values()) === 2 && high(p) <= 6; },
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['2S 2D 9C KH AS', '6S 6D 9C KH AS', '7S 7D 2C 3H 4S', '2S 2D 6C 6H KS', '2S 2D 7C 7H 3S',
          'AS AD 2C 3H 4S', '3S 3D 3C 4H 5S', '3S 3D 3C 4H 4S', '2S 3D 4C 5H 6S', '4S 4D 4C 4H 2S'],
        // winners back to back, then losers that decide late
        ['2S 2D 9C KH AS', '3S 3D 4C 4H KS', '6S 6D 9C KH AS', '5S 5D 2C 3H 4S', '4S 9D 4C JH QS',
          '7S 7D 2C 3H 4S', '2S 2D AC AH 3S', 'KS KD 2C 3H 4S', '6S 6D 8C 8H 2S', 'TS JD JC 2H 3S'],
        // winners alternating with hands that fail fast, then runs of each
        ['2S 2D 9C KH AS', '2S 3D 4C 5H 6S', '3S 3D 4C 4H KS', '3S 3D 3C 4H 4S', '6S 6D 9C KH AS',
          '7S 7D 2C 3H 4S', 'KS KD 2C 3H 4S', '5S 5D 2C 3H 4S', '4S 9D 4C JH QS', '9S 8D 7C 6H 5S'],
      ],
      nRandom: 4, seed: 148,
    }),
  },
  {
    id: 'two-pair',
    title: 'Two Pair',
    difficulty: 7,
    story: [
      'Running low on credit, The Golden Palms is throwing its last bankroll at one desperate Saturday night: fireworks over the river, a hired orchestra, and a rumour about free cars. The Owner\'s answer is Two Pair, and the whole floor is open for it.',
      'A five-card hand wins if it holds exactly two pairs. Three of a kind, a full house and four of a kind are all too much of a good thing, and pay nothing.',
    ],
    brief: 'Five-card hands. Pay out every hand with exactly two pair (not three of a kind, a full house or four of a kind).',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -9, 7), F13),
    fixed: F13,
    croupiers: paletteThrough('deal'),
    warRules: ['high', 'top'],
    pays: (h) => shape(h) === '1,2,2',
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [
        ['KS KD 5C 5H 2S', 'KS 5D KC 5H 2S', 'KS 5D 5C KH 2S', '2S KS 5D 5C KH', 'KS KD 2C 3H 4S',
          'KS KD KC 5H 5S', 'KS KD KC KH 5S', 'KS KD KC 2H 5S', 'AS KD QC JH 9S', '2S 2D 3C 3H 4S'],
        // winners back to back, then losers that decide late
        ['KS KD 5C 5H 2S', 'AS 3D AC 3H 9S', '7S 8D 8C 9H 7H', '2S QD JC JH QS', '4S 6D 6C 4H AS',
          'KS KD 2C 3H 4S', '2S 9D 3C 9H 4S', 'AS QD JC JH 9S', '5S 6D 7C 8H 8S', 'TS TD 2C 3H 4S'],
        // winners alternating with hands that fail fast, then runs of each
        ['KS KD 5C 5H 2S', 'KS KD KC 5H 5S', 'AS 3D AC 3H 9S', '9S 9D 9C 2H 3S', '7S 8D 8C 9H 7H',
          'KS KD 2C 3H 4S', 'QS QD QC QH 2S', '2S 9D 3C 9H 4S', '4S 4D 4C 6H 6S', 'AS KD QC JH 9S'],
      ],
      nRandom: 4, seed: 149,
    }),
  },
];

// Par, from the reference solutions in solutions/levels/ (croupiers including
// shoes; rounds totalled over the level's tests). test/levels.js
// checks these exactly; `node tools/write-solutions.js clubs --par` rewrites
// this table from the recipes in tools/level-specs/clubs.js.
// BEGIN PAR
const PAR = {
  'upper-hand': { croupiers: 4, rounds: 90 },
  'high-spade': { croupiers: 6, rounds: 101 },
  'top-pair': { croupiers: 5, rounds: 74 },
  'upside-down': { croupiers: 11, rounds: 98 },
  'bottom-dealer': { croupiers: 5, rounds: 77 },
  'second-fiddle': { croupiers: 4, rounds: 98 },
  'knockout': { croupiers: 17, rounds: 220 },
  'low-ball': { croupiers: 14, rounds: 103 },
  'four-sevens': { croupiers: 16, rounds: 125 },
  'ace-count': { croupiers: 13, rounds: 112 },
  'bottom-pair': { croupiers: 11, rounds: 94 },
  'small-pairs': { croupiers: 14, rounds: 91 },
  'two-pair': { croupiers: 13, rounds: 104 },
};
// END PAR
finishChapter(LEVELS, PAR, 3);
