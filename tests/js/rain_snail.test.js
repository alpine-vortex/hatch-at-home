// Daily-variety 7b: the snail after rain. The card's own _visitorTick, _rainSnailDue, _rainSnail and _rainDay on the
// fake clock (timer_trace), the start a watched stub; then _visitorStart and _visitorGreet with `rain`.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const src = require("./card-source");
const { world } = require("./timer_trace");

const PLAY = vm.runInNewContext(`(${src.match(/\nconst VISITOR_PLAY = (\{[\s\S]*?\n\});/)[1]})`);
const LINES = vm.runInNewContext(src.match(/\nconst RAIN_SNAIL_LINES = (\[[^\n]*\]);/)[1]);
const VISIT_LINES = vm.runInNewContext(src.match(/\nconst VISIT_LINES = (\[[^\n]*\]);/)[1]);
const ONCE = src.match(/\nfunction oncePerDay\([\s\S]*?\n\}\n/)[0];
const WOODS = { visitors: [{ id: "chickadee", name: "chickadee", hours: "day" }, { id: "snail", name: "garden snail", hours: "day" }] };
const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
const HOUR = 3600000;

// A pet in `worldKey` with the window {from, until} given in ms from the clock's start (null: none sent).
const make = ({ ls = store(), window = [0, 2 * HOUR], dark = false, due = null, worldKey = "pond" } = {}) => {
  let w;
  const once = vm.runInNewContext(`${ONCE}; oncePerDay`, { localStorage: ls, Set });
  w = world({
    methods: ["_visitorTick", "_rainSnailDue", "_rainSnail", "_rainDay", "_playScheduledVisit", "_visitHandled"],
    consts: ["VISIT_CHECK_MS"],
    watch: ["_visitorStart"],
    returns: { _visitorFree: true, _screenDark: dark, _visitorDue: due, _visitorLate: null, _visitorGuest: null,
      _partyGuestTick: false, _visitDay: new Date(2026, 11, 5) },
    globals: {
      localStorage: ls, oncePerDay: once, VISITOR_PLAY: PLAY,
      visitorList: (x) => (x?.visitors || []).filter((v) => PLAY[v.id]).map((v) => ({ ...PLAY[v.id], ...v })),
      serverNow: () => w.base + w.now,
    },
    fields: { _worlds: { woodland: WOODS } },
  });
  const s = w.slide;
  s.worldKey = worldKey;
  s.house = { visit: null };
  if (window) s.house.after_rain = { day: "2026-12-05", from: (w.base + window[0]) / 1000, until: (w.base + window[1]) / 1000 };
  w.tick = () => {
    s.nextVisitCheck = 0;
    w.card._visitorTick(s, false);
  };
  w.starts = () => w.calls.filter((c) => c.name === "_visitorStart");
  return w;
};

test("a live window: the snail comes once, woodland's art in any world, never counted", () => {
  const w = make();
  w.tick();
  const [start] = w.starts();
  assert.ok(start, "it came");
  assert.strictEqual(start.args[1].id, "snail");
  assert.strictEqual(start.args[1].name, "garden snail", "woodland's roster name");
  assert.strictEqual(start.args[1].walk, true, "on the floor, as VISITOR_PLAY.snail");
  assert.strictEqual(start.args[1].in, PLAY.snail.in, "slow");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(start.args[2])), { world: "woodland", count: false, rain: true });
  w.run(30 * 60000);
  w.tick();
  assert.strictEqual(w.starts().length, 1, "once a day on this screen");
});

test("the same day's second look (a reload, same storage): no snail", () => {
  const ls = store();
  make({ ls }).tick();
  const again = make({ ls });
  again.tick();
  assert.strictEqual(again.starts().length, 0);
  assert.ok([...ls.m.keys()].some((k) => k.startsWith("hatch-visit-rain-")), "its own day flag, pruned with the day keys");
});

test("before or after the window, or none sent (an older server): no snail, the day's flag unused", () => {
  for (const window of [[HOUR, 3 * HOUR], [-3 * HOUR, -1], null]) {
    const ls = store();
    const w = make({ ls, window });
    w.tick();
    assert.strictEqual(w.starts().length, 0, JSON.stringify(window));
    assert.strictEqual(ls.m.size, 0, JSON.stringify(window));
  }
  // Expired while the page stayed open: the server's view hasn't dropped it yet.
  const w = make({ window: [-2 * HOUR, 60000] });
  w.run(60000);
  w.tick();
  assert.strictEqual(w.starts().length, 0, "past until");
});

