// Solitaire's reference machine (tools/level-specs/bonus.js uses its cells).
// It is too big to lay out by hand, so it is built from modules placed in
// local coordinates and routed by a negotiated-congestion router (below):
// every link is a run of passes, and the passes and sides each link uses
// grow dearer while two links share one, until none do. Everything here is
// deterministic: the same cells every time.
//
// The deck is held as a 56-card "cycle hand": the 54 cards in deck order,
// turned round to start anywhere, with a marker pair [?? $] (a colour joker
// and a front advertising card) where the deck's top meets its bottom. One
// trip round the main loop is one step of the keystream, laid out in four
// quadrants (MOVES north-east, SCAN + TRIPLE north-west, COUNT south-west,
// EAST south-east):
//
//  MOVES (north-east). A U-folded rotation (ROT) brings the first joker to
//    the top: reverse the hand, then six levels (32, 16, 8, 4, 2, 1) of Deal
//    (the bottom k cards to a War's dealer side, the rest to the player) and
//    a high War with all four ports one way, so the half with the first joker
//    comes out on top; a Deal reverses the hand between levels. DISP1 reads
//    the top card (Suits: ? to misc, ?? to S) and sends the hand on if it is
//    A, else (turned on by one) back into ROT, which finds A on the next pass:
//    a step starts with the marker at the end of the hand, so the first joker
//    is A or B, and A comes before the marker. STEP_A moves A down one: Burn
//    it off, turn the rest on by one (a Burn with both ports one way), A
//    gathered under (A is never just above the marker). A second looped ROT
//    finds B: DISP2 reads the second card ($ means the marker, so two Burns
//    turn the hand on by two past the marker and back into ROT), and STEP_B
//    moves B down two: PASS1' twice (the top card under the rest, and if that
//    bares the marker's $, the pair under too), B gathered back on top.
//  SCAN (north-west). The hand (with [? $$] under it, 58 cards) is reversed
//    and dealt into its odd and even cards; two Hand(1)s deal them as dealers
//    to two Wars that hand a pile to each other. The pile always starts with a
//    joker: it beats a natural or an ad (the card goes under it) and ties a
//    joker, which releases the pile (the Wars' lose ports meet in one pass)
//    and starts the next. A Gather puts a $$ under each release.
//  TRIPLE (north-west). The releases, in order, are B's hand, then A's and
//    the marker's in either order. Sequence shoes on three Wars drop the
//    first release and pick out the rest; a copy of the third is sorted ($
//    first only for the marker's) and a top-card War against a $ gives the
//    verdict ($, or $ and ? for the marker), which gates the third and fourth
//    releases. A buffer War holds the latest joker hand until the marker's
//    hand (stripped to $ and its tail) arrives; the pieces are gathered as
//    [tail(X), Y, X's joker, the marker's tail] and Set drops the $$s and
//    the $: the deck after the triple cut, D' (54 cards, top first).
//  COUNT (south-west, U-folded). D' less its bottom card b, reversed by a
//    Deal, is copied twice, and fillers go above (F1) and below (F2):
//    [F1, S, S, F2] is 260 cards with F1 = 51 + v(b), F2 = 103 - v. Hand(52)
//    cuts it in five; the third hand and the top card of the fourth are S cut
//    at v; a Deal turns it back over and b goes under. F1 and F2 come from 99
//    cards of S (a Deal of [S, S] keeps 50 and 49), b's lookup on the ring
//    (r clubs, 14 - r hearts, r its rank) and a dispenser for b's suit s
//    (1 + 13s clubs, 40 - 13s hearts); Suits splits the clubs (F1) from the
//    hearts (F2). A joker b ties S at a War against [$ ?] instead of [$], and
//    D' passes uncut.
//  The cut deck D'' is copied: one copy gets the marker pair under it and
//    goes round again; the other (EAST, south-east) reads the output. Its top
//    card t is burned off and looked up (14 - r hearts) with a dispenser for
//    40 - 13s cards: 54 - v(t) cards over the rest, and Deal's place 53 is
//    the output card o (a joker t gives one card: place 53 is the bottom
//    card). o is looked up for its letter k (1..52): 55 - k cards (14 - r
//    hearts, and 41 - 13s with a ? in each); the cipher card c for c + 1
//    (r clubs, and 1 + 13s). [c + 1, 55 - k, ruler], dealt round 52 places,
//    lands ruler[(46 - c + k) mod 52] on top of place 51, and Burn pays that
//    top card: the letter c - k. A joker o (its War against an ace wins) sends
//    no letter: a joker query releases the c-station's master without a cipher card.
//  The lookups share one table: 182 cards, r clubs and 14 - r hearts of
//    each rank r, which goes round a central ring through four stations (b,
//    t and o along the top leg, c returning along the bottom leg) and is
//    filled once by a store (13-card chunks from a once shoe). At a station
//    the query waits on a Gather; the table arrives under it and is copied:
//    the master (the query burned off) goes on, and Set on the copy keeps
//    [query, its 14] (a joker query is dropped by a top-card War against an
//    ace first). The dispensers are 3x2 bricks: piles held as a top-card
//    War's dealer, a $ on top, copied out and back round to the War.
//  The key comes in through a Straight (one card is a straight, 52 aren't),
//    gathered on [? ?? ?? $] from a once shoe: the first cycle hand.

import { hexRect } from '../../src/levels/shared.js';

const E = 0, SE = 1, SW = 2, W = 3, NW = 4, NE = 5;
const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const c = (at, fn, extra = {}) => ({ at, kind: 'croupier', fn, ...extra });
const shoe = (at, card, extra = {}) => ({ at, kind: 'shoe', deck: [].concat(card), ...extra });
const step = ([q, r], d, n = 1) => [q + n * DIRS[d][0], r + n * DIRS[d][1]];
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const WAR4 = ['win', 'lose', 'dwin', 'dlose'];

// Placement: offset, and mirror 'h' (east <-> west, keeping rows), 'v'
// (north <-> south, keeping screen columns), or 'hv' (180-degree turn).
// Applied to every node of a module.
function place(mod, { at = [0, 0], mirror } = {}) {
  const tf = ([q, r]) => {
    let p = [q, r];
    if (mirror === 'h') p = [-q - r, r];
    if (mirror === 'v') p = [q + r, -r];
    if (mirror === 'hv') p = [-q, -r];
    return [p[0] + at[0], p[1] + at[1]];
  };
  for (const n of Object.values(mod.nodes)) n.at = tf(n.at);
  return mod;
}
function merge(target, ...mods) {
  for (const m of mods) { Object.assign(target.nodes, m.nodes); target.links.push(...m.links); }
  return target;
}

