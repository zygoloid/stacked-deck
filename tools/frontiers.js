// Build, fetch, diff and notify for the public frontiers.json snapshot
// published to GitHub Pages (docs/online.md, "Public frontier snapshot").
//
//   node tools/frontiers.js build <stats.json> <out.json> [--live-url <url>] [--diff-out <file>]
//   node tools/frontiers.js fetch <out.json> [--live-url <url>] [--diff-out <file>]
//   node tools/frontiers.js preserve <live-url> <out.json>
//   node tools/frontiers.js notify <diff.md>
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { RULES_VERSION } from '../src/engine.js';
import { DATABASE_URL } from '../src/firebase-config.js';
import { ALL_LEVELS } from '../src/levels.js';
import { buildFrontiers, diffFrontiers, formatFrontierDiff } from '../src/online.js';

const ISSUE_TITLE = 'Frontier updates';
const LEVEL_TITLES = Object.fromEntries(ALL_LEVELS.map((l) => [l.id, l.title]));

function parseFlags(args) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      const k = args[i].slice(2);
      flags[k] = args[i + 1] ?? '';
      i++;
    } else {
      pos.push(args[i]);
    }
  }
  return { pos, flags };
}

async function fetchJson(fetchFn, url, { headers = {}, allow404 = false } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetchFn(url, { headers });
      if (allow404 && res.status === 404) return null;
      if (res.ok) return await res.json();
      const body = await res.text();
      lastErr = new Error(`HTTP ${res.status} from ${url}: ${body.slice(0, 200)}`);
      if (res.status < 500 && res.status !== 429) throw lastErr;
    } catch (e) {
      lastErr = e;
      if (attempt === 3 || /HTTP 4(?!29)\d\d/.test(e.message)) throw e;
    }
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
  throw lastErr;
}

export async function compareWithLive({
  next, liveUrl, fetchFn = fetch, levelTitles = LEVEL_TITLES,
}) {
  let prev = null;
  if (liveUrl) {
    try {
      prev = await fetchJson(fetchFn, liveUrl, { allow404: true });
    } catch (e) {
      console.warn(`frontiers: could not read live snapshot at ${liveUrl}: ${e.message}`);
    }
  }
  const sameVersion = prev?.rulesVersion === next.rulesVersion;
  const changes = diffFrontiers(prev, next);
  const changed = !sameVersion || changes.length > 0;
  // Only format a move notification when comparing against an already-published
  // snapshot for the same rules version (avoids dumping every floor on first
  // publish or right after a rules version bump).
  const diffMarkdown = sameVersion && changes.length > 0
    ? formatFrontierDiff(changes, levelTitles)
    : '';
  return { prev, changes, changed, diffMarkdown };
}

// Fetch /config/rulesVersion and /stats/v{N} from Firebase RTDB using an OAuth2
// access token, build the frontier snapshot, and compare against the live site.
export async function fetchFrontiers({
  databaseUrl = DATABASE_URL,
  accessToken,
  rulesVersion = RULES_VERSION,
  liveUrl = '',
  fetchFn = fetch,
  levelTitles = LEVEL_TITLES,
}) {
  if (!accessToken) throw new Error('fetchFrontiers requires GOOGLE_ACCESS_TOKEN');
  const base = databaseUrl.replace(/\/+$/, '');
  const headers = { Authorization: `Bearer ${accessToken}` };

  const serverRules = await fetchJson(fetchFn, `${base}/config/rulesVersion.json`, { headers });
  if (serverRules !== rulesVersion) {
    return {
      skipped: true,
      reason: `server rulesVersion is ${serverRules}, expected ${rulesVersion}`,
      next: null,
      changes: [],
      changed: false,
      diffMarkdown: '',
    };
  }
  const stats = await fetchJson(fetchFn, `${base}/stats/v${rulesVersion}.json`, { headers });
  const next = buildFrontiers(stats, rulesVersion);
  const cmp = await compareWithLive({ next, liveUrl, fetchFn, levelTitles });
  return { skipped: false, next, ...cmp };
}

// Preserve the currently live frontiers.json when rebuilding Pages without
// Firebase credentials (e.g. a beta branch push).
export async function preserveFrontiers({ liveUrl, fetchFn = fetch }) {
  if (!liveUrl) return null;
  try {
    return await fetchJson(fetchFn, liveUrl, { allow404: true });
  } catch (e) {
    console.warn(`frontiers: could not preserve live snapshot from ${liveUrl}: ${e.message}`);
    return null;
  }
}

