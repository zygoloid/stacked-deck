// The level editor: palette, board, inspector, simulation and test runs.
import {
  runTest, expectedPayouts, payoutHand, payoutDesk, MAX_FLOOR_CARDS, DIRS,
} from '../engine.js';
import { h, s, handEl, cardEl, fmtCards, uiScale, arrowEl, handLetters, sealedMessagesOf } from './dom.js';
import { listField } from './listfield.js';
import { stepper } from './stepper.js';
import { formatList, SIDE_TEXT } from './listtext.js';
import { Board, R, center, axialRound } from './board.js';
import { portrait, token } from './faces.js';
import { play as playSound, playRound, soundButton } from './sound.js';
import {
  CROUPIERS, PORT_STYLE, SIDE_NAMES, infoFor, newCell, portsOf, getPort, setPort, isRequired, sampleCell,
  paletteTools, riffleFns, rotateCell, rotateAt, mirrorCell, mirrorAt, flipCell, flipAt,
} from './croupiers.js';
import { floorBadge } from './floors.js';
import { BONUS, isAdvent } from './catalog.js';
import {
  hexKey, sanitizeCells, toSpec, countCroupiers, levelSave, warRules, specialCardsFor,
  unlockIds, solutionsOf, recordSolution, deleteSolution, findSolution,
  SAFE_COMBO, isBarMovable, unlockFloorSafe,
} from './model.js';
import { checkDeals, CHECK_DEALS, totalRounds, withMovers, isMover, desksMove, homeOf, moverFloor, addDir } from '../score.js';
import { serializeClipboardCells, parseClipboardCells, pasteNotice } from './clipboard.js';
import { signInDialog, dialogOpen } from './account.js';
import { Sim, DESK_NAMES, placesText } from './sim.js';
import { devMode, devPanel, parMachine, measureTest, channelBadge } from './dev.js';
import { perfMeter } from './perf.js';
import { scatterPlot, solutionList, scoreText, parMark } from './scatter.js';
import { createCoach } from './coach.js';

// The room (style.css, .room-*). It is the same back room all along (docs/story.md,
// "The room"): its carpet dusty when it opens, cleaner once there are takings,
// and as it once was from chapter 3 on. A level played elsewhere says so (`room`).
const roomOf = (level) => level.room ?? (isAdvent(level) ? 'winter' : { 1: 'dusty', 2: 'swept' }[level.chapter] ?? 'house');

// The instructions say "click" where there is a mouse, "tap" on a touch-only screen.
const hasMouse = () => !!window.matchMedia?.('(any-pointer: fine)').matches;
const tap = () => (hasMouse() ? 'click' : 'tap');
const Tap = () => (hasMouse() ? 'Click' : 'Tap');
const SIDE_KEYS = { d: 0, c: 1, z: 2, a: 3, q: 4, e: 5 };
const SPEEDS = [
  { label: '1×', rate: 2 }, { label: '4×', rate: 8 }, { label: '16×', rate: 30 },
  { label: '64×', rate: 120 }, { label: 'Max', rate: Infinity },
];

