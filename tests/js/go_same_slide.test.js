// Review fix 2026-12-19, slice B 3: `_go` to the slide already on show (a sideways swipe on a one-pet card,
// which wraps back to 0, or a tap on the current dot) is not leaving it: the care scene, the shell picker, a
// game and a link visit stay. It still counts as the player's move (the opening pet's late move is off).
// On the timer_trace.js sandbox. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const WATCH = ["_sceneEnd", "_closePicker", "_linkEnd", "_quitGame", "_modeExit", "_stopTyping", "_renderShelf"];

function onShow(w) {
  w.card._quitGame = (...args) => w.calls.push({ t: w.now, name: "_quitGame", args }); // async: not stubbed by the sandbox
  Object.assign(w.slide, { scene: { kind: "feed" }, picker: true, game: { kind: "higher_lower" } });
  return w.slide;
}

test("a swipe on a one-pet card stays on the pet and cuts nothing", () => {
  const w = world({ methods: ["_go"], watch: WATCH, fields: { _index: 0 }, screen: true });
  onShow(w);
  w.card._go(1); // wraps to 0
  w.card._go(-1);
  assert.deepStrictEqual(w.calls.filter((c) => WATCH.includes(c.name)).map((c) => c.name), []);
  assert.strictEqual(w.card._index, 0);
  assert.strictEqual(w.card._userMoved, true);
});

test("a tap on the current dot cuts nothing; a move to the other pet still does", () => {
  const w = world({ methods: ["_go"], watch: WATCH, fields: { _index: 0 }, screen: true });
  const s = onShow(w);
  const other = { el: {}, ids: { device: "dev2" } };
  w.card._slides = [s, other];
  w.card._go(0);
  assert.deepStrictEqual(w.calls.filter((c) => WATCH.includes(c.name)).map((c) => c.name), []);
  assert.strictEqual(w.card._userMoved, true);
  w.card._go(1);
  const names = w.calls.map((c) => c.name);
  for (const n of ["_quitGame", "_sceneEnd", "_closePicker", "_linkEnd"]) assert.ok(names.includes(n), n);
  assert.strictEqual(w.card._index, 1);
});
