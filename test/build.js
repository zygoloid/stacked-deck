// The two published builds (tools/build-site.js): the live site says it is
// 'live' and leaves out the reference solutions; the beta says 'beta' and
// carries every floor's reference solution, for dev mode's par machines.
// Both are built into a temporary directory.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LEVELS, BONUS, ALL_LEVELS } from '../src/levels.js';
import { CHANNEL } from '../src/build.js';

assert.strictEqual(CHANNEL, 'dev', 'src/build.js says dev in the repository (only builds say otherwise)');
const dir = mkdtempSync(join(tmpdir(), 'stacked-deck-build-'));
try {
  const build = (...args) => execFileSync(process.execPath, [new URL('../tools/build-site.js', import.meta.url).pathname, ...args], { stdio: 'pipe' });
  build('--out', join(dir, 'live'));
  build('--beta', '--out', join(dir, 'beta'));
  const channel = (site) => /CHANNEL = '(\w+)'/.exec(readFileSync(join(site, 'src/build.js'), 'utf8'))?.[1];
  assert.strictEqual(channel(join(dir, 'live')), 'live');
  assert.strictEqual(channel(join(dir, 'beta')), 'beta');
  // Everything the stylesheet, the page and the screens show from assets/ is there.
  for (const site of ['live', 'beta']) {
    const text = ['style.css', 'index.html'].map((f) => readFileSync(join(dir, site, f), 'utf8')).join('\n');
    const used = new Set(text.match(/assets\/[\w./-]+\.(?:svg|woff2)/g));
    assert(used.size >= 6, 'assets are used');
    for (const f of [...used, 'assets/parlour.svg', 'assets/thursday.svg', 'assets/dmitri.svg']) assert(existsSync(join(dir, site, f)), `${site}: ${f}`);
  }
  // Every address of one of the site's files has the build's version, the same
  // everywhere, so that a reload after a deploy gets all of the new build.
  const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]));
  for (const site of ['live', 'beta']) {
    const versions = new Set();
    for (const f of files(join(dir, site)).filter((x) => /\.(js|css|html)$/.test(x))) {
      const text = readFileSync(f, 'utf8');
      for (const [ref, path, v] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\b(?:href|src)="|url\(|src: )['"`]?((?:\.{1,2}\/|assets\/|src\/|style\.css)[^'"`)?\s]*)(?:\?v=(\w+))?/g)) {
        if (path === './' || path.includes('test/ui-levels.js')) continue; // (a link to the game's page; tests only)
        assert(v, `${site}: ${f}: no version on ${ref}`);
        versions.add(v);
      }
    }
    assert.strictEqual(versions.size, 1, `${site}: one version`);
  }
  assert(!existsSync(join(dir, 'live/solutions')), 'the live site has no reference solutions');
  for (const l of ALL_LEVELS) assert(existsSync(join(dir, 'beta/solutions/levels', `${l.id}.js`)), `the beta has ${l.id}'s reference solution`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('builds ok (live and beta)');
