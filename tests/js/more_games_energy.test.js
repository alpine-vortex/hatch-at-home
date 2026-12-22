// Item 9: the picker at 14 and 15 energy. At 14 it says why on screen (a title is not seen on touch) and
// keeps a free-practice route on every page; at 15 the line and the route's special case go; Back works from
// Today's boards and from the Crate Push levels. No balance change: the threshold is still 15.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const ctx = { REFUSALS: {}, GAMES: [{ key: "left_right", label: "L" }, { key: "dig", label: "D" }], PICK_SHORT: "pick a game!",
  calm: () => true };
ctx.document = { createElement: () => makeEl() };
vm.runInNewContext(`${read("src/card/hop-engine.js")}\nclass HatchPetCardCare {}\n${read("src/card/card-games.js")}\n` +
  `${read("src/card/card-board.js")}\n${read("src/card/card-crate.js")}\n` +
  "this.Crate = HatchPetCardCrate; this.CRATE = CRATE_COPY;", ctx);

function makeEl() {
  const attrs = {};
  const el = { attrs, dataset: {}, listeners: {}, textContent: "", style: {}, removed: false,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null),
    removeAttribute: (k) => { delete attrs[k]; }, hasAttribute: (k) => k in attrs,
    addEventListener(type, fn) { el.listeners[type] = fn; }, focus() { el.focused = true; },
    remove() { el.removed = true; } };
  return el;
}

// A picker with the three paid game buttons, a practice button, the row, and a note slot.
const picker = (energy) => {
  const paid = [makeEl(), makeEl(), makeEl()];
  const practice = makeEl();
  const row = makeEl();
  const kids = [];
  const box = makeEl();
  box.dataset.pickerPage = "games";
  box.querySelectorAll = (sel) => (sel.includes(":not([data-crate=practice])") ? paid : [...paid, practice]);
  box.querySelector = (sel) => {
    if (sel === ".ghop") return row;
    if (sel === ".picker-note.energy") return kids.find((k) => !k.removed) || null;
    return null;
  };
  box.append = (n) => { kids.push(n); };
  const card = new ctx.Crate();
  card._state = () => ({ state: String(energy.v) });
  card._activityAvailability = () => {};
  const s = { gameBox: box, game: { picking: true } };
  return { card, s, paid, practice, row, box, kids };
};

test("14: the reason is on screen, paid buttons are off, practice and its route stay on", () => {
  const e = { v: 14 };
  const t = picker(e);
  assert.strictEqual(t.card._pickerAvailability(t.s), true);
  const note = t.kids[0];
  assert.strictEqual(note?.textContent, "Games need 15 energy.");
  assert.strictEqual(note.attrs.role, "status");
  assert.strictEqual(note.className, "picker-note energy");
  assert.ok(t.box.hasAttribute("data-low-energy"));
  assert.ok(t.paid.every((b) => b.disabled === true && b.title === "needs 15 energy"));
  assert.strictEqual(t.practice.disabled, undefined);
  assert.strictEqual(t.row.textContent, "Free practice", "beside the dashed games");
  t.box.dataset.pickerPage = "home";
  t.card._pickerAvailability(t.s);
  assert.strictEqual(t.row.textContent, "Practice boards");
  delete t.box.dataset.pickerPage;
  t.card._pickerAvailability(t.s);
  assert.strictEqual(t.row.textContent, "low energy · practice");
  assert.match(t.row.attrs["aria-label"], /free Crate Push practice/);
});

test("14.9 is still under the threshold", () => {
  const t = picker({ v: 14.9 });
  assert.strictEqual(t.card._pickerAvailability(t.s), true);
  assert.strictEqual(t.kids[0].textContent, "Games need 15 energy.");
});

test("15: the line and the low-energy mark go, the buttons come back, and a second pass adds nothing", () => {
  const e = { v: 14 };
  const t = picker(e);
  t.card._pickerAvailability(t.s);
  t.card._pickerAvailability(t.s);
  assert.strictEqual(t.kids.length, 1, "one line, not one per refresh");
  e.v = 15;
  assert.strictEqual(t.card._pickerAvailability(t.s), false);
  assert.ok(t.kids[0].removed);
  assert.ok(!t.box.hasAttribute("data-low-energy"));
  assert.ok(t.paid.every((b) => b.disabled === false && b.title === ""));
  e.v = 14;
  t.card._pickerAvailability(t.s); // and back under: the line returns
  assert.strictEqual(t.kids.filter((k) => !k.removed).length, 1);
});

