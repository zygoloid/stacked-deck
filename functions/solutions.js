// Scoring submitted solutions, and keeping each player's frontier, the
// per-floor stats and each floor's best known score. See docs/online.md
// ("Functions").
import { Worker } from 'node:worker_threads';
import { ServerValue } from 'firebase-admin/database';
import { RULES_VERSION } from './game/engine.js';
import { ALL_LEVELS } from './game/levels.js';
import { validateCells, solutionHash } from './game/score.js';
import { recordOf, readRecord } from './game/online.js';

const LEVEL_BY_ID = new Map(ALL_LEVELS.map((l) => [l.id, l]));

// Limits for scoring one machine. The engine's card limit keeps real runs
// far below these; they only stop something unforeseen.
export const SCORE_LIMITS = { heapMb: 64, ms: 5000 };

// Score keys in the database: "<croupiers>_<rounds>".
export const pointKey = (p) => `${p.croupiers}_${p.rounds}`;
const parseKey = (k) => {
  const [croupiers, rounds] = k.split('_').map(Number);
  return { croupiers, rounds };
};
// a is at least as good as b on both axes.
const beats = (a, b) => a.croupiers <= b.croupiers && a.rounds <= b.rounds;

const WORKER_URL = new URL('./worker.js', import.meta.url);
const MAX_IDLE_WORKERS = 4;
const idleWorkers = [];

function takeWorker(heapMb) {
  if (heapMb === SCORE_LIMITS.heapMb && idleWorkers.length) return idleWorkers.pop();
  const w = new Worker(WORKER_URL, { resourceLimits: { maxOldGenerationSizeMb: heapMb } });
  w.once('exit', () => {
    const i = idleWorkers.indexOf(w);
    if (i >= 0) idleWorkers.splice(i, 1);
  });
  return w;
}

// Score validated cells in a worker thread with a memory and time budget:
// { ok, croupiers, rounds } or { error: 'resources' }. Healthy workers are kept
// warm (unref'd while idle) so levels aren't rebuilt on every call; any worker
// that times out or errors is terminated and discarded.
export function scoreInWorker(level, cells, limits = SCORE_LIMITS) {
  const poolable = limits.heapMb === SCORE_LIMITS.heapMb;
  const worker = takeWorker(limits.heapMb);
  worker.ref();
  return new Promise((resolve) => {
    let done = false;
    const cleanup = () => {
      worker.off('message', onMsg);
      worker.off('error', onBad);
      worker.off('exit', onBad);
    };
    const onMsg = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cleanup();
      if (poolable && idleWorkers.length < MAX_IDLE_WORKERS) {
        worker.unref();
        idleWorkers.push(worker);
      } else {
        worker.terminate();
      }
      resolve(result);
    };
    const onBad = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cleanup();
      worker.terminate();
      resolve({ error: 'resources' });
    };
    const timer = setTimeout(onBad, limits.ms);
    worker.on('message', onMsg);
    worker.on('error', onBad);
    worker.on('exit', onBad);
    worker.postMessage({ level, cells });
  });
}

// Add a verified point to a player's frontier for a rules version and, if the
// frontier changed, apply the change to the floor's stats. Adding a point
// that is already there (or beaten) changes nothing, so this is safe to
// repeat and to run alongside itself in any order. Returns the change or null.
export async function addPoint(db, version, uid, level, point) {
  const key = pointKey(point);
  let diff = null;
  const { committed } = await db.ref(`scores/v${version}/${uid}/${level}`).transaction((current) => {
    // The transaction may run more than once (first against a cached or
    // missing value); `diff` ends up describing the run that committed.
    const old = Object.keys(current ?? {}).map(parseKey);
    diff = null;
    if (old.some((p) => beats(p, point))) return undefined; // nothing new: abort
    diff = { added: key, removed: old.filter((p) => beats(point, p)).map(pointKey), first: !old.length };
    const next = Object.fromEntries(old.filter((p) => !beats(point, p)).map((p) => [pointKey(p), true]));
    next[key] = true;
    return next;
  });
  if (!committed || !diff) return null;
  // Increments, not a transaction, so the shared stats node is never locked.
  const update = { [`points/${diff.added}`]: ServerValue.increment(1) };
  for (const k of diff.removed) update[`points/${k}`] = ServerValue.increment(-1);
  if (diff.first) update.players = ServerValue.increment(1);
  await db.ref(`stats/v${version}/${level}`).update(update);
  // The points it replaced were the player's own and it beats them, so the
  // record can only fall.
  await lowerRecord(db, version, level, point);
  return diff;
}

// Each floor's best known score, best/v{N}/{level}: { croupiers, rounds },
// each the lowest over everyone's frontiers (so the floors list needn't read
// every floor's stats). Always updated after the stats.

// A new point can only lower the record. It is read first, and only a point
// that lowers it takes a transaction, which keeps the lower of the two on
// each count, so lowerings never undo each other.
export async function lowerRecord(db, version, level, point) {
  const ref = db.ref(`best/v${version}/${level}`);
  const have = readRecord((await ref.get()).val());
  if (have && have.croupiers <= point.croupiers && have.rounds <= point.rounds) return false;
  await ref.transaction((current) => {
    const r = readRecord(current);
    return {
      croupiers: Math.min(r?.croupiers ?? Infinity, point.croupiers),
      rounds: Math.min(r?.rounds ?? Infinity, point.rounds),
    };
  });
  return true;
}

