// The online features' logic that needs no Firebase SDK and no DOM (so it is
// tested in Node): what to upload, what a submission writes, how stats read.
// The SDK side is src/ui/cloud.js; the design is docs/online.md.
import { RULES_VERSION } from './engine.js';
import { validateCells, solutionHash, frontierOf } from './score.js';

// The longest machine (as JSON) the database accepts (database.rules.json):
// normal floors cap at 10 KB; Turing Machine and Solitaire (which aren't cloud
// scored) allow larger working saves so cloud progress still syncs.
export const MAX_MACHINE_CHARS = 10000;
export const MAX_LARGE_WORK_CHARS = 150000;
export const NO_CLOUD_SCORING = new Set(['turing-machine', 'solitaire']);
export const isCloudScored = (levelOrId) => !NO_CLOUD_SCORING.has(typeof levelOrId === 'string' ? levelOrId : levelOrId?.id);
export const maxWorkChars = (levelOrId) => (isCloudScored(levelOrId) ? MAX_MACHINE_CHARS : MAX_LARGE_WORK_CHARS);

// Saved solutions not yet uploaded for account `uid`: working under the
// current rules, eligible for cloud scoring, and not skipped this session. [{ level, sol }]
export function uploadCandidates(save, levels, uid, skip = new Set()) {
  const out = [];
  for (const level of levels) {
    if (!isCloudScored(level)) continue;
    for (const sol of save.levels?.[level.id]?.solutions ?? []) {
      if (sol.broken || sol.rules !== RULES_VERSION || sol.uploaded === uid || skip.has(sol)) continue;
      out.push({ level, sol });
    }
  }
  return out;
}

// A saved machine as uploaded: { json, hash } of the validated cells, or null
// if it can't be uploaded (the editor allows a few things the server
// doesn't, such as very long shoe decks, or the floor isn't cloud scored).
export async function prepareUpload(level, cells) {
  if (!isCloudScored(level)) return null;
  const v = validateCells(level, cells);
  if (v.error) return null;
  const json = JSON.stringify(v.cells);
  if (json.length > MAX_MACHINE_CHARS) return null;
  return { json, hash: await solutionHash(v.cells) };
}

// The multi-path update that submits one solution: the per-account limit
// (one solution per write, at most one a second) and the solution itself,
// tagged with the server's rules version. `now` is the server timestamp
// sentinel.
export function submission({ uid, levelId, hash, json, at, rules, now }) {
  return {
    [`limits/${uid}/submit`]: { level: levelId, hash, at: now },
    [`solutions/${uid}/${levelId}/${hash}`]: { cells: json, at: typeof at === 'number' ? at : Date.now(), rules },
  };
}

// A floor's stats node ({ points: { "<croupiers>_<rounds>": count }, players })
// as plot points [{ croupiers, rounds, count }] (counts above zero only) and
// the number of players.
export function readStats(node) {
  const points = [];
  for (const [k, n] of Object.entries(node?.points ?? {})) {
    const m = /^(\d+)_(\d+)$/.exec(k);
    if (!m || !Number.isInteger(n) || n <= 0) continue;
    points.push({ croupiers: Number(m[1]), rounds: Number(m[2]), count: n });
  }
  const players = Number.isInteger(node?.players) && node.players > 0 ? node.players : 0;
  return { points, players };
}

// A player's frontier on a floor as stored in scores ({ "<croupiers>_<rounds>":
// true }) as points [{ croupiers, rounds }].
export const readFrontier = (node) => readStats({ points: Object.fromEntries(Object.keys(node ?? {}).map((k) => [k, 1])) }).points
  .map(({ croupiers, rounds }) => ({ croupiers, rounds }));

// Palette for friends' frontiers on plots (distinct from gold, readable on felt).
export const FRIEND_COLOURS = ['#6fb7ff', '#ff8a65', '#c792ea', '#5fd38d', '#f48fb1', '#80deea', '#dce775', '#9fa8da'];

