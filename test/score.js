// Checks for src/score.js: the strict validator, solution hashes, and the
// port table (which must match the editor's croupier table).
import assert from 'node:assert';
import { LEVELS, BONUS, ALL_LEVELS } from '../src/levels.js';
import {
  PORTS, REQUIRED, validateCells, canonicalCells, solutionHash, scoreMachine, MAX_DECK, MAX_HAND, checkDeals, CHECK_DEALS, toSpec,
} from '../src/score.js';
import { runTest } from '../src/engine.js';
import { makeTests } from '../src/levels/shared.js';
import { CROUPIERS, toolFns, paletteTools, newCell, chipLabel, infoFor, arrowsOf, toolOf } from '../src/ui/croupiers.js';

const ALL = ALL_LEVELS;
const scoreTests = (level, cells) => level.tests.every((t) => runTest(toSpec(level, cells), t, level).ok);
const byId = new Map(ALL.map((l) => [l.id, l]));
const reference = async (level) => {
  const m = await import(`../solutions/levels/${level.id}.js`);
  const sol = m.default ?? Object.values(m)[0];
  return sol.cells ?? sol;
};

// PORTS matches the editor's table (expanding merged tools like `riffle` to
// their saved engine function names).
const expanded = Object.entries(CROUPIERS)
  .filter(([, info]) => !info.shoe)
  .flatMap(([k, info]) => toolFns(k).map((fn) => [fn, info]));
for (const [fn, info] of expanded) {
  assert.deepStrictEqual(PORTS[fn], info.deal ? ['to'] : info.ports, fn);
}
assert.strictEqual(Object.keys(CROUPIERS).length, 16, '16 croupier types in the UI');
assert.deepStrictEqual(Object.keys(PORTS).sort(), expanded.map(([fn]) => fn).sort());
assert.deepStrictEqual(REQUIRED, Object.fromEntries(expanded.filter(([, c]) => c.required).map(([fn, c]) => [fn, c.required])));
assert.deepStrictEqual(CROUPIERS.shoe.required, ['out']);
{
  // Merged Riffle tool: 16 tools on a full-palette floor, valid out/in cells.
  const full = ALL.find((l) => l.croupiers.length === Object.keys(PORTS).length + 1);
  assert(full);
  const tools = paletteTools(full);
  assert.strictEqual(tools.length, 16);
  assert.strictEqual(tools.filter((t) => t === 'riffle').length, 1);
  const free = full.floor[0];
  const outCell = newCell('riffle', free, 0);
  assert.deepStrictEqual(outCell, { at: free, kind: 'croupier', fn: 'outshuffle', out: { out: 0 } });
  const inCell = { ...outCell, fn: 'inshuffle' };
  assert(validateCells(full, [outCell]).cells && validateCells(full, [inCell]).cells);
  assert.strictEqual(chipLabel(outCell), 'OUT');
  assert.strictEqual(chipLabel(inCell), 'IN');
  assert.strictEqual(chipLabel({ kind: 'croupier', fn: 'riffle' }), 'RIFF');
  assert.strictEqual(toolOf(outCell), 'riffle');
  assert.strictEqual(toolOf(inCell), 'riffle');
  assert.strictEqual(infoFor(outCell), CROUPIERS.riffle);
  assert.strictEqual(infoFor(inCell), CROUPIERS.riffle);
  assert.deepStrictEqual(arrowsOf(outCell), [[0, 'out']]);
  assert.deepStrictEqual(arrowsOf(inCell), [[0, 'out']]);
}
console.log('ports ok');

// Every reference solution is valid, unchanged by validation, and (via JSON,
// as a submitted solution would be) still clears its floor.
for (const level of ALL) {
  const cells = await reference(level);
  const res = validateCells(level, JSON.parse(JSON.stringify(cells)));
  assert(res.cells, `${level.id}: ${res.error}`);
  assert.strictEqual(canonicalCells(res.cells), canonicalCells(cells), level.id);
  const score = await scoreMachine(level, res.cells);
  assert(score.ok, level.id);
  // The score comes from the published tests only, never the check deals.
  assert.deepStrictEqual({ croupiers: score.croupiers, rounds: score.rounds }, level.par, level.id);
}
console.log(`reference solutions valid and scored as par (${ALL.length})`);

