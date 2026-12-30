// Level select, story and help screens.
import { play, soundButton } from './sound.js';
import { h, s, handEl, SPECIAL_FACE, SUIT_GLYPH, SUIT_NAME, uiScale, sealedMessagesOf } from './dom.js';
import { CROUPIERS, PORT_STYLE, sampleCell } from './croupiers.js';
import { portrait } from './faces.js';
import { BONUS_SUITS } from '../levels.js';
import { SPECIALS } from '../cards.js';
import { CAMPAIGN as LEVELS, BONUS, FLOOR, ADVENT, ALL_LEVELS, findLevel, isAdvent } from './catalog.js';
import { RULES_VERSION } from '../engine.js';
import { CHANNEL } from '../build.js';
import { devMode, devShowAll, devBar, channelBadge } from './dev.js';
import {
  isUnlocked, isBonusOpen, unlockIds, adventUnlockedDays, isAdventOpen, hasAdventAttempt, specialCardsUnlocked,
  isFloorUnlocked, markEpilogueSeen,
} from './model.js';
import { floorLabel, chapterInfo, floorBadge } from './floors.js';
import { accountButton } from './account.js';
import { tutorialDone, forgetTutorial } from './coach.js';
import { saveFileDialog } from './savefile.js';
import { scatterPlot, parMark } from './scatter.js';
import { standing } from '../online.js';

// Tile classes for the four finale cards.
const SPECIAL_TILE = { '?': 'f-mono', '??': 'f-colour', '$': 'f-front', '$$': 'f-back' };

// The floors list's own settings, kept in this browser only: which deck is
// showing (the campaign, the bonus deck or the floor) and which suits are
// folded away.
const DECKS = ['campaign', 'bonus', 'floor'];
const UI_KEY = CHANNEL === 'beta' ? 'stacked-deck-beta-ui' : 'stacked-deck-ui';
function loadUi() {
  try {
    const u = JSON.parse(localStorage.getItem(UI_KEY) || 'null');
    if (u && typeof u === 'object') return { deck: DECKS.includes(u.deck) ? u.deck : 'campaign', folded: Array.isArray(u.folded) ? u.folded : [] };
  } catch { /* unreadable or blocked storage */ }
  return { deck: 'campaign', folded: [] };
}
function saveUi(ui) {
  try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch { /* storage full or blocked */ }
}
export function showFloorDeck() {
  const ui = loadUi();
  ui.deck = 'floor';
  saveUi(ui);
}

// The bonus deck's groups, by the suit of their cards (BONUS_SUITS), then
// special cards, then floors without a playing card.
const BONUS_GROUPS = [
  ...BONUS_SUITS.map((k) => ({ key: k, glyph: SUIT_GLYPH[k], name: SUIT_NAME[k], red: k === 'H' || k === 'D' })),
  { key: 'special', glyph: '✦', name: 'Specials', red: false },
  { key: 'other', glyph: '★', name: 'More floors', red: false },
];
const bonusGroupOf = (f) => (f.suit ?? (f.special ? 'special' : 'other'));

// Whether the player has played a floor: cleared it, or has a machine on it
// (being built, or a saved solution).
const played = (st) => !!(st && (st.solved || st.cells?.length || st.solutions?.length));

