// Unit checks for individual croupiers and engine features.
import assert from 'node:assert';
import { Floor, runTest, MAX_FLOOR_CARDS } from '../src/engine.js';
import { Sim } from '../src/ui/sim.js';

// Suits: hearts east, spades+clubs south-east, rest (diamonds) to misc = west... via payout cells.
{
  const floor = new Floor({ cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'suits', out: { H: 0, S: 1, C: 1, misc: 5 } },
    { at: [2, 0], kind: 'payout' }, { at: [1, 1], kind: 'payout' }, { at: [2, -1], kind: 'payout' },
  ] }, [['AS', 'KH', '2D', '3C', '4H']]);
  for (let i = 0; i < 4; i++) floor.step();
  const paid = floor.paid.map((h) => h.join(' ')).sort();
  assert.deepStrictEqual(paid, ['2D', 'AS 3C', 'KH 4H'], paid);
}
// Suits with no misc: unmatched cards are dropped.
{
  const floor = new Floor({ cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'suits', out: { D: 0 } },
    { at: [2, 0], kind: 'payout' },
  ] }, [['AS', '2D', '3D']]);
  for (let i = 0; i < 5; i++) floor.step();
  assert.deepStrictEqual(floor.paid, [['2D', '3D']]);
  assert(floor.done());
}
// Snapshot / restore round-trips.
{
  const spec = { cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } },
    { at: [2, 0], kind: 'payout' },
  ] };
  const floor = new Floor(spec, [['AS'], ['2S'], ['3S']]);
  floor.step();
  const snap = floor.snapshot();
  const paidAfter = () => { for (let i = 0; i < 3; i++) floor.step(); return JSON.stringify(floor.paid); };
  const first = paidAfter();
  floor.restore(snap);
  assert.strictEqual(floor.round, 1);
  assert.strictEqual(paidAfter(), first);
}
console.log('engine ok');
// Snapshots share hands with the floor (they are never changed in place), so
// a snapshot must come back exactly however far the floor ran on after it:
// on a machine with memory (Hand, Duplicate, Gather, War, Deal), replay
// from every round's snapshot, some twice, and end in the same state.
{
  const { BONUS } = await import('../src/levels.js');
  const { toSpec } = await import('../src/score.js');
  const level = BONUS.find((l) => l.id === 'twice-shy');
  const spec = toSpec(level, (await import('../solutions/levels/twice-shy.js')).default.cells);
  const a = new Floor(spec, level.tests[0]);
  const snaps = [];
  for (let i = 0; i < 300; i++) { snaps.push(a.snapshot()); a.step(); }
  const end = a.mark();
  const b = new Floor(spec, level.tests[0]);
  for (const r of [0, 1, 37, 37, 150, 299, 2, 150]) {
    b.restore(snaps[r]);
    assert.strictEqual(b.round, r);
    while (b.round < 300) b.step();
    assert(b.sameAs(end) && JSON.stringify(b.paid) === JSON.stringify(a.paid), `replayed from round ${r}`);
  }
}
console.log('snapshots ok');
// A deal with no sides and a shoe with no side drop their cards instead of crashing.
{
  const floor = new Floor({ cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'deal', out: {} },
    { at: [1, 1], kind: 'shoe', deck: ['AS'] },
  ] }, [['AS', '2D']]);
  for (let i = 0; i < 4; i++) floor.step();
  assert(floor.done());
}
console.log('engine edge cases ok');
// Croupiers turn to face their last output, so a pass prioritises inputs
// clockwise from its output side.
{
  const floor = new Floor({ cells: [
    { at: [-1, 0], kind: 'shoe', out: 0, deck: ['2C'] },   // feeds from W
    { at: [1, -1], kind: 'shoe', out: 2, deck: ['KC'] },   // feeds from NE
    { at: [0, 0], kind: 'croupier', fn: 'pass', facing: 5, out: { out: 0 } },
    { at: [1, 0], kind: 'payout' },
  ] }, []);
  for (let i = 0; i < 8; i++) floor.step();
  const pass = floor.cells.get('0,0');
  assert.strictEqual(pass.facing, 0, 'pass faces its output');
  // Starts facing NE so takes K first; afterwards faces E and scans E, SE, SW, W: always the 2.
  assert.deepStrictEqual(floor.paid.map((h) => h[0]), ['KC', '2C', '2C', '2C', '2C', '2C', '2C'], JSON.stringify(floor.paid));
}
{
  const floor = new Floor({ cells: [
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'cut', out: { top: 5, bottom: 1 } },
  ] }, [['AS', '2S', '3S'], ['4S']]);
  floor.step(); floor.step();
  assert.strictEqual(floor.cells.get('0,0').facing, 1, 'cut faces bottom');
}
console.log('facing ok');
// Outputs to the same side are stacked into one hand: War with every port
// pointing east hands on one hand, the winner on top.
{
  const floor = new Floor({ cells: [
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, -1], kind: 'shoe', out: 1, deck: ['9C'] },
    { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'high', dealer: 4, out: { win: 0, lose: 0, dwin: 0, dlose: 0 } },
    { at: [1, 0], kind: 'payout' },
  ] }, [['KS'], ['2S']]);
  for (let i = 0; i < 8; i++) floor.step();
  assert.deepStrictEqual(floor.paid, [['KS', '9C'], ['9C', '2S']], JSON.stringify(floor.paid));
}
// Cut with both halves to one side completes the cut: the top half goes under.
{
  const floor = new Floor({ cells: [
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'cut', out: { top: 0, bottom: 0 } },
    { at: [1, 0], kind: 'payout' },
  ] }, [['AS', '2S', '3S', '4S', '5S']]);
  for (let i = 0; i < 4; i++) floor.step();
  assert.deepStrictEqual(floor.paid, [['3S', '4S', '5S', 'AS', '2S']]);
}
console.log('stacking ok');
// War with both hands waiting plays them in the same round: one hand per
// round through a line of War croupiers, no stall cycles.
{
  const floor = new Floor({ cells: [
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, -1], kind: 'shoe', out: 1, deck: ['2C'] },
    { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'high', dealer: 4, out: { win: 0 } },
    { at: [1, 0], kind: 'payout' },
  ] }, [['KS'], ['QS'], ['JS'], ['TS']]);
  const rounds = [];
  for (let i = 0; i < 8; i++) { floor.step(); rounds.push(floor.paid.length); }
  assert.deepStrictEqual(rounds, [0, 1, 2, 3, 4, 4, 4, 4], JSON.stringify(rounds));
}
console.log('same-round pickup ok');
// --- rules v7: burn, hand, jokers, advertising cards ---
const runFloor = (cells, inputs, rounds = 12) => {
  const f = new Floor({ cells }, inputs);
  for (let i = 0; i < rounds; i++) f.step();
  return f;
};
// Burn: top card one way, rest the other; both to one side moves the top card to the bottom.
{
  const f = runFloor([
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'burn', out: { burn: 1, rest: 0 } },
    { at: [1, 0], kind: 'payout' }, { at: [0, 1], kind: 'payout' },
  ], [['AS', '2S', '3S']]);
  assert.deepStrictEqual(f.paid, [['2S', '3S'], ['AS']].sort((a, b) => b.length - a.length));
  const g = runFloor([
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'burn', out: { burn: 0, rest: 0 } },
    { at: [1, 0], kind: 'payout' },
  ], [['AS', '2S', '3S']]);
  assert.deepStrictEqual(g.paid, [['2S', '3S', 'AS']]);
}
// Hand: regroups cards into hands of n; leftovers start the next hand, and a
// big input is dealt out over several rounds without new pickups.
{
  const f = runFloor([
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'hand', n: 2, out: { out: 0 } },
    { at: [1, 0], kind: 'payout' },
  ], [['AS'], ['2S', '3S', '4S', '5S', '6S'], ['7S']], 15);
  assert.deepStrictEqual(f.paid, [['AS', '2S'], ['3S', '4S'], ['5S', '6S']]);
  assert.strictEqual(f.cells.get('0,0').held.buffer.map((x) => x.c).join(), '7S');
  assert(!f.done(), 'a leftover card is still held');
}
// Jokers are wild in Set and n of a kind; ad cards never join a set.
{
  const f = runFloor([
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'set', out: { set: 0, rest: 1 } },
    { at: [1, 0], kind: 'payout' }, { at: [0, 1], kind: 'payout' },
  ], [['5S', '5H', '9C', '?', '$']]);
  assert.deepStrictEqual(f.paid, [['5S', '5H', '?'], ['9C', '$']]);
  const g = runFloor([
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'set', out: { set: 0, rest: 1 } },
    { at: [1, 0], kind: 'payout' }, { at: [0, 1], kind: 'payout' },
  ], [['$', '$$']]);
  assert.deepStrictEqual(g.paid, [['$', '$$']], 'ad cards alone are all rest');
}
// Suits: the colour joker goes to the first suit with a port (S, D, C, H);
// the monochrome joker and ad cards go to misc.
{
  const f = runFloor([
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'suits', out: { H: 0, D: 1, misc: 5 } },
    { at: [1, 0], kind: 'payout' }, { at: [0, 1], kind: 'payout' }, { at: [1, -1], kind: 'payout' },
  ], [['??', '2D', '?', '$', '3H']]);
  const byLen = f.paid.map((h) => h.join(' ')).sort();
  assert.deepStrictEqual(byLen, ['3H', '? $', '?? 2D']);
}
// War: jokers beat aces, ad cards lose to everything.
{
  const f = runFloor([
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, -1], kind: 'shoe', out: 1, deck: ['AS'] },
    { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'high', dealer: 4, out: { win: 0 } },
    { at: [1, 0], kind: 'payout' },
  ], [['?'], ['$'], ['??']]);
  assert.deepStrictEqual(f.paid, [['?'], ['??']]);
}
console.log('rules v7 ok');
// Expected payouts: a level can ask for hands that aren't just a subset of
// the inputs, e.g. one payout per ace (repeats allowed), and optionally
// compare card order.
{
  const { runTest } = await import('../src/engine.js');
  const perAce = { expected: (inputs) => inputs.flatMap((h) => h.filter((c) => c[0] === 'A').map(() => h)) };
  const dupPay = { cells: [
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'duplicate', out: { a: 0, b: 1 } },
    { at: [1, 0], kind: 'payout' }, { at: [0, 1], kind: 'payout' },
  ] };
  assert(runTest(dupPay, [['AS', 'AD', '3C']], perAce).ok, 'a two-ace hand paid twice');
  assert(!runTest(dupPay, [['AS', '2D', '3C']], perAce).ok, 'a one-ace hand paid twice is wrong');
  const sorted = { expected: (inputs) => inputs.map((h) => [...h].sort()), ordered: true };
  const passPay = { cells: [{ at: [-1, 0], kind: 'source', out: 0 }, { at: [0, 0], kind: 'payout' }] };
  assert(!runTest(passPay, [['KS', 'AS']], sorted).ok, 'ordered: KS AS is not AS KS');
  assert(runTest(passPay, [['AS', 'KS']], sorted).ok);
  // ordered as a list of places: those cards must match, the rest is a multiset.
  const second = { expected: () => [['2S', 'KS', 'AS', 'QS']], ordered: [1] };
  assert(runTest(passPay, [['AS', 'KS', 'QS', '2S']], second).ok, 'ordered [1]: only the 2nd card\'s place matters');
  assert(!runTest(passPay, [['KS', 'AS', 'QS', '2S']], second).ok, 'ordered [1]: the wrong 2nd card');
  assert(!runTest(passPay, [['AS', 'KS', 'QS']], second).ok, 'ordered [1]: the rest must still match');
  // Shoes and croupiers among the level's fixed cells run like any others.
  const bolted = { cells: [{ at: [-1, 0], kind: 'source', out: 0 }, { at: [0, 0], kind: 'croupier', fn: 'sort', out: { out: 0 } }, { at: [1, 0], kind: 'payout' }] };
  assert(runTest(bolted, [['KS', 'AS']], sorted).ok, 'a bolted Sort');
  // inOrder: the n-th payout must be the n-th expected hand.
  const reversed = { expected: (inputs) => [...inputs].reverse(), inOrder: true };
  const r = runTest(passPay, [['AS'], ['KS']], reversed);
  assert(!r.ok && r.stop === 'wrong' && r.wrong.length === 1 && r.missing.length === 2, 'inOrder: paid in the wrong order');
  assert(runTest(passPay, [['AS'], ['AS']], reversed).ok, 'inOrder: equal hands either way');
  assert(runTest(passPay, [['AS'], ['KS']], { expected: (inputs) => inputs, inOrder: true }).ok);
}
console.log('expected payouts ok');
// A house card still on its way to the desk after the last player card has
// gone is not cut off: the run waits for it.
{
  const { runTest } = await import('../src/engine.js');
  const level = { expected: (inputs) => inputs.map(() => ['AH']) };
  // The player's card is dropped at once; the shoe's A♥ walks three hexes.
  const spec = { cells: [
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'high', dealer: 4, out: { dwin: 0, dlose: 0 } },
    { at: [0, -1], kind: 'shoe', out: 1, deck: ['AH'] },
    { at: [1, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } },
    { at: [2, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } },
    { at: [3, 0], kind: 'payout' },
  ] };
  const r = runTest(spec, [['2S']], level);
  assert(r.ok, `house card in flight: ${JSON.stringify(r)}`);
  const bad = runTest(spec, [['2S'], ['3S']], { expected: (inputs) => inputs.map(() => ['AH']).concat([['KH']]) });
  assert(!bad.ok && bad.missing.length === 1, 'a payout that never comes still fails');
}
console.log('house cards in flight ok');
// The rules never ask whose cards are whose: an extra payout of house cards
// fails a run just as one of player cards does, however late it comes.
{
  const { Run, STALL_ROUNDS } = await import('../src/engine.js');
  const { Sim } = await import('../src/ui/sim.js');
  const spec = { cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'pass', out: {} }, // drops the player's hand
    { at: [0, 2], kind: 'shoe', out: 0, deck: ['AS', 'AS'], once: true },
    { at: [1, 2], kind: 'croupier', fn: 'pass', out: { out: 0 } },
    { at: [2, 2], kind: 'payout' },
  ] };
  const r = runTest(spec, [['2C']], { expected: () => [['AS']] });
  assert(!r.ok && r.stop === 'wrong' && r.wrong.length === 1, `a second house A♠ is an extra payout: ${JSON.stringify(r)}`);
  const both = runTest(spec, [['2C']], { expected: () => [['AS'], ['AS']] });
  assert(both.ok && both.rounds === 3 && both.stop === 'cycle', `both A♠ expected: ${JSON.stringify(both)}`);
  // An empty floor with its shoe run out is a cycle at once (nothing
  // changes); a repeating shoe dropping its cards cycles with its deck.
  const run = new Run(spec, [['2C']], { expected: () => [['AS'], ['AS']] });
  while (!run.step());
  assert(run.round === 4 && run.cycleFrom === 3, `stops the round after the last payout: ${run.round}`);
  // A floor with no players at all: pay the shoe's A♠ K♠ three times over.
  const noPlayers = { cells: [
    { at: [0, 0], kind: 'shoe', out: 0, deck: ['AS', 'KS', 'AS', 'KS', 'AS', 'KS'], once: true },
    { at: [1, 0], kind: 'payout' },
  ] };
  const pattern = { expected: () => [['AS'], ['KS'], ['AS'], ['KS'], ['AS'], ['KS']], ordered: true, inOrder: true };
  assert(runTest(noPlayers, [], pattern).ok, 'no players: the house cards alone are the output');
  const forever = { cells: [{ ...noPlayers.cells[0], once: false }, noPlayers.cells[1]] };
  assert(runTest(forever, [], pattern).stop === 'wrong', 'a repeating shoe pays a seventh card');
  // A floor that makes no progress for a long time, though house cards keep
  // moving, still passes if it makes it in time: Suits keeps taking clubs
  // from a shoe on the side it faces (and drops them) while the player's A♠
  // waits beside it, until the shoe runs out. A stall is STALL_ROUNDS
  // rounds without progress, not cards standing still.
  const wait = (n) => ({ cells: [
    { at: [-1, 0], kind: 'source', out: 0 },
    { at: [0, 0], kind: 'croupier', fn: 'suits', facing: 4, out: { S: 0 } },
    { at: [0, -1], kind: 'shoe', out: 1, deck: Array(n).fill('2C'), once: true },
    { at: [1, 0], kind: 'payout' },
  ] });
  const slow = runTest(wait(STALL_ROUNDS - 1), [['AS']], () => true);
  assert(slow.ok && slow.maxGap === STALL_ROUNDS, `just in time: ${JSON.stringify(slow)}`);
  const slower = runTest(wait(STALL_ROUNDS), [['AS']], () => true);
  assert(!slower.ok && slower.stop === 'stall', `one round too slow: ${JSON.stringify(slower)}`);
  // The step-by-step simulator agrees, and once the last payout is made
  // (when a copy run on would pass) it stops there.
  for (const [n, ok] of [[STALL_ROUNDS - 1, true], [STALL_ROUNDS, false]]) {
    const sim = new Sim(wait(n), [['AS']], () => true);
    while (!sim.finished) sim.step();
    assert.strictEqual(sim.status.kind, ok ? 'passed' : 'missing', sim.status.msg);
    if (ok) assert(sim.round === slow.rounds && sim.status.rounds === slow.rounds, `stops at the last payout: ${sim.round}`);
    else assert.strictEqual(sim.status.msg, '1 winning hand was never paid.');
  }
  // It keeps going when the copy fails, to show the extra payout.
  const sim = new Sim(spec, [['2C']], { expected: () => [['AS']] });
  while (!sim.finished) sim.step();
  assert(sim.status.kind === 'wrong' && sim.round === 3, `${sim.status.kind} ${sim.round}`);
  sim.back();
  assert(!sim.finished && sim.round === 2);
  while (!sim.finished) sim.step();
  assert(sim.status.kind === 'wrong' && sim.round === 3, 'and again after stepping back');
}
console.log('extra house payouts ok');
// Deal: one pile per side, each card dealt on top, so piles come out in
// reverse deal order; a side listed twice is still one pile.
{
  const run = (to, hand) => {
    const f = new Floor({ cells: [
      { at: [-1, 0], kind: 'source', out: 0 },
      { at: [0, 0], kind: 'croupier', fn: 'deal', out: { to } },
      { at: [1, 0], kind: 'payout' }, { at: [0, 1], kind: 'payout' },
    ] }, [hand]);
    for (let i = 0; i < 4; i++) f.step();
    return f.paid.map((h) => h.join(' ')).sort();
  };
  assert.deepStrictEqual(run([0, 0], ['AS', '2S', '3S', '4S']), ['4S 3S 2S AS'], 'repeated side reverses the hand');
  assert.deepStrictEqual(run([0], ['AS', '2S', '3S']), ['3S 2S AS'], 'one side reverses the hand');
  assert.deepStrictEqual(run([0, 1], ['AS', '2S', '3S', '4S', '5S']), ['4S 2S', '5S 3S AS']);
  assert.deepStrictEqual(run([0, 3], ['AS', '2S', '3S']), ['3S AS'], 'a side with no table drops its pile');
}
console.log('deal piles ok');
// Seated players: with seats, hand i belongs to seat i % seats, and each
// player deals its own hands whether or not the other is held up.
{
  const f = new Floor({ cells: [
    { at: [-1, 0], kind: 'source', out: 0, seat: 0 },
    { at: [0, 0], kind: 'payout' },
    { at: [-1, 2], kind: 'source', out: 0, seat: 1 },
    // a War with no dealer: holds seat 1's first hand, the next waits in its slot
    { at: [0, 2], kind: 'croupier', fn: 'war', dealer: 0, out: { win: 0 } },
  ] }, ['AS', '2S', '3S', '4S', '5S', '6S', '7S', '8S', '9S'].map((c) => [c]));
  for (let i = 0; i < 8; i++) f.step();
  assert.deepStrictEqual(f.paid, [['AS'], ['3S'], ['5S'], ['7S'], ['9S']], 'seat 0 deals the even hands');
  const dealt = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => f.dealt(i));
  assert.deepStrictEqual(dealt(), [true, true, true, true, true, false, true, false, true]);
  assert.strictEqual(f.inputPos, 7);
  assert(!f.done(), 'not done while a seat has hands left');
  const snap = f.snapshot();
  f.step();
  f.restore(snap);
  assert.deepStrictEqual(dealt(), [true, true, true, true, true, false, true, false, true], 'restore keeps seats');
}
console.log('seated players ok');
// A seat may have fewer hands than the others: its missing hands are null
// (after its last real one), and the floor is done without them.
{
  const spec = { cells: [
    { at: [-1, 0], kind: 'source', out: 0, seat: 0 },
    { at: [-1, 2], kind: 'source', out: 0, seat: 1 },
    { at: [0, 0], kind: 'payout', desk: 0 },
    { at: [0, 2], kind: 'payout', desk: 1 },
  ] };
  const inputs = [['AS'], ['2S'], ['3S'], null, ['5S'], null];
  const f = new Floor(spec, inputs);
  for (let i = 0; i < 6; i++) f.step();
  assert.deepStrictEqual(f.paid.map((h) => h[0]).sort(), ['2S', '3S', '5S', 'AS']);
  assert.strictEqual(f.inputPos, 4);
  assert(f.allDealt() && f.done());
  // Labelled desks: each payout records its desk, and expected payouts
  // name theirs.
  assert.deepStrictEqual(f.paid.map((h, n) => `${h[0]}@${f.paidAt[n]}`).sort(), ['2S@1', '3S@0', '5S@0', 'AS@0']);
  // ... and its hex, for drawing (also on floors whose desks have no labels).
  assert.deepStrictEqual(f.paid.map((h, n) => `${h[0]}@${f.paidHex[n]}`).sort(), ['2S@0,2', '3S@0,0', '5S@0,0', 'AS@0,0']);
  const at = (desks) => ({ expected: (t) => t.map((h, i) => h && { desk: desks[i % 2], hand: h }).filter(Boolean) });
  const r = runTest(spec, inputs, at([0, 1]));
  assert(r.ok, JSON.stringify(r));
  const wrong = runTest(spec, inputs, at([1, 0]));
  assert(!wrong.ok && wrong.stop === 'wrong' && wrong.wrong.length === 1 && wrong.missing.length === 4, 'the right hands at the wrong desks fail');
  const sim = new Sim(spec, inputs, at([1, 0]));
  while (!sim.finished) sim.step();
  assert.strictEqual(sim.status.kind, 'wrong');
  assert(/wrong desk|belongs at desk/.test(sim.status.msg), sim.status.msg);
  assert(runTest(spec, inputs, { expected: (t) => t.filter(Boolean) }).ok === false, 'a desk where none is expected');
}
console.log('uneven seats and labelled desks ok');

