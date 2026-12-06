// Credits screen (#/credits): runs the player's own Solitaire machine live to
// decode the opening credits (cards on top, letters below), then scrolls the
// machine off the top of the screen while every credit line — and a closing
// "Thanks for playing" — deals and flips its own 52-letter cards into view.
import { h, s, cardEl, cardLetter, letterCard, handEl, uiScale } from './dom.js';
import { Board, R, center } from './board.js';
import { Floor } from '../engine.js';
import { RANKS, fullDeck, shuffled, rng } from '../cards.js';
import { fixedOf, isMover, toSpec, validateCells } from '../score.js';
import { findLevel } from './catalog.js';
import { markEpilogueSeen } from './model.js';
import { parMachine } from './dev.js';

// Playtesters credited in the roll (replace TBD placeholders as replies arrive).
export const PLAYTESTERS = [
  'spectral',
  'Richard Trieu (The Sinister Richard)',
  '[playtester 3 — TBD]',
  '[playtester 4 — TBD]',
];

// Opening lines decoded live from the Solitaire machine: rows of words.
// Phase 1 holds on screen while the first SCROLL_AFTER letters decode; then
// the reel begins scrolling while the machine decodes the third row and rolls
// off the top of the viewport.
export const DECODED_ROWS = [
  { cls: 'title', words: ['Stacked', 'Deck'] },
  { cls: 'byline', words: ['by', 'Richard', 'Smith'] },
  { cls: 'built', words: ['Built', 'using', 'Claude', 'and', 'Gemini'] },
];
const SCROLL_AFTER = 25;     // 'StackedDeckbyRichardSmith'.length
const TAIL_TEXT = 'TheHouseAlwaysWins';
const KEY_SEED = 9;
const STEPS_PER_SEC = 780;   // ~3 letters/sec on the reference machine
const SCROLL_PX_SEC = 54;    // design-size px/sec once scrolling starts
const SCROLL_PAUSE_MS = 900; // pause after 'by Richard Smith' finishes before scrolling
const ROLL_STEP_SEC = 0.028; // card-flip cadence per visible roll line (~36 chars/sec)

// Self-contained 52-letter Solitaire helpers (matching src/levels/bonus.js):
// clubs 1-13 = A-M, diamonds 14-26 = N-Z, hearts 27-39 = a-m, spades 40-52 = n-z.
const solValue = (c) => (c === '?' || c === '??' ? 53 : 'CDHS'.indexOf(c[1]) * 13 + RANKS.indexOf(c[0]) + 1);
const cardOfLetter = (n) => RANKS[(n - 1) % 13] + 'CDHS'[Math.floor((n - 1) / 13)];
const letterNumOf = (ch) => { const c = ch.charCodeAt(0); return c <= 90 ? c - 64 : c - 70; };
function moveDown(deck, card, n) {
  const i = deck.indexOf(card);
  deck.splice(i, 1);
  let j = i + n;
  while (j > deck.length) j -= deck.length;
  deck.splice(j, 0, card);
}
function solStep(deck) {
  for (;;) {
    moveDown(deck, '?', 1);
    moveDown(deck, '??', 2);
    const [a, b] = [deck.indexOf('?'), deck.indexOf('??')].sort((x, y) => x - y);
    deck.splice(0, deck.length, ...deck.slice(b + 1), ...deck.slice(a, b + 1), ...deck.slice(0, a));
    const v = solValue(deck[53]);
    if (v !== 53) deck.splice(0, deck.length, ...deck.slice(v, 53), ...deck.slice(0, v), deck[53]);
    const out = deck[solValue(deck[0])];
    if (out !== '?' && out !== '??') return solValue(out);
  }
}