// `focus`: the floor just left (its deck is shown, and main.js scrolls to it).
export function levelSelect(root, ctx, focus = null) {
  const { save, cloud } = ctx;
  const signedIn = cloud?.state() === 'signed-in';
  const ui = loadUi();
  // The decks this player sees: the bonus deck once any of it is open; the
  // floor with any floors they have played before, or all of them once
  // Solitaire and the epilogue are cleared. Dev mode's "Show all levels"
  // shows everything.
  const showAll = devShowAll();
  const floorUnlocked = showAll || isFloorUnlocked(save);
  const floorShown = floorUnlocked ? FLOOR : FLOOR.filter((l) => played(save.levels[l.id]));
  const bonusShown = BONUS.length > 0 && (showAll || BONUS.some((l) => isBonusOpen(save, l)));
  const epilogueReady = showAll || !!save.epilogue;
  const decks = ['campaign', bonusShown ? 'bonus' : null, floorShown.length ? 'floor' : null].filter(Boolean);
  if (focus) ui.deck = BONUS.some((l) => l.id === focus) ? 'bonus' : FLOOR.some((l) => l.id === focus) ? 'floor' : 'campaign';
  if (!decks.includes(ui.deck)) ui.deck = 'campaign';
  const chapters = new Map();
  LEVELS.forEach((lv, i) => {
    const ch = lv.chapter ?? 1;
    if (!chapters.has(ch)) chapters.set(ch, []);
    chapters.get(ch).push([lv, i]);
  });
  const solvedCount = LEVELS.filter((l) => save.levels[l.id]?.solved).length;
  const bonusSolved = BONUS.filter((l) => save.levels[l.id]?.solved).length;
  const floorSolved = floorShown.filter((l) => save.levels[l.id]?.solved).length;

  // Everyone's and friends' scores on a floor, as last read (signed in only),
  // and how the player's best compares with them and with par.
  const scoresOf = (lv) => (signedIn ? cloud.floorScores(lv.id) : { everyone: null, stats: null, friends: [] });
  const bestOf = (lv) => (save.levels[lv.id]?.solved ? save.levels[lv.id].best ?? null : null);
  const standingOf = (lv) => {
    const sc = scoresOf(lv);
    return standing({ best: bestOf(lv), par: lv.par, everyone: sc.everyone, friends: sc.friends });
  };
  // 'holo' (best known on both counts), 'foil' (on one) or ''.
  const finishOf = (lv) => {
    const sd = standingOf(lv);
    const tops = AXES.filter((k) => sd.top[k]).length;
    return tops === 2 ? 'holo' : tops === 1 ? 'foil' : '';
  };

  const page = h('div', { class: 'select' });
  const pop = h('div', { class: 'tile-pop hidden' });
  let lastTouchTime = -1e9;
  let lastDeckW = 0, lastScale = 0;
  const recordWidth = () => { lastDeckW = page.querySelector('.deck')?.clientWidth ?? 0; lastScale = uiScale(); };
  const draw = () => {
    hidePop();
    const now = new Date();
    const isDec = now.getMonth() === 11;
    const attempted = hasAdventAttempt(save);
    const endgameReached = LEVELS.length > 0 && isUnlocked(save, LEVELS.length - 1);
    const showAdvent = ADVENT.length > 0 && (isDec || attempted || showAll);
    const adventOnTop = isDec && (attempted || endgameReached);
    page.replaceChildren(...[
      h('header', { class: 'marquee' },
        h('div', { class: 'marquee-suits' }, '♠ ♦ ♣ ♥'),
        // (The name opens the title screen again: title.js.)
        h('h1', {}, h('button', { class: 'logo-btn', title: 'Back to the title screen', onclick: () => ctx.title?.() }, 'Stacked Deck')),
        h('p', { class: 'tagline' }, 'An esoteric casino. Build machines of croupiers that pay out exactly the right hands.'),
        h('div', { class: 'marquee-meta' },
          decks.length > 1 ? null : h('span', { class: 'meta-count' }, `${solvedCount} / ${LEVELS.length} floors cleared`),
          h('button', { class: 'btn ghost small', onclick: () => ctx.help() }, '? How to play'),
          soundButton(),
          cloud ? accountButton(cloud) : null,
          h('button', { class: 'btn ghost small', title: 'Download your progress, or load a save file', onclick: () => saveFileDialog(ctx, ALL_LEVELS) }, 'Save file'),
          epilogueReady ? h('button', {
            class: `btn small ${save.epilogue ? 'ghost' : 'gold'}`, onclick: () => ctx.go('#/epilogue'),
          }, '★ Epilogue & credits') : null,
          h('span', { class: 'rules-version', title: 'Version of the game rules this page is running' }, `rules v${RULES_VERSION}`),
          channelBadge()),
        solvedCount + bonusSolved + floorSolved ? legend() : null,
        devBar(() => (ctx.rerender ?? draw)(), () => ctx.rescoreAll())),
      showAdvent && adventOnTop ? adventBanner(now) : null,
      decks.length > 1 ? deckTabs() : null,
      ui.deck === 'bonus' ? bonusDeck() : ui.deck === 'floor' ? floorDeck() : campaignDeck(),
      showAdvent && !adventOnTop ? adventBanner(now) : null,
      pop].flat().filter(Boolean));
    layHands();
    pinFoil();
    fitBriefs();
    recordWidth();
  };

  function adventBanner(now = new Date()) {
    const openDoors = ADVENT.filter((l) => showAll || isAdventOpen(save, l, now)).length;
    const cleared = ADVENT.filter((l) => save.levels[l.id]?.solved).length;
    const badgeDay = now.getMonth() === 11 ? Math.min(25, now.getDate()) : 25;
    const status = openDoors === 0
      ? 'Opens 1 December · 25 seasonal floors'
      : openDoors < ADVENT.length
        ? `${cleared} / ${openDoors} open cleared · ${openDoors} of 25 doors unlocked`
        : `${cleared} / ${ADVENT.length} doors cleared`;
    return h('div', { class: 'advent-banner' },
      h('a', { class: 'advent-link', href: '#/advent' },
        h('span', { class: 'advent-seal', 'aria-hidden': 'true' },
          h('small', {}, 'DEC'),
          h('b', {}, String(badgeDay))),
        h('span', { class: 'advent-link-text' },
          h('b', {}, '❄ Advent Calendar'),
          h('span', { class: 'advent-link-sub' }, 'The Winterfeldt Grand · one parlour door a day, 1–25 December'),
          h('span', { class: 'advent-link-count' }, status)),
        h('span', { class: 'advent-link-cta' }, 'Open calendar →')));
  }

  // What the marks on the cards mean.
  function legend() {
    return h('div', { class: 'select-legend' },
      h('span', {}, h('b', { class: 'ts-at' }, '✓'), ' par'),
      h('span', {}, h('b', { class: 'ts-under' }, '−1'), ' under par'),
      h('span', {}, h('b', { class: 'ts-over' }, '+1'), ' over par'),
      signedIn
        ? [h('span', {}, h('b', { class: 'ts-top' }, '★'), ' best known score'),
          h('span', {}, h('i', { class: 'lg-foil' }), 'best known on one count'),
          h('span', {}, h('i', { class: 'lg-holo' }), 'on both')]
        : cloud ? h('span', { class: 'muted' }, 'Sign in to compare with everyone else') : null);
  }

  // The decks, as card boxes: the campaign (red backs), the bonus deck (blue
  // backs) and the floor (cards dropped from the campaign), each with how much
  // of it is cleared. Only drawn when there is more than one deck to show.
  function deckTabs() {
    const tab = (deck, title, sub, done, total) => h('button', {
      class: `deck-tab ${deck}${ui.deck === deck ? ' on' : ''}`, role: 'tab', 'aria-selected': String(ui.deck === deck), 'data-deck': deck,
      onclick: () => {
        if (ui.deck === deck) return;
        ui.deck = deck;
        saveUi(ui);
        draw();
        const tabs = page.querySelector('.decks');
        if (tabs && tabs.getBoundingClientRect().top < 0) tabs.scrollIntoView({ block: 'start' });
      },
    },
    h('span', { class: 'deck-box', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
    h('span', { class: 'deck-text' },
      h('b', {}, title),
      h('span', { class: 'deck-sub' }, sub),
      h('span', { class: 'deck-count' }, `${done} / ${total} cleared`),
      h('span', { class: 'deck-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${total ? (100 * done) / total : 0}%` } }))));
    return h('nav', { class: 'decks', role: 'tablist', 'aria-label': 'Decks' },
      tab('campaign', 'Campaign', 'Red deck · the story', solvedCount, LEVELS.length),
      decks.includes('bonus') ? tab('bonus', 'Bonus deck', 'Blue deck · off the books', bonusSolved, BONUS.length) : null,
      decks.includes('floor') ? tab('floor', 'The floor', floorUnlocked ? 'Behind the bar · early floors' : 'Dropped cards · old floors', floorSolved, floorShown.length) : null);
  }

  function campaignDeck() {
    return h('div', { class: 'deck campaign' }, [...chapters].map(([ch, list]) => {
      const c = chapterInfo(ch);
      return suitSection(`c${ch}`, list.map(([lv, i]) => ({ lv, i })), { ...c, chapter: ch });
    }));
  }

  // The bonus deck: extra floors outside the campaign, each opened by
  // clearing a floor (shown on its card back): a campaign floor or another
  // bonus floor.
  function bonusDeck() {
    const groups = BONUS_GROUPS.map((g) => ({ ...g, floors: BONUS.filter((lv) => bonusGroupOf(floorLabel(lv)) === g.key) }))
      .filter((g) => g.floors.length);
    return h('div', { class: 'deck bonus' },
      h('p', { class: 'bonus-note' }, 'Extra floors outside the campaign. Each one opens when you clear the floors named on its back (★ marks a bonus floor).'),
      groups.map((g) => suitSection(`b${g.key}`, g.floors.map((lv) => ({ lv, i: -1 })),
        { glyph: g.glyph, suitName: g.name, red: g.red, name: '', chapter: 'bonus' }, true)));
  }

  // The floor: floors that have left the campaign, lying where they were
  // dropped (those the player has played, or all of them after the epilogue).
  // No suits and no order: each card's place and tilt come from its id, so
  // they stay put from one visit to the next.
  function floorDeck() {
    const hash = (id) => [...id].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 2166136261);
    const floors = [...floorShown].sort((a, b) => hash(a.id) - hash(b.id) || (a.id < b.id ? -1 : 1));
    const tiles = h('div', { class: 'tiles scatter' }, floors.map((lv) => {
      const k = hash(`${lv.id}:tilt`);
      const card = tile(lv, -1, floorLabel(lv));
      card.style.setProperty('--tilt', `${((k % 21) - 10) * 0.8}deg`);
      card.style.setProperty('--nudge-x', `${(((k >>> 5) % 13) - 6) / 16}rem`);
      card.style.setProperty('--nudge-y', `${(((k >>> 9) % 13) - 6) / 16}rem`);
      return card;
    }));
    const done = floors.filter((lv) => save.levels[lv.id]?.solved).length;
    const note = floorUnlocked
      ? 'Early floor plans from the floor safe under the bar: floors from before Opening Night, swept off the table and still playable.'
      : 'Floors that used to be in the campaign, swept off the table but still playable.';
    return h('div', { class: 'deck floor' },
      h('p', { class: 'bonus-note' }, note),
      h('section', { class: 'chapter floor', 'data-suit': 'floor' },
        h('h2', {}, h('span', { class: 'ch-toggle static' }, h('span', { class: 'ch-suit' }, '✦'), 'The floor',
          h('span', { class: 'ch-rule', 'aria-hidden': 'true' }),
          h('span', { class: `ch-count${done === floors.length ? ' all' : ''}` }, `${done} / ${floors.length}`))),
        tiles));
  }

  // One suit: its heading (a button that folds it away), and its cards; or,
  // folded, the same cards gathered into a hand (folded suits sit side by
  // side).
  function suitSection(key, floors, c, bonus = false) {
    const done = floors.filter(({ lv }) => save.levels[lv.id]?.solved).length;
    const folded = () => ui.folded.includes(key);
    const sec = h('section', { class: `chapter${bonus ? ' bonus' : ''}`, 'data-suit': key });
    const tiles = h('div', { class: 'tiles' }, floors.map(({ lv, i }) => (bonus ? bonusTile(lv) : tile(lv, i))));
    const toggle = h('button', {
      class: 'ch-toggle', 'aria-expanded': String(!folded()), title: 'Fold or unfold this suit',
      onclick: () => {
        ui.folded = folded() ? ui.folded.filter((k) => k !== key) : [...ui.folded, key];
        saveUi(ui);
        toggle.setAttribute('aria-expanded', String(!folded()));
        hidePop();
        if (folded()) fold(sec, tiles, true); else unfold(sec, tiles);
      },
    },
    h('span', { class: `ch-suit${c.red ? ' red' : ''}` }, c.glyph), c.suitName,
    c.name ? h('span', { class: 'ch-name' }, ` · ${c.name}`) : '',
    h('span', { class: 'ch-rule', 'aria-hidden': 'true' }),
    h('span', { class: `ch-count${done === floors.length ? ' all' : ''}` }, `${done} / ${floors.length}`),
    h('span', { class: 'ch-chev', 'aria-hidden': 'true' }));
    // In a hand, the card under the pointer (or focused from the keyboard) is
    // shown whole by a break opening after it; on a touch screen, see touchHand().
    const recentTouch = () => performance.now() - lastTouchTime < 800;
    const unbreak = () => openBreak(tiles, tiles._shown ?? null);
    tiles.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' || recentTouch()) return;
      const kids = [...tiles.children];
      const card = kids.find((k) => k.contains(e.target));
      if (!card) return;
      const lay = tiles._hand;
      if (lay && tiles.classList.contains('fan')) {
        const curIdx = kids.findIndex((el) => el.classList.contains('shown'));
        const curRow = curIdx >= 0 ? lay.places[curIdx]?.row ?? -1 : -1;
        const newRow = lay.places[kids.indexOf(card)]?.row ?? -1;
        // Crossing a lower row's break gap exposes the upper row behind it:
        // stay on the lower row while the pointer is still in its band.
        if (curRow > 0 && newRow >= 0 && newRow < curRow) {
          const py = e.clientY - tiles.getBoundingClientRect().top;
          if (py >= lay.rowBounds[curRow].y0) return;
        }
      }
      openBreak(tiles, card);
    });
    tiles.addEventListener('focusin', (e) => {
      if (recentTouch() || !e.target.matches?.(':focus-visible')) return;
      const card = [...tiles.children].find((k) => k.contains(e.target));
      if (card) openBreak(tiles, card);
    });
    tiles.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !recentTouch()) unbreak(); });
    tiles.addEventListener('focusout', (e) => { if (!recentTouch() && !tiles.contains(e.relatedTarget)) unbreak(); });
    touchHand(tiles);
    sec.append(h('h2', { 'data-chapter': c.chapter }, toggle), tiles);
    if (folded()) sec.classList.add('folded');
    return sec;
  }

  // ---------- folding a suit into a hand ----------
  // The cards keep their size: a folded suit's cards are fanned about a point
  // below them, each turned a little more than the last, so that each card's
  // corner index shows; where one hand would be wider than the deck, it is
  // dealt in overlapping rows. Folding and unfolding move each card from one
  // place to the other. A card's place in the hand is --x, --y (its top left
  // corner, unturned) and --a (its turn about its centre); see style.css.
  const MOVE_MS = 550;

  // The width of a card: as many columns of at least 150px as fit the deck,
  // 18px apart, as the grid in style.css lays them out (at the page's
  // design size: see uiScale).
  function cardWidth() {
    const W = page.querySelector('.deck')?.clientWidth ?? 0;
    const k = uiScale(), min = 150 * k, gap = 18 * k;
    const cols = Math.max(1, Math.floor((W + gap) / (min + gap)));
    return { W, w: (W - gap * (cols - 1)) / cols };
  }

  // Each card's place in a hand of n cards w wide that fits in W:
  // { width, height, places: [{ x, y, a, row }], rowBounds, w, hgt, gap }:
  // `gap` is how far the cards after a card move aside to show it whole. Where
  // the hand is turned least (at the bottom), each card shows about 0.6 `step`
  // of the last.
  function handLayout(n, W, w) {
    const hgt = (w * 7) / 5, R = 2.4 * hgt, step = 0.17 * w, lift = 0.05 * hgt, pitch = 0.42 * hgt;
    const row = (m) => {
      const da = step / (R + hgt / 2);
      const cards = Array.from({ length: m }, (_, k) => {
        const a = (k - (m - 1) / 2) * da;
        return { a, cx: R * Math.sin(a), cy: -R * Math.cos(a) };
      });
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of cards) {
        for (const [ux, uy] of [[-w / 2, -hgt / 2], [w / 2, -hgt / 2], [-w / 2, hgt / 2], [w / 2, hgt / 2]]) {
          const X = p.cx + ux * Math.cos(p.a) - uy * Math.sin(p.a), Y = p.cy + ux * Math.sin(p.a) + uy * Math.cos(p.a);
          x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
        }
      }
      return { width: x1 - x0, height: y1 - y0, cards: cards.map((p) => ({ a: p.a, x: p.cx - x0 - w / 2, y: p.cy - y0 - hgt / 2 })) };
    };
    let per = n;
    while (per > 1 && row(per).width > W) per--;
    const rows = Math.ceil(n / per);
    per = Math.ceil(n / rows);
    const hands = Array.from({ length: rows }, (_, r) => row(Math.min(per, n - r * per)));
    const width = Math.max(...hands.map((f) => f.width));
    const rowBounds = hands.map((f, r) => ({ y0: lift + r * pitch, y1: lift + r * pitch + f.height }));
    const places = hands.flatMap((f, r) => f.cards.map((p) => ({ a: p.a, x: p.x + (width - f.width) / 2, y: p.y + lift + r * pitch, row: r })));
    return { width, height: rowBounds[rows - 1].y1, places, rowBounds, w, hgt, gap: 1.04 * w - 0.6 * step };
  }

  const place = (el, p) => {
    el.style.setProperty('--x', `${p.x.toFixed(1)}px`);
    el.style.setProperty('--y', `${p.y.toFixed(1)}px`);
    el.style.setProperty('--a', `${p.a.toFixed(4)}rad`);
  };
  const unplace = (el) => {
    ['--x', '--y', '--a', '--brk'].forEach((k) => el.style.removeProperty(k));
    el.classList.remove('shown', 'row-up');
  };

  // A break in a hand after `card` (null: none): the cards after it in its
  // row move aside, clear of it. The card itself and those before it stay
  // put, so what is under the pointer doesn't move, and the next card starts
  // right of the pointer however low on the card it is.
  function openBreak(tiles, card) {
    const lay = tiles._hand;
    if (!lay || !tiles.classList.contains('fan') || tiles.classList.contains('moving')) return;
    const kids = [...tiles.children];
    const k = card ? kids.indexOf(card) : -1;
    if (k >= 0 && !card.classList.contains('shown')) play('card', { gain: 0.5, speed: 1.2 });
    kids.forEach((el, j) => {
      const open = k >= 0 && j > k && lay.places[j].row === lay.places[k].row;
      el.style.setProperty('--brk', open ? `${lay.gap.toFixed(1)}px` : '0px');
      // The card's whole row comes in front of any other row; within the row
      // cards keep their natural order so cards to the right slide over it.
      el.classList.toggle('shown', j === k);
      el.classList.toggle('row-up', k >= 0 && lay.places[j].row === lay.places[k].row);
    });
  }

  // Hit-test (clientX, clientY) against a folded hand's cards in their current
  // (shifted and rotated) positions. With `lockRow` (while sliding a finger
  // along a row), stay on `lockRow` unless the finger moves vertically outside
  // that row's band, so crossing a break gap in a lower row never pulls an
  // upper row's card in front.
  function cardAtPoint(tiles, clientX, clientY, lockRow = null) {
    const lay = tiles._hand;
    if (!lay) return null;
    const box = tiles.getBoundingClientRect();
    const px = clientX - box.left, py = clientY - box.top;
    const kids = [...tiles.children];
    const openIdx = kids.findIndex((el) => el.classList.contains('shown'));
    const openRow = openIdx >= 0 ? lay.places[openIdx]?.row ?? -1 : -1;

    const hitsCard = (j) => {
      const p = lay.places[j];
      const brk = openIdx >= 0 && j > openIdx && p.row === openRow ? lay.gap : 0;
      const cx = p.x + brk + lay.w / 2, cy = p.y + lay.hgt / 2;
      const dx = px - cx, dy = py - cy;
      const cos = Math.cos(p.a), sin = Math.sin(p.a);
      const ux = dx * cos + dy * sin, uy = -dx * sin + dy * cos;
      return Math.abs(ux) <= lay.w / 2 && Math.abs(uy) <= lay.hgt / 2;
    };

    if (lockRow !== null && lay.rowBounds[lockRow]) {
      const b = lay.rowBounds[lockRow];
      let targetRow = lockRow;
      if (py < b.y0 - 12 || py > b.y1 + 12) {
        targetRow = -1;
        for (let r = lay.rowBounds.length - 1; r >= 0; r--) {
          if (py >= lay.rowBounds[r].y0 && py <= lay.rowBounds[r].y1) { targetRow = r; break; }
        }
        if (targetRow < 0) targetRow = py < b.y0 ? 0 : lay.rowBounds.length - 1;
      }
      for (let j = kids.length - 1; j >= 0; j--) {
        if (lay.places[j].row === targetRow && hitsCard(j)) return { card: kids[j], row: targetRow };
      }
      return { card: null, row: targetRow };
    }

    const rowOrder = [];
    if (openRow >= 0) rowOrder.push(openRow);
    for (let r = lay.rowBounds.length - 1; r >= 0; r--) if (r !== openRow) rowOrder.push(r);
    for (const r of rowOrder) {
      for (let j = kids.length - 1; j >= 0; j--) {
        if (lay.places[j].row === r && hitsCard(j)) return { card: kids[j], row: r };
      }
    }
    return null;
  }

  // ---------- a hand on a touch screen ----------
  // With no pointer to hover, a hand is read by touch. A long press opens
  // the break at the card under the finger, and sliding the finger moves it
  // from card to card (the page doesn't scroll meanwhile); where the finger
  // lifts, that card stays shown whole (tiles._shown). A tap on a card the
  // hand hides shows it the same way; a tap on the card shown opens its
  // floor; a tap anywhere off the hands closes the break (onDown). The
  // browser's own long-press actions are kept off the hand: its menu, text
  // selection (style.css), link previews and dragging the link away.
  const HOLD_MS = 300;   // as long a press as on the floor itself (editor.js)
  function touchHand(tiles) {
    let press = null;          // { id, x, y, card, row, timer, browsing }
    let eatClick = false;      // the click after a long press, or after a tap that only showed a card
    const inFan = () => tiles.classList.contains('fan');
    const cardOf = (el) => [...tiles.children].find((k) => k.contains(el)) ?? null;
    const show = (card) => { tiles._shown = card; openBreak(tiles, card); };
    const end = () => {
      if (!press) return;
      clearTimeout(press.timer);
      tiles.classList.remove('browsing');
      press = null;
    };
    tiles.addEventListener('pointerdown', (e) => {
      eatClick = false;
      if (e.pointerType !== 'touch') return;
      lastTouchTime = performance.now();
      if (!inFan() || press || e.target.closest?.('.tile-chart')) return;
      closeShown(tiles);
      const hit = cardAtPoint(tiles, e.clientX, e.clientY);
      const card = hit?.card ?? cardOf(e.target);
      if (!card) return;
      const row = hit?.row ?? tiles._hand?.places[[...tiles.children].indexOf(card)]?.row ?? 0;
      const p = press = { id: e.pointerId, x: e.clientX, y: e.clientY, card, row, browsing: false };
      p.timer = setTimeout(() => {
        if (press !== p || !inFan()) return;
        p.browsing = true;
        tiles.classList.add('browsing');
        const h = cardAtPoint(tiles, p.x, p.y, p.row);
        if (h) p.row = h.row;
        show(h?.card ?? p.card);
        navigator.vibrate?.(8);
      }, HOLD_MS);
    });
    tiles.addEventListener('pointermove', (e) => {
      if (!press || e.pointerId !== press.id) return;
      if (press.browsing) {
        const h = cardAtPoint(tiles, e.clientX, e.clientY, press.row);
        if (h) press.row = h.row;
        if (h?.card && h.card !== tiles._shown) show(h.card);
      } else if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) {
        end();   // a swipe: the page scrolls
      }
    });
    tiles.addEventListener('pointerup', (e) => {
      if (!press || e.pointerId !== press.id) return;
      lastTouchTime = performance.now();
      const p = press;
      end();
      if (p.browsing) eatClick = true;
      else if (p.card !== tiles._shown) { eatClick = true; show(p.card); }
    });
    tiles.addEventListener('pointercancel', (e) => { if (press && e.pointerId === press.id) end(); });
    // Sliding along the hand mustn't scroll the page (once a long press has
    // started; before, a swipe scrolls as anywhere else).
    tiles.addEventListener('touchmove', (e) => { if (press?.browsing && e.cancelable) e.preventDefault(); }, { passive: false });
    tiles.addEventListener('click', (e) => {
      if (!eatClick) return;
      eatClick = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);
    tiles.addEventListener('contextmenu', (e) => {
      if (inFan() && (press || performance.now() - lastTouchTime < 1500)) e.preventDefault();
    });
    tiles.addEventListener('dragstart', (e) => { if (inFan()) e.preventDefault(); });
  }
  // Closes the break left open by touch in every hand (except `except`).
  function closeShown(except = null) {
    for (const tiles of page.querySelectorAll('.tiles.fan')) {
      if (tiles === except || !tiles._shown) continue;
      tiles._shown = null;
      openBreak(tiles, null);
    }
  }

  // The cards drawn where they are now placed (with no transition: .still),
  // then moving (.moving) to wherever they are placed next.
  const moveTimers = new WeakMap();
  function startMove(tiles, done) {
    void tiles.offsetHeight;
    tiles.classList.remove('still');
    tiles.classList.add('moving');
    clearTimeout(moveTimers.get(tiles));
    moveTimers.set(tiles, setTimeout(() => { tiles.classList.remove('moving', 'placed'); done?.(); }, MOVE_MS + 50));
  }
  const animated = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Lay a folded suit out as a hand; `animate`: moving the cards there from
  // where they are.
  function fold(sec, tiles, animate) {
    const kids = [...tiles.children];
    const before = animate ? kids.map((k) => k.getBoundingClientRect()) : null;
    const oldH = animate ? tiles.offsetHeight : 0;
    const kept = !animate && tiles._shown && tiles.contains(tiles._shown) ? tiles._shown : null;
    // Laid out without moving (on drawing the list, or a resize), the cards
    // must not slide from wherever the browser last drew them.
    tiles.classList.add('still');
    tiles.classList.remove('moving', 'placed');
    clearTimeout(moveTimers.get(tiles));
    const { W, w } = cardWidth();
    // On ultra-narrow phones where the grid drops to 1 column (`w === W`), cap
    // the fan's card width so a folded suit still fans several cards per row.
    const fanW = W > 0 ? Math.min(w, (W - 12 * uiScale()) / 2) : w;
    const lay = handLayout(kids.length, W, fanW);
    sec.classList.add('folded');
    sec.style.width = `${lay.width}px`;
    tiles.style.setProperty('--card-w', `${fanW}px`);
    tiles.classList.add('fan');
    tiles._hand = lay;
    tiles._shown = kept;
    if (!animate || !animated()) {
      tiles.style.height = `${lay.height}px`;
      kids.forEach((k, j) => place(k, lay.places[j]));
      openBreak(tiles, kept);
      pinFoil(sec);
      void tiles.offsetHeight;
      tiles.classList.remove('still');
      return;
    }
    kids.forEach((el) => { el.style.setProperty('--brk', '0px'); el.classList.remove('shown', 'row-up'); });
    tiles.style.height = `${oldH}px`;
    const box = tiles.getBoundingClientRect();
    kids.forEach((k, j) => place(k, { x: before[j].left - box.left, y: before[j].top - box.top, a: 0 }));
    startMove(tiles);
    kids.forEach((k, j) => place(k, lay.places[j]));
    tiles.style.height = `${lay.height}px`;
    pinFoil(sec);
  }

  function unfold(sec, tiles) {
    const kids = [...tiles.children];
    const lay = tiles._hand;
    const prevShownIdx = tiles._shown ? kids.indexOf(tiles._shown) : -1;
    const oldBox = tiles.getBoundingClientRect(), oldH = tiles.offsetHeight;
    tiles.classList.remove('moving', 'placed', 'fan');
    tiles._shown = null;
    clearTimeout(moveTimers.get(tiles));
    sec.classList.remove('folded');
    sec.style.width = '';
    tiles.style.height = '';
    kids.forEach(unplace);
    pinFoil(sec);
    fitBriefs();
    if (!lay || !animated()) return;
    const newH = tiles.offsetHeight;
    const after = kids.map((k) => k.getBoundingClientRect());
    kids.forEach((k, j) => {
      const p = lay.places[j];
      const brk = prevShownIdx >= 0 && j > prevShownIdx && p.row === lay.places[prevShownIdx]?.row ? lay.gap : 0;
      place(k, { x: oldBox.left + p.x + brk - after[j].left, y: oldBox.top + p.y - after[j].top, a: p.a });
    });
    tiles.style.height = `${oldH}px`;
    tiles.classList.add('placed', 'still');
    startMove(tiles, () => { tiles.style.height = ''; kids.forEach(unplace); });
    kids.forEach((k) => place(k, { x: 0, y: 0, a: 0 }));
    tiles.style.height = `${newH}px`;
  }

  // Every folded suit laid out again (after drawing, or a resize).
  function layHands() {
    for (const sec of page.querySelectorAll('.chapter.folded')) fold(sec, sec.querySelector('.tiles'), false);
  }

  function bonusTile(lv) {
    const f = floorLabel(lv);
    if (!isBonusOpen(save, lv)) {
      // What opens it: campaign floors by their card (on a red chip, in the
      // bonus deck); bonus floors by theirs, marked as bonus floors (a star
      // on a blue chip). Floors already cleared are struck through.
      const needs = unlockIds(lv).map((id) => findLevel(id) ?? id);
      const isBonus = (x) => typeof x !== 'string' && BONUS.includes(x);
      const isCampaign = (x) => typeof x !== 'string' && LEVELS.includes(x);
      const done = (x) => typeof x !== 'string' && !!save.levels[x.id]?.solved;
      const chip = (x) => {
        if (typeof x === 'string') return h('span', { class: 'req' }, x);
        return h('span', { class: `req${isBonus(x) ? ' bonus' : isCampaign(x) ? ' campaign' : ''}${done(x) ? ' done' : ''}` },
          isBonus(x) ? h('span', { class: 'req-star' }, '★') : null, floorLabel(x).text);
      };
      const named = (x) => (typeof x === 'string' ? x
        : `${x.title} (${isBonus(x) ? 'bonus deck ' : ''}${floorLabel(x).text}${done(x) ? ', cleared' : ''})`);
      const list = needs.map(named);
      const title = needs.length
        ? `Clear ${list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]} to open` : 'Locked';
      return devEnter(lv, h('div', {
        class: 'tile locked bonus', 'data-bonus': lv.id, 'data-card': f.card ?? f.text, title,
      },
      h('div', { class: 'tile-back' }, h('span', { class: 'lock' },
        needs.length ? ['After ', needs.map((x, i) => [i ? ' + ' : '', chip(x)])] : 'Locked')),
      h('div', { class: `tile-no${f.cls === 'red' ? ' red' : ''}` }, f.text)));
    }
    return tile(lv, -1, f);
  }

  // Where the light catches a foil or holographic card (style.css). The
  // sheen is one large picture under each suit, and each card shows the
  // piece under the place it rests in its suit, in the grid or the hand:
  // --px, --py on the card's slot, set here when the suit is laid out (a
  // card moved aside for a break adds its --brk, in the CSS). So the cards
  // of a hand show neighbouring pieces, and nothing has to be worked out or
  // drawn again as the page scrolls or the cards move. Each suit starts at
  // its own place in the picture.
  function pinFoil(sec) {
    if (!sec) { page.querySelectorAll('.chapter').forEach(pinFoil); return; }
    const tiles = sec.querySelector('.tiles');
    const lay = tiles.classList.contains('fan') ? tiles._hand : null;
    const shift = [...(sec.dataset.suit ?? '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7);
    [...tiles.children].forEach((k, j) => {
      // offsetLeft/Top leave out transforms: where the card rests in the grid.
      const x = lay ? lay.places[j].x : k.offsetLeft - tiles.offsetLeft;
      const y = lay ? lay.places[j].y : k.offsetTop - tiles.offsetTop;
      k.style.setProperty('--px', `${Math.round(x + shift)}px`);
      k.style.setProperty('--py', `${Math.round(y + shift * 0.6)}px`);
    });
  }

  // Dev mode: a locked floor's card back still goes to the floor (marked).
  function devEnter(lv, el) {
    if (!devMode()) return el;
    el.classList.add('dev-enter');
    el.dataset.diff = `diff ${lv.difficulty ?? '?'}`;
    el.setAttribute('title', `${el.getAttribute('title')} (dev mode: click to enter) · difficulty ${lv.difficulty ?? '?'}`);
    el.setAttribute('role', 'link');
    el.tabIndex = 0;
    const go = () => ctx.go(`#/level/${lv.id}`);
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    return el;
  }

  function tile(lv, i, label) {
    const st = save.levels[lv.id] ?? {};
    const open = i < 0 || isUnlocked(save, i);
    const f = label ?? floorLabel(i);
    if (!open) {
      // A card back. Special floors keep their card hidden until they open.
      return devEnter(lv, h('div', { class: 'tile locked', title: 'Clear one of the three floors before it to unlock', 'data-card': f.special ? null : f.card },
        h('div', { class: 'tile-back' }, h('span', { class: 'lock' }, 'Locked')),
        f.special ? null : h('div', { class: `tile-no${f.cls === 'red' ? ' red' : ''}` }, f.text)));
    }
    const kind = f.special ? `special ${SPECIAL_TILE[f.card]}` : f.cls === 'red' ? 'red' : f.cls === 'plain' ? 'plain' : 'black';
    const corner = (pos, mark) => h('div', { class: `tile-corner ${pos}` }, h('b', {}, f.rank), f.glyph ? h('i', {}, f.glyph) : null, mark);
    const sd = standingOf(lv);
    const tops = AXES.filter((k) => sd.top[k]).length;
    const finish = st.solved ? (tops === 2 ? ' holo' : tops === 1 ? ' foil' : '') : '';
    const el = h('a', {
      class: `tile ${kind}${f.bonus ? ' bonus' : ''}${!f.special && [...f.rank].length > 1 ? ' wide-rank' : ''}${st.solved ? ' solved' : ''}${finish}`,
      href: `#/level/${lv.id}/story`, 'data-level': lv.id, 'data-card': f.card ?? f.text,
    },
    finish ? h('div', { class: 'tile-foil', 'aria-hidden': 'true' }) : null,
    h('div', { class: 'tile-pip', 'aria-hidden': 'true' }, f.special ? f.rank : f.glyph),
    // Not cleared yet: a ring under the corner index (half filled once
    // started), which shows even when the card is in a hand.
    corner('tl', st.solved ? null : h('span', { class: `tile-mark${st.cells?.length ? ' started' : ''}`, 'aria-hidden': 'true' })),
    corner('br'),
    h('div', { class: 'tile-title' }, lv.title),
    h('div', { class: 'tile-brief' }, lv.brief ?? ''),
    st.solved ? scoreBox(lv, sd) : h('div', { class: 'tile-score open' },
      h('span', { class: 'ts-state' }, st.cells?.length ? 'In progress' : 'New floor'),
      lv.par ? h('span', { class: 'ts-par' }, `par ${lv.par.croupiers ?? '–'} · ${lv.par.rounds ?? '–'}`) : null),
    friendsLine(sd, st.solved),
    devMode() ? h('div', { class: 'tile-dev', title: 'Difficulty (dev mode)' }, `diff ${lv.difficulty ?? '?'}`) : null);
    if (finish) {
      // A glint follows the pointer over the card (measured from the card's
      // top left corner as it lies unturned, near enough in a hand).
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        el.classList.add('lit');
        el.style.setProperty('--lx', `${Math.round(e.clientX - (r.left + r.width / 2 - el.offsetWidth / 2))}px`);
        el.style.setProperty('--ly', `${Math.round(e.clientY - (r.top + r.height / 2 - el.offsetHeight / 2))}px`);
      });
      el.addEventListener('pointerleave', () => el.classList.remove('lit'));
    }
    // The score chart, once there are scores: on hovering the card, on
    // keyboard focus, or from the chart button (for touch).
    const sc = scoresOf(lv);
    const scored = (st.solutions ?? []).some((p) => !p.broken) || sc.everyone?.croupiers != null || sc.stats?.points.length || sc.friends.length;
    if (!scored) return h('div', { class: 'tile-slot' }, el);
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hoverPop(lv, el); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') leavePop(); });
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) showPop(lv, el); });
    el.addEventListener('blur', (e) => { if (!popPinned && !pop.contains(e.relatedTarget)) hidePop(); });
    return h('div', { class: 'tile-slot' }, el,
      h('button', {
        class: 'tile-chart', title: 'Scores chart', 'aria-label': `Scores chart for ${lv.title}`, tabindex: -1,
        onclick: () => { if (popFor === lv && popPinned) hidePop(); else showPop(lv, el, true); },
      }, chartIcon()));
  }

  // Your best on each count against par, with ★ where it is the best known.
  function scoreBox(lv, sd) {
    const best = bestOf(lv);
    return h('div', { class: 'tile-score' }, AXES.map((k) => {
      const m = parMark(best?.[k], lv.par?.[k]);
      return h('div', { class: `ts-axis ${m?.cls ?? ''}${sd.top[k] ? ' top' : ''}` },
        h('span', { class: 'ts-k' }, k),
        h('span', { class: 'ts-v' }, h('b', {}, best?.[k] ?? '–'), m ? h('i', { title: m.title }, m.text) : null,
          sd.top[k] ? h('span', { class: 'ts-top', title: 'Best known score' }, '★') : null),
        h('span', { class: 'ts-par' }, lv.par?.[k] != null ? `par ${lv.par[k]}` : 'no par'));
    }));
  }

  // Friends who beat the player here (or, unsolved, who cleared it).
  function friendsLine(sd, solved) {
    if (!sd.beatenBy.length) return null;
    const names = sd.beatenBy.map((f) => f.name ?? 'A friend');
    const who = names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join(' and ');
    return h('div', { class: `tile-friends${solved ? ' beaten' : ''}` }, solved ? `Beaten by ${who}` : `Cleared by ${who}`);
  }

  // ---------- the chart beside a card ----------
  const POP_OPEN_MS = 250, POP_GRACE_MS = 400;
  let popFor = null, popPinned = false, popTimer = 0, popPlotState = {};
  const clampPop = () => clampTilePop(pop);
  function showPop(lv, anchor, pin = false) {
    clearTimeout(popTimer);
    popTimer = 0;
    if (popFor !== lv) popPlotState = {};
    popFor = lv;
    popPinned = pin;
    pop.replaceChildren(...popContent(lv));
    pop.classList.remove('hidden');
    placeTilePop(pop, anchor);
    // Everyone's scores on this floor are read when its chart is first shown
    // (the floors list reads only each floor's best): redraw in place without
    // resetting any grace timer or jumping away from the pointer.
    if (signedIn && !cloud.cachedStats(lv.id)) {
      cloud.statsFor(lv.id).then(() => {
        if (popFor === lv && !pop.classList.contains('hidden') && page.isConnected) {
          pop.replaceChildren(...popContent(lv));
          clampPop();
        }
      }, () => {});
    } else if (cloud && !signedIn && cloud.cachedFrontier(lv.id) === null) {
      cloud.publicFrontierFor(lv.id).then((fr) => {
        if (fr.length && popFor === lv && !pop.classList.contains('hidden') && page.isConnected) {
          pop.replaceChildren(...popContent(lv));
          clampPop();
        }
      }, () => {});
    }
  }
  function hidePop() {
    clearTimeout(popTimer);
    popTimer = 0;
    pop.classList.add('hidden');
    popFor = null;
    popPinned = false;
    popPlotState = {};
  }
  // Hovering: shown after a moment, and kept through a grace window when the
  // pointer leaves the card or the chart — even across an adjacent card.
  function hoverPop(lv, anchor) {
    if (popPinned) return;
    clearTimeout(popTimer);
    popTimer = 0;
    if (popFor === lv && !pop.classList.contains('hidden')) return;
    popTimer = setTimeout(() => showPop(lv, anchor), popFor ? POP_GRACE_MS : POP_OPEN_MS);
  }
  function leavePop() {
    if (popPinned) return;
    clearTimeout(popTimer);
    popTimer = 0;
    if (!popFor || pop.classList.contains('hidden')) return;
    popTimer = setTimeout(hidePop, POP_GRACE_MS);
  }
  pop.addEventListener('pointerenter', () => { if (!popPinned) { clearTimeout(popTimer); popTimer = 0; } });
  pop.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') leavePop(); });
  pop.addEventListener('focusout', (e) => {
    if (!popPinned && !pop.contains(e.relatedTarget) && !pop.matches(':hover')) hidePop();
  });

  function popContent(lv) {
    const st = save.levels[lv.id] ?? {};
    const sc = scoresOf(lv);
    const sd = standingOf(lv);
    const best = bestOf(lv);
    const f = floorLabel(lv);
    const rows = AXES.map((k) => h('tr', {},
      h('th', {}, k),
      h('td', { class: parMark(best?.[k], lv.par?.[k])?.cls ?? '' }, best?.[k] ?? '–', sd.top[k] ? h('span', { class: 'ts-top' }, ' ★') : null),
      h('td', {}, lv.par?.[k] ?? '–'),
      sd.record ? h('td', {}, sd.record[k] ?? '–') : null));
    const n = sc.stats?.players;
    const pubFrontier = !signedIn && cloud ? (cloud.cachedFrontier(lv.id) ?? []) : [];
    let note = null;
    if (cloud && !signedIn) {
      note = pubFrontier.length
        ? 'Dashed line: everyone\'s frontier. Sign in for the full score heatmap, friends, and cloud save.'
        : 'Sign in to compare with everyone else\'s scores.';
    }
    else if (signedIn && !sc.stats) note = 'Loading everyone\'s scores…';
    else if (signedIn) note = n ? `Best known: the best of ${n} player${n === 1 ? '\'s' : 's\''} verified scores, par and yours.` : 'Nobody has a verified score here yet.';
    return [
      h('div', { class: 'pop-head' }, floorBadge(lv), h('b', {}, lv.title), f.bonus ? h('span', { class: 'muted small' }, 'Bonus floor') : null),
      h('table', { class: 'pop-table' },
        h('thead', {}, h('tr', {}, h('th'), h('th', {}, 'You'), h('th', {}, 'Par'), sd.record ? h('th', {}, 'Best known') : null)),
        h('tbody', {}, rows)),
      sd.beatenBy.length ? h('ul', { class: 'pop-friends' }, sd.beatenBy.map((b) => h('li', {},
        h('b', b.colour ? { style: { color: b.colour } } : {}, b.name ?? 'A friend'), ': ',
        AXES.filter((k) => b[k] !== null).map((k) => `${b[k]} ${k}`).join(', ')))) : null,
      // Clicking one of the player's points opens the floor with that machine.
      scatterPlot({
        solutions: st.solutions ?? [], par: lv.par, others: sc.stats?.points ?? [], frontier: pubFrontier, friends: sc.friends, width: 340, height: 230,
        state: popPlotState,
        onPick: ctx.openSolution ? (i) => { hidePop(); ctx.openSolution(lv, i); } : undefined,
      }),
      (st.solutions ?? []).length && ctx.openSolution ? h('p', { class: 'pop-note muted small' }, 'Click one of your points to open the floor with that machine.') : null,
      note ? h('p', { class: 'pop-note muted small' }, note) : null,
    ].filter(Boolean);
  }

  // A long brief is cut short with a fade (the cards are all one size).
  function fitBriefs() {
    for (const b of page.querySelectorAll('.tile-brief')) b.classList.toggle('clipped', b.scrollHeight > b.clientHeight + 1);
  }

  let eatPopClick = false;
  const onKey = (e) => {
    eatPopClick = false;
    if (e.key === 'Escape' && !pop.classList.contains('hidden')) hidePop();
  };
  const onDown = (e) => {
    eatPopClick = false;
    if (popPinned && !pop.contains(e.target) && !e.target.closest?.('.tile-chart')) {
      hidePop();
      eatPopClick = true;
      e.stopPropagation();
      return;
    }
    // A touch off the hands (and off the chart) closes a break left open.
    if (e.pointerType === 'touch' && !e.target.closest?.('.tiles.fan > *') && !pop.contains(e.target)) closeShown();
  };
  const onCancel = () => { eatPopClick = false; };
  const onClick = (e) => {
    if (!eatPopClick) return;
    eatPopClick = false;
    e.preventDefault();
    e.stopPropagation();
  };
  let fitFrame = 0;
  const onResize = () => {
    cancelAnimationFrame(fitFrame);
    fitFrame = requestAnimationFrame(() => {
      const wNow = page.querySelector('.deck')?.clientWidth ?? 0, sNow = uiScale();
      if (wNow === lastDeckW && sNow === lastScale) return;
      hidePop();
      layHands();
      pinFoil();
      fitBriefs();
      recordWidth();
    });
  };
  const onScroll = () => { eatPopClick = false; if (!pop.classList.contains('hidden')) hidePop(); };
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointercancel', onCancel, true);
  document.addEventListener('click', onClick, true);
  addEventListener('resize', onResize);
  addEventListener('scroll', onScroll, { passive: true });

  root.replaceChildren(page);
  draw();
  // Everyone's and friends' scores on every floor, read when due: the cards
  // are drawn again with them.
  if (signedIn) cloud.overview().then((got) => { if (got && page.isConnected) draw(); });
  return () => {
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('pointercancel', onCancel, true);
    document.removeEventListener('click', onClick, true);
    removeEventListener('resize', onResize);
    removeEventListener('scroll', onScroll);
    cancelAnimationFrame(fitFrame);
    clearTimeout(popTimer);
  };
}