// Rejections: anything the editor can't build.
{
  // A floor whose reference solution has a duplicate, and whose palette has
  // n of a kind and deal.
  let level, cells;
  for (const l of ALL) {
    if (!l.croupiers.includes('kind') || !l.croupiers.includes('deal')) continue;
    const c = await reference(l);
    if (c.some((x) => x.fn === 'duplicate')) { level = l; cells = c; break; }
  }
  const base = JSON.parse(JSON.stringify(cells));
  const free = level.floor.find((at) => ![...level.fixed, ...cells].some((c) => c.at[0] === at[0] && c.at[1] === at[1]));
  const reject = (why, change) => {
    const c = structuredClone(base);
    const out = change(c) ?? c;
    const res = validateCells(level, out);
    assert(res.error, `accepted: ${why}`);
  };
  const dup = base.findIndex((c) => c.fn === 'duplicate');
  const unused = Object.keys(PORTS).find((f) => !level.croupiers.includes(f));
  assert(free && unused);
  // The changes below are rejected for the reason given: the same cells
  // with an acceptable value pass.
  const accept = (why, change) => {
    const c = structuredClone(base);
    const res = validateCells(level, change(c) ?? c);
    assert(res.cells, `rejected: ${why}: ${res.error}`);
  };
  accept('kind n', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: 'kind', n: 3, out: {} }; });
  accept('a pass', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: 'pass', out: { out: 2 } }; });
  reject('a pass pointing nowhere (the editor always gives it a side)', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: 'pass', out: {} }; });
  reject('a pass with no out', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: 'pass' }; });
  accept('deal', (c) => { c.push({ at: free, kind: 'croupier', fn: 'deal', out: { to: [0, 0, 3] } }); });
  reject('not a list', () => ({}));
  reject('unknown field', (c) => { c[0].junk = 1; });
  reject('__proto__ field', () => JSON.parse(JSON.stringify(base).replace('"kind":', '"__proto__":{"x":1},"kind":')));
  reject('unknown kind', (c) => { c[0].kind = 'source'; });
  reject('fn not in palette', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: unused, out: {} }; });
  reject('fn not a function', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: 'constructor', out: {} }; });
  reject('kind n out of range', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: 'kind', n: -5, out: {} }; });
  reject('n on a pass', (c) => { c[0] = { at: c[0].at, kind: 'croupier', fn: 'pass', n: 3, out: {} }; });
  reject('string position', (c) => { c[0].at = c[0].at.map(String); });
  reject('fractional position', (c) => { c[0].at = [c[0].at[0] + 0.5, c[0].at[1]]; });
  reject('off the floor', (c) => { c[0].at = [99, 99]; });
  reject('on a fixed cell', (c) => { c[0].at = [...level.fixed[0].at]; });
  reject('two cells on one hex', (c) => { c.push({ ...c[0] }); });
  reject('side out of range', (c) => { c[dup].out.a = 6; });
  reject('unknown port', (c) => { c[dup].out.yes = 1; });
  reject('out not an object', (c) => { c[dup].out = 'x'; });
  reject('deal out a string', (c) => { c.push({ at: free, kind: 'croupier', fn: 'deal', out: 'x' }); });
  reject('deal to a string', (c) => { c.push({ at: free, kind: 'croupier', fn: 'deal', out: { to: 'ab' } }); });
  reject('facing (the editor never sets it)', (c) => { c[0].facing = 5; });
}
{
  // Shoes and War rules, on a floor that has both but not special cards.
  const level = ALL.find((l) => l.croupiers.includes('shoe') && l.croupiers.includes('war') && !l.specialCards?.length &&
    (l.warRules ?? ['high']).length === 1);
  const cells = await reference(level);
  const free = level.floor.find((at) => ![...level.fixed, ...cells].some((c) => c.at[0] === at[0] && c.at[1] === at[1]));
  const ok = (extra) => validateCells(level, [...cells, extra]);
  assert(ok({ at: free, kind: 'shoe', out: 0, deck: ['AS', 'KH'], once: true }).cells);
  assert(ok({ at: free, kind: 'shoe', deck: ['AS'] }).error, 'a shoe without a side');
  assert(ok({ at: free, kind: 'shoe', out: 0, deck: ['AS', '?'] }).error, 'special card not allowed here');
  assert(ok({ at: free, kind: 'shoe', out: 0, deck: ['1S'] }).error, 'not a card');
  assert(ok({ at: free, kind: 'shoe', out: 0, deck: [] }).cells, 'an empty deck (it deals nothing)');
  assert(ok({ at: free, kind: 'shoe', out: 0, deck: Array(MAX_DECK + 1).fill('AS') }).error, 'deck too long');
  assert(ok({ at: free, kind: 'shoe', out: 0, deck: ['AS'], facing: 1 }).error, 'facing on a shoe');
  const rule = (level.warRules ?? ['high'])[0];
  const other = rule === 'high' ? 'top' : 'high';
  assert(ok({ at: free, kind: 'croupier', fn: 'war', rule, dealer: 4, out: { win: 0 } }).cells);
  assert(ok({ at: free, kind: 'croupier', fn: 'war', rule, out: { win: 0 } }).error, 'War without a dealer side');
  assert(ok({ at: free, kind: 'croupier', fn: 'war', rule: other, out: {} }).error, 'War rule not allowed here');
  if (rule === 'top') assert(ok({ at: free, kind: 'croupier', fn: 'war', out: {} }).error, 'default rule not allowed here');
}
{
  // Hand: n from 1 to MAX_HAND.
  const level = ALL.find((l) => l.croupiers.includes('hand'));
  const cells = await reference(level);
  const free = level.floor.find((at) => ![...level.fixed, ...cells].some((c) => c.at[0] === at[0] && c.at[1] === at[1]));
  const ok = (n) => validateCells(level, [...cells, { at: free, kind: 'croupier', fn: 'hand', n, out: { out: 0 } }]);
  assert(ok(1).cells && ok(13).cells && ok(MAX_HAND).cells, 'Hand n 1 to MAX_HAND');
  assert(ok(0).error && ok(MAX_HAND + 1).error && ok(2.5).error, 'Hand n out of range');
  assert.strictEqual(MAX_HAND, 52);
}
console.log('validation rejects ok');

