// Chapter 1 (hearts): Opening Night. One new croupier a floor, each met
// first on a gentle floor or with a twist: pass (with the tutorial), suits,
// straight, gather, cut, shoe, then reference cards and n of a kind.
// See docs/campaign.md for the plan.
import {
  hexRange, hexRect, makeTests, dealtTests, floorOf, source, desk, E, SE, NE,
  hv, isRed, one, suitRun, countOf, paletteThrough, finishChapter,
} from './shared.js';
import { rankOf, suitOf, isStraight, isFlush, shuffled, fullDeck, RANKS } from '../cards.js';

const ranks = (s) => (h) => s.split(' ').includes(rankOf(h[0]));
const seat = (at, out, n) => ({ ...source(at, out), seat: n });
const labelled = (at, n) => ({ ...desk(at), desk: n });

// Three seated players, one card each per deal: about two deals in five
// make a run (any order, ace high or low), the rest are random.
function threeRunDeals(rand, n, deals = 10) {
  const tests = [];
  for (let t = 0; t < n; t++) {
    let deck = shuffled(fullDeck(), rand);
    const hands = [];
    for (let d = 0; d < deals; d++) {
      let three = null;
      if (rand() < 0.4) {
        const start = Math.floor(rand() * 12); // A23 .. QKA
        const want = [0, 1, 2].map((i) => RANKS[(start + i) % 13]);
        const cards = want.map((r) => deck.find((c) => rankOf(c) === r));
        if (cards.every(Boolean)) three = shuffled(cards, rand);
      }
      three ??= deck.slice(0, 3);
      deck = deck.filter((c) => !three.includes(c));
      hands.push(...three.map((c) => [c]));
    }
    tests.push(hands);
  }
  return tests;
}

// One card at a time, suits in turn (spade, heart, club, diamond). The black
// cards (a spade, then a club, then a spade, ...) come in planned runs of 2
// to 5 cards, in an order where no shorter start of a run is already a run,
// so each pays only when it is complete; the night ends on a pile that
// never makes a run. Red cards fill the other turns.
function blackRunDeals(rand, n) {
  const tests = [];
  for (let t = 0; t < n; t++) {
    const used = new Set(), black = [];
    let suit = 'S';
    for (let tries = 0; tries < 400 && black.length < 11; tries++) {
      const len = 2 + Math.floor(rand() * 4), start = Math.floor(rand() * (14 - len));
      const run = RANKS.concat('A').slice(start, start + len);
      let order = null;
      for (let k = 0; k < 20 && !order; k++) {
        const o = shuffled(run, rand);
        if (o.every((_, i) => i < 1 || i === len - 1 || !isStraight(o.slice(0, i + 1).map((r) => `${r}S`)))) order = o;
      }
      if (!order) continue;
      let s = suit;
      const cards = order.map((r) => { const c = r + s; s = s === 'S' ? 'C' : 'S'; return c; });
      if (cards.some((c) => used.has(c))) continue;
      cards.forEach((c) => used.add(c));
      black.push(...cards);
      suit = s;
    }
    // A last pile that never pays: two black cards that aren't a run.
    for (let tries = 0; tries < 100; tries++) {
      const s2 = suit === 'S' ? 'C' : 'S';
      const a = RANKS[Math.floor(rand() * 13)] + suit, b = RANKS[Math.floor(rand() * 13)] + s2;
      if (used.has(a) || used.has(b) || isStraight([a, b])) continue;
      black.push(a, b);
      break;
    }
    const red = { H: shuffled(RANKS.map((r) => `${r}H`), rand), D: shuffled(RANKS.map((r) => `${r}D`), rand) };
    const hands = [];
    for (const b of black) hands.push([b], [red[suitOf(b) === 'S' ? 'H' : 'D'].pop()]);
    tests.push(hands);
  }
  return tests;
}