// A stack of n cards dealt from a shoe (deck repeating), held by Hand(n);
// n = 1: the shoe alone. Returns the port the stack leaves by.
function stack(nodes, links, name, shoeAt, handAt, deck) {
  if (deck.length === 1) { nodes[name] = shoe(shoeAt, deck); return [name, null]; }
  nodes[`${name}s`] = shoe(shoeAt, deck); nodes[name] = c(handAt, 'hand', { n: deck.length });
  links.push([`${name}s`, null, name]);
  return [name, 'out'];
}

// A dispenser (3x2 zero-pass brick): a War (top) holds a pile with a $ on top
// as its dealer; any natural (the trigger) beats the $ and the pile goes out
// (dlose), copied: one copy back round to the dealer side, one out. Filled
// once from a once shoe through Hand(n). Layout: W at [0, 0], U at [1, 0],
// M at [0, 1], H at [1, 1], shoe at [2, 1] (mirror with `flip`).
function dispenser(nodes, links, name, at, deck, { flip = false } = {}) {
  const [q, r] = at;
  const P = (dq, dr) => (flip ? [q - dq - dr, r + dr] : [q + dq, r + dr]);
  nodes[name] = c(P(0, 0), 'war', { rule: 'top' });
  if (deck.length === 1) {
    nodes[`${name}K`] = shoe(P(0, 1), deck);
    links.push([`${name}K`, null, name, 'dealer']);
    return { war: name, out: [name, 'dlose'] };
  }
  nodes[`${name}U`] = c(P(1, 0), 'duplicate');
  nodes[`${name}M`] = c(P(0, 1), 'pass');
  nodes[`${name}H`] = c(P(1, 1), 'hand', { n: deck.length });
  nodes[`${name}S`] = shoe(P(2, 1), deck, { once: true });
  links.push([name, 'dlose', `${name}U`], [`${name}U`, 'a', `${name}M`], [`${name}M`, 'out', name, 'dealer'],
    [`${name}H`, 'out', `${name}M`], [`${name}S`, null, `${name}H`]);
  return { war: name, out: [`${name}U`, 'b'] };
}

// ROT (U-folded): rotate an n-card hand (holding both jokers) so its first
// joker is on top. Reverse, then six levels of Deal (bottom k of the reversed
// hand to the War's dealer side, the rest to its player side) and a War with
// all four ports one way (winner on top), and a reversal between levels.
// Three levels go east on row 0, turn north at [9, -1], and three return west
// on row -2 so exit W5 sits right above entry R0 for a zero-pass feedback loop.
function rotU(p, at, { n = 56 } = {}) {
  const nodes = {}, links = [];
  const P = (dq, dr) => [at[0] + dq, at[1] + dr];
  nodes[`${p}R0`] = c(P(0, 0), 'deal', { out: { to: [] } });
  let prev = `${p}R0`;
  const ks = [32, 16, 8, 4, 2, 1];
  ks.forEach((k, i) => {
    const D = `${p}D${i}`, Wn = `${p}W${i}`, R = `${p}R${i + 1}`, X = `${p}X${i}`;
    if (i < 3) {
      const x = 1 + 3 * i;
      nodes[D] = c(P(x, 0), 'deal', { out: { to: [] } });
      nodes[X] = c(P(x, 1), 'pass');
      nodes[Wn] = c(P(x + 1, 0), 'war', { rule: 'high' });
      if (i < 2) nodes[R] = c(P(x + 2, 0), 'deal', { out: { to: [] } });
      else nodes[R] = c(P(9, -1), 'deal', { out: { to: [] } });
    } else {
      const x = 9 - 3 * (i - 3);
      nodes[D] = c(P(x, -2), 'deal', { out: { to: [] } });
      nodes[X] = c(P(x, -3), 'pass');
      nodes[Wn] = c(P(x - 1, -2), 'war', { rule: 'high' });
      if (i < 5) nodes[R] = c(P(x - 2, -2), 'deal', { out: { to: [] } });
    }
    links.push(nodes[prev].fn === 'deal' ? [prev, [0], D] : [prev, WAR4, D]);
    links.push([D, range(n - k, n), X], [X, 'out', Wn, 'dealer']);
    links.push([D, range(0, n - k), Wn]);
    prev = Wn;
    if (i < 5) { links.push([Wn, WAR4, R]); prev = R; }
  });
  return { nodes, links, entry: `${p}R0`, exit: prev, exitPorts: WAR4 };
}

// PASS1' (marker pair [?? $]): the top card goes to the bottom; if the new
// top is '$' (so that card was the marker's head), two more go. In at BR0,
// out of TW (win) or BR2: two lines, merged by whatever takes the hand next.
function pass1m(p, at, { up = NW } = {}) {
  const nodes = {
    [`${p}BR0`]: c(at, 'burn'),
    [`${p}TW`]: c(step(at, E), 'war', { rule: 'top' }),
    [`${p}SD`]: shoe(step(step(at, E), up), '$'),
    [`${p}BR1`]: c(step(step(at, E), up === NW ? SE : NE), 'burn'),
    [`${p}BR2`]: c(step(step(step(at, E), up === NW ? SE : NE), E), 'burn'),
  };
  const links = [
    [`${p}BR0`, ['rest', 'burn'], `${p}TW`],
    [`${p}SD`, null, `${p}TW`, 'dealer'],
    [`${p}TW`, 'lose', `${p}BR1`], [`${p}BR1`, ['rest', 'burn'], `${p}BR2`],
  ];
  return { nodes, links, entry: `${p}BR0`, exits: [[`${p}TW`, 'win'], [`${p}BR2`, ['rest', 'burn']]] };
}

// The lookup table: for each rank r (ace 1 .. king 13), r clubs and 14 - r
// hearts of that rank. A query card on top makes its rank the only one with
// 15 cards, so Set keeps [query, its 14]; Burn takes the query off and Suits
// gives r clubs and 14 - r hearts.
function tableCards() {
  const t = [];
  for (let r = 1; r <= 13; r++) for (let i = 0; i < 14; i++) t.push(RANKS[r - 1] + (i < r ? 'C' : 'H'));
  return t;
}

// The store's shoe: the table in 13-card chunks, a ? first so that the last
// chunk dealt holds it; chunks are stacked as they come (the last on top), so
// they are dealt in reverse.
function storeDeck() {
  const order = ['?', ...tableCards()];
  while (order.length % 13) order.push('$');
  const chunks = [];
  for (let i = 0; i < order.length; i += 13) chunks.push(order.slice(i, i + 13));
  return chunks.reverse().flat();
}