// Hashes: 32 hex digits, the same for the same machine written differently,
// different for a different machine.
{
  const level = byId.get('upper-hand');
  const cells = await reference(level);
  const h = await solutionHash(cells);
  assert.match(h, /^[0-9a-f]{32}$/);
  const shuffled = [...cells].reverse().map((c) => Object.fromEntries(Object.entries(c).reverse()));
  assert.strictEqual(await solutionHash(shuffled), h, 'cell and field order');
  assert.strictEqual(await solutionHash(cells.map((c) => ({ ...c, facing: 0 }))), h, 'default fields');
  const moved = structuredClone(cells);
  moved[0].out = { ...moved[0].out, [Object.keys(moved[0].out)[0]]: (Object.values(moved[0].out)[0] + 1) % 6 };
  assert.notStrictEqual(await solutionHash(moved), h, 'a different machine');
}
console.log('solution hashes ok');

// Check deals: dealt like the floor's random tests, the same for the same
// machine however it is written, different for a different machine or floor.
{
  const level = byId.get('upper-hand');
  const cells = await reference(level);
  const deals = await checkDeals(level, cells);
  assert.strictEqual(deals.length, CHECK_DEALS);
  const published = level.tests.at(-1); // a random test, dealt the same way
  for (const t of deals) {
    assert.strictEqual(t.length, published.length);
    assert(t.every((hand) => hand.length === published[0].length));
    assert.strictEqual(new Set(t.flat()).size, t.flat().length, 'one deck per deal');
  }
  const shuffled = [...cells].reverse().map((c) => Object.fromEntries(Object.entries(c).reverse()));
  assert.deepStrictEqual(await checkDeals(level, shuffled), deals);
  const moved = structuredClone(cells);
  moved[0].at = [moved[0].at[0] + 1, moved[0].at[1]];
  assert.notDeepStrictEqual(await checkDeals(level, moved), deals);
  assert.notDeepStrictEqual(await checkDeals({ ...level, id: 'another-floor' }, cells), deals);
  assert(!deals.some((d) => level.tests.some((t) => JSON.stringify(t) === JSON.stringify(d))), 'not the published tests');
  // A floor whose tests weren't made by makeTests has none.
  assert.deepStrictEqual(await checkDeals({ ...level, tests: [[['AS']]] }, cells), []);
}
{
  // A machine fitted to the published tests: on a floor that pays hearts but
  // whose tests (unluckily) deal only hearts, "pay everything" passes the
  // tests and fails the check deals.
  const base = byId.get('opening-night');
  const level = {
    ...base, id: 'hearts-test', pays: (hand) => hand[0][1] === 'H',
    tests: makeTests({ handSize: 1, handsPerTest: 8, nRandom: 0, fixed: [['AH', '2H', '3H', '4H', '5H', '6H', '7H', '8H']] }),
  };
  const cells = await reference(base);
  assert(scoreTests(level, cells), 'passes the published tests');
  assert(!(await scoreMachine(level, cells)).ok, 'fails its check deals');
  assert((await scoreMachine(base, cells)).ok);
}
console.log('check deals ok');

