# Stacked Deck: architecture

A zachlike puzzle game played in the browser. It has no dependencies and no
build step: plain ES modules served as static files.

```
index.html, style.css      page shell
assets/                    the fonts (and their licences), the PAID stamp, the story
                           drawings and the floorboards (all SVG)
src/cards.js               cards, deck order, hand predicates, PRNG
src/engine.js              floor simulator (Floor, runTest, FUNCTIONS)
src/score.js               machines: engine spec, scoring, validation, canonical
                           form and hash, frontier (no DOM; shared with
                           anything that checks solutions outside the browser)
src/levels.js              the campaign (LEVELS), the bonus deck (BONUS) and the
                           floor (FLOOR); CHAPTERS, CHAPTER_FILES, helpers
src/levels/<chapter>.js    one module per chapter (hearts, diamonds, clubs,
                           spades, finale), and bonus.js and floor.js: levels
                           and PAR table
src/levels/shared.js       level helpers (hexRange, makeTests, paletteThrough, ...)
src/layout.js              router for writing reference solutions (dev only)
src/online.js              online features' logic without the Firebase SDK (docs/online.md)
src/firebase-config.js     the Firebase project's public config
src/ui/*.js                the game UI (cloud.js and account.js: the online features;
                           coach.js: the tutorial)
src/ui/board.js            the floor, as SVG; faces.js, the croupiers' portraits
src/ui/title.js            the title screen; title-machine.js, the machine it runs
functions/                 Cloud Functions: scoring submitted solutions (docs/online.md)
solutions/levels/<id>.js   a verified reference solution for every level
test/*.js                  node tests (npm test); test/mutants/<chapter>.js
tools/level-specs/<chapter>.js  reference-solution recipes per chapter
tools/write-solutions.js   freezes recipes into solutions/ (per chapter, --par)
tools/serve.js             zero-dependency static server (npm run serve)
```

Ownership while the game is being built:
* `src/engine.js` and `src/cards.js` are shared. Don't change their behaviour
  without coordinating, because every saved solution and reference solution
  depends on them. `src/score.js` is shared too: solution hashes and the
  validator must stay the same wherever solutions are checked.
* The UI owns `index.html`, `style.css`, `assets/`, `src/ui/`, `tools/serve.js`.
* Content owns `src/levels.js`, `src/levels/`, `solutions/levels/`,
  `tools/level-specs/`, `test/levels.js`, `test/mutants/`, `docs/story.md`,
  `docs/campaign.md`. Each chapter's files can be worked on independently;
  see docs/campaign.md for the plan and the conventions.

## Engine contract (`src/engine.js`)

```js
const floor = new Floor({ cells }, inputs);  // inputs: array of hands (arrays of card strings)
floor.step();                // advance one round
floor.round                  // rounds so far
floor.paid                   // array of paid hands (card strings), in order
floor.done()                 // every input placed and every player card off the floor
floor.mark() / floor.sameAs(m)   // its state (all its future depends on, and progress so far); compare
floor.snapshot() / floor.restore(snap)   // for stepping backwards
floor.cells                  // Map "q,r" -> cell with live state:
                             //   slots[6] (hand or null; slot d = arrived from side d),
                             //   pending [[side, hand]] (output waiting to be placed),
                             //   held (gather: [hand, side]; war: {player?, dealer?}),
                             //   facing
                             // A hand in the live state is an array of {c: 'AS', src: 'player'|'house'}.
floor.cardCount()            // cards in slots, held, or waiting to be placed by croupiers
floor.overflowed()           // cardCount() > MAX_FLOOR_CARDS (2000): the run has failed
runTest({ cells }, inputs, pays) -> { ok, rounds, croupiers, wrong, missing, undealt, stop, maxGap, overflow }
new Run({ cells }, inputs, pays)   // the same, a round at a time (step(), fork(); the editor's simulator)
```

Cards are strings: rank `A23456789TJQK` + suit `SDCH`. A hand's top card is
first. Sides are numbered clockwise from east, pointy-top hexes, axial
coordinates: `0 E [1,0]`, `1 SE [0,1]`, `2 SW [-1,1]`, `3 W [-1,0]`,
`4 NW [0,-1]`, `5 NE [1,-1]` (exported as `DIRS`).

### Cells

| kind | fields |
|---|---|
| `source` (card player, fixed by level) | `at, out` (side it hands cards to), `seat?` |
| `payout` (chip desk, fixed) | `at, desk?` |
| `shoe` (croupier dealing a stacked deck) | `at, out, deck: ['AS', ...], once?` |
| `croupier` | `at, fn, out: {port: side}, facing?, ...params` |

