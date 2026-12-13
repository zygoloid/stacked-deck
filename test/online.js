// Checks for src/online.js: which saved solutions upload, what a submission
// writes, reading stats, cleaning nicknames, merging cloud saves and timing
// out reads.
import assert from 'node:assert';
import { LEVELS, BONUS, ALL_LEVELS } from '../src/levels.js';
import { RULES_VERSION } from '../src/engine.js';
import { solutionHash } from '../src/score.js';
import {
  uploadCandidates, prepareUpload, submission, readStats, readFrontier, buildFrontiers, readFrontiersSnapshot, diffFrontiers, formatFrontierDiff, FRIEND_COLOURS, colourFriends, recordOf, readRecord, bestRepairs, standing, cleanName, planMerge, withTimeout, MAX_MACHINE_CHARS, MAX_LARGE_WORK_CHARS, isCloudScored, maxWorkChars,
} from '../src/online.js';

const ALL = ALL_LEVELS;
const level = ALL.find((l) => l.id === 'opening-night');
const m = await import('../solutions/levels/opening-night.js');
const cells = (m.default ?? Object.values(m)[0]).cells ?? (m.default ?? Object.values(m)[0]);

{
  const ok = { cells, croupiers: 3, rounds: 33, at: 5, rules: RULES_VERSION };
  const save = { levels: { 'opening-night': { solutions: [
    ok,
    { ...ok, broken: true },
    { ...ok, rules: RULES_VERSION - 1 },
    { ...ok, uploaded: 'me' },
    { ...ok, uploaded: 'someone-else' },
  ] }, solitaire: { solutions: [ok] }, 'turing-machine': { solutions: [ok] } } };
  const got = uploadCandidates(save, ALL, 'me');
  assert.deepStrictEqual(got.map((c) => save.levels['opening-night'].solutions.indexOf(c.sol)), [0, 4]);
  assert(got.every((c) => c.level === level));
  assert.deepStrictEqual(uploadCandidates(save, ALL, 'me', new Set([ok])).length, 1);
  assert.deepStrictEqual(uploadCandidates({ levels: {} }, ALL, 'me'), []);
  assert(!isCloudScored('solitaire') && !isCloudScored('turing-machine') && isCloudScored('opening-night'));
  assert.strictEqual(maxWorkChars('solitaire'), MAX_LARGE_WORK_CHARS);
  assert.strictEqual(maxWorkChars('turing-machine'), MAX_LARGE_WORK_CHARS);
  assert.strictEqual(maxWorkChars('opening-night'), MAX_MACHINE_CHARS);
}
{
  const prep = await prepareUpload(level, cells);
  assert.strictEqual(prep.hash, await solutionHash(cells));
  assert.deepStrictEqual(JSON.parse(prep.json), cells);
  assert.strictEqual(await prepareUpload(level, [{ ...cells[0], junk: 1 }]), null, 'invalid machines are not uploaded');
  assert.strictEqual(await prepareUpload(ALL.find((l) => l.id === 'solitaire'), []), null, 'unscored floors are not uploaded');
  const huge = [{ at: cells[0].at, kind: 'shoe', out: 0, deck: Array(1000).fill('AS') }];
  if (level.croupiers.includes('shoe')) assert.strictEqual(await prepareUpload(level, huge), null);
  assert(MAX_MACHINE_CHARS === 10000);
}
{
  const now = { '.sv': 'timestamp' };
  assert.deepStrictEqual(submission({ uid: 'u', levelId: 'opening-night', hash: 'h', json: '[]', at: 7, rules: 9, now }), {
    'limits/u/submit': { level: 'opening-night', hash: 'h', at: now },
    'solutions/u/opening-night/h': { cells: '[]', at: 7, rules: 9 },
  });
}
{
  assert.deepStrictEqual(readStats(null), { points: [], players: 0 });
  assert.deepStrictEqual(readStats({ points: { '3_33': 2, '4_30': 0, '5_20': -1, x: 3, '6_1': 1.5 }, players: 2 }),
    { points: [{ croupiers: 3, rounds: 33, count: 2 }], players: 2 });
}
{
  assert.strictEqual(cleanName('  Ace\u202e of\u200b  Clubs\n'), 'Ace of Clubs');
  assert.strictEqual(cleanName('x'.repeat(50)).length, 40);
  assert.strictEqual(cleanName('\u0007'), '');
  assert.strictEqual(cleanName(undefined), '');
}
console.log('online ok');

