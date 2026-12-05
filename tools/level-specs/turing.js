// The Turing Machine's reference machine (tools/level-specs/bonus.js uses its
// cells). Like Solitaire's it is too big to lay out by hand: the croupiers
// and shoes are placed by hand-tuned coordinates (AT, below; found by
// annealing a planar drawing of the machine's graph and scaling it up) and
// every link is routed by Solitaire's congestion router. Deterministic: the
// same cells every time.
//
// One deal is two hands: the program (seat 0) and the tape (seat 1).
//
//  The tape is held as one cycle hand T = [...R, $, ...L]: R the cells from
//    the head rightwards, then a marker $, then the cells left of the head,
//    nearest last. A step starts with TCheckW (top card against a $): a
//    natural is the head (Burn it off); the $ means the head is past the
//    right end, and BlankRW makes a blank (A♦). The head is normalized to an
//    ace of its suit (Suits, and top Wars against A♣ / A♠ shoes), so heads
//    are A♣, A♠ or A♦, and [state, head] is the query.
//  Lookup. The program goes round a loop (ProgWar as its dealer: the query,
//    led by an ace, ties the program's halting ace, so the program comes out
//    on dwin and is copied on). Its copy is burnt a card at a time: each
//    rule's match m joins a copy of the query, [state, head, m]; Kind(2) says
//    whether the state's rank is m's (the head is an ace, never a pair with
//    either), and with the state burnt off Flush says whether the head's suit
//    is m's. A yes lets the action through AGate (QGate and ProgRestGate drop
//    the rest of the program and the query); a no burns on to the next rule.
//  Action. [action, ...T rest] goes to HaltW (top card against a K♠): an ace
//    halts. Otherwise the action's rank (a copy) is the next state, back to
//    the query, and its suit picks the written cell: A♣ or A♠ moving right, K♣
//    or K♠ moving left (each a top War of the action against a shoe card,
//    which the action never beats). The written cell goes on top of T; a
//    top War against a K♠ tells an ace (right: Burn it to the bottom) from a
//    king (left: reverse the hand, bring its new top, the cell left of the
//    head, to the top, A♦ if it is the $, and reverse back). Written cells
//    keep their ranks (A or K) until they are read again or the machine
//    halts.
//  Halt. The halting action (an ace of its suit) is the written cell; HRot
//    turns T round, a card at a time, normalizing each to A♣ (clubs and
//    diamonds) or A♠ (spades and hearts), until the $ is on top: then the
//    rest is the tape, left to right, paid as one hand. The $ opens the door
//    for the next tape (DoorB), and HaltW's K♠, which leaves only on a halt,
//    opens the door for the next program (DoorA; W_F flushes the old one and
//    InitSW starts the next run in state 2).
import { hexRect } from '../../src/levels/shared.js';
import { route } from './solitaire.js';

const c = (fn, extra = {}) => ({ kind: 'croupier', fn, ...extra });
const shoe = (card, extra = {}) => ({ kind: 'shoe', deck: [].concat(card), ...extra });