// Build a 52-letter Solitaire input deal ([key, [c0], [c1], ...]) and expected
// house payout cards for ASCII letters in `text`.
export function solitaireCreditsDeal(text, seed = KEY_SEED) {
  const letters = text.replace(/[^A-Za-z]/g, '');
  const key = shuffled(fullDeck(), rng(seed));
  const encDeck = [...key, '?', '??'];
  const cipher = [...letters].map((ch) => {
    const p = letterNumOf(ch);
    const k = solStep(encDeck);
    return cardOfLetter(((p + k - 1) % 52) + 1);
  });
  const expected = [...letters].map((ch) => cardOfLetter(letterNumOf(ch)));
  return { key, inputs: [key, ...cipher.map((c) => [c])], expected };
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Pick the player's fastest valid Solitaire solution, falling back to their
// working machine or (in dev/beta builds) the reference par machine.
async function pickSolitaireCells(solLevel, save) {
  if (!solLevel) return null;
  const ls = save?.levels?.[solLevel.id];
  const valid = (cells) => (cells?.length ? validateCells(solLevel, cells).cells : null);
  const sols = (ls?.solutions ?? []).filter((s) => !s.broken).slice().sort((a, b) => a.rounds - b.rounds);
  for (const s of sols) {
    const c = valid(s.cells);
    if (c) return c;
  }
  const work = valid(ls?.cells);
  if (work) return work;
  const par = await parMachine(solLevel);
  return valid(par);
}

function feltSvg(solLevel, cells) {
  const pts = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    pts.push(`${((R - 1) * Math.cos(a)).toFixed(2)},${((R - 1) * Math.sin(a)).toFixed(2)}`);
  }
  const hex = pts.join(' ');
  const fixed = fixedOf(solLevel, cells);
  const taken = new Set([...fixed, ...cells.filter((c) => !isMover(c))].map((c) => c.at.join()));
  return s('svg', { class: 'board credits-felt', 'aria-hidden': 'true', preserveAspectRatio: 'none' },
    solLevel.floor.filter((at) => !taken.has(at.join())).map((at) => {
      const [x, y] = center(at);
      return s('polygon', { class: 'hex floor', points: hex, transform: `translate(${x.toFixed(1)},${y.toFixed(1)})` });
    }));
}

// Frame the player and chip desk at readable chip size, pulled slightly
// towards the centre of the machine so croupiers fill the stage edge to edge.
function stageView(solLevel, cells, host) {
  const fixed = fixedOf(solLevel, cells);
  let fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
  for (const c of fixed) {
    const [x, y] = center(c.at);
    fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x);
    fy0 = Math.min(fy0, y); fy1 = Math.max(fy1, y);
  }
  const body = cells.filter((c) => !isMover(c));
  let mx = (fx0 + fx1) / 2, my = (fy0 + fy1) / 2;
  if (body.length) {
    let sx = 0, sy = 0;
    for (const c of body) { const [x, y] = center(c.at); sx += x; sy += y; }
    mx = sx / body.length; my = sy / body.length;
  }
  // Anchor on the player/desk span, nudged 25% towards the machine's centroid
  // while keeping both player and desk comfortably inside the frame.
  const spanH = Math.max((fy1 - fy0) + 3.6 * R, 11 * R);
  const W = host.clientWidth || 960, H = host.clientHeight || 420;
  const vh = spanH, vw = Math.max((fx1 - fx0) + 5 * R, vh * (W / H));
  const pullX = Math.max(-(vw / 2 - (fx1 - (fx0 + fx1) / 2) - 2.2 * R),
    Math.min(vw / 2 - ((fx0 + fx1) / 2 - fx0) - 2.2 * R, (mx - (fx0 + fx1) / 2) * 0.25));
  const cx = (fx0 + fx1) / 2 + pullX, cy = (fy0 + fy1) / 2;
  return `${(cx - vw / 2).toFixed(1)} ${(cy - vh / 2).toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`;
}

// Build one card-and-letter line from `words` (an array of words or a string).
// Letters get a face-down bonus card that flips to their 52-letter playing
// card; punctuation sits on the same baseline under an invisible card spacer.
function buildCardLine(words, cls, onItem) {
  const list = Array.isArray(words) ? words : words.split(/\s+/).filter(Boolean);
  const label = list.join(' ');
  return h('div', { class: `credit-line ${cls}`.trim(), 'aria-label': label },
    list.map((word) => h('span', { class: 'credit-word', 'aria-hidden': 'true' },
      [...word].map((ch) => {
        const card = letterCard(ch);
        if (card) {
          const cardSlot = h('span', { class: 'credit-card-wrap' }, h('span', { class: 'card down bonus' }));
          const letSlot = h('span', { class: 'credit-letter' }, '·');
          const el = h('span', { class: 'credit-slot', 'data-want': ch }, cardSlot, letSlot);
          onItem({ el, cardSlot, letSlot, card, ch, got: false });
          return el;
        }
        const spacer = h('span', { class: 'credit-card-wrap' }, h('span', { class: 'card credit-punct-card' }));
        const letSlot = h('span', { class: 'credit-letter' }, '·');
        const el = h('span', { class: 'credit-slot punct', 'data-want': ch }, spacer, letSlot);
        onItem({ el, cardSlot: null, letSlot, card: null, ch, got: false });
        return el;
      }))));
}