{
  // Cloud save merges.
  const sol = (h) => ({ cells: [], croupiers: 3, rounds: 33, at: 1, rules: 9, hash: h });
  const hashes = (ls) => new Map((ls?.solutions ?? []).map((s) => [s, s.hash]));
  const plan = (ls, remote, remoteSolutions) => planMerge({ ls, remote, remoteSolutions, localHashes: hashes(ls) });
  // Nothing anywhere.
  assert.deepStrictEqual(plan(undefined, null, null), { work: null, markSolved: false, pushSolved: false, add: [], remove: [], deleted: [], pushDeleted: [] });
  // Work: remote newer than the last sync and no local edits -> take; local
  // edits only -> push; both changed -> the newer wins.
  const cells = [{ at: [0, 0] }];
  assert.strictEqual(plan({ cells, workAt: 5, workSynced: 5 }, { work: { cells: '[]', at: 9 } }).work, 'take');
  assert.strictEqual(plan({ cells, workAt: 9, workSynced: 9 }, { work: { cells: '[]', at: 9 } }).work, null);
  assert.strictEqual(plan({ cells, workAt: 12, workSynced: 9 }, { work: { cells: '[]', at: 9 } }).work, 'push');
  assert.strictEqual(plan({ cells, workAt: 12, workSynced: 5 }, { work: { cells: '[]', at: 9 } }).work, 'push');
  assert.strictEqual(plan({ cells, workAt: 7, workSynced: 5 }, { work: { cells: '[]', at: 9 } }).work, 'take');
  assert.strictEqual(plan({ cells }, null).work, 'push', 'an old save with a machine and no times pushes it');
  assert.strictEqual(plan({ cells }, { work: { cells: '[]', at: 9 } }).work, 'take', '...but a remote one wins over it');
  assert.strictEqual(plan({ cells: [] }, null).work, null, 'an empty floor pushes nothing');
  // Solved is true if either is.
  assert.deepStrictEqual([plan({ solved: true }, null).pushSolved, plan({}, { solved: true }).markSolved], [true, true]);
  // Solutions: the union, minus deletions from either side.
  const a = sol('a'), b = sol('b');
  const p = plan({ solutions: [a, b], deleted: ['c'] }, { deleted: { b: true } },
    { a: { cells: '[]', at: 1, score: {} }, b: { cells: '[]', at: 2 }, c: { cells: '[]', at: 3 }, d: { cells: '[1]', at: 4 }, e: { invalid: 'x', rules: 9, at: 5 } });
  assert.deepStrictEqual(p.add, [{ hash: 'd', cells: '[1]', at: 4 }]);
  assert.deepStrictEqual(p.remove, [b]);
  assert.deepStrictEqual(p.deleted, ['b', 'c']);
  assert.deepStrictEqual(p.pushDeleted, ['c'], 'only deletions of solutions the account has');
  assert.deepStrictEqual(plan({ deleted: ['zz'] }, null, null).pushDeleted, []);
}
console.log('cloud save merges ok');
{
  // Emptying the floor syncs too.
  assert.strictEqual(planMerge({ ls: { cells: [], workAt: 12, workSynced: 9 }, remote: { work: { cells: '[1]', at: 9 } } }).work, 'push');
}
console.log('cloud save: emptied floors ok');
{
  // A read that settles in time is passed through; one that doesn't is given up on.
  assert.strictEqual(await withTimeout(Promise.resolve(7), 50, 'slow'), 7);
  await assert.rejects(withTimeout(Promise.reject(new Error('denied')), 50, 'slow'), /denied/);
  const never = new Promise(() => {});
  await assert.rejects(withTimeout(never, 20, 'no answer'), (e) => e.code === 'timeout' && e.message === 'no answer');
}
console.log('read timeouts ok');
{
  assert.deepStrictEqual(readFrontier({ '3_40': true, '5_31': true, junk: true }), [{ croupiers: 3, rounds: 40 }, { croupiers: 5, rounds: 31 }]);
  assert.deepStrictEqual(readFrontier(null), []);
  const par = { croupiers: 4, rounds: 40 };
  // Without everyone's scores there is no record.
  let st = standing({ best: { croupiers: 3, rounds: 45 }, par });
  assert.strictEqual(st.record, null);
  assert.deepStrictEqual(st.top, { croupiers: false, rounds: false });
  // The record counts everyone's (best/v{N}), friends', par and the player's own best (not uploaded yet).
  const everyone = { croupiers: 5, rounds: 36 };
  st = standing({ best: { croupiers: 3, rounds: 45 }, par, everyone });
  assert.deepStrictEqual(st.record, { croupiers: 3, rounds: 36 });
  assert.deepStrictEqual(st.top, { croupiers: true, rounds: false });
  st = standing({ best: { croupiers: 4, rounds: 36 }, par, everyone: {} });
  assert.deepStrictEqual(st.record, { croupiers: 4, rounds: 36 });
  assert.deepStrictEqual(st.top, { croupiers: true, rounds: true });
  // Friends who beat the player's best on either axis, with their best there.
  const friends = [
    { name: 'Ann', points: [{ croupiers: 2, rounds: 50 }, { croupiers: 5, rounds: 30 }] },
    { name: 'Bob', points: [{ croupiers: 4, rounds: 44 }] },
    { name: 'Cy', points: [] },
  ];
  st = standing({ best: { croupiers: 3, rounds: 45 }, par, everyone, friends });
  assert.deepStrictEqual(st.beatenBy, [{ name: 'Ann', croupiers: 2, rounds: 30 }, { name: 'Bob', croupiers: null, rounds: 44 }]);
  assert.deepStrictEqual(st.record, { croupiers: 2, rounds: 30 });
  assert.deepStrictEqual(standing({ best: null, par, everyone, friends }).beatenBy.map((f) => f.name), ['Ann', 'Bob'], 'unsolved: every friend who solved it');
  assert.deepStrictEqual(standing({ best: { croupiers: 2, rounds: 30 }, par, everyone, friends }).beatenBy, []);
}
console.log('standings ok');
{
  // A floor's record from its stats: each count on its own, ignoring points nobody holds any more.
  assert.deepStrictEqual(recordOf({ points: { '5_38': 2, '6_36': 1, '3_90': 0 }, players: 3 }), { croupiers: 5, rounds: 36 });
  assert.strictEqual(recordOf({ points: { '5_38': 0 }, players: 0 }), null);
  assert.strictEqual(recordOf(null), null);
  assert.deepStrictEqual(readRecord({ croupiers: 3, rounds: 33 }), { croupiers: 3, rounds: 33 });
  assert.strictEqual(readRecord({ croupiers: '3', rounds: 33 }), null);
  assert.strictEqual(readRecord(null), null);
  // Repairs only fill in or lower records, and leave the right ones alone.
  const stats = {
    a: { points: { '5_38': 1, '6_36': 1 }, players: 2 },   // missing: filled in
    b: { points: { '4_40': 1 }, players: 1 },              // right already
    c: { points: { '4_40': 1, '7_30': 1 }, players: 2 },   // rounds too high: lowered
    d: { points: { '9_90': 1 }, players: 1 },              // lower than the stats show: kept
    e: { points: { '9_90': 0 }, players: 0 },              // nobody: nothing written
  };
  const best = { b: { croupiers: 4, rounds: 40 }, c: { croupiers: 4, rounds: 40 }, d: { croupiers: 3, rounds: 33 } };
  assert.deepStrictEqual(bestRepairs(stats, best), { a: { croupiers: 5, rounds: 36 }, c: { croupiers: 4, rounds: 30 } });
  assert.deepStrictEqual(bestRepairs(stats, { ...best, ...bestRepairs(stats, best) }), {}, 'repairing twice changes nothing');
  assert.deepStrictEqual(bestRepairs(null, null), {});
}
console.log('best known records ok');
{
  // Friend colours: deterministic by uid, independent of order and nickname,
  // distinct up to the palette size, and kept when filtered to one floor.
  const fs = [{ uid: 'uid-alice', name: 'Alice' }, { uid: 'uid-bob', name: 'Bob' }, { uid: 'uid-carol', name: 'Carol' }];
  const c1 = colourFriends(fs);
  const c2 = colourFriends([...fs].reverse());
  assert.strictEqual(new Set(c1.map((f) => f.colour)).size, 3, 'distinct colours');
  for (const f of c1) assert.strictEqual(c2.find((x) => x.uid === f.uid).colour, f.colour, 'order-independent');
  const renamed = colourFriends([{ uid: 'uid-alice', name: 'Ace' }, fs[1], fs[2]]);
  assert.strictEqual(renamed[0].colour, c1[0].colour, 'renaming keeps the same colour');
  // A subset already coloured (as on a floor only Carol solved) keeps Carol's colour.
  assert.strictEqual(colourFriends([c1[2]])[0].colour, c1[2].colour, 'floor subset keeps colour');
  // Collision resolution: up to palette.length friends never collide even on a small palette.
  const small = colourFriends(['a', 'b', 'c', 'd'].map((uid) => ({ uid })), ['#111', '#222', '#333', '#444']);
  assert.strictEqual(new Set(small.map((f) => f.colour)).size, 4);
  assert(FRIEND_COLOURS.length >= 6);
  // standing() carries a friend's colour onto beatenBy when present.
  const st = standing({ best: { croupiers: 5, rounds: 40 }, everyone: {}, friends: [{ name: 'Carol', colour: c1[2].colour, points: [{ croupiers: 3, rounds: 30 }] }] });
  assert.strictEqual(st.beatenBy[0].colour, c1[2].colour);
}
console.log('friend colours ok');
{
  // Public frontier snapshots: Pareto-only points, deterministic key order,
  // version checking, and diffing/formatting.
  const stats = {
    'b-floor': { points: { '4_30': 2, '5_25': 1, '6_28': 4, '3_40': 0 }, players: 5 },
    'a-floor': { points: { '2_14': 1, '3_9': 3, '3_12': 2 }, players: 4 },
    'empty-floor': { points: { '2_10': 0 }, players: 0 },
  };
  const snap = buildFrontiers(stats, 9);
  assert.deepStrictEqual(Object.keys(snap.levels), ['a-floor', 'b-floor']);
  assert.deepStrictEqual(snap, {
    rulesVersion: 9,
    levels: {
      'a-floor': [[2, 14], [3, 9]],
      'b-floor': [[4, 30], [5, 25]],
    },
  });
  const parsed = readFrontiersSnapshot(snap, 9);
  assert.deepStrictEqual(parsed.get('a-floor'), [{ croupiers: 2, rounds: 14 }, { croupiers: 3, rounds: 9 }]);
  assert.strictEqual(readFrontiersSnapshot(snap, 10), null, 'wrong rules version is ignored');
  assert.strictEqual(readFrontiersSnapshot(null, 9), null);
  const partial = readFrontiersSnapshot({ rulesVersion: 9, levels: { ok: [[2, 10], ['bad', 1], [-1, 5]] } }, 9);
  assert.deepStrictEqual(partial.get('ok'), [{ croupiers: 2, rounds: 10 }]);

  assert.deepStrictEqual(diffFrontiers(snap, snap), []);
  const next = {
    rulesVersion: 9,
    levels: {
      'a-floor': [[2, 14], [3, 8]],
      'b-floor': [[4, 30], [5, 25]],
      'c-floor': [[1, 20]],
    },
  };
  const changes = diffFrontiers(snap, next);
  assert.deepStrictEqual(changes, [
    { level: 'a-floor', before: [[2, 14], [3, 9]], after: [[2, 14], [3, 8]] },
    { level: 'c-floor', before: [], after: [[1, 20]] },
  ]);
  const md = formatFrontierDiff(changes, { 'a-floor': 'A Floor' });
  assert.strictEqual(md, '- **A Floor** (`a-floor`): (2c, 14r), (3c, 9r) → (2c, 14r), (3c, 8r)\n- `c-floor`: — → (1c, 20r)');
}
console.log('public frontier snapshots ok');
