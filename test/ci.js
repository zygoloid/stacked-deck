// Tests for the CI/deploy helpers (tools/ci-pages.js and tools/check-rules-version.js).
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { RULES_VERSION } from '../src/engine.js';
import { isLockedDown, resolveRefs, waitForArtifact } from '../tools/ci-pages.js';
import { fetchFrontiers, preserveFrontiers, notifyFrontierChanges } from '../tools/frontiers.js';

// 1. Kill-switch DENY_ALL detection.
assert.strictEqual(isLockedDown({ rules: { '.read': false, '.write': false } }), true);
assert.strictEqual(isLockedDown('{"rules":{".read":false,".write":false}}'), true);
assert.strictEqual(isLockedDown({ rules: { '.read': false } }), true);
const liveRules = readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8');
assert.strictEqual(isLockedDown(liveRules), false, 'game database.rules.json is not DENY_ALL');
assert.strictEqual(isLockedDown({ rules: { '.read': true, '.write': false } }), false);

// 2. check-rules-version.js CLI.
const checkVer = (arg) => execFileSync(
  process.execPath,
  [new URL('../tools/check-rules-version.js', import.meta.url).pathname, arg],
  { stdio: 'pipe', encoding: 'utf8' },
);
assert.match(checkVer(String(RULES_VERSION)), /matches/);
assert.throws(() => checkVer(String(RULES_VERSION - 1)), /rules version change/);

// 3. resolveRefs: mock GitHub REST API.
const makeFetch = (routes) => async (url) => {
  const u = new URL(url);
  const key = `${u.pathname}${u.search}`;
  const hit = routes[key];
  if (!hit) return { ok: false, status: 404, text: async () => `not found: ${key}` };
  const status = hit.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => hit.body,
    text: async () => JSON.stringify(hit.body),
  };
};

const M_V10 = '1111111111111111111111111111111111111111';
const M_V11_FAILED = '2222222222222222222222222222222222222222';
const B_PREV = 'aaaa111111111111111111111111111111111111';
const B_NEW = 'bbbb222222222222222222222222222222222222';

// Beta push while main's latest deployment failed (or main has an unmigrated commit):
// liveRef stays pinned to M_V10 (last successful main Pages deployment), never M_V11_FAILED.
{
  const fetchFn = makeFetch({
    '/repos/o/r/deployments?environment=github-pages&ref=main&per_page=30': {
      body: [
        { id: 102, sha: M_V11_FAILED, created_at: '2026-11-27T10:00:00Z' },
        { id: 101, sha: M_V10, created_at: '2026-11-25T10:00:00Z' },
      ],
    },
    '/repos/o/r/deployments/102/statuses?per_page=30': { body: [{ state: 'failure' }] },
    '/repos/o/r/deployments/101/statuses?per_page=30': { body: [{ state: 'inactive' }, { state: 'success' }] },
  });
  const got = await resolveRefs({
    ref: 'refs/heads/beta', sha: B_NEW, repo: 'o/r', apiUrl: 'https://api.github.com', fetchFn,
  });
  assert.deepStrictEqual(got, { liveRef: M_V10, betaRef: B_NEW });
}

// Beta push when main has never succeeded on github-pages fails closed instead of falling back to main.
{
  const fetchFn = makeFetch({
    '/repos/o/r/deployments?environment=github-pages&ref=main&per_page=30': { body: [] },
  });
  await assert.rejects(
    resolveRefs({ ref: 'refs/heads/beta', sha: B_NEW, repo: 'o/r', fetchFn }),
    /No successful github-pages deployment found for main/,
  );
}

// Main push with an active beta: publishes main's exact GITHUB_SHA and the last
// successful beta Pages SHA (ignoring an untested/in-progress B_NEW at tip of beta).
{
  const fetchFn = makeFetch({
    '/repos/o/r/git/ref/heads/beta': { body: { object: { sha: B_NEW } } },
    '/repos/o/r/deployments?environment=github-pages&ref=main&per_page=30': {
      body: [{ id: 101, sha: M_V10, created_at: '2026-11-25T10:00:00Z' }],
    },
    '/repos/o/r/deployments/101/statuses?per_page=30': { body: [{ state: 'success' }] },
    '/repos/o/r/deployments?environment=github-pages&ref=beta&per_page=30': {
      body: [{ id: 105, sha: B_PREV, created_at: '2026-11-26T10:00:00Z' }],
    },
    '/repos/o/r/deployments/105/statuses?per_page=30': { body: [{ state: 'success' }] },
  });
  const got = await resolveRefs({
    ref: 'refs/heads/main', sha: M_V11_FAILED, repo: 'o/r', fetchFn,
  });
  assert.deepStrictEqual(got, { liveRef: M_V11_FAILED, betaRef: B_PREV });
}

// Main push when beta branch does not exist: betaRef is empty.
{
  const fetchFn = makeFetch({});
  const got = await resolveRefs({
    ref: 'refs/heads/main', sha: M_V10, repo: 'o/r', fetchFn,
  });
  assert.deepStrictEqual(got, { liveRef: M_V10, betaRef: '' });
}

