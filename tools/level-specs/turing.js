// The Turing Machine's reference machine (tools/level-specs/bonus.js uses its
// cells). Like Solitaire's it is too big to lay out by hand: its 49 croupiers
// and shoes (plus 7 role-merge passes) sit at compacted planar coordinates
// (AT, below) and Solitaire's congestion router routes the passes between
// them. Deterministic: the same cells every time.
//
// A test is two hands: the program (seat 0) and the tape (seat 1).
//
//  Tape. The tape is one cycle hand T = [...R, $, ...L]: R the cells from the
//    head rightwards (A♣, A♦, A♥ or A♠), then a $ marker, then the cells left
//    of the head, nearest last. TCheckW plays an A♣ shoe against T as dealer
//    (rule 'top'): any ace on top ties and wins for the house (TB burns the
//    head off); the $ loses, and TCheckW's win is already a fresh A♣ cell
//    while dlose is T rest. So every head is an ace, and [state, head] is the
//    query (S0 seeds state A♣ on the first step).
//  Lookup. PG puts a ? marker under the program so PB3's rest is never empty
//    and the program always has high card ?. ProgWar holds the program as
//    dealer: the query (high card A) loses to ?, sending the program out on
//    dwin (copied back and to PB1) and the query to QDup. Each rule [r, w, m]
//    is burnt off by PB1, PB2 and PB3. QB splits the query's copy: [state, r]
//    goes to Kind(2) (safe for state A too, with the ace head kept separate),
//    and the head goes to MG2 over either [r] (MB burns state on K2.yes) or
//    [$, state, r] (NoG gathers $ on K2.no, spoiling any flush). Flush tests
//    the head's suit against r's: NoW turns FL.no into ? (15) and YesW turns
//    FL.yes into $ (0). Ordering the four gates ProgRestGate -> QGate ->
//    AGate -> WGate (opposite PB2 -> PB3) nests PB2 -> WGate round PB3 ->
//    AGate without a crossing: a ? ties or beats every gated hand to loop
//    PB3.rest and the query while dropping m and w, and a $ lets m and w win
//    out of AGate and WGate and drops the rest.
//  Write, halt and move. w is already the ace to write, gathered straight onto
//    T rest at WG. HaltGate plays m against T written as dealer (high card A):
//    a ? beats A and sends T written on dlose to HRotCheck; a natural m (A..K)
//    ties or loses, sending T written on dwin to DirGate's dealer side and m
//    out lose to CDup (one copy back to QG as the next state, the other to
//    DirSU: ♣/♠ keep rank A..K and lose or tie at DirGate, ♦/♥ deal out ? from
//    W_Dir to beat T written). Right (dwin) burns the written cell to the
//    bottom (RotB); left (dlose) reverses T (LRev1), plays A♣ against LCheckW
//    as at TCheckW to bring the bottom cell (or a fresh A♣ when $ is there) to
//    the top, and reverses the rest back under it (LRev2, LG_Done).
//  Halt. Every cell on T is already an ace: HRotCheck and HRotB turn T round a
//    card at a time until $ is on top, and HFinalB burns $ off to pay the
//    final tape at the desk.
import { hexRect, E, NE } from '../../src/levels/shared.js';
import { route } from './solitaire.js';

const c = (fn, extra = {}) => ({ kind: 'croupier', fn, ...extra });
const shoe = (card, extra = {}) => ({ kind: 'shoe', deck: [].concat(card), ...extra });

