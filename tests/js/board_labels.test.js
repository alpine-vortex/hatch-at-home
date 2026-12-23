// UX audit 2026-12-23, U15: the two boards for a screen reader. Hop's way, kept for both: the grid is
// one labelled group, a key that can't be pressed says why, and a move is said in the mode's live
// node. The pure parts are read out of the card's text and run here.
const test = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const src = require("./card-source");

const cut = (from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `the card still has ${from}`);
  return src.slice(a, b);
};
const ctx = vm.createContext({});
vm.runInContext(
  `${cut("const HATCH_HOP = ", "const HATCH_CRATE_PUSH = ")}\n${cut("const HATCH_CRATE_PUSH = ", "const HATCH_DIRECTOR = ")}\n` +
  `${cut("const hopAt = ", "class HatchPetCardBoard ")}\n${cut("const crateAt = ", "class HatchPetCardCrate ")}\n` +
  "globalThis.api = { HATCH_HOP, HATCH_CRATE_PUSH, hopStateLine, hopBoardLabel, crateStateLine, crateMoveLine, crateBoardLabel };",
  ctx,
);
const { HATCH_HOP, HATCH_CRATE_PUSH, hopStateLine, hopBoardLabel, crateStateLine, crateMoveLine, crateBoardLabel } = ctx.api;

// #####
// #P b n#   the pet at row 2, column 2; a crate at column 4; its spot at column 6
// #####     (7 wide, so a push right takes two moves to seat the crate)
const CRATE = { w: 7, h: 3, grid: ["#######", "#P.b.n#", "#######"] };

test("Crate Push: the grid's label says the size, the crates, the spots and the pet", () => {
  const st = HATCH_CRATE_PUSH.start(CRATE);
  assert.strictEqual(crateBoardLabel(CRATE, st),
    "Crate Push board, 7 wide and 3 tall. Crates at row 2, column 4. Spots at row 2, column 6. " +
    "Your pet is at row 2, column 2. 0 of 1 crates on a spot.");
});

test("Crate Push: a step says where the pet is; a push says where the crate went", () => {
  const a = HATCH_CRATE_PUSH.start(CRATE);
  const b = HATCH_CRATE_PUSH.apply(CRATE, a, "r");
  assert.strictEqual(crateMoveLine(CRATE, a, b), "Your pet is at row 2, column 3. 0 of 1 crates on a spot.");
  const c = HATCH_CRATE_PUSH.apply(CRATE, b, "r");
  assert.strictEqual(crateMoveLine(CRATE, b, c),
    "Pushed a crate to row 2, column 5. Your pet is at row 2, column 4. 0 of 1 crates on a spot.");
  const d = HATCH_CRATE_PUSH.apply(CRATE, c, "r");
  assert.strictEqual(crateMoveLine(CRATE, c, d),
    "Pushed a crate onto a spot. Your pet is at row 2, column 5. 1 of 1 crates on a spot.");
  assert.notStrictEqual(crateBoardLabel(CRATE, d), crateBoardLabel(CRATE, a), "the label follows the move");
});

test("Crate Push: undo and restart say the state they left", () => {
  assert.strictEqual(crateStateLine(CRATE, HATCH_CRATE_PUSH.start(CRATE)), "Your pet is at row 2, column 2. 0 of 1 crates on a spot.");
});

const HOP = { w: 3, h: 2, family: "hop", uses: 0, grid: ["N..", "P.~"] };

test("Hop: the grid's label says the size, the pet and the nest", () => {
  const st = HATCH_HOP.start(HOP);
  assert.strictEqual(hopBoardLabel(HOP, st), "Hop board, 3 wide and 2 tall. Your pet is at row 2, column 1. The nest is at row 1, column 1.");
});

test("Hop: a move says where the pet is and how many pads are left", () => {
  const a = HATCH_HOP.start(HOP);
  assert.strictEqual(hopStateLine(HOP, a), "Your pet is at row 2, column 1. 3 pads left.");
  const b = HATCH_HOP.apply(HOP, a, 4); // right, onto the middle pad: the start pad sinks
  assert.ok(b, "the step is legal");
  assert.strictEqual(hopStateLine(HOP, b), "Your pet is at row 2, column 2. 2 pads left.");
  const c = HATCH_HOP.apply(HOP, b, 1);
  assert.strictEqual(hopStateLine(HOP, c), "Your pet is at row 1, column 2. 1 pad left.");
});

test("the card writes them: the grid's label on each draw, the live node on a move and a replay", () => {
  const draw = (name, next) => cut(`  ${name}(s, move = true) {`, next);
  assert.match(draw("_hopDraw", "\n  _hopKey"), /setAttribute\("aria-label", hopBoardLabel\(g\.board, g\.st\)\)/);
  const crateDraw = draw("_crateDraw", "\n  _crateKey");
  assert.match(crateDraw, /setAttribute\("role", "group"\)/);
  assert.match(crateDraw, /setAttribute\("aria-label", crateBoardLabel\(g\.board, g\.st\)\)/);
  assert.match(crateDraw, /\$\{CRATE_COPY\.step\[name\]\}, \$\{HOP_COPY\.blocked\}/, "a key that can't be pressed says blocked");
  assert.match(cut("  _hopMove(s, cell) {", "\n  async _hopSettle"), /s\.modeLive\.textContent = hopStateLine\(g\.board, next\)/);
  assert.match(cut("  _hopReplay(s, moves) {", "\n  _hopRestart"), /s\.modeLive\.textContent = hopStateLine\(g\.board, g\.st\)/);
  assert.match(cut("  _crateMove(s, letter) {", "\n  _crateReplay"), /s\.modeLive\.textContent = crateMoveLine\(g\.board, was, next\)/);
  assert.match(cut("  _crateReplay(s, moves) {", "\n  async _crateNext"), /s\.modeLive\.textContent = crateStateLine\(g\.board, g\.st\)/);
});
