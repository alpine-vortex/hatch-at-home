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
