// Browser test of the online features against the Firebase emulators
// (Playwright + Chromium, as tools/ui-smoke.js). Run it from test/emulator:
//   npm run test:browser       (SHOTS=<dir> to save screenshots)
// which starts the auth, database and functions emulators and runs this. The
// page runs with `?emulator`, and the Firebase SDK's CDN URLs are served from
// test/emulator/node_modules/firebase (the same files), so nothing outside
// this machine is contacted.
//
// It checks: signing in is explained first; a nickname is asked for; saved
// solutions upload and the scoring function scores them; everyone's scores
// appear on a floor's plot; signing out keeps or clears this browser's
// progress; signing in with another account asks before adding this
// browser's progress to it; a reload restores the session; deleting an
// account's data removes it (and the sign-in account) and its stats; cloud
// save carries progress, edits and deletions between two devices; invites
// make friends (only after accepting), whose frontiers appear on the plot
// (and in the chart beside a card on the floors list),
// and removing a friend ends it both ways; when the database doesn't answer,
// signing in still finishes and shows the account as offline, and trying
// again once it answers catches up.
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEVELS } from '../src/levels.js';
import { RULES_VERSION } from '../src/engine.js';
import { FIREBASE_SDK } from '../src/firebase-config.js';
import { prepareUpload } from '../src/online.js';

const repo = fileURLToPath(new URL('..', import.meta.url));
const shots = process.argv.slice(2).find((a) => !a.startsWith('--')) || process.env.SHOTS || null;
if (shots) mkdirSync(shots, { recursive: true });
const DB = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!DB || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('run under firebase emulators:exec with auth and database');
const NS = 'zygoloid-stacked-deck';
// The first campaign floor (open from the start, whatever it is).
const level = LEVELS[0];
const LEVEL = level.id;
const refOf = async (id) => ((m) => (m.default ?? Object.values(m)[0]).cells ?? (m.default ?? Object.values(m)[0]))(await import(`../solutions/levels/${id}.js`));
const REF = await refOf(LEVEL);
// A second floor (the second campaign floor, also open from the start),
// which a friend solves while the player's session is open.
const level2 = LEVELS[1];
const LEVEL2 = level2.id;
const REF2 = await refOf(LEVEL2);

async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* fall through */ }
  const root = execSync('npm root -g').toString().trim();
  return createRequire(join(root, 'noop.js'))('playwright');
}
const { chromium } = await loadPlaywright();
// The Admin SDK (test/emulator's copy) against the auth emulator, to check
// sign-in accounts.
const adminRequire = createRequire(join(repo, 'test/emulator/package.json'));
const adminAuth = adminRequire('firebase-admin/auth').getAuth(adminRequire('firebase-admin/app').initializeApp({ projectId: 'demo-stacked-deck' }));
const userExists = (uid) => adminAuth.getUser(uid).then(() => true, () => false);

// The database emulator as its owner (bypasses rules).
async function owner(path, method = 'GET', body) {
  const res = await fetch(`http://${DB}/${path}.json?ns=${NS}`, {
    method, headers: { Authorization: 'Bearer owner' }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 60000) {
  for (const t = Date.now(); Date.now() - t < ms; await sleep(50)) {
    const v = await fn();
    if (v) return v;
  }
  return null;
}

await owner('', 'PUT', null);
await owner('.settings/rules', 'PUT', JSON.parse(await (await import('node:fs/promises')).readFile(join(repo, 'database.rules.json'), 'utf8')));
await owner('config/rulesVersion', 'PUT', RULES_VERSION);

const port = 8000 + Math.floor(Math.random() * 1000);
const server = spawn(process.execPath, [join(repo, 'tools/serve.js')], { env: { ...process.env, PORT: String(port) }, stdio: 'pipe' });
await new Promise((r) => server.stdout.once('data', r));
const base = `http://127.0.0.1:${port}/`;
const site = `${base}?emulator`;

let failures = 0;
const check = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) failures++; };