export function creditsScreen(root, ctx) {
  if (markEpilogueSeen(ctx.save)) ctx.persist();
  const still = reducedMotion();
  const solLevel = findLevel('solitaire');
  const openText = DECODED_ROWS.flatMap((r) => r.words).join('');
  const totalDecoded = openText.length;
  const { inputs, expected } = solitaireCreditsDeal(openText + TAIL_TEXT);

  // Live-decoded opening slots (driven by the player's Solitaire machine).
  const slots = [];
  const decodeRows = DECODED_ROWS.map((row) =>
    buildCardLine(row.words, row.cls, (item) => slots.push(item)));

  // Scroll-triggered card-and-letter lines for the rest of the credits roll
  // and the closing "Thanks for playing" banner.
  const rollLines = [];
  const rollLine = (text, cls = 'roll') => {
    const items = [];
    const el = buildCardLine(text, cls, (item) => items.push(item));
    rollLines.push({ el, items, started: false, pos: 0, acc: 0 });
    return el;
  };

  const statusEl = h('div', { class: 'credits-kicker' }, 'Decoding from your Solitaire machine…');
  const skipBtn = h('button', { class: 'btn small ghost credits-skip', onclick: () => fastForward() }, 'Skip decode →');
  const stageHost = h('div', { class: 'credits-stage' },
    h('div', { class: 'credits-stage-loading muted small' }, 'Setting the floor…'));

  const cast = [
    ['Arthur “Old Thursday” Bell', 'First Owner, retired magician, thirty winters on hearts'],
    ['Dmitri', 'Trust actuary, base-thirteen enthusiast, 9 p.m. sharp'],
    ['Sal Vellani & His Uncle', 'Across the river, three gold watches and one royal flush'],
    ['The Kessler Crew', 'From the coal yards, Sunday and weekday bottom dealers'],
    ['The Marchetti Twins', 'Two tables, one cousin, zero patience'],
    ['Commissioner Pryce', 'City Gaming Commission (Tuesdays retired)'],
    ['The Golden Palms’ Ex-Owner', 'Tuesday dealer, card burner, out of the neon business'],
    ['The Mayor & City Council', 'Napkin tallies and back-room quorums'],
    ['The Doormen & String Quartet', 'Velvet ropes, Top Dog, and scales at the bar'],
  ];

  const page = h('div', { class: 'credits-page felt-bg' },
    h('nav', { class: 'credits-bar', 'aria-label': 'Credits controls' },
      h('button', { class: 'btn small ghost', onclick: () => ctx.go('#/') }, '← All floors'),
      skipBtn),
    stageHost,
    h('section', { class: 'credits-decode', 'aria-label': 'Opening credits' },
      statusEl,
      decodeRows),
    h('section', { class: 'credits-roll', 'aria-label': 'Credits roll' },
      h('div', { class: 'credits-rule', 'aria-hidden': 'true' }, '♠ ♦ ♣ ♥'),
      h('div', { class: 'credits-block' },
        h('h2', {}, 'The Solitaire Cipher'),
        rollLine('Designed by Bruce Schneier', 'roll'),
        rollLine('for Neal Stephenson’s Cryptonomicon', 'roll-sub')),
      h('div', { class: 'credits-block' },
        h('h2', {}, 'Inspired By'),
        rollLine('Zach Barth & Zachtronics', 'roll')),
      PLAYTESTERS.length ? h('div', { class: 'credits-block' },
        h('h2', {}, 'Playtesting'),
        h('div', { class: 'credits-card-stack' }, PLAYTESTERS.map((name) => rollLine(name, 'roll')))) : null,
      h('div', { class: 'credits-block' },
        h('h2', {}, 'Special Thanks'),
        rollLine('Wolff Dobson', 'roll')),
      h('div', { class: 'credits-block credits-cast' },
        h('h2', {}, 'At the Tables'),
        h('div', { class: 'credits-cast-list' }, cast.map(([who, note]) =>
          h('div', { class: 'credits-cast-item' },
            rollLine(who, 'roll-sub'),
            h('p', { class: 'credits-cast-note' }, note))))),
      h('div', { class: 'credits-fin' },
        handEl(['AS', '?', '??', '$', '$$'], 'credits-hand'),
        rollLine('Thanks for playing', 'thanks'),
        h('p', { class: 'credits-motto' }, 'The house remembers.'),
        h('div', { class: 'credits-end-actions' },
          ctx.openFloor ? h('button', { class: 'btn gold', onclick: () => ctx.openFloor() }, 'Visit the floor →') : null,
          h('button', { class: 'btn', onclick: () => ctx.go('#/epilogue') }, '← Epilogue'),
          h('button', { class: 'btn ghost', onclick: () => ctx.go('#/') }, 'All floors')))));

  root.replaceChildren(page);

  let disposed = false, raf = 0, scrollTimer = 0;
  let floor = null, board = null, liveCells = null;
  let stepAcc = 0, scrollAcc = 0, lastNow = performance.now();
  let scrolling = false, userScrolled = false, fallbackIdx = 0, fallbackAcc = 0;

  function revealItem(item, cardOverride) {
    if (!item || item.got) return;
    item.got = true;
    const card = cardOverride ?? item.card;
    if (item.cardSlot && card) {
      item.cardSlot.replaceChildren(cardEl(card));
      item.letSlot.textContent = cardLetter(card, 52) ?? item.ch;
    } else {
      item.letSlot.textContent = item.ch;
    }
    item.el.classList.remove('dealt');
    item.el.classList.add('got');
  }

  function revealAllRoll() {
    for (const line of rollLines) {
      line.started = true;
      while (line.pos < line.items.length) revealItem(line.items[line.pos++]);
    }
  }

  const rollPending = () => rollLines.some((l) => l.pos < l.items.length);

  function activateVisibleRoll() {
    const viewH = window.innerHeight || 860;
    const ready = scrolling || userScrolled || slots.every((s) => s.got);
    if (!ready) return false;
    let active = false;
    for (const line of rollLines) {
      if (line.pos >= line.items.length) continue;
      if (!line.started && line.el.getBoundingClientRect().top <= viewH * 0.9) line.started = true;
      if (line.started) active = true;
    }
    return active;
  }

  function stepRollLines(dt) {
    activateVisibleRoll();
    let active = false;
    for (const line of rollLines) {
      if (!line.started || line.pos >= line.items.length) continue;
      line.acc += dt;
      while (line.acc >= ROLL_STEP_SEC && line.pos < line.items.length) {
        line.acc -= ROLL_STEP_SEC;
        revealItem(line.items[line.pos++]);
      }
      for (let k = line.pos; k < Math.min(line.items.length, line.pos + 2); k++) {
        if (line.items[k].cardSlot) line.items[k].el.classList.add('dealt');
      }
      if (line.pos < line.items.length) active = true;
    }
    return active;
  }

  function syncPaid() {
    if (!floor) return 0;
    const n = Math.min(totalDecoded, floor.paid.length);
    for (let i = 0; i < n; i++) {
      if (!slots[i].got) revealItem(slots[i], floor.paid[i][0]);
    }
    for (let i = n; i < totalDecoded; i++) {
      slots[i].el.classList.toggle('dealt', floor.dealt(i + 1));
    }
    return n;
  }

  function ensureTick() {
    if (disposed || still || raf) return;
    lastNow = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function beginScroll(immediate = false) {
    if (scrolling || scrollTimer) return;
    statusEl.textContent = '♠ ♦ ♣ ♥';
    statusEl.classList.add('done');
    if (still) { skipBtn.classList.add('hidden'); revealAllRoll(); return; }
    const start = () => {
      scrollTimer = 0;
      scrolling = true;
      ensureTick();
    };
    if (immediate) start();
    else scrollTimer = setTimeout(start, SCROLL_PAUSE_MS);
  }

  function fastForward() {
    if (floor) {
      let guard = 0;
      while (floor.paid.length < totalDecoded && !floor.overflowed() && guard++ < 45000) floor.step();
      syncPaid();
      renderBoard();
    } else {
      for (let i = 0; i < totalDecoded; i++) revealItem(slots[i], expected[i]);
      fallbackIdx = totalDecoded;
    }
    skipBtn.classList.add('hidden');
    if (still) revealAllRoll();
    else beginScroll(true);
  }

  function renderBoard() {
    if (!board || !floor) return;
    const n = floor.justPaid.length;
    const p = n ? { hand: floor.justPaid[n - 1], hex: floor.paidHex[floor.paidHex.length - 1] } : null;
    board.render({ cells: liveCells, live: floor, paidNow: p?.hand ?? null, paidNowHex: p?.hex ?? null }, { runOnly: true });
  }

  function tick(now) {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;

    const stageVisible = stageHost.getBoundingClientRect().bottom > 0;
    if (floor) {
      const needCards = floor.paid.length < totalDecoded || (stageVisible && !floor.allDealt());
      if (needCards) {
        stepAcc += dt * STEPS_PER_SEC;
        const steps = Math.min(30, Math.floor(stepAcc));
        stepAcc -= steps;
        for (let k = 0; k < steps; k++) {
          floor.step();
          if (floor.overflowed()) break;
          if (!scrolling && floor.paid.length >= SCROLL_AFTER) break;
        }
        if (stageVisible) renderBoard();
      }
      const got = syncPaid();
      if (got >= SCROLL_AFTER) beginScroll();
      if (got >= totalDecoded) skipBtn.classList.add('hidden');
    } else if (fallbackIdx < totalDecoded) {
      fallbackAcc += dt;
      while (fallbackAcc >= 0.14 && fallbackIdx < totalDecoded) {
        fallbackAcc -= 0.14;
        revealItem(slots[fallbackIdx], expected[fallbackIdx]);
        fallbackIdx++;
      }
      if (fallbackIdx >= SCROLL_AFTER) beginScroll();
      if (fallbackIdx >= totalDecoded) skipBtn.classList.add('hidden');
    }

    if (scrolling && !userScrolled && !still) {
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      if (window.scrollY < maxY - 1) {
        scrollAcc += dt * SCROLL_PX_SEC * uiScale();
        const dy = Math.floor(scrollAcc);
        if (dy >= 1) {
          scrollAcc -= dy;
          window.scrollBy(0, dy);
        }
      } else {
        scrolling = false;
      }
    }

    const rollAnimating = stepRollLines(dt);
    const liveActive = floor ? floor.paid.length < totalDecoded || stageVisible : fallbackIdx < totalDecoded;
    if (!still && (scrolling || liveActive || rollAnimating)) {
      raf = requestAnimationFrame(tick);
    }
  }

  let fitStage = () => {};
  // Boot the player's Solitaire machine asynchronously so opening #/credits
  // never blocks navigation.
  (async () => {
    const picked = await pickSolitaireCells(solLevel, ctx.save);
    if (disposed) return;
    if (picked) {
      const spec = toSpec(solLevel, picked);
      // Probe how many rounds until the first payout so any player's machine
      // opens already primed with cards in flight and decodes letter 1 promptly.
      const probe = new Floor(spec, inputs);
      let firstAt = 0, ok = false;
      while (firstAt < 5000) {
        probe.step();
        firstAt++;
        if (probe.overflowed()) break;
        if (probe.paid.length >= 1) { ok = true; break; }
      }
      if (ok) {
        liveCells = picked;
        floor = new Floor(spec, inputs);
        const warm = Math.max(0, firstAt - 35);
        for (let i = 0; i < warm; i++) floor.step();
        const felt = feltSvg(solLevel, picked);
        const svg = s('svg', { class: 'board credits-board', 'aria-hidden': 'true', preserveAspectRatio: 'none' });
        board = new Board(svg, { ...solLevel, floor: [] });
        board.floorKeys.clear();
        stageHost.replaceChildren(felt, svg, h('div', { class: 'credits-stage-shade', 'aria-hidden': 'true' }));
        fitStage = () => {
          const vb = stageView(solLevel, picked, stageHost);
          svg.setAttribute('viewBox', vb);
          felt.setAttribute('viewBox', vb);
        };
        fitStage();
        board.render({ cells: picked, live: floor });
      }
    }
    if (!floor) {
      stageHost.replaceChildren(h('div', { class: 'credits-emblem' }, handEl(['AS', '?', '??', '$', '$$'])));
      statusEl.textContent = 'Decoding with the Solitaire key…';
    }
    if (still) {
      fastForward();
      return;
    }
    ensureTick();
  })();

  const onResize = () => { fitStage(); if (rollPending()) ensureTick(); };
  const onScroll = () => { if (rollPending() && activateVisibleRoll()) ensureTick(); };
  const stopAuto = () => { userScrolled = true; if (rollPending()) ensureTick(); };
  const onKey = (e) => {
    if (ctx.helpOpen() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); ctx.go('#/'); return; }
    if (/^(Page(Up|Down)|Home|End|Arrow(Up|Down))$/.test(e.key)) stopAuto();
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('wheel', stopAuto, { passive: true });
  window.addEventListener('touchmove', stopAuto, { passive: true });
  document.addEventListener('keydown', onKey);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    clearTimeout(scrollTimer);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('wheel', stopAuto);
    window.removeEventListener('touchmove', stopAuto);
    document.removeEventListener('keydown', onKey);
  };
}
