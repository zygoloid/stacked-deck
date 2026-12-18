// Clipboard JSON format for copying, cutting and pasting floating selections
// in the editor. Kept DOM-free so unit tests can exercise it directly.
import { isCard, isSpecial } from '../cards.js';
import {
  hexKey, isMover, desksMove, homeOf, specialCardsOf, cellError, MAX_DECK,
} from '../score.js';

export const CLIPBOARD_FORMAT = 'stacked-deck-cells';
export const CLIPBOARD_VERSION = 1;

const isPlain = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const isSide = (v) => Number.isInteger(v) && v >= 0 && v < 6;
const isAt = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isInteger);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function cleanCell(c) {
  const copy = structuredClone(c);
  delete copy.facing;
  return copy;
}

// Serialize a floating selection's cells into our clipboard JSON envelope.
export function serializeClipboardCells(cells) {
  return JSON.stringify({
    format: CLIPBOARD_FORMAT,
    version: CLIPBOARD_VERSION,
    cells: cells.map(cleanCell),
  });
}

// Parse and filter clipboard text for `level`.
// Returns:
//   - null if `text` is not one of our clipboard JSON objects
//   - { error } if the clipboard object is from an unsupported version
//   - { cells, ignoredTiles, droppedCards } otherwise
export function parseClipboardCells(text, level, { specials } = {}) {
  if (typeof text !== 'string') return null;
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!isPlain(data) || data.format !== CLIPBOARD_FORMAT || !Array.isArray(data.cells)) return null;
  if (data.version !== CLIPBOARD_VERSION) {
    return { error: 'That clipboard data is from a newer version of the game. Reload the page to update it, then try again.' };
  }

  const allowedSpecials = specials ?? specialCardsOf(level);
  const cells = [];
  const seenAt = new Set();
  const seenMovers = new Set();
  let ignoredTiles = 0;
  let droppedCards = 0;

  for (const raw of data.cells) {
    if (!isPlain(raw) || !isAt(raw.at)) { ignoredTiles++; continue; }
    const k = hexKey(raw.at);
    if (seenAt.has(k)) { ignoredTiles++; continue; }

    if (isMover(raw)) {
      if (!desksMove(level)) { ignoredTiles++; continue; }
      const f = homeOf(level, raw);
      if (!f || seenMovers.has(f)) { ignoredTiles++; continue; }
      const allowedKeys = [
        'at', 'kind',
        ...(f.kind === 'source' ? ['out'] : []),
        ...(f.seat !== undefined ? ['seat'] : []),
        ...(f.desk !== undefined ? ['desk'] : []),
      ];
      if (Object.keys(raw).some((x) => !allowedKeys.includes(x))) { ignoredTiles++; continue; }
      if (f.kind === 'source' && !isSide(raw.out)) { ignoredTiles++; continue; }
      seenMovers.add(f);
      seenAt.add(k);
      const cell = { ...structuredClone(f), at: [...raw.at] };
      if (f.kind === 'source') cell.out = raw.out;
      cells.push(cell);
      continue;
    }

    if (raw.kind === 'shoe') {
      if (!level.croupiers.includes('shoe')) { ignoredTiles++; continue; }
      const allowedKeys = ['at', 'kind', 'out', 'deck', 'once'];
      if (Object.keys(raw).some((x) => !allowedKeys.includes(x))) { ignoredTiles++; continue; }
      if (!isSide(raw.out)) { ignoredTiles++; continue; }
      if (raw.once !== undefined && typeof raw.once !== 'boolean') { ignoredTiles++; continue; }
      if (!Array.isArray(raw.deck)) { ignoredTiles++; continue; }
      const kept = [];
      for (const card of raw.deck) {
        if (typeof card === 'string' && isCard(card) && (!isSpecial(card) || allowedSpecials.includes(card)) && kept.length < MAX_DECK) {
          kept.push(card);
        } else {
          droppedCards++;
        }
      }
      seenAt.add(k);
      const cell = { at: [...raw.at], kind: 'shoe', out: raw.out, deck: kept };
      if (raw.once) cell.once = true;
      cells.push(cell);
      continue;
    }

    if (raw.kind === 'croupier') {
      if (cellError(level, raw) !== null) { ignoredTiles++; continue; }
      seenAt.add(k);
      const cell = structuredClone(raw);
      cell.at = [...raw.at];
      cell.out ??= {};
      if (cell.fn === 'deal') cell.out.to ??= [];
      if (cell.fn === 'war' && cell.rule === undefined) cell.rule = 'high';
      cells.push(cell);
      continue;
    }

    ignoredTiles++;
  }

  return { cells, ignoredTiles, droppedCards };
}

// Toast message for a paste result, or null if everything pasted cleanly.
export function pasteNotice(res) {
  if (!res) return null;
  if (res.error) return { text: res.error, kind: 'bad' };
  const { cells, ignoredTiles, droppedCards } = res;
  if (!cells.length) {
    if (!ignoredTiles) return null;
    return {
      text: `Nothing pasted: ${plural(ignoredTiles, 'tile')} ${ignoredTiles === 1 ? "isn't" : "aren't"} valid on this floor.`,
      kind: 'bad',
    };
  }
  if (!ignoredTiles && !droppedCards) return null;
  if (ignoredTiles && droppedCards) {
    return {
      text: `Pasted: ${plural(ignoredTiles, 'tile')} ignored and ${plural(droppedCards, 'shoe card')} removed (not valid on this floor).`,
      kind: '',
    };
  }
  if (ignoredTiles) {
    return {
      text: `Pasted: ${plural(ignoredTiles, 'tile')} ${ignoredTiles === 1 ? "wasn't" : "weren't"} valid on this floor and ${ignoredTiles === 1 ? 'was' : 'were'} ignored.`,
      kind: '',
    };
  }
  return {
    text: `Pasted: ${plural(droppedCards, 'shoe card')} ${droppedCards === 1 ? "wasn't" : "weren't"} valid on this floor and ${droppedCards === 1 ? 'was' : 'were'} removed.`,
    kind: '',
  };
}