// SCAN + TRIPLE (planar layout: SCAN along row 0, TRIPLE folding north-west;
// rotated 180 degrees with mirror 'hv' once placed in the north-west quadrant).
function scanTriple() {
  const nodes = {
    // SCAN: [?, $$] go under the hand (58 cards, even); it is reversed and
    // dealt into two piles, the odd and the even cards, which Hand(1)s deal
    // as dealers to two Wars handing the pile to each other. The pile
    // (always led by a joker) wins against a natural (or an ad) and the two
    // go on stacked, the card under; against a joker it ties: the pile is
    // released (lose, both Wars into one pass) and the joker goes on.
    GE: c([0, 0], 'gather'), RV: c([1, 0], 'deal', { out: { to: [] } }), SP: c([2, 0], 'deal', { out: { to: [] } }),
    H1: c([3, 0], 'hand', { n: 1 }), H2: c([3, -1], 'hand', { n: 1 }),
    W: c([4, 0], 'war', { rule: 'high' }), W2: c([4, -1], 'war', { rule: 'high' }),
    SEED: shoe([4, 1], '?', { once: true }), LP: c([5, -1], 'pass'),
    GZ: c([5, 0], 'gather'), SZ: shoe([5, 1], '$$'),
    Q1: c([6, 0], 'war', { rule: 'high' }), SQ1: shoe([6, 1], ['?', '$', '$', '$']),
    Q2: c([7, 0], 'war', { rule: 'high' }), SQ2: shoe([7, 1], ['?', '$', '$']),
    Q3: c([8, 0], 'war', { rule: 'high' }), SQ3: shoe([8, 1], ['?', '$']),
    // TRIPLE: a copy of the third release (R3) is sorted: '$' first only for
    // the marker's hand. Its verdict ($, or $ with a ? for the marker) gates
    // R3 (G3), then R4 (G4); BW holds the latest joker hand and is released
    // to X by the marker's hand (P').
    DUPT: c([9, -1], 'duplicate'), SRT: c([10, -1], 'sort'), TWT: c([11, -1], 'war', { rule: 'top' }), SDT: shoe([11, 0], '$'),
    GVT: c([12, -1], 'gather'), SJT: shoe([13, -1], '?'), MVT: c([12, -2], 'pass'),
    G3: c([10, -2], 'war', { rule: 'high' }),
    G4: c([13, -3], 'war', { rule: 'high' }),
    BS: c([11, -4], 'burn'),
    BWM: c([8, -3], 'pass'), BW: c([7, -4], 'war', { rule: 'high' }), LPB: c([6, -4], 'pass'),
    DUM: shoe([5, -4], '$', { once: true }),
    PD: c([6, -5], 'duplicate'),
    YF: c([9, -5], 'war', { rule: 'high' }), YFA: shoe([10, -5], 'AS'),
    BX: c([7, -6], 'burn'),
    GA1: c([8, -7], 'gather'), GA2: c([7, -7], 'gather'), GA3: c([6, -7], 'gather'), SETT: c([5, -7], 'set'),
  };
  const links = [
    ['GE', 'out', 'RV'], ['RV', [0], 'SP'], ['SP', [1], 'H1'], ['SP', [0], 'H2'],
    ['H1', 'out', 'W', 'dealer'], ['H2', 'out', 'W2', 'dealer'], ['SEED', null, 'W'],
    ['W', ['win', 'dlose', 'dwin'], 'W2'], ['W2', ['win', 'dlose', 'dwin'], 'W'],
    ['W', 'lose', 'LP'], ['W2', 'lose', 'LP'], ['LP', 'out', 'GZ'], ['SZ', null, 'GZ', 'under'],
    ['SQ1', null, 'Q1', 'dealer'], ['GZ', 'out', 'Q1'], ['SQ2', null, 'Q2', 'dealer'], ['Q1', 'win', 'Q2'],
    ['SQ3', null, 'Q3', 'dealer'], ['Q2', 'win', 'Q3'],
    // R3: test and gate (BS and GA1 merge their two inputs directly)
    ['Q3', 'lose', 'DUPT'], ['DUPT', 'b', 'SRT'], ['SRT', 'out', 'TWT'], ['SDT', null, 'TWT', 'dealer'],
    ['TWT', 'dlose', 'MVT'], ['TWT', 'dwin', 'GVT'], ['SJT', null, 'GVT', 'under'], ['GVT', 'out', 'MVT'],
    ['MVT', 'out', 'G3', 'dealer'], ['DUPT', 'a', 'G3'],
    ['G3', ['dwin', 'dlose'], 'G4', 'dealer'], ['Q3', 'win', 'G4'],
    ['G3', 'lose', 'BS'], ['G4', 'win', 'BS'],
    // the buffer
    ['Q2', 'lose', 'BWM'], ['G3', 'win', 'BWM'], ['BS', 'rest', 'BWM'], ['BWM', 'out', 'BW', 'dealer'],
    ['DUM', null, 'LPB'], ['LPB', 'out', 'BW'], ['BW', 'dwin', 'LPB'],
    ['YFA', null, 'YF', 'dealer'], ['BW', 'lose', 'YF'],
    ['BW', 'win', 'BX'], ['BW', 'dlose', 'PD'], ['PD', 'b', 'LPB'],
    // [tail(X), Y, sep(X), P'], then Set strips the Z's and the '$'
    ['YF', 'win', 'GA1'], ['G4', 'lose', 'GA1'], ['BX', 'burn', 'GA1', 'under'],
    ['BX', 'rest', 'GA2'], ['GA1', 'out', 'GA2', 'under'],
    ['GA2', 'out', 'GA3'], ['PD', 'a', 'GA3', 'under'],
    ['GA3', 'out', 'SETT'],
  ];
  stack(nodes, links, 'SE', [0, 2], [0, 1], ['?', '$$']);
  links.push(['SE', 'out', 'GE', 'under']);
  return { nodes, links, entry: 'GE', exit: ['SETT', 'set'] };
}

// A lookup station on the ring (G, DP, BQ along a row, with AJ adjacent to WJ
// for zero internal passes). Mirrored with 'v' on the top ring leg (outputs
// north) or 'h' on the bottom leg (flowing west, outputs south).
// Ports: next (the master), q (any query, BQ's burn), qn (natural queries
// only), group (r clubs and 14 - r hearts of qn's rank).
function stationNodes(p, at, { mirror } = {}) {
  const mod = {
    nodes: {
      [`${p}G`]: c([0, 0], 'gather'), [`${p}DP`]: c([1, 0], 'duplicate'), [`${p}BQ`]: c([2, 0], 'burn'),
      [`${p}WJ`]: c([1, 1], 'war', { rule: 'top' }), [`${p}AJ`]: shoe([0, 1], 'AC'),
      [`${p}SET`]: c([2, 1], 'set'), [`${p}BS`]: c([2, 2], 'burn'),
    },
    links: [
      [`${p}G`, 'out', `${p}DP`], [`${p}DP`, 'a', `${p}BQ`], [`${p}DP`, 'b', `${p}WJ`],
      [`${p}AJ`, null, `${p}WJ`, 'dealer'], [`${p}WJ`, 'lose', `${p}SET`], [`${p}SET`, 'set', `${p}BS`],
    ],
  };
  place(mod, { at, mirror });
  return { ...mod, qIn: `${p}G`, tIn: `${p}G`, next: [`${p}BQ`, 'rest'], q: [`${p}BQ`, 'burn'], qn: [`${p}BS`, 'burn'], group: [`${p}BS`, 'rest'] };
}

