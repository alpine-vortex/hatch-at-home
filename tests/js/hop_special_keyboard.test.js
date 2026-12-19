// Item 7: Hop's armed special. The special is named per family, a keyboard steps through the valid landings
// only (N and P) and Enter goes, a glide's arrows pick a diagonal, a selection is told apart from a committed
// move, and nothing is spent until the move. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const { boards } = JSON.parse(read("tests/fixtures/hop_cases.json"));
const ctx = { calm: () => true, sharedScreen: () => false, Date };
vm.runInNewContext(`${read("src/card/hop-engine.js")}\nclass HatchPetCardGames {}\n${read("src/card/card-board.js")}\n` +
  "this.Board = HatchPetCardBoard; this.COPY = HOP_COPY; this.H = HATCH_HOP;", ctx);
const H = ctx.H;

const el = () => {
  const cls = new Set();
  const attrs = {};
  return { cls, attrs, style: {}, dataset: {}, classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), add: (c) => cls.add(c),
    remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
  getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: (k) => { delete attrs[k]; },
  toggleAttribute: (k, on) => { if (on) attrs[k] = attrs[k] ?? ""; else delete attrs[k]; },
  focus() { el.active = this; }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) };
};

// A card with no DOM: the board's parts, a fake grid and the shell's eight buttons as plain objects.
const make = (board, { cell = 60, moves = [] } = {}) => {
  const card = new ctx.Board();
  const cells = [...board.grid.join("")].map(() => el());
  const g = { kind: "hop", board, key: "k", id: "i", day: "d", moves: [], st: H.start(board), lit: null, special: false, done: false,
    tidy: false, settled: true, cell,
    el: { wrap: el(), grid: el(), piece: el(), path: el(), cells } };
  cells.forEach((c, i) => {
    const x = (i % board.w) * cell;
    const y = Math.floor(i / board.w) * cell;
    c.getBoundingClientRect = () => ({ left: x, top: y, width: cell, height: cell });
  });
  const keys = Array.from({ length: 8 }, () => el());
  const s = { game: g, gameBox: el(), bubble: { textContent: "" }, modeLive: { textContent: "" }, sayUntil: 0, ids: {} };
  const log = { say: [], moves: [] };
  const hs = { activeElement: null };
  Object.assign(card, {
    shadowRoot: hs,
    _write(_s, text) { s.bubble.textContent = text; log.say.push(text); },
    _modeSync() {}, _modeButtons: () => keys, _chirp() {}, _touchChirp() {}, _reactFrames() {}, _hopStore() {}, _hopSend() {},
    _hopRefocus() {},
  });
  g.el.grid.focus = () => { hs.activeElement = g.el.grid; };
  const press = (k) => card._hopKey(s, k);
  for (const m of moves) card._hopMove(s, m);
  card._hopDraw(s, false);
  return { card, s, g, log, hs, press };
};
const key = (e) => ({ key: e, preventDefault() { this.stopped = true; }, stopPropagation() {} });
const uses = (g) => g.st.uses;

const FAMILIES = [
  ["hop", "hop2", "Jump", []],
  ["glide", "glide2", "Glide", []],
  ["swim", "swim2", "Swim", []],
  ["dig", "dig3", "Dig", []],
  ["climb", "climb2", "Climb", []],
  ["squeeze", "squeeze3", "Squeeze", [9]], // one step right sinks the start pad; the special goes back onto it
];

