// The egg's one hint ("Tap the egg ♪"): once per egg, yielding to the lines that own the bubble,
// retired by a pat, and no motion of its own (card-tick.js _eggHint, _patEgg).
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const src = require("./card-source");

const method = (name) => src.match(new RegExp(`\\n  ${name}\\([^\\n]*\\) \\{[\\s\\S]*?\\n  \\}\\n`))[0];
const konst = (name) => src.match(new RegExp(`\\nconst ${name} = [^\\n]*;[^\\n]*\\n`))[0];

function build({ reduced = false } = {}) {
  const seen = new Set();
  const ctx = {
    calm: () => reduced,
    onceEver: (n) => !seen.has(n) && !!seen.add(n),
    onceSeen: (n) => seen.has(n),
    Date, MINE: 3, PAT_MS: 2500, PAT_COOLDOWN_MS: 1500, EGG_PAT_LINE: "♪",
  };
  vm.runInNewContext(`${konst("EGG_HINT_LINE")}${konst("EGG_HINT_MS")}
    class T {${["_eggHintName", "_eggHintRetire", "_eggHint", "_patEgg"].map(method).join("")}}
    this.T = T; this.EGG_HINT_LINE = EGG_HINT_LINE; this.EGG_HINT_MS = EGG_HINT_MS;`, ctx);
  const card = new ctx.T();
  const written = [], lines = [], animated = [];
  const stage = { attributes: { generation: 1 } };
  Object.assign(card, {
    _state: () => stage,
    _eggMinutes: () => card.minutes,
    _eggOffer: () => card.offer,
    _patOn: () => card.patOn,
    _write: (s, text, ms) => { written.push([text, ms]); s.sayUntil = Date.now() + ms; },
    _tapped() {}, _show() {}, _poseEnd() {}, _chirp() {},
    _animate: (...a) => animated.push(a[2]), _moving() {},
    _line: (_, cls, text) => lines.push(text),
    minutes: 90, offer: null, patOn: true,
  });
  const s = { egg: true, ids: { device: "dev1" }, sayUntil: 0, queue: [], species: {}, pet: {}, pat: {} };
  return { ctx, card, s, written, lines, animated, seen, stage };
}

test("a new egg gets the hint once, held 6 s, for the egg only", () => {
  const { ctx, card, s, written } = build();
  assert.strictEqual(ctx.EGG_HINT_LINE, "Tap the egg ♪");
  card._eggHint(s);
  assert.deepStrictEqual(written, [["Tap the egg ♪", 6000]]);
  s.sayUntil = 0; // the hold ended: _tick writes the countdown back; the hint does not return
  card._eggHint(s);
  assert.strictEqual(written.length, 1);
});

test("a new generation's egg gets its own hint", () => {
  const { card, s, written, stage } = build();
  card._eggHint(s);
  s.sayUntil = 0;
  stage.attributes.generation = 2;
  card._eggHint(s);
  assert.strictEqual(written.length, 2);
});

test("not a hatched pet, and not while the line, the queue, a sleep or a call owns the bubble", () => {
  for (const patch of [{ egg: false }, { sayUntil: Date.now() + 5000 }, { queue: [{}] }, { asleep: true },
    { calling: true }]) {
    const { card, s, written } = build();
    Object.assign(s, patch);
    card._eggHint(s);
    assert.strictEqual(written.length, 0, JSON.stringify(patch));
  }
  const closed = build();
  closed.card.patOn = false; // the status page, a scene, another slide
  closed.card._eggHint(closed.s);
  assert.strictEqual(closed.written.length, 0);
});

test("the cracking stage keeps its own words; a countdown over 6 minutes or none takes the hint", () => {
  const cracking = build();
  cracking.card.minutes = 6;
  cracking.card._eggHint(cracking.s);
  assert.strictEqual(cracking.written.length, 0);
  assert.strictEqual(cracking.seen.size, 0, "not spent while it waits");
  const none = build();
  none.card.minutes = null;
  none.card._eggHint(none.s);
  assert.strictEqual(none.written.length, 1);
});

test("a chosen creature's first look goes first, and the hint waits for it", () => {
  const { card, s, written, seen } = build();
  card.offer = { choice: { name: "Otter" } };
  card._eggHint(s);
  assert.strictEqual(written.length, 0);
  seen.add("eggcoming-dev1-1"); // the first look was said
  card._eggHint(s);
  assert.strictEqual(written.length, 1);
});

test("a pat retires the hint, before or after it shows", () => {
  const { card, s, written, lines, seen } = build();
  card._patEgg(s, { n: 1, quiet: false }, false, Date.now());
  assert.ok(seen.has("egghint-dev1-1"));
  card._eggHint(s);
  assert.strictEqual(written.length, 0);
  assert.deepStrictEqual(lines, ["♪"]);
});

test("under reduced motion the hint is the same text and the pat adds no motion", () => {
  const calm = build({ reduced: true });
  calm.card._eggHint(calm.s);
  assert.strictEqual(calm.written.length, 1);
  calm.card._patEgg(calm.s, { n: 1, quiet: false }, true, Date.now());
  assert.deepStrictEqual(calm.animated, []);
  const lively = build();
  lively.card._patEgg(lively.s, { n: 1, quiet: false }, false, Date.now());
  assert.deepStrictEqual(lively.animated, ["rock"]);
});