// COUNT (U-folded: DD..H52 east along row 0, Q1..GB returning west along rows
// 1..3; the b-station and suit dispensers north, joker test south; mirrored
// north-south once placed in the south-west quadrant).
// [F1, S, S, F2] (S the deck less its bottom card b, reversed by the Deal) is
// 260 cards; F1 = 51 + v(b) cards, F2 = 103 - v. Hand(52) cuts it in five; the
// third and the top card of the fourth are S cut by v, reversed back by Deal
// DR, and b goes under.
function countMod() {
  const nodes = {
    DD: c([0, 0], 'duplicate'), DB: c([1, 0], 'deal', { out: { to: [] } }),
    SG: c([3, 0], 'war', { rule: 'high' }),
    DSS: c([4, 0], 'duplicate'), DS2: c([5, 0], 'duplicate'), GX: c([6, 0], 'gather'), GY: c([7, 0], 'gather'),
    DL: c([6, -1], 'deal', { out: { to: [] }, dealLen: 60, needsDrop: true }), DLP: c([7, -1], 'pass'),
    G1: c([8, 0], 'gather'), G2: c([9, 0], 'gather'),
    H52: c([10, 0], 'hand', { n: 52 }),
    Q1: c([10, 1], 'war', { rule: 'high' }), SQ1: shoe([11, 1], ['?', '?', '$', '$', '?']),
    Q2: c([9, 2], 'war', { rule: 'high' }), SQ2: shoe([10, 2], ['?', '$']),
    B3: c([8, 3], 'burn'), GR: c([8, 2], 'gather'),
    DR: c([5, 2], 'deal', { out: { to: [] } }), GB: c([4, 3], 'gather'),
    // south: b again (from the copy), tested against an ace: a natural
    // sends the ace (SG cuts), a joker the ace and a ? (SG passes the deck).
    DBc: c([0, 1], 'deal', { out: { to: [] }, dealLen: 54, needsDrop: true }), DUPb: c([0, 2], 'duplicate'),
    TB: c([1, 2], 'war', { rule: 'high' }), TBA: shoe([1, 3], 'AS'),
    GVJ: c([2, 2], 'gather'), SVJ: shoe([2, 3], '?'), VM: c([2, 1], 'pass'),
    // north
    SPL: c([9, -1], 'suits'), GM: c([9, -3], 'gather'), DM: c([10, -6], 'pass'), SUB: c([4, -5], 'suits'),
  };
  const links = [
    ['DD', 'a', 'DB'], ['DD', 'b', 'DBc'], ['DBc', [53], 'DUPb'], ['DUPb', 'a', 'GB', 'under'], ['DUPb', 'b', 'TB'],
    ['TBA', null, 'TB', 'dealer'], ['TB', 'dwin', 'VM'], ['TB', 'dlose', 'GVJ'], ['SVJ', null, 'GVJ', 'under'],
    ['GVJ', 'out', 'VM'], ['VM', 'out', 'SG', 'dealer'],
    ['DB', range(0, 53), 'SG'],
    ['SG', 'win', 'DSS'], ['SG', 'lose', 'DR'],
    ['DSS', ['a', 'b'], 'DS2'], ['DS2', 'a', 'GX', 'under'], ['DS2', 'b', 'DL'],
    ['DL', range(0, 25), 'GX'], ['DL', range(25, 53), 'DLP'], ['DLP', 'out', 'GY', 'under'],
    ['GX', 'out', 'GY'], ['GY', 'out', 'G1', 'under'], ['G1', 'out', 'G2'], ['G2', 'out', 'H52'], ['H52', 'out', 'Q1'],
    ['SQ1', null, 'Q1', 'dealer'], ['Q1', 'win', 'Q2'], ['SQ2', null, 'Q2', 'dealer'],
    ['Q2', 'lose', 'GR'], ['Q2', 'win', 'B3'], ['B3', 'burn', 'GR', 'under'],
    ['GR', 'out', 'DR'], ['DR', [0], 'GB'],
    ['GM', 'out', 'SPL'], ['SPL', 'C', 'G1'], ['SPL', 'H', 'G2', 'under'],
  ];
  const st = stationNodes('ST', [0, -6]);
  Object.assign(nodes, st.nodes);
  links.push(...st.links, ['DB', [53], st.qIn], [...st.qn, 'SUB'], [...st.group, 'GM'], ['DM', 'out', 'GM', 'under']);
  const dPos = [[6, -10], [6, -8], [6, -6], [6, -4]];
  ['C', 'D', 'H', 'S'].forEach((s, i) => {
    const d = dispenser(nodes, links, `DW${s}`, dPos[i], ['$', ...Array(1 + 13 * i).fill('2C'), ...Array(40 - 13 * i).fill('2H')]);
    links.push(['SUB', s, d.war], [...d.out, 'DM']);
  });
  return { nodes, links, entry: 'DD', exit: ['GB', 'out'], tIn: st.tIn, tOut: st.next };
}

// EAST (south-east quadrant): D'' (the deck after the count cut) is copied:
// one copy gets the marker pair and goes north to MOVES; from the other the
// output card is read (t-station, north-west of the ring), its letter looked
// up (o-station, north-east of the ring), and the cipher card's (c-station,
// south-east of the ring); the difference is read off a ruler. Also the
// player's Straight (one card: the cipher gate; the key: out to the main
// loop) on the east and the table's store on the south-west of the ring.

const RANKS = 'A23456789TJQK';
const card = (p) => RANKS[(p - 1) % 13] + 'CDHS'[Math.floor((p - 1) / 13)];
// Decryption ruler (52 cards, fed by Hand(52) on a repeating shoe):
// [C(c + 1), K(55 - k), ruler] has P = 56 + c - k cards before ruler[0].
// Dealing round 52 places puts ruler[(47 - c + k) mod 52] on top of place 51
// (each later card dealt to a side lands on top), and Burn pays that top card.
const RULER = Array.from({ length: 52 }, (_, j) => card((((46 - j) % 52) + 52) % 52 + 1));

