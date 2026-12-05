// The Turing Machine's reference machine (tools/level-specs/bonus.js uses its
// cells). Like Solitaire's it is too big to lay out by hand: its 47 croupiers
// and shoes (plus 6 role-merge passes) sit at compacted planar coordinates
// (AT, below) and Solitaire's congestion router routes the passes between
// them. Deterministic: the same cells every time.
//
// A test is two hands: the program (seat 0) and the tape (seat 1).
//
//  Tape. The tape is one cycle hand T = [...R, $, ...L]: R the cells from the
//    head rightwards (A♣ for 0, A♠ for 1), then a $ marker, then the cells
//    left of the head, nearest last. TCheckW plays an A♦ shoe against T as
//    dealer (rule 'top'): an A♣ or A♠ on top ties and wins for the house (TB
//    burns the head off); the $ loses, and TCheckW's win is already the blank
//    head A♦ while dlose is T rest. So every head is A♣, A♠ or A♦, and
//    [state, head] is the query (S2 seeds state 2♣ on the first step).
//  Lookup. PG puts an A♣ marker under the program so PB2's rest is never
//    empty and always has high card A. ProgWar holds the program as dealer:
//    the query (high card A) ties it, sending the program out on dwin (copied
//    back and to PB1) and the query to QDup. Each rule [m, a] is burnt off:
//    [state, head, m] goes to Kind(2) (the head is an ace, never pairing with
//    state or m), then MB burns the state and Flush tests the head's suit
//    against m's. K2.no and FL.no already have high card A; YesW turns FL.yes
//    into $ (0). With that verdict as dealer across ProgRestGate, QGate and
//    AGate, a no (A) ties and recirculates PB2.rest and the query while
//    dropping a, and a yes ($) lets a win out of AGate and drops the rest.
//  Write, halt and move. ActDup sends one copy of a to WriteSU (♣/♦ against
//    an A♣ shoe, ♠/♥ against an A♠ shoe: even an A♣/A♠ halting action ties
//    and deals out A♣/A♠ on dwin), gathered onto T rest at WG. The other copy
//    is HaltGate's dealer against T written (high card A): an ace action ties
//    and sends T written on lose to HRotCheck; 2..K loses to T written, going
//    out dlose to CDup (one copy back to QG as the next state, the other to
//    DirSU: ♣/♠ keep rank 2..K, ♦/♥ deal out A♦ from W_Dir, gating T written
//    at DirGate). Right (win) burns the written cell to the bottom (RotB);
//    left (lose) reverses T (LRev1), plays A♦ against LCheckW as at TCheckW
//    to bring the bottom cell (or a fresh A♦ blank if $ is there) to the top,
//    and reverses the rest back under it (LRev2, LG_Done).
//  Halt. Every cell on T is already A♣ or A♠: HRotCheck and HRotB turn T
//    round a card at a time until $ is on top, and HFinalB burns $ off to pay
//    the final tape at the desk.
import { hexRect, SW, NE } from '../../src/levels/shared.js';
import { route } from './solitaire.js';

const c = (fn, extra = {}) => ({ kind: 'croupier', fn, ...extra });
const shoe = (card, extra = {}) => ({ kind: 'shoe', deck: [].concat(card), ...extra });