const AXES = ['croupiers', 'rounds'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function clampTilePop(pop) {
  const pad = 8 * uiScale(), vw = innerWidth, vh = innerHeight;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  const curL = parseFloat(pop.style.left) || pad, curT = parseFloat(pop.style.top) || pad;
  pop.style.left = `${Math.max(pad, Math.min(vw - pw - pad, curL))}px`;
  pop.style.top = `${Math.max(pad, Math.min(vh - ph - pad, curT))}px`;
}

function placeTilePop(pop, anchor) {
  const k = uiScale(), gap = 10 * k, pad = 8 * k;
  const r = anchor.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
  const pw = pop.offsetWidth, ph = pop.offsetHeight;
  let left, top;
  // In a hand, beside the card would cover the cards after it (the ones
  // the pointer moves on to): below it, else above it, if either fits.
  const inHand = !!anchor.closest('.tiles.fan');
  const below = r.bottom + gap + ph <= vh - pad, above = r.top - gap - ph >= pad;
  if (inHand && (below || above)) {
    left = r.left + r.width / 2 - pw / 2;
    top = below ? r.bottom + gap : r.top - gap - ph;
  } else if (r.right + gap + pw <= vw - pad || r.left - gap - pw >= pad) {
    left = r.right + gap + pw <= vw - pad ? r.right + gap : r.left - gap - pw;
    // Push as far vertically clear of the card's row as fits on screen, so
    // part of the adjacent card stays visible to read and hover.
    const keep = r.height * 0.35;
    const topDown = Math.max(pad, Math.min(vh - pad - ph, r.bottom - keep));
    const topUp = Math.max(pad, r.top + keep - ph);
    const freeAbove = topDown - r.top, freeBelow = r.bottom - (topUp + ph);
    top = freeAbove + 24 * k >= freeBelow ? topDown : topUp;
  } else {
    left = r.left + r.width / 2 - pw / 2;
    top = below ? r.bottom + gap : r.top - gap - ph;
  }
  pop.style.left = `${Math.max(pad, Math.min(vw - pw - pad, left))}px`;
  pop.style.top = `${Math.max(pad, Math.min(vh - ph - pad, top))}px`;
}

// December 2026 calendar selector (#/advent): 1 December 2026 falls on a
// Tuesday, so a Monday-first four-week sheet runs [30 Nov, 1..25 Dec, 26..27 Dec].
export function adventSelect(root, ctx) {
  const { save, cloud } = ctx;
  const signedIn = cloud?.state() === 'signed-in';
  const page = h('div', { class: 'select advent-page' });
  const pop = h('div', { class: 'tile-pop hidden' });

  const scoresOf = (lv) => (signedIn ? cloud.floorScores(lv.id) : { everyone: null, stats: null, friends: [] });
  const bestOf = (lv) => (save.levels[lv.id]?.solved ? save.levels[lv.id].best ?? null : null);
  const standingOf = (lv) => {
    const sc = scoresOf(lv);
    return standing({ best: bestOf(lv), par: lv.par, everyone: sc.everyone, friends: sc.friends });
  };

  function devEnter(lv, el) {
    if (!devMode()) return el;
    el.classList.add('dev-enter');
    el.dataset.diff = `diff ${lv.difficulty ?? '?'}`;
    el.setAttribute('title', `${el.getAttribute('title')} (dev mode: click to enter) · difficulty ${lv.difficulty ?? '?'}`);
    el.setAttribute('role', 'link');
    el.tabIndex = 0;
    const go = () => ctx.go(`#/level/${lv.id}`);
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    return el;
  }

  function scoreBox(lv, sd) {
    const best = bestOf(lv);
    return h('div', { class: 'tile-score' }, AXES.map((k) => {
      const m = parMark(best?.[k], lv.par?.[k]);
      return h('div', { class: `ts-axis ${m?.cls ?? ''}${sd.top[k] ? ' top' : ''}` },
        h('span', { class: 'ts-k' }, k),
        h('span', { class: 'ts-v' }, h('b', {}, best?.[k] ?? '–'), m ? h('i', { title: m.title }, m.text) : null,
          sd.top[k] ? h('span', { class: 'ts-top', title: 'Best known score' }, '★') : null),
        h('span', { class: 'ts-par' }, lv.par?.[k] != null ? `par ${lv.par[k]}` : 'no par'));
    }));
  }

  // Score scatter popup on calendar doors.
  const POP_OPEN_MS = 250, POP_GRACE_MS = 400;
  let popFor = null, popPinned = false, popTimer = 0, popPlotState = {};
  const clampPop = () => clampTilePop(pop);
  function popContent(lv) {
    const st = save.levels[lv.id] ?? {};
    const sc = scoresOf(lv);
    const sd = standingOf(lv);
    const best = bestOf(lv);
    const rows = AXES.map((k) => h('tr', {},
      h('th', {}, k),
      h('td', { class: parMark(best?.[k], lv.par?.[k])?.cls ?? '' }, best?.[k] ?? '–', sd.top[k] ? h('span', { class: 'ts-top' }, ' ★') : null),
      h('td', {}, lv.par?.[k] ?? '–'),
      sd.record ? h('td', {}, sd.record[k] ?? '–') : null));
    const pubFrontier = !signedIn && cloud ? (cloud.cachedFrontier(lv.id) ?? []) : [];
    return [
      h('div', { class: 'pop-head' }, floorBadge(lv), h('b', {}, lv.title), h('span', { class: 'muted small' }, `${lv.day} Dec`)),
      h('table', { class: 'pop-table' },
        h('thead', {}, h('tr', {}, h('th'), h('th', {}, 'You'), h('th', {}, 'Par'), sd.record ? h('th', {}, 'Best known') : null)),
        h('tbody', {}, rows)),
      scatterPlot({
        solutions: st.solutions ?? [], par: lv.par, others: sc.stats?.points ?? [], frontier: pubFrontier, friends: sc.friends, width: 340, height: 230,
        state: popPlotState,
        onPick: ctx.openSolution ? (i) => { hidePop(); ctx.openSolution(lv, i); } : undefined,
      }),
      (st.solutions ?? []).length && ctx.openSolution ? h('p', { class: 'pop-note muted small' }, 'Click one of your points to open the floor with that machine.') : null,
    ].filter(Boolean);
  }
  function showPop(lv, anchor, pin = false) {
    clearTimeout(popTimer);
    popTimer = 0;
    if (popFor !== lv) popPlotState = {};
    popFor = lv;
    popPinned = pin;
    pop.replaceChildren(...popContent(lv));
    pop.classList.remove('hidden');
    placeTilePop(pop, anchor);
    if (signedIn && !cloud.cachedStats(lv.id)) {
      cloud.statsFor(lv.id).then(() => {
        if (popFor === lv && !pop.classList.contains('hidden') && page.isConnected) {
          pop.replaceChildren(...popContent(lv));
          clampPop();
        }
      }, () => {});
    } else if (cloud && !signedIn && cloud.cachedFrontier(lv.id) === null) {
      cloud.publicFrontierFor(lv.id).then((fr) => {
        if (fr.length && popFor === lv && !pop.classList.contains('hidden') && page.isConnected) {
          pop.replaceChildren(...popContent(lv));
          clampPop();
        }
      }, () => {});
    }
  }
  function hidePop() {
    clearTimeout(popTimer);
    popTimer = 0;
    pop.classList.add('hidden');
    popFor = null;
    popPinned = false;
    popPlotState = {};
  }
  function hoverPop(lv, anchor) {
    if (popPinned) return;
    clearTimeout(popTimer);
    popTimer = 0;
    if (popFor === lv && !pop.classList.contains('hidden')) return;
    popTimer = setTimeout(() => showPop(lv, anchor), popFor ? POP_GRACE_MS : POP_OPEN_MS);
  }
  function leavePop() {
    if (popPinned) return;
    clearTimeout(popTimer);
    popTimer = 0;
    if (!popFor || pop.classList.contains('hidden')) return;
    popTimer = setTimeout(hidePop, POP_GRACE_MS);
  }
  pop.addEventListener('pointerenter', () => { if (!popPinned) { clearTimeout(popTimer); popTimer = 0; } });
  pop.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') leavePop(); });
  pop.addEventListener('focusout', (e) => {
    if (!popPinned && !pop.contains(e.relatedTarget) && !pop.matches(':hover')) hidePop();
  });

  function doorCell(lv, now, showAll, dec1Dow) {
    const day = lv.day;
    const dow = WEEKDAYS[(dec1Dow + day - 1) % 7];
    const st = save.levels[lv.id] ?? {};
    const open = showAll || isAdventOpen(save, lv, now);
    const isToday = now.getMonth() === 11 && now.getDate() === day;
    if (!open) {
      return devEnter(lv, h('div', {
        class: `cal-cell cal-door locked${day === 25 ? ' day-25' : ''}`,
        'data-day': String(day), 'data-dow': dow,
        title: `Opens ${day} December`,
      },
      h('div', { class: 'cal-door-head' },
        h('span', { class: 'cal-dow-chip' }, dow),
        h('span', { class: 'cal-glyph', 'aria-hidden': 'true' }, day === 25 ? '★' : '❄')),
      h('div', { class: 'cal-door-num' }, String(day)),
      h('div', { class: 'cal-door-lock' }, `Opens ${day} Dec`)));
    }
    const sd = standingOf(lv);
    const tops = AXES.filter((k) => sd.top[k]).length;
    const finish = st.solved ? (tops === 2 ? ' holo' : tops === 1 ? ' foil' : '') : '';
    const el = h('a', {
      class: `cal-door open${day === 25 ? ' day-25' : ''}${isToday ? ' today' : ''}${st.solved ? ' solved' : ''}${finish}`,
      href: `#/level/${lv.id}/story`, 'data-level': lv.id, 'data-day': String(day), 'data-dow': dow,
    },
    finish ? h('div', { class: 'tile-foil', 'aria-hidden': 'true' }) : null,
    h('div', { class: 'cal-door-top' },
      h('span', { class: 'cal-day-badge' },
        h('b', {}, String(day)),
        h('i', {}, day === 25 ? '★' : '❄')),
      h('span', { class: 'cal-dow-chip' }, dow),
      isToday ? h('span', { class: 'cal-today-tag' }, 'Today') : null,
      st.solved
        ? h('span', { class: 'cal-paid' }, 'PAID')
        : h('span', { class: `tile-mark${st.cells?.length ? ' started' : ''}`, 'aria-hidden': 'true' })),
    h('div', { class: 'cal-door-title' }, lv.title),
    h('div', { class: 'cal-door-brief' }, lv.brief ?? ''),
    st.solved ? scoreBox(lv, sd) : h('div', { class: 'tile-score open' },
      h('span', { class: 'ts-state' }, st.cells?.length ? 'In progress' : 'Open'),
      lv.par ? h('span', { class: 'ts-par' }, `par ${lv.par.croupiers ?? '–'} · ${lv.par.rounds ?? '–'}`) : null),
    devMode() ? h('div', { class: 'tile-dev', title: 'Difficulty (dev mode)' }, `diff ${lv.difficulty ?? '?'}`) : null);

    if (finish) {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        el.classList.add('lit');
        el.style.setProperty('--lx', `${Math.round(e.clientX - r.left)}px`);
        el.style.setProperty('--ly', `${Math.round(e.clientY - r.top)}px`);
      });
      el.addEventListener('pointerleave', () => el.classList.remove('lit'));
    }
    const sc = scoresOf(lv);
    const scored = (st.solutions ?? []).some((p) => !p.broken) || sc.everyone?.croupiers != null || sc.stats?.points.length || sc.friends.length;
    if (!scored) return h('div', { class: 'cal-cell tile-slot' }, el);
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hoverPop(lv, el); });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') leavePop(); });
    el.addEventListener('focus', () => { if (el.matches(':focus-visible')) showPop(lv, el); });
    el.addEventListener('blur', (e) => { if (!popPinned && !pop.contains(e.relatedTarget)) hidePop(); });
    return h('div', { class: 'cal-cell tile-slot' }, el,
      h('button', {
        class: 'tile-chart', title: 'Scores chart', 'aria-label': `Scores chart for ${lv.title}`, tabindex: -1,
        onclick: () => { if (popFor === lv && popPinned) hidePop(); else showPop(lv, el, true); },
      }, chartIcon()));
  }

  const padCell = (label, sub = '') => h('div', { class: 'cal-cell cal-pad', 'aria-hidden': 'true' },
    h('span', { class: 'cal-pad-date' }, label),
    sub ? h('span', { class: 'cal-pad-sub' }, sub) : null);

  function draw() {
    hidePop();
    const now = new Date();
    const showAll = devShowAll();
    const dec1Dow = (new Date(now.getFullYear(), 11, 1).getDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const openCount = ADVENT.filter((l) => showAll || isAdventOpen(save, l, now)).length;
    const solvedCount = ADVENT.filter((l) => save.levels[l.id]?.solved).length;
    const unlockedByDate = adventUnlockedDays(now);
    const note = unlockedByDate === 0 && !showAll
      ? (openCount ? `${solvedCount} / ${openCount} open doors cleared · next doors open 1 December` : 'Doors unlock one per day from 1 to 25 December.')
      : `${solvedCount} / ${openCount} open doors cleared · ${openCount} / ${ADVENT.length} unlocked`;

    const leadPads = Array.from({ length: dec1Dow }, (_, i) => {
      const d = 30 - (dec1Dow - 1 - i);
      return padCell(`${d} Nov`, d === 30 ? 'Pass snows shut' : '');
    });
    const tailCount = 6 - ((dec1Dow + 24) % 7);
    const tailNotes = { 26: 'Boxing Day', 27: 'Sleigh departs' };
    const tailPads = Array.from({ length: tailCount }, (_, i) => {
      const d = 26 + i;
      return padCell(`${d} Dec`, tailNotes[d] ?? '');
    });

    page.replaceChildren(...[
      h('header', { class: 'marquee advent-marquee' },
        h('div', { class: 'advent-top-nav' },
          h('a', { class: 'btn ghost small', href: '#/' }, '← All floors'),
          h('button', { class: 'btn ghost small', onclick: () => ctx.help() }, '? How to play'),
          soundButton(),
          cloud ? accountButton(cloud) : null,
          h('button', { class: 'btn ghost small', title: 'Download your progress, or load a save file', onclick: () => saveFileDialog(ctx, ALL_LEVELS) }, 'Save file'),
          channelBadge()),
        h('div', { class: 'marquee-suits advent-garland' }, '❄ ♠ ♦ ★ ♣ ♥ ❄'),
        h('h1', {}, 'Advent Calendar'),
        h('p', { class: 'tagline' }, 'The Winterfeldt Grand · twenty-five winter parlour puzzles, 1–25 December.'),
        h('div', { class: 'marquee-meta' }, h('span', { class: 'meta-count' }, note)),
        solvedCount ? h('div', { class: 'select-legend' },
          h('span', {}, h('b', { class: 'ts-at' }, '✓'), ' par'),
          h('span', {}, h('b', { class: 'ts-under' }, '−1'), ' under par'),
          h('span', {}, h('b', { class: 'ts-over' }, '+1'), ' over par')) : null,
        devBar(() => (ctx.rerender ?? draw)(), () => ctx.rescoreAll())),
      h('section', { class: 'advent-cal', 'aria-label': 'December Advent Calendar' },
        h('div', { class: 'cal-banner' },
          h('span', { class: 'cal-ring', 'aria-hidden': 'true' }),
          h('div', { class: 'cal-month' },
            h('span', { class: 'cal-month-kicker' }, 'THE WINTERFELDT GRAND'),
            h('h2', {}, 'December')),
          h('span', { class: 'cal-ring', 'aria-hidden': 'true' })),
        h('div', { class: 'cal-weekdays', 'aria-hidden': 'true' },
          WEEKDAYS.map((d) => h('div', { class: 'cal-wd' }, d))),
        h('div', { class: 'cal-grid' },
          ...leadPads,
          ADVENT.map((lv) => doorCell(lv, now, showAll, dec1Dow)),
          ...tailPads)),
      pop].filter(Boolean));

    // Pin foil coordinates for any foil/holo doors.
    page.querySelectorAll('.cal-grid .tile-slot').forEach((slot, j) => {
      slot.style.setProperty('--px', `${j * 47}px`);
      slot.style.setProperty('--py', `${(j % 7) * 31}px`);
    });
  }

  let eatPopClick = false;
  const onKey = (e) => {
    eatPopClick = false;
    if (e.key === 'Escape' && !pop.classList.contains('hidden')) hidePop();
  };
  const onDown = (e) => {
    eatPopClick = false;
    if (popPinned && !pop.contains(e.target) && !e.target.closest?.('.tile-chart')) {
      hidePop();
      eatPopClick = true;
      e.stopPropagation();
    }
  };
  const onCancel = () => { eatPopClick = false; };
  const onClick = (e) => {
    if (!eatPopClick) return;
    eatPopClick = false;
    e.preventDefault();
    e.stopPropagation();
  };
  const onScroll = () => { eatPopClick = false; if (!pop.classList.contains('hidden')) hidePop(); };
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('pointercancel', onCancel, true);
  document.addEventListener('click', onClick, true);
  addEventListener('resize', onScroll);
  addEventListener('scroll', onScroll, { passive: true });

  root.replaceChildren(page);
  draw();
  if (signedIn) cloud.overview().then((got) => { if (got && page.isConnected) draw(); });
  return () => {
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('pointercancel', onCancel, true);
    document.removeEventListener('click', onClick, true);
    removeEventListener('resize', onScroll);
    removeEventListener('scroll', onScroll);
    clearTimeout(popTimer);
  };
}