function eastMod() {
  const nodes = {
    DUPD: c([1, -9], 'duplicate'), GMP: c([0, -10], 'gather'),
    // output read (north-west, above T = [3, 2]): outer arch BT/OT -> GR2 -> DLR
    BT: c([2, -9], 'burn'), OT: c([2, -8], 'war', { rule: 'high' }), OTA: shoe([1, -8], 'AS'),
    SUH: c([10, -2], 'suits'), SUT: c([4, -4], 'suits'),
    TM: c([10, -6], 'pass'), GP: c([11, -8], 'gather'),
    GR2: c([12, -9], 'gather'), DLR: c([13, -8], 'deal', { out: { to: [] }, dealLen: 60, needsDrop: true }),
    // key letter (north-east, above O = [14, 2])
    OT2: c([13, 0], 'war', { rule: 'high' }), OTA2: shoe([12, 0], 'AS'),
    SUH2: c([18, -1], 'suits'), SUO: c([17, -5], 'suits'),
    KM: c([22, -5], 'pass'), GK: c([22, -2], 'gather'),
    JF: c([17, 3], 'war', { rule: 'high' }), JFA: shoe([18, 3], 'AS'),
    // cipher intake and gate (east)
    SRC: { at: [22, 0], kind: 'source', out: SE }, RT: c([22, 1], 'straight'),
    XG: c([21, 4], 'war', { rule: 'high' }),
    // cipher letter + decryption (south-east, below C = [16, 6])
    SUC2: c([15, 8], 'suits'), SUC: c([11, 11], 'suits'),
    CM: c([16, 11], 'pass'), GC: c([17, 9], 'gather'),
    GD1: c([19, 9], 'gather'), GD2: c([20, 9], 'gather'),
    DLD: c([21, 9], 'deal', { out: { to: [] }, dealLen: 52, needsDrop: true }),
    BD: c([22, 9], 'burn'),
    DESK: { at: [23, 9], kind: 'payout' },
  };
  const links = [];
  const mp = stack(nodes, links, 'MP', [2, -11], [1, -11], ['??', '$']);
  const rl = stack(nodes, links, 'RL', [20, 11], [20, 10], RULER);
  links.push(
    ['DUPD', 'a', 'GMP'], [...mp, 'GMP', 'under'],
    ['DUPD', 'b', 'BT'], ['BT', 'rest', 'GR2', 'under'], ['BT', 'burn', 'OT'], ['OTA', null, 'OT', 'dealer'],
    ['OT', 'dlose', 'GR2'],
    ['SUH', 'H', 'GP'], ['TM', 'out', 'GP', 'under'], ['GP', 'out', 'GR2'], ['GR2', 'out', 'DLR'],
    ['DLR', [53], 'OT2'], ['OTA2', null, 'OT2', 'dealer'],
    ['SUH2', 'H', 'GK'], ['KM', 'out', 'GK', 'under'], ['GK', 'out', 'XG', 'dealer'],
    ['JFA', null, 'JF', 'dealer'],
    ['SRC', null, 'RT'], ['RT', 'yes', 'XG'], ['XG', 'dwin', 'GD1', 'under'],
    ['SUC2', 'C', 'GC'], ['CM', 'out', 'GC', 'under'], ['GC', 'out', 'GD1'],
    ['GD1', 'out', 'GD2'], [...rl, 'GD2', 'under'], ['GD2', 'out', 'DLD'],
    ['DLD', [51], 'BD'], ['BD', 'burn', 'DESK'],
  );
  // stations t, o (top leg, flowing east, outputs north) and c (bottom leg, flowing west, outputs south)
  const st = stationNodes('T', [3, 2], { mirror: 'v' });
  const so = stationNodes('O', [14, 2], { mirror: 'v' });
  const sc = stationNodes('C', [16, 6], { mirror: 'h' });
  for (const s of [st, so, sc]) { Object.assign(nodes, s.nodes); links.push(...s.links); }
  links.push(
    ['OT', ['win', 'lose'], st.qIn], [...st.qn, 'SUT'], [...st.group, 'SUH'],
    ['OT2', ['win', 'lose'], so.qIn], [...so.qn, 'SUO'], [...so.group, 'SUH2'], [...so.q, 'JF'],
    ['JF', 'win', sc.qIn], ['XG', 'lose', sc.qIn], [...sc.qn, 'SUC'], [...sc.group, 'SUC2'],
    [...st.next, so.tIn, 'under'], [...so.next, sc.tIn, 'under'],
  );
  // t: 14 - r hearts and 40 - 13s
  const tPos = [[6, -8], [6, -6], [6, -4], [6, -2]];
  ['C', 'D', 'H', 'S'].forEach((s, i) => {
    const d = dispenser(nodes, links, `TW${s}`, tPos[i], ['$', ...Array(39 - 13 * i).fill('2S')]);
    links.push(['SUT', s, d.war], [...d.out, 'TM']);
  });
  // o: 55 - k cards (with a ? in each): 14 - r hearts, and 41 - 13s ($ + ? + 39 - 13s);
  // c: c + 1 cards: r clubs, and 1 + 13s ($ + 13s).
  const oPos = [[19, -9], [19, -7], [19, -5], [19, -3]];
  const cPos = [[13, 15], [13, 13], [13, 11], [13, 9]];
  ['C', 'D', 'H', 'S'].forEach((s, i) => {
    const od = dispenser(nodes, links, `OW${s}`, oPos[i], ['$', '?', ...Array(39 - 13 * i).fill('2S')]);
    links.push(['SUO', s, od.war], [...od.out, 'KM']);
    const cd = dispenser(nodes, links, `CW${s}`, cPos[i], ['$', ...Array(13 * i).fill('2S')]);
    links.push(['SUC', s, cd.war], [...cd.out, 'CM']);
  });
  // the store, merged into the ring after the c-station
  Object.assign(nodes, {
    SSH: shoe([1, 9], storeDeck(), { once: true }), SH13: c([2, 9], 'hand', { n: 13 }),
    SST: c([2, 8], 'gather'), STW: c([3, 8], 'war', { rule: 'high' }), SAC: shoe([4, 8], 'AC'),
    SBK: c([1, 8], 'pass'), SSEED: shoe([0, 8], '$', { once: true }), SSU: c([3, 7], 'suits'),
    RM: c([4, 6], 'pass'),
  });
  links.push(
    ['SSH', null, 'SH13'], ['SH13', 'out', 'SST'], ['SBK', 'out', 'SST', 'under'], ['SSEED', null, 'SBK'],
    ['SAC', null, 'STW', 'dealer'], ['SST', 'out', 'STW'], ['STW', 'lose', 'SBK'], ['STW', 'win', 'SSU'],
    ['SSU', ['C', 'H'], 'RM'], [...sc.next, 'RM'],
  );
  return {
    nodes, links, entry: 'DUPD', exit: ['GMP', 'out'], key: ['RT', 'no'],
    ringOut: ['RM', 'out'], ringIn: st.tIn, // ringOut -> the b-station's G (under); its next -> ringIn (under)
  };
}

