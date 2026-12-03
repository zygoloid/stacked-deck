// Floor numbering: every floor is a playing card. finishChapter / finishBonus
// (src/levels/shared.js) fill `card` on campaign and bonus levels ('AS'…'KS'
// for suit floors, '?', '??', '$', '$$' for the finale); without one (such as
// a fixture in test/ui-levels.js), campaign floors fall back to chapter +
// position and bonus floors to B1, B2, ...
//
// The floor's levels (catalog.js FLOOR) keep the card they had in the
// campaign.
import { CHAPTERS, CHAPTER_SUITS, FINALE_CARDS } from '../levels.js';
import { CAMPAIGN as LEVELS, BONUS, FLOOR, ADVENT } from './catalog.js';
import { h, SUIT_GLYPH, SUIT_NAME, isSpecialCard, rankText, cardClass, SPECIAL_FACE } from './dom.js';
import { RANKS } from '../cards.js';

const isSuitCard = (c) => typeof c === 'string' && c.length === 2 && RANKS.includes(c[0]) && c[1] in SUIT_GLYPH;
const chapterOf = (lv) => lv.chapter ?? 1;

// Position (1-based) of LEVELS[i] within its chapter.
function position(i) {
  const ch = chapterOf(LEVELS[i]);
  return LEVELS.slice(0, i + 1).filter((l) => chapterOf(l) === ch).length;
}

// The card string for LEVELS[i] ('AS', '?', ...) or null when there is none
// (a fallback position past K, or past the four finale cards).
export function floorCardOf(i) {
  const lv = LEVELS[i];
  if (isSuitCard(lv.card) || isSpecialCard(lv.card)) return lv.card;
  const ch = chapterOf(lv), n = position(i);
  if (CHAPTER_SUITS[ch]) return n <= 13 ? RANKS[n - 1] + CHAPTER_SUITS[ch] : null;
  return n <= FINALE_CARDS.length ? FINALE_CARDS[n - 1] : null;
}

// Campaign index of a floor given as an index or a level (-1: not in the campaign).
const indexOf = (x) => (typeof x === 'number' ? x : LEVELS.indexOf(x));

function bonusLabel(lv) {
  const card = lv.card;
  if (isSuitCard(card) || isSpecialCard(card)) return { ...cardLabel(card), bonus: true };
  const text = typeof card === 'string' && card ? card : `B${BONUS.indexOf(lv) + 1}`;
  return { card: null, text, rank: text, glyph: '', cls: 'plain', special: false, bonus: true };
}

function adventLabel(lv) {
  const day = lv.day ?? (ADVENT.indexOf(lv) + 1);
  const rank = String(day);
  const glyph = day === 25 ? '★' : '❄';
  return { card: null, text: `${day} Dec`, rank, glyph, cls: 'advent', special: false, advent: true, day };
}

function cardLabel(card) {
  if (isSpecialCard(card)) {
    const f = SPECIAL_FACE[card];
    return { card, text: card, rank: f.face, glyph: f.pip, cls: cardClass(card), special: true, name: f.name };
  }
  return { card, text: rankText(card) + SUIT_GLYPH[card[1]], rank: rankText(card), glyph: SUIT_GLYPH[card[1]], cls: cardClass(card), special: false, suit: card[1] };
}

// { card, text, rank, glyph, cls, special, bonus?, advent? } for a floor (a
// campaign index, or any level object). `text` is the short label ("A♠",
// "10♥", "?", "1 Dec"); a campaign floor without a card is "chapter-position".
export function floorLabel(x) {
  const i = indexOf(x);
  if (i < 0 && ADVENT.includes(x)) return adventLabel(x);
  // The floor's levels keep the campaign card they had (not a bonus card).
  if (i < 0 && FLOOR.includes(x) && (isSuitCard(x.card) || isSpecialCard(x.card))) return { ...cardLabel(x.card), floor: true };
  if (i < 0) return bonusLabel(x);
  const card = floorCardOf(i);
  if (!card) {
    const text = `${chapterOf(LEVELS[i])}-${position(i)}`;
    return { card: null, text, rank: text, glyph: '', cls: 'plain', special: false };
  }
  return cardLabel(card);
}

// The suit a chapter is played in (from its floors' cards), or null.
export function chapterSuit(ch) {
  for (let i = 0; i < LEVELS.length; i++) {
    if (chapterOf(LEVELS[i]) !== ch) continue;
    const c = floorCardOf(i);
    if (c && isSuitCard(c)) return c[1];
  }
  return null;
}

// { glyph, suitName, name, red } for a chapter heading.
export function chapterInfo(ch) {
  const suit = chapterSuit(ch);
  return {
    suit, glyph: suit ? SUIT_GLYPH[suit] : '✦', red: suit === 'H' || suit === 'D',
    suitName: suit ? SUIT_NAME[suit] : (CHAPTER_SUITS[ch] ? `Chapter ${ch}` : 'Finale'),
    name: CHAPTERS?.[ch] ?? '',
  };
}

// The floor's card as a small inline badge (editor top bar, story screen);
// `x` is a campaign index or a level.
export function floorBadge(x, cls = '') {
  const f = floorLabel(x);
  const title = f.advent ? `${f.day} December 2026` : f.special ? f.name : `${f.bonus ? 'Bonus floor' : 'Floor'} ${f.text}`;
  return h('span', { class: `floor-badge ${f.cls}${f.bonus ? ' bonus' : ''} ${cls}`, title },
    h('b', {}, f.rank), f.glyph ? h('i', {}, f.glyph) : null);
}
