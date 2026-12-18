// Unit tests for src/ui/clipboard.js: JSON serialization, floor-aware
// validation/filtering, mover matching, shoe card filtering, and notices.
import assert from 'node:assert';
import { ALL_LEVELS } from '../src/levels.js';
import { MAX_DECK } from '../src/score.js';
import {
  CLIPBOARD_FORMAT, CLIPBOARD_VERSION,
  serializeClipboardCells, parseClipboardCells, pasteNotice,
} from '../src/ui/clipboard.js';

const byId = new Map(ALL_LEVELS.map((l) => [l.id, l]));
const opening = byId.get('opening-night'); // bolted, pass only
const upperHand = byId.get('upper-hand');  // movable 1 player + 1 desk, war(high) + dup + cut + pass
const potLuck = byId.get('pot-luck');      // movable players A/B + desks X/Y
const followSuit = byId.get('follow-suit'); // movable players A..D + desks X..W
const topWarFloor = ALL_LEVELS.find((l) => l.croupiers.includes('war') && (l.warRules ?? ['high']).length === 1 && l.warRules?.[0] === 'top');
const highWarFloor = ALL_LEVELS.find((l) => l.croupiers.includes('war') && l.croupiers.includes('shoe') && !(l.specialCards?.length) && (l.warRules ?? ['high']).length === 1 && (l.warRules ?? ['high'])[0] === 'high');
const specialShoeFloor = ALL_LEVELS.find((l) => l.croupiers.includes('shoe') && (l.specialCards ?? []).includes('?'));
assert(opening && upperHand && potLuck && followSuit && highWarFloor && specialShoeFloor);

// Envelope and non-matching text.
assert.strictEqual(parseClipboardCells('hello world', opening), null);
assert.strictEqual(parseClipboardCells('[]', opening), null);
assert.strictEqual(parseClipboardCells('{}', opening), null);
assert.strictEqual(parseClipboardCells(JSON.stringify({ format: 'other', version: 1, cells: [] }), opening), null);
assert.strictEqual(parseClipboardCells(JSON.stringify({ format: CLIPBOARD_FORMAT, version: 1, cells: 'nope' }), opening), null);
{
  const future = parseClipboardCells(JSON.stringify({ format: CLIPBOARD_FORMAT, version: CLIPBOARD_VERSION + 1, cells: [] }), opening);
  assert(future?.error);
  const n = pasteNotice(future);
  assert.strictEqual(n?.kind, 'bad');
  assert.match(n.text, /newer version/);
}

// Round-trip serialization strips `facing` and preserves croupiers, shoes, and movers.
{
  const sample = [
    { at: [-1, 0], kind: 'croupier', fn: 'pass', out: { out: 0 }, facing: 2 },
    { at: [0, 0], kind: 'shoe', out: 1, deck: ['AS', 'KH'], once: true },
    { at: [-2, 0], kind: 'source', out: 3 },
    { at: [2, 0], kind: 'payout' },
  ];
  const raw = serializeClipboardCells(sample);
  const parsedObj = JSON.parse(raw);
  assert.strictEqual(parsedObj.format, CLIPBOARD_FORMAT);
  assert.strictEqual(parsedObj.version, CLIPBOARD_VERSION);
  assert(!('facing' in parsedObj.cells[0]), 'facing stripped on serialize');

  const res = parseClipboardCells(raw, highWarFloor);
  assert.strictEqual(res.ignoredTiles, 0);
  assert.strictEqual(res.droppedCards, 0);
  assert.strictEqual(res.cells.length, 4);
  assert.deepStrictEqual(res.cells[0], { at: [-1, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } });
  assert.deepStrictEqual(res.cells[1], { at: [0, 0], kind: 'shoe', out: 1, deck: ['AS', 'KH'], once: true });
  assert.deepStrictEqual(res.cells[2], { at: [-2, 0], kind: 'source', out: 3 });
  assert.deepStrictEqual(res.cells[3], { at: [2, 0], kind: 'payout' });
  assert.strictEqual(pasteNotice(res), null);
}

