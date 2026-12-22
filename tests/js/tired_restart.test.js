// Review fix 2026-12-19, slice B 2: the server lost a guess game (F13: a restart, the idle drop) while the
// pet's energy is under 15. The card's restart (`_pickGame` on the live, busy game) is refused by the tired
// check, so the game ends with the tired line: before, it stayed busy, every guess was blocked and the
// shell's idle exit was held ("thinking…" for good). From the picker the refusal is unchanged (the picker
// stays, "need 15 energy"). On the timer_trace.js sandbox. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const REFUSALS = { too_tired: "too tired to play" };
const spec = () => ({
  methods: ["_pickGame"], watch: ["_endGame", "_write"], returns: { _tooTired: true, _lines: { text: REFUSALS.too_tired } },
  globals: { REFUSALS, localStorage: { setItem() {} } },
});

test("a tired pet's lost game ends with the tired line, not stuck busy", async () => {
  const w = world(spec());
  w.slide.game = { kind: "higher_lower", round: 2, wins: 1, busy: true };
  await w.card._pickGame(w.slide, "higher_lower");
  const end = w.calls.filter((c) => c.name === "_endGame");
  assert.strictEqual(end.length, 1);
  assert.strictEqual(end[0].args[0], w.slide);
  assert.strictEqual(end[0].args[1], REFUSALS.too_tired);
  const voiced = w.calls.find((c) => c.name === "_lines");
  assert.deepStrictEqual(voiced.args.slice(1, 3), ["REFUSALS.too_tired", REFUSALS.too_tired], "in the pet's voice (a baby's own line)");
});

test("from the picker, too tired keeps the picker open", async () => {
  const w = world(spec());
  w.slide.game = { picking: true, prompt: "what shall we play?" };
  await w.card._pickGame(w.slide, "higher_lower");
  assert.ok(!w.calls.some((c) => c.name === "_endGame"));
  assert.ok(w.calls.some((c) => c.name === "_write" && c.args[1] === "games need 15 energy. practice is free!"));
  assert.strictEqual(w.slide.game.picking, true);
});