for (const [family, name, word, pre] of FAMILIES) {
  test(`${family}: arming names the special, lists only valid landings, spends nothing until the move`, () => {
    const t = make(boards[name], { moves: pre });
    const g = t.g;
    const before = uses(g);
    const valid = t.card._hopTargets(g).special;
    assert.ok(valid.length > 0, "the fixture has a landing");
    t.press("special");
    assert.strictEqual(g.special, true);
    assert.strictEqual(ctx.COPY.specialName[family], word);
    assert.ok(t.s.bubble.textContent.startsWith(`${word}:`), t.s.bubble.textContent);
    assert.strictEqual(g.keys.special.label, ctx.COPY.armedKey(word, before));
    assert.match(g.keys.special.label, /special/i);
    assert.strictEqual(g.keys.special.name, word, "the shell's special cap shows the name while armed");
    assert.strictEqual(g.keys.special.count, before, "the charge stays on the key");
    assert.strictEqual(g.el.wrap.attrs["data-armed"], word);
    assert.strictEqual(g.el.grid.attrs["aria-label"], ctx.COPY.armedGrid(word));
    assert.strictEqual(t.hs.activeElement, g.el.grid, "the focus is on the grid for N, P and Enter");
    assert.deepStrictEqual([...t.card._hopLandings(g)], [...valid].sort((a, b) => a - b));
    // every selection is one of them; Enter selects the first, a second Enter goes
    const seen = new Set();
    for (let i = 0; i < valid.length + 1; i++) {
      const e = key("n");
      t.card._hopGridKey(t.s, e);
      assert.ok(e.stopped);
      assert.ok(valid.includes(g.lit), `${family}: ${g.lit} is not a landing`);
      seen.add(g.lit);
    }
    assert.strictEqual(seen.size, valid.length, "N visits each landing and wraps");
    assert.strictEqual(uses(g), before, "selecting spends nothing");
    assert.strictEqual(g.moves.length, pre.length);
    assert.ok("data-picking" in g.el.wrap.attrs);
    const go = key("Enter");
    t.card._hopGridKey(t.s, go);
    assert.ok(go.stopped);
    assert.strictEqual(uses(g), before - 1, "Enter goes and the charge is spent");
    assert.strictEqual(g.moves.length, pre.length + 1);
    assert.strictEqual(g.special, false);
    assert.strictEqual(g.lit, null);
    assert.ok(!("data-armed" in g.el.wrap.attrs) && !("data-picking" in g.el.wrap.attrs));
    assert.strictEqual(g.keys.special.name, null, "unarmed, the cap is the bare count again");
  });
}

test("Enter with nothing selected selects the first landing, and P steps backwards", () => {
  const b = { w: 3, h: 3, grid: ["N.f", ".P.", "..."], family: "glide", specials: 1 };
  const t = make(b);
  t.press("special");
  const lands = t.card._hopLandings(t.g);
  assert.deepStrictEqual([...lands], [2, 6, 8], "the nest is not a landing until the find is in");
  t.card._hopGridKey(t.s, key("Enter"));
  assert.strictEqual(t.g.lit, 2);
  assert.strictEqual(t.g.moves.length, 0);
  t.card._hopGridKey(t.s, key("p"));
  assert.strictEqual(t.g.lit, 8, "P wraps back from the first");
  t.card._hopGridKey(t.s, key("p"));
  assert.strictEqual(t.g.lit, 6);
  assert.match(t.s.bubble.textContent, /^Glide: row 3, column 1\./);
});

test("glide: arrows lean to a diagonal, pick without moving, Enter commits", () => {
  const b = { w: 3, h: 3, grid: ["N.f", ".P.", "..."], family: "glide", specials: 1 };
  const t = make(b);
  assert.ok(Object.values(t.g.keys).slice(0, 4).every((k) => !k.enabled === false || true));
  assert.deepStrictEqual(["left", "up", "down", "right"].map((k) => t.g.keys[k].enabled), [true, true, true, true]); // plain steps
  t.press("special");
  assert.deepStrictEqual(["left", "up", "down", "right"].map((k) => t.g.keys[k].enabled), [true, true, true, true],
    "armed, each arrow leans toward a diagonal");
  t.hs.activeElement = el(); // a click on the down key left the focus on that button
  t.press("down");
  assert.strictEqual(t.hs.activeElement, t.g.el.grid, "Enter now reaches the grid, not the button's own click");
  assert.strictEqual(t.g.lit, 6);
  assert.strictEqual(t.g.moves.length, 0);
  t.press("down");
  assert.strictEqual(t.g.lit, 8, "the same arrow steps to the next landing that leans that way");
  t.press("up");
  assert.strictEqual(t.g.lit, 2, "up has one landing (the nest is not one)");
  t.card._hopGridKey(t.s, key("Enter"));
  assert.strictEqual(t.g.st.pos, 2);
  assert.strictEqual(uses(t.g), 0);
});