function machine() {
  const nodes = {
    SRCA: { kind: 'source', seat: 0 },
    SRCB: { kind: 'source', seat: 1 },
    DESK: { kind: 'payout' },

    // 1. Program & tape markers, and the start state (A)
    PS: shoe('?', { once: true }),
    PG: c('gather'),
    TS: shoe('$', { once: true }),
    TG0: c('gather'),
    S0: shoe('AC', { once: true }),

    // 2. Step start: T as dealer against A♣ (ties any ace cell, loses on $)
    STChk: shoe('AC'),
    TCheckW: c('war', { rule: 'top' }),
    TB: c('burn'),

    // 3. Rule lookup: [state, read] -> Kind(2), [head, read] -> Flush
    QG: c('gather'),
    ProgWar: c('war', { rule: 'high' }),
    ProgDup: c('duplicate'),
    PB1: c('burn'),
    PB2: c('burn'),
    PB3: c('burn'),
    QDup: c('duplicate'),
    QB: c('burn'),
    MG1: c('gather'),
    K2: c('kind', { n: 2 }),
    MB: c('burn'),
    SNo1: shoe('$'),
    NoG: c('gather'),
    MG2: c('gather'),
    FL: c('flush'),
    SNo2: shoe('?'),
    NoW: c('war', { rule: 'high' }),
    SYes: shoe('$'),
    YesW: c('war', { rule: 'high' }),
    ProgRestGate: c('war', { rule: 'high' }),
    QGate: c('war', { rule: 'high' }),
    AGate: c('war', { rule: 'high' }),
    WGate: c('war', { rule: 'high' }),

    // 4. Write cell, halt gate (? beats T written; A..K ties or loses), direction
    WG: c('gather'),
    HaltGate: c('war', { rule: 'high' }),
    CDup: c('duplicate'),
    DirSU: c('suits'),
    S_Dir: shoe('?'), W_Dir: c('war', { rule: 'high' }),
    DirGate: c('war', { rule: 'high' }),

    // 5. Right & left tape moves
    RotB: c('burn'),
    LRev1: c('deal', { out: { to: [] } }),
    SLChk: shoe('AC'),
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
    MP_M2: c('pass'),
    MP_V: c('pass'),
    MP_Dir: c('pass'),
    MP_T: c('pass'),
  };

  const links = [
    // Block 1: Init
    ['SRCA', null, 'PG'], ['PS', null, 'PG', 'under'], ['PG', 'out', 'MP_Prog'], ['MP_Prog', 'out', 'ProgWar', 'dealer'],
    ['SRCB', null, 'TG0'], ['TS', null, 'TG0', 'under'], ['TG0', 'out', 'MP_T'], ['MP_T', 'out', 'TCheckW', 'dealer'],
    ['S0', null, 'QG'],

    // Block 2: Step start
    ['STChk', null, 'TCheckW'],
    ['TCheckW', 'dwin', 'TB'],
    ['TB', 'burn', 'MP_QGu'], ['TB', 'rest', 'MP_WGu'],
    ['TCheckW', 'win', 'MP_QGu'], ['TCheckW', 'dlose', 'MP_WGu'],
    ['MP_QGu', 'out', 'QG', 'under'],
    ['MP_WGu', 'out', 'WG', 'under'],

    // Block 3: Rule lookup (no = '?' = 15, yes = '$' = 0)
    ['QG', 'out', 'ProgWar'], ['ProgWar', 'lose', 'QDup'],
    ['ProgWar', 'dwin', 'ProgDup'], ['ProgDup', 'a', 'MP_Prog'], ['ProgDup', 'b', 'PB1'],
    ['PB1', 'burn', 'MG1', 'under'], ['PB1', 'rest', 'PB2'],
    ['PB2', 'burn', 'WGate'], ['PB2', 'rest', 'PB3'],
    ['PB3', 'burn', 'AGate'], ['PB3', 'rest', 'ProgRestGate'],
    ['QDup', 'a', 'QGate'], ['QDup', 'b', 'QB'],
    ['QB', 'burn', 'MG1'], ['QB', 'rest', 'MG2'],
    ['MG1', 'out', 'K2'],
    ['K2', 'yes', 'MB'], ['MB', 'rest', 'MP_M2'],
    ['K2', 'no', 'NoG', 'under'], ['SNo1', null, 'NoG'], ['NoG', 'out', 'MP_M2'],
    ['MP_M2', 'out', 'MG2', 'under'],
    ['MG2', 'out', 'FL'],
    ['FL', 'no', 'NoW'], ['SNo2', null, 'NoW', 'dealer'], ['NoW', 'dwin', 'MP_V'],
    ['FL', 'yes', 'YesW'], ['SYes', null, 'YesW', 'dealer'], ['YesW', 'dlose', 'MP_V'],
    ['MP_V', 'out', 'ProgRestGate', 'dealer'],
    ['ProgRestGate', 'lose', 'PB1'],
    ['ProgRestGate', ['dwin', 'dlose'], 'QGate', 'dealer'],
    ['QGate', 'lose', 'QDup'],
    ['QGate', ['dwin', 'dlose'], 'AGate', 'dealer'],
    ['AGate', 'win', 'HaltGate'],
    ['AGate', ['dwin', 'dlose'], 'WGate', 'dealer'],
    ['WGate', 'win', 'WG'],

    // Block 4: Write + HaltGate + Direction
    ['WG', 'out', 'HaltGate', 'dealer'],
    ['HaltGate', 'dlose', 'HRotCheck'],
    ['HaltGate', 'dwin', 'DirGate', 'dealer'],
    ['HaltGate', 'lose', 'CDup'],
    ['CDup', 'a', 'QG'],
    ['CDup', 'b', 'DirSU'],
    ['DirSU', ['C', 'S'], 'MP_Dir'],
    ['DirSU', ['D', 'H'], 'W_Dir'], ['S_Dir', null, 'W_Dir', 'dealer'], ['W_Dir', 'dwin', 'MP_Dir'],
    ['MP_Dir', 'out', 'DirGate'],

    // Block 5: Right & left move
    ['DirGate', 'dwin', 'RotB'], ['RotB', ['rest', 'burn'], 'MP_T'],
    ['DirGate', 'dlose', 'LRev1'],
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
  SRCA: [1, -7], SRCB: [-11, 6], DESK: [-3, 5], PG: [2, -6], TG0: [-10, 5], TCheckW: [-8, 6], TB: [-9, 7],
  QG: [-7, -1], ProgWar: [2, -4], ProgDup: [3, -5], PB1: [6, 1], PB2: [3, 2], PB3: [3, 1], QDup: [2, -2],
  QB: [4, -3], MG1: [7, 1], K2: [7, 0], MB: [8, -1], NoG: [7, -2], MG2: [5, -4], FL: [5, -3],
  NoW: [5, -2], YesW: [4, -2], ProgRestGate: [3, 0], QGate: [2, -1], AGate: [1, 1], WGate: [1, 3],
  WG: [-1, 5], HaltGate: [-1, 1], CDup: [-5, -3], DirSU: [-5, -2], W_Dir: [-4, -3], DirGate: [-3, -1],
  RotB: [-6, 4], LRev1: [-6, 0], LCheckW: [-6, 1], LBotB: [-4, 1], LRev2: [-5, 1], LG_Done: [-6, 2],
  HRotCheck: [-3, 3], HRotB: [-4, 4], HFinalB: [-3, 4], MP_Prog: [2, -5], MP_QGu: [-10, 7], MP_WGu: [-8, 7],
  MP_M2: [7, -3], MP_V: [4, -1], MP_Dir: [-4, -2], MP_T: [-7, 4], PS: [1, -6], TS: [-10, 6], S0: [-6, -1],
  STChk: [-8, 5], SNo1: [6, -1], SNo2: [6, -2], SYes: [3, -1], S_Dir: [-3, -3], SLChk: [-7, 1], SHRot: [-3, 2],
};

// The level's fixed cells: the two players and the desk; and the floor.
export const TURING_PLAYERS = [{ at: AT.SRCA, out: E, seat: 0 }, { at: AT.SRCB, out: NE, seat: 1 }];
export const TURING_DESK = AT.DESK;
export const TURING_RECT = [-9, 9, -20, 20];

// The player's cells (shoes and croupiers, passes included).
export function turingCells() {
  const m = machine();
  for (const [name, n] of Object.entries(m.nodes)) n.at = AT[name];
  m.nodes.SRCA.fixedOut = TURING_PLAYERS[0].out;
  m.nodes.SRCB.fixedOut = TURING_PLAYERS[1].out;
  const { cells } = route({ nodes: m.nodes, links: m.links, floor: hexRect(...TURING_RECT), iterations: 300, quiet: true });
  return cells.filter((x) => x.kind !== 'source' && x.kind !== 'payout');
}