// Bolted floor ignores players and chip desks, plus disallowed croupiers.
{
  const raw = serializeClipboardCells([
    { at: [-1, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } },
    { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'high', dealer: 4, out: { win: 0 } },
    { at: [1, 0], kind: 'shoe', out: 0, deck: ['?', '1S'] },
    { at: [-2, 0], kind: 'source', out: 0 },
    { at: [2, 0], kind: 'payout' },
  ]);
  const res = parseClipboardCells(raw, opening);
  assert.strictEqual(res.cells.length, 1);
  assert.strictEqual(res.cells[0].fn, 'pass');
  assert.strictEqual(res.ignoredTiles, 4);
  assert.strictEqual(res.droppedCards, 0, 'dropped cards on an ignored shoe are not counted');
  const n = pasteNotice(res);
  assert.strictEqual(n.kind, '');
  assert.match(n.text, /4 tiles/);
}

// All tiles invalid -> nothing pasted notice.
{
  const raw = serializeClipboardCells([
    { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'high', dealer: 4, out: {} },
  ]);
  const res = parseClipboardCells(raw, opening);
  assert.strictEqual(res.cells.length, 0);
  assert.strictEqual(res.ignoredTiles, 1);
  const n = pasteNotice(res);
  assert.strictEqual(n.kind, 'bad');
  assert.match(n.text, /Nothing pasted.*1 tile isn't/);
}

// Multi-player / multi-desk matching vs unmatched movers and duplicate movers.
{
  const raw = serializeClipboardCells([
    { at: [-3, 0], kind: 'source', seat: 0, out: 1 },
    { at: [-2, 0], kind: 'source', seat: 1, out: 2 },
    { at: [-1, 0], kind: 'source', seat: 2, out: 0 }, // Pot Luck only has seats 0 and 1
    { at: [0, 0], kind: 'source', seat: 0, out: 4 },  // duplicate seat 0
    { at: [1, 0], kind: 'payout', desk: 0 },
    { at: [2, 0], kind: 'payout', desk: 2 },          // Pot Luck only has desks 0 and 1
    { at: [3, 0], kind: 'payout' },                   // unlabelled desk doesn't match labelled desks
  ]);
  const res = parseClipboardCells(raw, potLuck);
  assert.deepStrictEqual(res.cells, [
    { at: [-3, 0], kind: 'source', seat: 0, out: 1 },
    { at: [-2, 0], kind: 'source', seat: 1, out: 2 },
    { at: [1, 0], kind: 'payout', desk: 0 },
  ]);
  assert.strictEqual(res.ignoredTiles, 4);

  // On Follow Suit (4 seats, 4 desks), seat 2 and desk 2 also match.
  const fsRes = parseClipboardCells(raw, followSuit);
  assert.strictEqual(fsRes.cells.length, 5);
  assert.strictEqual(fsRes.ignoredTiles, 2); // duplicate seat 0 + unlabelled payout
}

// War rule restriction and malformed croupiers / duplicate hexes.
{
  const raw = JSON.stringify({
    format: CLIPBOARD_FORMAT,
    version: 1,
    cells: [
      { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'top', dealer: 4, out: {} }, // invalid on highWarFloor
      { at: [0, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } },                // valid at same hex (not blocked by ignored tile)
      { at: [0, 0], kind: 'croupier', fn: 'pass', out: { out: 1 } },                // duplicate hex -> ignored
      { at: [1, 0], kind: 'croupier', fn: 'pass', out: {} },                        // missing required port -> ignored
      { at: [2, 0], kind: 'croupier', fn: 'pass', out: { out: 0 }, junk: 1 },       // unknown field -> ignored
      { at: [3, 0], kind: 'croupier', fn: 'pass', out: { out: 0 }, facing: 1 },     // facing -> ignored
      { at: [1.5, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } },              // non-integer at -> ignored
      null,                                                                          // non-object -> ignored
    ],
  });
  const res = parseClipboardCells(raw, highWarFloor);
  assert.strictEqual(res.cells.length, 1);
  assert.deepStrictEqual(res.cells[0], { at: [0, 0], kind: 'croupier', fn: 'pass', out: { out: 0 } });
  assert.strictEqual(res.ignoredTiles, 7);
}
if (topWarFloor) {
  const raw = serializeClipboardCells([
    { at: [0, 0], kind: 'croupier', fn: 'war', rule: 'high', dealer: 4, out: {} },
    { at: [1, 0], kind: 'croupier', fn: 'war', rule: 'top', dealer: 4, out: {} },
  ]);
  const res = parseClipboardCells(raw, topWarFloor);
  assert.strictEqual(res.cells.length, 1);
  assert.strictEqual(res.cells[0].rule, 'top');
  assert.strictEqual(res.ignoredTiles, 1);
}

// Shoe card filtering: invalid cards, disallowed special cards, custom specials override, MAX_DECK truncation.
{
  const raw = JSON.stringify({
    format: CLIPBOARD_FORMAT,
    version: 1,
    cells: [
      { at: [0, 0], kind: 'shoe', out: 0, deck: ['AS', '?', '1S', 'KH', '$$', 42] },
    ],
  });
  const res1 = parseClipboardCells(raw, highWarFloor);
  assert.deepStrictEqual(res1.cells[0].deck, ['AS', 'KH']);
  assert.strictEqual(res1.ignoredTiles, 0);
  assert.strictEqual(res1.droppedCards, 4);
  assert.match(pasteNotice(res1).text, /4 shoe cards/);

  // Special card '?' allowed on specialShoeFloor, but '1S', '$$', 42 dropped (or '$$' kept if floor allows it).
  const res2 = parseClipboardCells(raw, specialShoeFloor, { specials: ['?'] });
  assert.deepStrictEqual(res2.cells[0].deck, ['AS', '?', 'KH']);
  assert.strictEqual(res2.droppedCards, 3);

  // Bonus floor override: if player hasn't unlocked '?' yet (`specials: []`), '?' is filtered out.
  const res3 = parseClipboardCells(raw, specialShoeFloor, { specials: [] });
  assert.deepStrictEqual(res3.cells[0].deck, ['AS', 'KH']);
  assert.strictEqual(res3.droppedCards, 4);

  // Shoe where all cards are filtered out stays as an empty shoe with droppedCards reported.
  const allBad = serializeClipboardCells([{ at: [0, 0], kind: 'shoe', out: 0, deck: ['?'] }]);
  const res4 = parseClipboardCells(allBad, highWarFloor);
  assert.strictEqual(res4.cells.length, 1);
  assert.deepStrictEqual(res4.cells[0].deck, []);
  assert.strictEqual(res4.droppedCards, 1);
  assert.match(pasteNotice(res4).text, /1 shoe card wasn't/);

  // Over-long deck is truncated to MAX_DECK.
  const longDeck = serializeClipboardCells([{ at: [0, 0], kind: 'shoe', out: 0, deck: Array(MAX_DECK + 3).fill('AS') }]);
  const res5 = parseClipboardCells(longDeck, highWarFloor);
  assert.strictEqual(res5.cells[0].deck.length, MAX_DECK);
  assert.strictEqual(res5.droppedCards, 3);

  // Combined ignored tiles + dropped cards notice.
  const both = JSON.stringify({
    format: CLIPBOARD_FORMAT,
    version: 1,
    cells: [
      { at: [0, 0], kind: 'shoe', out: 0, deck: ['AS', '?'] },
      { at: [1, 0], kind: 'source', seat: 9, out: 0 },
    ],
  });
  const res6 = parseClipboardCells(both, highWarFloor);
  assert.strictEqual(res6.cells.length, 1);
  assert.strictEqual(res6.ignoredTiles, 1);
  assert.strictEqual(res6.droppedCards, 1);
  assert.match(pasteNotice(res6).text, /1 tile ignored and 1 shoe card removed/);
}

console.log('clipboard ok');
