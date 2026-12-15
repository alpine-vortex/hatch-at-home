// Arrive mid-something (daily-variety slice 2): the first look of a slot opens with the pet already
// doing one thing. The pure parts (daySlot, openingOptions, openingPick, the last opening's record)
// and _openingTick's gate over the fake clock. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const { world } = require("./timer_trace");

const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const pure = [
  grab(/\nconst turnNow = [^\n]*\n/),
  grab(/\nconst dayOrdinal = [^\n]*\n/),
  grab(/\nconst turnHash = [\s\S]*?\n\};\n/),
  grab(/\nconst turnOrder = [\s\S]*?\n\};\n/),
  grab(/\nfunction turnPick\([\s\S]*?\n\}\n/),
  grab(/\nfunction daySlot\([\s\S]*?\n\}\n/),
  grab(/\nconst OPENINGS = [^\n]*\n/),
  grab(/\nconst OPENINGS_CALM = [^\n]*\n/),
  grab(/\nfunction openingOptions\([\s\S]*?\n\}\n/),
  grab(/\nfunction openingPick\([\s\S]*?\n\}\n/),
  grab(/\nconst OPENING_PREFIX = [^\n]*\n/),
  grab(/\nfunction openingLast\([\s\S]*?\n\}\n/),
  grab(/\nfunction openingTold\([\s\S]*?\n\}\n/),
].join("");

function storage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}
const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
function load(localStorage = storage()) {
  const ctx = { localStorage, Date, Math, JSON, Map, Set, Array, Object, Number, globalThis: {} };
  vm.runInNewContext(`${pure}\nObject.assign(this, { daySlot, openingOptions, openingPick, openingLast, openingTold, OPENINGS });`, ctx);
  return ctx;
}
const at = (day, hour = 8) => new Date(2027, 0, 1 + day, hour, 30);

test("daySlot: morning until 12:00, afternoon 12-17, evening from 17:00", () => {
  const { daySlot } = load();
  const h = (hh, mm) => daySlot(new Date(2027, 0, 11, hh, mm));
  assert.deepStrictEqual([h(0, 5), h(11, 59), h(12, 0), h(16, 59), h(17, 0), h(23, 59)],
    ["morning", "morning", "afternoon", "afternoon", "evening", "evening"]);
});

test("openingOptions: the facts that apply, in the fixed order; the stretch is the morning's, the sit-and-watch the evening's", () => {
  const { openingOptions, OPENINGS } = load();
  const all = { glass: 1, furnish: 1, basket: 1, costume: 1, flair: 1, type: 1, habit: 1, pose: 1, yawn: 1 };
  assert.deepStrictEqual([...openingOptions({ slot: "morning", ...all })], [...OPENINGS.filter((id) => id !== "dusk")]);
  assert.deepStrictEqual([...openingOptions({ slot: "evening", ...all })], [...OPENINGS.filter((id) => id !== "stretch")]);
  assert.deepStrictEqual([...openingOptions({ slot: "afternoon", ...all })], [...OPENINGS.filter((id) => id !== "stretch" && id !== "dusk")]);
  assert.deepStrictEqual([...openingOptions({ slot: "afternoon" })], [], "nothing applies: no opening");
  assert.deepStrictEqual([...openingOptions(null)], []);
  // The probe's bird (a mellow early bird, a performer with a signature pose): its type adds only a mumble.
  assert.deepStrictEqual([...openingOptions({ slot: "morning", flair: true, habit: true, pose: true, yawn: true })],
    ["flair", "habit", "pose", "stretch"]);
});

test("openingOptions under calm: only the still forms (a held pose, flair, the hat, the furnishing's reduced act)", () => {
  const { openingOptions } = load();
  const all = { calm: true, glass: 1, furnish: 1, basket: 1, costume: 1, flair: 1, type: 1, habit: 1, pose: 1, yawn: 1 };
  assert.deepStrictEqual([...openingOptions({ slot: "morning", ...all })], ["furnish", "costume", "flair", "pose", "stretch"]);
  assert.deepStrictEqual([...openingOptions({ slot: "evening", ...all })], ["furnish", "costume", "flair", "pose", "dusk"]);
  assert.deepStrictEqual([...openingOptions({ slot: "morning", calm: true })], [], "calm with no yawn frames: no stretch");
  assert.deepStrictEqual([...openingOptions({ slot: "morning" })], [], "no yawn frames: no stretch either way");
});