function machine() {
  const nodes = {
    SRCA: { kind: 'source', seat: 0 },
    SRCB: { kind: 'source', seat: 1 },
    DESK: { kind: 'payout' },

    // 1. The doors, and the start state
    TKT: shoe('KS', { once: true }),
    DoorA: c('war', { rule: 'top' }), // program (top card 2..K) always loses to the KS ticket
    PS: shoe('$'),
    PG: c('gather'),
    DoorB: c('war', { rule: 'high' }),
    S2: shoe('2C'),
    InitSW: c('war', { rule: 'high' }), // '2C' loses to the KS ticket (dealer) -> lose=['2C']
    TS: shoe('$'),
    TG0: c('gather'),

    // 2. Step Start: TCheckW (top-card War vs '$')
    STChk: shoe('$'),
    TCheckW: c('war', { rule: 'top' }),
    TB: c('burn'),
    SD_R: shoe('AD'),
    BlankRW: c('war', { rule: 'high' }), // AD beats the '$' (dealer): win=[AD], a blank
    QG: c('gather'), // [state, head]
    NSU0: c('suits'),
    SAC0: shoe('AC'), W_AC0: c('war', { rule: 'top' }),
    SAS0: shoe('AS'), W_AS0: c('war', { rule: 'top' }),
    ProgWar: c('war', { rule: 'high' }), // query (an ace on top of... max A) ties the program (has an ace action): dwin=program, lose=query
    ProgDup: c('duplicate'),

    // 3. Rule Lookup Loop: [state, head, m] -> Kind(2) (state rank = m rank; head is an ace)
    //    -> burn the state -> [head, m] -> Flush (head suit = m suit)
    PB1: c('burn'),
    PB2: c('burn'),
    QDup: c('duplicate'),
    MG: c('gather'),
    K2: c('kind', { n: 2 }),
    SVNo1: shoe('$'),
    NoW1: c('war', { rule: 'high' }), // K2.no beats '$' (dealer) -> dlose='$'
    MB: c('burn'),
    FL: c('flush'),
    SVNo2: shoe('$'),
    NoW2: c('war', { rule: 'high' }), // FL.no beats '$' (dealer) -> dlose='$'
    SVYes2: shoe('?'),
    YesW2: c('war', { rule: 'high' }), // '?' beats FL.yes (dealer) -> win='?'
    ProgRestGate: c('war', { rule: 'high' }),
    QGate: c('war', { rule: 'high' }),
    AGate: c('war', { rule: 'high' }),

    // 4. Bundle [action, ...T_rest] and test Halt ('A') vs Continue ('2'..'K')
    ATG: c('gather'), // top = action, under = T_rest
    SKHalt: shoe('KS'),
    HaltW: c('war', { rule: 'top' }),

    // 4a. Continue
    CBurn: c('burn'),
    CDup: c('duplicate'),
    ActSU: c('suits'),

    // Written cell: AC/AS when moving right, KC/KS when moving left (any action <= K loses or ties to them)
    SAC_R: shoe('AC'), W_ACR: c('war', { rule: 'top' }),
    SAS_R: shoe('AS'), W_ASR: c('war', { rule: 'top' }),
    SKC_L: shoe('KC'), W_KCL: c('war', { rule: 'top' }),
    SKS_L: shoe('KS'), W_KSL: c('war', { rule: 'top' }),
    WG: c('gather'), // [written, ...T_rest]
    SDir: shoe('KS'),
    DirW: c('war', { rule: 'top' }), // ace (right) wins, king (left) ties
    RotB: c('burn'), // right: the written cell to the bottom
    LRev1: c('deal', { out: { to: [] } }),
    SLChk: shoe('$'),
    LCheckW: c('war', { rule: 'top' }),
    LBotB: c('burn'),
    SD_L: shoe('AD'),
    BlankLW: c('war', { rule: 'high' }), // AD beats the '$' (dealer): win=[AD], a blank
    LRev2: c('deal', { out: { to: [] } }),
    LG_Done: c('gather'),

    // 5. Halt Branch: rotate until '$' is on top, normalizing each cell to AC / AS
    SHRot: shoe('$'),
    HRotCheck: c('war', { rule: 'top' }),
    HRotB: c('burn'),
    HNSU: c('suits'),
    SAC_N: shoe('AC'), W_ACN: c('war', { rule: 'top' }),
    SAS_N: shoe('AS'), W_ASN: c('war', { rule: 'top' }),
    MP_N: c('pass'),
    HNG: c('gather'),
    HFinalB: c('burn'),
    SF: shoe('?'),
    DUMMY: shoe('$', { once: true }), // a stand-in program for the first flush
    W_F: c('war', { rule: 'high' }), // KS loses to '?': dwin='?' flushes the program, lose=KS opens door A
    TKT2: shoe('$', { once: true }),
    MP_DoorB: c('pass'),

    // merges into a single role side
    MP_Door: c('pass'),
    MP_Prog: c('pass'),
    MP_QGu: c('pass'),
    MP_ATGu: c('pass'),
    MP_T: c('pass'),
    MP_S: c('pass'),
    MP_R: c('pass'),
    MP_L: c('pass'),
    MP_V: c('pass'),
    MP_H: c('pass'),
  };

  const links = [
    // Block 1: Deal Door & Init
    ['SRCA', null, 'DoorA'], ['TKT', null, 'MP_Door'], ['MP_Door', 'out', 'DoorA', 'dealer'],
    ['DoorA', 'lose', 'PG'], ['PS', null, 'PG', 'under'], ['PG', 'out', 'MP_Prog'], ['MP_Prog', 'out', 'ProgWar', 'dealer'],
    ['DoorA', 'dwin', 'W_F'], ['SF', null, 'W_F', 'dealer'], ['W_F', 'dwin', 'ProgWar'], ['W_F', 'lose', 'InitSW', 'dealer'], ['DUMMY', null, 'MP_Prog'], ['SRCB', null, 'DoorB'], ['TKT2', null, 'MP_DoorB'], ['MP_DoorB', 'out', 'DoorB', 'dealer'],
    ['DoorB', 'win', 'TG0'], ['TS', null, 'TG0', 'under'], ['TG0', 'out', 'MP_T'], ['MP_T', 'out', 'TCheckW'],
    ['S2', null, 'InitSW'], ['InitSW', 'lose', 'MP_S'],

    // Block 2: Step Start
    ['STChk', null, 'TCheckW', 'dealer'],
    ['TCheckW', 'win', 'TB'], ['TB', 'burn', 'MP_H'], ['MP_H', 'out', 'NSU0'], ['NSU0', 'C', 'W_AC0'], ['SAC0', null, 'W_AC0', 'dealer'], ['W_AC0', 'dwin', 'MP_QGu'], ['NSU0', 'S', 'W_AS0'], ['SAS0', null, 'W_AS0', 'dealer'], ['W_AS0', 'dwin', 'MP_QGu'], ['NSU0', 'D', 'MP_QGu'], ['TB', 'rest', 'MP_ATGu'],
    ['TCheckW', 'lose', 'MP_ATGu'], ['MP_ATGu', 'out', 'ATG', 'under'],
    ['SD_R', null, 'BlankRW'], ['TCheckW', 'dwin', 'BlankRW', 'dealer'], ['BlankRW', 'win', 'MP_H'],
    ['MP_QGu', 'out', 'QG', 'under'],
    ['QG', 'out', 'ProgWar'], ['ProgWar', 'lose', 'QDup'],
    ['ProgWar', 'dwin', 'ProgDup'], ['ProgDup', 'a', 'MP_Prog'], ['ProgDup', 'b', 'PB1'],

    // Block 3: Rule Lookup Loop
    ['PB1', 'burn', 'MG', 'under'], ['PB1', 'rest', 'PB2'],
    ['PB2', 'burn', 'AGate', 'dealer'], ['PB2', 'rest', 'ProgRestGate', 'dealer'],
    ['QDup', 'a', 'QGate', 'dealer'], ['QDup', 'b', 'MG'], ['MG', 'out', 'K2'],
    ['K2', 'no', 'NoW1'], ['SVNo1', null, 'NoW1', 'dealer'], ['NoW1', 'dlose', 'MP_V'], ['MP_V', 'out', 'ProgRestGate'],
    ['K2', 'yes', 'MB'], ['MB', 'rest', 'FL'],
    ['FL', 'no', 'NoW2'], ['SVNo2', null, 'NoW2', 'dealer'], ['NoW2', 'dlose', 'MP_V'],
    ['SVYes2', null, 'YesW2'], ['FL', 'yes', 'YesW2', 'dealer'], ['YesW2', 'win', 'ProgRestGate'],
    // 3-gate daisy chain: ProgRestGate -> QGate -> AGate
    ['ProgRestGate', 'dwin', 'PB1'],
    ['ProgRestGate', ['win', 'lose'], 'QGate'],
    ['QGate', 'dwin', 'QDup'],
    ['QGate', ['win', 'lose'], 'AGate'],
    ['AGate', 'dlose', 'ATG'],

    // Block 4: [action, ...T_rest] -> HaltW
    ['ATG', 'out', 'HaltW'], ['SKHalt', null, 'HaltW', 'dealer'],
    ['HaltW', 'lose', 'CBurn'],
    ['CBurn', 'burn', 'CDup'], ['CDup', 'a', 'MP_S'], ['MP_S', 'out', 'QG'], ['CDup', 'b', 'ActSU'],

    // Move
    ['CBurn', 'rest', 'WG', 'under'],
    ['ActSU', 'C', 'W_ACR'], ['SAC_R', null, 'W_ACR', 'dealer'], ['W_ACR', 'dwin', 'MP_R'],
    ['ActSU', 'S', 'W_ASR'], ['SAS_R', null, 'W_ASR', 'dealer'], ['W_ASR', 'dwin', 'MP_R'], ['MP_R', 'out', 'WG'],
    ['ActSU', 'D', 'W_KCL'], ['SKC_L', null, 'W_KCL', 'dealer'], ['W_KCL', 'dwin', 'MP_L'],
    ['ActSU', 'H', 'W_KSL'], ['SKS_L', null, 'W_KSL', 'dealer'], ['W_KSL', 'dwin', 'MP_L'], ['MP_L', 'out', 'WG'],
    ['WG', 'out', 'DirW'], ['SDir', null, 'DirW', 'dealer'],
    ['DirW', 'win', 'RotB'], ['RotB', ['rest', 'burn'], 'MP_T'],
    ['DirW', 'lose', 'LRev1'],
    ['LRev1', [0], 'LCheckW'], ['SLChk', null, 'LCheckW', 'dealer'],
    ['LCheckW', 'win', 'LBotB'], ['LBotB', 'burn', 'LG_Done'], ['LBotB', 'rest', 'LRev2'],
    ['LCheckW', 'lose', 'LRev2'],
    ['SD_L', null, 'BlankLW'], ['LCheckW', 'dwin', 'BlankLW', 'dealer'], ['BlankLW', 'win', 'LG_Done'],
    ['LRev2', [0], 'LG_Done', 'under'], ['LG_Done', 'out', 'MP_T'],

    // Block 5: Halt. The action card (an ace) joins the tape as the written
    // cell; rotating normalizes every cell to AC (C, D) or AS (S, H).
    ['HaltW', 'win', 'HRotCheck'], ['SHRot', null, 'HRotCheck', 'dealer'],
    ['HRotCheck', 'win', 'HRotB'], ['HRotB', 'rest', 'HNG'], ['HRotB', 'burn', 'HNSU'],
    ['HNSU', ['C', 'D'], 'W_ACN'], ['SAC_N', null, 'W_ACN', 'dealer'], ['W_ACN', 'dwin', 'MP_N'],
    ['HNSU', ['S', 'H'], 'W_ASN'], ['SAS_N', null, 'W_ASN', 'dealer'], ['W_ASN', 'dwin', 'MP_N'],
    ['MP_N', 'out', 'HNG', 'under'], ['HNG', 'out', 'HRotCheck'],
    ['HRotCheck', 'lose', 'HFinalB'],
    ['HFinalB', 'rest', 'DESK'],
    ['HFinalB', 'burn', 'MP_DoorB'],
    // HaltW's dealer card leaves on dlose only when the machine halts: it flushes the program and opens door A
    ['HaltW', 'dlose', 'MP_Door'],
  ];
  return { nodes, links };
}