export function openEditor(root, ctx, level) {
  const { save } = ctx;
  const ls = levelSave(save, level.id);
  const tools = paletteTools(level);
  // The working machine. On a floor whose player and desk can be moved, it
  // holds them too, wherever they are (src/score.js: withMovers), so they
  // are picked up and dragged like croupiers; `machine()` is the machine as
  // saved and scored (with only those moved).
  const working = (list) => withMovers(level, sanitizeCells(level, list));
  let cells = working(ls.cells ?? (ls.solved || ls.solutions?.length ? [] : level.startCells));
  let selected = null;            // hex key of the selected player cell
  let lastSelected = null;        // hex key of the most recently selected cell
  let selectedProp = null;        // 'bar' | 'safe' | null on Opening Night
  let activePort = null;
  let tool = null;                // palette tool
  const toolCells = new Map();    // palette tool -> the cell it places (params set before placing)
  let hover = null;
  let drag = null;                // { kind: 'move'|'new'|'pan'|'pinch'|'bar', key|tool, x0, y0, active, over, overPalette, id }
  const pointers = new Map();     // pointers down on the board: id -> [x, y] (two pinch-zoom)
  let peekAt = null;              // { x, y, tap } where a stack or cut-short label is being looked at
  let anim = null, animRaf = 0;   // cards moving after a step: { from, start, dur, back }
  let watching = false;           // play mode: the palette and inspector are hidden, nothing is selected
  let pick = null;                // { at, side } the empty hex the croupier picker is open for
  let lift = null;                // a group picked up to move or turn: { items: [{ src, cell }] } (src: the croupier it was lifted from, null for a copy)
  let lastSide = 0;
  const undo = [], redo = [];
  let sim = null, testIndex = 0, playing = false, speed = 1, raf = 0, lastT = 0, acc = 0;
  let runResults = null;          // results of checking every test
  let checks = null;              // this machine's check deals, once a run reaches them
  let running = false;            // every test is being checked
  // A shoe's deck and a Deal's list are edited in a list field
  // (src/ui/listfield.js), which keeps the list as text. The text a player
  // made is kept here, by hex (or `tool:shoe` for the palette's shoe), while
  // it still reads as the croupier's list (`list`, as JSON: its groups and
  // runs are the player's); otherwise the list is shown in its shortest text.
  const listTexts = new Map();    // key -> { kind, text, list }
  let listUi = null;              // the inspector's list field: { key, field }
  let listKeep = null;            // what it showed when the inspector was last redrawn: { key, ...field.state() }
  let listMode = 'cards';         // its view: cards or text

  const cellAt = (key) => cells.find((c) => hexKey(c.at) === key);
  const machine = () => sanitizeCells(level, cells);
  const selCell = () => (selected ? cellAt(selected) : null);

  // ---------- Opening Night's mahogany bar and floor safe ----------
  const hasBarSafe = !!level.barSafe;
  const barMovable = hasBarSafe && isBarMovable(save);
  // Strictly the 9 interior hexes of Opening Night (its 7 floor hexes plus [0, 0] and [1, 0]):
  // never out of bounds and never on a bolted player or chip desk.
  const barRoomKeys = new Set(hasBarSafe ? [...level.floor.map(hexKey), '0,0', '1,0'] : []);
  const barHexes = (at = barAt, dir = barDir) => [at, addDir(at, dir)];
  const canBarStand = (at, dir = barDir) => hasBarSafe && Array.isArray(at) && at.length === 2
    && (dir === 0 || dir === 1 || dir === 2)
    && barHexes(at, dir).every((h) => barRoomKeys.has(hexKey(h)));
  let barDir = hasBarSafe && barMovable && (ls.barDir === 1 || ls.barDir === 2) ? ls.barDir : 0;
  let barAt = hasBarSafe && barMovable && canBarStand(ls.barAt, barDir)
    && !barHexes(ls.barAt, barDir).some((h) => cells.some((c) => hexKey(c.at) === hexKey(h)))
    ? [...ls.barAt] : [0, 0];
  if (barAt[0] === 0 && barAt[1] === 0 && !canBarStand(barAt, barDir)) barDir = 0;
  let safeAngle = 0;
  let safeTurns = '';
  let safeOpen = false;
  let safeOpenTimer = 0;
  const barCovers = (at) => hasBarSafe && barHexes().some((h) => hexKey(h) === hexKey(at));
  const safeCovered = () => barCovers([0, 0]);
  const saveBarState = () => {
    if (!hasBarSafe || !barMovable) return;
    if (barAt[0] === 0 && barAt[1] === 0 && barDir === 0) {
      delete ls.barAt;
      delete ls.barDir;
    } else {
      ls.barAt = [...barAt];
      if (barDir) ls.barDir = barDir; else delete ls.barDir;
    }
  };
  function moveBar(nextAt, nextDir = barDir) {
    if (!hasBarSafe || !barMovable || !canBarStand(nextAt, nextDir)) return;
    if (nextAt[0] === barAt[0] && nextAt[1] === barAt[1] && nextDir === barDir) return;
    commit(() => {
      barAt = [...nextAt];
      barDir = nextDir;
      cells = cells.filter((c) => !barCovers(c.at));
      saveBarState();
      selected = null;
      activePort = null;
      selectedProp = 'bar';
    });
  }
  function rotateBar(delta) {
    if (!hasBarSafe || !barMovable) return;
    const nextDir = (barDir + (delta > 0 ? 1 : 2)) % 3;
    const [x0, y0] = center(barAt), [x1, y1] = center(addDir(barAt, barDir));
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const curSet = new Set(barHexes().map(hexKey));
    let best = null, bestScore = [Infinity, Infinity];
    for (const k of barRoomKeys) {
      const cand = k.split(',').map(Number);
      if (!canBarStand(cand, nextDir)) continue;
      const hs = barHexes(cand, nextDir);
      const shared = hs.some((h) => curSet.has(hexKey(h))) ? 0 : 1;
      const [cx0, cy0] = center(hs[0]), [cx1, cy1] = center(hs[1]);
      const d = ((cx0 + cx1) / 2 - mx) ** 2 + ((cy0 + cy1) / 2 - my) ** 2;
      if (shared < bestScore[0] || (shared === bestScore[0] && d < bestScore[1] - 1e-6)) {
        best = cand;
        bestScore = [shared, d];
      }
    }
    if (best) moveBar(best, nextDir);
  }
  function turnSafe(dir) {
    if (!hasBarSafe || safeCovered() || running || safeOpen) return;
    safeAngle += dir === 'R' ? 60 : -60;
    safeTurns = (safeTurns + dir).slice(-32);
    playSound('dial'); // (every turn alike: it gives nothing away)
    if (safeTurns.endsWith(SAFE_COMBO)) {
      safeOpen = true;
      unlockFloorSafe(save);
      ctx.persist();
      ctx.cloud?.epilogueUnlocked?.();
      playSound('bolts', { after: 0.08 });
      clearTimeout(safeOpenTimer);
      safeOpenTimer = setTimeout(() => { safeOpenTimer = 0; ctx.go('#/epilogue'); }, 750);
    }
    renderBoard();
    renderInspector();
  }

  // ---------- DOM skeleton ----------
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'board');
  const board = new Board(svg, level, { room: true });
  const elCount = h('span', { class: 'stat-v' });
  const palette = h('section', { class: 'panel palette' });
  const inspector = h('section', { class: 'panel inspector' });
  const testsPanel = h('section', { class: 'panel tests' });
  const side = h('aside', { class: 'side' }, palette, inspector, testsPanel);
  const transport = h('div', { class: 'transport' });
  const toast = h('div', { class: 'toast hidden' });
  const modal = h('div', { class: 'modal-host' });
  const specials = specialCardsFor(ctx.save, level);
  const solBtn = h('button', { class: 'btn ghost sol-btn hidden', onclick: () => openSolutions(), title: 'Your saved solutions for this floor' });
  const peek = h('div', { class: 'peek hidden' });
  const radial = h('div', { class: 'radial hidden', role: 'menu' });
  const picker = h('div', { class: 'picker hidden', role: 'menu' });
  const boxSel = h('div', { class: 'box-select hidden' });
  const liftBar = h('div', { class: 'lift-bar hidden' });
  // The same, for one selected croupier: turn and mirror it.
  const selBar = h('div', { class: 'sel-bar hidden' });
  // Undo and redo sit on the floor, so they stay in reach whatever is
  // selected (undo restores the selection, which on a phone hides the palette).
  const keepFocus = (e) => e.preventDefault();
  const undoBtn = h('button', { title: 'Undo (Ctrl+Z)', 'aria-label': 'Undo', onmousedown: keepFocus, onclick: () => undoStep() }, '↶');
  const redoBtn = h('button', { title: 'Redo (Ctrl+Shift+Z)', 'aria-label': 'Redo', onmousedown: keepFocus, onclick: () => redoStep() }, '↷');

  // The tutorial (first floors only; src/ui/coach.js), in a strip above the board.
  const coach = createCoach(level, { tapWord: tap, root: () => editorEl, changed: () => renderAll() });
  let clearedHere = false; // the floor was cleared since the editor opened
  let bestClearedHere = Infinity;
  let fails = 0;           // runs that failed since then (a watched test, or the check of them all)
  const coachState = () => ({ cells, round: sim?.round ?? 0, cleared: clearedHere, clearedCroupiers: bestClearedHere, fails });

  const par = level.par;
  // `expected` levels list the exact payouts (which may repeat, regroup or
  // reorder cards); `pays` levels pay out some of the input hands.
  const listed = typeof level.expected === 'function';
  // Dev mode's frame meter (src/ui/perf.js), under the transport.
  const perf = devMode() ? perfMeter({ redraw: () => renderBoard() }) : null;
  const editorEl = h('div', { class: 'editor' },
    h('header', { class: 'topbar' },
      h('button', {
        class: 'btn ghost', onclick: () => ctx.go(isAdvent(level) ? '#/advent' : '#/'),
        title: isAdvent(level) ? 'Advent calendar' : 'Level select',
      }, isAdvent(level) ? '← Calendar' : '← Floors'),
      h('div', { class: 'title' },
        floorBadge(level, 'lvl-no'),
        h('span', { class: 'lvl-title' }, level.title),
        channelBadge()),
      h('div', { class: 'brief', title: 'The goal for this floor' }, level.brief ?? ''),
      h('div', { class: 'stats' },
        h('span', { class: 'stat', title: 'Croupiers placed' }, h('span', { class: 'stat-k' }, 'Croupiers'), elCount),
        par ? h('span', { class: 'stat par', title: 'Par from the reference solution' }, h('span', { class: 'stat-k' }, 'Par'),
          h('span', { class: 'stat-v' }, `${par.croupiers ?? '–'} / ${par.rounds ?? '–'}`)) : null),
      solBtn,
      h('button', { class: 'btn ghost', onclick: () => ctx.go(`#/level/${level.id}/story`), title: 'Read the story again' }, 'Story'),
      h('button', { class: 'btn ghost', onclick: () => ctx.help(), title: 'Help (?)' }, '? Help'),
      soundButton()),
    h('main', { class: 'stage' }, coach.el, h('div', { class: `board-wrap room-${roomOf(level)}` }, svg, toast, peek, radial, picker, boxSel, liftBar, selBar,
      h('div', { class: 'history' }, undoBtn, redoBtn),
      h('div', { class: 'zoom' },
        h('button', { title: 'Zoom in (+)', 'aria-label': 'Zoom in', onmousedown: keepFocus, onclick: () => zoomCenter(1 / 1.25) }, '+'),
        h('button', { title: 'Zoom out (-)', 'aria-label': 'Zoom out', onmousedown: keepFocus, onclick: () => zoomCenter(1.25) }, '−'),
        h('button', { title: 'Fit the floor (0)', 'aria-label': 'Fit the floor', onmousedown: keepFocus, onclick: () => board.fit() }, '⤢'))), transport, perf?.el),
    // The palette sits right above the inspector it switches (beside the
    // board on a wide screen, under it on a phone); in play mode both are
    // hidden, leaving the tests.
    side,
    modal,
    coach.layer);
  root.replaceChildren(editorEl);
  const unwatchSize = board.watchSize();
  perf?.attach(editorEl);

  // ---------- editing ----------
  // Undo and redo restore the selection and its active port too, so undoing
  // a port's side goes back to that port.
  const editState = () => ({
    cells: JSON.stringify(cells), selected, selectedProp, activePort,
    barAt: [...barAt], barDir, texts: JSON.stringify([...listTexts]),
  });
  // keepInspector: the change came from the inspector's list field, which
  // shows it already (and redrawing the panel would take the field out from
  // under the typing).
  function commit(fn, { keepInspector = false } = {}) {
    if (running) return;
    undo.push(editState());
    if (undo.length > 200) undo.shift();
    redo.length = 0;
    fn();
    if (!keepInspector) editSound(undo[undo.length - 1]);
    changed({ keepInspector });
  }
  // What an edit sounds like: from how the floor differs from `was` (editState).
  function editSound(was) {
    if (`${was.barAt}|${was.barDir}` !== `${barAt}|${barDir}`) { playSound('scrape'); return; }
    if (was.cells === JSON.stringify(cells)) return;
    const old = JSON.parse(was.cells), places = (cs) => cs.map((c) => hexKey(c.at)).sort().join(' ');
    playSound(cells.length > old.length ? 'place' : cells.length < old.length ? 'remove' : places(cells) !== places(old) ? 'place' : 'tick');
  }
  // What the list field was showing (a caret, a selection, an unfinished
  // entry, text being edited) goes when the selection changes.
  function dropDrafts() {
    listKeep = null;
  }
  // With a group up, undo first puts it down where it is (so undo takes back
  // the move, and redo brings it back).
  function undoStep() {
    if (running) return;
    placeLift();
    if (undo.length) { redo.push(editState()); restoreCells(undo.pop()); }
  }
  function redoStep() {
    if (running) return;
    placeLift();
    if (redo.length) { undo.push(editState()); restoreCells(redo.pop()); }
  }
  function changed({ keepInspector = false } = {}) {
    if (!radialKeep) closeRadial();
    devMeasured = null;
    ls.cells = machine();
    ctx.persist();
    ctx.cloud?.levelChanged(level.id, { work: true });
    leavePlay();
    resetSim();
    runResults = null;
    checks = null;
    if (testIndex >= level.tests.length) testIndex = 0;
    renderAll({ keepInspector });
  }
  function restoreCells(st) {
    lift = null;
    closePicker();
    const was = editState();
    cells = JSON.parse(st.cells);
    if (hasBarSafe && Array.isArray(st.barAt)) {
      barAt = [...st.barAt];
      barDir = st.barDir ?? 0;
      saveBarState();
    }
    selected = st.selected && cellAt(st.selected) ? st.selected : null;
    if (selected) { lastSelected = selected; selectedProp = null; }
    else {
      if (lastSelected && !cellAt(lastSelected)) lastSelected = null;
      selectedProp = st.selectedProp ?? null;
    }
    activePort = selected ? st.activePort : null;
    listTexts.clear();
    for (const [k, t] of JSON.parse(st.texts ?? '[]')) listTexts.set(k, t);
    editSound(was);
    changed();
  }

  // The cell a palette tool places: its params (n, War's rule, Riffle's
  // shuffle, a shoe's deck) can be set in the inspector before placing.
  function toolCell(name) {
    if (!toolCells.has(name)) {
      const c = sampleCell(name);
      if (c.fn === 'war') c.rule = warRules(level)[0];
      if (name === 'riffle') c.fn = riffleFns(level)[0] ?? 'outshuffle';
      if (c.kind === 'shoe') c.deck = ['AS'];
      toolCells.set(name, c);
    }
    return toolCells.get(name);
  }
  // What a palette entry looks like: the tool's settings once picked; until
  // then War shows its rule when the level allows only one, plain "WAR" when
  // the player can choose (and Riffle plain "RIFF" until picked).
  function paletteSample(name) {
    if (toolCells.has(name)) return toolCells.get(name);
    const cell = sampleCell(name);
    const rules = warRules(level);
    if (name === 'war') cell.rule = rules.length === 1 ? rules[0] : undefined;
    if (name === 'riffle') {
      const fns = riffleFns(level);
      cell.fn = fns.length === 1 ? fns[0] : 'riffle';
    }
    return cell;
  }
  // Default dealer side for a War placed at `at`:
  // - Avoid occupied neighbours with no incoming arrow unless every option is one.
  // - With one incoming arrow, point near it (not at it).
  // - With several incoming arrows, point at one of them, avoiding the
  //   previously-selected cell.
  // - Break ties as near to opposite `lastSide` as possible.
  function warDealerSide(at) {
    const key = hexKey(at), oppLast = (lastSide + 3) % 6;
    const all = [...cells, ...(desksMove(level) ? [] : level.fixed)].filter((x) => hexKey(x.at) !== key);
    const byKey = new Map(all.map((x) => [hexKey(x.at), x]));
    const pointsAt = (x, side) => {
      if (x.kind === 'source' || x.kind === 'shoe') return x.out === side;
      if (x.kind !== 'croupier' || !x.out) return false;
      return x.fn === 'deal' ? !!x.out.to?.includes(side) : Object.values(x.out).includes(side);
    };
    const dist = (a, b) => Math.min((a - b + 6) % 6, (b - a + 6) % 6);
    const sides = [0, 1, 2, 3, 4, 5].map((d) => {
      const nb = hexKey([at[0] + DIRS[d][0], at[1] + DIRS[d][1]]), occ = byKey.get(nb);
      return { d, nb, occ: !!occ, inc: !!occ && pointsAt(occ, (d + 3) % 6) };
    });
    const inc = sides.filter((s) => s.inc);
    const nonIncOcc = (s) => (s.occ && !s.inc ? 1 : 0);
    const score = (s) => {
      if (inc.length >= 2) return [s.inc ? 0 : 1, s.nb === lastSelected ? 1 : 0, nonIncOcc(s), dist(s.d, oppLast), (s.d - oppLast + 6) % 6];
      if (inc.length === 1) return [s.d === inc[0].d ? 1 : 0, nonIncOcc(s), dist(s.d, inc[0].d), dist(s.d, oppLast), (s.d - oppLast + 6) % 6];
      return [nonIncOcc(s), dist(s.d, oppLast), (s.d - oppLast + 6) % 6];
    };
    return sides.sort((a, b) => {
      const sa = score(a), sb = score(b);
      for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sa[i] - sb[i];
      return 0;
    })[0].d;
  }
  // Place a croupier. Placed by an edge (`side`: tapped or dropped near one,
  // or the hovered edge), its first port (or, for War, its dealer side)
  // points there.
  // Placed on another croupier (dragged from the palette), it takes that
  // one's place, as a croupier moved there does.
  function place(toolName, at, side) {
    placeLift();
    if (!board.canDrop(null, at, cells) || barCovers(at)) return;
    const under = cellAt(hexKey(at));
    commit(() => {
      if (under) cells = cells.filter((x) => x !== under);
      const { c, active, initial } = placing(toolName, at, side);
      if (side !== undefined && initial && initial !== 'to' && initial !== 'dealer') lastSide = side;
      cells.push(c);
      // Placing one is the usual end of it: the new croupier is selected,
      // ready to point its ports, and the palette tool is put down.
      tool = null;
      selectedProp = null;
      selected = lastSelected = hexKey(at);
      activePort = active;
    });
  }
  // The croupier `place` would put down, and the port it would make active.
  function placing(toolName, at, side) {
    const c = newCell(toolName, at, lastSide);
    if (toolName === 'war') c.dealer = warDealerSide(at);
    const t = toolCell(toolName);
    if (toolName === 'riffle') c.fn = t.fn;
    for (const k of ['n', 'rule', 'once']) if (t[k] !== undefined) c[k] = t[k];
    if (t.deck) c.deck = [...t.deck];
    const ports = portsOf(c);
    const initial = toolName === 'war' ? 'dealer' : (ports[0] ?? null);
    let active = ports[0] ?? null;
    if (side !== undefined && initial) {
      setPort(c, initial, side);
      if (initial !== 'to' && initial === ports[0]) active = ports[1 % ports.length];
    }
    return { c, active, initial };
  }
  // Pick a palette tool (or none). Picking one shows its settings, so it
  // deselects the selected croupier.
  function setTool(name) {
    if (name) { leavePlay(); placeLift(); closePicker(); }
    tool = name;
    if (name) { selected = null; selectedProp = null; activePort = null; dropDrafts(); }
    renderPalette(); renderBoard(); renderInspector();
  }
  // Drop the palette tool and the selection (tapping the bare floor).
  function dropSelection() {
    if (!tool && !selected && !selectedProp) return;
    tool = null;
    selectedProp = null;
    select(null);
    renderPalette();
  }
  // Moved onto another croupier, it takes that one's place (as a group
  // put down does).
  // A player or desk goes only where nothing else is.
  function move(key, at) {
    const c = cellAt(key);
    if (!c || hexKey(at) === key || !board.canDrop(c, at, cells) || barCovers(at)) return;
    const under = isMover(c) ? null : cellAt(hexKey(at));
    commit(() => {
      if (under) cells = cells.filter((x) => x !== under);
      c.at = [...at];
      selectedProp = null;
      selected = lastSelected = hexKey(at);
    });
  }
  // (A player or desk can't be removed, only moved.)
  function remove(key) {
    if (!cellAt(key) || isMover(cellAt(key))) return;
    commit(() => {
      cells = cells.filter((c) => hexKey(c.at) !== key);
      if (selected === key) selected = null;
      if (lastSelected === key) lastSelected = null;
    });
  }
  // Selecting a croupier starts at its first port.
  function select(key) {
    if (key) { placeLift(); selectedProp = null; }
    if (selected !== key) {
      closeRadial();
      selected = key;
      if (key) lastSelected = key;
      dropDrafts();
      const c = selCell();
      activePort = c ? portsOf(c)[0] ?? null : null;
    }
    renderBoard(); renderInspector();
  }
  function selectProp(prop) {
    if (prop) { leavePlay(); placeLift(); closePicker(); closeRadial(); tool = null; }
    selected = null;
    activePort = null;
    dropDrafts();
    selectedProp = prop;
    renderPalette(); renderBoard(); renderInspector();
  }
  // Point a port of the selected cell at a side (undefined: the floor, which
  // required ports don't have), then move on to the next port, so pressing
  // directions one after another points the ports in order. Deal's list
  // takes one side per press. With advance false the active port stays.
  function assign(side, port = activePort, { advance = true } = {}) {
    const c = selCell();
    if (!c || !port) return;
    if (port === 'to') {
      // Through the list field, as a tap on its pad (NE twice makes NEx2).
      if (listUi?.key === hexKey(c.at)) listUi.field.tap(SIDE_TEXT[side]);
      else commit(() => setPort(c, 'to', side));
      return;
    }
    if (side === undefined && isRequired(c, port)) return;
    const ports = portsOf(c);
    const next = advance ? ports[(ports.indexOf(port) + 1) % ports.length] : activePort;
    if (getPort(c, port) === side) { activePort = next; renderBoard(); renderInspector(); return; }
    commit(() => {
      setPort(c, port, side);
      if (side !== undefined && ports[0] === port) lastSide = side;
      activePort = next;
    });
  }

  // ---------- simulation ----------
  // The published tests, then (once a run has reached them) the machine's
  // check deals: random deals made from the machine itself (src/score.js).
  const allTests = () => (checks ? [...level.tests, ...checks] : level.tests);
  const isCheck = (i) => i >= level.tests.length;
  const testName = (i) => (isCheck(i) ? `Check deal ${i - level.tests.length + 1}` : `Test ${i + 1}`);
  const CHECK_NOTE = 'Check deals are extra random deals: a machine has to follow the floor\'s rule, not just pass the tests.';
  function makeSim() {
    try {
      sim = new Sim(toSpec(level, cells), allTests()[testIndex], level);
    } catch (e) {
      sim = null;
      showToast(`Can't run this floor: ${e.message}`, 'bad');
    }
    return sim;
  }
  function resetSim() {
    stop();
    sim = null;
    anim = null;
    hideToast();
  }
  // How long cards take to move after a step (s): at the slower speeds and
  // when stepping by hand; not at all when that would be too quick to see,
  // or when the player prefers less motion.
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  function animDuration(rate) {
    if (reducedMotion?.matches) return 0;
    const d = Math.min(0.4, 0.8 / rate);
    return d >= 0.06 ? d : 0;
  }
  // Animate the cards from where they were drawn before the step just taken
  // (or undone: `back` is what Sim.back returned).
  function startAnim(from, dur, back) {
    anim = dur && from ? { from, start: performance.now(), dur: dur * 1000, back } : null;
    animate();
  }
  // While playing, tick() draws the frames; otherwise this does.
  function animate() {
    cancelAnimationFrame(animRaf);
    const frame = () => { if (anim && !playing) { renderBoard({ runOnly: true }); if (anim) animRaf = requestAnimationFrame(frame); } };
    if (anim && !playing) animRaf = requestAnimationFrame(frame);
  }
  // Play mode: watching a test. Playing, stepping or stepping back enters it,
  // dropping the palette tool and the selection and hiding the palette and
  // the inspector, so the tests panel has the room. A croupier can be
  // selected and looked at without leaving it (its panel shows, the play
  // controls stay); editing, picking one to place, resetting or the Edit
  // button leave it (and pause), keeping the run where it is.
  function enterPlay() {
    if (watching) return;
    placeLift();
    watching = true;
    tool = null; selected = null; selectedProp = null; activePort = null; dropDrafts();
    closePicker();
    side.classList.add('watching');
    editorEl.classList.add('watching');
    renderPalette(); renderInspector(); renderBoard(); renderTests(); renderTransport();
  }
  function leavePlay() {
    if (!watching) return;
    watching = false;
    side.classList.remove('watching');
    editorEl.classList.remove('watching');
    stop();
    renderTests();
  }
  function stepOnce() {
    if (running) return;
    enterPlay();
    if (!sim && !makeSim()) return;
    if (sim.finished) { stop(); return; }
    const t0 = perf?.begin(), r0 = sim.round;
    const from = board.positions, paid0 = sim.floor.paid.length;
    sim.step();
    startAnim(from, animDuration(2));
    const secs = (anim?.dur ?? 0) / 1000;
    afterStep();
    roundSound(from, paid0, secs);
    perf?.end(t0, `${r0}→${sim.round}`, anim?.dur ?? 0);
  }
  // The round just drawn: its cards had been at `from`, with `paid0` hands paid.
  function roundSound(from, paid0, secs) {
    playRound({
      moved: board.moved(from), acts: secs ? board.acts() : [], secs, dropped: sim.floor.justDropped.length,
      paid: sim.paidWrong ? 0 : sim.floor.paid.length - paid0,
    });
  }
  function afterStep() {
    if (sim.finished) {
      stop();
      reportStatus();
    }
    renderBoard(); renderTests(); renderTransport();
    if (coach.update(coachState())) renderBoard();
    // Once the watched test passes, check every test; that's how a floor is cleared.
    if (sim.finished && sim.status.kind === 'passed') checkAll();
  }
  function back() {
    if (!sim || running) return;
    enterPlay();
    if (!sim) return; // putting a picked-up group down resets the run
    stop();
    const t0 = perf?.begin(), r0 = sim.round;
    const from = board.positions;
    const undone = sim.back();
    if (undone) startAnim(from, animDuration(2), undone);
    hideToast();
    renderBoard(); renderTests(); renderTransport();
    if (undone) playRound({ moved: board.moved(from), secs: (anim?.dur ?? 0) / 1000, back: true });
    if (undone) perf?.end(t0, `${r0}→${sim.round}`, anim?.dur ?? 0);
  }
  function play() {
    if (running) return;
    enterPlay();
    if (!sim && !makeSim()) return;
    if (sim.finished) { sim.reset(); hideToast(); }
    playing = true;
    lastT = performance.now();
    acc = 1; // take the first step right away
    raf = requestAnimationFrame(tick);
    renderTransport();
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(raf);
    animate();
    renderTransport();
  }
  function tick(t) {
    if (!playing || !sim) return;
    const rate = SPEEDS[speed].rate;
    const dt = Math.min(0.25, (t - lastT) / 1000);
    lastT = t;
    const t0 = perf?.begin();
    const from = board.positions;
    const r0 = sim.round, paid0 = sim.floor.paid.length;
    if (rate === Infinity) {
      const t0 = performance.now();
      while (!sim.finished && performance.now() - t0 < 14) sim.step();
    } else {
      acc += dt * rate;
      while (acc >= 1 && !sim.finished) { sim.step(); acc -= 1; }
    }
    const stepped = sim.round !== r0;
    if (stepped) startAnim(sim.round - r0 === 1 ? from : null, animDuration(rate));
    const secs = (anim?.dur ?? 0) / 1000;
    if (sim.finished) { afterStep(); roundSound(from, paid0, stepped ? secs : 0); return; }
    // Redraw the board for a step or while cards move (only what the run
    // changes); the panels only for a step.
    if (stepped || anim) renderBoard({ runOnly: true });
    if (stepped) { renderTests(); renderTransport(); roundSound(from, paid0, secs); }
    if (stepped) perf?.end(t0, `${r0}→${sim.round}`, anim?.dur ?? 0);
    raf = requestAnimationFrame(tick);
  }
  function setTest(i) {
    if (running) return;
    testIndex = i;
    resetSim();
    renderAll();
  }
  function reportStatus() {
    const st = sim.status;
    if (st.kind === 'passed') { playSound('pass', { after: 0.3 }); showToast(`${testName(testIndex)} passed in ${st.rounds} rounds.`, 'good'); }
    else { fails++; showToast(failureText(), 'bad'); }
  }
  function failureText() {
    const st = sim.status;
    if (st.kind === 'wrong') return `Wrong payout in round ${sim.round}: ${st.msg} Step back (,) to see how it got there.`;
    return st.msg;
  }

  async function checkAll() {
    if (running) return;
    const watched = testIndex;
    const checked = machine(); // the machine being checked
    const results = [];
    running = true;
    runResults = results;
    renderAll();
    try {
      let spec;
      try { spec = toSpec(level, cells); } catch (e) { showToast(e.message, 'bad'); return; }
      // Yield to the page (to redraw the tests' chips, and stay responsive)
      // only after about a frame's work: yielding after every test spends more
      // time redrawing the floor than running the tests.
      let since = 0;
      const runAll = async (tests) => {
        for (const t of tests) {
          if (performance.now() - since > 12) {
            renderTests();
            await new Promise((r) => setTimeout(r, 0));
            if (!editorEl.isConnected || runResults !== results) return false;
            since = performance.now();
          }
          let res;
          try { res = runTest(spec, t, level); } catch (e) { res = { ok: false, error: e.message, rounds: 0, wrong: [], missing: [] }; }
          results.push(res);
        }
        renderTests();
        return true;
      };
      // The published tests, then (if they all pass) the check deals. They
      // depend only on the machine, so any shown already stay valid (editing the
      // machine clears them).
      if (!(await runAll(level.tests))) return;
      if (results.every((r) => r.ok)) {
        const dealt = await checkDeals(level, checked);
        if (!editorEl.isConnected || runResults !== results) return;
        checks = dealt;
        if (!(await runAll(checks))) return;
      }
      running = false;
      const ok = results.every((r) => r.ok);
      if (ok) {
        const croupiers = countCroupiers(checked);
        // Scores come from the published tests only.
        const rounds = totalRounds(results.slice(0, level.tests.length));
        solutionsOf(ls);
        const prev = ls.best ? { ...ls.best } : undefined;
        const wasSolved = !!ls.solved;
        const { index: found, isNew } = recordSolution(ls, checked, { croupiers, rounds }, level);
        ls.last = { croupiers, rounds };
        clearedHere = true;
        bestClearedHere = Math.min(bestClearedHere, croupiers);
        ctx.persist();
        ctx.cloud?.levelChanged(level.id, { solved: true });
        ctx.cloud?.queueUploads();
        renderAll();
        celebrate(() => showResults({ croupiers, rounds, prev, wasSolved, found, isNew }));
      } else {
        // Load the failing test and run it up to the failure, so the floor is
        // left paused at the moment it goes wrong (e.g. the bad payout).
        const first = results.findIndex((r) => !r.ok);
        fails++;
        testIndex = first;
        resetSim();
        if (makeSim()) while (!sim.finished) sim.step();
        renderAll();
        const note = isCheck(first) ? ` ${CHECK_NOTE}` : '';
        if (sim?.finished && sim.status.kind !== 'passed') {
          showToast(`${testName(watched)} passed, but ${testName(first).toLowerCase()} failed. ${failureText()}${note}`, 'bad');
        } else {
          showToast(`${testName(first)} failed: ${describeFailure(results[first])}${note}`, 'bad');
        }
      }
    } finally {
      if (running) {
        running = false;
        if (editorEl.isConnected) renderAll();
      }
    }
  }
  function describeFailure(r) {
    if (r.error) return r.error;
    if (r.wrong?.length) return `paid ${fmtCards(r.wrong[0])}, which ${listed ? 'isn\'t one of the expected payouts' : 'should have been dropped'}.`;
    if (r.overflow) return `more than ${MAX_FLOOR_CARDS} cards on the floor in round ${r.rounds}.`;
    const why = [
      r.missing?.length ? `${r.missing.length} ${listed ? 'expected payout' : 'winning hand'}${r.missing.length === 1 ? '' : 's'} never paid` : '',
      r.undealt ? `${r.undealt} hand${r.undealt === 1 ? '' : 's'} never dealt` : '',
    ].filter(Boolean).join(', and ');
    if (why) return `${why}.`;
    return 'failed.';
  }

  // The floor is cleared: what is left on it goes to the desk, the floor is
  // stamped PAID, and then the results. A press or a key goes straight to
  // the results, and so does a player who prefers less motion.
  let left = false; // the editor has been closed
  let endCelebration = null; // while it runs: ends it
  function celebrate(done) {
    if (reducedMotion?.matches || document.hidden) { done(); return; }
    const wrap = svg.parentElement;
    anim = null;
    let timer = 0, stamp = null;
    const finish = endCelebration = () => {
      endCelebration = null;
      clearTimeout(timer);
      unsweep();
      stamp?.remove();
      wrap.classList.remove('thud');
      for (const t of ['pointerdown', 'keydown']) window.removeEventListener(t, skip, true);
      if (left || !editorEl.isConnected) return;
      renderBoard();
      done();
    };
    const skip = (e) => { e.preventDefault(); e.stopPropagation(); finish(); };
    for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, skip, true);
    playSound('riffle', { after: 0.2 });
    const unsweep = board.sweep(() => {
      playSound('stamp', { after: 0.24 });
      stamp = h('div', { class: 'floor-stamp', 'aria-hidden': 'true' });
      wrap.append(stamp);
      wrap.classList.add('thud');
      timer = setTimeout(finish, 850);
    });
  }

  // ---------- results ----------
  function showResults({ croupiers, rounds, prev, wasSolved, found, isNew }) {
    playSound('clear');
    const next = ctx.nextLevel(level);
    const tinker = coach.active();
    const unlockedBonus = BONUS.filter((b) => unlockIds(b).includes(level.id) &&
      unlockIds(b).every((id) => !!save.levels[id]?.solved) && !save.levels[b.id]?.solved);
    const decoded = sealedMessagesOf(level);
    const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let decodeTimer = 0;
    const decodeSpans = [];
    const finishDecode = () => {
      clearTimeout(decodeTimer);
      decodeTimer = 0;
      for (const s of decodeSpans) {
        if (s.done) continue;
        s.done = true;
        s.el.textContent = s.plain;
        s.el.classList.add('got');
      }
    };
    const decodedBlock = decoded.length ? h('div', {
      class: 'res-decoded',
      onclick: () => finishDecode(),
    },
    h('div', { class: 'res-bonus-head' },
      h('span', { class: 'res-bonus-k' }, '★ ', decoded.length === 1 ? 'Sealed message decoded' : 'Sealed messages decoded')),
    h('div', { class: 'decoded-list' }, decoded.map((m, rowIdx) =>
      h('div', { class: 'decoded-row' },
        h('span', { class: 'decoded-tag' }, `Test ${m.testNumber}`),
        h('span', { class: 'decoded-text', 'aria-label': m.plain }, [...m.plain].map((ch, j) => {
          const el = h('span', { class: `dec-ch${still ? ' got' : ''}` }, still ? ch : m.cipher[j]);
          if (!still) decodeSpans.push({ el, plain: ch, rowIdx, done: false });
          return el;
        })))))) : null;
    // This run's score, marked against par (✓, −1, +1).
    const row = (label, v, best, parV, prevV) => {
      const m = parMark(v, parV);
      return h('div', { class: 'res-row' },
        h('div', { class: 'res-k' }, label),
        h('div', { class: 'res-v' }, String(v), m ? h('span', { class: `res-par ${m.cls}`, title: m.title }, m.text) : null,
          prevV !== undefined && v < prevV ? h('span', { class: 'res-new' }, 'new best') : null),
        h('div', { class: 'res-sub' }, `best ${best}`, parV != null ? ` · par ${parV}` : ''));
    };
    const close = () => { clearTimeout(decodeTimer); modal.replaceChildren(); coach.relight(); };
    modal.replaceChildren(h('div', { class: 'modal-back', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
      h('div', { class: 'modal results' },
        h('div', { class: 'res-suits' }, '♠ ♦ ♣ ♥'),
        h('div', { class: 'res-stamp', 'aria-hidden': 'true' }),
        h('h2', {}, wasSolved ? 'Floor cleared again' : 'Floor cleared!'),
        h('p', { class: 'res-sub' }, `${level.title}: all ${level.tests.length} tests${checks?.length ? ` and ${checks.length} check deals` : ''} passed.`),
        h('div', { class: 'res-grid' },
          row('Croupiers', croupiers, ls.best.croupiers, par?.croupiers, prev?.croupiers),
          row('Rounds', rounds, ls.best.rounds, par?.rounds, prev?.rounds)),
        h('div', { class: 'res-plot' },
          h('div', { class: 'res-plot-head' },
            h('span', { class: 'sub-title' }, 'Your solutions'),
            h('span', { class: 'muted small' }, isNew
              ? `${ls.solutions.length === 1 ? 'Your first solution' : `Solution ${ls.solutions.length} saved`}. Click a point to load it.`
              : 'You had already saved this machine. Click a point to load it.')),
          comparePlot({
            solutions: ls.solutions, par, current: findSolution(ls, machine()), fresh: found, freshIsNew: isNew,
            onPick: (i) => { close(); loadSolution(i); }, height: decoded.length ? 185 : 250,
          })),
        unlockedBonus.length ? h('div', { class: 'res-bonus' },
          h('div', { class: 'res-bonus-head' },
            h('span', { class: 'res-bonus-k' },
              '★ ', unlockedBonus.length === 1 ? 'Bonus floor unlocked' : 'Bonus floors unlocked')),
          h('div', { class: `res-bonus-list${unlockedBonus.length === 1 ? ' single' : ''}` }, unlockedBonus.map((b) =>
            h('button', {
              class: 'btn bonus-go',
              onclick: () => ctx.go(`#/level/${b.id}/story`),
            },
            floorBadge(b),
            h('span', { class: 'res-bonus-title' }, b.title),
            h('span', { class: 'res-bonus-arrow', 'aria-hidden': 'true' }, '→'))))) : null,
        decodedBlock,
        h('div', { class: 'modal-actions' },
          h('button', { class: `btn${tinker ? ' gold' : ''}`, autofocus: tinker, onclick: () => { close(); leavePlay(); } }, 'Keep tinkering'),
          h('button', { class: 'btn', onclick: () => ctx.go(isAdvent(level) ? '#/advent' : '#/') }, isAdvent(level) ? 'Advent calendar' : 'All floors'),
          level.id === 'solitaire'
            ? (save.epilogue ? h('button', { class: `btn${tinker ? '' : ' gold'}`, autofocus: !tinker, onclick: () => ctx.go('#/epilogue') }, 'Epilogue →') : null)
            : next ? h('button', { class: `btn${tinker ? '' : ' gold'}`, autofocus: !tinker, onclick: () => ctx.go(`#/level/${next.id}/story`) }, `Next: ${next.title} →`) : null))));
    if (decodeSpans.length) {
      let idx = 0;
      const step = () => {
        if (!decodedBlock?.isConnected || idx >= decodeSpans.length) { decodeTimer = 0; return; }
        const cur = decodeSpans[idx++];
        cur.done = true;
        cur.el.textContent = cur.plain;
        cur.el.classList.add('got');
        const nextRow = idx < decodeSpans.length && decodeSpans[idx].rowIdx !== cur.rowIdx;
        decodeTimer = setTimeout(step, nextRow ? 140 : 22);
      };
      decodeTimer = setTimeout(step, 200);
    }
    coach.relight();
    (modal.querySelector('.modal-actions .btn.gold') ?? modal.querySelector('.modal-actions .btn'))?.focus();
  }

  // ---------- dev mode (dev.js) ----------
  // The current machine measured test by test (null until asked; dropped on
  // any edit).
  let devMeasured = null;
  async function loadPar() {
    if (running) return;
    const par = await parMachine(level);
    if (!par) { showToast('There is no reference solution for this floor here.', 'bad'); return; }
    commit(() => {
      cells = working(par);
      if (hasBarSafe && cells.some((c) => barCovers(c.at))) { barAt = [0, 0]; barDir = 0; saveBarState(); }
      selected = lastSelected = null;
      selectedProp = null;
      activePort = null;
      dropDrafts();
    });
    showToast('Loaded the par machine. Ctrl+Z to undo.', 'good');
  }
  function measure() {
    const results = [];
    devMeasured = results;
    renderAll();
    const measured = machine();
    const next = (i) => {
      if (devMeasured !== results) return; // edited meanwhile
      if (i >= level.tests.length) { results.done = true; renderAll(); return; }
      results.push(measureTest(level, measured, level.tests[i]));
      renderAll();
      setTimeout(() => next(i + 1), 0);
    };
    setTimeout(() => next(0), 0);
  }

  // ---------- saved solutions ----------
  function loadSolution(i) {
    const sol = ls.solutions?.[i];
    if (!sol || running) return;
    commit(() => {
      cells = working(sol.cells);
      if (hasBarSafe && cells.some((c) => barCovers(c.at))) { barAt = [0, 0]; barDir = 0; saveBarState(); }
      selected = lastSelected = null;
      selectedProp = null;
      activePort = null;
      dropDrafts();
    });
    showToast(`Loaded your ${scoreText(sol)} solution. Ctrl+Z to undo.`, 'good');
  }
  function openSolutions() {
    const close = () => modal.replaceChildren();
    const draw = () => {
      const list = solutionsOf(ls);
      if (!list.length) { close(); renderAll(); return; }
      const current = findSolution(ls, machine());
      const pick = (i) => { close(); loadSolution(i); };
      const del = (i) => {
        if (!confirm(`Delete your ${scoreText(list[i])} solution? This can't be undone.`)) return;
        const gone = list[i];
        deleteSolution(ls, i);
        ctx.persist();
        ctx.cloud?.solutionDeleted(level, gone);
        renderAll();
        draw();
      };
      const b = ls.best;
      modal.replaceChildren(h('div', { class: 'modal-back', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
        h('div', { class: 'modal solutions' },
          h('button', { class: 'modal-x', onclick: close, title: 'Close (Esc)', 'aria-label': 'Close' }, '×'),
          h('h2', {}, 'Your solutions'),
          h('p', { class: 'res-sub' }, `${level.title}: ${list.length} machine${list.length === 1 ? '' : 's'} saved`,
            b ? ` · best ${b.croupiers} croupiers, ${b.rounds} rounds` : '', par ? ` · par ${par.croupiers ?? '–'} / ${par.rounds ?? '–'}` : '',
            '. Fewer is better on both axes: the gold staircase joins the solutions nothing else beats on both.'),
          comparePlot({ solutions: list, par, current, onPick: pick }),
          solutionList({ solutions: list, current, onPick: pick, onDelete: del }))));
      modal.querySelector('.modal-x')?.focus();
    };
    draw();
  }

  // A floor's plot of the player's solutions. Signed in, everyone's scores and
  // friends' frontiers are drawn behind it (read when needed, then the plot is
  // redrawn, and again when the cloud reads them again);
  // signed out, a line under it offers signing in.
  function comparePlot(opts) {
    const cloud = ctx.cloud;
    const box = h('div', { class: 'compare' });
    let pubFrontier = [];
    const note = (st) => {
      if (!cloud) return null;
      if (cloud.state() !== 'signed-in') {
        const msg = pubFrontier.length
          ? 'Dashed line: everyone\'s best frontier (updated periodically). Sign in for the full score heatmap, friends, and cloud save. '
          : 'Sign in to see how everyone else scored on this floor. ';
        return h('p', { class: 'compare-note' }, msg,
          h('button', { class: 'btn ghost small', onclick: () => signInDialog(cloud) }, 'Sign in…'));
      }
      if (st === undefined) return h('p', { class: 'compare-note muted' }, 'Loading everyone\'s scores…');
      if (st === null) return h('p', { class: 'compare-note muted' }, 'Everyone\'s scores couldn\'t be loaded just now.');
      return h('p', { class: 'compare-note muted' }, st.players
        ? `Behind your solutions: everyone's best scores (${st.players} player${st.players === 1 ? '' : 's'} with this rules version).`
        : 'Nobody has a verified score on this floor yet.');
    };
    let friends = [];
    let friendsLoading = false;
    let shown;
    const plotState = {};
    const draw = (st) => {
      shown = st;
      const signedIn = cloud?.state() === 'signed-in';
      box.replaceChildren(
        scatterPlot({ ...opts, others: st?.points ?? [], frontier: signedIn ? [] : pubFrontier, friends, state: plotState }),
        note(st) ?? '',
        friendsLoading ? h('p', { class: 'compare-note muted' }, 'Loading friends\' scores…') : '');
    };
    const refresh = () => {
      const cached = cloud?.cachedStats(level.id);
      const signedIn = cloud?.state() === 'signed-in';
      if (!signedIn) {
        friends = [];
        const cachedPub = cloud?.cachedFrontier(level.id);
        pubFrontier = cachedPub ?? [];
        if (cloud && cachedPub === null) {
          cloud.publicFrontierFor(level.id).then((fr) => {
            pubFrontier = fr ?? [];
            if (box.isConnected && cloud.state() !== 'signed-in' && pubFrontier.length) draw(null);
          }, () => {});
        }
      }
      friendsLoading = false;
      // While re-reading, keep showing what was read before.
      draw(cached ?? (signedIn ? shown : null));
      if (signedIn && !cached) {
        cloud.statsFor(level.id).then((st) => { if (box.isConnected) draw(st); }, () => { if (box.isConnected) draw(null); });
      }
      // Friends' frontiers too, with a note if they take a moment.
      if (signedIn) {
        let loaded = false;
        setTimeout(() => { if (!loaded && box.isConnected) { friendsLoading = true; draw(shown); } }, 300);
        const done = (fr) => {
          loaded = true;
          if (!box.isConnected) return;
          friendsLoading = false;
          friends = fr ?? friends;
          draw(shown);
        };
        cloud.friendFrontiers(level.id).then(done, () => done());
      }
    };
    refresh();
    // Signing in (or out) from the note redraws the plot.
    const off = cloud?.onChange(() => { if (box.isConnected) refresh(); else off(); });
    return box;
  }

  // ---------- toast ----------
  function showToast(msg, kind = '') {
    if (kind === 'bad') playSound('wrong', { after: anim ? 0.25 : 0 });
    toast.className = `toast ${kind}`;
    toast.replaceChildren(h('span', {}, msg), h('button', { class: 'toast-x', onclick: hideToast, title: 'Dismiss', 'aria-label': 'Dismiss' }, '×'));
  }
  function hideToast() { toast.className = 'toast hidden'; }

  // ---------- rendering ----------
  function renderAll({ keepInspector = false } = {}) {
    elCount.textContent = String(countCroupiers(cells));
    const nSol = ls.solutions?.length ?? 0;
    solBtn.textContent = `Solutions (${nSol})`;
    solBtn.classList.toggle('hidden', !nSol);
    undoBtn.disabled = running || !undo.length;
    redoBtn.disabled = running || !redo.length;
    renderPalette(); renderBoard(); if (!keepInspector) renderInspector(); renderTests(); renderTransport();
    if (coach.update(coachState())) renderBoard();
  }

  // `runOnly`: only the run has moved on since the last draw (a step while
  // playing, or the cards' animation): see Board.render.
  function renderBoard({ runOnly = false } = {}) {
    const live = sim && sim.round > 0 ? sim.floor : null;
    const t = anim ? Math.min(1, (performance.now() - anim.start) / anim.dur) : 1;
    const lifted = lift ? lift.items.map((i) => i.cell) : [];
    const b0 = performance.now();
    board.rebuildCards = !!perf?.rebuildCards;
    board.render({
      cells: lift ? [...staying(), ...lifted] : cells,
      lifted: lift ? { cells: new Set(lifted), bad: liftOff(), covers: liftCovers(), nudged: liftNudged() } : null, pick,
      coach: coach.mark(), selected, activePort, hover, live, tool,
      drag: drag?.active && !['box', 'group', 'bar'].includes(drag.kind) ? drag : null,
      barSafe: hasBarSafe ? {
        barAt, barDir, barMovable, safeAngle, safeOpen,
        safeCovered: safeCovered(),
        coveredKeys: new Set(barHexes().map(hexKey)),
        selectedProp,
        dragOver: drag?.active && drag.kind === 'bar' ? drag.over : null,
        dragValid: !!(drag?.active && drag.kind === 'bar' && drag.over && canBarStand(drag.over, barDir)),
      } : null,
      preview: clickPreview(), ghost: placePreview(), pickHint: pickPreview(),
      paidNow: live ? sim.paidNow : null, paidNowHex: sim?.paidNowHex, paidWrong: sim?.paidWrong,
      // The desk to flag on a wrong payout: the one it was paid at.
      alert: sim?.status.kind === 'wrong' ? sim.status.at ?? null : null,
      anim: anim && t < 1 ? Object.assign(anim, { t }) : null,
    }, { runOnly: runOnly && !perf?.fullRedraw });
    // (Only frames count: a runOnly draw is an animation frame or a step while playing.)
    if (runOnly) perf?.frame(performance.now() - b0);
    if (t >= 1) anim = null;
    svg.classList.toggle('placing', !!tool);
    renderLiftBar();
    updatePeek();
  }

  // With a mouse on an edge of the selected croupier: that croupier as a
  // click there would leave it (null if it would change nothing). With the
  // port menu open: as picking the port the pointer is on would.
  function clickPreview() {
    const c = selCell();
    if (c && radialOpen()) return radialHot ? afterPick(c, radialHot, radialSide) : null;
    if (!c || !hover?.mouse || !hover.edge || drag || running || lift || !activePort) return null;
    if (hexKey(hover.at) !== selected) return null;
    if (activePort !== 'to' && getPort(c, activePort) === hover.side) return null;
    const after = structuredClone(c);
    setPort(after, activePort, hover.side);
    return after;
  }
  // The croupier a click, or a drop from the palette, would place on a free
  // hex (pointing its first port at the edge the pointer is by).
  function placePreview() {
    if (running || lift) return null;
    let name, at, side;
    if (drag?.kind === 'new' && drag.active && drag.over) [name, at, side] = [drag.tool, drag.over, drag.overSide];
    else if (tool && !drag && hover?.mouse) [name, at, side] = [tool, hover.at, hover.edge ? hover.side : undefined];
    else return null;
    if (!board.isBuildable(at) || barCovers(at) || cellAt(hexKey(at))) return null;
    return placing(name, at, side).c;
  }

  // With no tool and a mouse by an edge of a free hex: the side a click
  // there would open the picker with (its first port's), as { at, side }.
  function pickPreview() {
    if (tool || drag || running || lift || !hover?.mouse || !hover.edge) return null;
    const k = hexKey(hover.at);
    if (!board.isBuildable(hover.at) || barCovers(hover.at) || cellAt(k) || (pick && hexKey(pick.at) === k)) return null;
    return { at: hover.at, side: hover.side };
  }

  // ---------- peeking at stacks and labels ----------
  // A long hand shows its first cards and "+n", and a short one is small (or
  // partly under another); a shoe's deck and a Deal's positions are cut
  // short. Hovering one (or tapping it) shows it in full. One shown by a tap
  // stays until the next press: one on it, or on what it shows, just closes it.
  let peekKey = null;
  // (What is under the point, not counting the popover itself.)
  const under = (x, y) => document.elementsFromPoint(x, y).find((n) => !peek.contains(n));
  // The board's stack or label at (x, y) that the popover shows, if open.
  const peekedAt = (x, y) => {
    const el = peekKey !== null && under(x, y)?.closest?.('svg.board [data-peek]');
    return !!el && JSON.stringify(board.peeks[Number(el.dataset.peek)]) === peekKey;
  };
  function closePeek() { peekAt = null; updatePeek(); }
  peek.addEventListener('pointerdown', (e) => {
    if (!peekAt?.tap) return;
    e.preventDefault();
    e.stopPropagation();
    closePeek();
  });
  function updatePeek() {
    if (typeInfo) return; // the picker's croupier details have the popover
    if (!board.peeks.length && peekKey === null) {
      if (peekAt?.tap) peekAt = null;
      return;
    }
    const el = peekAt && under(peekAt.x, peekAt.y)?.closest?.('svg.board [data-peek]');
    const item = el ? board.peeks[Number(el.dataset.peek)] : null;
    if (!item) {
      if (peekAt?.tap) peekAt = null;
      peek.className = 'peek hidden';
      peekKey = null;
      return;
    }
    const key = JSON.stringify(item);
    if (key !== peekKey) {
      peekKey = key;
      peek.replaceChildren(...[
        item.title ? h('div', { class: 'peek-t' }, item.title) : null,
        item.cards ? h('span', { class: 'hand' }, item.cards.map((c, i) => cardEl(c, item.house?.[i] ? 'house' : ''))) : null,
        item.text ? h('div', {}, item.text) : null].filter(Boolean));
    }
    peek.className = `peek${peekAt.tap ? ' tapped' : ''}`;
    // Next to the pointer, inside the board.
    const wrap = peek.parentElement.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const pw = peek.offsetWidth, ph = peek.offsetHeight;
    let x = r.left + r.width / 2 - wrap.left - pw / 2;
    let y = r.top - wrap.top - ph - 8;
    if (y < 6) y = r.bottom - wrap.top + 8;
    x = Math.max(6, Math.min(wrap.width - pw - 6, x));
    y = Math.max(6, Math.min(wrap.height - ph - 6, y));
    peek.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)`;
  }

  function renderPalette() {
    palette.replaceChildren(
      h('div', { class: 'pal-head' }, h('div', { class: 'pal-title' }, 'Croupiers'),
        h('div', { class: 'pal-tools' },
          h('button', {
            class: 'btn small danger', disabled: !countCroupiers(cells), title: 'Remove every croupier',
            onclick: () => { if (confirm('Clear the whole floor?')) commit(() => { cells = cells.filter(isMover); selected = lastSelected = null; lift = null; }); },
          }, 'Clear floor'))),
      h('div', { class: 'pal-grid' }, tools.map((name, i) => {
        const info = CROUPIERS[name];
        if (!info) return null;
        const sample = paletteSample(name);
        return h('button', {
          class: `pal-item${tool === name ? ' on' : ''}`, 'data-tool': name,
          title: `${info.name} (${i + 1}): ${info.desc}`,
          'aria-pressed': String(tool === name),
          onpointerdown: (e) => startPaletteDrag(e, name),
          onclick: (e) => {
            if (e.detail === 0 && !running) {
              setTool(tool === name ? null : name);
              palette.querySelector(`.pal-item[data-tool="${name}"]`)?.focus();
            }
          },
        },
        token(sample),
        h('span', { class: 'pal-name' }, info.name),
        i < 9 ? h('kbd', {}, String(i + 1)) : null);
      }).filter(Boolean)),
      h('div', { class: 'pal-hint' }, tool
        ? `${Tap()} an empty hex to place it; drag to pan. ${Tap()} the bare floor or press Esc to cancel.`
        : `${Tap()} an empty hex to place one there, or pick one here and ${tap()} the floor, or drag it on.`));
  }

  function sideButtons(current, onPick, { floor = true } = {}) {
    return h('div', { class: 'sides' },
      [0, 1, 2, 3, 4, 5].map((d) => h('button', {
        class: `side-btn${current === d ? ' on' : ''}`,
        title: `${SIDE_NAMES[d]} (${Object.keys(SIDE_KEYS).find((k) => SIDE_KEYS[k] === d).toUpperCase()})`,
        'aria-label': SIDE_NAMES[d],
        'aria-pressed': String(current === d),
        onclick: (e) => { e.stopPropagation(); onPick(d); },
      }, arrowEl(d))),
      floor ? h('button', {
        class: `side-btn floor${current === undefined ? ' on' : ''}`,
        title: 'Floor: drop these cards (X)',
        'aria-label': 'Floor: drop these cards',
        'aria-pressed': String(current === undefined),
        onclick: (e) => { e.stopPropagation(); onPick(undefined); },
      }, '✕') : null);
  }

  // Whether the floor panel's list of croupiers is unfolded: as the player
  // last left it (on any floor), else unfolded on a phone (no palette there).
  const ROSTER_KEY = 'stacked-deck-roster-open';
  function rosterOpen() {
    try {
      const v = localStorage.getItem(ROSTER_KEY);
      if (v === 'true' || v === 'false') return v === 'true';
    } catch { /* storage blocked */ }
    return !!window.matchMedia?.('(max-width: 900px)').matches;
  }
  function saveRosterOpen(open) {
    try { localStorage.setItem(ROSTER_KEY, String(open)); } catch { /* storage blocked */ }
  }
  // A port's coloured tag (input sides outlined).
  function portTag(p) {
    const st = PORT_STYLE[p];
    return h('span', { class: `port-tag${st.input ? ' input' : ''}`, style: st.input ? { color: st.color, borderColor: st.color } : { background: st.color } }, p === 'to' ? 'deal to' : st.label);
  }
  // The selected croupier; with none, the palette tool's settings (the cell
  // it will place); with neither, the floor's brief and how to play.
  // The list field for a shoe's deck or a Deal's sides (src/ui/listfield.js).
  // Each change it makes is an undoable edit of the croupier.
  function listFor(c, key, kind, template) {
    const listOf = () => (kind === 'shoe' ? c.deck : c.out.to ?? []);
    let memo = listTexts.get(key);
    if (!memo || memo.kind !== kind || memo.list !== JSON.stringify(listOf())) memo = { kind, text: formatList(kind, listOf()) };
    const field = listField({
      kind, text: memo.text, specials: kind === 'shoe' ? specials : [], mode: listMode,
      keep: listKeep?.key === key && listKeep.text === memo.text ? listKeep : {},
      onMode: (m) => { listMode = m; },
      onUndo: undoStep,
      onRedo: redoStep,
      onEdit: ({ text, list }) => {
        const entry = { kind, text, list: JSON.stringify(list) };
        // Only the text changed (its groups or runs): not an edit of the floor.
        if (entry.list === JSON.stringify(listOf())) { listTexts.set(key, entry); return; }
        const set = () => {
          if (kind === 'shoe') c.deck = list; else c.out.to = list;
          listTexts.set(key, entry);
        };
        if (template) { set(); renderPalette(); return; }
        commit(set, { keepInspector: true });
      },
    });
    listUi = { key, field };
    return field.el;
  }

  function renderInspector() {
    // Redrawing replaces the list field: one with the focus gets it back.
    const focused = listUi?.field.hasFocus();
    const refocus = focused ? { key: listUi.key, kind: focused } : null;
    // The new field shows what the old one did (for the same text).
    if (listUi) listKeep = { key: listUi.key, ...listUi.field.state() };
    listUi = null;
    // On a phone, a selected croupier's panel goes right under the floor:
    // the palette and the play controls step aside (style.css).
    editorEl.classList.toggle('cell-selected', !!(selCell() || selectedProp));
    if (lift) {
      const hasMover = liftHasMover();
      inspector.replaceChildren(
        h('h3', {}, liftTitle()),
        h('ul', { class: 'howto' },
          h('li', {}, `Drag one of them to move them all. ${Tap()} another to add it, or one of these to put it down.`),
          h('li', {}, h('b', {}, '⟲ ⟳'), ' turn, ', h('b', {}, '⇋ ⇵'), ' mirror (left to right, top to bottom)',
            ...(hasMover ? [' (players and desks can\'t be copied or deleted).']
              : [', ', h('b', {}, '⧉'), ' puts them down and picks up a copy, ', h('b', {}, '🗑'), ' deletes.'])),
          h('li', {}, h('b', {}, '✓'), ' or a tap elsewhere puts them down, in place of any croupier under them; red ones, off the floor, are deleted',
            hasMover ? ', and a player or desk off the floor or over another player or desk settles onto the nearest empty hex.' : '. Undo puts it all back.')),
        h('p', { class: 'keys kbd-only' }, h('kbd', {}, 'Q'), h('kbd', {}, 'E'), h('kbd', {}, 'A'), h('kbd', {}, 'D'), h('kbd', {}, 'Z'), h('kbd', {}, 'C'), ' move  ',
          h('kbd', {}, '['), h('kbd', {}, ']'), ' turn  ', h('kbd', {}, 'M'), ' ', h('kbd', {}, 'Shift+M'), ' mirror  ', h('kbd', {}, 'Enter'), ' ', h('kbd', {}, 'Esc'), ' put down',
          ...(hasMover ? [] : ['  ', h('kbd', {}, 'Del'), ' delete'])));
      return;
    }
    if (selectedProp === 'bar') {
      const [h0, h1] = barHexes();
      const moved = barAt[0] !== 0 || barAt[1] !== 0 || barDir !== 0;
      inspector.replaceChildren(
        h('div', { class: 'insp-head' },
          token(null, { cls: 'big', text: 'BAR', family: '#6a351d' }),
          h('div', {}, h('h3', {}, 'Mahogany bar'), h('div', { class: 'insp-at' }, `hex ${h0[0]}, ${h0[1]} – ${h1[0]}, ${h1[1]}`)),
          h('button', { class: 'btn small', title: 'Deselect (Esc)', onclick: () => dropSelection() }, 'Done')),
        h('p', { class: 'insp-desc' }, 'Heavy mahogany counter across the middle of the floor. With its bolts out, drag it onto other floor hexes to move it aside.'),
        h('p', { class: 'keys kbd-only' }, 'Keys: ', h('kbd', {}, '['), ' / ', h('kbd', {}, ']'), ' turn, ',
          h('kbd', {}, 'Q'), h('kbd', {}, 'E'), h('kbd', {}, 'A'), h('kbd', {}, 'D'), h('kbd', {}, 'Z'), h('kbd', {}, 'C'), ' move.'),
        ...(moved ? [h('button', {
          class: 'btn small ghost',
          onclick: () => moveBar([0, 0], 0),
        }, 'Slide back into its marks')] : []));
      return;
    }
    if (selectedProp === 'safe') {
      inspector.replaceChildren(
        h('div', { class: 'insp-head' },
          token(null, { cls: 'big', text: 'SAFE', family: '#8a6420' }),
          h('div', {}, h('h3', {}, 'Floor safe'), h('div', { class: 'insp-at' }, 'hex 0, 0')),
          h('button', { class: 'btn small', title: 'Deselect (Esc)', onclick: () => dropSelection() }, 'Done')),
        h('p', { class: 'insp-desc' }, safeOpen
          ? 'The brass bolts have drawn back. Inside lies an oiled-silk packet sealed thirty winters ago.'
          : 'Set flush into the floorboards under the bar.'),
        ...(safeOpen ? [] : [h('p', { class: 'keys kbd-only' }, 'Keys: ', h('kbd', {}, '['), ' / ', h('kbd', {}, ']'), ' turn.')]));
      return;
    }
    let c = selCell();
    const template = !c && tool ? toolCell(tool) : null;
    c ??= template;
    if (!c) {
      // The floor's croupiers, so what each does can be read before placing
      // one: folded away or not as the player last left it (at first open on
      // a phone, where there is no palette, and folded on a wide screen).
      const roster = h('details', { class: 'roster-box', open: rosterOpen() },
        // (Saved on the click, not on `toggle`, which also fires for the default.)
        h('summary', { class: 'sub-title', onclick: (e) => saveRosterOpen(!e.currentTarget.parentElement.open) }, 'Croupiers on this floor'),
      h('div', { class: 'roster' }, tools.map((name) => {
          const info = CROUPIERS[name];
          if (!info) return null;
          return h('div', { class: 'roster-row', 'data-tool': name },
            token(paletteSample(name)),
            h('div', {},
              h('div', { class: 'roster-head' }, h('b', {}, info.name), h('span', { class: 'port-list' }, portsOf(sampleCell(name)).map(portTag))),
              h('div', { class: 'roster-desc' }, info.desc)));
        }).filter(Boolean)));
      inspector.replaceChildren(
        h('div', { class: 'floor-head' }, h('h3', {}, 'The floor'),
          // On a phone the palette (and its Clear floor) is hidden.
          h('button', {
            class: 'btn small danger phone-only', disabled: !countCroupiers(cells), title: 'Remove every croupier',
            onclick: () => { if (confirm('Clear the whole floor?')) commit(() => { cells = cells.filter(isMover); selected = lastSelected = null; lift = null; }); },
          }, 'Clear floor')),
        h('p', { class: 'brief-big' }, level.brief ?? ''),
        h('ul', { class: 'howto' },
          h('li', {}, `${Tap()} an empty hex to place a croupier there.`),
          h('li', {}, `Select a croupier, then ${tap()} the edges of its hex to point its ports.`),
          desksMove(level) ? (() => {
            const nSrc = level.fixed.filter((f) => f.kind === 'source').length;
            const nPay = level.fixed.filter((f) => f.kind === 'payout').length;
            const inRoom = level.stayInRoom ? ' within its room' : '';
            return h('li', {}, nSrc === 1 && nPay === 1
              ? `Drag the player or the chip desk to move it${inRoom}. Select the player, then ${tap()} an edge of its hex to turn it.`
              : `Drag ${nSrc > 1 ? 'the players' : 'the player'} or ${nPay > 1 ? 'the chip desks' : 'the chip desk'} to move them${inRoom}. Select ${nSrc > 1 ? 'a' : 'the'} player, then ${tap()} an edge of its hex to turn it.`);
          })() : null,
          h('li', { class: 'touch-only' }, 'Long-press to pick up a group.'),
          h('li', { class: 'kbd-only' }, 'Shift-click or Shift-drag to pick up a group.'),
          h('li', {}, 'Press play to watch a test. Pass every test to clear the floor.')),
        ...(devMode() ? [devPanel(level, { measured: devMeasured, loadPar, measure })] : []), // (replaceChildren writes out a null)
        roster,
        h('p', { class: 'keys kbd-only' }, h('kbd', {}, 'Space'), ' play  ', h('kbd', {}, '.'), ' step  ', h('kbd', {}, ','), ' back  ',
          h('kbd', {}, '1'), '–', h('kbd', {}, '9'), ' place at the pointer  ', h('kbd', {}, 'Del'), ' remove  ', h('kbd', {}, '?'), ' help'));
      coach.relight();
      return;
    }
    const info = infoFor(c, level);
    const key = template ? `tool:${tool}` : hexKey(c.at);
    // Changes to a placed croupier are undoable edits; to the tool, settings
    // for the croupiers it places next.
    const edit = template ? (fn) => { fn(); renderInspector(); renderPalette(); } : commit;
    const parts = [
      h('div', { class: 'insp-head' },
        c.kind === 'croupier' || c.kind === 'shoe' ? portrait(c)
          : token(c, { cls: 'big' }),
        h('div', {}, h('h3', {}, info.name), h('div', { class: 'insp-at' }, template ? `${Tap()} an empty hex to place` : `hex ${c.at[0]}, ${c.at[1]}`)),
        template
          ? h('button', { class: 'btn small', title: 'Stop placing (Esc)', onclick: () => setTool(null) }, 'Done')
          // Play and step, for when the play controls step aside for this
          // panel (on a phone; style.css): either one leaves the croupier.
          : h('div', { class: 'insp-tp' },
            h('button', { class: 'tp main', title: 'Play (Space)', 'aria-label': 'Play', onmousedown: keepFocus, disabled: running, onclick: play }, '▶'),
            h('button', { class: 'tp', title: 'Step (.)', 'aria-label': 'Step', onmousedown: keepFocus, disabled: running || !!sim?.finished, onclick: stepOnce }, icon('step')))),
      h('p', { class: 'insp-desc' }, info.desc),
    ];
    // params
    if (c.fn === 'kind' || c.fn === 'hand') {
      const p = CROUPIERS[c.fn].params.n;
      const opts = p.options;
      parts.push(h('div', { class: `param${opts.length > 8 ? ' col' : ''}` }, h('span', { class: 'param-k' }, c.fn === 'kind' ? 'n of a kind' : 'Cards per hand (n)'),
        h('div', { class: `seg${opts.length > 8 ? ' wide' : ''}`, 'data-param': 'n' }, opts.map((n) => h('button', {
          class: (c.n ?? p.default) === n ? 'on' : '', onclick: () => edit(() => { c.n = n; }),
        }, String(n)))),
        // Hand: any size up to p.max, by − and + or typed (lit up when it is
        // bigger than the buttons go).
        p.max ? h('div', { class: 'param-more' }, `Or any number up to ${p.max}: `, stepper(c.n ?? p.default, {
          min: 1, max: p.max, title: 'Cards per hand', onSet: (n) => edit(() => { c.n = n; }),
          cls: (c.n ?? p.default) > opts[opts.length - 1] ? 'n-in on' : 'n-in', attrs: { 'data-param': 'n-any' },
        })) : null));
    }
    if (c.fn === 'outshuffle' || c.fn === 'inshuffle') {
      const names = { outshuffle: 'Out', inshuffle: 'In' };
      const tips = { outshuffle: 'Out-shuffle: keeps the top card on top', inshuffle: 'In-shuffle: moves the top card to second' };
      const fns = riffleFns(level);
      parts.push(h('div', { class: 'param' }, h('span', { class: 'param-k' }, 'Shuffle'),
        fns.length > 1
          ? h('div', { class: 'seg', 'data-param': 'shuffle' }, fns.map((v) => h('button', {
            class: c.fn === v ? 'on' : '', title: tips[v], onclick: () => edit(() => { c.fn = v; }),
          }, names[v] ?? v)))
          : h('span', { class: 'fixed-rule' }, names[fns[0]] ?? fns[0])));
    }
    if (c.fn === 'war') {
      const names = { high: 'High card', top: 'Top card' };
      const rules = warRules(level);
      parts.push(h('div', { class: 'param' }, h('span', { class: 'param-k' }, 'Rule'),
        rules.length > 1
          ? h('div', { class: 'seg' }, rules.map((v) => h('button', {
            class: (c.rule ?? 'high') === v ? 'on' : '', onclick: () => edit(() => { c.rule = v; }),
          }, names[v] ?? v)))
          : h('span', { class: 'fixed-rule', title: 'The only War rule on this floor' }, `${names[rules[0]] ?? rules[0]} (house rule)`)));
    }
    if (c.kind === 'shoe') {
      parts.push(h('div', { class: 'param col' },
        h('div', { class: 'param-head' }, h('span', { class: 'param-k' }, 'Deck (top first)'),
          h('label', { class: 'check' }, h('input', {
            type: 'checkbox', checked: !!c.once, onchange: (e) => edit(() => { if (e.target.checked) c.once = true; else delete c.once; }),
          }), ' Deal the deck only once')),
        listFor(c, key, 'shoe', !!template)));
    }
    // ports
    const ports = portsOf(c);
    if (template) {
      // Which ports it has; they are pointed once it is placed.
      if (ports.length) {
        parts.push(h('div', { class: 'ports-title' }, 'Ports', h('span', { class: 'muted' }, ' point them once it is placed')),
          h('div', { class: 'port-list' }, ports.map(portTag)));
      }
    } else if (ports.length) {
      parts.push(h('div', { class: 'ports-title' }, 'Ports', h('span', { class: 'muted' }, ` ${tap()} an edge of the hex; ${hasMouse() ? 'Ctrl-click' : 'long-press'} to choose a port`)));
      for (const p of ports) {
        const st = PORT_STYLE[p];
        if (p === 'to') {
          // (Not redrawn on a click: that would take the list field out from under the typing.)
          parts.push(h('div', { class: `port-row deal${activePort === p ? ' active' : ''}`, onclick: (e) => { if (activePort !== p) { activePort = p; e.currentTarget.classList.add('active'); renderBoard(); } } },
            h('span', { class: 'port-tag', style: { background: st.color } }, 'deal to'),
            listFor(c, key, 'deal', false)));
          continue;
        }
        const cur = getPort(c, p);
        parts.push(h('div', {
          class: `port-row${activePort === p ? ' active' : ''}${st.input ? ' input' : ''}`,
          onclick: () => { activePort = p; renderBoard(); renderInspector(); },
        },
        h('span', { class: `port-tag${st.input ? ' input' : ''}`, style: st.input ? { color: st.color, borderColor: st.color } : { background: st.color } }, st.label),
        sideButtons(cur, (d) => { activePort = p; assign(d, p); }, { floor: !isRequired(c, p) })));
      }
      const qeadzc = ['Q', 'E', 'A', 'D', 'Z', 'C'].map((k) => h('kbd', {}, k));
      const hasFloor = ports.some((p) => !isRequired(c, p));
      const hasNext = ports.length > 1;
      parts.push(c.fn === 'deal'
        ? h('p', { class: 'keys kbd-only' }, 'Keys (outside the list): ', qeadzc, ' add NW NE W E SW SE, ', h('kbd', {}, 'X'), ' empties the list.')
        : h('p', { class: 'keys kbd-only' }, 'Keys: ', qeadzc, ' point the port NW NE W E SW SE',
          ...(hasFloor ? [', ', h('kbd', {}, 'X'), ' floor'] : []),
          ...(hasNext ? [', ', h('kbd', {}, 'Tab'), ' next port'] : []), '.'));
    }
    inspector.replaceChildren(...parts.filter(Boolean));
    if (refocus && listUi?.key === refocus.key) listUi.field.focus(refocus.kind);
    coach.relight();
  }

  // On a floor with `letters`, a short hand's letters (the Solitaire cipher's).
  const letterTag = (hand) => {
    const t = level.letters && hand.length <= 3 ? handLetters(hand, level.letters) : null;
    return t ? h('span', { class: 'letter-tag', title: 'This hand as letters' }, t) : null;
  };
  // A payout's desk, on a floor with labelled desks.
  const deskTag = (d) => (d === undefined ? null : h('span', { class: 'desk-tag', title: `At desk ${DESK_NAMES[d]}` }, `→ ${DESK_NAMES[d]}`));
  // A payout ({ desk, hand } on a floor with labelled desks), with its desk.
  // A floor with `sealed` shows only the first test's expected payouts before
  // it is cleared; once cleared (or passed in this run), tests unseal.
  const isSealed = (i) => !!level.sealed && i > 0 && !ls.solved && !runResults?.[i]?.ok;
  const sealedEl = (p) => h('span', { class: 'hand', title: 'Sealed: shown once paid' }, payoutHand(p).map(() => h('span', { class: 'card down' })));
  // An expected payout; on a floor that checks only some card places, the
  // cards in those places are marked.
  const payoutEl = (p) => {
    const el = handEl(payoutHand(p));
    if (Array.isArray(level.ordered)) {
      for (const i of level.ordered) {
        el.children[i]?.classList.add('placed');
        el.children[i]?.setAttribute('title', `This card must be ${placesText([i])}`);
      }
    }
    return [el, deskTag(payoutDesk(p)), letterTag(payoutHand(p))];
  };

  // Expected payouts for a test before any run (cached per test).
  const expectedCache = new Map();
  function expectedOf(inputs) {
    if (!expectedCache.has(inputs)) {
      let e;
      try { e = expectedPayouts(level, inputs); } catch { e = []; }
      expectedCache.set(inputs, e);
    }
    return expectedCache.get(inputs);
  }

  // The test chips are kept while they don't change (so a click isn't lost
  // when the panel is redrawn between press and release while playing).
  let chipsKey = null;
  // Its heading is kept too: the Edit button (play mode only) must get its click.
  const testsCount = h('span', { class: 'muted small' });
  const editBtn = h('button', { class: 'btn small edit-btn', title: 'Back to building: show the croupiers (the run stays where it is)', onmousedown: keepFocus, onclick: () => leavePlay() }, '✎ Edit');
  const testsHead = h('div', { class: 'tests-head' }, h('h3', {}, 'Tests'), testsCount, editBtn);
  const chipsEl = h('div', { class: 'test-chips' });
  const testsBody = h('div', { class: 'tests-body' });
  testsPanel.append(testsHead, chipsEl, testsBody);
  // The rest of the panel is drawn again only when it changes (a hand dealt
  // or paid, the run's status), not every round: its lists can be long, and
  // building them each round slowed playing down. The status line is kept
  // and updated in place.
  const statusEl = h('div', { class: 'sim-status' });
  let bodyKey = null, bodyInputs = null, bodySim = null;
  function renderTests() {
    const tests = allTests();
    const nChecks = level.tests.deal ? CHECK_DEALS : 0;
    const chip = (i) => {
      const r = runResults?.[i];
      const cls = r ? (r.ok ? 'pass' : 'fail') : '';
      const desc = `${testName(i)}: ${r ? (r.ok ? `passed in ${r.rounds} rounds` : describeFailure(r)) : `${tests[i].length} hands`}`;
      return h('button', {
        class: `test-chip ${cls}${isCheck(i) ? ' check' : ''}${i === testIndex ? ' on' : ''}`,
        onmousedown: keepFocus, onclick: () => setTest(i),
        title: desc, 'aria-label': desc, 'aria-pressed': String(i === testIndex),
      }, isCheck(i) ? `C${i - level.tests.length + 1}` : String(i + 1));
    };
    const key = JSON.stringify([tests.length, testIndex, runResults?.map((r) => [r.ok, r.rounds]), !!checks]);
    if (key !== chipsKey) {
      chipsKey = key;
      chipsEl.replaceChildren(...tests.map((_, i) => chip(i)),
        nChecks && !checks ? h('span', { class: 'check-hint muted small', title: CHECK_NOTE }, `+ ${nChecks} check deals`) : '');
    }
    testsCount.textContent = running ? `Checking ${runResults?.length ?? 0}/${level.tests.length + nChecks}…` : '';
    editBtn.classList.toggle('hidden', !watching);
    const parts = [];
    const inputs = tests[testIndex] ?? [];
    // (A player with fewer hands than the others has nulls for the rest.)
    const nHands = inputs.filter(Boolean).length;
    const f = sim?.floor;
    const pos = f ? f.inputPos : 0;
    const t = sim ? sim.tally() : null;
    // status line
    const st = sim?.status;
    let status = 'Press play (Space) or step (.) to watch this test.';
    let sCls = '';
    if (st) {
      if (st.kind === 'ready') status = 'Ready.';
      else if (st.kind === 'running' || st.kind === 'paused') status = `Round ${sim.round}. ${pos}/${nHands} hands dealt, ${f.paid.length} paid.`;
      else { status = st.msg; sCls = st.kind === 'passed' ? 'good' : 'bad'; }
    }
    statusEl.className = `sim-status ${sCls}`;
    statusEl.textContent = status;
    // Everything below the status line shows what has been dealt and paid,
    // and why the run stopped.
    const paidRows = t ? t.paid : [];
    const seats = level.fixed.filter((c) => c.kind === 'source' && c.seat !== undefined).length;
    const dealt = (i) => (f ? f.dealt(i) : false);
    const shown = JSON.stringify([testIndex, isSealed(testIndex), st?.kind, st?.kind === 'wrong' ? [st.hand, st.desk] : null, st?.missing?.length,
      inputs.map((_, i) => (dealt(i) ? 1 : 0)).join(''), pos, paidRows.map((p) => (p.ok ? 1 : 0)).join(''), t?.matched, t?.missing.length, playing]);
    if (shown === bodyKey && inputs === bodyInputs && sim === bodySim) return;
    bodyKey = shown;
    bodyInputs = inputs;
    bodySim = sim;
    parts.push(statusEl);
    if (st && (st.kind === 'wrong')) parts.push(h('div', { class: 'sim-detail bad' }, 'Paid: ', handEl(st.hand), deskTag(st.desk)));
    if (st && st.missing?.length) {
      parts.push(h('div', { class: 'sim-detail' }, 'Never paid: ', isSealed(testIndex) ? `${st.missing.length} sealed payout${st.missing.length === 1 ? '' : 's'}`
        : [st.missing.slice(0, 6).map((m) => payoutEl(m)), st.missing.length > 6 ? ` +${st.missing.length - 6}` : '']));
    }
    // queue
    // Seated floors: hand i belongs to player A, B, ... (i % seats), each dealing their own.
    const nextIdx = seats ? -1 : pos;
    parts.push(h('div', { class: 'sub-title' }, seats ? 'Players\' hands' : 'Player\'s hands', h('span', { class: 'muted' }, ` ${Math.max(0, nHands - pos)} to come`)));
    const winIdx = new Set();
    if (!listed) inputs.forEach((hand, i) => { if (level.pays(hand, inputs.slice(0, i))) winIdx.add(i); });
    parts.push(h('div', { class: `queue${listed ? ' short' : ''}` }, inputs.map((hand, i) => hand && h('div', {
      class: `q-item${dealt(i) ? ' dealt' : ''}${i === nextIdx || (seats && !dealt(i) && (i < seats || dealt(i - seats))) ? ' next' : ''}${winIdx.has(i) ? ' win' : ''}`,
      title: [seats ? `Player ${'ABCDEF'[i % seats]}` : null, listed ? null : winIdx.has(i) ? 'Should be paid' : 'Should be dropped'].filter(Boolean).join(': ') || null,
    }, h('span', { class: 'q-n' }, seats ? `${Math.floor(i / seats) + 1}${'ABCDEF'[i % seats]}` : String(i + 1)), handEl(hand), letterTag(hand), listed ? null : h('span', { class: 'q-mark' }, winIdx.has(i) ? '$' : '')))));
    if (listed) {
      // The hands the chip desk should receive, ticked off as they are paid;
      // payouts that match none of them are listed after, flagged.
      const expected = sim ? sim.expected : expectedOf(inputs);
      const matched = t ? t.matched : expected.map(() => 0);
      const wrong = paidRows.map((p, i) => [p, i]).filter(([p]) => !p.ok);
      const done = matched.filter(Boolean).length;
      parts.push(h('div', { class: 'sub-title' }, 'Expected payouts',
        h('span', { class: 'muted' }, ` ${done}/${expected.length} paid${wrong.length ? `, ${wrong.length} wrong` : ''}`)));
      if (Array.isArray(level.ordered)) {
        parts.push(h('div', { class: 'order-note' }, h('span', { class: 'order-tag' }, 'card places matter'),
          h('span', { class: 'muted small' }, `each payout must have the right card ${placesText(level.ordered)}; the rest in any order`)));
      } else if (level.ordered) {
        parts.push(h('div', { class: 'order-note' }, h('span', { class: 'order-tag' }, 'card order matters'),
          h('span', { class: 'muted small' }, 'each payout must match card for card, top card first')));
      }
      if (level.inOrder) {
        parts.push(h('div', { class: 'order-note' }, h('span', { class: 'order-tag' }, 'payout order matters'),
          h('span', { class: 'muted small' }, 'pay these hands in the order listed, first to last')));
      }
      const sealed = isSealed(testIndex);
      if (sealed) {
        parts.push(h('div', { class: 'order-note' }, h('span', { class: 'order-tag' }, 'sealed'),
          h('span', { class: 'muted small' }, 'the expected payouts are shown only as they are paid')));
      }
      // The expected payouts read as a message, letter by letter as they are
      // paid (a sealed test's unpaid letters are blanks).
      const message = level.letters ? expected.map((p) => handLetters(payoutHand(p), level.letters)) : [];
      if (message.length && message.every(Boolean)) {
        parts.push(h('div', { class: 'message', title: sealed ? 'The payouts so far as letters' : 'The expected payouts as letters' },
          message.map((t, i) => h('span', { class: matched[i] ? 'got' : '' }, sealed && !matched[i] ? '·'.repeat(t.length) : t))));
      }
      parts.push(h('div', { class: 'paid expected' },
        expected.map((hand, i) => h('div', { class: `p-item e-item${matched[i] ? ' ok' : ''}`, title: matched[i] ? `Paid (payout ${matched[i]})` : 'Not paid yet' },
          h('span', { class: 'p-n' }, String(i + 1)), sealed && !matched[i] ? sealedEl(hand) : payoutEl(hand), h('span', { class: 'p-mark' }, matched[i] ? '✓' : '$'))),
        wrong.map(([p, i]) => h('div', { class: 'p-item bad', title: `Payout ${i + 1} is not an expected payout` },
          h('span', { class: 'p-n' }, '✗'), handEl(p.h), deskTag(p.desk), letterTag(p.h), h('span', { class: 'p-mark' }, 'wrong'))),
        expected.length ? null : h('div', { class: 'muted small' }, 'Nothing should be paid in this test.')));
    } else {
      const nWins = winIdx.size;
      const matched = t ? nWins - t.missing.length : 0;
      parts.push(h('div', { class: 'sub-title' }, 'Chip desk', h('span', { class: 'muted' }, ` ${matched}/${nWins} winners paid`)));
      parts.push(h('div', { class: 'paid' }, paidRows.length
        ? paidRows.map((p, i) => h('div', { class: `p-item ${p.ok ? 'ok' : 'bad'}` }, h('span', { class: 'p-n' }, String(i + 1)), handEl(p.h), h('span', { class: 'p-mark' }, p.ok ? '✓' : '✗')))
        : h('div', { class: 'muted small' }, 'Nothing paid yet. Hands marked $ should be paid.')));
    }
    testsBody.replaceChildren(...parts);
    // Keep the next hand visible by scrolling the queue box only, never the page.
    const queue = testsBody.querySelector('.queue');
    const next = queue?.querySelector('.q-item.next');
    if (next && playing && queue.scrollHeight > queue.clientHeight) {
      const top = next.getBoundingClientRect().top - queue.getBoundingClientRect().top + queue.scrollTop;
      if (top < queue.scrollTop || top + next.offsetHeight > queue.scrollTop + queue.clientHeight) {
        queue.scrollTop = top - queue.clientHeight / 2;
      }
    }
  }

  // The transport is built once and updated in place: while playing it is
  // updated every round, and buttons rebuilt between a mouse press and its
  // release never get the click (so pause didn't work with a mouse).
  const tp = {
    reset: h('button', { class: 'tp', title: 'Reset (R)', 'aria-label': 'Reset', onmousedown: keepFocus, onclick: () => { leavePlay(); resetSim(); renderAll(); } }, '⟲'),
    back: h('button', { class: 'tp', title: 'Step back (,)', 'aria-label': 'Step back', onmousedown: keepFocus, onclick: back }, icon('back')),
    play: h('button', { class: 'tp main', title: 'Play / pause (Space)', 'aria-label': 'Play', onmousedown: keepFocus, onclick: () => { if (playing) stop(); else play(); } }),
    step: h('button', { class: 'tp', title: 'Step (.)', 'aria-label': 'Step', onmousedown: keepFocus, onclick: stepOnce }, icon('step')),
    speeds: SPEEDS.map((sp, i) => h('button', {
      class: 'sp', onmousedown: keepFocus, onclick: () => { speed = i; if (!playing && !running) play(); else renderTransport(); },
    }, sp.label)),
    round: h('b'),
    which: h('span', { class: 'muted' }),
  };
  transport.append(
    h('div', { class: 'tp-group tp-btns' }, tp.reset, tp.back, tp.play, tp.step),
    h('div', { class: 'tp-group speeds', title: 'Speed (F cycles)' }, tp.speeds),
    h('div', { class: 'tp-round' }, h('span', { class: 'muted' }, 'Round '), tp.round, tp.which));
  function renderTransport() {
    const r = sim ? sim.round : 0;
    const showSub = watching || !!sim;
    tp.reset.classList.toggle('hidden', !showSub);
    tp.back.classList.toggle('hidden', !showSub);
    tp.reset.disabled = !sim || running;
    tp.back.disabled = !sim || r === 0 || running;
    tp.play.disabled = running;
    tp.play.classList.toggle('on', playing);
    tp.play.textContent = playing ? '⏸' : '▶';
    tp.play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    tp.step.disabled = running || !!sim?.finished;
    tp.speeds.forEach((b, i) => {
      b.classList.toggle('on', i === speed);
      b.setAttribute('aria-pressed', String(i === speed));
    });
    tp.round.textContent = String(r);
    tp.which.textContent = ` · ${isCheck(testIndex) ? `${testName(testIndex)}/${checks?.length ?? CHECK_DEALS}` : `Test ${testIndex + 1}/${level.tests.length}`}`;
    coach.relight();
  }

  // ---------- board pointer handling ----------
  // A press on the board: on a croupier, selects it (a drag moves it).
  // Anywhere else a drag pans the floor, and a tap points the selected
  // croupier's active port at the edge tapped, places the palette tool's
  // croupier on an empty hex or opens the croupier picker there, or (off the
  // hexes) drops the tool and the selection. A long press off the croupiers,
  // or a Shift-drag, draws a box to pick up a group; while one is up, a drag
  // on one of it moves it, a tap on another croupier adds that one, and a tap
  // elsewhere puts it down. Two fingers pinch-zoom.
  const tapSlop = (e) => (e.pointerType === 'mouse' ? 6 : 10);
  // The side of the selected croupier a point is by, if it is in that
  // side's edge zone: from halfway out to the edge of its hex; with `reach`,
  // a little past it (short of a neighbour's middle). Else null. Only a long
  // press with a finger reaches past the hex (a finger is less precise than
  // a mouse): a tap there acts on the hex it lands on, so a croupier can be
  // put down next to the selected one.
  function selectedEdge(x, y, reach = false) {
    const c = selCell(), m = svg.getScreenCTM();
    if (!c || !portsOf(c).length || !m) return null;
    if (!reach && board.locate(x, y)?.at.join() !== c.at.join()) return null;
    const p = new DOMPoint(x, y).matrixTransform(m.inverse());
    const [cx, cy] = center(c.at);
    const dx = p.x - cx, dy = p.y - cy, dist = Math.hypot(dx, dy) / R;
    if (dist <= 0.45 || dist >= 1.2) return null;
    return ((Math.round(Math.atan2(dy, dx) / (Math.PI / 3)) % 6) + 6) % 6;
  }
  // A point on the screen in the board's own coordinates.
  function boardPoint(x, y) {
    const m = svg.getScreenCTM();
    if (!m) return null;
    const p = new DOMPoint(x, y).matrixTransform(m.inverse());
    return [p.x, p.y];
  }
  // The hex a drag from the board is over: the press's point on the floor
  // moved as far as the pointer has. Not simply the hex under the pointer:
  // the floor can move under a finger that is down (selecting a croupier on
  // a phone lays the page out again, which can scroll it).
  function dragLocate(d, e) {
    const m = svg.getScreenCTM();
    if (!d.anchor || !m) return board.locate(e.clientX, e.clientY);
    const p = new DOMPoint(...d.anchor).matrixTransform(m);
    return board.locate(p.x + e.clientX - d.x0, p.y + e.clientY - d.y0);
  }
  svg.addEventListener('contextmenu', (e) => e.preventDefault());
  svg.addEventListener('pointerdown', (e) => {
    // With the port menu open, a press on the board just closes it.
    if (radialOpen()) { closeRadial(); return; }
    // The picker closes too (a tap on another empty hex opens it there).
    const pickedAt = pick && hexKey(pick.at);
    if (pick) { closePicker(); renderBoard(); }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) { startPinch(); return; }
    if (pointers.size > 2 || running) return;
    const base = {
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, id: e.pointerId, slop: tapSlop(e), touch: e.pointerType !== 'mouse', anchor: boardPoint(e.clientX, e.clientY),
    };
    // A press with a tapped stack or label shown closes it; on that same
    // stack, that is all it does (a drag still pans).
    if (peekAt?.tap) {
      const same = e.button === 0 && peekedAt(e.clientX, e.clientY);
      closePeek();
      if (same) { drag = { kind: 'pan', ...base, active: false, quiet: true }; return; }
    }
    const loc = board.locate(e.clientX, e.clientY);
    if (!loc) return;
    const key = hexKey(loc.at);
    const c = cellAt(key);
    // Ctrl-click (or ⌘-click) on an edge of the selected croupier opens the
    // port menu at once, as a long press does. (On a Mac a Ctrl-click can
    // come as a right click.)
    if ((e.ctrlKey || e.metaKey) && (e.button === 0 || e.button === 2) && !lift) {
      const side = selectedEdge(e.clientX, e.clientY);
      if (side !== null) {
        drag = { kind: 'pan', ...base, active: false, radial: true };
        openRadial(side, e.clientX, e.clientY);
        return;
      }
    }
    if (e.button === 2) {
      if (lift) { placeLift(); return; }
      if (tool) { setTool(null); return; }
      if (c) remove(key);
      return;
    }
    if (e.button === 1) { e.preventDefault(); drag = { kind: 'pan', ...base, active: true, middle: true }; return; }
    if (e.button !== 0) return;
    // A tap on a stack or a cut-short label shows it in full (a mouse hovers instead).
    const peekEl = e.target.closest?.('[data-peek]');
    if (peekEl && e.pointerType !== 'mouse') { drag = { kind: 'pan', ...base, active: false, peek: true }; return; }
    if (lift) {
      const item = lift.items.find((i) => hexKey(i.cell.at) === key);
      // On one of the group: a drag moves them all, a tap puts it down.
      if (item) { drag = { kind: 'group', ...base, active: false, item, from: loc.at, start: lift.items.map((i) => [...i.cell.at]) }; return; }
      const other = staying().find((x) => hexKey(x.at) === key);
      // Shift: a click on another croupier adds it too, a drag draws a box.
      if (e.shiftKey) { drag = { kind: 'box', ...base, active: false, ...(other ? { seed: key, add: key } : {}) }; return; }
      drag = { kind: 'pan', ...base, active: false, ...(other ? { add: key } : { putDown: true }) };
      holdBox(other ? key : undefined);
      return;
    }
    // Shift with a mouse: a click adds a croupier to a group (with the
    // selected one), a drag draws a box (taking in a croupier it starts on).
    if (e.shiftKey && e.pointerType === 'mouse') {
      drag = { kind: 'box', ...base, active: false, ...(c ? { seed: key, add: key } : {}) };
      return;
    }
    // An edge of the selected croupier: a tap points the active port there,
    // a long press opens the port menu.
    const edgeSide = selectedEdge(e.clientX, e.clientY);
    if (edgeSide !== null) { drag = { kind: 'pan', ...base, active: false, assign: edgeSide }; holdFor(edgeSide); return; }
    // Just past an edge, with a finger: a long press opens the port menu for
    // that side; anything else acts on the hex pressed, as below (only a
    // neighbour is selected when the finger lifts, not at once).
    const reachSide = base.touch ? selectedEdge(e.clientX, e.clientY, true) : null;
    // A croupier: a tap selects it, a drag moves it, a long press picks it
    // up (and a drag then grows a box from it).
    if (c) {
      if (reachSide !== null) {
        drag = { kind: 'move', key, ...base, active: false, selectLater: true };
        holdFor(reachSide);
        return;
      }
      if (tool && key !== selected) setTool(null);
      select(key);
      drag = { kind: 'move', key, ...base, active: false };
      holdBox(key);
      return;
    }
    // Opening Night's mahogany bar and floor safe (under [0, 0]–[1, 0]).
    if (hasBarSafe && barCovers(loc.at)) {
      if (!barMovable) {
        drag = { kind: 'pan', ...base, active: false };
        holdBox();
        return;
      }
      selectProp('bar');
      const which = hexKey(loc.at) === hexKey(barAt) ? 0 : 1;
      drag = { kind: 'bar', ...base, active: false, which, over: null };
      return;
    }
    if (hasBarSafe && !safeCovered() && key === '0,0') {
      selectProp('safe');
      drag = { kind: 'pan', ...base, active: false, quiet: true };
      return;
    }
    // Empty space: a tap places the tool's croupier, or opens the picker, on
    // a free hex (off the hexes it deselects); a drag pans; a long press
    // starts a box.
    const free = board.isBuildable(loc.at) && !barCovers(loc.at);
    const side = loc.dist > 0.45 ? loc.side : undefined;
    drag = {
      kind: 'pan', ...base, active: false, side,
      place: tool && free ? loc.at : null, pick: !tool && free && pickedAt !== key ? loc.at : null,
    };
    if (reachSide !== null) holdFor(reachSide); else holdBox();
  });
  svg.addEventListener('auxclick', (e) => e.preventDefault());
  // Ctrl+scroll with a croupier selected moves its active port along, one
  // port a notch (a trackpad's scroll adds up to notches). Only with the
  // Ctrl key really down: a trackpad pinch also comes as a Ctrl+wheel, and
  // zooms.
  let wheelPorts = 0;
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (pick) { closePicker(); renderBoard(); }
    if (e.ctrlKey && ctrlDown && selCell() && !lift) {
      const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1);
      if (Math.sign(dy) !== Math.sign(wheelPorts)) wheelPorts = 0;
      wheelPorts += dy;
      if (Math.abs(wheelPorts) >= 50) { cyclePort(Math.sign(wheelPorts)); wheelPorts = 0; }
      return;
    }
    board.zoomAt(e.clientX, e.clientY, Math.exp(Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 100) * 0.0022));
    updatePeek();
  }, { passive: false });
  function zoomCenter(f) {
    const r = svg.getBoundingClientRect();
    board.zoomAt(r.left + r.width / 2, r.top + r.height / 2, f);
  }
  svg.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !drag) { peekAt = { x: e.clientX, y: e.clientY }; updatePeek(); }
    if (drag?.kind === 'pinch') return;
    const loc = board.locate(e.clientX, e.clientY);
    const edgeSide = selectedEdge(e.clientX, e.clientY);
    const mouse = e.pointerType !== 'touch';
    const nh = edgeSide !== null ? { at: selCell().at, side: edgeSide, edge: true, mouse } : loc ? { at: loc.at, side: loc.side, edge: loc.dist > 0.45, mouse } : null;
    const same = hover && nh && hexKey(hover.at) === hexKey(nh.at) && hover.side === nh.side && hover.edge === nh.edge && hover.mouse === nh.mouse;
    if (!same) { hover = nh; if (!drag) renderBoard(); }
  });
  svg.addEventListener('pointerleave', (e) => {
    hover = null;
    if (e.pointerType === 'mouse') peekAt = null;
    if (!drag) renderBoard();
  });

  // Two fingers on the board: zoom by how far apart they move, pan with
  // their midpoint. Whatever the first finger was doing is dropped.
  function pinchState() {
    const [[ax, ay], [bx, by]] = [...pointers.values()];
    return { mx: (ax + bx) / 2, my: (ay + by) / 2, dist: Math.max(1, Math.hypot(ax - bx, ay - by)) };
  }
  function startPinch() {
    clearTimeout(drag?.hold);
    boxSel.className = 'box-select hidden';
    if (drag?.kind === 'move' || drag?.kind === 'new' || drag?.kind === 'bar') ghost.className = 'drag-ghost hidden';
    svg.classList.remove('panning');
    drag = { kind: 'pinch', ...pinchState() };
    hover = null;
    renderBoard();
  }

  function startPaletteDrag(e, name) {
    if (e.button !== 0 || running) return;
    e.preventDefault();
    drag = { kind: 'new', tool: name, x0: e.clientX, y0: e.clientY, active: false, id: e.pointerId, slop: tapSlop(e) };
  }
  const ghost = h('div', { class: 'drag-ghost hidden' });
  root.append(ghost);
  function onMove(e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) return;
    if (drag.kind === 'pinch') {
      if (pointers.size < 2) return;
      const p = pinchState();
      board.zoomAt(p.mx, p.my, drag.dist / p.dist);
      board.panBy(p.mx - drag.mx, p.my - drag.my);
      Object.assign(drag, p);
      updatePeek();
      return;
    }
    if (drag.id !== undefined && e.pointerId !== drag.id) return;
    // Still holding after the port menu opened: slide onto a port to pick it on release.
    if (drag.radial) { radialHover(e.clientX, e.clientY); return; }
    if (!drag.active && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > (drag.slop ?? 6)) { drag.active = true; clearTimeout(drag.hold); }
    if (!drag.active) return;
    if (drag.kind === 'box') {
      drag.x = e.clientX; drag.y = e.clientY;
      boxSel.classList.remove('armed');
      showMarquee(drag);
      return;
    }
    if (drag.kind === 'group') {
      // Snap to the hex under the pointer.
      const loc = dragLocate(drag, e);
      if (!loc) return;
      const dq = loc.at[0] - drag.from[0], dr = loc.at[1] - drag.from[1];
      lift.items.forEach((i, n) => { i.cell.at = [drag.start[n][0] + dq, drag.start[n][1] + dr]; });
      renderBoard();
      return;
    }
    if (drag.kind === 'bar') {
      const loc = dragLocate(drag, e);
      const overBoard = !!document.elementFromPoint(e.clientX, e.clientY)?.closest('svg.board');
      drag.over = overBoard && loc
        ? (drag.which === 1 ? [loc.at[0] - DIRS[barDir][0], loc.at[1] - DIRS[barDir][1]] : [...loc.at])
        : null;
      ghost.className = 'drag-ghost';
      ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      ghost.replaceChildren(token(null, { text: 'BAR', family: '#6a351d' }));
      renderBoard();
      return;
    }
    if (drag.kind === 'pan') {
      board.panBy(e.clientX - drag.x, e.clientY - drag.y);
      drag.x = e.clientX; drag.y = e.clientY;
      svg.classList.add('panning');
      updatePeek();
      return;
    }
    const loc = dragLocate(drag, e);
    const overBoard = document.elementFromPoint(e.clientX, e.clientY)?.closest('svg.board');
    const overPalette = !!document.elementFromPoint(e.clientX, e.clientY)?.closest('.palette');
    drag.over = overBoard && loc ? loc.at : null;
    drag.overSide = overBoard && loc && loc.dist > 0.45 ? loc.side : undefined;
    drag.overPalette = overPalette;
    const name = drag.kind === 'new' ? drag.tool : (cellAt(drag.key)?.kind === 'shoe' ? 'shoe' : cellAt(drag.key)?.fn);
    // (A player or desk dropped on the palette isn't removed.)
    const trash = overPalette && drag.kind === 'move' && !isMover(cellAt(drag.key));
    ghost.className = `drag-ghost${trash ? ' trash' : ''}`;
    ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
    ghost.replaceChildren(token(drag.kind === 'new' ? paletteSample(name) : cellAt(drag.key)),
    ...(trash ? [h('span', { class: 'ghost-t' }, 'remove')] : []));
    renderBoard();
  }
  function onUp(e) {
    const wasPinch = drag?.kind === 'pinch';
    pointers.delete(e.pointerId);
    if (wasPinch) {
      // One finger left: it carries on panning (lifting it doesn't count as a tap).
      const rest = [...pointers][0];
      drag = rest ? { kind: 'pan', id: rest[0], x0: rest[1][0], y0: rest[1][1], x: rest[1][0], y: rest[1][1], active: true } : null;
      return;
    }
    if (!drag || (drag.id !== undefined && e.pointerId !== drag.id)) return;
    const d = drag;
    drag = null;
    clearTimeout(d.hold);
    ghost.className = 'drag-ghost hidden';
    // (The press that opened the port menu leaves it open even if the browser cancels it.)
    if (e.type === 'pointercancel' && !d.radial) { svg.classList.remove('panning'); boxSel.className = 'box-select hidden'; renderBoard(); return; }
    if (d.radial) {
      // Released on a port: pick it (and close the menu); anywhere else the
      // menu stays open for a tap.
      const item = e.type === 'pointerup' && radialHover(e.clientX, e.clientY);
      if (item) pickRadial(item.dataset.port);
      return;
    }
    if (d.kind === 'box') {
      boxSel.className = 'box-select hidden';
      if (e.type !== 'pointerup') return;
      if (!d.active && d.add) liftMore(lift ? [d.add] : [selected, d.add]); // a Shift-click
      else boxSelect(d);
      return;
    }
    if (d.kind === 'group') {
      if (!d.active) dropMember(d.item);
      else renderAll();
      return;
    }
    if (d.kind === 'bar') {
      if (d.active && d.over && canBarStand(d.over, barDir)) moveBar(d.over, barDir);
      else renderBoard();
      return;
    }
    if (d.kind === 'pan') {
      svg.classList.remove('panning');
      if (d.active || d.quiet) return;
      if (d.peek) { peekAt = { x: e.clientX, y: e.clientY, tap: true }; updatePeek(); return; }
      if (d.add) { liftMore(lift ? [d.add] : [selected, d.add]); return; }
      if (d.putDown) { placeLift(); return; }
      if (d.assign !== undefined) { assign(d.assign); return; }
      if (d.place) { place(tool, d.place, d.side); return; }
      if (d.pick) { openPicker(d.pick, d.side); return; }
      dropSelection();
      return;
    }
    if (d.selectLater) { if (tool && d.key !== selected) setTool(null); select(d.key); }
    if (!d.active) {
      if (d.kind === 'new') setTool(tool === d.tool ? null : d.tool);
      return;
    }
    if (d.kind === 'move') {
      if (d.overPalette) remove(d.key);
      else if (d.over && hexKey(d.over) !== d.key) move(d.key, d.over);
    } else if (d.over) {
      place(d.tool, d.over, d.overSide);
    }
    renderBoard(); // clear the drop marker when nothing changed
  }
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);

  // ---------- port menu ----------
  // A long press (or a Ctrl-click) on an edge of a croupier opens a ring of
  // its ports around the press: pick one (tap it, or slide onto it and let go) to point it at
  // that side. Ports already pointing there are marked; picking one of those
  // sends it to the floor (unless it must point somewhere). Deal's entry adds
  // the side to its list. A Shift-click or a long press on a port does the
  // same but leaves the menu open, to point more ports there (sliding onto
  // one from the press that opened the menu always closes it: one change is
  // the usual case). The port under the pointer shows on the board
  // what picking it would do.
  const HOLD_MS = 300;
  let radialSide = null;
  // Taps on the menu count only once a press starts on it: lifting the finger
  // that opened it makes a touch screen click whatever is under it now (the
  // centre, which closes it).
  let radialArmed = false;
  // The port the pointer is on (for the board's preview), and the pending
  // long press on one: { port, timer }. A port toggled by a long press
  // ignores the click that ends that press.
  let radialHot = null, radialHold = null, radialSkip = null;
  // (Set while a port picked to keep the menu open is pointed: changes
  // otherwise close the menu.)
  let radialKeep = false;
  radial.addEventListener('pointerdown', () => { radialArmed = true; });
  radial.addEventListener('contextmenu', (e) => e.preventDefault());
  function radialOpen() { return radialSide !== null; }
  function holdFor(side) {
    const d = drag;
    d.hold = setTimeout(() => {
      if (drag !== d || d.active) return;
      d.radial = true;
      openRadial(side, d.x0, d.y0);
    }, HOLD_MS);
  }
  // Toggle a port after a long press on it, leaving the menu open.
  function holdRadial(p) {
    if (radialHold?.port === p) return;
    clearTimeout(radialHold?.timer);
    radialHold = p && {
      port: p,
      timer: setTimeout(() => { radialHold = null; radialSkip = p; pickRadial(p, { keep: true }); }, HOLD_MS),
    };
  }
  function openRadial(side, x, y) {
    const c = selCell();
    const ports = c ? portsOf(c) : [];
    if (!ports.length) return;
    radialSide = side;
    const n = ports.length;
    const ring = (n > 4 ? 64 : 54) * uiScale();
    const items = ports.map((p, i) => {
      const st = PORT_STYLE[p];
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return h('button', {
        class: `radial-item${st.input ? ' input' : ''}`, 'data-port': p, role: 'menuitem',
        style: {
          left: `${(Math.cos(a) * ring).toFixed(1)}px`, top: `${(Math.sin(a) * ring).toFixed(1)}px`,
          ...(st.input ? { color: st.color, borderColor: st.color } : { background: st.color }),
        },
        onclick: (e) => {
          if (!radialArmed) return;
          if (radialSkip === p) { radialSkip = null; return; }
          pickRadial(p, { keep: e.shiftKey });
        },
        onpointerdown: () => { radialSkip = null; holdRadial(p); },
        onpointerup: () => holdRadial(null),
        onpointerleave: () => { holdRadial(null); setRadialHot(null); },
        onpointerenter: () => setRadialHot(p),
      }, p === 'to' ? 'deal +' : st.label, h('span', { class: 'radial-tick' }, '✓'));
    });
    radialArmed = false;
    radialHot = null; radialSkip = null; holdRadial(null);
    radial.replaceChildren(h('button', { class: 'radial-hub', title: 'Close (Esc)', onclick: () => { if (radialArmed) closeRadial(); } }, h('b', {}, arrowEl(side)), h('span', {}, SIDE_NAMES[side])), ...items);
    markRadial();
    // Centred on the press, kept inside the board.
    const wrap = radial.parentElement.getBoundingClientRect();
    const m = ring + 34 * uiScale();
    const cx = Math.max(m, Math.min(wrap.width - m, x - wrap.left));
    const cy = Math.max(m, Math.min(wrap.height - m, y - wrap.top));
    radial.style.transform = `translate(${cx.toFixed(0)}px, ${cy.toFixed(0)}px)`;
    radial.className = 'radial';
    peekAt = null;
    hover = null; // no edge preview under the menu
    renderBoard();
  }
  // Tick the ports that point at the menu's side now.
  function markRadial() {
    const c = selCell(), side = radialSide;
    if (!c) return;
    for (const el of radial.querySelectorAll('.radial-item')) {
      const p = el.dataset.port, st = PORT_STYLE[p];
      const on = p === 'to' ? (c.out.to ?? []).includes(side) : getPort(c, p) === side;
      el.classList.toggle('on', on);
      el.title = p === 'to' ? `Add ${SIDE_NAMES[side]} to the deal list` : on ? (isRequired(c, p) ? `${st.label} already points ${SIDE_NAMES[side]}` : `${st.label}: back to the floor`) : `Point ${st.label} ${SIDE_NAMES[side]}`;
    }
  }
  function closeRadial() {
    if (!radialOpen()) return;
    radialSide = null;
    radialHot = null; holdRadial(null);
    radial.className = 'radial hidden';
    radial.replaceChildren();
    renderBoard();
  }
  function setRadialHot(p) {
    if (radialHot === p) return;
    radialHot = p;
    renderBoard();
  }
  // The port under (x, y), highlighted, or null.
  function radialHover(x, y) {
    const item = document.elementFromPoint(x, y)?.closest?.('.radial-item');
    radial.querySelectorAll('.radial-item').forEach((el) => el.classList.toggle('hot', el === item));
    const p = item?.dataset.port ?? null;
    setRadialHot(p);
    return item ?? null;
  }
  // What picking port p on the menu (side `side`) would make of cell c: a
  // changed copy, or null if it would change nothing.
  function afterPick(c, p, side) {
    const after = structuredClone(c);
    if (p === 'to') setPort(after, 'to', side);
    else if (getPort(c, p) !== side) setPort(after, p, side);
    else if (isRequired(c, p)) return null;
    else setPort(after, p, undefined);
    return after;
  }
  function pickRadial(p, { keep = false } = {}) {
    const c = selCell();
    const side = radialSide;
    if (!keep) closeRadial();
    if (!c || side === null) return;
    radialKeep = keep;
    try {
      if (p === 'to') assign(side, 'to');
      else if (getPort(c, p) === side) assign(isRequired(c, p) ? side : undefined, p, { advance: false });
      else assign(side, p, { advance: false });
    } finally { radialKeep = false; }
    if (keep && radialOpen()) { markRadial(); renderBoard(); }
  }
  // A press anywhere else on the page closes it (the board handles its own).
  // So does the croupier picker, on a press anywhere but one of its
  // croupiers: its own blank parts too.
  let lastPress = null; // the last press on the page: { id, type, target }
  function onDocDown(e) {
    lastPress = { id: e.pointerId, type: e.pointerType, target: e.target }; // (for the bars' buttons: see barButton)
    if (radialOpen() && !e.target.closest?.('.radial, svg.board')) closeRadial();
    if (pick && !e.target.closest?.('.picker-item, svg.board')) { closePicker(); renderBoard(); }
    hideTypeInfo();
  }
  document.addEventListener('pointerdown', onDocDown, true);

  // ---------- croupier picker ----------
  // A tap on an empty hex opens a grid of the floor's croupiers beside it;
  // picking one places it there (pointing its first port at the edge tapped,
  // if the tap was near one) and selects it.
  let pickerArmed = false; // as for the port menu: taps count once a press starts on it
  picker.addEventListener('pointerdown', () => { pickerArmed = true; });
  picker.addEventListener('contextmenu', (e) => e.preventDefault());
  function openPicker(at, side) {
    closeRadial();
    pick = { at, side };
    selected = null; activePort = null; dropDrafts();
    pickerArmed = false;
    picker.replaceChildren(
      h('div', { class: 'picker-head' }, side === undefined ? 'Place a croupier' : ['Place a croupier, first port ', arrowEl(side), ` ${SIDE_NAMES[side]}`]),
      h('div', { class: 'picker-grid', style: { gridTemplateColumns: `repeat(${Math.min(4, tools.length)}, 4rem)` } }, tools.map((name, i) => {
        const info = CROUPIERS[name];
        if (!info) return null;
        const item = h('button', {
          class: 'picker-item', 'data-tool': name, role: 'menuitem', 'aria-label': info.name,
          onclick: () => { if (pickerArmed && performance.now() >= noPickUntil) pickPlace(name); },
        },
        token(paletteSample(name)),
        h('span', { class: 'picker-name' }, info.name),
        i < 9 ? h('kbd', {}, String(i + 1)) : null);
        // What it does: on a long press (letting go doesn't place it), or with a mouse over it.
        let hold;
        item.addEventListener('pointerdown', (e) => {
          noPickUntil = -Infinity; // a new press: its own click counts
          if (e.pointerType !== 'mouse') hold = setTimeout(() => showTypeInfo(name, item), HOLD_MS);
        });
        item.addEventListener('pointerup', () => {
          clearTimeout(hold);
          if (typeInfo === item) { hideTypeInfo(); noPickUntil = performance.now() + 700; }
        });
        item.addEventListener('pointercancel', () => clearTimeout(hold));
        item.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') showTypeInfo(name, item); });
        item.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && typeInfo === item) hideTypeInfo(); });
        return item;
      }).filter(Boolean)));
    picker.className = 'picker';
    placePicker();
    renderBoard(); renderInspector();
  }
  // Beside the hex (below, above, right or left, whichever fits), in the board.
  function placePicker() {
    const m = svg.getScreenCTM();
    if (!m || !pick) return;
    const [hx, hy] = center(pick.at);
    const p = new DOMPoint(hx, hy).matrixTransform(m);
    const wrap = picker.parentElement.getBoundingClientRect();
    const cx = p.x - wrap.left, cy = p.y - wrap.top, r = R * m.a + 6;
    const pw = picker.offsetWidth, ph = picker.offsetHeight, W = wrap.width, H = wrap.height;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const spots = [
      [cy + r + ph <= H - 4, cx - pw / 2, cy + r], [cy - r - ph >= 4, cx - pw / 2, cy - r - ph],
      [cx + r + pw <= W - 4, cx + r, cy - ph / 2], [cx - r - pw >= 4, cx - r - pw, cy - ph / 2],
    ];
    const [, x, y] = spots.find(([ok]) => ok) ?? spots[0];
    picker.style.transform = `translate(${clamp(x, 4, W - pw - 4).toFixed(0)}px, ${clamp(y, 4, H - ph - 4).toFixed(0)}px)`;
  }
  // A croupier's details beside it in the picker (in the peek popover).
  let typeInfo = null;          // the picker item they show for
  let noPickUntil = -Infinity;  // a long press's release doesn't place it
  function showTypeInfo(name, el) {
    const info = CROUPIERS[name];
    typeInfo = el;
    peekKey = null;
    peek.replaceChildren(
      h('div', { class: 'roster-head' }, h('b', {}, info.name), h('span', { class: 'port-list' }, portsOf(sampleCell(name)).map(portTag))),
      h('div', { class: 'roster-desc' }, info.desc));
    peek.className = 'peek type-info';
    // Above the croupier (below if there's no room), in the board.
    const wrap = peek.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect();
    const pw = peek.offsetWidth, ph = peek.offsetHeight;
    let y = r.top - wrap.top - ph - 6;
    if (y < 4) y = r.bottom - wrap.top + 6;
    const x = Math.max(4, Math.min(wrap.width - pw - 4, r.left + r.width / 2 - wrap.left - pw / 2));
    peek.style.transform = `translate(${x.toFixed(0)}px, ${Math.max(4, Math.min(wrap.height - ph - 4, y)).toFixed(0)}px)`;
  }
  function hideTypeInfo() {
    if (!typeInfo) return;
    typeInfo = null;
    peek.className = 'peek hidden';
  }
  function closePicker() {
    hideTypeInfo();
    if (!pick) return;
    pick = null;
    picker.className = 'picker hidden';
    picker.replaceChildren();
  }
  function pickPlace(name) {
    const at = pick?.at, side = pick?.side;
    closePicker();
    if (at) place(name, at, side); else renderBoard();
  }

  // ---------- groups ----------
  // A box drawn on the floor (long press on the bare floor, then drag; or
  // Shift-drag with a mouse) picks up the croupiers — and any movable player
  // or chip desk — in it. A picked-up group floats: drag one of them to move
  // them all, turn them, or (when no player or desk is in the group) copy or
  // delete them; a tap on one of them puts that one down, a tap on another
  // cell adds it. Put down (✓, Enter, Esc, a tap elsewhere on the floor, or
  // doing anything else), they take the place of any croupier under them;
  // croupiers off the floor (shown red) are deleted, while a player or desk
  // off the floor or on another player or desk settles onto the nearest empty
  // hex after everything else is placed. Putting them down is one undo step.
  // The cells left where they were (not the ones picked up).
  function staying() {
    if (!lift) return cells;
    const srcs = new Set(lift.items.map((i) => i.src));
    return cells.filter((c) => !srcs.has(c));
  }
  const liftHasMover = () => !!lift?.items.some((i) => isMover(i.cell));
  function liftTitle() {
    const n = lift.items.length;
    if (!liftHasMover()) return `${n} croupier${n === 1 ? '' : 's'}`;
    return n === 1 ? infoFor(lift.items[0].cell).name : `${n} picked up`;
  }
  const liftHexes = () => new Set(lift.items.map((i) => hexKey(i.cell.at)));
  const stayMoverAt = (at) => staying().some((c) => isMover(c) && hexKey(c.at) === hexKey(at));
  // Picked-up croupiers' hexes that are off the floor (or on a stationary
  // player, desk, or the mahogany bar): they are deleted when put down. Movers are never deleted.
  const liftOff = () => new Set(
    lift.items.filter((i) => !isMover(i.cell))
      .map((i) => i.cell.at)
      .filter((at) => !board.isBuildable(at) || barCovers(at) || stayMoverAt(at))
      .map(hexKey),
  );
  // The croupiers the group would replace if put down: hex key -> croupier.
  function liftCovers() {
    const stay = new Map(staying().filter((c) => !isMover(c)).map((c) => [hexKey(c.at), c]));
    return new Map(lift.items.filter((i) => !isMover(i.cell) || board.canMoverStand(i.cell, i.cell.at))
      .map((i) => hexKey(i.cell.at)).filter((k) => stay.has(k)).map((k) => [k, stay.get(k)]));
  }
  // Picked-up movers that can't go where they float (off the floor, out of
  // their room, or on another player or desk): they settle onto the nearest
  // empty hex in their room when put down.
  function liftNudged() {
    return new Set(
      lift.items.filter((i) => isMover(i.cell) && (!board.canMoverStand(i.cell, i.cell.at) || stayMoverAt(i.cell.at)))
        .map((i) => hexKey(i.cell.at)),
    );
  }
  // Pick up these cells (hex keys; any missing are skipped), adding them to
  // the group already up.
  function liftMore(keys) {
    const items = [...(lift?.items ?? [])];
    const have = new Set(items.map((i) => i.src));
    const covered = lift ? liftHexes() : new Set();
    for (const k of keys) {
      const src = k && cellAt(k);
      if (!src || have.has(src) || covered.has(k)) continue;
      have.add(src);
      items.push({ src, cell: structuredClone(src) });
    }
    if (!items.length) return;
    leavePlay(); resetSim(); closePicker(); closeRadial();
    lift = { items };
    tool = null; selected = null; selectedProp = null; activePort = null; dropDrafts();
    renderAll();
  }
  // Nearest hex in `allowed` not in `taken` to `targetAt` (Euclidean board
  // distance; ties broken toward `srcAt`).
  function nearestFree(targetAt, taken, srcAt, allowed = board.floorKeys) {
    if (allowed.has(hexKey(targetAt)) && !taken.has(hexKey(targetAt))) return [...targetAt];
    const [tx, ty] = center(targetAt);
    const [sx, sy] = srcAt ? center(srcAt) : [tx, ty];
    let best = null, bestD = Infinity, bestS = Infinity;
    for (const k of allowed) {
      if (taken.has(k)) continue;
      const cand = k.split(',').map(Number);
      const [cx, cy] = center(cand);
      const d = (cx - tx) ** 2 + (cy - ty) ** 2;
      const sd = (cx - sx) ** 2 + (cy - sy) ** 2;
      if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && sd < bestS - 1e-6)) {
        best = cand; bestD = d; bestS = sd;
      }
    }
    return best ?? [...(srcAt ?? targetAt)];
  }
  // The same cells, in any order.
  const sameCells = (a, b) => JSON.stringify(a.map((c) => JSON.stringify(c)).sort()) === JSON.stringify(b.map((c) => JSON.stringify(c)).sort());
  // Put down `placeItems` where they are, discard any other items from the
  // current floating selection (deleting their croupiers), and set the
  // floating selection to `nextItems` (each `{ src, cell }`, where `src` is a
  // cell currently in `cells` or null). Any change to `cells` is one undo step:
  // items on a buildable hex with no stationary mover take that hex (replacing
  // any croupier under them; off-floor croupiers are deleted), then any movers
  // that couldn't land (off the floor, out of their room, or over a stationary
  // mover) settle onto the nearest empty hex where they may stand.
  function applyLift(placeItems, nextItems) {
    const oldSrcs = new Set((lift?.items ?? []).map((i) => i.src).filter(Boolean));
    const nextSrcs = new Set(nextItems.map((i) => i.src).filter(Boolean));
    const stay = cells.filter((c) => !oldSrcs.has(c) && !nextSrcs.has(c));
    const stayMovers = stay.filter(isMover);
    const stayMoverHexes = new Set(stayMovers.map((c) => hexKey(c.at)));
    const stayCroupiers = stay.filter((c) => !isMover(c));
    const croupierItems = placeItems.filter((i) => !isMover(i.cell));
    const moverItems = placeItems.filter((i) => isMover(i.cell));
    const restMovers = nextItems.filter((i) => isMover(i.cell));
    const directMovers = [], displacedMovers = [], directMoverHexes = new Set();
    for (const m of moverItems) {
      const k = hexKey(m.cell.at);
      if (board.canMoverStand(m.cell, m.cell.at) && !stayMoverHexes.has(k) && !directMoverHexes.has(k)) {
        directMoverHexes.add(k);
        directMovers.push(m.cell);
      } else {
        displacedMovers.push(m);
      }
    }
    const placedCroupiers = croupierItems.map((i) => i.cell)
      .filter((c) => board.isBuildable(c.at) && !barCovers(c.at) && !stayMoverHexes.has(hexKey(c.at)) && !directMoverHexes.has(hexKey(c.at)));
    const overwritten = new Set([...directMoverHexes, ...placedCroupiers.map((c) => hexKey(c.at))]);
    const keptStayCroupiers = stayCroupiers.filter((c) => !overwritten.has(hexKey(c.at)));
    // Guarantee every displaced or still-floating mover has a free hex where it may stand.
    const allMovers = [...stayMovers, ...moverItems.map((i) => i.cell), ...restMovers.map((i) => i.cell)];
    const rooms = level.stayInRoom
      ? [...new Map(allMovers.map((m) => { const r = moverFloor(level, m, board.floorKeys); return [[...r].sort().join(';'), r]; })).values()]
      : [board.floorKeys];
    for (const room of rooms) {
      const sample = [...room][0];
      const moversInRoom = sample ? allMovers.filter((m) => moverFloor(level, m, board.floorKeys).has(sample)).length : 0;
      const maxInRoom = room.size - moversInRoom;
      const countInRoom = () => keptStayCroupiers.filter((c) => room.has(hexKey(c.at))).length
        + placedCroupiers.filter((c) => room.has(hexKey(c.at))).length;
      for (let i = placedCroupiers.length - 1; i >= 0 && countInRoom() > maxInRoom; i--) {
        if (room.has(hexKey(placedCroupiers[i].at))) placedCroupiers.splice(i, 1);
      }
    }
    const taken = new Set([...stayMovers, ...directMovers, ...keptStayCroupiers, ...placedCroupiers].map((c) => hexKey(c.at)));
    const nudgedMovers = [];
    for (const m of displacedMovers) {
      m.cell.at = nearestFree(m.cell.at, taken, m.src?.at, moverFloor(level, m.cell, board.floorKeys));
      taken.add(hexKey(m.cell.at));
      nudgedMovers.push(m.cell);
    }
    const keptRestSrcs = [];
    const srcUpdates = [];
    for (const r of restMovers) {
      if (!r.src) continue;
      const at = nearestFree(r.src.at, taken, undefined, moverFloor(level, r.src, board.floorKeys));
      const nextSrc = hexKey(at) === hexKey(r.src.at) ? r.src : { ...structuredClone(r.src), at };
      taken.add(hexKey(nextSrc.at));
      keptRestSrcs.push(nextSrc);
      if (nextSrc !== r.src) srcUpdates.push([r, nextSrc]);
    }
    for (const r of nextItems) {
      if (isMover(r.cell) || !r.src) continue;
      if (taken.has(hexKey(r.src.at))) srcUpdates.push([r, null]);
      else { taken.add(hexKey(r.src.at)); keptRestSrcs.push(r.src); }
    }
    const next = [...stayMovers, ...keptStayCroupiers, ...placedCroupiers, ...directMovers, ...nudgedMovers, ...keptRestSrcs];
    lift = nextItems.length ? { items: nextItems } : null;
    if (!sameCells(next, cells)) {
      commit(() => {
        for (const [r, s] of srcUpdates) r.src = s;
        cells = next;
      });
    } else {
      for (const [r, s] of srcUpdates) r.src = s;
      renderAll();
    }
  }
  function putDown(items) {
    applyLift(items, lift.items.filter((i) => !items.includes(i)));
  }
  // A tap on one of the group puts it down.
  function dropMember(item) { putDown([item]); }
  // Put the whole group down (with any other action, too).
  function placeLift() { if (lift) putDown(lift.items); }
  function deleteLift() {
    if (!lift || liftHasMover()) return;
    const keep = staying();
    lift = null;
    if (keep.length !== cells.length) commit(() => { cells = keep; });
    else renderAll();
  }
  // Cut: delete floating croupiers, drop any floating players and chip desks.
  function cutLift() {
    if (!lift) return;
    applyLift(lift.items.filter((i) => isMover(i.cell)), []);
  }
  // Paste: replace the floating selection with `pasted` (matching players and
  // chip desks are lifted from this floor and moved; any old floating players
  // or chip desks without a new location are dropped).
  function pasteCells(pasted) {
    leavePlay(); resetSim(); closePicker(); closeRadial();
    tool = null; selected = null; selectedProp = null; activePort = null; dropDrafts();
    const nextItems = pasted.map((cell) => {
      if (!isMover(cell)) return { src: null, cell };
      const f = homeOf(level, cell);
      const src = cells.find((c) => isMover(c) && homeOf(level, c) === f);
      return { src, cell };
    });
    const nextSrcs = new Set(nextItems.map((i) => i.src).filter(Boolean));
    const dropMovers = lift ? lift.items.filter((i) => isMover(i.cell) && !nextSrcs.has(i.src)) : [];
    applyLift(dropMovers, nextItems);
  }
  const shiftLift = (dq, dr) => { for (const { cell } of lift.items) cell.at = [cell.at[0] + dq, cell.at[1] + dr]; };
  function moveLift(dq, dr) { shiftLift(dq, dr); renderAll(); }
  // Turn or mirror the group about the hex nearest its middle: positions and
  // every side (not facing: see croupiers.js).
  function transformLift(moveAt, change) {
    if (!lift) return;
    const n = lift.items.length;
    const pivot = axialRound(lift.items.reduce((a, i) => a + i.cell.at[0], 0) / n, lift.items.reduce((a, i) => a + i.cell.at[1], 0) / n);
    for (const { cell } of lift.items) { cell.at = moveAt(cell.at, pivot); change(cell); }
    renderAll();
  }
  const turnLift = (k) => transformLift((at, p) => rotateAt(at, p, k), (c) => rotateCell(c, k));
  const mirrorLift = () => transformLift(mirrorAt, mirrorCell);
  const flipLift = () => transformLift(flipAt, flipCell);
  // One selected croupier (or player): turned or mirrored where it is.
  function changeSel(change) {
    const c = selCell();
    if (c && portsOf(c).length) commit(() => change(c));
  }
  // Copy: put the group down where it is (as ✓ does), and pick up a copy of
  // it, nudged to the nearest place where it is all on the floor and covers
  // no croupier (if there is one near); again and again, to stamp out more.
  // A selected croupier: pick up a copy of it, the same way.
  function copyLift() {
    if (!lift || liftHasMover()) return;
    const copies = lift.items.map((i) => structuredClone(i.cell));
    placeLift();
    liftCopies(copies);
  }
  function copySel() {
    const c = selCell();
    if (!c || isMover(c)) return;
    select(null);
    liftCopies([structuredClone(c)]);
  }
  function liftCopies(copies) {
    leavePlay(); resetSim(); closePicker(); closeRadial();
    tool = null; activePort = null;
    lift = { items: copies.map((cell) => ({ src: null, cell })) };
    const fits = () => {
      const taken = new Set(cells.map((c) => hexKey(c.at)));
      return lift.items.every((i) => board.isBuildable(i.cell.at) && !barCovers(i.cell.at) && !taken.has(hexKey(i.cell.at)));
    };
    nudge: for (let dist = 1; dist <= 6; dist++) {
      for (const [dq, dr] of DIRS) {
        shiftLift(dq * dist, dr * dist);
        if (fits()) break nudge;
        shiftLift(-dq * dist, -dr * dist);
      }
    }
    renderAll();
  }
  // A touch on these acts when the finger lifts off the button: a browser
  // can drop the click of the first tap after a long-press drag (the box).
  // They act only on a press that started on them: a finger can lift off
  // one that wasn't there when it pressed. (A tap on a croupier shows its
  // bar, which can be under the finger; and selecting draws the floor
  // again, so the finger's lift is no longer held by what it pressed. ⧉ on
  // one croupier swaps its bar for the group's, with its own ⧉ in about the
  // same place.) The click after a tap goes to whatever is under the finger
  // by then, so a click acts only from a mouse (or the keyboard).
  const barButton = (attrs, label, fn) => {
    const b = h('button', attrs, label);
    const pressed = (e) => lastPress?.id === e.pointerId && b.contains(lastPress.target);
    // A click leaves the focus where it was, so Enter or Space after it is
    // a key for the floor, not another press of the button.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' || b.disabled || !pressed(e)) return;
      fn();
    });
    b.addEventListener('click', (e) => {
      if (b.disabled) return;
      if (e.detail === 0 || (lastPress?.type === 'mouse' && b.contains(lastPress.target))) fn();
    });
    return b;
  };
  liftBar.append(
    h('span', { class: 'lift-n' }),
    barButton({ title: 'Turn anticlockwise ([)', 'aria-label': 'Turn anticlockwise', 'data-act': 'ccw' }, '⟲', () => turnLift(-1)),
    barButton({ title: 'Turn clockwise (])', 'aria-label': 'Turn clockwise', 'data-act': 'cw' }, '⟳', () => turnLift(1)),
    barButton({ title: 'Mirror left to right (M)', 'aria-label': 'Mirror left to right', 'data-act': 'mirror' }, '⇋', () => mirrorLift()),
    barButton({ title: 'Mirror top to bottom (Shift+M)', 'aria-label': 'Mirror top to bottom', 'data-act': 'flip' }, flipIcon(), () => flipLift()),
    barButton({ title: 'Put them down here, and pick up a copy', 'aria-label': 'Copy', 'data-act': 'copy' }, '⧉', () => copyLift()),
    barButton({ title: 'Delete them (Delete)', 'aria-label': 'Delete', 'data-act': 'delete' }, '🗑', () => deleteLift()),
    barButton({ class: 'ok', title: 'Put them down here (Enter)', 'aria-label': 'Put down', 'data-act': 'place' }, '✓', () => placeLift()));
  selBar.append(
    h('span', { class: 'lift-n' }),
    barButton({ title: 'Turn anticlockwise ([)', 'aria-label': 'Turn anticlockwise', 'data-act': 'ccw' }, '⟲', () => {
      if (selectedProp === 'safe') turnSafe('L');
      else if (selectedProp === 'bar') rotateBar(-1);
      else changeSel((c) => rotateCell(c, -1));
    }),
    barButton({ title: 'Turn clockwise (])', 'aria-label': 'Turn clockwise', 'data-act': 'cw' }, '⟳', () => {
      if (selectedProp === 'safe') turnSafe('R');
      else if (selectedProp === 'bar') rotateBar(1);
      else changeSel((c) => rotateCell(c, 1));
    }),
    barButton({ title: 'Mirror left to right, ports and all (M)', 'aria-label': 'Mirror left to right', 'data-act': 'mirror' }, '⇋', () => changeSel(mirrorCell)),
    barButton({ title: 'Mirror top to bottom, ports and all (Shift+M)', 'aria-label': 'Mirror top to bottom', 'data-act': 'flip' }, flipIcon(), () => changeSel(flipCell)),
    barButton({ title: 'Pick up a copy of it', 'aria-label': 'Copy', 'data-act': 'copy' }, '⧉', () => copySel()),
    barButton({ title: 'Remove it (Delete)', 'aria-label': 'Remove', 'data-act': 'delete' }, '🗑', () => { if (selected) remove(selected); }),
    barButton({ class: 'ok', title: 'Done: deselect it (Esc)', 'aria-label': 'Done', 'data-act': 'done' }, '✓', () => dropSelection()));
  function renderLiftBar() {
    const c = lift ? null : selCell();
    const prop = lift || c ? null : selectedProp;
    selBar.classList.toggle('hidden', !c && !prop);
    if (c) selBar.querySelector('.lift-n').textContent = infoFor(c).name;
    else if (prop) selBar.querySelector('.lift-n').textContent = prop === 'safe' ? 'Floor safe' : 'Mahogany bar';
    // A player or desk can't be copied or removed; a desk has no sides to turn.
    for (const act of ['copy', 'delete']) selBar.querySelector(`[data-act="${act}"]`).classList.toggle('hidden', !!prop || (!!c && isMover(c)));
    for (const act of ['mirror', 'flip']) selBar.querySelector(`[data-act="${act}"]`).classList.toggle('hidden', !!prop || c?.kind === 'payout');
    const canTurn = (prop === 'bar' && barMovable) || (prop === 'safe' && !safeOpen) || (!!c && c.kind !== 'payout');
    for (const act of ['ccw', 'cw']) selBar.querySelector(`[data-act="${act}"]`).classList.toggle('hidden', !canTurn);
    liftBar.classList.toggle('hidden', !lift);
    if (!lift) return;
    const covers = liftCovers().size, hasMover = liftHasMover();
    const copyBtn = liftBar.querySelector('[data-act="copy"]');
    const delBtn = liftBar.querySelector('[data-act="delete"]');
    copyBtn.disabled = hasMover;
    copyBtn.title = hasMover ? 'Players and chip desks can\'t be copied' : 'Put them down here, and pick up a copy';
    delBtn.disabled = hasMover;
    delBtn.title = hasMover ? 'Players and chip desks can\'t be deleted' : 'Delete them (Delete)';
    liftBar.querySelector('.lift-n').replaceChildren(liftTitle(),
      covers ? h('span', { class: 'lift-covers', title: 'Put down here, they replace the croupiers marked' }, `replaces ${covers}`) : '');
    liftBar.classList.toggle('bad', liftOff().size > 0);
  }
  // The box being drawn, in client coordinates.
  function showMarquee(d) {
    const wrap = boxSel.parentElement.getBoundingClientRect();
    const x = Math.min(d.x0, d.x) - wrap.left, y = Math.min(d.y0, d.y) - wrap.top;
    Object.assign(boxSel.style, { transform: `translate(${x}px, ${y}px)`, width: `${Math.abs(d.x - d.x0)}px`, height: `${Math.abs(d.y - d.y0)}px` });
    boxSel.className = 'box-select';
  }
  // Pick up the cells whose middles are in the box (adding to a group already up).
  function boxSelect(d) {
    boxSel.className = 'box-select hidden';
    const m = svg.getScreenCTM();
    if (!m) return;
    const [x0, x1] = [Math.min(d.x0, d.x), Math.max(d.x0, d.x)], [y0, y1] = [Math.min(d.y0, d.y), Math.max(d.y0, d.y)];
    // (Not those under the group: they are hidden.)
    const covered = lift ? liftHexes() : new Set();
    const inBox = staying().filter((c) => {
      const p = new DOMPoint(...center(c.at)).matrixTransform(m);
      return p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1 && !covered.has(hexKey(c.at));
    }).map((c) => hexKey(c.at));
    liftMore([d.seed, ...inBox]);
  }
  // A long press (off the selected croupier's edges) starts a box, taking
  // in the croupier pressed on (`seed`), if any. On a touch screen: a mouse
  // Shift-drags, and a slow click should still be a click.
  function holdBox(seed) {
    const d = drag;
    if (!d.touch) return;
    d.hold = setTimeout(() => {
      if (drag !== d || d.active) return;
      Object.assign(d, { kind: 'box', active: true, seed });
      closePicker();
      showMarquee(d);
      boxSel.classList.add('armed');
    }, HOLD_MS);
  }

  // ---------- keyboard ----------
  // The selected croupier's active port: the next one (dir 1) or the one
  // before (-1).
  function cyclePort(dir) {
    const c = selCell(), ports = c ? portsOf(c) : [];
    if (!ports.length) return;
    const i = ports.indexOf(activePort);
    activePort = ports[(i + ports.length + dir) % ports.length];
    renderBoard(); renderInspector();
  }
  // Whether the Ctrl key is down (for Ctrl+scroll: see the board's wheel).
  let ctrlDown = false;
  function onCtrl(e) { if (e.key === 'Control') ctrlDown = e.type === 'keydown'; }
  function ctrlUp() { ctrlDown = false; }
  document.addEventListener('keydown', onCtrl, true);
  document.addEventListener('keyup', onCtrl, true);
  window.addEventListener('blur', ctrlUp);
  function onKey(e) {
    if (e.defaultPrevented || e.target.closest?.('input, textarea, select, .list-field') || dialogOpen() || coach.blocking()) return;
    if (modal.firstChild) {
      if (e.key === 'Escape') { modal.replaceChildren(); coach.relight(); }
      return;
    }
    if (ctx.helpOpen()) return;
    const onControl = !!e.target.closest?.('button, a, summary, [role="button"], [role="menuitem"]');
    const k = e.key;
    const lower = k.length === 1 ? k.toLowerCase() : k;
    if ((e.ctrlKey || e.metaKey) && lower === 'z') {
      e.preventDefault();
      if (e.shiftKey) redoStep(); else undoStep();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && lower === 'y') {
      e.preventDefault();
      redoStep();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && lower === 'a') {
      e.preventDefault();
      if (!running) liftMore(cells.map((c) => hexKey(c.at)));
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === ' ') { if (onControl) return; e.preventDefault(); if (playing) stop(); else play(); return; }
    if (k === '.') { e.preventDefault(); stop(); stepOnce(); return; }
    if (k === ',') { e.preventDefault(); back(); return; }
    if (lower === 'r') { leavePlay(); resetSim(); renderAll(); return; }
    if (k === '+' || k === '=') { zoomCenter(1 / 1.25); return; }
    if (k === '-') { zoomCenter(1.25); return; }
    if (k === '0') { board.fit(); return; }
    if (lower === 'f') { speed = (speed + 1) % SPEEDS.length; renderTransport(); return; }
    if (lower === 'h') { ctx.help(); return; }
    if (running) return;
    // A picked-up group: direction keys move it a hex, [ ] turn it, M and
    // Shift+M mirror it, Enter or Esc puts it down, Delete deletes it.
    if (lift) {
      if (k === 'Escape' || (k === 'Enter' && !onControl)) placeLift();
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); deleteLift(); }
      else if (k === '[' || k === ']') turnLift(k === ']' ? 1 : -1);
      else if (lower === 'm') { if (e.shiftKey) flipLift(); else mirrorLift(); }
      else if (lower in SIDE_KEYS) moveLift(...DIRS[SIDE_KEYS[lower]]);
      return;
    }
    if (k === 'Escape') {
      if (pick) { closePicker(); renderBoard(); } else if (radialOpen()) closeRadial(); else if (tool) setTool(null); else dropSelection();
      return;
    }
    if (selectedProp === 'safe' && !safeOpen) {
      if (k === '[' || k === ']') { e.preventDefault(); turnSafe(k === ']' ? 'R' : 'L'); return; }
    }
    if (selectedProp === 'bar' && barMovable) {
      if (k === '[' || k === ']') { e.preventDefault(); rotateBar(k === ']' ? 1 : -1); return; }
      if (lower in SIDE_KEYS || k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault();
        const [dq, dr] = k === 'ArrowLeft' ? [-1, 0] : k === 'ArrowRight' ? [1, 0] : DIRS[SIDE_KEYS[lower]];
        const next = [barAt[0] + dq, barAt[1] + dr];
        if (canBarStand(next, barDir)) moveBar(next, barDir);
        return;
      }
    }
    if (k === 'Delete' || k === 'Backspace') { if (selected) { e.preventDefault(); remove(selected); } return; }
    // A number: with the picker open, place that croupier there; with the
    // pointer on an empty hex, place it there (pointing at the edge pointed
    // at); otherwise pick it up as the palette tool.
    if (/^[1-9]$/.test(k)) {
      const name = tools[Number(k) - 1];
      if (!name) return;
      if (pick) pickPlace(name);
      else if (hover && board.isBuildable(hover.at) && !barCovers(hover.at) && !cellAt(hexKey(hover.at))) place(name, hover.at, hover.edge ? hover.side : undefined);
      else setTool(tool === name ? null : name);
      return;
    }
    const c = selCell();
    if (!c) return;
    // [ ] turn the selected croupier (all its sides) a sixth of a turn; M
    // mirrors it left to right, Shift+M top to bottom.
    if ((k === '[' || k === ']') && portsOf(c).length) { commit(() => rotateCell(c, k === ']' ? 1 : -1)); return; }
    if (lower === 'm' && portsOf(c).length) { commit(() => (e.shiftKey ? flipCell : mirrorCell)(c)); return; }
    if (k === 'Tab') {
      if (portsOf(c).length > 1 && !onControl) { e.preventDefault(); cyclePort(e.shiftKey ? -1 : 1); }
      return;
    }
    if (lower in SIDE_KEYS) { assign(SIDE_KEYS[lower]); return; }
    if (lower === 'x' && activePort) {
      if (activePort === 'to') { if (listUi?.key === hexKey(c.at)) listUi.field.setText(''); else commit(() => { c.out.to = []; }); }
      else assign(undefined);
    }
  }
  document.addEventListener('keydown', onKey);

  // ---------- clipboard (cut / copy / paste) ----------
  // Uses the browser's native copy, cut and paste events (Ctrl/Cmd+C/X/V and
  // the Edit menu): synchronous access to clipboardData without permission
  // prompts. Cut and copy act only on the floating selection; paste forms a
  // new floating selection (replacing any existing one) when the clipboard
  // holds one of our JSON objects.
  function clipboardBlocked(e) {
    return e.defaultPrevented || !!e.target?.closest?.('input, textarea, select, .list-field')
      || !!e.target?.isContentEditable || dialogOpen() || coach.blocking()
      || !!modal.firstChild || ctx.helpOpen() || running;
  }
  function onCopy(e) {
    if (clipboardBlocked(e) || !lift || !e.clipboardData) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', serializeClipboardCells(lift.items.map((i) => i.cell)));
  }
  function onCut(e) {
    if (clipboardBlocked(e) || !lift || !e.clipboardData) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', serializeClipboardCells(lift.items.map((i) => i.cell)));
    cutLift();
  }
  function onPaste(e) {
    if (clipboardBlocked(e) || !e.clipboardData) return;
    const res = parseClipboardCells(e.clipboardData.getData('text/plain'), level, { specials });
    if (!res) return;
    e.preventDefault();
    const notice = pasteNotice(res);
    if (res.cells?.length) pasteCells(res.cells);
    if (notice) showToast(notice.text, notice.kind);
  }
  document.addEventListener('copy', onCopy);
  document.addEventListener('cut', onCut);
  document.addEventListener('paste', onPaste);

  renderAll();
  // Opened to load one of the floor's saved solutions (a point clicked on
  // its chart in the floors list): loaded as from the solutions list, so the
  // machine that was here is an undo away.
  const picked = ctx.takeSolution?.(level.id);
  if (picked != null) loadSolution(picked);
  void R;

  return () => {
    stop();
    left = true;
    endCelebration?.();
    unwatchSize();
    clearTimeout(safeOpenTimer);
    coach.destroy();
    perf?.destroy();
    ghost.remove();
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onUp);
    document.removeEventListener('pointerdown', onDocDown, true);
    cancelAnimationFrame(animRaf);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keydown', onCtrl, true);
    document.removeEventListener('keyup', onCtrl, true);
    document.removeEventListener('copy', onCopy);
    document.removeEventListener('cut', onCut);
    document.removeEventListener('paste', onPaste);
    window.removeEventListener('blur', ctrlUp);
  };
}

// Mirror top to bottom: the left-to-right mirror's arrows, stood on end.
const flipIcon = () => h('span', { class: 'flip-icon', 'aria-hidden': 'true' }, '⇋');

// Single-step icons: one triangle and a bar (not the double-triangle skip icons).
function icon(kind) {
  const path = kind === 'step' ? 'M5 3 L13 9 L5 15 Z M14 3 h2.5 v12 H14 Z' : 'M13 3 L5 9 L13 15 Z M1.5 3 h2.5 v12 H1.5 Z';
  return s('svg', { class: 'tp-icon', viewBox: '0 0 18 18', width: 16, height: 16, 'aria-hidden': 'true' },
    s('path', { d: path, fill: 'currentColor' }));
}
