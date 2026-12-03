// Reference-solution recipes for the 2026 Advent Calendar. Regenerate with
// `node tools/write-solutions.js advent [--par]`.
import { fullDeck } from '../../src/cards.js';
import { E, SE, SW, W, NW, NE, c, pass, war, twar, shoe } from './shared.js';

const TEN_MID = ['3C', '4C', '5C', '6C', '7C', '8C', '9C', 'TC', 'JC', 'QC'];
const ROYALS = ['KS', 'QS', 'KD', 'QD', 'KC', 'QC', 'KH', 'QH'];
const INT_SPADES = ['2S', '3S', '4S', '5S', '6S', '7S', '8S', '9S', 'TS', 'JS', 'QS', 'KS'];

export const SPECS = {
  'advent-weathervane': {
    cells: [
      c([-1, 0], 'sort', { out: { out: E } }),
      c([0, 0], 'cut', { out: { top: NE, bottom: SE } }),
      c([1, -1], 'burn', { out: { burn: SE } }),
      c([0, 1], 'burn', { out: { burn: NE } }),
      c([1, 0], 'gather', { under: SW, out: { out: E } }),
    ],
  },

  'advent-first-frost': {
    cells: [
      c([-2, 0], 'suits', { out: { H: E, D: E } }),
      shoe([-1, -1], '?', { once: true, out: SE }),
      war([-1, 0], { dealer: W, out: { dlose: E, lose: NE } }),
      c([0, 0], 'duplicate', { out: { a: E, b: NW } }),
      pass([0, -1], SW),
    ],
  },

  'advent-coat-check': {
    cells: [
      c([-1, 0], 'straight', { out: { no: E } }),
      c([0, 0], 'kind', { n: 2, out: { no: NE, yes: E } }),
      c([1, -1], 'deal', { out: { to: [E] } }),
      c([1, 0], 'sort', { out: { out: E } }),
      c([2, 0], 'burn', { out: { burn: NW, rest: E } }),
    ],
  },

  'advent-tangled-ribbon': {
    cells: [
      c([-1, 0], 'deal', { out: { to: [NE, SE] } }),
      c([0, -1], 'deal', { out: { to: [SE] } }),
      c([-1, 1], 'deal', { out: { to: [E] } }),
      pass([0, 1], NW),
      c([0, 0], 'gather', { under: SE, out: { out: E } }),
    ],
  },

  'advent-cracker-swap': {
    cells: [
      pass([-1, 0], E),
      c([-1, 1], 'deal', { out: { to: [NE] } }),
      c([0, 0], 'gather', { under: SW, out: { out: E } }),
      c([1, 0], 'outshuffle', { out: { out: E } }),
      c([2, 0], 'cut', { out: { top: E, bottom: SE } }),
      c([2, 1], 'deal', { out: { to: [E] } }),
    ],
  },

  'advent-chiming-twelve': {
    cells: [
      c([0, -1], 'straight', { out: { yes: E, no: SW } }),
      shoe([-2, -1], TEN_MID, { out: SE }),
      c([-2, 0], 'hand', { n: 10, out: { out: E } }),
      c([-1, 0], 'gather', { under: W, out: { out: E } }),
      c([0, 0], 'straight', { out: { yes: E } }),
      c([1, 0], 'deal', { out: { to: [NW, NW, NW, ...Array(10).fill(SE)] } }),
    ],
  },

  'advent-two-courses': {
    cells: [
      pass([-1, -1], SE),
      c([-1, 0], 'gather', { under: W, out: { out: E } }),
      pass([-1, 1], NE),
      c([0, 0], 'gather', { under: SW, out: { out: E } }),
      c([1, 0], 'deal', { out: { to: [NE, SE] } }),
      c([2, -1], 'deal', { out: { to: [SE] } }),
      c([1, 1], 'deal', { out: { to: [NE] } }),
    ],
  },

  'advent-wish-list': {
    cells: [
      c([-1, 1], 'duplicate', { out: { a: NE, b: NE } }),
      pass([-1, 0], E),
      c([0, 0], 'gather', { out: { out: E } }),
      c([1, 0], 'kind', { n: 3, out: { no: NE, yes: SE } }),
      c([2, -1], 'set', { out: { rest: SE } }),
      c([1, 1], 'set', { out: { rest: E } }),
      c([2, 1], 'set', { out: { rest: NW } }),
    ],
  },

  'advent-spare-mitten': {
    cells: [
      c([-2, 0], 'set', { out: { rest: E } }),
      shoe([-1, -2], '$', { out: SE }),
      c([-1, -1], 'hand', { n: 2, out: { out: SE } }),
      c([-1, 0], 'gather', { under: W, out: { out: E } }),
      c([0, 0], 'cut', { out: { bottom: E } }),
      shoe([1, -1], '$$', { out: SE }),
      twar([1, 0], { dealer: NW, out: { lose: E } }),
      c([2, 0], 'burn', { out: { rest: E } }),
    ],
  },

  'advent-quiet-couple': {
    cells: [
      c([-3, 0], 'kind', { n: 2, out: { yes: E } }),
      c([-2, 0], 'kind', { n: 3, out: { no: E } }),
      c([-1, 0], 'set', { out: { set: E } }),
      shoe([0, -2], '?', { out: SE }),
      c([0, -1], 'hand', { n: 4, out: { out: SE } }),
      c([0, 0], 'gather', { under: NW, out: { out: E } }),
      c([1, 0], 'cut', { out: { top: E } }),
      shoe([2, -1], 'AS', { out: SE }),
      war([2, 0], { dealer: NW, out: { win: E } }),
      c([3, 0], 'suits', { out: { S: E, D: E, C: E, H: E } }),
    ],
  },

  'advent-fresh-powder': {
    cells: [
      c([-2, 0], 'cut', { out: { top: NE, bottom: SE } }),
      c([-1, -1], 'cut', { out: { top: E, bottom: NE } }),
      pass([0, -2], SE),
      war([0, -1], { dealer: NW, out: { win: E, dlose: E, dwin: E, lose: E } }),
      c([1, -1], 'burn', { out: { burn: SE, rest: SE } }),
      c([-2, 1], 'cut', { out: { top: E, bottom: SE } }),
      pass([-2, 2], NE),
      war([-1, 1], { dealer: SW, out: { win: E, dlose: E, dwin: E, lose: E } }),
      pass([0, 1], NE),
      twar([1, 0], { dealer: SW, out: { win: E, dlose: E } }),
    ],
  },

  'advent-goldilocks': {
    cells: [
      c([-2, 0], 'kind', { n: 2, out: { no: E } }),
      c([-1, 0], 'burn', { out: { burn: NE, rest: SE } }),
      c([-1, 1], 'burn', { out: { burn: NE, rest: E } }),
      pass([0, 1], NW),
      war([0, 0], { dealer: SE, out: { win: E, dlose: E, dwin: E, lose: E } }),
      pass([0, -1], E),
      pass([1, -1], SE),
      twar([1, 0], { dealer: W, out: { dlose: SE, dwin: NE, lose: E } }),
      c([1, 1], 'burn', { out: { burn: E } }),
      c([2, -1], 'burn', { out: { rest: SE } }),
      war([2, 0], { dealer: NW, out: { win: SE, dwin: SE } }),
    ],
  },

  'advent-dancing-partners': {
    cells: [
      c([-3, 0], 'duplicate', { out: { a: E, b: E } }),
      shoe([-2, -2], fullDeck(), { out: SE }),
      c([-2, -1], 'hand', { n: 52, out: { out: SE } }),
      c([-2, 0], 'gather', { under: NW, out: { out: E } }),
      c([-1, 0], 'set', { out: { set: E } }),
      c([0, 0], 'suits', { out: { S: E, C: E, H: SE, D: SE } }),
      pass([0, 1], NE),
      c([1, 0], 'kind', { n: 3, out: { yes: E } }),
      c([2, 0], 'suits', { out: { S: E, D: E, C: SE, H: SE } }),
      pass([2, 1], NE),
      c([3, 0], 'kind', { n: 2, out: { no: E } }),
    ],
  },

  'advent-opening-lead': {
    cells: [
      shoe([-2, -1], '$', { once: true, out: SE }),
      c([-2, 0], 'gather', { under: W, out: { out: E } }),
      shoe([-1, 1], '$$', { out: NW }),
      twar([-1, 0], { dealer: SE, out: { lose: SW, win: E } }),
      c([-2, 1], 'burn', { out: { rest: NW } }),
      c([0, 0], 'flush', { out: { yes: NE, no: NW } }),
      c([1, -1], 'burn', { out: { rest: E, burn: NW } }),
      c([0, -1], 'burn', { out: { burn: W } }),
      pass([1, -2], W),
      pass([0, -2], SW),
      pass([-1, -1], SW),
    ],
  },

  'advent-odd-carollers': {
    cells: [
      c([-1, 0], 'duplicate', { out: { a: NE, b: SE } }),
      war([0, -1], { dealer: E, out: { win: NW } }),
      shoe([-2, 1], '$', { out: E }),
      c([-1, 1], 'gather', { under: W, out: { out: E } }),
      c([0, 1], 'deal', { out: { to: [SE, E] } }),
      c([1, 1], 'burn', { out: { burn: NW } }),
      c([1, 0], 'suits', { out: { misc: W, S: NE, D: NE, C: NE, H: NE } }),
      pass([0, 0], NE),
      c([2, -1], 'gather', { out: { out: W } }),
      shoe([3, -1], '?', { out: W }),
      pass([1, -1], W),
    ],
  },

  'advent-silver-skate': {
    cells: [
      c([-3, 0], 'kind', { n: 2, out: { no: E } }),
      c([-2, 0], 'cut', { out: { top: NE, bottom: SE } }),
      c([-1, -1], 'cut', { out: { top: E, bottom: NE } }),
      pass([0, -2], SE),
      war([0, -1], { dealer: NW, out: { win: SE, dlose: SE, dwin: SE, lose: SE } }),
      c([-2, 1], 'cut', { out: { top: E, bottom: SE } }),
      pass([-2, 2], NE),
      war([-1, 1], { dealer: SW, out: { win: NE, dlose: NE, dwin: NE, lose: NE } }),
      twar([0, 0], { dealer: SW, out: { win: NE, dwin: NE, dlose: SE, lose: SE } }),
      c([1, -1], 'burn', { out: { rest: SE } }),
      c([0, 1], 'burn', { out: { burn: NE } }),
      war([1, 0], { dealer: SW, out: { win: E, dwin: E } }),
    ],
  },

  'advent-pine-boughs': {
    cells: [
      c([1, -1], 'flush', { out: { yes: E, no: SW } }),
      c([0, 0], 'suits', { out: { S: W, D: SW, C: SE, H: E } }),
      pass([1, 0], SW),
      pass([0, 1], W),
      pass([-1, 0], SE),
      pass([-1, 1], SE),
      pass([-1, 2], E),
      shoe([0, 4], '?', { out: NW }),
      c([0, 3], 'hand', { n: 3, out: { out: NW } }),
      c([0, 2], 'gather', { under: W, out: { out: NE } }),
      c([1, 1], 'cut', { out: { bottom: NE } }),
      shoe([3, 0], 'AC', { out: W }),
      twar([2, 0], { dealer: E, out: { lose: NW } }),
    ],
  },

  'advent-ledger-columns': {
    cells: [
      shoe([-3, -2], ['??', '$'], { out: SE }),
      c([-3, -1], 'hand', { n: 2, out: { out: SE } }),
      c([-3, 0], 'gather', { under: W, out: { out: E } }),
      c([-2, 0], 'suits', { out: { D: SE, C: NE, misc: NE } }),
      c([-1, -1], 'sort', { out: { out: E } }),
      c([0, -1], 'deal', { out: { to: [SE] } }),
      c([-2, 1], 'sort', { out: { out: E } }),
      pass([-1, 1], NE),
      c([0, 0], 'gather', { under: SW, out: { out: E } }),
      c([1, 0], 'suits', { out: { C: E, D: E } }),
      c([2, 0], 'deal', { out: { to: [E] } }),
      c([3, 0], 'burn', { out: { rest: E } }),
      c([4, 0], 'deal', { out: { to: [E] } }),
    ],
  },

  'advent-snow-angel': {
    cells: [
      shoe([-3, 1], '2C', { once: true, out: NE }),
      war([-2, 0], { dealer: W, out: { dwin: E, dlose: E } }),
      c([-1, 0], 'duplicate', { out: { a: NE, b: E } }),
      c([0, 0], 'deal', { out: { to: [E, SE, SW, SE, E] } }),
      pass([0, 1], NE),
      c([1, 0], 'kind', { n: 2, out: { yes: NW, no: NE } }),
      c([1, -1], 'burn', { out: { burn: NE } }),
      war([2, -1], { dealer: E, out: { dwin: NW, dlose: NW } }),
      shoe([3, -1], '?', { out: W }),
      c([2, -2], 'hand', { n: 2, out: { out: W } }),
      pass([1, -2], SW),
      war([0, -1], { dealer: SW, out: { dwin: NW, win: W, lose: W } }),
      pass([-1, -1], SW),
    ],
  },

  'advent-stained-glass': {
    cells: [
      shoe([-3, -2], ['2S', '2D', '2C', '2H'], { out: SE }),
      c([-3, -1], 'hand', { n: 4, out: { out: SE } }),
      c([-3, 0], 'gather', { under: W, out: { out: E } }),
      c([-2, 0], 'suits', { out: { S: NE, D: E, C: SE, H: SW } }),
      pass([-1, -1], SE),
      pass([-3, 1], E),
      pass([-2, 1], NE),
      pass([-1, 0], E),
      shoe([0, -1], '?', { out: SE }),
      c([0, 0], 'gather', { under: NW, out: { out: E } }),
      c([1, 0], 'burn', { out: { rest: E } }),
      c([2, 0], 'burn', { out: { burn: E } }),
      c([3, 0], 'hand', { n: 4, out: { out: E } }),
      shoe([4, -1], 'AS', { out: SE }),
      war([4, 0], { dealer: NW, out: { lose: E } }),
    ],
  },

  'advent-candy-cane': {
    cells: [
      c([-3, 0], 'deal', { out: { to: [NE, SE] } }),
      shoe([-2, -2], '$', { out: SE }),
      c([-2, -1], 'gather', { out: { out: E } }),
      c([-1, -1], 'suits', { out: { H: SE, D: SE, misc: SE, S: NW, C: NW } }),
      shoe([-3, 2], '$', { out: NW }),
      c([-3, 1], 'gather', { out: { out: E } }),
      c([-2, 1], 'suits', { out: { S: NE, C: NE, misc: NE, H: SE, D: SE } }),
      c([-1, 0], 'gather', { out: { out: E } }),
      shoe([0, -2], '?', { out: SE }),
      c([0, -1], 'hand', { n: 6, out: { out: SE } }),
      c([0, 0], 'gather', { under: W, out: { out: E } }),
      c([1, 0], 'cut', { out: { bottom: E } }),
      shoe([2, -1], 'AS', { out: SE }),
      war([2, 0], { dealer: NW, out: { lose: E } }),
      c([3, 0], 'suits', { out: { S: E, D: E, C: E, H: E } }),
    ],
  },

  'advent-royal-waltz': {
    cells: [
      shoe([-4, -2], ROYALS, { out: SE }),
      c([-4, -1], 'hand', { n: 8, out: { out: SE } }),
      c([-4, 0], 'gather', { under: W, out: { out: E } }),
      c([-3, 0], 'suits', { out: { S: NE, D: E, C: SE, H: SW } }),
      pass([-2, -1], SE),
      pass([-4, 1], E),
      pass([-3, 1], NE),
      c([-2, 0], 'kind', { n: 2, out: { yes: E } }),
      c([-1, 0], 'set', { out: { set: E } }),
      c([0, 0], 'cut', { out: { bottom: E } }),
      shoe([1, -2], '?', { out: SE }),
      c([1, -1], 'hand', { n: 2, out: { out: SE } }),
      c([1, 0], 'gather', { under: W, out: { out: E } }),
      c([2, 0], 'cut', { out: { bottom: E } }),
      c([3, 0], 'flush', { out: { yes: E } }),
    ],
  },

  'advent-missing-rung': {
    cells: [
      c([-3, 0], 'straight', { out: { no: E } }),
      shoe([-2, -1], '?', { out: SE }),
      c([-2, 0], 'gather', { out: { out: E } }),
      c([-1, 0], 'straight', { out: { yes: E } }),
      c([0, 0], 'suits', { out: { S: E, D: E, C: E, H: E } }),
      shoe([0, 1], '2C', { once: true, out: NE }),
      war([1, 0], { dealer: W, out: { dwin: E, dlose: E } }),
      shoe([2, 1], INT_SPADES, { out: NW }),
      c([2, 0], 'gather', { under: SE, out: { out: E } }),
      c([3, 0], 'straight', { out: { no: NW, yes: SE } }),
      c([3, -1], 'deal', { out: { to: [SW, SW, SW, SW, NE] } }),
      c([3, 1], 'deal', { out: { to: [SW, SW, SW, SW, E] } }),
      pass([2, 2], W),
      pass([1, 2], NW),
      pass([1, 1], NW),
    ],
  },

  'advent-storm-lantern': {
    cells: [
      shoe([-2, -1], '$', { once: true, out: E }),
      pass([-1, -1], SW),
      c([-2, 0], 'gather', { under: NE, out: { out: E } }),
      shoe([-1, 1], 'KS', { out: NW }),
      twar([-1, 0], { dealer: SE, out: { win: NE, lose: E } }),
      shoe([1, -1], ['?', '$'], { out: W }),
      war([0, -1], { dealer: E, out: { dwin: W, dlose: W } }),
      c([0, 0], 'burn', { out: { burn: SE, rest: E } }),
      pass([0, 1], E),
      c([1, 0], 'duplicate', { out: { a: NE, b: SE } }),
      war([1, 1], { dealer: W, out: { dlose: E } }),
      pass([2, -1], NW),
      pass([2, -2], W),
      pass([1, -2], W),
      pass([0, -2], SW),
    ],
  },

  'advent-christmas-post': {
    cells: [
      c([-3, 0], 'burn', { out: { burn: NW, rest: SE } }),
      c([-3, -1], 'suits', { out: { H: NE, D: NE, S: E, C: E } }),
      shoe([-3, -2], '$', { out: E }),
      war([-2, -2], { dealer: W, out: { dwin: E, dlose: E } }),
      shoe([-2, 0], '?', { out: NW }),
      war([-2, -1], { dealer: SE, out: { dwin: NE, dlose: NE } }),
      pass([-1, -2], SE),
      pass([-3, 1], E),
      pass([-2, 1], NE),
      pass([-1, 0], NW),
      war([-1, -1], { dealer: SE, out: { dlose: NE, dwin: E } }),
      c([0, -2], 'deal', { out: { to: [E] } }),
      pass([0, -1], NE),
      c([1, -2], 'cut', { out: { bottom: E } }),
    ],
  },
};