// A small staircase chart, for the chart button.
const chartIcon = () => s('svg', { class: 'chart-icon', viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' },
  s('path', { d: 'M2 1.5V14.5H15', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }),
  s('path', { d: 'M5 3V8.5H9V11.5H13.5', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5 }),
  s('circle', { cx: 5, cy: 8.5, r: 1.6, fill: 'currentColor' }), s('circle', { cx: 9, cy: 11.5, r: 1.6, fill: 'currentColor' }));

// Ink drawings for a few stories: [file in assets/, layout, what it shows].
const STORY_ART = {
  'first-night': ['parlour', 'art-wide', 'Ink drawing of the shuttered parlour: a long bar under a hanging lamp, and stairs climbing to a dark door'],
  'lucky-seven': ['thursday', 'art-side', 'Ink portrait of Old Thursday in a battered top hat, a seven of hearts in his fingers'],
  'lucky-number': ['dmitri', 'art-side', 'Ink portrait of Dmitri, spectacles on, writing in a ruled ledger under a clock at nine'],
};

// A paragraph of a story. The words of the Owner's `note`, if they are in it
// (in quotes), are shown where they stand as a slip typed in violet: on a
// line of its own after a colon, else within the sentence.
function storyText(text, note) {
  const at = note ? text.indexOf(`"${note}"`) : -1;
  if (at < 0) return h('p', {}, text);
  const before = text.slice(0, at), after = text.slice(at + note.length + 2).trimStart();
  if (!/:\s*$/.test(before)) return h('p', {}, before, h('q', { class: 'slip-in' }, note), text.slice(at + note.length + 2));
  return [h('p', {}, before.trimEnd()), h('blockquote', { class: 'slip' }, note), after ? h('p', {}, after) : null];
}

export function storyScreen(root, ctx, level) {
  const backHash = isAdvent(level) ? '#/advent' : '#/';
  const backText = isAdvent(level) ? '← Advent calendar' : '← All floors';
  const ls = ctx.save.levels[level.id];
  const decoded = ls?.solved ? sealedMessagesOf(level) : [];
  const go = () => ctx.go(`#/level/${level.id}`);
  const onKey = (e) => {
    if (ctx.helpOpen() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); ctx.go(backHash); return; }
    if (e.target.closest?.('button, a, input, textarea, select, summary, [role="button"]')) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
  };
  document.addEventListener('keydown', onKey);
  root.replaceChildren(h('div', { class: 'story' },
    h('article', { class: 'story-card' },
      storyHead(level),
      h('h1', {}, level.title),
      STORY_ART[level.id] ? h('img', { class: `story-art ${STORY_ART[level.id][1]}`, src: `assets/${STORY_ART[level.id][0]}.svg`, alt: STORY_ART[level.id][2] }) : null,
      (level.story ?? []).map((p) => storyText(p, level.note)),
      h('div', { class: 'story-brief' }, h('span', { class: 'stat-k' }, 'Tonight'), h('div', {}, level.brief ?? '')),
      decoded.length ? h('div', { class: 'story-brief story-decoded' },
        h('span', { class: 'stat-k' }, decoded.length === 1 ? 'Decoded message' : 'Decoded messages'),
        h('div', { class: 'decoded-list' }, decoded.map((m) =>
          h('div', { class: 'decoded-row' },
            h('span', { class: 'decoded-tag' }, `Test ${m.testNumber}`),
            h('span', { class: 'decoded-text' }, h('span', { class: 'dec-ch got' }, m.plain)))))) : null,
      storyScore(ls, level.par),
      h('div', { class: 'story-actions' },
        h('div', { class: 'story-back' },
          h('button', { class: 'btn ghost', onclick: () => ctx.go(backHash) }, backText),
          // A tutorial finished or skipped can be shown again, on an empty
          // floor (the tutorial floors are small). A one-step note just
          // shows again, over the machine as it is.
          level.tutorial?.length && tutorialDone(level.id) ? h('button', {
            class: 'btn ghost coach-again',
            onclick: () => {
              forgetTutorial(level.id);
              const ls = ctx.save.levels[level.id];
              if (level.tutorial.length > 1 && ls?.cells?.length) {
                ls.cells = [];
                ctx.persist();
                ctx.cloud?.levelChanged(level.id, { work: true });
              }
              go();
            },
          }, 'Replay tutorial') : null,
          level.id === 'solitaire' && ctx.save.epilogue
            ? h('button', { class: 'btn ghost', onclick: () => ctx.go('#/epilogue') }, 'Epilogue →') : null),
        h('button', { class: 'btn gold', onclick: go, autofocus: true }, 'Open the floor →')))));
  return () => document.removeEventListener('keydown', onKey);
}

