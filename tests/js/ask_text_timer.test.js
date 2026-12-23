// UX audit 2026-12-23, U7: the typed "what is it?" box closed 60 s after it opened, also mid-word, and
// dropped the words; and words that failed to send were lost without a line. Now each letter and each tag
// starts the 60 s again, and a failed send is tried once more, then said.
// On the timer_trace.js sandbox.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const flush = () => new Promise((done) => setImmediate(done));
const globals = { ASK_MS: 60000, ANSWER_RETRY_MS: 3000, FOLLOW_TEXT_MAX: 60, BIG_DAY: { what: "what is it?", kept: "I'll remember" },
  KEPT: "kept", MINE: "mine", cleanTyped: (v) => String(v || "").trim() || null, covers: () => false };

// The box opened by the card's own _askText; `input` is its field, `ends` the _askTextEnd calls.
function box() {
  const w = world({ methods: ["_askText"], globals, screen: true });
  const { card, slide: s } = w;
  s.ids = { "sensor.life_stage": "sensor.stage" };
  const step = s.textStep = { entity: "sensor.stage", kind: "big_day", day: "2026-06-20", sent: false };
  card._askText(s, step);
  const input = s.screen.children.at(-1).children.find((k) => k.name.startsWith("input"));
  const ends = () => w.calls.filter((c) => c.name === "_askTextEnd");
  return { w, s, step, input, ends };
}

test("left alone, the box closes at 60 s", () => {
  const { w, ends } = box();
  w.run(59990);
  assert.strictEqual(ends().length, 0);
  w.run(20);
  assert.strictEqual(ends().length, 1);
  assert.strictEqual(ends()[0].args.length, 1, "no words: the time ran out");
});

test("typing at 50 s keeps the box for 60 s more", () => {
  const { w, step, input, ends } = box();
  w.run(50000);
  input.dispatch("input");
  assert.strictEqual(step.until, w.base + w.now + 61000, "what the tick reads moves with it");
  w.run(59990);
  assert.strictEqual(ends().length, 0, "still open at 110 s");
  w.run(20);
  assert.strictEqual(ends().length, 1);
});

test("a step that was sent or replaced is not kept open", () => {
  const { w, s, step, ends } = box();
  step.sent = true;
  step.keep();
  s.textStep = {};
  step.sent = false;
  step.keep();
  w.run(60010);
  assert.strictEqual(ends().length, 1, "only the box's own first timer");
});

// _askTextEnd over a _sendFollow the test gives (it returns a promise, so the sandbox's stub will not do).
function ending(replies) {
  const w = world({ methods: ["_askTextEnd"], globals: { ...globals, followTextKeep: (...a) => kept.push(a) },
    fields: { _hass: { user: { id: "u1" } } } });
  const kept = [];
  const { card, slide: s } = w;
  s.ids = { "sensor.life_stage": "sensor.stage" };
  s.textStep = { entity: "sensor.stage", kind: "big_day", day: "2026-06-20", sent: false };
  let sends = 0;
  card._sendFollow = () => Promise.resolve(replies[sends++]);
  const lines = () => w.calls.filter((c) => c.name === "_line").map((c) => c.args[2]);
  return { w, s, kept, lines, sends: () => sends };
}

test("words that arrive are kept and answered, with one send", async () => {
  const t = ending([{ until: "2026-06-20" }]);
  t.w.card._askTextEnd(t.s, "my exam", true);
  await flush();
  t.w.run(5000);
  await flush();
  assert.strictEqual(t.sends(), 1);
  assert.deepStrictEqual(t.lines(), ["I'll remember"]);
  assert.deepStrictEqual(t.kept, [["u1", "big_day", "my exam", "2026-06-20"]]);
});

test("words that fail to send go once more, and then arrive", async () => {
  const t = ending([false, { until: "2026-06-20" }]);
  t.w.card._askTextEnd(t.s, "my exam", true);
  await flush();
  assert.strictEqual(t.sends(), 1);
  t.w.run(3010);
  await flush();
  assert.strictEqual(t.sends(), 2);
  assert.deepStrictEqual(t.lines(), ["I'll remember"]);
});

test("words lost twice are said to be lost", async () => {
  const t = ending([false, false]);
  t.w.card._askTextEnd(t.s, "my exam", true);
  await flush();
  t.w.run(3010);
  await flush();
  assert.strictEqual(t.sends(), 2);
  assert.deepStrictEqual(t.lines(), ["hm, that one slipped away ♪"]);
  assert.deepStrictEqual(t.kept, []);
});

test("a yes with no words is sent once and stays quiet, as before", async () => {
  const t = ending([false]);
  t.w.card._askTextEnd(t.s, null, true);
  await flush();
  t.w.run(5000);
  await flush();
  assert.strictEqual(t.sends(), 1);
  assert.deepStrictEqual(t.lines(), []);
});