test("the line is only for an open picker", () => {
  const t = picker({ v: 3 });
  t.s.game = null;
  t.card._pickerAvailability(t.s);
  assert.strictEqual(t.kids.length, 0);
});

test("Today's boards and the levels have a Back, and the level prompt follows energy", () => {
  const e = { v: 14 };
  const t = picker(e);
  const pick = makeEl();
  const back = makeEl();
  pick.querySelector = (sel) => (sel === "[data-picker-back]" ? back : makeEl());
  pick.querySelectorAll = () => [];
  const box = t.box;
  const prev = box.querySelector;
  box.querySelector = (sel) => (sel === ".gpick" ? pick : prev(sel));
  t.s.ids = {};
  t.card._tapped = () => {};
  t.card._pickerSay = (s, g, line) => { g.said = line; };
  t.card._crateLevels(t.s);
  assert.match(pick.innerHTML, /data-picker-back="boards"/);
  assert.strictEqual(t.s.game.said, "needs 15 energy. practice is free");
  e.v = 15;
  assert.strictEqual(t.card._boardsPrompt(t.s), ctx.CRATE.pick, "at 15 the level line is the pay line");
  t.s.game.levels = false;
  assert.strictEqual(t.card._boardsPrompt(t.s), ctx.CRATE.pickBoard);
  e.v = 14;
  assert.strictEqual(t.card._boardsPrompt(t.s), "try free crate practice");
  // the levels' Back goes to Today's boards; the boards' Back goes to the games
  let went = null;
  t.card._boardsChoose = () => { went = "boards"; };
  back.listeners.click();
  assert.strictEqual(went, "boards");
});

test("Back from the boards rebuilds the picker and puts the focus on the row that opened them", () => {
  const t = picker({ v: 14 });
  const calls = [];
  Object.assign(t.card, {
    _gameOfDay: () => "dig", _followGame: () => null, _gameView: () => calls.push("view"), _pickerSay: () => calls.push("say"),
    _pickerBuild: (s, games) => calls.push(`build ${games.map((g) => g.key).join()}`),
  });
  const list = makeEl();
  list.querySelector = () => null;
  const prev = t.box.querySelector;
  t.box.querySelector = (sel) => (sel === ".gpick" ? list : prev(sel));
  t.s.game = { picking: true, boards: true, levels: true };
  t.card._pickerHome(t.s);
  assert.deepStrictEqual(calls.slice(0, 2), ["build dig,left_right", "view"], "the game of the day leads, as when the picker opened");
  assert.strictEqual(t.s.game.boards, false);
  assert.strictEqual(t.s.game.levels, false);
  assert.ok(t.row.focused);
  assert.ok(t.kids.length === 1, "and the low-energy line is back");
  t.card._pickerHome({ ...t.s, game: { picking: true, crateLoading: true } });
  assert.strictEqual(calls.filter((c) => c.startsWith("build")).length, 1, "not while a board loads");
});

test("the threshold is still 15", () => {
  const card = new ctx.Crate();
  for (const [v, tired] of [[14, true], [14.99, true], [15, false], [16, false]]) {
    card._state = () => ({ state: String(v) });
    assert.strictEqual(card._tooTired({}), tired);
  }
});

test("live 14 and 15: focus leaves a control that went away for one that works", () => {
  const e = { v: 15 };
  const t = picker(e);
  t.box.dataset.pickerPage = "games";
  const back = makeEl();
  const hs = { activeElement: null };
  t.card.shadowRoot = hs;
  t.box.contains = (n) => n !== null && n !== undefined;
  const prev = t.box.querySelector;
  t.box.querySelector = (sel) => (sel === '[data-picker-nav="games"]' ? back
    : sel === ".gpick [data-game]:not(:disabled)" ? (t.paid[0].disabled ? null : t.paid[0]) : prev(sel));
  const focus = (n) => { hs.activeElement = n; };
  for (const n of [...t.paid, t.row, back]) n.focus = () => focus(n);
  // a paid game has the focus and energy drops to 14: the practice row takes it
  focus(t.paid[1]);
  e.v = 14;
  t.card._pickerAvailability(t.s);
  assert.strictEqual(hs.activeElement, t.row);
  // the practice row has the focus and energy comes back to 15 on the games page: the first working game
  e.v = 15;
  t.card._pickerAvailability(t.s);
  assert.strictEqual(hs.activeElement, t.paid[0]);
  // a different focus (Back) stays where it was
  focus(back);
  e.v = 14;
  t.card._pickerAvailability(t.s);
  assert.strictEqual(hs.activeElement, back);
  e.v = 15;
  t.card._pickerAvailability(t.s);
  assert.strictEqual(hs.activeElement, back);
});