// Final story panel opened by cracking the floor safe under the mahogany bar
// on Opening Night (#/epilogue), leading into the credits roll and unlocking
// "The floor".
export const EPILOGUE = {
  kicker: 'Epilogue · Under the Floorboards',
  title: 'Under the Bar',
  paragraphs: [
    'The brass bolts draw back with a soft click that nobody has heard in thirty winters. Inside the floor safe lies an oiled-silk packet packed in haste on a rainy Tuesday night by a man who expected to be at the bottom of the river before dawn, and knew that even if he lived, he could never come home or speak his own name again without leading two crime families straight to your door.',
    'Wrapped inside is a faded snapshot of a small child perched on the original cash desk in an oversized waistcoat, holding up a seven of hearts; the brass-mounted copper printing plate for the house’s Ace of Spades; a bundle of pencilled early floor plans from the room’s first life; and a folded letter written in steady fountain pen that Tuesday night, telling you how proud he already was of your hands, asking you to forgive a promise he did not know how to keep, and leaving you everything he built if you ever found your way back.',
    'You lock the photograph and the letter safely away again and slide the mahogany bar back into its marks. Just before opening time the next evening, rain taps the front glass and the street door chimes. Old Thursday steps in, shakes out his threadbare coat, and takes his usual chair at Table 4, waving away a drink on the house. This river has long ears: to the families and the Commission, the unseen Owner must stay upstairs forever, and the regular at Table 4 can never be more than an old stage magician playing penny hearts by the door. You take a fresh pack of hearts from the counter, pull a seven quietly to the top, walk over to Table 4, and ask if he’d care for a hand before the tables fill. Across the worn green baize, his eyes crinkle, and he says he has all evening.',
  ],
  noteTitle: 'In the floor safe',
  note: 'Unlocked: The floor (early floor plans from before Opening Night, now open on the floors list).',
};

