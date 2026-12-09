// Tests for the database rules and the scoring function,
// against the Firebase emulators. Run from test/emulator: npm ci && npm test
// (which starts the database and functions emulators and runs this).
//
// Namespaces (database instances) in the emulator:
//   rules-tests            the rules, exercised with client contexts
//   direct-tests           processSolution and addPoint called directly
//   zygoloid-stacked-deck  end to end: the deployed trigger scores a submission
// (The project's kill switch lives, and is tested, with the project's own
// infrastructure, not here.)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { LEVELS, BONUS, ALL_LEVELS } from '../../src/levels.js';
import { RULES_VERSION } from '../../src/engine.js';
import { solutionHash, scoreMachine } from '../../src/score.js';

const HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
assert(HOST, 'run under firebase emulators:exec');
const [host, port] = HOST.split(':');
const RULES = readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8');
const TS = { '.sv': 'timestamp' };
const url = (ns) => `https://${ns}.firebaseio.com`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The emulator's REST API as the owner (bypasses rules).
async function owner(ns, path, method = 'GET', body) {
  const res = await fetch(`http://${HOST}/${path}.json?ns=${ns}`, {
    method, headers: { Authorization: 'Bearer owner' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${ns}/${path}: ${res.status} ${await res.text()}`);
  return res.json();
}
for (const ns of ['rules-tests', 'zygoloid-stacked-deck']) {
  await owner(ns, '.settings/rules', 'PUT', JSON.parse(RULES));
  await owner(ns, 'config/rulesVersion', 'PUT', RULES_VERSION);
}

const ALL = ALL_LEVELS;
const byId = new Map(ALL.map((l) => [l.id, l]));
const reference = async (id) => {
  const m = await import(`../../solutions/levels/${id}.js`);
  const sol = m.default ?? Object.values(m)[0];
  return sol.cells ?? sol;
};
const LEVEL = 'upper-hand';
const CELLS = await reference(LEVEL);
const HASH = await solutionHash(CELLS);
const PAR = await scoreMachine(byId.get(LEVEL), CELLS);
assert(PAR.ok);
// Two duplicates feeding each other: valid, but it fails on the card limit.
const BOMB = [
  { at: [-1, 0], kind: 'croupier', fn: 'duplicate', out: { a: 0, b: 0 } },
  { at: [0, 0], kind: 'croupier', fn: 'duplicate', out: { a: 3, b: 3 } },
];

// ---------- rules ----------
const env = await initializeTestEnvironment({ projectId: 'demo-stacked-deck', database: { host, port: Number(port) } });
const ctx = (uid, provider) => (uid ? env.authenticatedContext(uid, { firebase: { sign_in_provider: provider } }) : env.unauthenticatedContext());
const as = (uid, provider = 'google.com') => ctx(uid, provider).database(url('rules-tests'));
const anonDb = as(null);
const submission = (uid, { level = LEVEL, hash = HASH, cells = JSON.stringify(CELLS), rules = RULES_VERSION, limitLevel = level, limitHash = hash, extra = {} } = {}) => ({
  [`limits/${uid}/submit`]: { level: limitLevel, hash: limitHash, at: TS },
  [`solutions/${uid}/${level}/${hash}`]: { cells, at: Date.now(), rules, ...extra },
});
let n = 0;
const fresh = () => `u${++n}`; // a new user, so the one-a-second limit never interferes

{
  const u = fresh();
  await assertFails(anonDb.ref('config').get());
  await assertSucceeds(as(u).ref('config').get());
  await assertFails(anonDb.ref(`stats/v${RULES_VERSION}`).get());
  await assertSucceeds(as(u).ref(`stats/v${RULES_VERSION}/${LEVEL}`).get());
  await assertFails(anonDb.ref(`best/v${RULES_VERSION}`).get());
  await assertSucceeds(as(u).ref(`best/v${RULES_VERSION}`).get());
  await assertFails(as(u).ref(`best/v${RULES_VERSION}/${LEVEL}`).set({ croupiers: 1, rounds: 1 }));
  await assertFails(as(u).ref('/').get());
  // Signing in with Google is the opt-in: other kinds of account get nothing.
  for (const provider of ['anonymous', 'password', 'custom']) {
    await assertFails(as(u, provider).ref('config').get());
    await assertFails(as(u, provider).ref(`stats/v${RULES_VERSION}/${LEVEL}`).get());
    await assertFails(as(u, provider).ref(`best/v${RULES_VERSION}`).get());
  }
  await assertFails(as(u).ref('anything').set(1));
  await assertFails(as(u).ref('config/rulesVersion').set(RULES_VERSION + 1));
}
console.log('rules: config, stats and best ok');

{
  // A valid submission, by a player signed in with Google, and the same
  // write by an anonymous account (refused).
  const u = fresh();
  await assertFails(as(u, 'anonymous').ref().update(submission(u)));
  await assertSucceeds(as(u).ref().update(submission(u)));
  await assertFails(as(u, 'anonymous').ref(`solutions/${u}`).get());
  await assertSucceeds(as(u).ref(`solutions/${u}`).get());
  await assertFails(as(fresh()).ref(`solutions/${u}`).get());
  // Never changed or deleted afterwards.
  await assertFails(as(u).ref(`solutions/${u}/${LEVEL}/${HASH}/cells`).set('[]'));
  await assertFails(as(u).ref(`solutions/${u}/${LEVEL}/${HASH}`).remove());
  await assertFails(as(u).ref(`solutions/${u}`).remove());
  // At most one a second.
  const other = await solutionHash(BOMB);
  await assertFails(as(u).ref().update(submission(u, { hash: other, cells: JSON.stringify(BOMB) })));
  await sleep(1100);
  await assertSucceeds(as(u).ref().update(submission(u, { hash: other, cells: JSON.stringify(BOMB) })));
  // The clock can't be reset.
  await assertFails(as(u).ref(`limits/${u}/submit`).remove());
  await assertFails(as(u).ref(`limits/${u}/submit`).set({ level: LEVEL, hash: HASH, at: 1 }));
}
{
  const h2 = await solutionHash(BOMB);
  const bad = async (why, write) => { const u = fresh(); await assertFails(write(u)); return why; };
  await bad('no limits entry', (u) => as(u).ref(`solutions/${u}/${LEVEL}/${HASH}`).set({ cells: '[]', at: 1, rules: RULES_VERSION }));
  await bad('two solutions in one write', (u) => as(u).ref().update({
    ...submission(u), [`solutions/${u}/${LEVEL}/${h2}`]: { cells: '[]', at: 1, rules: RULES_VERSION },
  }));
  await bad('same hash on two floors', (u) => as(u).ref().update({
    ...submission(u), [`solutions/${u}/opening-night/${HASH}`]: { cells: '[]', at: 1, rules: RULES_VERSION },
  }));
  await bad('limit names another floor', (u) => as(u).ref().update(submission(u, { limitLevel: 'opening-night' })));
  await bad('limit names another hash', (u) => as(u).ref().update(submission(u, { limitHash: h2 })));
  await bad('unknown floor', (u) => as(u).ref().update(submission(u, { level: 'no-such-floor' })));
  await bad('not a hash', (u) => as(u).ref().update(submission(u, { hash: 'x'.repeat(32) })));
  await bad('old rules version', (u) => as(u).ref().update(submission(u, { rules: RULES_VERSION - 1 })));
  await bad('future rules version', (u) => as(u).ref().update(submission(u, { rules: 1e300 })));
  await bad('machine too long', (u) => as(u).ref().update(submission(u, { cells: 'x'.repeat(10001) })));
  await bad('machine not a string', (u) => as(u).ref().update(submission(u, { cells: { a: 1 } })));
  await bad('a score from the client', (u) => as(u).ref().update(submission(u, { extra: { score: { croupiers: 1, rounds: 1 } } })));
  await bad('another field', (u) => as(u).ref().update(submission(u, { extra: { junk: 'x' } })));
  await bad("another player's solutions", (u) => as(u).ref().update({
    [`limits/${u}/submit`]: { level: LEVEL, hash: HASH, at: TS },
    [`solutions/victim/${LEVEL}/${HASH}`]: { cells: '[]', at: 1, rules: RULES_VERSION },
  }));
  await bad('signed out', () => anonDb.ref().update(submission('nobody')));
  // A machine at the size limit is fine.
  const u = fresh();
  await assertSucceeds(as(u).ref().update(submission(u, { cells: 'x'.repeat(10000) })));
}
console.log('rules: solutions ok');

{
  const [a, b, c] = [fresh(), fresh(), fresh()];
  await owner('rules-tests', `scores/v${RULES_VERSION}/${a}/${LEVEL}`, 'PUT', { '3_20': true });
  await owner('rules-tests', `profiles/${a}`, 'PUT', { name: 'Ann' });
  await owner('rules-tests', `friends/${a}/${b}`, 'PUT', true);
  await assertSucceeds(as(a).ref(`scores/v${RULES_VERSION}/${a}`).get());
  await assertFails(as(b, 'anonymous').ref(`scores/v${RULES_VERSION}/${a}`).get());
  await assertFails(as(a, 'anonymous').ref(`friends/${a}`).get());
  await assertSucceeds(as(b).ref(`scores/v${RULES_VERSION}/${a}`).get());
  await assertSucceeds(as(b).ref(`profiles/${a}`).get());
  await assertFails(as(c).ref(`scores/v${RULES_VERSION}/${a}`).get());
  await assertFails(as(c).ref(`profiles/${a}`).get());
  await assertFails(as(a).ref(`scores/v${RULES_VERSION}`).get());
  await assertFails(as(a).ref(`scores/v${RULES_VERSION}/${a}/${LEVEL}`).set({ '1_1': true }));
  await assertFails(as(a).ref(`stats/v${RULES_VERSION}/${LEVEL}/players`).set(1000));
  await assertSucceeds(as(a).ref(`friends/${a}`).get());
  await assertFails(as(b).ref(`friends/${a}`).get());
  await assertFails(as(c).ref(`friends/${a}/${c}`).set(true));
  await assertFails(as(a).ref(`friends/${a}/${b}`).remove());
}
console.log('rules: scores, stats, profiles and friends ok');

{
  const g = fresh();
  const google = (uid) => as(uid);
  const save = `saves/${g}/${LEVEL}`;
  await assertSucceeds(google(g).ref(save).set({ work: { cells: '[]', at: TS }, solved: true }));
  await assertSucceeds(google(g).ref(`${save}/work`).set({ cells: JSON.stringify(CELLS), at: TS }));
  await assertSucceeds(google(g).ref(`saves/${g}`).get());
  await assertFails(as(g, 'anonymous').ref(`${save}/solved`).set(true)); // the same uid, but anonymous
  await assertFails(as(g, 'password').ref(`${save}/solved`).set(true)); // only Google
  await assertFails(google(fresh()).ref(`saves/${g}`).get());
  await assertFails(google(fresh()).ref(`${save}/solved`).set(true));
  await assertFails(google(g).ref(`saves/${g}`).set('x'.repeat(1000)));
  await assertFails(google(g).ref(save).set('x'));
  await assertFails(google(g).ref(`${save}/deleted`).set('x'));
  await assertFails(google(g).ref(`saves/${g}/no-such-floor/solved`).set(true));
  await assertFails(google(g).ref(`${save}/work`).set({ cells: '[]', at: 1 }));
  await assertFails(google(g).ref(`${save}/work`).set({ cells: 'x'.repeat(10001), at: TS }));
  await assertFails(google(g).ref(`${save}/junk`).set(1));
  // `deleted` may only name the player's own uploaded solutions.
  await assertFails(google(g).ref(`${save}/deleted/${HASH}`).set(true));
  await owner('rules-tests', `solutions/${g}/${LEVEL}/${HASH}`, 'PUT', { cells: '[]', at: 1, rules: RULES_VERSION });
  await assertSucceeds(google(g).ref(`${save}/deleted/${HASH}`).set(true));
  await assertSucceeds(google(g).ref(`saves/${g}`).remove());
  // Profiles.
  await assertSucceeds(google(g).ref(`profiles/${g}`).set({ name: 'Gina' }));
  await assertFails(as(g, 'anonymous').ref(`profiles/${g}`).set({ name: 'Anon' }));
  await assertFails(google(g).ref(`profiles/${g}`).set({ name: 'x'.repeat(41) }));
  await assertFails(google(g).ref(`profiles/${g}`).set({ name: '' }));
  await assertFails(google(g).ref(`profiles/${g}`).set({ name: 'Gina', email: 'g@example.com' }));
  await assertFails(google(g).ref(`profiles/${g}`).set('Gina'));
}
console.log('rules: saves and profiles ok');
await env.cleanup();

// ---------- processSolution and addPoint, called directly ----------
const fnRequire = createRequire(new URL('../../functions/package.json', import.meta.url));
const admin = { ...fnRequire('firebase-admin/app'), ...fnRequire('firebase-admin/database') };
const { processSolution, addPoint, judgeSolution } = await import('../../functions/solutions.js');
const app = admin.initializeApp({ projectId: 'demo-stacked-deck' }, 'tests');
const direct = admin.getDatabaseWithUrl(url('direct-tests'), app);
await direct.ref('/').set(null);
const put = (uid, hash, sol) => direct.ref(`solutions/${uid}/${LEVEL}/${hash}`).set({ at: 1, rules: RULES_VERSION, ...sol });
const stats = async () => (await direct.ref(`stats/v${RULES_VERSION}/${LEVEL}`).get()).val();
const key = `${PAR.croupiers}_${PAR.rounds}`;

{
  await put('p1', HASH, { cells: JSON.stringify(CELLS) });
  assert.strictEqual(await processSolution(direct, { uid: 'p1', level: LEVEL, hash: HASH }), 'scored');
  assert.deepStrictEqual((await direct.ref(`solutions/p1/${LEVEL}/${HASH}/score`).get()).val(), { croupiers: PAR.croupiers, rounds: PAR.rounds });
  assert.deepStrictEqual((await direct.ref(`scores/v${RULES_VERSION}/p1/${LEVEL}`).get()).val(), { [key]: true });
  assert.deepStrictEqual(await stats(), { points: { [key]: 1 }, players: 1 });
  assert.deepStrictEqual((await direct.ref(`best/v${RULES_VERSION}/${LEVEL}`).get()).val(), { croupiers: PAR.croupiers, rounds: PAR.rounds });
  // Repeating changes nothing.
  assert.strictEqual(await processSolution(direct, { uid: 'p1', level: LEVEL, hash: HASH }), 'done already');
  await direct.ref(`solutions/p1/${LEVEL}/${HASH}/score`).remove();
  assert.strictEqual(await processSolution(direct, { uid: 'p1', level: LEVEL, hash: HASH }), 'scored');
  assert.deepStrictEqual(await stats(), { points: { [key]: 1 }, players: 1 });
  // A second player with the same machine.
  await put('p2', HASH, { cells: JSON.stringify(CELLS) });
  assert.strictEqual(await processSolution(direct, { uid: 'p2', level: LEVEL, hash: HASH }), 'scored');
  assert.deepStrictEqual(await stats(), { points: { [key]: 2 }, players: 2 });
}
{
  // A valid machine that doesn't clear the floor (the card bomb): broken, no point.
  const h = await solutionHash(BOMB);
  await put('p3', h, { cells: JSON.stringify(BOMB) });
  assert.strictEqual(await processSolution(direct, { uid: 'p3', level: LEVEL, hash: h }), 'broken');
  assert.deepStrictEqual((await direct.ref(`solutions/p3/${LEVEL}/${h}/score`).get()).val(), { broken: true });
  assert.strictEqual((await direct.ref(`scores/v${RULES_VERSION}/p3`).get()).val(), null);
}
{
  // Invalid submissions become tombstones without their contents.
  const cases = [
    ['not JSON', HASH, { cells: '[{' }, LEVEL],
    ['unknown field', HASH, { cells: JSON.stringify(CELLS.map((c, i) => (i ? c : { ...c, junk: 1 }))) }, LEVEL],
    ['wrong hash', 'f'.repeat(32), { cells: JSON.stringify(CELLS) }, LEVEL],
    ['unknown floor', HASH, { cells: JSON.stringify(CELLS) }, 'no-such-floor'],
  ];
  for (const [why, h, sol, level] of cases) {
    const uid = `t-${why.replace(/ /g, '-')}`;
    await direct.ref(`solutions/${uid}/${level}/${h}`).set({ at: 5, rules: RULES_VERSION, ...sol });
    const res = await processSolution(direct, { uid, level, hash: h });
    assert(res.startsWith('invalid'), `${why}: ${res}`);
    const node = (await direct.ref(`solutions/${uid}/${level}/${h}`).get()).val();
    assert.deepStrictEqual(Object.keys(node).sort(), ['at', 'invalid', 'rules'], why);
    assert.strictEqual(await processSolution(direct, { uid, level, hash: h }), 'done already');
  }
}
{
  // Another rules version, and paused scoring, are left alone.
  await put('p4', HASH, { cells: JSON.stringify(CELLS), rules: RULES_VERSION - 1 });
  assert.strictEqual(await processSolution(direct, { uid: 'p4', level: LEVEL, hash: HASH }), 'other version');
  await put('p5', HASH, { cells: JSON.stringify(CELLS) });
  await direct.ref('config/scoringPaused').set(true);
  assert.strictEqual(await processSolution(direct, { uid: 'p5', level: LEVEL, hash: HASH }), 'paused');
  await direct.ref('config/scoringPaused').remove();
  assert.strictEqual(await processSolution(direct, { uid: 'p5', level: LEVEL, hash: HASH }), 'scored');
}
{
  // Seated players, payouts in order, hands of mixed sizes and a floor's own
  // deals: the server (the game code copied into functions/) scores these
  // floors' references at par.
  for (const id of ['showdown', 'mirror-image', 'last-in-first-out', 'rising']) {
    const cells = await reference(id);
    const h = await solutionHash(cells);
    await direct.ref(`solutions/p7/${id}/${h}`).set({ at: 1, rules: RULES_VERSION, cells: JSON.stringify(cells) });
    assert.strictEqual(await processSolution(direct, { uid: 'p7', level: id, hash: h }), 'scored', id);
    const { croupiers, rounds } = byId.get(id).par;
    assert.deepStrictEqual((await direct.ref(`solutions/p7/${id}/${h}/score`).get()).val(), { croupiers, rounds }, id);
  }
  // Movers in submitted solutions: a moved desk on Upper Hand scores one
  // croupier fewer, and an out-of-room mover on Dumbwaiter is tombstoned.
  const uhRef = await reference('upper-hand');
  const uhMoved = [...uhRef.filter((c) => !(c.fn === 'pass' && c.at.join() === '1,0')), { at: [1, 0], kind: 'payout' }];
  const uhHash = await solutionHash(uhMoved);
  await direct.ref(`solutions/p7/upper-hand/${uhHash}`).set({ at: 1, rules: RULES_VERSION, cells: JSON.stringify(uhMoved) });
  assert.strictEqual(await processSolution(direct, { uid: 'p7', level: 'upper-hand', hash: uhHash }), 'scored');
  assert.strictEqual((await direct.ref(`solutions/p7/upper-hand/${uhHash}/score/croupiers`).get()).val(), uhRef.length - 1);
  const badRoom = [{ at: [3, 0], kind: 'source', out: 0 }];
  const badHash = await solutionHash(badRoom);
  await direct.ref(`solutions/p7/dumbwaiter/${badHash}`).set({ at: 1, rules: RULES_VERSION, cells: JSON.stringify(badRoom) });
  assert.match(await processSolution(direct, { uid: 'p7', level: 'dumbwaiter', hash: badHash }), /^invalid/);
  assert.match((await direct.ref(`solutions/p7/dumbwaiter/${badHash}/invalid`).get()).val(), /not in its room/);
}
{
  // Frontiers: points that don't beat each other are both kept; a point
  // beating both replaces them; repeats and beaten points change nothing,
  // even when run at the same time.
  const lvl = 'opening-night';
  const s = async () => (await direct.ref(`stats/v1/${lvl}`).get()).val();
  const f = async () => Object.keys((await direct.ref(`scores/v1/q/${lvl}`).get()).val() ?? {}).sort();
  await addPoint(direct, 1, 'q', lvl, { croupiers: 10, rounds: 50 });
  await addPoint(direct, 1, 'q', lvl, { croupiers: 12, rounds: 40 });
  assert.deepStrictEqual(await f(), ['10_50', '12_40']);
  assert.strictEqual(await addPoint(direct, 1, 'q', lvl, { croupiers: 12, rounds: 45 }), null);
  await addPoint(direct, 1, 'q', lvl, { croupiers: 9, rounds: 39 });
  assert.deepStrictEqual(await f(), ['9_39']);
  assert.deepStrictEqual(await s(), { points: { '10_50': 0, '12_40': 0, '9_39': 1 }, players: 1 });
  await Promise.all(Array.from({ length: 8 }, () => addPoint(direct, 1, 'q', lvl, { croupiers: 8, rounds: 39 })));
  assert.deepStrictEqual(await f(), ['8_39']);
  assert.deepStrictEqual(await s(), { points: { '10_50': 0, '12_40': 0, '9_39': 0, '8_39': 1 }, players: 1 });
}
console.log('processSolution and addPoint ok');

{
  // Each floor's best known score: lowered by new points (also when they
  // arrive together), recomputed from the stats when a point holding it
  // goes (also when two go together), and gone when nobody has a point.
  const { removePoint, removeFrontier } = await import('../../functions/solutions.js');
  const lvl = 'two-tables';
  const rec = async () => (await direct.ref(`best/v2/${lvl}`).get()).val();
  await addPoint(direct, 2, 'a', lvl, { croupiers: 6, rounds: 50 });
  assert.deepStrictEqual(await rec(), { croupiers: 6, rounds: 50 });
  await addPoint(direct, 2, 'b', lvl, { croupiers: 8, rounds: 40 });
  assert.deepStrictEqual(await rec(), { croupiers: 6, rounds: 40 });
  await addPoint(direct, 2, 'c', lvl, { croupiers: 9, rounds: 60 });
  assert.deepStrictEqual(await rec(), { croupiers: 6, rounds: 40 });
  await Promise.all([[5, 70], [7, 35], [4, 90]].map(([croupiers, rounds], i) => addPoint(direct, 2, `d${i}`, lvl, { croupiers, rounds })));
  assert.deepStrictEqual(await rec(), { croupiers: 4, rounds: 35 });
  await removeFrontier(direct, 2, 'c', lvl);
  assert.deepStrictEqual(await rec(), { croupiers: 4, rounds: 35 }, 'a point not holding the record changes nothing');
  await removeFrontier(direct, 2, 'd2', lvl);
  assert.deepStrictEqual(await rec(), { croupiers: 5, rounds: 35 });
  assert.strictEqual(await removePoint(direct, 2, 'd1', lvl, { croupiers: 7, rounds: 35 }), true);
  assert.deepStrictEqual(await rec(), { croupiers: 5, rounds: 40 });
  await Promise.all([removeFrontier(direct, 2, 'a', lvl), removeFrontier(direct, 2, 'd0', lvl)]);
  assert.deepStrictEqual(await rec(), { croupiers: 8, rounds: 40 });
  await removeFrontier(direct, 2, 'b', lvl);
  assert.strictEqual(await rec(), null);
}
console.log('best known scores ok');

{
  // Deleting a player's data: their solutions, frontiers (every rules
  // version) and points in the stats, profile, save, limits, friendships
  // both ways and invite; other players' data stays. Safe to repeat.
  const { deleteUserData } = await import('../../functions/account.js');
  const { removePoint } = await import('../../functions/solutions.js');
  const before = await stats();
  await direct.ref('/').update({
    'profiles/p1': { name: 'One' }, 'saves/p1/opening-night/solved': true, 'limits/p1/submit': { level: LEVEL, hash: HASH, at: 1 },
    'friends/p1/p2': true, 'friends/p2/p1': true, 'friends/p2/p9': true, 'inviteOf/p1': 'abcdefghijkl',
    'invites/abcdefghijkl': { from: 'p1', expires: 1 }, 'scores/v1/p1/opening-night': { '4_40': true },
    'stats/v1/opening-night': { points: { '4_40': 3 }, players: 3 },
  });
  assert.strictEqual(await deleteUserData(direct, 'p1'), 2);
  for (const path of ['solutions/p1', `scores/v${RULES_VERSION}/p1`, 'scores/v1/p1', 'profiles/p1', 'saves/p1', 'limits/p1',
    'friends/p1', 'friends/p2/p1', 'inviteOf/p1', 'invites/abcdefghijkl']) {
    assert.strictEqual((await direct.ref(path).get()).val(), null, `${path} deleted`);
  }
  assert.deepStrictEqual((await direct.ref('friends/p2').get()).val(), { p9: true }, "others' friendships stay");
  assert.notStrictEqual((await direct.ref(`solutions/p2/${LEVEL}`).get()).val(), null, "others' solutions stay");
  const after = await stats();
  assert.strictEqual(after.players, before.players - 1);
  assert.strictEqual(after.points[key], before.points[key] - 1);
  assert.deepStrictEqual((await direct.ref('stats/v1/opening-night').get()).val(), { points: { '4_40': 2 }, players: 2 });
  assert.strictEqual(await deleteUserData(direct, 'p1'), 0);
  assert.deepStrictEqual(await stats(), after, 'repeating changes nothing');

  // Taking a single point back out (a solution deleted while being scored).
  await addPoint(direct, 1, 'r', 'two-tables', { croupiers: 5, rounds: 50 });
  await addPoint(direct, 1, 'r', 'two-tables', { croupiers: 6, rounds: 40 });
  assert.strictEqual(await removePoint(direct, 1, 'r', 'two-tables', { croupiers: 5, rounds: 50 }), true);
  assert.strictEqual(await removePoint(direct, 1, 'r', 'two-tables', { croupiers: 5, rounds: 50 }), false);
  assert.strictEqual(await removePoint(direct, 1, 'r', 'two-tables', { croupiers: 6, rounds: 40 }), true);
  assert.strictEqual((await direct.ref('scores/v1/r').get()).val(), null);
  assert.deepStrictEqual((await direct.ref('stats/v1/two-tables').get()).val(), { points: { '5_50': 0, '6_40': 0 }, players: 0 });

  // A solution deleted while it is being scored leaves nothing behind.
  const mid = await stats();
  await put('p6', HASH, { cells: JSON.stringify(CELLS) });
  const res = await processSolution(direct, { uid: 'p6', level: LEVEL, hash: HASH }, {
    judge: async (...a) => {
      const r = await judgeSolution(...a);
      await deleteUserData(direct, 'p6');
      return r;
    },
  });
  assert.strictEqual(res, 'deleted meanwhile');
  assert.strictEqual((await direct.ref('solutions/p6').get()).val(), null, 'nothing written back');
  assert.strictEqual((await direct.ref(`scores/v${RULES_VERSION}/p6`).get()).val(), null);
  const end = await stats();
  assert.strictEqual(end.players, mid.players);
  assert.strictEqual(end.points[key], mid.points[key]);

  // Deleting individual solutions (`saves/$uid/$level/deleted/$hash` +
  // `reconcileFrontier`): deleting a better solution removes it from scores,
  // stats and best and restores any dominated solution it had replaced;
  // deleting the last solution removes the player from the floor's stats;
  // un-deleting puts it back without re-scoring.
  const { reconcileFrontier } = await import('../../functions/solutions.js');
  const dlvl = 'around-the-bar';
  const V = RULES_VERSION;
  await direct.ref(`solutions/duser/${dlvl}`).set({
    ['1'.repeat(32)]: { cells: '[]', at: 1, rules: V, score: { croupiers: 8, rounds: 80 } },
    ['2'.repeat(32)]: { cells: '[]', at: 2, rules: V, score: { croupiers: 3, rounds: 24 } },
  });
  await direct.ref(`solutions/dother/${dlvl}/${'3'.repeat(32)}`).set({
    cells: '[]', at: 1, rules: V, score: { croupiers: 9, rounds: 70 },
  });
  await addPoint(direct, V, 'duser', dlvl, { croupiers: 8, rounds: 80 });
  await addPoint(direct, V, 'duser', dlvl, { croupiers: 3, rounds: 24 });
  await addPoint(direct, V, 'dother', dlvl, { croupiers: 9, rounds: 70 });
  assert.deepStrictEqual((await direct.ref(`best/v${V}/${dlvl}`).get()).val(), { croupiers: 3, rounds: 24 });

  // Delete the 3_24 cheese solution: 3_24 leaves, 8_80 returns, best rises to 8_70.
  await direct.ref(`saves/duser/${dlvl}/deleted/${'2'.repeat(32)}`).set(true);
  assert.deepStrictEqual(await reconcileFrontier(direct, V, 'duser', dlvl), { added: ['8_80'], removed: ['3_24'] });
  assert.strictEqual(await reconcileFrontier(direct, V, 'duser', dlvl), null, 'idempotent');
  assert.deepStrictEqual((await direct.ref(`scores/v${V}/duser/${dlvl}`).get()).val(), { '8_80': true });
  assert.deepStrictEqual((await direct.ref(`stats/v${V}/${dlvl}`).get()).val(), {
    points: { '8_80': 1, '3_24': 0, '9_70': 1 }, players: 2,
  });
  assert.deepStrictEqual((await direct.ref(`best/v${V}/${dlvl}`).get()).val(), { croupiers: 8, rounds: 70 });

  // Delete 8_80 too: duser's frontier empties, players drops to 1, best becomes 9_70.
  await direct.ref(`saves/duser/${dlvl}/deleted/${'1'.repeat(32)}`).set(true);
  assert.deepStrictEqual(await reconcileFrontier(direct, V, 'duser', dlvl), { added: [], removed: ['8_80'] });
  assert.strictEqual((await direct.ref(`scores/v${V}/duser/${dlvl}`).get()).val(), null);
  assert.strictEqual((await direct.ref(`stats/v${V}/${dlvl}/players`).get()).val(), 1);
  assert.deepStrictEqual((await direct.ref(`best/v${V}/${dlvl}`).get()).val(), { croupiers: 9, rounds: 70 });

  // Un-delete 8_80 (found again): restored without re-scoring.
  await direct.ref(`saves/duser/${dlvl}/deleted/${'1'.repeat(32)}`).remove();
  assert.deepStrictEqual(await reconcileFrontier(direct, V, 'duser', dlvl), { added: ['8_80'], removed: [] });
  assert.deepStrictEqual((await direct.ref(`best/v${V}/${dlvl}`).get()).val(), { croupiers: 8, rounds: 70 });

  // A solution already marked deleted when scored writes `score` on the
  // solution node without entering scores, stats or best.
  await direct.ref(`solutions/ddel/${ LEVEL }/${HASH}`).set({ cells: JSON.stringify(CELLS), at: 1, rules: V });
  await direct.ref(`saves/ddel/${LEVEL}/deleted/${HASH}`).set(true);
  assert.strictEqual(await processSolution(direct, { uid: 'ddel', level: LEVEL, hash: HASH }), 'scored');
  assert.deepStrictEqual((await direct.ref(`solutions/ddel/${LEVEL}/${HASH}/score`).get()).val(), { croupiers: PAR.croupiers, rounds: PAR.rounds });
  assert.strictEqual((await direct.ref(`scores/v${V}/ddel`).get()).val(), null);
  await assert.rejects(reconcileFrontier(direct, V, 'duser', 'no-such-floor'), (e) => e.code === 'invalid-argument');
}
console.log('deleting a player\'s data and solutions ok');

{
  // Friends: invites are single-use, last a week, can't be your own, and
  // each player has one at a time; accepting makes a mutual friendship.
  const fr = await import('../../functions/friends.js');
  const failsWith = async (code, p) => { try { await p; } catch (e) { assert.strictEqual(e.code, code, e.message); return; } assert.fail(`expected ${code}`); };
  await direct.ref('profiles/fa').set({ name: 'Ann' });
  const a1 = await fr.createInvite(direct, 'fa', 1000);
  assert(fr.isCode(a1.code) && a1.expires === 1000 + 7 * 24 * 3600 * 1000);
  const a2 = await fr.createInvite(direct, 'fa', 2000);
  assert.strictEqual((await direct.ref(`invites/${a1.code}`).get()).val(), null, 'a new invite replaces the old one');
  assert.strictEqual((await direct.ref('inviteOf/fa').get()).val(), a2.code);
  await failsWith('not-found', fr.previewInvite(direct, 'fb', a1.code, 3000));
  await failsWith('invalid-argument', fr.previewInvite(direct, 'fb', '../../config', 3000));
  await failsWith('invalid-argument', fr.acceptInvite(direct, 'fb', '', 3000));
  assert.deepStrictEqual(await fr.previewInvite(direct, 'fb', a2.code, 3000), { name: 'Ann', own: false, friends: false });
  assert.deepStrictEqual(await fr.previewInvite(direct, 'fa', a2.code, 3000), { name: 'Ann', own: true, friends: false });
  await failsWith('failed-precondition', fr.acceptInvite(direct, 'fa', a2.code, 3000));
  await failsWith('not-found', fr.acceptInvite(direct, 'fb', a2.code, a2.expires + 1));
  // Two players accept at once: exactly one gets it.
  const results = await Promise.allSettled([fr.acceptInvite(direct, 'fb', a2.code, 3000), fr.acceptInvite(direct, 'fc', a2.code, 3000)]);
  assert.deepStrictEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  const winner = results[0].status === 'fulfilled' ? 'fb' : 'fc';
  const loser = winner === 'fb' ? 'fc' : 'fb';
  assert.deepStrictEqual(results.find((r) => r.status === 'fulfilled').value, { name: 'Ann' });
  assert.strictEqual((await direct.ref(`invites/${a2.code}`).get()).val(), null, 'used up');
  assert.strictEqual((await direct.ref('inviteOf/fa').get()).val(), null);
  assert.deepStrictEqual((await direct.ref('friends').get()).val()?.fa, { [winner]: true });
  assert.deepStrictEqual((await direct.ref(`friends/${winner}`).get()).val(), { fa: true });
  assert.strictEqual((await direct.ref(`friends/${loser}`).get()).val(), null);
  const a3 = await fr.createInvite(direct, 'fa', 4000);
  assert.deepStrictEqual(await fr.previewInvite(direct, winner, a3.code, 4000), { name: 'Ann', own: false, friends: true });
  await failsWith('invalid-argument', fr.removeFriend(direct, winner, 'a/b'));
  await fr.removeFriend(direct, winner, 'fa');
  assert.strictEqual((await direct.ref(`friends/${winner}`).get()).val(), null);
  assert.strictEqual((await direct.ref('friends/fa').get()).val(), null, 'removed both ways');
}
console.log('friends ok');

// ---------- rescore.js: a rules version change ----------
{
  const { rescore, check } = await import('../../functions/tools/rescore.js');
  const db = admin.getDatabaseWithUrl(url('rescore-tests'), app);
  await db.ref('/').set(null);
  const V = RULES_VERSION, OLD = RULES_VERSION - 1;
  const at = (uid, level, hash) => `solutions/${uid}/${level}/${hash}`;
  // Small Change's reference, plus a shoe that pays a 202nd-round A♠ (once
  // the floor is done): the old rules, which stopped watching then, passed
  // it at 130 rounds; it pays a hand too many.
  const scRef = await reference('small-change');
  const cheat = [...scRef,
    { at: [1, -1], kind: 'croupier', fn: 'suits', out: { S: 1 } },
    { at: [1, -2], kind: 'shoe', deck: [...Array(200).fill('2C'), 'AS'], once: true, out: 1 }];
  const ch = await solutionHash(cheat), sh = await solutionHash(scRef), bh = await solutionHash(BOMB);
  const scPar = byId.get('small-change').par;
  const old = (cells, score) => ({ cells: JSON.stringify(cells), at: 1, rules: OLD, ...(score ? { score } : {}) });
  const seed = {
    [at('r1', LEVEL, HASH)]: old(CELLS, { croupiers: PAR.croupiers, rounds: PAR.rounds }),   // still works
    [at('r1', 'small-change', ch)]: old(cheat, { croupiers: 8, rounds: 130 }),               // newly broken
    [at('r1', 'small-change', sh)]: old(scRef, { croupiers: scPar.croupiers, rounds: scPar.rounds }),
    [at('r2', LEVEL, HASH)]: old(CELLS),                                                      // sent mid-switch, unscored
    [at('r3', LEVEL, bh)]: old(BOMB, { broken: true }),                                       // still broken
    [at('r4', LEVEL, HASH)]: { cells: JSON.stringify(CELLS), at: 1, rules: V },               // new, unscored
    [at('r5', LEVEL, HASH)]: { invalid: 'wrong hash', rules: OLD, at: 1 },                    // a tombstone
    [at('r6', LEVEL, 'f'.repeat(32))]: old(CELLS, { croupiers: 1, rounds: 1 }),               // no longer valid
    // The old version's frontier, stats and record, which stay as they were.
    [`scores/v${OLD}/r1/small-change`]: { '8_130': true },
    [`stats/v${OLD}/small-change`]: { points: { '8_130': 1 }, players: 1 },
    [`best/v${OLD}/small-change`]: { croupiers: 8, rounds: 130 },
    'config/rulesVersion': OLD,
  };
  await db.ref().update(seed);
  const tree = async () => JSON.stringify((await db.ref('/').get()).val());
  const before = await tree();

  // A dry run reports what would change, at any server version, and writes nothing.
  const dry = await rescore(db, { dryRun: true });
  assert.strictEqual(await tree(), before, 'a dry run writes nothing');
  const change = (r, uid, level, hash) => r.items.find((x) => x.uid === uid && x.level === level && x.hash === hash)?.change;
  assert.strictEqual(change(dry, 'r1', 'small-change', ch), 'newly broken');
  assert.strictEqual(change(dry, 'r1', LEVEL, HASH), 'same');
  assert.strictEqual(change(dry, 'r6', LEVEL, 'f'.repeat(32)), 'invalid');
  assert.deepStrictEqual(dry.counts, { same: 2, 'newly broken': 1, scored: 2, 'still broken': 1, invalid: 1 }, JSON.stringify(dry.counts));
  // With all, it judges every solution, whatever its tag, against its stored
  // score: r4 (tagged V) too. Only as a dry run.
  const dryAll = await rescore(db, { dryRun: true, all: true });
  assert.strictEqual(await tree(), before, 'a dry run with all writes nothing');
  assert.deepStrictEqual(dryAll.counts, { same: 2, 'newly broken': 1, scored: 2, 'still broken': 1, invalid: 1 }, JSON.stringify(dryAll.counts));
  await db.ref(at('r4', LEVEL, HASH)).update({ score: { croupiers: PAR.croupiers, rounds: PAR.rounds + 1 } });
  assert.strictEqual(change(await rescore(db, { dryRun: true, all: true }), 'r4', LEVEL, HASH), 'rounds', 'with all, a solution scored under this version is judged too');
  assert.strictEqual(change(await rescore(db, { dryRun: true }), 'r4', LEVEL, HASH), undefined, 'without it, not');
  await db.ref(`${at('r4', LEVEL, HASH)}/score`).remove();
  assert.strictEqual(await tree(), before);
  await assert.rejects(rescore(db, { all: true }), /only for a dry run/);

  // For real, only once the server is on the new version.
  await assert.rejects(rescore(db), /config\/rulesVersion is \d+, not/);
  assert.strictEqual(await tree(), before);
  await db.ref('config/rulesVersion').set(V);
  const real = await rescore(db);
  assert.deepStrictEqual(real.counts, dry.counts, 'the dry run said what would happen');
  const node = async (path) => (await db.ref(path).get()).val();
  assert.deepStrictEqual(await node(at('r1', 'small-change', ch)), { ...old(cheat), rules: V, score: { broken: true } });
  assert.deepStrictEqual(await node(at('r1', LEVEL, HASH)), { ...old(CELLS), rules: V, score: { croupiers: PAR.croupiers, rounds: PAR.rounds } });
  assert.deepStrictEqual((await node(at('r2', LEVEL, HASH))).score, { croupiers: PAR.croupiers, rounds: PAR.rounds });
  assert.deepStrictEqual(await node(at('r3', LEVEL, bh)), { ...old(BOMB), rules: V, score: { broken: true } });
  assert.deepStrictEqual((await node(at('r4', LEVEL, HASH))).score, { croupiers: PAR.croupiers, rounds: PAR.rounds });
  assert.deepStrictEqual(await node(at('r5', LEVEL, HASH)), seed[at('r5', LEVEL, HASH)], 'tombstones stay');
  assert.deepStrictEqual(await node(at('r6', LEVEL, 'f'.repeat(32))), { invalid: 'wrong hash', rules: V, at: 1 });
  const pk = `${PAR.croupiers}_${PAR.rounds}`, sk = `${scPar.croupiers}_${scPar.rounds}`;
  assert.deepStrictEqual(await node(`scores/v${V}`), {
    r1: { [LEVEL]: { [pk]: true }, 'small-change': { [sk]: true } }, r2: { [LEVEL]: { [pk]: true } }, r4: { [LEVEL]: { [pk]: true } },
  });
  assert.deepStrictEqual(await node(`stats/v${V}/small-change`), { points: { [sk]: 1 }, players: 1 });
  assert.deepStrictEqual(await node(`stats/v${V}/${LEVEL}`), { points: { [pk]: 3 }, players: 3 });
  assert.deepStrictEqual(await node(`best/v${V}/small-change`), { croupiers: scPar.croupiers, rounds: scPar.rounds });
  for (const k of ['scores', 'stats', 'best']) assert.deepStrictEqual(await node(`${k}/v${OLD}`), Object.fromEntries(Object.entries(seed).filter(([p]) => p.startsWith(`${k}/v${OLD}/`)).map(([p, v]) => [p.split('/')[2], k === 'scores' ? { 'small-change': v } : v])), `${k}/v${OLD} untouched`);
  assert.deepStrictEqual(await check(db), [], 'scores, stats and best agree with the solutions');

  // Running it again finds nothing to do and changes nothing.
  const after = await tree();
  assert.deepStrictEqual((await rescore(db)).counts, {});
  assert.strictEqual(await tree(), after, 'a second run changes nothing');

  // Reconciling a solution already scored under V that was marked deleted
  // while its point stayed in scores, stats and best (as on deploy).
  await db.ref(`saves/r4/${LEVEL}/deleted/${HASH}`).set(true);
  assert(await check(db).then((ds) => ds.some((d) => d.startsWith(`scores/v${V}/r4/${LEVEL}:`))));
  const beforeRec = await tree();
  const dryRec = await rescore(db, { dryRun: true });
  assert.deepStrictEqual(dryRec.counts, { reconciled: 1 });
  assert.strictEqual(await tree(), beforeRec, 'dry run writes nothing');
  const realRec = await rescore(db);
  assert.deepStrictEqual(realRec.counts, { reconciled: 1 });
  assert.strictEqual(await node(`scores/v${V}/r4/${LEVEL}`), null);
  assert.deepStrictEqual(await node(`stats/v${V}/${LEVEL}`), { points: { [pk]: 2 }, players: 2 });
  assert.deepStrictEqual(await check(db), []);
  assert.deepStrictEqual((await rescore(db)).counts, {});

  // The check notices drift.
  await db.ref(`stats/v${V}/${LEVEL}/points/${pk}`).set(1);
  await db.ref(`best/v${V}/small-change`).set({ croupiers: 1, rounds: 1 });
  const diffs = await check(db);
  assert(diffs.length === 2 && diffs.some((d) => d.startsWith(`stats/v${V}/${LEVEL}:`)) &&
    diffs.some((d) => d.startsWith(`best/v${V}/small-change:`)), diffs.join('; '));
}
console.log('rescore ok');

// ---------- end to end: the trigger scores a real submission ----------
{
  const env2 = await initializeTestEnvironment({ projectId: 'demo-stacked-deck', database: { host, port: Number(port) } });
  const player = env2.authenticatedContext('e2e', { firebase: { sign_in_provider: 'google.com' } }).database(url('zygoloid-stacked-deck'));
  await assertSucceeds(player.ref().update({
    'limits/e2e/submit': { level: LEVEL, hash: HASH, at: TS },
    [`solutions/e2e/${LEVEL}/${HASH}`]: { cells: JSON.stringify(CELLS), at: Date.now(), rules: RULES_VERSION },
  }));
  let score = null;
  for (let i = 0; i < 600 && !score; i++) {
    await sleep(50);
    score = (await player.ref(`solutions/e2e/${LEVEL}/${HASH}/score`).get()).val();
  }
  assert.deepStrictEqual(score, { croupiers: PAR.croupiers, rounds: PAR.rounds }, 'scored by the trigger');
  const st = (await player.ref(`stats/v${RULES_VERSION}/${LEVEL}`).get()).val();
  assert.deepStrictEqual(st, { points: { [key]: 1 }, players: 1 });
  await env2.cleanup();
}
console.log('end to end ok');

process.exit(0);