// Main push after old beta was deleted, main deployed, and a brand-new diverged beta was created.
{
  const fetchFn = makeFetch({
    '/repos/o/r/git/ref/heads/beta': { body: { object: { sha: B_NEW } } },
    '/repos/o/r/deployments?environment=github-pages&ref=main&per_page=30': {
      body: [{ id: 200, sha: M_V10, created_at: '2026-11-27T10:00:00Z' }],
    },
    '/repos/o/r/deployments/200/statuses?per_page=30': { body: [{ state: 'success' }] },
    '/repos/o/r/deployments?environment=github-pages&ref=beta&per_page=30': {
      body: [{ id: 150, sha: B_PREV, created_at: '2026-11-01T10:00:00Z' }],
    },
    '/repos/o/r/deployments/150/statuses?per_page=30': { body: [{ state: 'success' }] },
    [`/repos/o/r/compare/${B_PREV}...${B_NEW}`]: { body: { status: 'diverged' } },
  });
  const got = await resolveRefs({
    ref: 'refs/heads/main', sha: M_V10, repo: 'o/r', fetchFn,
  });
  assert.deepStrictEqual(got, { liveRef: M_V10, betaRef: B_NEW });
}

// 4. waitForArtifact: honours minWaitMs settle delay, retries empty/expired REST listings, and fails on timeout.
{
  let calls = 0;
  const sleeps = [];
  const fetchFn = async () => {
    calls++;
    if (calls === 1) return { ok: true, status: 200, json: async () => ({ total_count: 0, artifacts: [] }) };
    if (calls === 2) return { ok: true, status: 200, json: async () => ({ total_count: 1, artifacts: [{ id: 1, name: 'github-pages', expired: true }] }) };
    return { ok: true, status: 200, json: async () => ({ total_count: 1, artifacts: [{ id: 42, name: 'github-pages', expired: false, size_in_bytes: 540000 }] }) };
  };
  const art = await waitForArtifact({
    repo: 'o/r', runId: '999', attempts: 5, intervalMs: 10, fetchFn, sleepFn: async (ms) => { sleeps.push(ms); },
  });
  assert.strictEqual(art.id, 42);
  assert.strictEqual(calls, 3);
  assert.deepStrictEqual(sleeps, [5000, 10, 10]);

  await assert.rejects(
    waitForArtifact({
      repo: 'o/r', runId: '999', minWaitMs: 0, attempts: 2, intervalMs: 1,
      fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ total_count: 0, artifacts: [] }) }),
      sleepFn: async () => {},
    }),
    /was not indexed/,
  );
}