**Moving players and desks.** The player may move a floor's card players and
chip desks (and turn players), unless the level has `boltDesks: true` (chapter 1
`A♥`–`K♥` and floors whose puzzle is where they stand: docs/campaign.md,
"Moving the players and desks"; `desksMove` in `src/score.js`). On a floor with
`stayInRoom: true` (Dumbwaiter), each player and desk may move only within the
connected component of `buildable(level)` around its starting hex (`moverFloor`
in `src/score.js`). Their starting hexes are ordinary buildable floor hexes
(`buildable` in `src/score.js`), so once a player or desk moves away a croupier
can stand where it started. On any movable floor with multiple players or
multiple desks, each is uniquely identified by its `seat` or `desk` (`test/levels.js`
checks this). A machine that moves one holds a **mover** among its cells: a
copy of the level's cell (`{ at, kind: 'source', out }` or `{ at, kind: 'payout' }`,
with its `seat` or `desk` if it has one) at its new place and, for a player,
facing its new side; no croupier may share its hex. One left where the level
puts it is never in the machine: `sanitizeCells` drops it and `validateCells`
refuses it, so every machine from before players and desks could move keeps its
canonical form, hash and check deals. A floor may also give `startCells` (High
Card), initial cells loaded only when a floor has not yet been touched or
solved, so its starting positions can differ from `fixed` without breaking
saved solutions. `fixedOf(level, cells)` is the level's
fixed cells with the machine's movers in place; `toSpec` uses it, and ignores
movers on a floor where nothing moves. The editor works on `withMovers(level, cells)`,
the machine plus a mover for every one still at home, so they are selected,
dragged and picked up in groups like croupiers (copy and delete are disabled
when a group holds a player or desk; put down on a croupier inside its room
they replace it like any other lifted cell, and when off the floor, out of
their room, or on another player or desk they settle onto the nearest empty hex
where they may stand after everything else is placed); what it saves and scores
is `sanitizeCells` of that. A floor where they don't move draws its players and
desks with bolts in the corners.

A level's fixed cells are its players and chip desks, and may also include
shoes and croupiers **bolted to the floor**: cells of the two kinds above
that the level places, which the player can't move, change or remove, and
which don't count towards the croupiers score. A bolted croupier needn't be
in the level's palette (a floor can bolt down the only War, or the only
shoe), and its War rule needn't be one the player may pick. The editor
draws them on a dark table with bolts in the corners (`.cell.bolted` in
`src/ui/board.js`); `test/compat.js` records them in full, since saved
machines depend on every field.

`facing` (the side a croupier starts looking for input on, default east) is
for the engine and its tests only: the editor never sets it, so players'
machines don't have it (`sanitizeCells` drops it, `validateCells` rejects it).

An unassigned port, or a port pointing at a hex with no table, drops cards on
the floor (they are gone). Every croupier accepts input from any side.

**Players.** Unseated sources share one queue: each deals the test's next
hand whenever it has handed its last one on. **Seated** sources (`seat: 0`,
`1`, ...; a floor seats all its players or none) each deal only their own
hands: with n seats, hand i of a test belongs to seat i % n, so a test lists
the deals in turn (A's hand, B's hand, A's, B's, ...) and a player whose hands
are held up never lets the other get ahead or behind in the queue. The UI
letters seated players (PLAYER A, PLAYER B) and labels the queue 1A, 1B, 2A,
.... `floor.inputPos` counts hands dealt by everyone, and `floor.dealt(i)`
says whether hand i has been dealt (each source counts its own in `pos`).
On a seated floor a test may give a player fewer hands than the others: their
missing hands are `null` in the list, always after their last real hand (the
queue skips them). `floor.total` counts the real hands and `floor.allDealt()`
says when they have all been dealt.

**Desks.** A floor may label its chip desks (`desk: 0`, `1`, ...; all or
none), which the UI names DESK X, Y, Z, W. `floor.paidAt[n]` is the label of
the desk the n-th payout reached (undefined for an unlabelled desk), and
`floor.paidHex[n]` its hex ("q,r"; the UI draws payouts by it). On a labelled
floor every expected payout says where it must be paid (see Payouts).

**Outputs to the same side are stacked** into one hand, earlier outputs on
top: cut bottom half above top (so both halves to one side complete the cut,
as at a real table), set
`set` above `rest`, duplicate `a` above `b`, war the
winning hand above the losing one. So a War with all four ports on one side
hands on a single stack with the winner on top.

**Which input is picked up.** A croupier faces one side (initially `facing`,
default east). Each round it takes from the side it faces if that slot has a
hand, otherwise from the next filled slot clockwise, and turns to face it.
After acting it turns to face the side of its **last output**: pass `out`;
cut `bottom` (else `top`); set `rest` (else `set`); duplicate `b`; suits and
deal the pile that got the hand's last card; war the player's hand. Dropped
outputs (unassigned ports) don't count. So a pass croupier looks for input
clockwise starting from its output side. Gather and War skip sides they can't
use while holding their first hand. Gather and War pick up both of their
hands in the same round when both are waiting (the second is found by
scanning on clockwise from the first), so they keep up with a line of passes.