// The black cards since the last payout, paid together once there are two
// or more and they make a run.
function blackRuns(inputs) {
  const out = [];
  let pile = [];
  for (const [c] of inputs) {
    if (isRed(c)) continue;
    pile.push(c);
    if (pile.length >= 2 && isStraight(pile)) { out.push(pile); pile = []; }
  }
  return out;
}

// In a tutorial step's `until`, a port pointed anywhere (src/ui/coach.js).
const ANY = '*';

const F1 = [source([-2, -1], E), source([-3, 1], E), desk([2, -1]), desk([1, 1])];
const F2 = [source([-3, 0], E), labelled([0, -1], 0), labelled([-1, 1], 1)];
const F3 = [source([-1, 0], E), source([-2, 1], E), desk([1, 0])];
const F4 = [source([-3, 0], E), desk([-2, -1]), desk([1, 0])];
const F5 = [seat([-2, 0], E, 0), seat([-1, -1], SE, 1), seat([-1, 1], NE, 2), desk([2, 0])];
const F6 = [source([-2, 1], E), desk([2, 0])];
const F7 = [source([-2, 0], E), desk([1, 0])];
const F8 = [source([-2, 0], E), desk([2, 0])];
const F9 = [source([-3, 0], E), desk([1, 0])];
const F10 = [seat([-2, 0], E, 0), seat([-2, 1], E, 1), desk([2, 0])];
const F11 = [source([-3, 0], E), desk([0, 1])];
const F12 = [source([-4, 0], E), desk([0, 1])];
const F13 = [source([-2, -1], E), desk([-1, 0])];

