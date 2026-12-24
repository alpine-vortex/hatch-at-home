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

// ---- UX second pass 2026-12-23, V5: the pet's "what is it?" stays up as long as the step does ----

const question = (w) => ({ text: "what is it?", ask: true, cls: "kept", ms: 60000, shownAt: w.base + w.now });
const writes = (w) => w.calls.filter((c) => c.name === "_write").map((c) => c.args.slice(1));

// The box with the real _askTextLine, and the question on show as _sayLine leaves it.
function asked() {
  const w = world({ methods: ["_askText", "_askTextLine"], globals, screen: true });
  const { card, slide: s } = w;
  s.ids = { "sensor.life_stage": "sensor.stage" };
  s.sayEntry = question(w);
  s.sayUntil = w.base + 60000;
  const step = s.textStep = { entity: "sensor.stage", kind: "big_day", day: "2026-06-20", sent: false };
  return { w, card, s, step };
}

test("the question's time is the step's: the tags and each letter renew it", () => {
  const { w, card, s, step } = asked();
  w.run(40000); // forty seconds on the tags
  card._askText(s, step);
  assert.strictEqual(s.sayUntil, step.until, "the field opens with a whole minute of its question");
  const input = s.screen.children.at(-1).children.find((k) => k.name.startsWith("input"));
  w.run(50000);
  input.dispatch("input");
  assert.strictEqual(s.sayUntil, w.base + w.now + 61000);
  assert.deepStrictEqual(writes(w), [], "it was never taken down, so it is not written again");
});

test("once another line is done, the question is said again for what is left of the step", () => {
  const { w, card, s, step } = asked();
  card._askText(s, step);
  s.sayEntry = null; // a care line took the bubble
  s.sayUntil = w.base + w.now + 3500;
  card._askTextLine(s);
  assert.deepStrictEqual(writes(w), [], "not over a line on show");
  w.run(4000);
  s.sayUntil = 0; // the tick, once the line's time is up
  card._askTextLine(s);
  assert.deepStrictEqual(writes(w), [["what is it?", step.until - (w.base + w.now), "kept"]]);
  assert.strictEqual(s.sayEntry.text, "what is it?");
  assert.strictEqual(s.sayEntry.ask, true);
});

test("no question is written before the box is up, after the step is sent, or while it waits in the queue", () => {
  const { w, card, s, step } = asked();
  s.sayEntry = null;
  s.sayUntil = 0;
  card._askTextLine(s); // the question is still on its way: no box yet
  card._askText(s, step);
  w.calls.length = 0;
  s.sayEntry = null;
  s.sayUntil = 0;
  s.queue = [{ text: "what is it?", ask: true }]; // cut off by a press: _sayLine says it again
  card._askTextLine(s);
  s.queue = [];
  step.sent = true;
  card._askTextLine(s);
  assert.deepStrictEqual(writes(w), []);
});

test("the tick keeps the question up for a step it does not end", () => {
  const src = require("./card-source");
  const tick = src.slice(src.indexOf("\n  _tick("), src.indexOf("\n  _tick(") + 6000);
  assert.match(tick, /this\._askTextEnd\(s\);\n\s*\} else if \(s\.textStep\) \{\n\s*this\._askTextLine\(s\);/);
});

// ---- V6: the question goes with its field, and a send that hangs is said to be lost ----

test("the end takes its own question down, and leaves another line alone", () => {
  for (const [entry, want] of [[true, [["", 0]]], [false, []]]) {
    const t = ending([{ until: "2026-06-20" }]);
    t.s.sayEntry = entry ? question(t.w) : null;
    t.s.sayUntil = t.w.base + 30000;
    t.w.card._askTextEnd(t.s);
    assert.deepStrictEqual(writes(t.w), want, entry ? "its question" : "another line");
  }
});

test("words the server never answers are said to be lost at 10 s, with no second send", async () => {
  const t = ending([]);
  t.w.card._sendFollow = () => { t.hung = (t.hung || 0) + 1; return new Promise(() => {}); };
  t.w.card._askTextEnd(t.s, "my exam", true);
  t.w.run(9990);
  await flush();
  assert.deepStrictEqual(t.lines(), []);
  t.w.run(20);
  await flush();
  assert.deepStrictEqual(t.lines(), ["hm, that one slipped away ♪"]);
  t.w.run(30000);
  await flush();
  assert.strictEqual(t.hung, 1);
  assert.deepStrictEqual(t.lines(), ["hm, that one slipped away ♪"], "said once");
  assert.deepStrictEqual(t.kept, []);
});

test("a bare yes the server never answers stays quiet", async () => {
  const t = ending([]);
  t.w.card._sendFollow = () => new Promise(() => {});
  t.w.card._askTextEnd(t.s, null, true);
  t.w.run(15000);
  await flush();
  assert.deepStrictEqual(t.lines(), []);
});

test("an answered send leaves no deadline behind", async () => {
  const t = ending([{ until: "2026-06-20" }]);
  t.w.card._askTextEnd(t.s, "my exam", true);
  assert.strictEqual(t.w.pendingTimers(), 1);
  await flush();
  assert.strictEqual(t.w.pendingTimers(), 0);
});

test("a game or an activity taking the screen ends the typed step with its box", () => {
  const w = world({ methods: ["_clearAsk"], globals, screen: true });
  const { card, slide: s } = w;
  s.textStep = { entity: "sensor.stage", sent: false };
  card._clearAsk(s);
  assert.strictEqual(w.calls.filter((c) => c.name === "_askTextEnd").length, 1);
  s.textStep = null;
  card._clearAsk(s);
  assert.strictEqual(w.calls.filter((c) => c.name === "_askTextEnd").length, 1, "no step: nothing to end");
});
