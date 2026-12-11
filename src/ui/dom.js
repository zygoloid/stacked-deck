// Tiny DOM helpers and card faces.
import { expectedPayouts, payoutHand } from '../engine.js';

const SVGNS = 'http://www.w3.org/2000/svg';

function apply(el, attrs, children, svg) {
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (!svg && k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const h = (tag, attrs, ...children) => apply(document.createElement(tag), attrs, children, false);
export const s = (tag, attrs, ...children) => apply(document.createElementNS(SVGNS, tag), attrs, children, true);

// How much bigger than at its design size the page is drawn: 1rem in px over
// 16 (style.css scales the root font size with the window). Code that lays
// things out in px multiplies its sizes by this.
export const uiScale = () => (typeof document === 'undefined' ? 1
  : parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1);

// An arrow towards side d (0 E, then clockwise: SE SW W NW NE), drawn the
// same in every direction (the arrow characters aren't, in some fonts: E
// and W can be thin dashes). The diagonals are drawn at 45°, not the hex's
// true 60°: steeper, NE and NW read as a crooked north. As big as the text
// around it; currentColor.
const ARROW_ANGLE = [0, 45, 135, 180, 225, 315];
export function arrowEl(d, cls = '') {
  return s('svg', { class: `arrow ${cls}`.trim(), viewBox: '-8 -8 16 16', 'aria-hidden': 'true' },
    s('g', { transform: `rotate(${ARROW_ANGLE[d]})` },
      s('path', { d: 'M-5.5 0H4.5M0.5-4.5L5 0L0.5 4.5' })));
}

export const SUIT_GLYPH = { S: '♠', D: '♦', C: '♣', H: '♥' };
export const SUIT_NAME = { S: 'Spades', D: 'Diamonds', C: 'Clubs', H: 'Hearts' };

// Special cards (late game, dealt only by shoes): how they are drawn.
//   cls    extra class on the card (style.css colours them)
//   face   the big centred text on a card face
//   pip    the small mark in the corner (jokers: a star)
export const SPECIAL_FACE = {
  '?': { cls: 'joker mono', face: '?', pip: '★', name: 'Monochrome joker', blurb: 'wild for value, no suit' },
  '??': { cls: 'joker colour', face: '??', pip: '★', name: 'Colour joker', blurb: 'wild for value, counts as every suit' },
  '$': { cls: 'ad front', face: '$', pip: '', name: 'Front advertising card', blurb: 'no value and no suit; first in new deck order' },
  '$$': { cls: 'ad back', face: '$$', pip: '', name: 'Back advertising card', blurb: 'no value and no suit; last in new deck order' },
};
export const isSpecialCard = (c) => Object.hasOwn(SPECIAL_FACE, c);
export const rankText = (c) => (isSpecialCard(c) ? SPECIAL_FACE[c].face : c[0] === 'T' ? '10' : c[0]);
export const isRed = (c) => !isSpecialCard(c) && (c[1] === 'H' || c[1] === 'D');
export const cardText = (c) => (isSpecialCard(c) ? c : rankText(c) + SUIT_GLYPH[c[1]]);
export const cardName = (c) => (isSpecialCard(c) ? SPECIAL_FACE[c].name : cardText(c));
// Class list for a card face: colour plus, for special cards, their kind.
export const cardClass = (c) => (isSpecialCard(c) ? `spc ${SPECIAL_FACE[c].cls}` : isRed(c) ? 'red' : 'black');

// One little HTML card.
export function cardEl(c, cls = '') {
  if (isSpecialCard(c)) {
    const f = SPECIAL_FACE[c];
    return h('span', { class: `card ${cardClass(c)} ${cls}`, title: f.name },
      h('b', {}, f.face), f.pip ? h('i', {}, f.pip) : null);
  }
  const rank = rankText(c);
  return h('span', { class: `card ${cardClass(c)} ${cls}` }, h('b', rank.length > 1 ? { class: 'ten' } : {}, rank), h('i', {}, SUIT_GLYPH[c[1]]));
}

// A card's letter on floors with `letters`:
//   letters === 52 (Solitaire): ♣ A..K = A..M, ♦ A..K = N..Z, ♥ A..K = a..m, ♠ A..K = n..z;
//   letters === true (26-letter): ♣/♥ A..K = A..M, ♦/♠ A..K = N..Z.
// Special cards have no letter.
const RANK_VALUE = { A: 1, T: 10, J: 11, Q: 12, K: 13 };
const RANKS_STR = 'A23456789TJQK';
export function cardLetter(c, letters = true) {
  if (isSpecialCard(c)) return null;
  const v = RANK_VALUE[c[0]] ?? Number(c[0]);
  if (letters === 52) {
    const n = 'CDHS'.indexOf(c[1]) * 13 + v;
    return n <= 26 ? String.fromCharCode(64 + n) : String.fromCharCode(70 + n);
  }
  return String.fromCharCode(64 + v + (c[1] === 'D' || c[1] === 'S' ? 13 : 0));
}
// The playing card for an ASCII letter in the 52-letter cipher (A..Z -> ♣/♦, a..z -> ♥/♠), or null.
export function letterCard(ch) {
  const code = ch?.charCodeAt?.(0) ?? 0;
  const n = code >= 65 && code <= 90 ? code - 64 : code >= 97 && code <= 122 ? code - 70 : 0;
  return n ? RANKS_STR[(n - 1) % 13] + 'CDHS'[Math.floor((n - 1) / 13)] : null;
}
// A hand's letters, or null if a card has none.
export const handLetters = (hand, letters = true) =>
  (hand.every((c) => cardLetter(c, letters)) ? hand.map((c) => cardLetter(c, letters)).join('') : null);

// Sealed fixed-test messages on a `sealed` + `letters` floor (tests 2..fixedCount;
// test 1 is the unsealed example): [{ testNumber, cipher, plain }, ...].
export function sealedMessagesOf(level) {
  if (!level?.sealed || !level?.letters || !level.tests?.fixedCount) return [];
  const mode = level.letters;
  const out = [];
  for (let i = 1; i < level.tests.fixedCount; i++) {
    const inputs = level.tests[i];
    if (!inputs) continue;
    const plain = expectedPayouts(level, inputs).map((p) => handLetters(payoutHand(p), mode) ?? '').join('');
    if (!plain) continue;
    const rawCipher = inputs.filter((h) => h && h.length <= 4).map((h) => handLetters(h, mode) ?? '').join('');
    const cipher = rawCipher.slice(0, plain.length).padEnd(plain.length, '·');
    out.push({ testNumber: i + 1, cipher, plain });
  }
  return out;
}

// A hand as a row of little HTML cards.
export function handEl(hand, cls = '') {
  return h('span', { class: `hand ${cls}` }, hand.map((c) => cardEl(c)));
}

export const fmtCards = (cards) => cards.map((c) => (c[0] === 'T' && c.length === 2 ? '10' + c[1] : c)).join(' ');