// Card limit: two duplicates feeding each other multiply the cards without
// bound; the run fails (overflow) instead of running out of memory.
{
  const spec = { cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'duplicate', out: { a: 0, b: 0 } },
    { at: [2, 0], kind: 'croupier', fn: 'duplicate', out: { a: 3, b: 3 } },
    { at: [1, 1], kind: 'payout' },
  ] };
  const pays = () => true;
  const r = runTest(spec, [['AS', 'KH']], pays);
  assert(r.overflow && !r.ok && !r.timeout, JSON.stringify(r));
  assert(r.rounds < 40, `overflowed in round ${r.rounds}`);
  const f = new Floor(spec, [['AS', 'KH']]);
  while (!f.overflowed()) f.step();
  assert(f.cardCount() > MAX_FLOOR_CARDS && f.cardCount() <= 4 * MAX_FLOOR_CARDS, String(f.cardCount()));
  assert.strictEqual(f.round, r.rounds);
  // The interactive simulator stops at the same round.
  const sim = new Sim(spec, [['AS', 'KH']], pays);
  while (!sim.finished) sim.step();
  assert.strictEqual(sim.status.kind, 'overflow');
  assert.strictEqual(sim.round, r.rounds);
}
// A machine that keeps a few cards in a loop is well under the limit.
{
  const f = new Floor({ cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } },
    { at: [2, 0], kind: 'croupier', fn: 'pass', out: { out: 3 } },
  ] }, [['AS', '2S', '3S']]);
  for (let i = 0; i < 20; i++) f.step();
  assert.strictEqual(f.cardCount(), 3);
  assert(!f.overflowed());
}
console.log('card limit ok');