const browser = await chromium.launch();
// Every page starts past the title screen (src/ui/title.js; tools/ui-smoke.js checks it).
const rawContext = browser.newContext.bind(browser);
browser.newContext = async (opts) => {
  const c = await rawContext(opts);
  await c.addInitScript(() => { try { sessionStorage.setItem('stacked-deck-title', '1'); } catch { /* storage blocked */ } });
  return c;
};
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const sdkDir = join(repo, 'test/emulator/node_modules/firebase');
  const outside = [];
  await context.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (route.request().url().startsWith(`${FIREBASE_SDK}/`)) {
      return route.fulfill({ path: join(sdkDir, u.pathname.split('/').pop()), contentType: 'text/javascript' });
    }
    if (!['127.0.0.1', 'localhost'].includes(u.hostname)) { outside.push(u.href); return route.abort(); }
    return route.continue();
  });
  const errors = [];
  // A browser "device": its own storage, so its own local save and session.
  async function device(viewport = { width: 1280, height: 860 }) {
    const ctx = await browser.newContext({ viewport });
    await ctx.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (route.request().url().startsWith(`${FIREBASE_SDK}/`)) {
        return route.fulfill({ path: join(sdkDir, u.pathname.split('/').pop()), contentType: 'text/javascript' });
      }
      if (!['127.0.0.1', 'localhost'].includes(u.hostname)) { outside.push(u.href); return route.abort(); }
      return route.continue();
    });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|net::ERR_FAILED/.test(m.text())) errors.push(m.text()); });
    p.on('dialog', (d) => d.accept()); // the editor's confirm()s
    return p;
  }
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|net::ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  const saveOf = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem('stacked-deck-v1')));
  const header = (p = page) => p.textContent('.btn.account');
  // Sign in on a page with the test hook (after the SDK has loaded).
  async function signInAs(p, sub, email) {
    await p.waitForSelector('.btn.account');
    await p.click('.btn.account');
    await p.waitForSelector('.modal.dialog .btn.gold:not([disabled])', { timeout: 20000 });
    await p.click('.modal.dialog .btn.ghost');
    await p.evaluate(([s, e]) => window.stackedDeckTest.signIn(s, e), [sub, email]);
  }

  // A player with one solved floor, never signed in.
  await page.goto(base);
  await page.evaluate(([id, cells, par, rules]) => localStorage.setItem('stacked-deck-v1', JSON.stringify({ levels: { [id]: {
    cells, solved: true, best: par, solutions: [{ cells, croupiers: par.croupiers, rounds: par.rounds, at: 1700000000000, rules }],
  } } })), [LEVEL, REF, level.par, RULES_VERSION]);
  await page.goto(`${site}#/`);
  await page.waitForSelector('.btn.account');
  check((await header()) === 'Sign in', 'signed out: the header offers signing in');

  // Signing in explains what is stored first.
  await page.click('.btn.account');
  await page.waitForSelector('.modal.dialog');
  const text = await page.textContent('.modal.dialog');
  check(/What signing in stores/.test(text) && /never shown to anyone else/.test(text) && /nickname/.test(text), 'the sign-in dialog says what is stored');
  check(await page.locator('.modal.dialog a[href="privacy.html"]').count() === 1, 'the sign-in dialog links the privacy notice');
  await page.waitForSelector('.modal.dialog .btn.gold:not([disabled])', { timeout: 20000 });
  check((await page.textContent('.modal.dialog .btn.gold')) === 'Sign in with Google', 'the Google button is ready once the SDK has loaded');
  if (shots) await page.locator('.modal.dialog').screenshot({ path: join(shots, 'o1-sign-in.png') });
  await page.click('.modal.dialog .btn.ghost');

  // Sign in (the emulator's test hook stands in for Google's popup).
  await page.evaluate(() => window.stackedDeckTest.signIn('alice-sub', 'alice@example.com'));
  await page.waitForSelector('.modal.dialog .dlg-input', { timeout: 20000 });
  check(/Choose a nickname/.test(await page.textContent('.modal.dialog')), 'first sign-in asks for a nickname');
  if (shots) await page.locator('.modal.dialog').screenshot({ path: join(shots, 'o2-nickname.png') });
  await page.fill('.dlg-input', '  Ace\u202e of Clubs ');
  await page.keyboard.press('Enter');
  await until(async () => (await header()) === '☺ Ace of Clubs', 10000);
  check((await header()) === '☺ Ace of Clubs', `the header shows the cleaned nickname ("${await header()}")`);
  const alice = (await saveOf()).account?.uid;
  check(alice && (await saveOf()).account.signedIn, 'the save records the account');
  check((await owner(`profiles/${alice}`))?.name === 'Ace of Clubs', 'the nickname is stored');

  // The saved solution uploads, and the scoring function scores it.
  const scored = await until(async () => {
    const sols = await owner(`solutions/${alice}/${LEVEL}`);
    const one = sols && Object.values(sols)[0];
    return one?.score ? one : null;
  });
  check(scored && scored.score.croupiers === level.par.croupiers && scored.score.rounds === level.par.rounds && scored.rules === RULES_VERSION,
    `the saved solution is uploaded and scored (${JSON.stringify(scored?.score)})`);
  check((await saveOf()).levels[LEVEL].solutions[0].uploaded === alice, 'the local solution is marked uploaded');
  const key = `${level.par.croupiers}_${level.par.rounds}`;
  check(JSON.stringify(await owner(`stats/v${RULES_VERSION}/${LEVEL}`)) === JSON.stringify({ players: 1, points: { [key]: 1 } }), 'the floor\'s stats count it');

  // Everyone's scores on the floor's plot.
  await page.goto(`${site}#/level/${LEVEL}`);
  await page.waitForSelector('svg.board');
  await page.click('.sol-btn');
  await page.waitForSelector('.modal.solutions .sc-overall', { timeout: 20000 });
  check(await page.locator('.modal.solutions .sc-heat image').count() === 1 &&
    await page.locator('.modal.solutions .sc-others').count() === 0, 'the plot draws everyone\'s scores as a heatmap');
  check(/1 player with this rules version/.test(await page.textContent('.modal.solutions .compare-note')), 'the note counts the players');
  if (shots) await page.locator('.modal.solutions').screenshot({ path: join(shots, 'o3-plot.png') });
  await page.keyboard.press('Escape');

  // A reload restores the session.
  await page.goto(`${site}#/`);
  await page.reload();
  await page.waitForSelector('.btn.account.signed-in', { timeout: 20000 });
  check((await header()) === '☺ Ace of Clubs', 'a reload restores the session');

  // Sign out, keeping this browser's progress.
  await page.click('.btn.account');
  await page.click('.modal.dialog >> text=Sign out');
  await page.click('.modal.dialog >> text=Sign out, keep progress here');
  await until(async () => (await header()) === 'Sign in', 10000);
  const kept = await saveOf();
  check((await header()) === 'Sign in' && kept.levels[LEVEL]?.solved && kept.account?.uid === alice && !kept.account.signedIn, 'signing out keeps the progress, remembering whose it is');

  // Another account on this browser: asked before adding the progress to it.
  await page.click('.btn.account');
  await page.waitForSelector('.modal.dialog .btn.gold:not([disabled])');
  await page.click('.modal.dialog .btn.ghost');
  await page.evaluate(() => window.stackedDeckTest.signIn('bob-sub', 'bob@example.com'));
  await page.waitForSelector('.modal.dialog >> text=Progress from another account', { timeout: 20000 });
  check(true, 'signing in with another account asks first');
  if (shots) await page.locator('.modal.dialog').screenshot({ path: join(shots, 'o4-other-account.png') });
  await page.click('.modal.dialog >> text=Add it to this account');
  await page.waitForSelector('.modal.dialog .dlg-input', { timeout: 20000 });
  await page.click('.modal.dialog >> text=Later');
  await until(async () => (await header()) === '☺ Signed in', 10000);
  const bob = (await saveOf()).account?.uid;
  check(bob && bob !== alice && (await header()) === '☺ Signed in', 'the second account is signed in, without a nickname');
  const bobs = await until(async () => {
    const sols = await owner(`solutions/${bob}/${LEVEL}`);
    return sols && Object.values(sols)[0]?.score ? sols : null;
  });
  check(!!bobs, 'the progress is added to the second account');
  check((await owner(`stats/v${RULES_VERSION}/${LEVEL}`))?.players === 2, 'the stats now count two players');

  // Delete the second account's data (keeping this browser's progress).
  await page.click('.btn.account');
  await page.click('.modal.dialog >> text=Delete my data…');
  await page.waitForSelector('.modal.dialog >> text=Delete everything');
  check(/sign-in account itself/.test(await page.textContent('.modal.dialog')), 'the delete dialog says what goes');
  if (shots) await page.locator('.modal.dialog').screenshot({ path: join(shots, 'o5-delete.png') });
  await page.click('.modal.dialog >> text=Delete everything');
  await page.waitForSelector('.modal.dialog h2 >> text=Deleted', { timeout: 30000 });
  check(await owner(`solutions/${bob}`) === null && await owner(`scores/v${RULES_VERSION}/${bob}`) === null && await owner(`limits/${bob}`) === null,
    'the account\'s solutions, scores and limits are deleted');
  check(JSON.stringify(await owner(`stats/v${RULES_VERSION}/${LEVEL}`)) === JSON.stringify({ players: 1, points: { [key]: 1 } }), 'its points leave the stats');
  check(!(await userExists(bob)) && await userExists(alice), 'its sign-in account is deleted (and only that one)');
  await page.click('.modal.dialog >> text=Close');
  const afterDelete = await saveOf();
  check((await header()) === 'Sign in' && !afterDelete.account && afterDelete.levels[LEVEL]?.solved, 'signed out, with this browser\'s progress kept');

  // The first account signs in again: no questions (the browser's progress
  // belongs to no account now), and its nickname is back.
  await page.click('.btn.account');
  await page.waitForSelector('.modal.dialog .btn.gold:not([disabled])');
  await page.click('.modal.dialog .btn.ghost');
  await page.evaluate(() => window.stackedDeckTest.signIn('alice-sub', 'alice@example.com'));
  await until(async () => (await header()) === '☺ Ace of Clubs', 20000);
  check((await header()) === '☺ Ace of Clubs' && !(await page.locator('.modal.dialog').count()), 'the first account signs in again without questions');

  // ---------- cloud save between two devices ----------
  const second = await device();
  await second.goto(`${site}#/`);
  await signInAs(second, 'alice-sub', 'alice@example.com');
  await until(async () => (await header(second)) === '☺ Ace of Clubs', 20000);
  const got = await until(async () => {
    const lv = (await saveOf(second))?.levels?.[LEVEL];
    return lv?.solved && lv.solutions?.length === 1 && lv.cells?.length ? lv : null;
  }, 20000);
  check(got && JSON.stringify(got.cells) === JSON.stringify(REF) && got.solutions[0].croupiers === level.par.croupiers &&
    got.solutions[0].rounds === level.par.rounds && !got.solutions[0].broken, 'a second device gets the floor: solved, its solution and the working machine');
  check(await second.locator(`a.tile.solved[data-level="${LEVEL}"]`).count() === 1, 'the second device shows the floor cleared');

  // ---------- friends ----------
  // Carol: her own device, with a solved floor, signs in and picks a nickname.
  const carolPage = await device();
  await carolPage.goto(base);
  await carolPage.evaluate(([id, cells, par, rules]) => localStorage.setItem('stacked-deck-v1', JSON.stringify({ levels: { [id]: {
    cells, solved: true, best: par, solutions: [{ cells, croupiers: par.croupiers, rounds: par.rounds, at: 1700000000000, rules }],
  } } })), [LEVEL, REF.slice().reverse(), level.par, RULES_VERSION]);
  await carolPage.goto(`${site}#/`);
  await signInAs(carolPage, 'carol-sub', 'carol@example.com');
  await carolPage.waitForSelector('.modal.dialog .dlg-input', { timeout: 20000 });
  await carolPage.fill('.dlg-input', 'Carol');
  await carolPage.keyboard.press('Enter');
  const carol = await until(async () => (await saveOf(carolPage)).account?.uid);
  await until(async () => { const s = await owner(`solutions/${carol}/${LEVEL}`); return s && Object.values(s)[0]?.score; });

  // Alice makes an invite link.
  await page.click('.btn.account');
  await page.click('.modal.dialog >> text=Friends…');
  await page.waitForSelector('.modal.dialog >> text=No friends yet');
  await page.click('.modal.dialog >> text=Invite a friend');
  await page.waitForSelector('.invite-link', { timeout: 20000 });
  const link = await page.inputValue('.invite-link');
  const code = /#invite=([A-Za-z0-9]{12})$/.exec(link)?.[1];
  check(!!code && link === `${base}#invite=${code}`, `an invite link is made (${link.replace(base, '')})`);
  if (shots) await page.locator('.modal.dialog').screenshot({ path: join(shots, 'o6-invite.png') });
  await page.click('.modal.dialog >> text=Close');

  // Carol opens it: told who it's from, and nothing happens until she accepts.
  await carolPage.goto(`${base}?emulator#invite=${code}`);
  await carolPage.waitForSelector('.modal.dialog >> text=Accept invite?', { timeout: 30000 });
  check(/Ace of Clubs/.test(await carolPage.textContent('.modal.dialog')), 'the invitee sees who the invite is from');
  check(!(await carolPage.evaluate(() => location.hash)).includes('invite'), 'the code is taken out of the address');
  check(await owner(`friends/${alice}`) === null, 'nothing changes before accepting');
  if (shots) await carolPage.locator('.modal.dialog').screenshot({ path: join(shots, 'o7-accept.png') });
  await carolPage.click('.modal.dialog button:text-is("Accept")');
  await carolPage.waitForSelector('.modal.dialog >> text=/now friends|Couldn/', { timeout: 20000 });
  check(/now friends/.test(await carolPage.textContent('.modal.dialog')), `accepting succeeds (${(await carolPage.textContent('.modal.dialog')).slice(0, 120)})`);
  await carolPage.click('.modal.dialog >> text=OK');
  check((await owner(`friends/${alice}/${carol}`)) === true && (await owner(`friends/${carol}/${alice}`)) === true && await owner(`invites/${code}`) === null,
    'accepting makes the friendship both ways and uses up the invite');

  // Alice's page stayed open: her Friends list shows Carol now.
  await page.click('.btn.account');
  await page.click('.modal.dialog >> text=Friends…');
  await page.waitForSelector('.modal.dialog .friend-row >> text=Carol', { timeout: 20000 }).catch(() => {});
  check(await page.locator('.modal.dialog .friend-row >> text=Carol').count() === 1, 'the inviter\'s open page lists the new friend');
  await page.click('.modal.dialog >> text=Close');

  // Alice sees Carol's frontier on the floor's plot, labelled with her nickname.
  // (She also has a machine for a second floor ready, for later.)
  await page.evaluate(([id, cells]) => {
    const sv = JSON.parse(localStorage.getItem('stacked-deck-v1'));
    sv.levels[id] = { cells };
    localStorage.setItem('stacked-deck-v1', JSON.stringify(sv));
  }, [LEVEL2, REF2]);
  // Also give Alice an earlier-sorted friend (Ann) who solved LEVEL but NOT
  // LEVEL2, to verify Carol keeps the exact same colour across every graph.
  await owner('profiles/000-ann', 'PUT', { name: 'Ann' });
  await owner(`friends/000-ann/${alice}`, 'PUT', true);
  await owner(`friends/${alice}/000-ann`, 'PUT', true);
  await owner(`scores/v${RULES_VERSION}/000-ann/${LEVEL}`, 'PUT', { [`${level.par.croupiers + 1}_${level.par.rounds + 2}`]: true });
  await page.goto(`${site}#/level/${LEVEL}`);
  await page.reload();
  await page.waitForSelector('svg.board');
  await until(async () => (await header().catch(() => '')) !== 'Signing in…', 5000);
  await page.click('.sol-btn');
  await page.waitForSelector('.modal.solutions .sc-friend', { timeout: 20000 });
  const carolColourOf = (sel) => page.$$eval(`${sel} .sc-friends`, (gs) => {
    const g = gs.find((el) => el.querySelector('.sc-friend-t')?.textContent === 'Carol');
    return g?.querySelector('.sc-friend')?.getAttribute('stroke') ?? null;
  });
  const carolColour1 = await carolColourOf('.modal.solutions');
  check(!!carolColour1 && /Carol/.test(await page.textContent('.modal.solutions .sc-legend')) &&
    /Ann/.test(await page.textContent('.modal.solutions .sc-legend')),
    'friends\' frontiers are drawn on the plot with their nicknames');
  // Clicking Carol in the legend highlights her frontier on top of Alice's par point.
  await page.click('.modal.solutions .sc-legend .lg-friend-row >> text=Carol');
  check(await page.locator('.modal.solutions .sc-friends.active .sc-friend-t >> text=Carol').count() === 1,
    'clicking a friend in the legend highlights their frontier');
  if (shots) await page.locator('.modal.solutions').screenshot({ path: join(shots, 'o8-friend-plot.png') });
  await page.keyboard.press('Escape');

  // Carol solves the second floor while Alice's session is open (Ann has NOT
  // solved LEVEL2); then Alice clears it too (no reload): her results plot has
  // Carol's new frontier in the exact same colour as on LEVEL.
  const prep2 = await prepareUpload(level2, REF2.slice().reverse());
  await owner(`solutions/${carol}/${LEVEL2}/${prep2.hash}`, 'PUT', { cells: prep2.json, at: Date.now(), rules: RULES_VERSION });
  await until(async () => (await owner(`scores/v${RULES_VERSION}/${carol}/${LEVEL2}`)) !== null);
  await page.evaluate(() => { window.sameSession = true; });
  await page.evaluate((id) => { location.hash = `#/level/${id}`; }, LEVEL2);
  await page.waitForSelector(`svg.board`);
  await page.click('.speeds .sp:last-child');
  await page.waitForSelector('.modal.results', { timeout: 30000 });
  await page.waitForSelector('.modal.results .sc-friend', { timeout: 20000 }).catch(() => {});
  const carolColour2 = await carolColourOf('.modal.results');
  check(await page.evaluate(() => window.sameSession) && (await page.locator('.modal.results .sc-friend-t').textContent().catch(() => '')) === 'Carol',
    'a friend\'s solve since their scores were last read shows on the plot after clearing that floor');
  check(carolColour2 === carolColour1, `a friend keeps the same colour across graphs (${carolColour1} vs ${carolColour2})`);
  await page.keyboard.press('Escape');

  // Back on the floors list (every floor's stats and friends' scores read at
  // once): hovering that floor's card shows its chart, with Carol's frontier
  // (still in the same colour) and the best known scores.
  await page.evaluate(() => { location.hash = '#/'; });
  await page.waitForSelector(`a.tile[data-level="${LEVEL2}"]`);
  const popShows = await until(async () => {
    await page.mouse.move(2, 2);
    await page.hover(`a.tile[data-level="${LEVEL2}"]`);
    await sleep(500);
    const pop = page.locator('.tile-pop:not(.hidden)');
    return (await pop.locator('.sc-friend-t').textContent().catch(() => '')) === 'Carol' &&
      (await carolColourOf('.tile-pop:not(.hidden)')) === carolColour1 &&
      /Best known/i.test(await pop.textContent().catch(() => ''));
  }, 20000);
  check(popShows && await page.evaluate(() => window.sameSession), 'hovering a card on the floors list shows its chart with a friend\'s frontier in their consistent colour and the best known scores');
  if (shots) await page.screenshot({ path: join(shots, 'o9-floors-chart.png') });
  await page.mouse.move(2, 2);
  await owner(`friends/${alice}/000-ann`, 'DELETE');
  await owner(`friends/000-ann/${alice}`, 'DELETE');

  // Carol ends the friendship from her Friends list: gone both ways.
  await carolPage.click('.btn.account');
  await carolPage.click('.modal.dialog >> text=Friends…');
  await carolPage.waitForSelector('.modal.dialog .friend-row >> text=Ace of Clubs', { timeout: 20000 });
  await carolPage.click('.modal.dialog .friend-row >> text=Remove');
  await carolPage.waitForSelector('.modal.dialog >> text=No friends yet', { timeout: 20000 });
  check(await owner(`friends/${alice}`) === null && await owner(`friends/${carol}`) === null, 'removing a friend ends it both ways');
  await carolPage.click('.modal.dialog >> text=Close');

  // ---------- cloud save: edits and deletions reach the other device ----------
  await page.goto(`${site}#/level/${LEVEL}`);
  await page.waitForSelector('svg.board');
  await page.click('text=Clear floor');
  const emptied = await until(async () => (await owner(`saves/${alice}/${LEVEL}/work`))?.cells === '[]', 20000);
  check(!!emptied, 'clearing the floor saves the (empty) working machine to the account');
  await second.reload();
  await until(async () => (await saveOf(second))?.levels?.[LEVEL]?.cells?.length === 0, 20000);
  check((await saveOf(second)).levels[LEVEL].cells.length === 0, 'the other device gets the edit');
  await page.click('.sol-btn');
  await page.waitForSelector('.modal.solutions .sol-del');
  await page.click('.modal.solutions .sol-del');
  const hash = (await saveOf()).levels[LEVEL].deleted?.[0];
  check(!!hash && (await saveOf()).levels[LEVEL].solutions.length === 0, 'deleting a solution remembers its hash');
  await until(async () => (await owner(`saves/${alice}/${LEVEL}/deleted/${hash}`)) === true, 20000);
  const removedFromStats = await until(async () => (await owner(`scores/v${RULES_VERSION}/${alice}/${LEVEL}`)) === null &&
    (await owner(`stats/v${RULES_VERSION}/${LEVEL}`))?.players === 1, 20000);
  check(!!removedFromStats && (await owner(`stats/v${RULES_VERSION}/${LEVEL}`))?.points?.[key] === 1,
    'deleting a solution removes its point from the player\'s frontier and the floor\'s stats');
  await second.reload();
  await until(async () => (await saveOf(second))?.levels?.[LEVEL]?.solutions?.length === 0, 20000);
  const gone = (await saveOf(second)).levels[LEVEL];
  check(gone.solutions.length === 0 && gone.solved && gone.deleted?.includes(hash), 'the other device drops the deleted solution (the floor stays cleared)');
  await page.goto(`${site}#/`);

  // Sign out and clear this browser.
  await page.click('.btn.account');
  await page.click('.modal.dialog >> text=Sign out');
  await page.click('.modal.dialog >> text=Sign out and clear this browser');
  await until(async () => (await header()) === 'Sign in', 10000);
  const cleared = await saveOf();
  check(Object.keys(cleared.levels).length === 0 && !cleared.account, 'signing out can clear this browser\'s progress');

  // ---------- a phone with a backlog to upload ----------
  // Dave signs in on a phone with several floors cleared. While they upload
  // (one a second), the floors list stays where he scrolled it.
  const phone = await device({ width: 390, height: 844 });
  const backlog = LEVELS.slice(0, 5);
  const cellsOf = await Promise.all(backlog.map((l) => refOf(l.id)));
  await phone.goto(base);
  await phone.evaluate(([ids, cells, rules]) => localStorage.setItem('stacked-deck-v1', JSON.stringify({ levels: Object.fromEntries(ids.map((id, i) => [id, {
    cells: cells[i], solved: true, best: { croupiers: 99, rounds: 999 },
    solutions: [{ cells: cells[i], croupiers: 99, rounds: 999, at: 1700000000000, rules }],
  }])) })), [backlog.map((l) => l.id), cellsOf, RULES_VERSION]);
  await phone.goto(`${site}#/`);
  await signInAs(phone, 'dave-sub', 'dave@example.com');
  await phone.waitForSelector('.modal.dialog .dlg-input', { timeout: 20000 });
  await phone.fill('.dlg-input', 'Dave');
  await phone.keyboard.press('Enter');
  const dave = await until(async () => (await saveOf(phone)).account?.uid);
  await phone.evaluate(() => window.scrollTo(0, 600));
  const scrolled = await phone.evaluate(() => window.scrollY);
  await until(async () => Object.keys((await owner(`solutions/${dave}`)) ?? {}).length === backlog.length, 30000);
  await sleep(1500);
  const after = await phone.evaluate(() => window.scrollY);
  check(scrolled > 0 && after === scrolled, `the floors list keeps its scroll while a backlog uploads (${scrolled} → ${after})`);

  // The database stops answering (reads never do): signing in on a reload
  // still finishes, showing the account as offline; once it answers again,
  // "Try again" reads the nickname that was missed.
  const flaky = await device();
  await flaky.goto(`${site}#/`);
  await signInAs(flaky, 'erin-sub', 'erin@example.com');
  await flaky.waitForSelector('.modal.dialog .dlg-input', { timeout: 20000 });
  await flaky.fill('.dlg-input', 'Erin');
  await flaky.keyboard.press('Enter');
  await until(async () => (await header(flaky)) === '☺ Erin', 20000);
  await flaky.evaluate(() => sessionStorage.setItem('stacked-deck-test-stall', '1'));
  await flaky.reload();
  const offline = await until(async () => ((await header(flaky).catch(() => '')) === '⚠ Offline'), 20000);
  check(!!offline, 'signing in finishes when the database doesn\'t answer, showing the account as offline');
  await flaky.click('.btn.account');
  check(await flaky.locator('.modal.dialog .offline-note').count() === 1, 'the account menu says the server isn\'t answering');
  await flaky.evaluate(() => sessionStorage.removeItem('stacked-deck-test-stall'));
  await flaky.click('.modal.dialog button:has-text("Try again")');
  const back = await until(async () => (await header(flaky)) === '☺ Erin' && !(await flaky.$('.modal.dialog')), 20000);
  check(!!back, 'once the database answers, trying again shows the account (and its nickname) again');

  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`);
  check(outside.length === 0, `nothing outside this machine was contacted${outside.length ? ': ' + outside.slice(0, 3).join(' ') : ''}`);
} finally {
  await browser.close();
  server.kill();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