function hashKey(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

// Give each friend a consistent `colour` across all floors: hashed from their
// `uid` (falling back to `name` or index), stepping past collisions in sorted
// key order so up to `palette.length` friends never share a colour.
export function colourFriends(friends, palette = FRIEND_COLOURS) {
  const list = (friends ?? []).map((f) => ({ ...f }));
  if (!palette.length) return list;
  const used = new Set();
  for (const f of list) if (f.colour) used.add(f.colour);
  const keyOf = (f, i) => String(f.uid ?? f.name ?? i);
  const order = list.map((_, i) => i).filter((i) => !list[i].colour)
    .sort((a, b) => (keyOf(list[a], a) < keyOf(list[b], b) ? -1 : keyOf(list[a], a) > keyOf(list[b], b) ? 1 : a - b));
  for (const i of order) {
    if (used.size >= palette.length) used.clear();
    const start = hashKey(keyOf(list[i], i)) % palette.length;
    let pick = palette[start];
    for (let k = 0; k < palette.length; k++) {
      const c = palette[(start + k) % palette.length];
      if (!used.has(c)) { pick = c; break; }
    }
    list[i].colour = pick;
    used.add(pick);
  }
  return list;
}

const AXES = ['croupiers', 'rounds'];
const minOf = (points, k) => {
  const vs = points.map((p) => p?.[k]).filter(Number.isFinite);
  return vs.length ? Math.min(...vs) : null;
};

// The best known score on each count over a floor's stats node: { croupiers,
// rounds } (each the lowest on its own), or null if nobody has a point there.
export function recordOf(statsNode) {
  const { points } = readStats(statsNode);
  return points.length ? Object.fromEntries(AXES.map((k) => [k, minOf(points, k)])) : null;
}

// A floor's record as stored in best/v{N}/{level} ({ croupiers, rounds },
// written by the functions), or null if there is none or it is malformed.
export function readRecord(node) {
  const ok = (v) => Number.isInteger(v) && v >= 0;
  return ok(node?.croupiers) && ok(node?.rounds) ? { croupiers: node.croupiers, rounds: node.rounds } : null;
}

// What to write to best/v{N} so that each floor's record is no higher than
// its stats show, on either count: { [level]: { croupiers, rounds } } for the
// floors that are missing or too high (the lower of the two on each count).
// It only ever lowers a record, so it can be written while solutions are
// being scored (tools/repair-best.js, at each deploy). `stats` and `best` are
// the whole stats/v{N} and best/v{N} nodes.
export function bestRepairs(stats, best) {
  const out = {};
  for (const [level, node] of Object.entries(stats ?? {})) {
    const fromStats = recordOf(node);
    if (!fromStats) continue;
    const have = readRecord(best?.[level]);
    const want = have ? Object.fromEntries(AXES.map((k) => [k, Math.min(have[k], fromStats[k])])) : fromStats;
    if (!have || AXES.some((k) => want[k] !== have[k])) out[level] = want;
  }
  return out;
}

// ---------- public frontier snapshots (frontiers.json) ----------
// Static snapshot of everyone's Pareto frontier on each floor, published to
// GitHub Pages so signed-out players can see the frontier line without
// contacting Firebase. Only the unbeaten (croupiers, rounds) pairs are stored
// (no counts, no player totals, no user IDs).
export function buildFrontiers(stats, rulesVersion = RULES_VERSION) {
  const levels = {};
  for (const level of Object.keys(stats ?? {}).sort()) {
    const { points } = readStats(stats[level]);
    if (!points.length) continue;
    const best = [...frontierOf(points)]
      .map((i) => points[i])
      .sort((a, b) => a.croupiers - b.croupiers || a.rounds - b.rounds);
    levels[level] = best.map((p) => [p.croupiers, p.rounds]);
  }
  return { rulesVersion, levels };
}

// Parse a published frontiers.json snapshot into Map<levelId, [{ croupiers,
// rounds }]>, or null if malformed or for a different rules version.
export function readFrontiersSnapshot(raw, rulesVersion = RULES_VERSION) {
  if (!raw || typeof raw !== 'object' || raw.rulesVersion !== rulesVersion) return null;
  if (!raw.levels || typeof raw.levels !== 'object' || Array.isArray(raw.levels)) return null;
  const out = new Map();
  for (const [level, list] of Object.entries(raw.levels)) {
    if (!Array.isArray(list)) continue;
    const pts = [];
    for (const entry of list) {
      if (!Array.isArray(entry) || entry.length !== 2) continue;
      const [croupiers, rounds] = entry;
      if (!Number.isInteger(croupiers) || croupiers < 0 || !Number.isInteger(rounds) || rounds < 0) continue;
      pts.push({ croupiers, rounds });
    }
    if (pts.length) out.set(level, pts);
  }
  return out;
}

const frontierKey = (list) => (list ?? []).map(([c, r]) => `${c}_${r}`).join(',');

// Floors whose frontier changed between two snapshots (as built by
// buildFrontiers; `prev` may be null on the first publish or a rules version
// change). Returns [{ level, before, after }] sorted by level id.
export function diffFrontiers(prev, next) {
  const prevLevels = prev?.rulesVersion === next?.rulesVersion ? (prev?.levels ?? {}) : {};
  const nextLevels = next?.levels ?? {};
  const ids = new Set([...Object.keys(prevLevels), ...Object.keys(nextLevels)]);
  const out = [];
  for (const level of [...ids].sort()) {
    const before = prevLevels[level] ?? [];
    const after = nextLevels[level] ?? [];
    if (frontierKey(before) !== frontierKey(after)) out.push({ level, before, after });
  }
  return out;
}

const formatFrontierPoints = (pts) => (pts.length ? pts.map(([c, r]) => `(${c}c, ${r}r)`).join(', ') : '—');

// Format diffFrontiers() output as a concise markdown list for notifications.
export function formatFrontierDiff(changes, levelTitles = {}) {
  return changes.map(({ level, before, after }) => {
    const title = levelTitles[level];
    const label = title ? `**${title}** (\`${level}\`)` : `\`${level}\``;
    return `- ${label}: ${formatFrontierPoints(before)} → ${formatFrontierPoints(after)}`;
  }).join('\n');
}

// How the player's best on a floor (`best`: the fewest croupiers and the
// fewest rounds, each on its own; null if unsolved) compares, axis by axis:
//   record:   the best known score on each axis (everyone's, friends', par and
//             the player's own), or null when everyone's scores aren't known
//             (`everyone` null: signed out, or not read yet)
//   top:      the player's best equals the record
//   beatenBy: [{ name, colour?, croupiers, rounds }]: friends who beat the
//             player's best on some axis, with their best on each axis they
//             beat it on (else null); for an unsolved floor, every friend who
//             solved it
// `everyone` is the floor's record from best/v{N} ({} when nobody has a
// verified score there yet).
export function standing({ best = null, par = null, everyone = null, friends = [] }) {
  const out = { record: null, top: {}, beatenBy: [] };
  const friendPoints = (friends ?? []).flatMap((f) => f.points ?? []);
  if (everyone) {
    out.record = Object.fromEntries(AXES.map((k) => [k, minOf([everyone, ...friendPoints, par, best], k)]));
  }
  for (const k of AXES) out.top[k] = !!out.record && Number.isFinite(best?.[k]) && best[k] === out.record[k];
  for (const f of friends ?? []) {
    const theirs = Object.fromEntries(AXES.map((k) => [k, minOf(f.points ?? [], k)]));
    if (theirs.croupiers === null) continue;
    const beats = Object.fromEntries(AXES.map((k) => [k, !best || theirs[k] < best[k] ? theirs[k] : null]));
    if (beats.croupiers !== null || beats.rounds !== null) {
      out.beatenBy.push({ name: f.name ?? null, ...(f.colour ? { colour: f.colour } : {}), ...beats });
    }
  }
  return out;
}

// `promise`, or a rejection with code 'timeout' if it hasn't settled within
// `ms` (the database SDK waits for a connection indefinitely, so a read it
// can't connect for never finishes otherwise).
export function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(message), { code: 'timeout' })), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// A nickname as stored: no control, bidi or zero-width characters, spaces
// collapsed, at most 40 characters (database.rules.json). '' if nothing is left.
export function cleanName(name) {
  return String(name ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
    .trim();
}

// ---------- cloud save ----------
// A floor's local save holds, besides the editor's fields: `workAt` (when the
// working machine last changed: the server's time once synced, this
// browser's clock for edits since), `workSynced` (the server time of the
// working machine last pulled or pushed) and `deleted` (hashes of solutions
// the player deleted). Its remote copy is saves/$uid/$level
// ({ work: { cells, at }, solved, deleted: { $hash: true } }) plus the
// account's solutions/$uid/$level.

// What merging one floor needs to do, given its local save `ls` (or
// undefined), its remote save and solutions (or null), and the hashes of its
// local solutions (`localHashes`: hash per solution, null if unknown).
//   work:      'take' (use remote.work), 'push' (send the local one) or null
//   markSolved / pushSolved
//   add:       remote solutions to add locally [{ hash, cells, at }]
//   remove:    local solutions to drop (deleted elsewhere)
//   deleted:   the merged deleted hashes; pushDeleted: those to send (only
//              of solutions the account has, as the rules require)
export function planMerge({ ls, remote, remoteSolutions, localHashes = new Map() }) {
  const rw = remote?.work && typeof remote.work.cells === 'string' && Number.isFinite(remote.work.at) ? remote.work : null;
  const synced = ls?.workSynced ?? 0;
  // Local edits not yet pushed (including emptying the floor), or an old save
  // that never synced and has a machine.
  const unsyncedLocal = Array.isArray(ls?.cells) &&
    (ls.workSynced === undefined ? ls.cells.length > 0 : ls.workAt !== ls.workSynced);
  let work = null;
  if (rw && rw.at > synced) work = unsyncedLocal && (ls.workAt ?? 0) > rw.at ? 'push' : 'take';
  else if (unsyncedLocal) work = 'push';

  const remoteDeleted = Object.keys(remote?.deleted ?? {}).filter((h) => remote.deleted[h] === true);
  const deleted = new Set([...(ls?.deleted ?? []), ...remoteDeleted]);
  const remoteSols = Object.entries(remoteSolutions ?? {})
    .filter(([, s]) => s && typeof s.cells === 'string' && !s.invalid);
  const have = new Set([...localHashes.values()].filter(Boolean));
  const add = remoteSols.filter(([h]) => !have.has(h) && !deleted.has(h)).map(([hash, s]) => ({ hash, cells: s.cells, at: s.at }));
  const remove = (ls?.solutions ?? []).filter((s) => deleted.has(localHashes.get(s)));
  const pushDeleted = [...deleted].filter((h) => !remoteDeleted.includes(h) && remoteSolutions?.[h]);
  return {
    work,
    markSolved: !!remote?.solved && !ls?.solved,
    pushSolved: !!ls?.solved && !remote?.solved,
    add, remove,
    deleted: [...deleted].sort(),
    pushDeleted,
  };
}