test("openingPick: a steady list never opens the same two days running, and every option takes its turn", () => {
  const { openingPick } = load();
  for (const list of [["a", "b"], ["flair", "habit", "pose", "stretch"], ["a", "b", "c", "d", "e", "f", "g"]]) {
    let last = null;
    const seen = new Set();
    for (let d = 0; d < 60; d++) {
      const id = openingPick(list, "dev|morning|opening", last, at(d));
      assert.ok(list.includes(id));
      assert.notStrictEqual(id, last, `${list.length}: day ${d} repeats ${id}`);
      seen.add(id);
      last = id;
    }
    assert.strictEqual(seen.size, list.length);
  }
});

test("openingPick: a list that changes day to day (weather, the basket) still never repeats yesterday's", () => {
  const { openingPick } = load();
  let last = null;
  for (let d = 0; d < 120; d++) {
    const list = ["flair", "pose", "stretch"].concat(d % 3 ? ["glass"] : [], d % 5 ? [] : ["basket"]);
    const id = openingPick(list, "dev|morning|opening", last, at(d));
    assert.notStrictEqual(id, last, `day ${d}`);
    last = id;
  }
  assert.strictEqual(openingPick(["pose"], "s", "pose", at(1)), "pose", "the only option opens again");
  assert.strictEqual(openingPick([], "s", null, at(1)), null);
  assert.strictEqual(openingPick(["a", "b"], "s", null, at(3)), openingPick(["a", "b"], "s", null, at(3)), "pure");
});

test("the last opening is kept per device and slot ({t, id}, no text), and in memory without storage", () => {
  const store = storage();
  const { openingLast, openingTold } = load(store);
  assert.strictEqual(openingLast("d1|morning"), null);
  openingTold("d1|morning", "stretch", 100);
  openingTold("d1|evening", "dusk", 100);
  assert.strictEqual(openingLast("d1|morning"), "stretch");
  assert.strictEqual(openingLast("d1|evening"), "dusk");
  assert.deepStrictEqual(JSON.parse(store.getItem("hatch-opening-d1|morning")), { t: 100, id: "stretch" });
  assert.strictEqual(load(store).openingLast("d1|morning"), "stretch", "survives a reload");
  const bare = load(broken);
  assert.strictEqual(bare.openingLast("d1|morning"), null);
  bare.openingTold("d1|morning", "pose", 100);
  assert.strictEqual(bare.openingLast("d1|morning"), "pose");
});

test("the in-memory opening wins over stale readable storage after a write fails", () => {
  const store = storage();
  store.setItem("hatch-opening-d1|morning", JSON.stringify({ t: 99, id: "stretch" }));
  store.setItem = () => { throw new Error("quota"); };
  const { openingLast, openingTold } = load(store);
  openingTold("d1|morning", "pose", 100);
  assert.strictEqual(openingLast("d1|morning"), "pose");
});

// ---- _openingTick: waits for a free body, plays once, spends the slot's key only when it plays ----

function tick({ options = ["pose"] } = {}) {
  const spent = new Set();
  const told = [];
  const w = world({
    methods: ["_openingTick", "_openingPick", "_moving"],
    watch: ["_openingPlay"],
    returns: { _openingPlay: 3000, _openingFacts: {} },
    globals: {
      FLAIR_EVERY_MS: [50000, 70000],
      openingOptions: () => options,
      openingPick: (list) => list[0] ?? null,
      openingLast: () => null,
      openingTold: (key, id) => told.push(`${key} ${id}`),
      oncePerDay: (k) => (spent.has(k) ? false : (spent.add(k), true)),
    },
  });
  const s = w.slide;
  let free = true;
  let question = false;
  w.card._freeBody = () => free;
  w.card._questionOn = () => question;
  w.card._petOneShot = () => false;
  Object.assign(s, { openingDue: "morning", firstMoveAt: w.base + 6000 });
  return { w, s, spent, told, set: (f, q) => { free = f; question = q; } };
}
const plays = (w) => w.calls.filter((c) => c.name === "_openingPlay").map((c) => c.args[1]);