export const LEVELS = [
  {
    id: 'first-night',
    title: 'Opening Night',
    difficulty: 1,
    // Players and desks stay bolted down across chapter 1 (movable desks debut at A♦ High Card).
    boltDesks: true,
    barSafe: true,
    story: [
      'Blacklisted across the river for refusing to stack a deck, you have taken over the floor at, of all places, The Stacked Deck, shuttered for thirty winters under a blind bank trust. Tonight opens quietly in the back room while the main hall is still being cleared; scouts from both river syndicates are already watching the door, and nobody in the room has ever seen the Owner upstairs.',
      'A heavy mahogany bar stands bolted right across the middle of the floor. Under the cash tray waits a card typed in faded violet ribbon and sealed with an ace of spades ("Do not move the bar"), and every croupier on the payroll knows one simple move, so nobody can be bribed or give the house away. Tonight, every card wins at either cashier\'s desk.',
    ],
    note: 'Do not move the bar',
    brief: 'Pay out every card from both tables, at either desk.',
    // The tutorial, part 1 (src/ui/coach.js): the top table's machine, then
    // the player's turn. Nothing here says how to do the bottom table. The
    // welcome shows first in the middle of the screen, then flies up to the
    // strip, so the player sees where the tutorial lives.
    tutorial: [
      { say: 'Welcome to the floor. The players at the tables on the left lay down cards; the chip desks on the right pay out whatever reaches them. Croupiers carry the cards in between, and you place them on the empty hexes.', modal: true, until: 'next' },
      { say: '{Click} the ringed hex and pick Pass, the one croupier on this floor.', at: [-1, -1], until: { cell: { at: [-1, -1], fn: 'pass' } } },
      { say: 'A Pass hands each card on through its port (the arrow). With it selected, {click} the ringed edge of its hex to point the port east, at the next hex.', at: [-1, -1], side: E, until: { cell: { at: [-1, -1], fn: 'pass', out: { out: E } } } },
      // Placing one points it at the edge {click}ed near, or (in the middle
      // of the hex) the way the last one pointed. A step to point it east
      // follows each, passed over if it already is.
      { say: 'Another Pass on the next hex. If you {click} in the middle of a hex, the new croupier faces the same way as the last one.', at: [0, -1], until: { cell: { at: [0, -1], fn: 'pass' } } },
      { say: 'Point this one east too: with it selected, {click} the ringed edge of its hex.', at: [0, -1], side: E, until: { cell: { at: [0, -1], fn: 'pass', out: { out: E } } } },
      { say: 'And a third Pass, on the hex next to the chip desk.', at: [1, -1], until: { cell: { at: [1, -1], fn: 'pass' } } },
      { say: 'Point it east, into the chip desk: with it selected, {click} the ringed edge.', at: [1, -1], side: E, until: { cell: { at: [1, -1], fn: 'pass', out: { out: E } } } },
      { say: 'That\'s a machine for the top table. Press play to watch a test: the cards move a round at a time, and the panel lists each test\'s hands.', ui: 'play', until: 'ran' },
      { say: 'The other table\'s cards still fall on the carpet. Your turn: get them to a desk too. The floor is cleared when every test passes, and fewer croupiers and fewer rounds score better.', until: 'cleared' },
    ],
    handSize: 1,
    floor: floorOf([[-1, -1], [0, -1], [1, -1], [-1, 0], [-2, 1], [-1, 1], [0, 1]], F1),
    fixed: F1,
    croupiers: paletteThrough('pass'),
    pays: () => true,
    tests: makeTests({ handSize: 1, handsPerTest: 10, nRandom: 3, seed: 141 }),
  },
  {
    id: 'red-and-black',
    title: 'Red and Black',
    difficulty: 1,
    // Where the players and desks stand is part of the puzzle: they can't be moved.
    boltDesks: true,
    story: [
      'The house has survived night one. Sal Vellani, nephew to the diamond family across the river, wants red cards (hearts and diamonds) paid at desk X; the Kessler crew from the coal yards have claimed desk Y for spades and clubs. Both ask who is upstairs. You tap the ace of spades on the tray and tell them the Owner never comes down.',
      'Your new croupier splits cards by suit. A suit you don\'t give a direction drops on the carpet, and cards on the carpet are gone for good.',
    ],
    brief: 'Pay every red card (hearts and diamonds) at desk X, and every black card (spades and clubs) at desk Y.',
    // The tutorial, part 2: croupiers with several ports, scoring on croupier
    // count, and moving / undoing / deleting croupiers to tighten a build.
    tutorial: [
      { say: 'Two desks tonight, and each card must reach the right one, X or Y: the brief at the top says which.', ui: 'brief', until: 'next' },
      {
        say: 'Try starting with the new croupier, Suits, right next to the player. The floor panel\'s list of croupiers says what each one does.',
        at: [-2, 0],
        until: { any: [{ cell: { at: [-2, 0], fn: 'suits' } }, { cell: { at: [-1, 0], fn: 'suits' } }] },
      },
      {
        say: 'Suits has a port for each suit, and one (misc) for any card without an assigned direction. With it selected, each {click} on an edge points the highlighted port there and moves on to the next, and a {hold} on an edge opens a menu to pick which port points there. The panel lists its ports, with buttons for the six sides. A port pointing nowhere drops its cards on the carpet.',
        ui: 'ports',
        until: {
          // Every suit pointed, or misc (which takes the rest), on whichever hex Suits sits on.
          any: [
            { cell: { at: [-2, 0], fn: 'suits', out: { S: ANY, D: ANY, C: ANY, H: ANY } } },
            { cell: { at: [-2, 0], fn: 'suits', out: { misc: ANY } } },
            { cell: { at: [-1, 0], fn: 'suits', out: { S: ANY, D: ANY, C: ANY, H: ANY } } },
            { cell: { at: [-1, 0], fn: 'suits', out: { misc: ANY } } },
          ],
        },
      },
      {
        say: 'Your turn: get every card to its desk (Passes can carry them the rest of the way), then press play. Once a machine passes the tests, it is also tried on a few random deals, so it has to follow the rule, not just the tests.',
        until: 'cleared',
      },
      {
        say: 'That works, though floors are scored on croupiers and rounds, and par here is 2 croupiers. Can you get it down to 2? You can drag a croupier to another hex, Undo takes back any change, and 🗑 on a selected croupier\'s bar{kbd: (or the Delete key)} removes it.',
        ui: 'undo',
        until: 'par',
      },
      // Out of the sequence: the first failed run points at where the rules are.
      { say: 'That run failed. Every floor\'s rules are written at the top of the screen, in the brief: it says exactly where each card must go.', ui: 'brief', on: 'failed', until: 'next' },
    ],
    handSize: 1,
    floor: floorOf([[-2, 0], [-1, 0], [0, 0], [-1, -1], [-2, 1]], F2),
    fixed: F2,
    croupiers: paletteThrough('suits'),
    expected: (inputs) => inputs.map((h) => ({ desk: isRed(h[0]) ? 0 : 1, hand: h })),
    tests: makeTests({
      handSize: 1, handsPerTest: 13,
      fixed: [one('AH AD AS AC KD KH 2C 2S 7D 7H')],
      nRandom: 3, seed: 142,
    }),
  },
  {
    id: 'two-at-a-time',
    title: 'Two at a Time',
    difficulty: 1,
    boltDesks: true,
    story: [
      'Rumour has got out that old, secretive money is backing the corner parlour, and the regulars are testing the waters. The Marchetti twins have taken a table each for two-card hands: a hand wins if its ranks sit next to each other, like 7 and 8.',
      'Aces play high or low (A-2 and K-A both count), but a run does not wrap around the corner: K-2 is no good, and a pair is not a run. Your new croupier checks for runs.',
    ],
    brief: 'Two-card hands from both tables. Pay out every hand whose ranks are next to each other.',
    handSize: 2,
    floor: floorOf([...hexRange(1), [1, 1], [-1, 2], [0, 2]], F3),
    fixed: F3,
    croupiers: paletteThrough('straight'),
    pays: (h) => isStraight(h),
    tests: makeTests({
      handSize: 2, handsPerTest: 14,
      fixed: [['7S 8D', 'AS 2D', 'KC AH', 'KH 2C', '5S 5D', '9C TC', 'TD 8H', 'QS JD', '3H 3C', '4D 6S']],
      nRandom: 3, seed: 143,
    }),
  },
  {
    id: 'thursdays-game',
    title: 'Thursday\'s Game',
    difficulty: 3,
    boltDesks: true,
    story: [
      'Old Thursday, a threadbare retired stage magician who was already waiting on the step on Opening Night, bets on hearts out of habit and pulls sevens out of mayors\' ears for beer money. Whenever you read out the Owner\'s latest rule, he listens gravely, though the corner of his mouth twitches as if he knows the joke.',
      'Tonight is his game: a two-card hand wins if its ranks are next to each other, or if both cards share a suit. A hand that is both, like the 7 and 8 of hearts, is paid once. Runs work as before (aces high or low, no K-2).',
    ],
    brief: 'Two-card hands. Pay out every hand that is a run (ranks next to each other) or whose two cards are the same suit.',
    handSize: 2,
    floor: floorOf(hexRect(-2, 2, -7, 3), F4),
    fixed: F4,
    croupiers: paletteThrough('straight'),
    pays: (h) => isStraight(h) || isFlush(h),
    tests: makeTests({
      handSize: 2, handsPerTest: 13,
      fixed: [['7H 8H', '7H 8S', '7H 2H', '7H 2S', 'AS KS', 'AS 2D', 'KC 2C', 'KD 2C', '5S 5D', 'QD JD', '3C 9C', '9C 3D'],
        ['2S 9S', '2C 9D', '4H 4D', 'TS JC', '6D QD', 'AH AS']],
      nRandom: 3, seed: 144,
    }),
  },
  {
    id: 'threes-company',
    title: 'Three\'s Company',
    difficulty: 2,
    boltDesks: true,
    story: [
      'Old Thursday has talked the Marchetti twins into sharing a three-seat table (no small feat), and remarks in passing that the floorboards by the bar always used to creak on the left. Each player lays down one card a deal: when the three cards make a run (like 4, 5 and 6, dealt in any order), pay all three together as one hand, stacked in seating order with player A\'s card on top, then B\'s, then C\'s.',
      'Otherwise, nothing is paid. Your new croupier gathers: it stacks two hands into one.',
    ],
    brief: 'Three players, one card each a deal. Pay out a deal\'s three cards together, as one hand, when they make a run (aces high or low, no wrapping): A\'s card on top, then B\'s, then C\'s (card order checked).',
    handSize: 1,
    floor: floorOf(hexRange(2), F5),
    fixed: F5,
    croupiers: paletteThrough('gather'),
    expected: (inputs) => {
      const out = [];
      for (let i = 0; i + 2 < inputs.length; i += 3) {
        const h = [inputs[i][0], inputs[i + 1][0], inputs[i + 2][0]];
        if (isStraight(h)) out.push(h);
      }
      return out;
    },
    ordered: true,
    tests: dealtTests({
      deal: threeRunDeals,
      fixed: [one('5S 6H 7D 9C 8S TH AS 2H 3D KD QC AH 3H 2D 4C 6C 6D 7S'),
        one('JS QS KS 2C AC 3C 8D 9D 7H 4S 4H 5D KH AS 2D')],
      nRandom: 4, seed: 145,
    }),
  },
  {
    id: 'in-the-black',
    title: 'In the Black',
    difficulty: 4,
    boltDesks: true,
    story: [
      'The Kesslers want to see how far the unseen boss can be pushed, so tonight they deal their own coal-yard game, one card at a time with the suits in turn: spade, heart, club, diamond, then round again. A fresh card in violet ribbon under the tray accepts on the house\'s terms.',
      'The red cards are just for show. Once two or more black cards have been played since the last payout and together make a run (aces high or low, no wrapping), the house pays them all as one hand. Black cards still waiting at closing time are not paid.',
    ],
    brief: 'One card at a time, suits in turn (spade, heart, club, diamond). Pay out all the black cards since the last payout, as one hand, as soon as there are at least two and they make a run.',
    // A word on moving on (a one-step tutorial: a note, src/ui/coach.js).
    tutorial: [
      { say: 'Some floors are more of a challenge than others. You can skip any floor and come back to it later, though the terms of the blind trust don\'t allow skipping three in a row.', until: 'next' },
    ],
    handSize: 1,
    floor: floorOf(hexRange(2), F6),
    fixed: F6,
    croupiers: paletteThrough('gather'),
    expected: blackRuns,
    tests: dealtTests({
      deal: blackRunDeals,
      fixed: [one('5S 2H 6C 3D 9S 4H 7C 5D 8S 6H AC 7D KS 8H QC 9D JS TH TC JD'),
        one('2S 4H 4C 5D 3S 6H JC 7D QS 8H KC 9D AS TH 9C JD')],
      nRandom: 4, seed: 146,
    }),
  },
  {
    id: 'top-and-bottom',
    title: 'Top and Bottom',
    difficulty: 3,
    boltDesks: true,
    story: [
      'Twice this week Sal\'s men have lingered by the rail trying to work out how the staff keep the games straight, and left none the wiser: a dealer who only knows one step cannot spill how the whole floor adds up. Tonight\'s note under the tray asks for only the top card and the bottom card of each five-card hand, paid together as one hand.',
      'The three in the middle go on the carpet. Your new croupier cuts: it splits a hand into its top half and the rest.',
    ],
    brief: 'Five-card hands. Pay out the top card and the bottom card of every hand, together as one hand.',
    handSize: 5,
    floor: floorOf(hexRange(2), F7),
    fixed: F7,
    croupiers: paletteThrough('cut'),
    expected: (inputs) => inputs.map((h) => [h[0], h[4]]),
    tests: makeTests({ handSize: 5, handsPerTest: 10, fixed: [['AS 2S 3S 4S 5S', 'KH QH JH TH 9H', 'AD 9C 2H 8S 3D']], nRandom: 3, seed: 147 }),
  },
  {
    id: 'neighbours',
    title: 'The Neighbours',
    difficulty: 3,
    boltDesks: true,
    story: [
      'Today\'s card under the cash tray announces an upstairs superstition: "The house lucky number is 7. Pay the neighbours." Back to single cards tonight: every 6 and every 8 wins.',
      'Your new croupier deals a stack of cards from a shoe, one at a time, over and over.',
    ],
    note: 'The house lucky number is 7. Pay the neighbours.',
    brief: 'Pay out every 6 and every 8.',
    handSize: 1,
    floor: floorOf(hexRange(2), F8),
    fixed: F8,
    croupiers: paletteThrough('shoe'),
    pays: ranks('6 8'),
    tests: makeTests({
      handSize: 1, handsPerTest: 13,
      fixed: [suitRun('S'), one('7H 6D 8C 7C 6H 8S 5D 9H')],
      nRandom: 3, seed: 148,
    }),
  },
  {
    id: 'lucky-seven',
    title: 'Lucky Seven',
    difficulty: 5,
    boltDesks: true,
    story: [
      'The Owner\'s superstition has caught on across the room. Tonight the note under the tray reads: "Pay the sevens. All four suits. Nothing else."',
      'At Table 4, Old Thursday beams, plucks a seven of hearts out of his cuff, and murmurs to nobody in particular that this building always did have a soft spot for sevens.',
    ],
    note: 'Pay the sevens. All four suits. Nothing else.',
    brief: 'Pay out every 7.',
    handSize: 1,
    floor: floorOf(hexRange(2, [-1, 0]), F9, [[0, 1]]),
    fixed: F9,
    croupiers: paletteThrough('shoe'),
    pays: ranks('7'),
    tests: makeTests({
      handSize: 1, handsPerTest: 16,
      fixed: [suitRun('H'), one('7S 6S 8S 7D 5C 9C 7C 6D 8D 7H')],
      nRandom: 3, seed: 132,
    }),
  },
  {
    id: 'sevens-and-eights',
    title: 'Sevens and Eights',
    difficulty: 3,
    boltDesks: true,
    story: [
      'Now both families want a piece of the house\'s luck. Sal Vellani takes table A for sevens, the Kesslers take table B for eights, and they deal in turn one card at a time; neither will hear of being paid for the other\'s number.',
      'Your new croupier counts: it says whether some rank turns up at least n times in a hand, for the n you set.',
    ],
    brief: 'Two tables take turns, one card at a time. Pay out every 7 from Sal\'s table (A) and every 8 from the Kesslers\' (B).',
    handSize: 1,
    floor: floorOf(hexRect(-1, 2, -4, 4), F10),
    fixed: F10,
    croupiers: paletteThrough('kind'),
    pays: (h, before) => rankOf(h[0]) === (before.length % 2 ? '8' : '7'),
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [one('7S 8S 8H 7H 7D 8D 2C 3C 7C 8C 8C 7C')],
      nRandom: 3, seed: 149,
    }),
  },
  {
    id: 'seven-up',
    title: 'Seven Up',
    difficulty: 5,
    boltDesks: true,
    story: [
      'Sal has brought his uncle, Enzo Vellani, over from across the river to size up the management. Tonight is Seven Up: two-card hands, and any hand holding a seven wins (a pair of sevens too, though only once).',
      'Enzo eyes the bolted mahogany bar and remarks softly that the last man who tried to run an honest table at this address thirty winters ago went into the river rather than take partners. When he asks who holds the room now, you keep your face blank and tell him you only keep the floor running.',
    ],
    brief: 'Two-card hands. Pay out every hand that holds at least one 7.',
    handSize: 2,
    floor: floorOf(hexRect(-2, 2, -6, 4), F11, [[-1, 0], [1, -1]]),
    fixed: F11,
    croupiers: paletteThrough('kind'),
    pays: (h) => countOf(h, '7') > 0,
    tests: makeTests({
      handSize: 2, handsPerTest: 16,
      fixed: [['7S 2D', '2D 7S', '7S 7D', '6S 8D', 'KS QS', '7H 8H', 'AS 7C', '2S 2D', '6C 6D', '8C 8D', '7C 6H', '5D 9D']],
      nRandom: 4, seed: 133,
    }),
  },
  {
    id: 'lucky-number',
    title: 'Lucky Number',
    difficulty: 6,
    boltDesks: true,
    story: [
      'At nine o\'clock sharp a quiet man in a grey coat takes the corner stool, opens a ruled ledger, and asks for five-card hands with exactly one seven, which he says is lucky. Two or more is overdoing it, he explains, and none at all is merely Tuesday.',
      'His name is Dmitri, from the bank that has held this building\'s blind trust since the doors were shuttered. Across the river, the Vellanis have started asking who he audits for; at the cage he checks only that every payout balances to the card, initials the margin, and says nothing at all.',
    ],
    brief: 'Five-card hands. Pay out every hand with exactly one 7.',
    handSize: 5,
    floor: floorOf(hexRect(-3, 2, -7, 3), F12, [[0, 0], [-2, 1]]),
    fixed: F12,
    croupiers: paletteThrough('kind'),
    pays: (h) => countOf(h, '7') === 1,
    tests: makeTests({
      handSize: 5, handsPerTest: 10,
      fixed: [['7S 2D 3C 4H 5S', '7S 7D 3C 4H 5S', 'KS KD KC KH 7S', 'KS KD KC KH QS', '7S 7D 7C 7H 2S',
        '2S 3S 4S 5S 6S', '7H 2D 2C 2H 9S', '8S 8D 7C 9H 9S', '7C 7H 7D 8S 8D', '6S 8D 9C TH 7D']],
      nRandom: 4, seed: 134,
    }),
  },
  {
    id: 'even-money',
    title: 'Even Money',
    difficulty: 7,
    boltDesks: true,
    story: [
      'Dmitri is back at nine sharp. He glances once at the dark stairs to the upstairs office, makes no comment, and opens a fresh column in his ledger. Tonight, he wants even cards: 2, 4, 6, 8, 10 and Q.',
      'At ten o\'clock he blots his ink, exchanges a quiet nod with Old Thursday by the door, and leaves into the rain.',
    ],
    brief: 'Pay out every even card (2 4 6 8 10 Q).',
    handSize: 1,
    floor: floorOf(hexRect(-2, 2, -4, 5), F13),
    fixed: F13,
    croupiers: paletteThrough('kind'),
    pays: (h) => (hv(h[0]) % 2 === 0 && rankOf(h[0]) !== 'A'),
    tests: makeTests({
      handSize: 1, handsPerTest: 26,
      fixed: [suitRun('S'), one('2H 2D AH 3H 4H 5H 6H 7H 8H 9H TH JH QH KH')],
      nRandom: 4, seed: 109,
    }),
  },
];

// Par, from the reference solutions in solutions/levels/ (croupiers including
// shoes; rounds totalled over the level's tests). test/levels.js
// checks these exactly; `node tools/write-solutions.js hearts --par` rewrites
// this table from the recipes in tools/level-specs/hearts.js.
// BEGIN PAR
const PAR = {
  'first-night': { croupiers: 6, rounds: 24 },
  'red-and-black': { croupiers: 2, rounds: 57 },
  'two-at-a-time': { croupiers: 2, rounds: 49 },
  'thursdays-game': { croupiers: 6, rounds: 92 },
  'threes-company': { croupiers: 3, rounds: 61 },
  'in-the-black': { croupiers: 4, rounds: 156 },
  'top-and-bottom': { croupiers: 5, rounds: 52 },
  'neighbours': { croupiers: 4, rounds: 62 },
  'lucky-seven': { croupiers: 8, rounds: 77 },
  'sevens-and-eights': { croupiers: 8, rounds: 51 },
  'seven-up': { croupiers: 6, rounds: 89 },
  'lucky-number': { croupiers: 11, rounds: 80 },
  'even-money': { croupiers: 14, rounds: 169 },
};
// END PAR
finishChapter(LEVELS, PAR, 1);