| fn | ports | params | what it does |
|---|---|---|---|
| `pass` | `out` | | passes the hand on |
| `duplicate` | `a`, `b` | | one copy to each |
| `sort` | `out` | | new deck order (A♠ top) |
| `cut` | `top`, `bottom` | | top floor(n/2) cards / rest; both to one side completes the cut (top half underneath) |
| `outshuffle`, `inshuffle` | `out` | | perfect riffle (shown as one Riffle croupier with an out/in selector; saved as `outshuffle` / `inshuffle`) |
| `straight` | `yes`, `no` | | consecutive distinct ranks (A high or low); 1 card = yes |
| `flush` | `yes`, `no` | | all one suit |
| `kind` | `yes`, `no` | `n` (2–8) | some rank appears ≥ n times |
| `set` | `set`, `rest` | | cards of the most common rank(s) (jokers join them) / the rest (ad cards always) |
| `suits` | `S`,`D`,`C`,`H`,`misc` | | each card to its suit's pile; unassigned suits go to misc (or the floor); suits sharing a side form one pile |
| `deal` | `out: {to: [sides…]}` | | one card at a time, round-robin, each onto the top of its side's pile (one pile per side, even if listed twice), so piles come out in reverse deal order |
| `gather` | `out` | `under?` (side) | stacks two hands from different sides; the hand from `under` goes underneath (else the first picked up does) |
| `burn` | `burn`, `rest` | | top card / the rest; both to one side moves the top card to the bottom |
| `hand` | `out` | `n` (1–52) | collects cards until it holds ≥ n, deals the first n as a hand; leftovers start the next; holding ≥ n it deals without picking up |
| `war` | `win`,`lose` (player hand), `dwin`,`dlose` (dealer hand) | `dealer` (side), `rule: 'high'|'top'` | player hand (any other side) vs dealer hand; aces high; ties go to the house |

A shoe counts as a croupier for scoring.

### Special cards (late game; dealt only by shoes)

The campaign is chronological: a campaign floor's shoes deal the special
cards it lists (`specialCards`: none before the finale, which introduces
them one floor at a time). The bonus deck is played at any time with the
player's current house deck: every bonus floor lists all four (so the
server accepts them), and the game offers each in a shoe once the player
has opened the campaign floor that introduces it (`specialCardsFor` in
`src/ui/model.js`; before that it is "not a card", as on early floors). A
bonus floor's reference solution uses only those available by its
campaign floors.

| card | name | value | suit | new deck order |
|---|---|---|---|---|
| `?` | monochrome joker | wild | none | after the hearts |
| `??` | colour joker | wild | every suit | after `?` |
| `$` | front advertising card | none | none | first (before A♠) |
| `$$` | back advertising card | none | none | last |

* **Jokers** are wild for value: they join the biggest set (n of a kind, Set)
  and fill gaps or ends of a straight. In War a joker beats everything,
  including an ace.