// Where each croupier and shoe sits (the passes between are routed).
const AT = {
  SRCA: [3, 2], SRCB: [19, -15], DESK: [13, 1], DoorA: [2, 2], PG: [1, 1], DoorB: [17, -14], InitSW: [0, -4],
  TG0: [7, -14], TCheckW: [-16, 6], TB: [-16, 8], BlankRW: [-14, 5], QG: [-3, -4], NSU0: [-10, 2],
  W_AC0: [-10, 1], W_AS0: [-9, 2], ProgWar: [-3, 1], ProgDup: [-3, 2], PB1: [-3, 6], PB2: [-4, 8],
  QDup: [-5, 1], MG: [-3, 5], K2: [-7, 5], NoW1: [-6, 5], MB: [-8, 6], FL: [-9, 8], NoW2: [-9, 9],
  YesW2: [-10, 9], ProgRestGate: [-6, 9], QGate: [-13, 9], AGate: [-10, 14], ATG: [-12, 15], HaltW: [1, 8],
  CBurn: [6, 4], CDup: [6, -4], ActSU: [7, -4], W_ACR: [7, -1], W_ASR: [10, -2], W_KCL: [9, -5],
  W_KSL: [7, -7], WG: [13, -5], DirW: [13, -9], RotB: [3, -11], LRev1: [13, -11], LCheckW: [12, -11],
  LBotB: [11, -12], BlankLW: [9, -11], LRev2: [12, -14], LG_Done: [10, -12], HRotCheck: [6, 6],
  HRotB: [7, 6], HNSU: [7, 11], W_ACN: [6, 11], W_ASN: [7, 12], MP_N: [6, 12], HNG: [6, 8],
  HFinalB: [13, -1], W_F: [2, -4], MP_DoorB: [17, -8], MP_Door: [2, 6], MP_Prog: [-2, 1], MP_QGu: [-9, 1],
  MP_ATGu: [-17, 9], MP_T: [3, -12], MP_S: [-1, -4], MP_R: [9, -1], MP_L: [9, -7], MP_V: [-7, 9],
  MP_H: [-13, 5], TKT: [1, 6], PS: [2, 0], S2: [-1, -3], TS: [7, -15], STChk: [-17, 6], SD_R: [-14, 4],
  SAC0: [-11, 1], SAS0: [-9, 3], SVNo1: [-6, 6], SVNo2: [-9, 10], SVYes2: [-11, 10], SKHalt: [0, 9],
  SAC_R: [6, 0], SAS_R: [10, -3], SKC_L: [10, -5], SKS_L: [6, -7], SDir: [13, -8], SLChk: [11, -10],
  SD_L: [8, -11], SHRot: [5, 6], SAC_N: [5, 11], SAS_N: [7, 13], SF: [3, -4], DUMMY: [-1, 0], TKT2: [17, -7],
};

// The level's fixed cells: the two players (both hand their cards west) and
// the desk; and the floor the router may use (hexRect's rows and columns).
export const TURING_PLAYERS = [{ at: AT.SRCA, out: 3, seat: 0 }, { at: AT.SRCB, out: 3, seat: 1 }];
export const TURING_DESK = AT.DESK;
export const TURING_RECT = [-17, 17, -32, 32];

// The player's cells (shoes and croupiers, passes included).
export function turingCells() {
  const m = machine();
  for (const [name, n] of Object.entries(m.nodes)) n.at = AT[name];
  m.nodes.SRCA.fixedOut = TURING_PLAYERS[0].out;
  m.nodes.SRCB.fixedOut = TURING_PLAYERS[1].out;
  const { cells } = route({ nodes: m.nodes, links: m.links, floor: hexRect(...TURING_RECT), iterations: 400, quiet: true });
  return cells.filter((x) => x.kind !== 'source' && x.kind !== 'payout');
}