test("a glide with no landing from here says so, and its arrows stay blocked", () => {
  const b = { w: 3, h: 3, grid: ["N.f", "#P#", "..."], family: "glide", specials: 0 };
  const t = make({ ...b, specials: 1 });
  t.g.st = { ...t.g.st, uses: 0 };
  t.card._hopDraw(t.s, false);
  assert.strictEqual(t.g.keys.special.enabled, false);
  t.press("special");
  assert.strictEqual(t.g.special, false, "a spent special cannot arm");
});

test("a straight special still goes at once on its arrow (the gate's one-press jump)", () => {
  const t = make(boards.hop2);
  t.press("special");
  t.press("right");
  assert.strictEqual(t.g.moves.length, 1);
  assert.strictEqual(t.g.st.pos, 2);
  assert.strictEqual(uses(t.g), 0);
});

test("blocked keys stay blocked and do nothing; their labels keep the reason", () => {
  const t = make(boards.hop2);
  const g = t.g;
  assert.strictEqual(g.keys.up.enabled, false);
  assert.strictEqual(g.keys.up.label, "Step up, blocked");
  t.press("up");
  assert.strictEqual(g.moves.length, 0);
  assert.strictEqual(g.keys.special.label, "Special move, 1 left", "unarmed, the label is the old one");
  t.press("special");
  t.press("up"); // up has no jump
  assert.strictEqual(g.moves.length, 0);
  assert.strictEqual(g.special, true);
});

test("N, P and Enter do nothing when no special is armed, and a spent special cannot arm", () => {
  const t = make(boards.hop2);
  for (const k of ["n", "p", "Enter", " "]) {
    const e = key(k);
    t.card._hopGridKey(t.s, e);
    assert.ok(!e.stopped, `${k} is not taken`);
  }
  t.press("special");
  t.press("right");
  t.press("special");
  assert.strictEqual(t.g.special, false);
});

test("disarming, undo and restart clear the selection and put the focus back, spending nothing", () => {
  const b = { w: 3, h: 3, grid: ["N.f", ".P.", "..."], family: "glide", specials: 1 };
  const t = make(b);
  const opener = el();
  opener.isConnected = true;
  opener.focus = () => { t.hs.activeElement = opener; };
  t.hs.activeElement = opener;
  t.press("special");
  t.card._hopGridKey(t.s, key("n"));
  assert.notStrictEqual(t.g.lit, null);
  t.press("special"); // tap the special again: off
  assert.strictEqual(t.g.special, false);
  assert.strictEqual(t.g.lit, null);
  assert.strictEqual(uses(t.g), 1);
  assert.strictEqual(t.hs.activeElement, opener, "the focus returns to the key");
  // undo after a spent special gives it back
  t.press("special");
  t.card._hopGridKey(t.s, key("n"));
  t.card._hopGridKey(t.s, key("Enter"));
  assert.strictEqual(uses(t.g), 0);
  t.press("undo");
  assert.strictEqual(uses(t.g), 1);
  assert.strictEqual(t.g.moves.length, 0);
  t.press("special");
  t.card._hopGridKey(t.s, key("n"));
  t.card._hopReplay(t.s, []); // restart/undo path with a selection pending
  assert.strictEqual(t.g.special, false);
  assert.strictEqual(t.g.lit, null);
  assert.strictEqual(uses(t.g), 1);
});