* **Advertising cards** have no value. They are never part of a set (Set
  sends them to `rest` even when they're all there is), a straight or a flush,
  and they lose to everything in War.
* **Flush and Suits:** the colour joker matches any suit, so it never spoils a
  flush, and Suits sends it to the first of ♠ ♦ ♣ ♥ that has a port. The
  monochrome joker and ad cards spoil a flush and go to `misc` in Suits.
* `isCard`, `isJoker`, `isAd` and `suitsOf` in `src/cards.js` encode this.

Bump `RULES_VERSION` in `src/engine.js` (with a line in the comment above it)
whenever a rule changes; the level select shows it.

## Level format (`src/levels/<chapter>.js`)

```js
{
  id: 'opening-night',          // stable; used for saves and solutions/levels/<id>.js
  chapter: 1,                   // 1-5; filled in by finishChapter (absent on bonus and floor levels)
  title: 'Opening Night',
  difficulty: 1,                // 1-10, the Diff column of docs/campaign.md (test/levels.js checks)
  story: ['paragraph', ...],    // shown before the level
  note: 'Be generous.',         // the Owner's note, if the story quotes one: the exact words between
                                //   its double quotes, shown there as a slip typed in violet (optional)
  brief: 'Pay out every card.', // one-line goal, always visible
  room: 'bare',                 // where it is played, if not the usual room: 'bare' boards, 'red' carpet (optional)
  handSize: 1,                  // or [min, max] for hands of mixed sizes
  decks: 1,                     // a hand may hold the same card up to this many times (default 1)
  floor: [[q, r], ...],         // hexes where the player may place croupiers
  fixed: [cells],               // sources and payouts, and any shoes and croupiers
                                //   bolted to the floor (not editable)
  boltDesks: true,              // the player can't move the players and desks (see Cells)
  stayInRoom: true,             // players and desks move only within their own rooms (Dumbwaiter)
  startCells: [cells],          // initial working cells on an untouched floor (High Card)
  croupiers: ['pass', 'shoe', ...],  // palette: fn names plus 'shoe'
  warRules: ['high', 'top'],    // War rules allowed (when 'war' is in the palette)
  card: 'AS',                   // the floor's playing card: 'AS'…'KS' (suit floors), '?' '??' '$' '$$' (finale);
                                //   filled in by finishChapter / finishBonus (explicit only on src/levels/floor.js)
  specialCards: ['?', '??'],    // special cards a shoe may deal here (default none; the UI
                                //   mentions special cards only once such a floor is open;
                                //   bonus floors: all four, offered once reached, see below)
  pays: (hand, earlierHands) => boolean,   // either this…
  expected: (inputs) => [hand, ...],       // …or this: the exact payouts (see below)
  ordered: false,                          // compare card order within payouts (true), or
                                           //   only the cards in some places ([10]: the 11th card)
  inOrder: false,                          // payouts must come in the listed order
  letters: false,                          // the tests panel reads short hands as letters (below)
  sealed: false,                           // show only test 1's expected payouts (below)
  stallRounds: 1000,                       // rounds without progress before a run stops (STALL_ROUNDS)
  tests: [[hand, ...], ...],    // each test is a list of input hands (card-string arrays);
                                //   made by dealtTests (src/levels/shared.js; makeTests and
                                //   makeMixedTests use it), which also records the deal function
                                //   tests.deal(rand, n) for the check deals
  par: { croupiers, rounds },   // from the reference solution (optional)
  tutorial: [step, ...],        // the first floors only: the tutorial (below)
}
```

**Tutorial.** A level may have `tutorial`, a list of steps that
`src/ui/coach.js` shows in a strip above the board: `{ say, at?, side?, ui?,
modal?, on?, until }`. `say` is the text ({Click}/{click} read "Tap"/"tap" on a touch-only
screen, and {kbd:text} shows only where there is a keyboard); `at` and `side` ring a hex and one of its edges; `ui` lights up part
of the editor (`play`, `tests`, `ports`, `roster`, `undo`, `brief`,
`stats`) with a pulsing glow, and dims the rest of the screen but the strip
(while the step waits for Next; for a moment on a step the player acts on);
`until` is `'next'` (the player presses Next), `'ran'` (a test has
run), `'cleared'` (since the editor opened), `'par'` (cleared in at most
`par.croupiers` croupiers), `{ cell: { at, fn, out? } }`
(that croupier there, with those ports; `'*'` for a port pointed anywhere),
or `{ any: [...] }` (any one of those). `modal: true` (the first step only)
shows that step as a dialog in the middle of the screen, which on Next flies
up into the strip, so the player sees where the tutorial lives (the first
floor's welcome). `on: 'failed'` takes a step (one waiting for Next) out of
the sequence: it shows the first time in a visit that a run fails, then the
tutorial goes back to where it was (the second floor's: the rules are in the
brief). Steps only go forward, and a player who is ahead skips the steps
between: to a later step that is done when every croupier the steps before it
ask for is in place too (so pressing play early doesn't skip the building),
or to `'cleared'` / `'par'`. Back shows the steps before, skipped ones too, each with
Next, until the player is back where they were. If a tutorial step remains
after clearing (2♥'s par-2 challenge after a 3-croupier clear), the results
dialog focuses "Keep tinkering" instead of "Next"; finishing, skipping, or
leaving the floor after clearing is remembered in this browser (`stacked-deck-coach`), and the floor's story
page offers it again (Replay the tutorial, on an empty floor). A tutorial of
one step is a note (no count, no Skip, no Back, and Replay tutorial shows it
over the floor as it is). `test/levels.js` checks the steps, and that every
croupier a step asks for is in the floor's reference solution. The first two
floors carry a tutorial, which explains the controls, never the floor's
solution. Notes: 6♥, the first big step up, says floors can be left for later;
A♦ says players and chip desks can now be moved; 4♦ says clearing some floors
opens bonus floors.

**Payouts.** A `pays` level pays out a subset of the input hands unchanged. An
`expected` level lists the hands the chip desk should receive for a test's
inputs: hands may repeat (pay a hand once per ace), be regrouped from cards of
several inputs (each four of a kind across all cards played), or be made of
house cards from shoes (pay the next higher spade). Payouts may arrive in any
order, and each must match a distinct expected hand; hands are compared as
multisets of cards unless `ordered: true` (card for card, top card first). With
`ordered` a list of places (0 for the top card), the cards in those places
must match and the rest of the hand is compared as a multiset; the UI says
"card places matter" and names the places. With `inOrder: true` the payouts
must also arrive in the order listed: the n-th payout must match the n-th
expected hand (the UI marks such a floor "payout order matters").
On a floor with labelled desks an expected payout is `{ desk, hand }`, and a
payout matches only at that desk (`payoutKey` in `src/engine.js`).
On a floor with `letters: true` (26-letter uppercase: clubs and hearts A..K are
`A..M`, diamonds and spades A..K are `N..Z`) or `letters: 52` (52-letter mixed
case on `Solitaire`: clubs `A..M`, diamonds `N..Z`, hearts `a..m`, spades
`n..z`; special cards have none; `cardLetter` in `src/ui/dom.js`), the tests
panel shows each hand of up to three cards as letters and an `expected` floor's
payouts as a message, each letter lit once it is paid. It is display only: the
rules and scoring are unchanged.
On a `sealed` floor, before the floor is solved, the tests panel shows only the
first test's expected payouts as an example to debug against: every other
test's (and every check deal's) are face down, and their letters blank, until
they are paid, so what a message says is found out by solving the floor. Once
solved, the results dialog decodes the sealed messages letter by letter, the
editor unseals Tests 2+, and the floor's story screen displays the decoded
messages for re-reading. The rules and scoring are unchanged, and a wrong
payout is still flagged; the failure notes give only how many sealed payouts
were never paid.

**When a run stops** (`Run` in `src/engine.js`). The only irreversible
events are **progress**: a player handing over a hand, or a payout. A run
stops at the first of:

* a **wrong payout**, one matching no expected payout still owed: nothing
  later can put it right;
* **overflow**, more than `MAX_FLOOR_CARDS` cards on the floor;
* a **cycle**: the floor in a state it was in before (`Floor.mark`: the
  cards in every slot, held and waiting, each croupier's facing, how far
  each shoe and player has dealt, and the payouts so far), so with no
  progress since. The floor is deterministic, so it will go round the same
  loop for ever and never make progress again. As in Brent's algorithm,
  the floor is compared each round with one state, saved 1, 2, 4, 8, …
  rounds after the last progress, so a loop is found within about twice
  the rounds it takes to start plus its length. Hands are never changed
  once made, so a saved state keeps references to them, and most rounds
  differ from it in the first few things compared;
* a **stall**: `STALL_ROUNDS` rounds without progress (or the level's own
  `stallRounds`), taken to mean it never will.

It passes if it stops at a cycle or a stall with every hand dealt and every
expected payout made, and scores the round of its last progress. Whose cards
are whose (`src`) plays no part: a floor with no players at all, paying a
pattern of house cards, is checked the same way. Each progress event is
followed by at most `STALL_ROUNDS` rounds, and there are at most as many as
hands plus expected payouts, so a run always ends without a round limit.
`STALL_ROUNDS` has to be at least the longest stretch without progress of
any machine that should work. When it was set (1000, with `RULES_VERSION`
10), that was 525 for the reference solutions (Times Tables filling its
table before taking its second hand) and 171 for every player's machine in
the database; no honest machine pays anything after its last expected
payout, so there was no upper bound (the only machines that did were
cheats, which the new rules reject). A reference solution that needs more
fails `test/levels.js`. The script that measured it, `tools/stall-bound.js`
(run on a dump of `/solutions`), is in the history at commit 3b8850d.
A floor where honest machines are slow between payouts sets its own,
larger limit as `stallRounds`: Solitaire (5000), whose reference takes
about 310 rounds a keystream step and up to 766 for a letter that waits for
a joker output, and the Turing Machine (20000), whose reference takes about
150–250 rounds a step and pays nothing until a program (up to 40 steps) halts.

The editor's simulator (`src/ui/sim.js`) checks the same `Run` a round at a
time. Once every hand is dealt and every expected payout made, it runs a copy
ahead (`Run.fork`) and, if that passes, stops at once; otherwise it carries
on to show the wrong payout.
`expectedPayouts(rule, inputs)` and
`runTest(spec, inputs, rule)` in `src/engine.js` accept either a `pays`
function or the level object.

**Don't break saved solutions.** Once a floor has shipped, its fixed cells
(players and chip desks: position and direction) must not move, its buildable
floor may only grow, its id must stay, and if its players and desks can be
moved they must stay movable (saved machines may have moved them; a bolted
floor may become movable). `test/compat.js` checks this
against `test/compat.json`; new floors are recorded with
`node test/compat.js --update`, which is also the (deliberate) way to accept a
breaking change.

**Bonus deck.** `src/levels.js` also exports `BONUS`: extra floors outside the
56-card campaign (cut floors moved out of the campaign, and new extras), with
the same format plus `unlockAfter` (a level id, or a list of them: open once
those floors are all solved, campaign floors or other bonus floors) and their
own `card` labels in the bonus deck. They don't
count towards the campaign's unlock window, and their palette is whatever the
level lists. Ids are unique across `LEVELS` and `BONUS`, since saves are keyed
by id.

**The floor.** `src/levels.js` also exports `FLOOR` (`src/levels/floor.js`,
recipes in `tools/level-specs/floor.js`, mutants in `test/mutants/floor.js`):
floors that have left the campaign, kept so their ids, saves, solutions and
scores carry on. Each keeps the playing card it had (so the floor can hold
two A♥s), has no `chapter`, and is always open (no `unlockAfter`). The
level select shows them on their own
tab ("The floor"), scattered in no particular order (each card's place and
tilt come from its id), but only those the player has played (cleared, or
with a machine or solution saved): the tab is there only when it has a floor
to show. The bonus deck's tab likewise appears once one of its floors is
open, and with only the campaign to show there are no tabs at all.
`ALL_LEVELS` is the campaign, the bonus deck and the
floor together.

A level is solved when `runTest` passes on every test and then on the
machine's **check deals**: `CHECK_DEALS` (8) more random tests, dealt like the
level's own random tests (`tests.deal(rand, n)`) from a seed taken from the SHA-256 of
the level id and the machine's canonical form (`checkDeals` in
`src/score.js`, with the 128-bit `sfc32` PRNG in `src/cards.js`). The same
machine always gets the same check deals, in the browser and on the server,
but changing the machine changes them, so a machine can't be fitted to the
published tests or hard-code their payouts. `test/levels.js` checks every
reference solution passes its check deals. Scores are croupiers (shoes
included) and rounds (the total over the published tests only: `totalRounds` in
`src/score.js`, an integer that changes whenever any test's count does). Levels
unlock in order, with some slack: a level is open when it is solved or at most
three places past the furthest level cleared (`OPEN_AHEAD` in
`src/ui/model.js`). Skipping a level doesn't shrink the window ahead, and
floors added earlier in the campaign never close floors past them. The UI reads both lists through
`src/ui/catalog.js`; with `?testlevels` in the URL it also appends the
test-only fixture floors of `test/ui-levels.js` to the bonus deck (used by
`tools/ui-smoke.js`).

## Builds and dev mode

`src/build.js` says which build the page is: `'dev'` in the repository
(served as it is by `npm run serve`), and `tools/build-site.js` rewrites
it in the builds it makes: `'live'` for the published site, `'beta'` with
`--beta` for the beta (published at `/beta/`: docs/online.md, "The beta").
The beta keeps its own saves (`stacked-deck-beta-v1`, `stacked-deck-beta-ui`),
has no online features (`ctx.cloud` is null), shows a Beta badge, and
carries `solutions/levels/`. `test/build.js` builds both.

GitHub Pages has browsers keep every file for ten minutes, which can't be
changed, and a reload asks again only for the page. So the build stamps every
address of one of the site's files (imports, stylesheet, pictures, fonts) with
`?v=` and a hash of the whole site, and a reload gets the whole of the latest
build. Write such addresses as plain quoted paths (`'./x.js'`,
`` `assets/${name}.svg` ``), or the build won't see them.

**Dev mode** (`src/ui/dev.js`): `?dev` turns it on and `?dev=0` off, and
the choice is remembered in the browser (`stacked-deck-dev`); never on the
live site. In dev mode a locked floor's card can be clicked to enter it,
cards show each floor's `difficulty`, the dev bar's "Show all levels" switch
(remembered, `stacked-deck-dev-all`) shows every deck and every floor on the
floor whatever the save, and the editor's floor panel has a
Dev box: difficulty and par, what opens the floor and what it opens, a
button that loads the par machine (an undo away), and one that measures
the machine on the floor test by test (rounds, the most cards on the floor
at once, and the longest stretch without progress, which `STALL_ROUNDS`
limits). The editor also has a frame meter under the transport
(`src/ui/perf.js`): for each step, the frames its animation got, the
longest gap between them, the step's own work, the board's drawing per
frame and the longest main-thread frame (Long Animation Frames), with
switches that leave parts of the drawing out one at a time (fading,
shadows, dashes, card text, layers, the felt, the tests panel) or put back
what was slow before (the board area sharing a layer with the page, the
cards rebuilt every frame), to find what is slow on a particular device; Copy puts the readout on the
clipboard. The floors list's dev bar re-scores every saved solution
("Floor changes", below).

## Title screen (`src/ui/title.js`)

When the game opens on the floors list it shows the title over it: the
name, a Start button, and behind them a working machine
(`src/ui/title-machine.js`: a floor of its own, two players feeding Cut,
Gather, Suits, Sort, Pair, Duplicate, War, Flush and Burn croupiers, and a
carousel, all ending at one chip desk), run by the real engine a round at a
time and drawn by the editor's `Board`. Its players' hands come from
`titleInputs` and never run out in practice (a new floor starts if they
do). `test/title.js` checks that the editor could build the machine and
that it keeps paying out, never jamming or flooding the floor.

The title shows once a visit (a tab: sessionStorage `stacked-deck-title`),
not when the game opens on a floor or an invite, and again from the floors
list's name. The floors list is drawn under it all along, so Start only
uncovers it: the camera zooms into the desk while the name, its suits and
the tagline move to their places in the list's header; then the title goes
behind the page (`body.title-deal`), the felt and the machine fade, and the
desk deals the list's cards in view (Web Animations on the cards
themselves), face down, the open floors turning over as they land. Any key
or click skips to the end. With reduced motion the machine stands still
and Start fades the title out. The smoke tests start every page past the
title, but `tools/ui-smoke.js` checks the title itself.

## The floor's look (`src/ui/board.js`, `src/ui/faces.js`)

* **Tables**: each player, desk and croupier has a round table (`table`),
  smaller than its hex so that there is floor between them, and the hexes are
  places on the floor, not tables. A croupier's is in its family's colour, with
  its portrait and a name plate; its eyes (and a chevron) turn to the side it
  faces. When the floor is drawn at less than `FAR` px a unit (a small screen,
  or zoomed out) the svg has the class `far`, and the portraits give way to
  simpler ones (`farBust`: hair, hats and beards) and bigger labels. Lists,
  buttons and drags show the same table small (`token` in `faces.js`). `Board.watchSize` keeps that up to date; portraits are parsed
  once and copied. A table that can't be moved has bolted steel feet (`feet`).
* **Hands** passed on but not yet picked up are stacked on the edge they came
  over (`edgeStack`): a column along an upright edge, a row along a slanted
  one, with a notch pointing at the croupier that will take them, side by side
  if the edge has hands both ways. A hand a croupier has finished with but
  can't pass on is on that arrow of its own (`blockedStack`, dashed gold), and
  one it holds is over its portrait (`HELD`). Long hands are cut short with a
  "+n", and cards under others show their suit by
  their rank (`FACES`; it glides there as the card is covered). While cards
  move they are drawn in one list of their own, not hand by hand, and keep
  the order they were in until they are clear of each other (`stackOrder`), so
  that nothing jumps as a step starts. Hovering or
  tapping any hand shows it all.
* **Moves**: in a step slow enough to see (`MOVE_MS`: 1× and stepping by hand)
  `findMoves` works out which cards a Riffle, Cut, Burn or War has just handed
  on, and `MOVES` gives their path. It only draws: the engine knows nothing
  of it, and stepping back slides them straight.
* **The desk** gets a chip for each hand paid (up to 20; the badge counts
  them all). On the clear, `Board.sweep` flies the cards left to the desk, the
  editor (`celebrate`) stamps the floor, then the results open; a key or a
  press skips it, and reduced motion leaves it out.
* **The room**: everything is seen from straight above. The floor's hexes are
  a carpet (`carpetPath`, filled with `roomPatterns`), one figure to a hex, on
  the floorboards that are the background of `.board-wrap`; `applyView` moves
  and scales those with it. `roomOf` in `src/ui/editor.js` picks the room's
  class (`.room-*` in `style.css`, which has the colours) from the chapter, or
  from the level's `room` if it is somewhere else: docs/story.md, "The room".
  Don't draw anything side-on there. The title screen and credits draw
  machines without a room.

## Sound (`src/ui/sound.js`, `src/ui/synth.js`)

There are no recordings: `synth.js` makes each sound (`SOUNDS`) by arithmetic,
as the noises of the room itself: cards, clay chips, wood on boards, the
stamp, the safe, a vibraphone for good news. `sound.js` plays them. Nothing is
set up until the player presses something (browsers allow no sound before
that), the audio device is let go when it has been quiet a while or the page is
hidden, and `soundButton` (on the title, the floors lists and the editor) turns
it off, kept in this browser (`stacked-deck-sound`).

* `play(name, { gain, after, speed })` plays one. The same sound twice at once
  is played once.
* `playRound` is a round of a run: a flick or few for the cards that moved
  (`Board.moved`), a shuffle or a clash if one was seen (`Board.acts`), a chip
  for a payout. Too fast to animate, it is a steady patter however fast the run.
* `editSound` in the editor finds what an edit sounds like from what it changed.
* A sound never says anything the screen doesn't: every turn of the safe's
  dial is alike, and nothing tells a good machine from a bad one before the
  test does.
* `node test/sound.js -v --wav <dir>` lists the sounds and writes them out to
  listen to.

## Save format (localStorage key `stacked-deck-v1`)

```js
{ levels: { [id]: {
  cells: [placed cells],          // the working machine (autosaved)
  solved: true,                   // set once the floor is first cleared; never unset
  best: { croupiers, rounds },    // each minimised on its own over all solutions
  solutions: [{ cells, croupiers, rounds, at, rules, floor?, broken?,  // every distinct machine that cleared it
                uploaded?, hash? }],   // online: the account it was uploaded to, its hash
  legacyBest: { croupiers, rounds },  // only for saves from before `solutions`
  last: { croupiers, rounds },    // score of the latest clear
  workAt?, workSynced?, deleted?: [hash],  // online: cloud save (docs/online.md)
} },
  account?: { uid, signedIn },    // online: the account this progress belongs to (docs/online.md)
}
```

`cells` (both the working machine and each solution's) holds only the
player's own cells (shoes and croupiers, and any player or desk they moved:
see "Moving players and desks"), in the cell format above.

`solutions` grows each time every test passes with a machine not already in
the list; `at` is `Date.now()` when it was first found. Two machines are the
same solution when their canonical forms match (`canonicalCells` in
`src/score.js`: undefined, empty and default fields (`facing: 0`,
`once: false`, `rule: 'high'`) dropped, keys sorted, cells sorted by
position). The same machine built elsewhere on the floor is a different
solution. The player can delete solutions; `best` is then recomputed from
what is left (and removed when nothing is), while `solved` stays true.

**Several tabs.** Each tab keeps the save in memory and writes all of it on
every change, so `src/ui/model.js` remembers the stored save as the tab last
read or wrote it. When another tab has written since (its `storage` event, or
a stored save that differs when this tab next writes), its changes are merged
into this tab's copy before anything is written (`mergeSave`, a three-way
merge against what this tab last saw): floors and solutions either tab added
are kept, `solved` is never lost, a solution goes only if the other tab
deleted it, and where both tabs changed the same thing (say, the working
machine) this tab's change wins. Merging in place keeps the editor's
references good; a floor list, or an editor whose floor changed, is drawn
again. A tab only writes for its own changes, so two tabs never answer each
other. A stored save that can't be read is copied to
`stacked-deck-v1-unreadable` before it is overwritten.

**When storage fails.** `writeSave` returns why the save couldn't be written
(`'full'`, or `'blocked'` when storage is turned off), and the page shows a
notice offering the save file until a write works again or it is dismissed.

**Save files.** The floors list's Save file dialog (`src/ui/savefile.js`)
downloads the save as `stacked-deck-save-<date>.json`: `{ format:
'stacked-deck-save', version: 1, saved, levels }`, the levels as above without
the account or the cloud save's bookkeeping (`workSynced`, `deleted`,
`uploaded`, `hash`). Loading a file (a save file, or a bare save) keeps only
floors the game has and machines `validateCells` accepts, scores every
solution again, and adds the result with `mergeSave` from an empty base, so
nothing already in the browser is lost or replaced (the working machine is
taken only for floors without one).

