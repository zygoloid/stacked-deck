// Builds the published site into _site/ (the GitHub Pages artifact, made by
// .github/workflows/deploy.yml): the pages, the stylesheet, assets/ and src/, nothing
// else, with src/build.js saying which build it is. Then checks that every
// relative import in it stays inside the site, so a module moved outside
// src/ fails here rather than on the live site. Last, stamps every address of
// one of the site's files with the build's version (docs/architecture.md, "Builds").
//   node tools/build-site.js [--beta] [--out <dir>]
//   --beta   the beta (docs/architecture.md, "Builds"): CHANNEL 'beta', and
//            the reference solutions (solutions/levels/) go in too, for dev
//            mode's par machines
//   --out    build into <dir> instead of _site/ (the deploy builds the beta
//            into _site/beta/)
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const beta = args.includes('--beta');
const outAt = args.indexOf('--out');
const frontiersAt = args.indexOf('--frontiers');
const frontiersFile = frontiersAt >= 0 ? resolve(args[frontiersAt + 1]) : null;
const site = outAt >= 0 ? resolve(args[outAt + 1]) : join(repo, '_site');
const FILES = ['index.html', 'privacy.html', 'style.css', 'preview.png', 'assets', 'src', ...(beta ? ['solutions'] : [])];
// The ?testlevels hook loads test fixtures that the live site doesn't have.
const TEST_ONLY = ['../../test/ui-levels.js'];

rmSync(site, { recursive: true, force: true });
mkdirSync(site);
for (const f of FILES) cpSync(join(repo, f), join(site, f), { recursive: true });
if (!beta && frontiersFile && existsSync(frontiersFile)) cpSync(frontiersFile, join(site, 'frontiers.json'));
writeFileSync(join(site, 'src/build.js'), `// Written by tools/build-site.js (see src/build.js in the repository).
export const CHANNEL = '${beta ? 'beta' : 'live'}';
`);

const missing = [];
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
for (const file of walk(site).filter((f) => f.endsWith('.js'))) {
  const text = readFileSync(file, 'utf8');
  for (const [, spec] of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"`](\.{1,2}\/[^'"`$]+)['"`]/g)) {
    if (TEST_ONLY.includes(spec)) continue;
    const target = resolve(dirname(file), spec);
    if (!target.startsWith(site + '/') || !existsSync(target)) missing.push(`${relative(site, file)}: ${spec}`);
  }
}
if (missing.length) {
  console.error(`imports missing from the site:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}

// GitHub Pages has browsers keep every file for ten minutes, and a reload only
// asks again for the page itself: without this, a reload after a deploy would
// show the new page with old scripts and styles, or a mix. With `?v=` on the
// addresses, the page a reload fetches names files the browser doesn't have.
// The version is a hash of the site, the same on every address (a module
// under two addresses would be loaded twice).
const hash = createHash('sha256');
const files = walk(site).filter((f) => relative(site, f) !== 'frontiers.json').sort();
for (const f of files) hash.update(`${relative(site, f)}\0`).update(readFileSync(f)).update('\0');
const version = hash.digest('hex').slice(0, 10);
const STAMP = {
  '.html': [/((?:href|src)=")((?:assets|src)\/[^"?]+|style\.css)(")/g],
  '.css': [/(url\()(assets\/[^)?]+)(\))/g],
  '.js': [/(['"`])((?:\.{1,2}|assets)\/[^'"`?]+\.(?:js|svg))(\1)/g],
};
for (const f of files) {
  for (const re of STAMP[extname(f)] ?? []) {
    const text = readFileSync(f, 'utf8');
    const out = text.replace(re, (all, a, path, z) => (TEST_ONLY.includes(path) ? all : `${a}${path}?v=${version}${z}`));
    if (out !== text) writeFileSync(f, out);
  }
}
console.log(`built ${relative(process.cwd(), site) || '.'}/ (${beta ? 'beta, ' : ''}version ${version}, ${walk(site).length} files)`);