// Post a comment to the "Frontier updates" tracking issue (creating it if
// needed, or using `issueNumber` if configured) when the frontier moves.
export async function notifyFrontierChanges({
  repo,
  token,
  diffMarkdown,
  rulesVersion = RULES_VERSION,
  issueNumber = '',
  apiUrl = 'https://api.github.com',
  fetchFn = fetch,
}) {
  if (!diffMarkdown?.trim()) return { notified: false };
  if (!repo || !token) throw new Error('notifyFrontierChanges requires repo and token');
  const apiBase = apiUrl.replace(/\/+$/, '');
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  let number = issueNumber ? Number(issueNumber) : 0;
  if (!number) {
    const issues = await fetchJson(
      fetchFn,
      `${apiBase}/repos/${repo}/issues?state=open&per_page=100`,
      { headers },
    );
    const existing = (issues ?? []).find((i) => !i.pull_request && i.title === ISSUE_TITLE);
    if (existing) {
      number = existing.number;
    } else {
      const res = await fetchFn(`${apiBase}/repos/${repo}/issues`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: ISSUE_TITLE,
          body: 'Automated log of public Pareto frontier changes published to GitHub Pages. Subscribe to this issue for notifications, or unsubscribe to mute.',
        }),
      });
      if (!res.ok) throw new Error(`Failed to create tracking issue: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      const created = await res.json();
      number = created.number;
    }
  }

  const body = `Public frontier updated (rules v${rulesVersion}):\n\n${diffMarkdown}`;
  const res = await fetchFn(`${apiBase}/repos/${repo}/issues/${number}/comments`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw new Error(`Failed to comment on issue #${number}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const comment = await res.json();
  return { notified: true, issueNumber: number, commentUrl: comment.html_url ?? '' };
}

function writeOutput(env, entries) {
  if (!env.GITHUB_OUTPUT) return;
  const lines = Object.entries(entries).map(([k, v]) => `${k}=${v}\n`).join('');
  appendFileSync(env.GITHUB_OUTPUT, lines);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, flags } = parseFlags(rest);
  const env = process.env;

  if (cmd === 'build') {
    const [statsFile, outFile] = pos;
    if (!statsFile || !outFile) throw new Error('usage: node tools/frontiers.js build <stats.json> <out.json> [--live-url <url>] [--diff-out <file>]');
    const stats = JSON.parse(readFileSync(statsFile, 'utf8') || 'null');
    const next = buildFrontiers(stats, RULES_VERSION);
    writeFileSync(outFile, `${JSON.stringify(next)}\n`);
    const { changes, changed, diffMarkdown } = await compareWithLive({ next, liveUrl: flags['live-url'] || '' });
    if (flags['diff-out'] && diffMarkdown) writeFileSync(flags['diff-out'], `${diffMarkdown}\n`);
    writeOutput(env, { changed: String(changed), moved: String(diffMarkdown ? changes.length : 0) });
    console.log(`frontiers/v${RULES_VERSION}: ${Object.keys(next.levels).length} floors (${changes.length} changed)`);
    return;
  }

  if (cmd === 'fetch') {
    const [outFile] = pos;
    if (!outFile) throw new Error('usage: node tools/frontiers.js fetch <out.json> [--live-url <url>] [--diff-out <file>]');
    const r = await fetchFrontiers({
      accessToken: env.GOOGLE_ACCESS_TOKEN,
      liveUrl: flags['live-url'] || '',
    });
    if (r.skipped) {
      console.log(`frontiers: skipped (${r.reason})`);
      writeOutput(env, { changed: 'false', moved: '0' });
      return;
    }
    writeFileSync(outFile, `${JSON.stringify(r.next)}\n`);
    if (flags['diff-out'] && r.diffMarkdown) writeFileSync(flags['diff-out'], `${r.diffMarkdown}\n`);
    writeOutput(env, { changed: String(r.changed), moved: String(r.diffMarkdown ? r.changes.length : 0) });
    console.log(`frontiers/v${RULES_VERSION}: ${Object.keys(r.next.levels).length} floors (${r.changes.length} changed, publish=${r.changed})`);
    return;
  }

  if (cmd === 'preserve') {
    const [liveUrl, outFile] = pos;
    if (!liveUrl || !outFile) throw new Error('usage: node tools/frontiers.js preserve <live-url> <out.json>');
    const snap = await preserveFrontiers({ liveUrl });
    if (snap) {
      writeFileSync(outFile, `${JSON.stringify(snap)}\n`);
      console.log(`frontiers: preserved live snapshot (${Object.keys(snap.levels ?? {}).length} floors)`);
    } else {
      console.log('frontiers: no live snapshot to preserve');
    }
    return;
  }

  if (cmd === 'notify') {
    const [diffFile] = pos;
    if (!diffFile) throw new Error('usage: node tools/frontiers.js notify <diff.md>');
    const diffMarkdown = readFileSync(diffFile, 'utf8').trim();
    const res = await notifyFrontierChanges({
      repo: env.GITHUB_REPOSITORY,
      token: env.GH_TOKEN || env.GITHUB_TOKEN,
      diffMarkdown,
      issueNumber: env.FRONTIER_NOTIFY_ISSUE || '',
      apiUrl: env.GITHUB_API_URL || 'https://api.github.com',
    });
    console.log(res.notified ? `frontiers: posted update to issue #${res.issueNumber}` : 'frontiers: nothing to notify');
    return;
  }

  throw new Error('usage: node tools/frontiers.js <build|fetch|preserve|notify> ...');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