test("_openingTick: plays at once when free, spends the key, and leaves _firstMove nothing", () => {
  const { w, s, spent, told } = tick();
  w.card._openingTick(s);
  assert.deepStrictEqual(plays(w), ["pose"]);
  assert.deepStrictEqual([...spent], ["opening-dev-morning"]);
  assert.deepStrictEqual(told, ["dev|morning pose"]);
  assert.strictEqual(s.firstMoveAt, 0);
  assert.deepStrictEqual({ ...s.opened }, { id: "pose", at: w.base });
  assert.ok(s.openingUntil === w.base + 3000 && s.movingUntil === w.base + 3000);
  w.card._openingTick(s);
  assert.deepStrictEqual(plays(w), ["pose"], "once");
});

test("_openingTick: waits while a question, a scene or a mode holds the screen; given up unspent at the first move's time", () => {
  const { w, s, spent, set } = tick();
  set(true, true); // a question with buttons
  w.card._openingTick(s);
  set(false, false); // a scene, a call, a mode, a game or the status (_freeBody)
  w.run(3000);
  w.card._openingTick(s);
  assert.deepStrictEqual(plays(w), []);
  assert.strictEqual(s.openingDue, "morning", "still waiting");
  w.run(3100);
  set(true, false);
  w.card._openingTick(s);
  assert.deepStrictEqual(plays(w), []);
  assert.strictEqual(s.openingDue, null);
  assert.deepStrictEqual([...spent], [], "the slot's key is left for a later look");
  assert.ok(s.firstMoveAt > 0, "the usual first move comes");
});

test("_openingTick: waits for the power-on screen and for the look's own move at 600 ms", () => {
  const { w, s } = tick();
  s.lookMoveAt = w.base + 600;
  w.card._booting = true;
  w.card._openingTick(s);
  w.card._booting = false;
  w.card._openingTick(s);
  assert.deepStrictEqual(plays(w), []);
  w.run(610);
  w.card._openingTick(s);
  assert.deepStrictEqual(plays(w), ["pose"]);
});

test("_openingTick: nothing applies, so no key is spent and the usual first move keeps its time", () => {
  const { w, s, spent } = tick({ options: [] });
  const due = s.firstMoveAt;
  w.card._openingTick(s);
  assert.deepStrictEqual(plays(w), []);
  assert.deepStrictEqual([...spent], []);
  assert.strictEqual(s.firstMoveAt, due);
});

function stretchOpening() {
  const w = world({
    methods: ["_openingPlay"],
    screen: true,
    returns: { _openingYawn: ["yawn", "yawn"] },
  });
  w.slide.screen.classList.add("show-status");
  const moves = [];
  w.card._animate = (_s, _pet, cls) => moves.push(cls);
  w.card._show = () => {};
  w.card._openingPlay(w.slide, "stretch");
  return { w, moves };
}

test("opening stretch: Status opened before 1.6 s leaves the yawn unstretched", () => {
  const { w, moves } = stretchOpening();
  w.advance(1600);
  assert.deepStrictEqual(moves, []);
  assert.strictEqual(w.slide.stretched, undefined);
});

test("opening stretch: a hidden tab drains the later beat", () => {
  const { w, moves } = stretchOpening();
  assert.strictEqual(w.director.pending(w.slide), 1);
  w.director.hidden("tab");
  assert.strictEqual(w.director.pending(w.slide), 0);
  w.advance(1600);
  assert.deepStrictEqual(moves, []);
  assert.strictEqual(w.slide.stretched, undefined);
});