function machine() {
  const nodes = {
    SRCA: { kind: 'source', seat: 0 },
    SRCB: { kind: 'source', seat: 1 },
    DESK: { kind: 'payout' },

    // 1. Program & tape markers, and the start state
    PS: shoe('AC', { once: true }),
    PG: c('gather'),
    TS: shoe('$', { once: true }),
    TG0: c('gather'),
    S2: shoe('2C', { once: true }),

    // 2. Step start: T as dealer against A♦ (ties a cell, loses on $)
    STChk: shoe('AD'),
    TCheckW: c('war', { rule: 'top' }),
    TB: c('burn'),

    // 3. Rule lookup: [state, head, m] -> Kind(2) -> Burn -> Flush
    QG: c('gather'),
    ProgWar: c('war', { rule: 'high' }),
    ProgDup: c('duplicate'),
    PB1: c('burn'),
    PB2: c('burn'),
    QDup: c('duplicate'),
    MG: c('gather'),
    K2: c('kind', { n: 2 }),
    MB: c('burn'),
    FL: c('flush'),
    SVYes: shoe('$'),
    YesW: c('war', { rule: 'high' }),
    ProgRestGate: c('war', { rule: 'high' }),
    QGate: c('war', { rule: 'high' }),
    AGate: c('war', { rule: 'high' }),

    // 4. Write cell, halt gate (ace ties T written), next state & direction
    ActDup: c('duplicate'),
    WriteSU: c('suits'),
    SAC: shoe('AC'), W_AC: c('war', { rule: 'top' }),
    SAS: shoe('AS'), W_AS: c('war', { rule: 'top' }),
    WG: c('gather'),
    HaltGate: c('war', { rule: 'high' }),
    CDup: c('duplicate'),
    DirSU: c('suits'),
    S_Dir: shoe('AD'), W_Dir: c('war', { rule: 'high' }),
    DirGate: c('war', { rule: 'high' }),

    // 5. Right & left tape moves
    RotB: c('burn'),
    LRev1: c('deal', { out: { to: [] } }),
    SLChk: shoe('AD'),
    LCheckW: c('war', { rule: 'top' }),
    LBotB: c('burn'),
    LRev2: c('deal', { out: { to: [] } }),
    LG_Done: c('gather'),

    // 6. Halt: rotate T to its $ marker and pay the rest
    SHRot: shoe('$'),
    HRotCheck: c('war', { rule: 'top' }),
    HRotB: c('burn'),
    HFinalB: c('burn'),

    // Merges into shared dealer / under sides
    MP_Prog: c('pass'),
    MP_QGu: c('pass'),
    MP_WGu: c('pass'),
    MP_Dir: c('pass'),
    MP_T: c('pass'),
    MP_V: c('pass'),
  };

  const links = [
    // Block 1: Init
    ['SRCA', null, 'PG'], ['PS', null, 'PG', 'under'], ['PG', 'out', 'MP_Prog'], ['MP_Prog', 'out', 'ProgWar', 'dealer'],
    ['SRCB', null, 'TG0'], ['TS', null, 'TG0', 'under'], ['TG0', 'out', 'MP_T'], ['MP_T', 'out', 'TCheckW', 'dealer'],
    ['S2', null, 'QG'],

    // Block 2: Step start
    ['STChk', null, 'TCheckW'],
    ['TCheckW', 'dwin', 'TB'],
    ['TB', 'burn', 'MP_QGu'], ['TB', 'rest', 'MP_WGu'],
    ['TCheckW', 'win', 'MP_QGu'], ['TCheckW', 'dlose', 'MP_WGu'],
    ['MP_QGu', 'out', 'QG', 'under'],
    ['MP_WGu', 'out', 'WG', 'under'],

    // Block 3: Rule lookup (no = 14, yes = '$' = 0)
    ['QG', 'out', 'ProgWar'], ['ProgWar', 'lose', 'QDup'],
    ['ProgWar', 'dwin', 'ProgDup'], ['ProgDup', 'a', 'MP_Prog'], ['ProgDup', 'b', 'PB1'],
    ['PB1', 'burn', 'MG', 'under'], ['PB1', 'rest', 'PB2'],
    ['PB2', 'burn', 'AGate'], ['PB2', 'rest', 'ProgRestGate'],
    ['QDup', 'a', 'QGate'], ['QDup', 'b', 'MG'], ['MG', 'out', 'K2'],
    ['K2', 'no', 'MP_V'],
    ['K2', 'yes', 'MB'], ['MB', 'rest', 'FL'],
    ['FL', 'no', 'MP_V'],
    ['FL', 'yes', 'YesW'], ['SVYes', null, 'YesW', 'dealer'], ['YesW', 'dlose', 'MP_V'],
    ['MP_V', 'out', 'ProgRestGate', 'dealer'],
    ['ProgRestGate', 'lose', 'PB1'],
    ['ProgRestGate', ['dwin', 'dlose'], 'QGate', 'dealer'],
    ['QGate', 'lose', 'QDup'],
    ['QGate', ['dwin', 'dlose'], 'AGate', 'dealer'],
    ['AGate', 'win', 'ActDup'],

    // Block 4: Write + HaltGate + Direction
    ['ActDup', 'a', 'WriteSU'],
    ['WriteSU', ['C', 'D'], 'W_AC'], ['SAC', null, 'W_AC', 'dealer'], ['W_AC', 'dwin', 'WG'],
    ['WriteSU', ['S', 'H'], 'W_AS'], ['SAS', null, 'W_AS', 'dealer'], ['W_AS', 'dwin', 'WG'],
    ['WG', 'out', 'HaltGate'],
    ['ActDup', 'b', 'HaltGate', 'dealer'],
    ['HaltGate', 'lose', 'HRotCheck'],
    ['HaltGate', 'win', 'DirGate'],
    ['HaltGate', 'dlose', 'CDup'],
    ['CDup', 'a', 'QG'],
    ['CDup', 'b', 'DirSU'],
    ['DirSU', ['C', 'S'], 'MP_Dir'],
    ['DirSU', ['D', 'H'], 'W_Dir'], ['S_Dir', null, 'W_Dir', 'dealer'], ['W_Dir', 'dwin', 'MP_Dir'],
    ['MP_Dir', 'out', 'DirGate', 'dealer'],

    // Block 5: Right & left move
    ['DirGate', 'win', 'RotB'], ['RotB', ['rest', 'burn'], 'MP_T'],
    ['DirGate', 'lose', 'LRev1'],
    ['LRev1', [0], 'LCheckW', 'dealer'], ['SLChk', null, 'LCheckW'],
    ['LCheckW', 'dwin', 'LBotB'], ['LBotB', 'burn', 'LG_Done'], ['LBotB', 'rest', 'LRev2'],
    ['LCheckW', 'win', 'LG_Done'], ['LCheckW', 'dlose', 'LRev2'],
    ['LRev2', [0], 'LG_Done', 'under'],
    ['LG_Done', 'out', 'MP_T'],

    // Block 6: Halt
    ['SHRot', null, 'HRotCheck', 'dealer'],
    ['HRotCheck', 'win', 'HRotB'], ['HRotB', ['rest', 'burn'], 'HRotCheck'],
    ['HRotCheck', 'lose', 'HFinalB'], ['HFinalB', 'rest', 'DESK'],
  ];
  return { nodes, links };
}