// 5. Workflow invariants (.github/workflows/test.yml, deploy.yml, frontiers.yml):
// SHA-pinned actions, persist-credentials: false on every checkout, no cache or
// pull_request_target, the `test` status-check job required by the main branch
// ruleset in test.yml, and a retry step for actions/deploy-pages against Twirp
// ListArtifacts lag in both Pages-deploying workflows.
{
  const readWf = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
  const testYml = readWf('test.yml');
  const deployYml = readWf('deploy.yml');
  const frontiersYml = readWf('frontiers.yml');
  for (const [name, yml] of [['test.yml', testYml], ['deploy.yml', deployYml], ['frontiers.yml', frontiersYml]]) {
    assert.doesNotMatch(yml, /pull_request_target|actions\/cache/, `${name} must not use pull_request_target or actions/cache`);
    const uses = [...yml.matchAll(/\buses:\s*([^\s#]+)/g)].map((m) => m[1]);
    assert(uses.length > 0 && uses.every((u) => /^[^@]+@[0-9a-f]{40}$/.test(u)), `unpinned action in ${name}: ${uses}`);
    const checkouts = yml.split(/\buses:\s*actions\/checkout@/).slice(1);
    assert(checkouts.length > 0 && checkouts.every((chunk) => /^\S+[^\n]*\n\s+with:\n(?:\s+\S+:.*\n)*?\s+persist-credentials:\s*false\b/.test(chunk)),
      `every actions/checkout in ${name} must set persist-credentials: false`);
  }
  assert.match(testYml, /^  test:\n    needs: \[unit, ui-smoke, emulator\]/m);
  for (const [name, yml] of [['deploy.yml', deployYml], ['frontiers.yml', frontiersYml]]) {
    assert.match(yml, /id:\s*deployment\n\s+continue-on-error:\s*true/, `${name} missing deploy-pages primary step`);
    assert.match(yml, /id:\s*deployment_retry\n\s+if:\s*steps\.deployment\.outcome\s*!=\s*'success'/, `${name} missing deploy-pages retry step`);
  }
}

// 6. Scheduled keepLive resolveRefs: pins liveRef to the last successful main
// Pages deployment instead of an unmigrated main tip.
{
  const fetchFn = makeFetch({
    '/repos/o/r/deployments?environment=github-pages&ref=main&per_page=30': {
      body: [
        { id: 102, sha: M_V11_FAILED, created_at: '2026-11-27T10:00:00Z' },
        { id: 101, sha: M_V10, created_at: '2026-11-25T10:00:00Z' },
      ],
    },
    '/repos/o/r/deployments/102/statuses?per_page=30': { body: [{ state: 'failure' }] },
    '/repos/o/r/deployments/101/statuses?per_page=30': { body: [{ state: 'success' }] },
  });
  const got = await resolveRefs({
    ref: 'refs/heads/main', sha: M_V11_FAILED, repo: 'o/r', fetchFn, keepLive: true,
  });
  assert.deepStrictEqual(got, { liveRef: M_V10, betaRef: '' });
}

// 7. tools/frontiers.js: fetchFrontiers, preserveFrontiers, notifyFrontierChanges.
{
  // Skips cleanly when server rulesVersion disagrees with code RULES_VERSION.
  const mismatch = await fetchFrontiers({
    databaseUrl: 'https://db.example',
    accessToken: 'tok',
    rulesVersion: 9,
    fetchFn: async (url) => {
      if (url.endsWith('/config/rulesVersion.json')) return { ok: true, status: 200, json: async () => 10 };
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.strictEqual(mismatch.skipped, true);
  assert.strictEqual(mismatch.changed, false);

  // First publish (404 on live URL): changed=true, but no move notification spam.
  const first = await fetchFrontiers({
    databaseUrl: 'https://db.example',
    accessToken: 'tok',
    rulesVersion: 9,
    liveUrl: 'https://site.example/frontiers.json',
    fetchFn: async (url) => {
      if (url.endsWith('/config/rulesVersion.json')) return { ok: true, status: 200, json: async () => 9 };
      if (url.endsWith('/stats/v9.json')) return { ok: true, status: 200, json: async () => ({ 'opening-night': { points: { '2_14': 1 }, players: 1 } }) };
      if (url === 'https://site.example/frontiers.json') return { ok: false, status: 404, text: async () => 'not found' };
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.strictEqual(first.changed, true);
  assert.strictEqual(first.diffMarkdown, '');

  // Unchanged live snapshot: changed=false.
  const same = await fetchFrontiers({
    databaseUrl: 'https://db.example',
    accessToken: 'tok',
    rulesVersion: 9,
    liveUrl: 'https://site.example/frontiers.json',
    fetchFn: async (url) => {
      if (url.endsWith('/config/rulesVersion.json')) return { ok: true, status: 200, json: async () => 9 };
      if (url.endsWith('/stats/v9.json')) return { ok: true, status: 200, json: async () => ({ 'opening-night': { points: { '2_14': 1 }, players: 1 } }) };
      if (url === 'https://site.example/frontiers.json') {
        return { ok: true, status: 200, json: async () => ({ rulesVersion: 9, levels: { 'opening-night': [[2, 14]] } }) };
      }
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.strictEqual(same.changed, false);
  assert.strictEqual(same.diffMarkdown, '');

  // Frontier moved: changed=true and diffMarkdown formatted.
  const moved = await fetchFrontiers({
    databaseUrl: 'https://db.example',
    accessToken: 'tok',
    rulesVersion: 9,
    liveUrl: 'https://site.example/frontiers.json',
    levelTitles: { 'opening-night': 'Opening Night' },
    fetchFn: async (url) => {
      if (url.endsWith('/config/rulesVersion.json')) return { ok: true, status: 200, json: async () => 9 };
      if (url.endsWith('/stats/v9.json')) return { ok: true, status: 200, json: async () => ({ 'opening-night': { points: { '2_12': 1 }, players: 2 } }) };
      if (url === 'https://site.example/frontiers.json') {
        return { ok: true, status: 200, json: async () => ({ rulesVersion: 9, levels: { 'opening-night': [[2, 14]] } }) };
      }
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.strictEqual(moved.changed, true);
  assert.match(moved.diffMarkdown, /\*\*Opening Night\*\* \(`opening-night`\): \(2c, 14r\) → \(2c, 12r\)/);

  // preserveFrontiers returns null on 404 and the object on 200.
  assert.strictEqual(await preserveFrontiers({ liveUrl: 'https://site.example/frontiers.json', fetchFn: async () => ({ ok: false, status: 404, text: async () => '' }) }), null);

  // notifyFrontierChanges creates the tracking issue when absent, then comments.
  const calls = [];
  const res = await notifyFrontierChanges({
    repo: 'o/r',
    token: 't',
    diffMarkdown: moved.diffMarkdown,
    rulesVersion: 9,
    fetchFn: async (url, opts) => {
      calls.push({ url, method: opts?.method ?? 'GET', body: opts?.body ? JSON.parse(opts.body) : null });
      if (url.includes('/issues?')) return { ok: true, status: 200, json: async () => [] };
      if (url.endsWith('/issues')) return { ok: true, status: 201, json: async () => ({ number: 7 }) };
      if (url.endsWith('/issues/7/comments')) return { ok: true, status: 201, json: async () => ({ html_url: 'https://github.com/o/r/issues/7#issuecomment-1' }) };
      throw new Error(`unexpected ${url}`);
    },
  });
  assert.strictEqual(res.notified, true);
  assert.strictEqual(res.issueNumber, 7);
  assert.strictEqual(calls.length, 3);
  assert.match(calls[2].body.body, /Public frontier updated \(rules v9\)/);
}

console.log('ci helpers ok');
