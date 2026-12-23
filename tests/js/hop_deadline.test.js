// Review 2026-12-19, slice C, lead 3: Hop's server calls have Crate's deadline. A `hop` call the server never
// answers used to leave `settling` (or `hopLoading`) on for good: the board's idle exit waited for it forever
// (shell-modes.js idleHold) and the player never saw a line; a board fetch from the picker ignored every later
// press of the row. Now the call gives up after 10 s, as a thrown call: the failed line, the exit free again.
// On the timer_trace.js sandbox.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");
const src = require("./card-source");

const never = () => new Promise(() => {});
// The two seams are async methods, which the sandbox does not stub: each test gives its own.
const flush = () => new Promise((done) => setImmediate(done));
const methods = ["_hopSend", "_hopOpen", ...(src.includes("\n  async _boardRequest(") ? ["_boardRequest"] : [])];
const globals = { HATCH_HOP: { encode: () => "ab" }, HOP_COPY: { failed: "it got lost" }, REFUSALS: {} };

test("a settle the server never answers lets go after 10 s, as a thrown call", async () => {
  const w = world({ methods, globals, fields: { _hopSettle: never } });
  const { card, slide: s } = w;
  s.ids = { "sensor.mood": "sensor.mood" };
  const g = s.game = { kind: "hop", id: "b1", moves: [1, 2], done: true };
  card._hopSend(s);
  await flush();
  assert.strictEqual(g.settling, true, "held while the call is out");
  w.run(9990);
  await flush();
  assert.strictEqual(g.settling, true, "not before the deadline");
  w.run(20);
  await flush();
  assert.strictEqual(g.settling, false, "the idle exit is free again");
  const settled = w.calls.find((c) => c.name === "_hopSettled");
  assert.ok(settled, "the reply is handled");
  assert.strictEqual(settled.args[1], g);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(settled.args[3])), { result: "thrown" });
  assert.strictEqual(w.director.pending(s), 0, "the deadline is gone");
});

test("an answered settle leaves no deadline behind", async () => {
  const reply = { result: "ok" };
  const w = world({ methods, globals, fields: { _hopSettle: async () => reply } });
  const { card, slide: s } = w;
  s.ids = { "sensor.mood": "sensor.mood" };
  s.game = { kind: "hop", id: "b1", moves: [1], done: true };
  card._hopSend(s);
  await flush();
  assert.strictEqual(w.calls.find((c) => c.name === "_hopSettled").args[3], reply);
  assert.strictEqual(w.director.pending(s), 0);
});

test("a board fetch the server never answers ends the picker after 10 s with the failed line", async () => {
  const w = world({ methods, globals, fields: { _hopFetch: never } });
  const { card, slide: s } = w;
  s.ids = { "sensor.mood": "sensor.mood" };
  const picking = s.game = { picking: true };
  card._hopOpen(s);
  await flush();
  assert.strictEqual(picking.hopLoading, true);
  w.run(10010);
  await flush();
  const ended = w.calls.find((c) => c.name === "_endGame");
  assert.ok(ended, "the picker ends");
  assert.strictEqual(ended.args[1], "it got lost");
  assert.strictEqual(w.director.pending(s), 0);
});

// ---- UX audit 2026-12-23, U11 and U21 ----

test("while the board is fetched the picker says it is opening", async () => {
  const w = world({ methods, globals: { ...globals, HOP_COPY: { failed: "it got lost", opening: "opening…" } }, fields: { _hopFetch: never } });
  const { card, slide: s } = w;
  s.ids = { "sensor.mood": "sensor.mood" };
  const picking = s.game = { picking: true };
  card._hopOpen(s);
  await flush();
  const said = w.calls.filter((c) => c.name === "_pickerSay");
  assert.strictEqual(said.length, 1);
  assert.strictEqual(said[0].args[1], picking);
  assert.strictEqual(said[0].args[2], "opening…");
});

test("a reply the rules cannot play, or a refusal with no line, ends the picker with the failed line", async () => {
  for (const reply of [{ result: "ok", id: 5 }, { result: "who_knows" }]) {
    const w = world({ methods, globals: { ...globals, HATCH_HOP: { valid: () => false }, HOP_WARNED: new Set(), console: { warn() {} } },
      fields: { _hopFetch: async () => reply } });
    const { card, slide: s } = w;
    s.ids = { "sensor.mood": "sensor.mood" };
    s.game = { picking: true };
    await card._hopOpen(s);
    const end = w.calls.find((c) => c.name === "_endGame");
    assert.ok(end, "the picker ends");
    assert.strictEqual(end.args[1], "it got lost", JSON.stringify(reply));
  }
});

// _hopSettled over an outcome the test gives: an unsettled list with a warning, as a thrown or refused settle.
function settled(result) {
  const w = world({ methods: ["_hopSettled"], globals: { HOP_RESEND_MS: 4000, HOP_WARNED: new Set(), BOARD_FIND: {}, REFUSALS: {},
    HOP_COPY: { unsaved: "couldn't save the win", failed: "the stock line" }, console: { warn() {} },
    hopSettleOutcome: () => ({ clear: false, settled: false, refusal: null, reload: false, tidy: false, warn: { code: result } }) } });
  const { card, slide: s } = w;
  const g = s.game = { kind: "hop", id: "b1", key: "k", day: "2026-06-15", moves: [1, 2], done: true };
  w.sends = [];
  card._hopSend = (slide) => { w.sends.push(w.now); };
  card._hopSettled(s, g, "ab", { result });
  return { w, s, g };
}

test("a win the server did not take says how to retry, and its moves are kept", () => {
  const { w, g } = settled("thrown");
  assert.strictEqual(g.prompt, "couldn't save the win");
  assert.strictEqual(g.settled, false);
  assert.ok(!w.calls.some((c) => c.name === "_hopStore"), "the parked list is not dropped");
  assert.strictEqual(w.calls.find((c) => c.name === "_write").args[1], "couldn't save the win");
});

test("a thrown settle goes once more by itself after 4 s, and only once", () => {
  const { w, s, g } = settled("thrown");
  w.run(3990);
  assert.deepStrictEqual(w.sends, []);
  w.run(20);
  assert.deepStrictEqual(w.sends, [4000]);
  w.card._hopSettled(s, g, "ab", { result: "thrown" }); // the second try threw too
  w.run(10000);
  assert.deepStrictEqual(w.sends, [4000], "no loop");
});

test("a list the server refused is not sent again by itself, and a board that was left is not either", () => {
  const refused = settled("illegal");
  refused.w.run(10000);
  assert.deepStrictEqual(refused.w.sends, []);
  assert.strictEqual(refused.g.prompt, "the stock line", "opening the board again would not help: no retry line");
  const left = settled("thrown");
  left.s.game = null; // quit
  left.w.run(10000);
  assert.deepStrictEqual(left.w.sends, []);
});