test("never on a dark screen, over the season's visitor, or on a look the day's visitor came", () => {
  const dark = make({ dark: true });
  dark.tick();
  assert.strictEqual(dark.starts().length, 0, "a night or dim screen");
  const season = make();
  season.slide.seasonVisit = {};
  season.tick();
  assert.strictEqual(season.starts().length, 0, "the season's visitor on");
  const visited = make();
  visited.slide.lookVisit = "visit";
  visited.tick();
  assert.strictEqual(visited.starts().length, 0, "the day's visitor came on this look");
  const ls = store();
  const due = make({ ls, due: { id: "heron", name: "heron", hours: "day" } });
  due.tick();
  assert.deepStrictEqual(due.starts().map((c) => c.args[1].id), ["heron"], "the day's visitor first");
  assert.ok(![...ls.m.keys()].some((k) => k.startsWith("hatch-visit-rain-")), "the snail's day left for a later look");

  const spentLs = store();
  spentLs.setItem("hatch-visit-dev-Sat Dec 05 2026", "1");
  const spent = make({ ls: spentLs, due: { id: "heron", name: "heron", hours: "day" } });
  spent.tick();
  assert.deepStrictEqual(spent.starts().map((c) => c.args[1].id), ["snail"], "a spent visitor yields this look to the rain snail");
});

test("a free screen is the visitor's: not free, no snail", () => {
  const w = make();
  w.card._visitorFree = () => false;
  w.tick();
  assert.strictEqual(w.starts().length, 0);
});

// _visitorStart with `rain`, over the visitors trace's tiny DOM.
const started = (opts) => {
  const ls = store();
  const w = world({
    methods: ["_visitorStart", "_visitorEnd"],
    consts: ["PAIR_BEHIND_MS", "VISIT_IN_MS", "VISIT_STAY_MS", "VISIT_CALM_MS", "VISIT_AFTER_MS"],
    watch: ["_visitorPair", "_visitorReport", "_visitFriendCount"],
    globals: { localStorage: ls },
    slide: (el) => ({ seasonBox: el("seasonBox"), screen: el("screen"), worldKey: "pond", ids: { device: "dev" } }),
  });
  const img = w.el("img", { dataset: {}, src: "" });
  w.sandbox.document.createElement = (tag) => {
    const e = w.el(tag);
    e.dataset = {};
    e.querySelector = () => img;
    e.style.setProperty = () => {};
    return e;
  };
  w.card._visitorLive = () => true;
  const V = w.card._visitorStart(w.slide, { ...PLAY.snail, id: "snail", name: "snail" }, { ltr: true, ...opts });
  return { w, V, ls };
};

test("the rain snail's start: woodland's art, no pair, no report or friend count, no \"seen today\", one a look", () => {
  const { w, V, ls } = started({ world: "woodland", count: false, rain: true });
  assert.strictEqual(V.rain, true);
  assert.strictEqual(V.el.dataset.visitor, "woodland/snail");
  assert.match(V.el.innerHTML, /\/ui\/visitor_woodland_snail_1\.png/);
  assert.match(V.el.className, /\bwalk\b/);
  assert.deepStrictEqual(w.calls.map((c) => c.name).filter((n) => ["_visitorPair", "_visitorReport", "_visitFriendCount"].includes(n)), []);
  assert.strictEqual(ls.m.size, 0, "the evening's today line keeps the day's own visitor");
  assert.strictEqual(w.slide.lookVisit, "rain");
  const plain = started({});
  assert.strictEqual(plain.w.slide.lookVisit, "visit", "the day's visitor marks the look too");
  assert.strictEqual(started({ count: false, party: true }).w.slide.lookVisit, undefined, "a party guest doesn't");
});

test("its greet: its own two lines and everyone's, in a bag of its own; never the favourite's or a friend's", () => {
  const bags = [];
  const w = world({
    methods: ["_visitorGreet"],
    returns: { _questionOn: false, _mayInterrupt: true, _babySet: false, _visitFriendLine: null },
    globals: { VISIT_LINES, RAIN_SNAIL_LINES: LINES, FLAVOUR: 1, sharedScreen: () => false },
  });
  Object.assign(w.card, {
    _bag: (s, key, pool) => (bags.push([key, pool]), pool),
    _lines: (s, key, pool) => ({ text: pool[0] }),
  });
  Object.assign(w.slide, { visitor: { rain: true }, mine: { fav_visitor: "snail" } });
  const random = Math.random;
  Math.random = () => 0; // the favourite's coin would say yes
  try {
    w.card._visitorGreet(w.slide, { ...PLAY.snail, id: "snail", name: "snail" });
  } finally {
    Math.random = random;
  }
  assert.deepStrictEqual(JSON.parse(JSON.stringify(bags)), [["visit|rainsnail", [...VISIT_LINES, ...LINES]]]);
  assert.ok(!w.calls.some((c) => c.name === "_bondHearts"), "no favourite's hop and hearts");
});

test("its lines keep the copy rules", () => {
  assert.strictEqual(LINES.length, 2);
  for (const line of LINES) {
    assert.ok(line.length <= 40, line);
    assert.ok(!line.includes("?"), line);
    assert.doesNotMatch(line, /\b(still|again|why|never|please|sad|cry|alone|forgot)\b/i, line);
  }
});

test("after the snail on a look, no other world visitor that look; the day's visitors don't block each other", () => {
  const w = make({ due: { id: "heron", name: "heron", hours: "day" } });
  w.slide.lookVisit = "rain";
  w.tick();
  assert.strictEqual(w.starts().length, 0, "the snail came on this look");
  w.slide.lookVisit = "visit";
  w.tick();
  assert.deepStrictEqual(w.starts().map((c) => c.args[1].id), ["heron"], "a day's visitor mark doesn't hold the day's visitor");
});