The floors list keeps its own settings under a second key,
`stacked-deck-ui` (this browser only, never synced): `{ deck: 'campaign' |
'bonus', folded: [suit keys] }`, the deck showing and the suits folded (their cards,
at full size, gathered into a fanned hand) (keys `c<chapter>` in the campaign, `b<S|H|C|D|special|other>`
in the bonus deck, which is grouped by its cards' suits). Coming back from a
floor shows that floor's deck.

Older saves have no `solutions`: they start with an empty list, and the
`best` they recorded is kept as `legacyBest` and still counts towards `best`
until the level is next re-scored.

**Rules changes.** Each solution records `rules`, the `RULES_VERSION` it was
scored under. On startup, solutions scored under older rules are re-run in the
background (`rescoreStale` in `src/ui/model.js`): working ones get their new
score, ones that no longer clear the floor get `broken: true` (left off the
plot and out of `best`, kept in the list so they can be loaded and fixed), and
`legacyBest` is dropped. Clearing the floor again with a saved machine also
refreshes its score.

**Floor changes.** Each solution also records `floor`, a fingerprint of the
floor it was scored on (`floorPrint` in `src/ui/model.js`: the rules
version, the layout, palette and tests, and the code of the rule and of
the check deals' deal function). Outside the live site (the beta and a
checkout, where floors change without a rules version) a solution whose
floor's print has changed is re-run on startup too, so a machine that a new
test or a stricter rule catches is marked `broken`. A change only inside a
helper the rule calls doesn't change the print: dev mode's Re-score all
solutions (on the floors list) re-runs every saved solution. On the live
site the print is recorded but only the rules version triggers re-scoring,
since the server re-scores only on a rules version change.
The editor plots the list (`src/ui/scatter.js`, rounds against croupiers).