export function epilogueScreen(root, ctx) {
  if (markEpilogueSeen(ctx.save)) ctx.persist();
  const goCredits = () => ctx.go('#/credits');
  const onKey = (e) => {
    if (ctx.helpOpen() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); ctx.go('#/'); return; }
    if (e.target.closest?.('button, a, input, textarea, select, summary, [role="button"]')) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goCredits(); }
  };
  document.addEventListener('keydown', onKey);
  root.replaceChildren(h('div', { class: 'story epilogue-story' },
    h('article', { class: 'story-card epilogue-card' },
      h('div', { class: 'story-head' },
        h('span', { class: 'floor-badge black big', title: 'Ace of Spades' }, h('b', {}, 'A'), h('i', {}, '♠')),
        h('div', { class: 'story-no' }, h('span', {}, '♠'), ` ${EPILOGUE.kicker}`)),
      h('h1', {}, EPILOGUE.title),
      EPILOGUE.paragraphs.map((p) => h('p', {}, p)),
      h('div', { class: 'story-brief' }, h('span', { class: 'stat-k' }, EPILOGUE.noteTitle), h('div', {}, EPILOGUE.note)),
      h('div', { class: 'story-actions' },
        h('div', { class: 'story-back' },
          h('button', { class: 'btn ghost', onclick: () => ctx.go('#/') }, '← All floors'),
          ctx.openFloor ? h('button', { class: 'btn ghost', onclick: () => ctx.openFloor() }, 'Visit the floor →') : null),
        h('button', { class: 'btn gold', onclick: goCredits, autofocus: true }, 'Roll credits →')))));
  return () => document.removeEventListener('keydown', onKey);
}