// MOVES with looped U-folded rotations: ROT1 stacked below ROT2, each feeding
// back into its own entry R0 when the wrong joker (or the marker) comes up on
// top, and STEP_B folded on the west side.

// DISP1: is the top card A? GT's lose: yes (on), win: no (BRB turns it on by
// one and hands it straight back to AR0).
function disp1Loop(p, at) {
  const P = (dq, dr) => [at[0] + dq, at[1] + dr];
  const nodes = {
    [`${p}DUP`]: c(P(1, -2), 'duplicate'), [`${p}BT`]: c(P(1, -3), 'burn'), [`${p}SU`]: c(P(0, -3), 'suits'),
    [`${p}WD`]: c(P(-1, -3), 'war', { rule: 'high' }), [`${p}SDW`]: shoe(P(-2, -3), '$'),
    [`${p}MV`]: c(P(-1, -2), 'pass'), [`${p}GT`]: c(P(0, -2), 'war', { rule: 'high' }), [`${p}BRB`]: c(P(0, -1), 'burn'),
  };
  const links = [
    [`${p}DUP`, 'b', `${p}BT`], [`${p}BT`, 'burn', `${p}SU`], [`${p}SDW`, null, `${p}WD`, 'dealer'], [`${p}SU`, 'S', `${p}WD`],
    [`${p}SU`, 'misc', `${p}MV`], [`${p}WD`, 'dlose', `${p}MV`], [`${p}MV`, 'out', `${p}GT`, 'dealer'],
    [`${p}DUP`, 'a', `${p}GT`], [`${p}GT`, 'win', `${p}BRB`],
  ];
  return { nodes, links, entry: `${p}DUP`, yes: [`${p}GT`, 'lose'], no: [`${p}BRB`, ['rest', 'burn']] };
}

function movesMod() {
  const nodes = {}, links = [];
  const add = (m) => { Object.assign(nodes, m.nodes); links.push(...m.links); return m; };
  // ROT1 + looped DISP1
  const r1 = add(rotU('A', [0, 7], { n: 56 }));
  const d1 = add(disp1Loop('PA', [0, 7]));
  links.push([r1.exit, r1.exitPorts, d1.entry], [...d1.no, r1.entry]);
  // STEP_A: [A, rest] -> [rest turned on by one, A]. (A is never just above
  // the marker, so moving it never skips the marker: the marker is above the
  // deck's top card, and A is never the deck's bottom card when it moves. It
  // can only be there after a triple cut whose upper joker was on top, which
  // leaves the lower joker at the bottom; and if A is on top then, B has just
  // moved past it, so the lower joker is B.)
  Object.assign(nodes, { BA: c([-1, 6], 'burn'), BA1: c([-2, 6], 'burn'), GA: c([-2, 7], 'gather') });
  links.push([...d1.yes, 'BA'], ['BA', 'rest', 'BA1'], ['BA1', ['rest', 'burn'], 'GA'], ['BA', 'burn', 'GA', 'under']);
  // ROT2 + looped DISP2 (is the second card '$', i.e. the marker's head?)
  const r2 = add(rotU('D', [0, 0], { n: 56 }));
  const d2 = add({
    nodes: {
      PDDUP2: c([0, -2], 'duplicate'), PDDL2: c([0, -3], 'deal', { out: { to: [] }, dealLen: 60, needsDrop: true }),
      PDTW2: c([-1, -3], 'war', { rule: 'top' }), PDSD2: shoe([-1, -4], '$'),
      PDGV: c([-2, -3], 'gather'), PDSJ2: shoe([-3, -3], '?'), PDMV2: c([-2, -2], 'pass'),
      PDG2: c([-1, -2], 'war', { rule: 'high' }), PDBM1: c([-1, -1], 'burn'), PDBM2: c([-1, 0], 'burn'),
    },
    links: [
      ['PDDUP2', 'b', 'PDDL2'], ['PDDL2', [1], 'PDTW2'], ['PDSD2', null, 'PDTW2', 'dealer'],
      ['PDTW2', 'dlose', 'PDMV2'], ['PDTW2', 'dwin', 'PDGV'], ['PDSJ2', null, 'PDGV', 'under'], ['PDGV', 'out', 'PDMV2'],
      ['PDMV2', 'out', 'PDG2', 'dealer'], ['PDDUP2', 'a', 'PDG2'],
      ['PDG2', 'lose', 'PDBM1'], ['PDBM1', ['rest', 'burn'], 'PDBM2'],
    ],
    entry: 'PDDUP2', yes: ['PDBM2', ['rest', 'burn']], no: ['PDG2', 'win'],
  });
  links.push(['GA', 'out', r2.entry], [r2.exit, r2.exitPorts, d2.entry], [...d2.yes, r2.entry]);
  // STEP_B: [B, rest] -> [B, PASS1'(PASS1'(rest))]
  Object.assign(nodes, { BB: c([-2, -1], 'burn'), MGB: c([-3, 2], 'pass'), GB: c([-2, 2], 'gather') });
  const pb1 = pass1m('SB', [0, 0]); place(pb1, { mirror: 'h', at: [-3, -1] }); add(pb1);
  const pb2 = add(pass1m('SC', [-6, 2]));
  links.push(
    [...d2.no, 'BB'], ['BB', 'rest', pb1.entry], ...pb1.exits.map(([f, p]) => [f, p, pb2.entry]),
    ...pb2.exits.map(([f, p]) => [f, p, 'MGB']), ['MGB', 'out', 'GB', 'under'], ['BB', 'burn', 'GB'],
  );
  for (const n of Object.values(nodes)) if (n.fn === 'pass') n.out = {};
  return { nodes, links, entry: r1.entry, exit: 'GB', exitPorts: 'out' };
}

// Negotiated-congestion router (PathFinder style) for big machines.
//
//   route({ nodes, links, floor?, blocked?, iterations? }) -> { cells, passes }
//
// nodes: { name: cell } with `at` (hand-placed croupiers, shoes, and fixed
// cells: sources and payouts). links: [from, ports, to, role] as for
// src/layout.js: ports is a port name or list sharing one route (Deal: place
// indices), null for a shoe or source; role 'dealer' (War) or 'under'
// (Gather) sets that side of `to` to the side the route arrives on.
// floor: hexes passes may use (default: anything not blocked, within a
// margin of the nodes). Every pass cell and every side of a node is used by
// one link at most; congested resources get dearer each round until no two
// links share one.
const key = (q, r) => `${q},${r}`;