// Where each croupier and shoe sits (the passes between are routed).
const AT = {
  SRCA: [3, -8], SRCB: [-10, 5], DESK: [-4, 7], PG: [2, -7], TG0: [-9, 4], TCheckW: [-9, 7], TB: [-9, 8],
  QG: [-9, 1], ProgWar: [1, -4], ProgDup: [3, -5], PB1: [4, 1], PB2: [3, 1], QDup: [2, -2], MG: [5, -2],
  K2: [6, -3], MB: [7, -3], FL: [7, -2], YesW: [7, -1], ProgRestGate: [4, 0], QGate: [2, -1],
  AGate: [2, 1], ActDup: [0, 2], WriteSU: [0, 4], W_AC: [-1, 5], W_AS: [0, 7], WG: [-2, 7],
  HaltGate: [-1, 1], CDup: [-8, 0], DirSU: [-5, -2], W_Dir: [-3, -3], DirGate: [-3, -1], RotB: [-6, 4],
  LRev1: [-6, 0], LCheckW: [-6, 1], LBotB: [-4, 1], LRev2: [-5, 1], LG_Done: [-5, 2], HRotCheck: [-3, 3],
  HRotB: [-3, 4], HFinalB: [-4, 6], MP_Prog: [2, -5], MP_QGu: [-10, 7], MP_WGu: [-7, 8], MP_Dir: [-4, -2],
  MP_T: [-7, 4], MP_V: [6, -1], PS: [1, -7], TS: [-9, 5], S2: [-10, 2], STChk: [-8, 6], SVYes: [7, 0],
  SAC: [-2, 6], SAS: [1, 7], S_Dir: [-2, -4], SLChk: [-8, 2], SHRot: [-4, 3],
};

// The level's fixed cells: the two players and the desk; and the floor.
export const TURING_PLAYERS = [{ at: AT.SRCA, out: SW, seat: 0 }, { at: AT.SRCB, out: NE, seat: 1 }];
export const TURING_DESK = AT.DESK;
export const TURING_RECT = [-10, 10, -21, 21];

// The player's cells (shoes and croupiers, passes included).
export function turingCells() {
  const m = machine();
  for (const [name, n] of Object.entries(m.nodes)) n.at = AT[name];
  m.nodes.SRCA.fixedOut = TURING_PLAYERS[0].out;
  m.nodes.SRCB.fixedOut = TURING_PLAYERS[1].out;
  const { cells } = route({ nodes: m.nodes, links: m.links, floor: hexRect(...TURING_RECT), iterations: 300, quiet: true });
  return cells.filter((x) => x.kind !== 'source' && x.kind !== 'payout');
}