// Your best on a cleared floor, against par; par alone otherwise.
function storyScore(ls, par) {
  const best = ls?.solved ? ls.best : null;
  if (!best && !par) return null;
  const count = (k) => {
    const m = parMark(best?.[k], par?.[k]);
    return h('span', { class: 'story-count' }, h('b', {}, best?.[k] ?? par?.[k] ?? '–'), ` ${k}`,
      m ? h('i', { class: m.cls, title: m.title }, m.text) : null);
  };
  return h('div', { class: 'story-score' }, h('span', { class: 'stat-k' }, best ? 'Your best' : 'Par'), count('croupiers'), count('rounds'),
    best && par ? h('span', { class: 'story-par' }, `par ${par.croupiers ?? '–'} · ${par.rounds ?? '–'}`) : null);
}

function storyHead(level) {
  const f = floorLabel(level);
  if (f.advent) {
    return h('div', { class: 'story-head' },
      floorBadge(level, 'big'),
      h('div', { class: 'story-no' }, h('span', { class: 'advent-flake' }, f.glyph), ' Advent Calendar',
        h('span', { class: 'story-floor' }, ` · ${f.day} December 2026`)));
  }
  if (f.bonus) {
    return h('div', { class: 'story-head' },
      floorBadge(level, 'big'),
      h('div', { class: 'story-no' }, h('span', { class: 'bonus-star' }, '★'), ' Bonus deck',
        h('span', { class: 'story-floor' }, ` · Floor ${f.text}`)));
  }
  if (f.floor) {
    return h('div', { class: 'story-head' },
      floorBadge(level, 'big'),
      h('div', { class: 'story-no' }, h('span', {}, '✦'), ' The floor',
        h('span', { class: 'story-floor' }, ` · Floor ${f.text}`)));
  }
  const c = chapterInfo(level.chapter ?? 1);
  return h('div', { class: 'story-head' },
    floorBadge(level, 'big'),
    h('div', { class: 'story-no' }, h('span', { class: c.red ? 'red' : '' }, c.glyph), ` ${c.suitName}`, c.name ? ` · ${c.name}` : '',
      h('span', { class: 'story-floor' }, ` · Floor ${f.text}`)));
}