// Moving the player and the chip desk (src/score.js: desksMove, moverFloor, movers).
{
  const { desksMove, buildable, moverFloor, sanitizeCells, withMovers, fixedOf } = await import('../src/score.js');
  // Every floor moves its players and desks unless bolted down (`boltDesks`).
  for (const level of ALL) {
    assert.strictEqual(desksMove(level), !level.boltDesks, level.id);
  }
  // Chapter 1 (Hearts) bolts every floor; movable desks debut at A♦ High Card.
  for (const level of LEVELS.filter((l) => l.chapter === 1)) {
    assert(!desksMove(level), `${level.id} stays bolted in chapter 1`);
  }
  for (const id of ['crossed-wires', 'uneven-tables']) {
    assert(!desksMove(byId.get(id)), `${id} stays bolted`);
  }
  for (const id of ['high-card', 'face-off', 'pot-luck', 'follow-suit', 'dumbwaiter']) {
    assert(desksMove(byId.get(id)), `${id} is unbolted`);
  }
  // High Card starts new runs with `startCells` (player west, desk east) while
  // keeping `fixed` unchanged so existing solutions keep their canonical form and par.
  const highCard = byId.get('high-card');
  const hcRef = await reference(highCard);
  assert.deepStrictEqual(validateCells(highCard, highCard.startCells).cells, highCard.startCells, 'High Card startCells valid');
  const hcScore = await scoreMachine(highCard, hcRef);
  assert(hcScore.ok && hcScore.croupiers === highCard.par.croupiers && hcScore.rounds === highCard.par.rounds, 'existing High Card solutions stay valid at par');
  // Dumbwaiter (`stayInRoom: true`): player and desk move within their own rooms, never across the wall.
  const dumbwaiter = byId.get('dumbwaiter');
  const dwPlayer = dumbwaiter.fixed.find((c) => c.kind === 'source');
  const dwDesk = dumbwaiter.fixed.find((c) => c.kind === 'payout');
  const pRoom = moverFloor(dumbwaiter, dwPlayer), dRoom = moverFloor(dumbwaiter, dwDesk);
  assert(pRoom.size > 0 && dRoom.size > 0 && pRoom.size + dRoom.size === buildable(dumbwaiter).size, 'Dumbwaiter rooms partition the buildable floor');
  assert(![...pRoom].some((k) => dRoom.has(k)), 'Dumbwaiter rooms are disjoint');
  assert(!validateCells(dumbwaiter, [{ at: [-3, 0], kind: 'source', out: 0 }]).error, 'Dumbwaiter player moves within its room');
  assert(!validateCells(dumbwaiter, [{ at: [3, 0], kind: 'payout' }]).error, 'Dumbwaiter desk moves within its room');
  assert.match(validateCells(dumbwaiter, [{ at: [3, 0], kind: 'source', out: 0 }]).error, /not in its room/, 'Dumbwaiter player rejected in desk room');
  assert.match(validateCells(dumbwaiter, [{ at: [-3, 0], kind: 'payout' }]).error, /not in its room/, 'Dumbwaiter desk rejected in player room');
  assert.deepStrictEqual(sanitizeCells(dumbwaiter, [{ at: [3, 0], kind: 'source', out: 0 }, { at: [-3, 0], kind: 'payout' }]), [], 'sanitizeCells strips out-of-room movers');
  // Upper Hand's reference ends Wheel → Pass → desk: the desk can stand on
  // the Pass's hex instead, and its old starting hex is an ordinary buildable
  // floor hex where a croupier may stand once the desk moves away.
  const level = byId.get('upper-hand');
  const ref = await reference(level);
  const desk = level.fixed.find((c) => c.kind === 'payout'), player = level.fixed.find((c) => c.kind === 'source');
  assert(buildable(level).has(desk.at.join(',')) && buildable(level).has(player.at.join(',')), 'movable starting hexes are buildable');
  const pass = ref.find((c) => c.fn === 'pass' && c.at.join() === '1,0');
  assert(pass, 'the reference has a pass by the desk');
  const moved = [...ref.filter((c) => c !== pass), { at: pass.at, kind: 'payout' }];
  assert.deepStrictEqual(validateCells(level, moved).cells, moved, 'a moved desk is valid');
  const res = await scoreMachine(level, moved);
  assert(res.ok && res.croupiers === ref.length - 1, 'and clears the floor with one croupier fewer');
  assert.strictEqual(fixedOf(level, moved).find((c) => c.kind === 'payout'), moved.at(-1));
  // A croupier may stand on a vacated starting hex, and player + desk may swap places.
  const onVacated = [...moved, { at: [...desk.at], kind: 'croupier', fn: 'pass', out: { out: 3 } }];
  assert.deepStrictEqual(validateCells(level, onVacated).cells, onVacated, 'croupier on vacated desk hex is valid');
  assert.strictEqual(sanitizeCells(level, onVacated).length, onVacated.length, 'sanitizeCells keeps croupier on vacated desk hex');
  const swapped = [...ref, { at: [...desk.at], kind: 'source', out: 3 }, { at: [...player.at], kind: 'payout' }];
  assert.deepStrictEqual(validateCells(level, swapped).cells, swapped, 'player and desk may swap starting hexes');
  // A mover where the level puts it isn't part of the machine: the editor
  // leaves it out, the validator refuses it, and machines from before are
  // unchanged (same canonical form, so same hash and check deals).
  assert.deepStrictEqual(sanitizeCells(level, [...ref, { ...desk }, { ...player }]), sanitizeCells(level, ref));
  assert.strictEqual(canonicalCells(sanitizeCells(level, withMovers(level, ref))), canonicalCells(ref));
  assert.match(validateCells(level, [...ref, { ...desk }]).error, /not moved/);
  // A player turned in place is moved.
  assert(!validateCells(level, [...ref, { ...player, out: 1 }]).error);
  // Refused: twice, onto a croupier, off the floor, onto the player who
  // stays put, unknown fields, and anything on a floor that bolts them (or a bolted shoe).
  const ok = (cells) => !validateCells(level, cells).error;
  assert(!ok([...moved, { at: [0, 1], kind: 'payout' }]), 'moved twice');
  assert(!ok([...ref, { at: ref[0].at, kind: 'payout' }]), 'onto a croupier');
  assert(!ok([...ref, { at: [9, 9], kind: 'payout' }]), 'off the floor');
  assert(!ok([...ref, { at: player.at, kind: 'payout' }]), 'onto the player');
  assert(!ok([...ref, { at: [...desk.at], kind: 'croupier', fn: 'pass', out: { out: 0 } }]), 'croupier onto unmoved desk');
  assert(ok([...ref.filter((c) => c !== pass), { at: pass.at, kind: 'payout' }, { at: [0, 1], kind: 'source', out: 0 }]), 'both moved');
  assert(!ok([...moved.slice(0, -1), { at: pass.at, kind: 'payout', facing: 2 }]), 'unknown field');
  // Multi-player, multi-desk floor (Pot Luck: seats 0, 1 and desks 0, 1).
  const potLuck = byId.get('pot-luck');
  const plRef = await reference(potLuck);
  const [pA, pB] = potLuck.fixed.filter((c) => c.kind === 'source');
  const [dX, dY] = potLuck.fixed.filter((c) => c.kind === 'payout');
  assert.strictEqual(canonicalCells(sanitizeCells(potLuck, withMovers(potLuck, plRef))), canonicalCells(plRef), 'unmoved multi-movers strip cleanly');
  const swapPlayers = [
    { at: [...pB.at], kind: 'source', out: pB.out, seat: 0 },
    { at: [...pA.at], kind: 'source', out: pA.out, seat: 1 },
  ];
  assert.deepStrictEqual(validateCells(potLuck, swapPlayers).cells, swapPlayers, 'seated players may swap places');
  assert.notStrictEqual(
    canonicalCells([{ at: [0, 2], kind: 'payout', desk: 0 }]),
    canonicalCells([{ at: [0, 2], kind: 'payout', desk: 1 }]),
    'desk 0 and desk 1 have distinct canonical forms',
  );
  assert.match(validateCells(potLuck, [{ at: [0, 2], kind: 'payout' }]).error, /no such player or desk/, 'missing desk label rejected');
  assert.match(validateCells(potLuck, [{ at: [0, 2], kind: 'payout', desk: 2 }]).error, /no such player or desk/, 'out-of-range desk label rejected');
  assert.match(validateCells(potLuck, [{ at: [0, 2], kind: 'payout', desk: 0 }, { at: [1, 2], kind: 'payout', desk: 0 }]).error, /moved twice/, 'same desk moved twice rejected');
  assert(!validateCells(potLuck, [{ at: [...dY.at], kind: 'payout', desk: 0 }, { at: [0, 2], kind: 'payout', desk: 1 }]).error, 'desk X may take vacated desk Y hex');
  const bolted = byId.get('opening-night');
  assert(bolted.boltDesks && !desksMove(bolted));
  assert(!buildable(bolted).has(bolted.fixed[0].at.join(',')), 'bolted starting hexes are not buildable');
  const oneDeck = byId.get('one-deck');
  const boltedShoe = oneDeck.fixed.find((c) => c.kind === 'shoe');
  assert(desksMove(oneDeck) && !buildable(oneDeck).has(boltedShoe.at.join(',')), 'bolted shoe hex is not buildable even when desks move');
  assert.match(validateCells(bolted, [{ at: [0, 0], kind: 'payout' }]).error, /bolted/);
  assert.deepStrictEqual(sanitizeCells(bolted, [{ at: [0, 0], kind: 'payout' }]), []);
  // sanitizeCells keeps a croupier off a moved desk's hex, and off an unmoved player's hex.
  assert.deepStrictEqual(sanitizeCells(level, [{ at: pass.at, kind: 'payout' }, pass, { at: [...player.at], kind: 'croupier', fn: 'pass', out: { out: 0 } }]), [{ at: pass.at, kind: 'payout' }]);
  // On a bolted floor movers in a machine are ignored by the engine.
  assert.deepStrictEqual(toSpec(bolted, [{ at: [0, 0], kind: 'payout' }]).cells, bolted.fixed);
}
console.log('moving players and desks ok');