export function route({ nodes, links, floor, iterations = 60, margin = 2, quiet = false, blocked = [], softFail = false }) {
  const byName = new Map(Object.entries(nodes));
  const nodeAt = new Map();
  for (const [name, n] of byName) {
    const k = key(...n.at);
    if (nodeAt.has(k)) throw new Error(`two nodes at ${k}: ${nodeAt.get(k)} and ${name}`);
    nodeAt.set(k, name);
  }
  let allowed;
  if (floor) allowed = new Set(floor.map(([q, r]) => key(q, r)));
  else {
    const qs = [...byName.values()].map((n) => n.at[0]), rs = [...byName.values()].map((n) => n.at[1]);
    allowed = new Set();
    for (let q = Math.min(...qs) - margin; q <= Math.max(...qs) + margin; q++)
      for (let r = Math.min(...rs) - margin; r <= Math.max(...rs) + margin; r++) allowed.add(key(q, r));
  }
  for (const k of nodeAt.keys()) allowed.delete(k);
  for (const [q, r] of blocked) allowed.delete(key(q, r));
  // a Deal's drop side must stay empty
  for (const [name, n] of byName) if (n.dropSide !== undefined) {
    const [dq, dr] = DIRS[n.dropSide];
    const k = key(n.at[0] + dq, n.at[1] + dr);
    if (nodeAt.has(k)) throw new Error(`drop side of ${name} is taken by ${nodeAt.get(k)}`);
    allowed.delete(k);
  }
  // fixed sides: a source's out is fixed by the level (when given as fixedOut)
  const nets = links.map(([from, ports, to, role], i) => {
    if (!byName.has(from) || !byName.has(to)) throw new Error(`bad link ${from} -> ${to}`);
    return { i, from, ports, to, role, path: null, arrive: null, first: null };
  });
  const hist = new Map(), occ = new Map();
  const use = (r, d) => occ.set(r, (occ.get(r) ?? 0) + d);
  const resOf = (net) => {
    const res = net.path.map((k) => `c${k}`);
    res.push(`s${net.to}:${net.arrive}`);
    res.push(`o${net.from}:${net.first}`);
    return res;
  };
  // A node's output direction may be shared only by links with the same
  // from and to (they would be merged anyway); we forbid sharing outright.
  let pf = 0.5;
  for (let it = 0; it < iterations; it++) {
    for (const net of nets) {
      if (net.path) for (const r of resOf(net)) use(r, -1);
      const found = search(net, byName, nodeAt, allowed, (r) => {
        const o = occ.get(r) ?? 0, h = hist.get(r) ?? 0;
        return (1 + h) * (1 + pf * o);
      });
      if (!found) { if (softFail) return { over: 1e6, passes: 0 }; throw new Error(`no route ${net.from} -> ${net.to}`); }
      Object.assign(net, found);
      for (const r of resOf(net)) use(r, 1);
    }
    let over = 0;
    for (const [r, o] of occ) if (o > 1) { over++; hist.set(r, (hist.get(r) ?? 0) + (o - 1)); }
    if (!quiet || it === iterations - 1) process.stderr.write(`route it ${it} overused ${over} ${[...occ].filter(([, o]) => o > 1).map(([r]) => r).slice(0, 8).join(' ')}\n`);
    if (!over) { const e = emit(nets, byName); e.over = 0; return e; }
    // Cap pf so empty-hex step costs never underflow double precision.
    pf = Math.min(pf * 1.35, 500);
    if (softFail && it === iterations - 1) return { over, passes: nets.reduce((a, n) => a + n.path.length, 0) };
  }
  const users = new Map();
  for (const net of nets) for (const r of resOf(net)) { if ((occ.get(r) ?? 0) > 1) { if (!users.has(r)) users.set(r, []); users.get(r).push(`${net.from}->${net.to}`); } }
  for (const [r, u] of users) process.stderr.write(`  ${r}: ${u.join(', ')}\n`);
  for (const net of nets) if (resOf(net).some((r) => (occ.get(r) ?? 0) > 1)) process.stderr.write(`  ${net.from}->${net.to}: first ${net.first} path ${net.path.join(' ')} arrive ${net.arrive}\n`);
  throw new Error('router did not converge');
}