// Help panel, generated from the croupier table. Special cards are only
// explained once a floor that allows them is open.
export function helpPanel(close, save, extraSpecials = []) {
  const portTag = (p) => {
    const st = PORT_STYLE[p];
    return h('span', { class: `port-tag${st.input ? ' input' : ''}`, style: st.input ? { color: st.color, borderColor: st.color } : { background: st.color } }, st.label);
  };
  const unlocked = new Set([...(save ? specialCardsUnlocked(save) : []), ...extraSpecials]);
  const specials = SPECIALS.filter((c) => unlocked.has(c));
  const rows = Object.entries(CROUPIERS).map(([fn, c]) => h('tr', {},
    h('td', {}, portrait(fn === 'riffle' ? { kind: 'croupier', fn } : sampleCell(fn))),
    h('td', {}, h('b', {}, c.name), h('div', { class: 'muted small' }, fn)),
    h('td', {}, c.desc, c.params ? h('div', { class: 'muted small' }, 'Options: ', Object.values(c.params).map(optionText).join(', ')) : null),
    h('td', { class: 'ports-cell' }, c.deal ? portTag('to') : null, c.ports.map(portTag), (c.sides ?? []).map(portTag))));
  return h('div', { class: 'modal-back', onclick: (e) => { if (e.target === e.currentTarget) close(); } },
    h('div', { class: 'modal help' },
      h('button', { class: 'modal-x', onclick: close, title: 'Close (Esc)', 'aria-label': 'Close' }, '×'),
      h('h2', {}, 'How the house works'),
      h('ul', { class: 'rules' },
        h('li', {}, 'The ', h('b', {}, 'card player'), ' hands out the test hands one at a time. Hands that should win must reach the ', h('b', {}, 'chip desk'), '; every other card must end up on the floor.'),
        h('li', {}, 'On most floors the players and chip desks can be moved: drag them to move them, and turn a player as you would point a port. In the first chapter, and where their places are part of the puzzle, they are ', h('b', {}, 'bolted to the floor'), ' (drawn with bolts in the corners).'),
        h('li', {}, 'Each croupier has named ', h('b', {}, 'output ports'), '. Point each port at a side of its hex. A port left on ', h('b', {}, '✕ floor'), ', or pointing at a hex with no table, drops its cards.'),
        h('li', {}, 'Croupiers accept hands from any side. Every round, each croupier takes a hand if it can, acts, and hands its results on; a croupier whose way is blocked waits.'),
        h('li', {}, 'A hand\'s top card is drawn first (leftmost). House cards from shoes are drawn dashed.'),
        h('li', {}, 'A floor is cleared when every test passes, and then its check deals: extra random deals, so a machine has to follow the floor\'s rule, not just get the tests right.'),
        h('li', {}, 'Scores: croupiers placed and rounds (the total over all the tests; check deals don\'t count). Fewer is better.'),
        h('li', {}, 'Signing in with Google (optional, from the floors list) uploads the machines you solve floors with and shows everyone\'s scores behind your own on each floor\'s chart. Other players see only how many players got each score, never your machines. Until you sign in, nothing leaves your browser, and the account menu can delete everything signing in stored. See the ', h('a', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, 'privacy notice'), '.')),
      h('h3', {}, 'Croupiers'),
      h('table', { class: 'help-table' }, h('tbody', {}, rows)),
      specials.length ? specialHelp(specials) : null,
      h('h3', {}, 'Controls'),
      // Keyboard and mouse controls only where there is a mouse, touch ones
      // only where there is a touch screen (style.css: .kbd-only, .touch-only).
      h('div', { class: 'keys-grid' },
        [['Tap an empty hex', 'pick a croupier to place there', 'touch'], ['Long-press a croupier in the picker', 'read about it', 'touch'],
          ['Click an empty hex', 'pick a croupier to place there', 'kbd'], ['Point at a croupier in the picker', 'read about it', 'kbd'],
          ['Long-press an edge', 'pick which port points there', 'touch'], ['Ctrl-click an edge', 'pick which port points there', 'kbd'], ['Long-press a port in that menu', 'point it and keep the menu open', 'touch'], ['Shift-click a port in that menu', 'point it and keep the menu open', 'kbd'], ['Long-press', 'pick up croupiers (drag for more)', 'touch'],
          ['Pinch / drag', 'zoom / pan the floor', 'touch'],
          ['Space', 'play / pause', 'kbd'], ['.', 'step', 'kbd'], [',', 'step back', 'kbd'], ['R', 'reset the run', 'kbd'], ['F', 'next speed', 'kbd'],
          ['1–9', 'place a croupier at the pointer', 'kbd'], ['Del', 'remove selected', 'kbd'],
          ['[ ] M Shift+M', 'turn / mirror (left to right, top to bottom) the selected croupier or group', 'kbd'], ['Shift-drag', 'pick up croupiers in a box', 'kbd'], ['Shift-click', 'pick up one more croupier', 'kbd'], ['Enter / Esc', 'put a group down', 'kbd'],
          ['Q E A D Z C', 'point the active port NW NE W E SW SE, then the next', 'kbd'],
          ['X', 'active port to floor', 'kbd'], ['Tab / Ctrl+wheel', 'next port (Shift+Tab, wheel up: the one before)', 'kbd'], ['Ctrl+Z', 'undo', 'kbd'], ['Wheel / drag', 'zoom / pan the floor', 'kbd'], ['+ − 0', 'zoom in, out, fit', 'kbd'],
          ['Esc', 'cancel / deselect', 'kbd'], ['Right-click', 'remove a croupier', 'kbd']]
          .map(([k, v, only]) => h('div', { class: only ? `${only === 'kbd' ? 'kbd' : 'touch'}-only` : null }, h('kbd', {}, k), ' ', v)))));
}

// "n (1–13, default 5)" or "rule (high / top)".
function optionText(p) {
  const o = p.options;
  const numeric = o.every((x, k) => typeof x === 'number' && (k === 0 || x === o[k - 1] + 1));
  const range = numeric && o.length > 3 ? `${o[0]}–${p.max ?? o[o.length - 1]}` : o.join(' / ');
  return `${p.label} (${range}${p.default !== undefined && numeric ? `, default ${p.default}` : ''})`;
}

function specialHelp(cards) {
  return h('div', { class: 'help-special' },
    h('h3', {}, 'Special cards'),
    h('p', { class: 'muted small' }, 'Shoes on some late floors may deal special cards. Type them in a shoe\'s deck as ',
      cards.map((c, k) => [k ? ', ' : '', h('kbd', {}, c)]), '.'),
    h('table', { class: 'help-table special' }, h('tbody', {}, cards.map((c) => h('tr', { 'data-card': c },
      h('td', {}, handEl([c])),
      h('td', {}, h('b', {}, SPECIAL_FACE[c].name), h('div', { class: 'muted small' }, c)),
      h('td', {}, SPECIAL_RULES[c]))))));
}

const SPECIAL_RULES = {
  '?': 'Wild. It has no suit.',
  '??': 'Wild. It counts as every suit.',
  '$': 'No value and no suit. First in new deck order.',
  '$$': 'No value and no suit. Last in new deck order.',
};