// After points (keys) were taken out of a floor's stats: if one held the
// record on either count, recompute the record from the stats. The stats
// are read again after writing, and it is written again if they changed
// meanwhile (another removal, or a new point), so the last write always
// matches the stats.
export async function recomputeRecord(db, version, level, removedKeys) {
  const ref = db.ref(`best/v${version}/${level}`);
  const have = readRecord((await ref.get()).val());
  const held = (p) => p.croupiers === have.croupiers || p.rounds === have.rounds;
  if (have && !removedKeys.map(parseKey).some(held)) return;
  const fromStats = async () => recordOf((await db.ref(`stats/v${version}/${level}`).get()).val());
  let want = await fromStats();
  for (let tries = 0; tries < 5; tries++) {
    await ref.set(want);
    const now = await fromStats();
    if (JSON.stringify(now) === JSON.stringify(want)) return;
    want = now;
  }
}

// (A transaction's first run often sees a cached null rather than the
// server's value. Returning undefined then would abort without ever asking
// the server, so the transactions below return null for null: if the node
// does exist, the server refuses that and the function runs again with it.)

// Remove a player's whole frontier for a floor and rules version, and their
// points from its stats. Safe to repeat. Returns the points removed.
export async function removeFrontier(db, version, uid, level) {
  let removed = [];
  const { committed } = await db.ref(`scores/v${version}/${uid}/${level}`).transaction((current) => {
    removed = Object.keys(current ?? {}); // from the run that commits
    return null;
  });
  if (!committed || !removed.length) return [];
  const update = { players: ServerValue.increment(-1) };
  for (const k of removed) update[`points/${k}`] = ServerValue.increment(-1);
  await db.ref(`stats/v${version}/${level}`).update(update);
  await recomputeRecord(db, version, level, removed);
  return removed;
}

// Take one point back out of a player's frontier (when the solution it came
// from was deleted while being scored). Safe to repeat.
export async function removePoint(db, version, uid, level, point) {
  const key = pointKey(point);
  let removed = false, emptied = false;
  const { committed } = await db.ref(`scores/v${version}/${uid}/${level}`).transaction((current) => {
    removed = !!current?.[key];
    if (!removed) return current ?? null; // not there: change nothing
    const next = { ...current };
    delete next[key];
    emptied = !Object.keys(next).length;
    return emptied ? null : next;
  });
  if (!committed || !removed) return false;
  const update = { [`points/${key}`]: ServerValue.increment(-1) };
  if (emptied) update.players = ServerValue.increment(-1);
  await db.ref(`stats/v${version}/${level}`).update(update);
  await recomputeRecord(db, version, level, [key]);
  return true;
}

// The Pareto frontier of `points` ([{ croupiers, rounds }]), as sorted score
// keys ["<croupiers>_<rounds>", ...].
export function frontierKeys(points) {
  const byKey = new Map();
  for (const p of points ?? []) {
    if (Number.isInteger(p?.croupiers) && p.croupiers >= 0 && Number.isInteger(p?.rounds) && p.rounds >= 0) {
      byKey.set(pointKey(p), { croupiers: p.croupiers, rounds: p.rounds });
    }
  }
  const unique = [...byKey.values()];
  return unique.filter((p) => !unique.some((q) => q !== p && beats(q, p))).map(pointKey).sort();
}