// Dijkstra from net.from to a side of net.to. Cost of a pass hex c: cost(`c`+k);
// of arriving on side s of to: cost(`s${to}:${s}`); of leaving from on d.
function search(net, byName, nodeAt, allowed, cost) {
  const from = byName.get(net.from), to = byName.get(net.to);
  const toKey = key(...to.at);
  // sides of `to` reserved for roles by other nets are handled by resources;
  // a role link must arrive on a side not used by non-role links (resource
  // too). A non-role link into a War must not arrive on its dealer side,
  // which is whatever side the dealer link arrives on: also a resource
  // conflict, since sides are exclusive.
  const fromFixed = from.fixedOut; // e.g. a level's source
  const dist = new Map(), prev = new Map();
  const heap = [];
  const push = (d, st) => {
    heap.push([d, st]);
    let i = heap.length - 1;
    while (i > 0) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[i], heap[m]] = [heap[m], heap[i]]; i = m;
      }
    }
    return top;
  };
  // start states: first hex in each allowed direction
  for (let d = 0; d < 6; d++) {
    if (fromFixed !== undefined && d !== fromFixed) continue;
    const [dq, dr] = DIRS[d];
    const q = from.at[0] + dq, r = from.at[1] + dr, k = key(q, r);
    const oc = cost(`o${net.from}:${d}`) - 1;
    if (k === toKey) {
      const side = (d + 3) % 6;
      if (!sideOk(net, to, side)) continue;
      push(oc + cost(`s${net.to}:${side}`) * 0.2, { k, q, r, first: d, end: true, side });
    } else if (allowed.has(k)) {
      push(oc + cost(`c${k}`), { k, q, r, first: d });
    }
  }
  while (heap.length) {
    const [dcur, st] = pop();
    const sk = st.end ? `END${st.side}` : st.k;
    if (dist.has(sk) && dist.get(sk) <= dcur) continue;
    dist.set(sk, dcur); prev.set(sk, st);
    if (st.end) {
      // reconstruct
      const path = [];
      let cur = st.parent;
      while (cur) { path.unshift(cur.k); cur = cur.parent; }
      return { path, arrive: st.side, first: st.first, dirs: dirsOf(from.at, path, to.at) };
    }
    for (let d = 0; d < 6; d++) {
      const [dq, dr] = DIRS[d];
      const q = st.q + dq, r = st.r + dr, k = key(q, r);
      if (k === toKey) {
        const side = (d + 3) % 6;
        if (!sideOk(net, to, side)) continue;
        push(dcur + cost(`s${net.to}:${side}`) * 0.2, { k, q, r, first: st.first, end: true, side, parent: st });
      } else if (allowed.has(k) && !onPath(st, k)) {
        push(dcur + cost(`c${k}`), { k, q, r, first: st.first, parent: st });
      }
    }
  }
  return null;
}
const onPath = (st, k) => { for (let c = st; c; c = c.parent) if (c.k === k) return true; return false; };
function sideOk(net, to, side) {
  if (net.role === 'dealer' && to.dealer !== undefined && to.dealerFixed) return side === to.dealer;
  if (net.role === 'under' && to.under !== undefined && to.underFixed) return side === to.under;
  return true;
}
function dirsOf(fromAt, path, toAt) {
  const pts = [fromAt, ...path.map((k) => k.split(',').map(Number)), toAt];
  const out = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const dq = pts[i + 1][0] - pts[i][0], dr = pts[i + 1][1] - pts[i][1];
    out.push(DIRS.findIndex(([a, b]) => a === dq && b === dr));
  }
  return out;
}
function emit(nets, byName) {
  const cells = new Map();
  for (const [name, n] of byName) {
    const c = structuredClone(n);
    delete c.fixedOut; delete c.dealerFixed; delete c.underFixed; delete c.label;
    delete c.dropSide; delete c.dealLen; delete c.needsDrop;
    if (c.kind === 'croupier') c.out = c.out ?? {};
    cells.set(name, c);
  }
  const passes = [];
  for (const net of nets) {
    const from = cells.get(net.from), to = cells.get(net.to);
    const d0 = net.dirs[0];
    if (from.kind === 'shoe' || from.kind === 'source') from.out = d0;
    else for (const p of [].concat(net.ports)) {
      if (from.fn === 'deal') { from.out.to ??= []; from.out.to[p] = d0; }
      else from.out[p] = d0;
    }
    net.path.forEach((k, i) => {
      passes.push({ at: k.split(',').map(Number), kind: 'croupier', fn: 'pass', out: { out: net.dirs[i + 1] } });
    });
    if (net.role === 'dealer') to.dealer = net.arrive;
    if (net.role === 'under') to.under = net.arrive;
  }
  // Deals: places with no route go to the drop side (a hex kept free; with
  // needsDrop, any neighbour no table ends up on).
  const taken = new Set([...cells.values()].map((c) => key(...c.at)));
  for (const p of passes) taken.add(key(...p.at));
  for (const [name, n] of byName) {
    if (n.fn !== 'deal' || !n.needsDrop) continue;
    const d = DIRS.findIndex(([dq, dr]) => !taken.has(key(n.at[0] + dq, n.at[1] + dr)));
    if (d < 0) throw new Error(`deal ${name} has no free side to drop onto`);
    n.dropSide = d;
  }
  for (const [name, n] of byName) {
    if (n.fn !== 'deal') continue;
    const c = cells.get(name), to = c.out.to ?? [];
    const len = Math.max(n.dealLen ?? 0, to.length);
    for (let i = 0; i < len; i++) if (to[i] === undefined) {
      if (n.dropSide === undefined) throw new Error(`deal ${name} drops place ${i} but has no dropSide`);
      to[i] = n.dropSide;
    }
    c.out.to = to;
  }
  return { cells: [...cells.values(), ...passes], passes: passes.length };
}

// The whole machine in four quadrants centered around the origin:
//   north-west: SCAN + TRIPLE (rotated 180 degrees)
//   south-west: COUNT (mirrored north-south)
//   south-east: EAST (around the lookup ring, with player and desk on the east)
//   north-east: MOVES (looped U-folded rotations)

function machine() {
  const all = { nodes: {}, links: [] };
  const pre = (p, m) => {
    const rn = (x) => (typeof x === 'string' ? p + x : x);
    const out = { nodes: {}, links: m.links.map(([f, ports, t, role]) => [rn(f), ports, rn(t), role]) };
    for (const [k, v] of Object.entries(m.nodes)) out.nodes[p + k] = v;
    return { out, rn };
  };
  const co = countMod(); place(co, { mirror: 'v', at: [0, 0] });
  const C = pre('k', co); merge(all, C.out);

  const ea = eastMod(); place(ea, { at: [12, 0] });
  const X = pre('e', ea); merge(all, X.out);

  const mv = movesMod(); place(mv, { at: [26, -19] });
  const M = pre('m', mv); merge(all, M.out);

  const sc = scanTriple(); place(sc, { mirror: 'hv', at: [13, -13] });
  const S = pre('s', sc); merge(all, S.out);

  // the key's intake: RT's 'no' -> GK0 (with ? ?? and the marker pair under) -> mAR0
  const rtAt = all.nodes.eRT.at;
  Object.assign(all.nodes, { GK0: c([rtAt[0] + 1, rtAt[1] - 1], 'gather') });
  const kx = stack(all.nodes, all.links, 'KX', [rtAt[0] + 3, rtAt[1] - 1], [rtAt[0] + 2, rtAt[1] - 1], ['?', '??', '??', '$']);
  all.nodes.KXs.once = true;
  all.links.push(
    [S.rn(sc.exit[0]), sc.exit[1], C.rn(co.entry)],
    [C.rn(co.exit[0]), co.exit[1], X.rn(ea.entry)],
    [X.rn(ea.exit[0]), ea.exit[1], M.rn(mv.entry)],
    [X.rn(ea.key[0]), ea.key[1], 'GK0'], [...kx, 'GK0', 'under'], ['GK0', 'out', M.rn(mv.entry)],
    [M.rn(mv.exit), mv.exitPorts, S.rn(sc.entry)],
    // the ring: b (COUNT) -> t, o, c (EAST) -> store merge -> b
    [C.rn(co.tOut[0]), co.tOut[1], X.rn(ea.ringIn), 'under'],
    [X.rn(ea.ringOut[0]), ea.ringOut[1], C.rn(co.tIn), 'under'],
  );
  place(all, { at: [-18, 4] });
  all.nodes.kDL.dropSide = W;
  return all;
}

// The level's fixed cells: the player (whose cards go to the Straight) and
// the desk.
export const SOLITAIRE_SOURCE = { at: [16, 4], out: SE };
export const SOLITAIRE_DESK = [17, 13];

// The player's cells (shoes and croupiers, passes included).
export function solitaireCells() {
  const m = machine();
  const at = (n) => m.nodes[n].at.join(',');
  if (at('eSRC') !== SOLITAIRE_SOURCE.at.join(',') || at('eDESK') !== SOLITAIRE_DESK.join(',')) throw new Error('solitaire: the player or the desk moved');
  m.nodes.eSRC.fixedOut = SOLITAIRE_SOURCE.out;
  const { cells } = route({ nodes: m.nodes, links: m.links, floor: hexRect(-21, 20, -51, 52), iterations: 200, quiet: true });
  return cells.filter((x) => x.kind !== 'source' && x.kind !== 'payout');
}