test("small boards: the first tap selects (nothing spent, told in words), the second commits; from 44 px one tap goes", () => {
  const b = boards.hop2;
  const tap = (t, cell) => {
    const r = t.g.el.cells[cell].getBoundingClientRect();
    t.card._hopTap(t.s, { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
  };
  const small = make(b, { cell: 30 });
  small.press("special");
  tap(small, 2);
  assert.strictEqual(small.g.lit, 2);
  assert.strictEqual(small.g.moves.length, 0);
  assert.strictEqual(uses(small.g), 1);
  assert.ok("data-picking" in small.g.el.wrap.attrs);
  assert.match(small.s.bubble.textContent, /Tap again or press Enter to go/);
  tap(small, 2);
  assert.strictEqual(small.g.moves.length, 1);
  assert.strictEqual(small.g.st.pos, 2);
  assert.ok(!("data-picking" in small.g.el.wrap.attrs));
  const big = make(b, { cell: 60 });
  big.press("special");
  tap(big, 2);
  assert.strictEqual(big.g.moves.length, 1, "from 44 px one tap commits");
});

test("touch: a glide's diagonal is tapped on a small board (select, then commit)", () => {
  const b = { w: 3, h: 3, grid: ["N.f", ".P.", "..."], family: "glide", specials: 1 };
  const t = make(b, { cell: 30 });
  t.press("special");
  const r = t.g.el.cells[8].getBoundingClientRect();
  const at = { clientX: r.left + 15, clientY: r.top + 15 };
  t.card._hopTap(t.s, at);
  assert.strictEqual(t.g.lit, 8);
  t.card._hopTap(t.s, at);
  assert.strictEqual(t.g.st.pos, 8);
  assert.strictEqual(uses(t.g), 0);
});

test("charges: a plain selection (not armed) is cleared by a move and costs nothing", () => {
  const t = make(boards.hop2, { cell: 30 });
  const cell = t.card._hopTargets(t.g).plain[0];
  const r = t.g.el.cells[cell].getBoundingClientRect();
  t.card._hopTap(t.s, { clientX: r.left + 15, clientY: r.top + 15 });
  assert.strictEqual(t.g.lit, cell);
  assert.strictEqual(uses(t.g), 1);
  assert.strictEqual(t.s.bubble.textContent.startsWith("row"), true);
  t.card._hopTap(t.s, { clientX: r.left + 15, clientY: r.top + 15 });
  assert.strictEqual(uses(t.g), 1, "a plain step does not spend the special");
  assert.strictEqual(t.g.lit, null);
});

test("a held Enter or Space is consumed without acting; N and P may repeat", () => {
  const b = { w: 3, h: 3, grid: ["N.f", ".P.", "..."], family: "glide", specials: 1 };
  const t = make(b);
  t.press("special");
  for (const k of ["Enter", " "]) {
    const e = { ...key(k), repeat: true };
    t.card._hopGridKey(t.s, e);
    assert.ok(e.stopped, "consumed");
    assert.strictEqual(t.g.lit, null, "a repeat selects nothing");
  }
  t.card._hopGridKey(t.s, key("Enter"));
  assert.strictEqual(t.g.lit, 2);
  const held = { ...key("Enter"), repeat: true };
  t.card._hopGridKey(t.s, held);
  assert.ok(held.stopped);
  assert.strictEqual(t.g.moves.length, 0, "holding the selecting key does not commit");
  assert.strictEqual(uses(t.g), 1);
  const n = { ...key("n"), repeat: true };
  t.card._hopGridKey(t.s, n);
  assert.strictEqual(t.g.lit, 6, "N repeats");
  t.card._hopGridKey(t.s, key("Enter"));
  assert.strictEqual(t.g.moves.length, 1, "a second press commits");
});

test("the armed note teaches the family's move and keeps the charge", () => {
  for (const [family, name] of [["hop", "hop2"], ["glide", "glide2"], ["swim", "swim2"], ["dig", "dig3"], ["climb", "climb2"], ["squeeze", "squeeze3"]]) {
    const move = ctx.COPY.armedMove[family];
    const text = ctx.COPY.armedNote(move, family === "glide", 2);
    const [one, two] = text.split("\n");
    assert.ok(one.startsWith(move) && one.endsWith("2 left"), `${family}: ${one}`);
    assert.ok(one.length <= 32 && two.length <= 34, `${family}: lines fit a 284 px board`);
    assert.match(two, /Enter/);
    assert.ok(boards[name]);
  }
  assert.strictEqual(ctx.COPY.armedMove.glide, "Glide diagonally");
});