// Recompute a player's frontier on `level` for `version` from their scored
// non-deleted solutions (`solutions/{uid}/{level}` minus
// `saves/{uid}/{level}/deleted`), and apply any difference to `scores`,
// `stats` and `best`. Safe to repeat and to run alongside submissions or
// account deletion. Returns `{ added, removed }` if the frontier changed, or
// null if nothing changed.
export async function reconcileFrontier(db, version, uid, level) {
  if (typeof level !== 'string' || !LEVEL_BY_ID.has(level)) {
    throw Object.assign(new Error('Unknown floor.'), { code: 'invalid-argument' });
  }
  let [solsNode, delNode] = await Promise.all([
    db.ref(`solutions/${uid}/${level}`).get().then((s) => s.val()),
    db.ref(`saves/${uid}/${level}/deleted`).get().then((s) => s.val()),
  ]);
  // If a non-deleted submission for this rules version hasn't been scored yet,
  // score it first so we never drop a point `processSolution` just added.
  let scoredAny = false;
  for (const [hash, sol] of Object.entries(solsNode ?? {})) {
    if (sol && typeof sol === 'object' && !sol.invalid && sol.rules === version && !sol.score && delNode?.[hash] !== true) {
      const r = await processSolution(db, { uid, level, hash });
      if (r === 'paused') return null;
      scoredAny = true;
    }
  }
  if (scoredAny) {
    [solsNode, delNode] = await Promise.all([
      db.ref(`solutions/${uid}/${level}`).get().then((s) => s.val()),
      db.ref(`saves/${uid}/${level}/deleted`).get().then((s) => s.val()),
    ]);
  }
  const pts = [];
  for (const [hash, sol] of Object.entries(solsNode ?? {})) {
    if (!sol || typeof sol !== 'object' || sol.invalid || sol.rules !== version) continue;
    if (delNode?.[hash] === true || !sol.score || sol.score.broken) continue;
    pts.push(sol.score);
  }
  const wantKeys = frontierKeys(pts);
  const wantSet = new Set(wantKeys);
  const nextNode = wantKeys.length ? Object.fromEntries(wantKeys.map((k) => [k, true])) : null;
  let diff = null;
  const { committed } = await db.ref(`scores/v${version}/${uid}/${level}`).transaction((current) => {
    const haveKeys = Object.keys(current ?? {});
    const added = wantKeys.filter((k) => !current?.[k]);
    const removed = haveKeys.filter((k) => !wantSet.has(k));
    diff = null;
    if (!added.length && !removed.length) return current === null ? null : undefined;
    diff = {
      added,
      removed,
      playersDelta: (!haveKeys.length ? 1 : 0) - (!wantKeys.length ? 1 : 0),
    };
    return nextNode;
  });
  if (!committed || !diff) return null;
  const update = {};
  for (const k of diff.added) update[`points/${k}`] = ServerValue.increment(1);
  for (const k of diff.removed) update[`points/${k}`] = ServerValue.increment(-1);
  if (diff.playersDelta) update.players = ServerValue.increment(diff.playersDelta);
  await db.ref(`stats/v${version}/${level}`).update(update);
  for (const k of diff.added) await lowerRecord(db, version, level, parseKey(k));
  if (diff.removed.length) await recomputeRecord(db, version, level, diff.removed);
  if (diff.added.length && !(await db.ref(`solutions/${uid}/${level}`).get()).exists()) {
    await removeFrontier(db, version, uid, level);
    return null;
  }
  return { added: diff.added, removed: diff.removed };
}

// Verify and score a solution as stored (`sol`, at solutions/{uid}/{level}/
// {hash}), writing nothing: { invalid: reason } for a submission to replace
// with a tombstone, or the score ({ ok, croupiers, rounds }).
export async function judgeSolution(level, hash, sol) {
  const lv = LEVEL_BY_ID.get(level);
  if (!lv) return { invalid: 'unknown floor' };
  let cells;
  try {
    if (typeof sol.cells !== 'string') throw new Error();
    cells = JSON.parse(sol.cells);
  } catch {
    return { invalid: 'not JSON' };
  }
  const valid = validateCells(lv, cells);
  if (valid.error) return { invalid: valid.error };
  if (await solutionHash(valid.cells) !== hash) return { invalid: 'wrong hash' };
  const res = await scoreInWorker(level, valid.cells);
  return res.error ? { invalid: res.error } : res;
}

// Verify and score one submitted solution (written by a player to
// solutions/{uid}/{level}/{hash}). Returns what happened, for logs and tests.
export async function processSolution(db, { uid, level, hash }, { judge = judgeSolution } = {}) {
  const ref = db.ref(`solutions/${uid}/${level}/${hash}`);
  // Read it back: the trigger's event only says what the player wrote.
  const sol = (await ref.get()).val();
  if (!sol || sol.score || sol.invalid) return 'done already';
  if ((await db.ref('config/scoringPaused').get()).val()) return 'paused';
  // During a rules-version deploy, rescoring handles the other version.
  if (sol.rules !== RULES_VERSION) return 'other version';

  const res = await judge(level, hash, sol);
  if (res.invalid) {
    // Invalid submissions keep only a small tombstone, never their contents.
    // (Only while it still exists: never recreate one the player deleted.)
    const stone = { invalid: res.invalid, rules: sol.rules, at: typeof sol.at === 'number' ? sol.at : 0 };
    await ref.transaction((current) => (current ? stone : null));
    return `invalid: ${res.invalid}`;
  }
  const isDeleted = async () => (await db.ref(`saves/${uid}/${level}/deleted/${hash}`).get()).val() === true;
  const deleted = await isDeleted();
  // The point goes in before `score` is written, so a retry after a crash
  // redoes both (and adding the point again changes nothing). Solutions the
  // player deleted (saves/$uid/$level/deleted/$hash) keep their score on the
  // solution node without entering scores, stats or best.
  if (res.ok && !deleted) await addPoint(db, RULES_VERSION, uid, level, res);
  const score = res.ok ? { croupiers: res.croupiers, rounds: res.rounds } : { broken: true };
  // Only while the solution still exists: if the player deleted their data
  // meanwhile, write nothing back and take the point out again.
  const { snapshot } = await ref.transaction((current) => (current ? { ...current, score } : null));
  if (!snapshot.exists()) {
    if (res.ok && !deleted) await removePoint(db, RULES_VERSION, uid, level, res);
    return 'deleted meanwhile';
  }
  if (res.ok && !deleted && await isDeleted()) {
    await reconcileFrontier(db, RULES_VERSION, uid, level);
  }
  return res.ok ? 'scored' : 'broken';
}