// A player whose table is blocked has not handed over their next hand: a
// machine that jams before the last hand (even when that hand owes no payout)
// fails with undealt > 0 instead of passing early.
{
  const spec = { cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'gather', out: {} },
    { at: [2, 0], kind: 'payout' },
  ] };
  const r = runTest(spec, [['2C'], ['3C'], ['4C']], () => false);
  assert(!r.ok && r.undealt === 1 && r.stop === 'cycle', JSON.stringify(r));
}
console.log('blocked source handover ok');

// Floor.justDropped records hands dropped on the floor for one turn (unassigned
// ports, Suits/Deal drops, and off-table deposits), and Sim.back() restores it.
{
  const spec = { cells: [
    { at: [0, 0], kind: 'source', out: 0 },
    { at: [1, 0], kind: 'croupier', fn: 'suits', out: { S: 0 } },
    { at: [2, 0], kind: 'croupier', fn: 'pass', out: { out: 1 } },
    { at: [3, 0], kind: 'payout' },
  ] };
  const sim = new Sim(spec, [['AS', '2H', '3D']], { expected: () => [['9C']] });
  sim.step(); // round 1: dealt to suits
  assert.strictEqual(sim.floor.justDropped.length, 0);
  sim.step(); // round 2: suits drops 2H 3D on floor, sends AS east to pass
  assert.deepStrictEqual(
    sim.floor.justDropped.map((d) => ({ at: d.at, side: d.side, c: d.hand.map((x) => x.c) })),
    [{ at: [1, 0], side: null, c: ['2H', '3D'] }],
  );
  sim.step(); // round 3: pass drops AS out side 1 onto empty floor; round 2's drop is gone
  assert.deepStrictEqual(
    sim.floor.justDropped.map((d) => ({ at: d.at, side: d.side, c: d.hand.map((x) => x.c) })),
    [{ at: [2, 0], side: 1, c: ['AS'] }],
  );
  sim.step(); // round 4: nothing dropped now
  assert.strictEqual(sim.floor.justDropped.length, 0);
  sim.back(); // back to round 3
  assert.deepStrictEqual(sim.floor.justDropped.map((d) => d.hand.map((x) => x.c)), [['AS']]);
  sim.back(); // back to round 2
  assert.deepStrictEqual(sim.floor.justDropped.map((d) => d.hand.map((x) => x.c)), [['2H', '3D']]);
}
console.log('justDropped ok');
