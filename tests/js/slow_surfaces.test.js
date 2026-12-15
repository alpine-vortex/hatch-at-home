// Daily-variety slice 4 (docs/plan-2026-12-05-daily-variety.md, "Slow surfaces once a day inside a short
// look"): the day's first look brings one slow surface forward (the chooser, _slowArm, _slowTick,
// _slowStarted), and the weather that changed while you were away plays its onset once (device-fx's
// weatherOf, awayCue and away; the card's _glassAway and _glassKeep over a fake storage). The early mark is
// in rare_glass.test.js; card-check's winter, infrared and devicefx sections run them in a real HA.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = require("./card-source");
const ROOT = path.join(__dirname, "..", "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  ${name}\\([^\\n]*\\) \\{[\\s\\S]*?\\n  \\}\\n`));
const pure = [
  grab(/\nconst turnNow = [^\n]*\n/),
  grab(/\nconst dayOrdinal = [^\n]*\n/),
  grab(/\nconst turnHash = [\s\S]*?\n\};\n/),
  grab(/\nconst turnOrder = [\s\S]*?\n\};\n/),
  grab(/\nfunction turnPick\([\s\S]*?\n\}\n/),
  grab(/\nconst SLOW_MS = [^\n]*\n/),
  grab(/\nconst SLOW_SURFACES = [^\n]*\n/),
  grab(/\nfunction slowOptions\([\s\S]*?\n\}\n/),
  grab(/\nfunction slowPick\([\s\S]*?\n\}\n/),
].join("");
const world = {};
vm.runInNewContext(`${pure}\nObject.assign(W, { slowOptions, slowPick, SLOW_MS, SLOW_SURFACES, dayOrdinal });`,
  { W: world, Date, Math, Number, Array, Object, globalThis: {} });

const fx = { Date, Object, Array, Number, Math, JSON };
vm.runInNewContext(`${read("src/card/interaction-director.js")}\n${read("src/card/device-fx.js")}\nthis.D = HATCH_DIRECTOR; this.F = HATCH_DEVICE_FX;`, fx);
const { D, F } = fx;

const at = (day) => new Date(2027, 0, 1 + day, 7, 30);

// ---- the chooser ----

test("slowOptions: what applies, in the fixed order visitor, link, mark", () => {
  assert.deepStrictEqual([...world.SLOW_SURFACES], ["visitor", "link", "mark"]);
  assert.deepStrictEqual([...world.slowOptions({ mark: 1, visitor: 1, link: 0 })], ["visitor", "mark"]);
  assert.deepStrictEqual([...world.slowOptions({ link: true })], ["link"]);
  assert.deepStrictEqual([...world.slowOptions(null)], []);
  assert.deepStrictEqual([...world.SLOW_MS], [20000, 40000]);
});

test("slowPick: in turn by day (two take turns day by day; three never two days running, each once in three), salted per device; none is null", () => {
  assert.strictEqual(world.slowPick([], "d1|slow", at(0)), null);
  assert.strictEqual(world.slowPick(["mark"], "d1|slow", at(0)), "mark");
  const two = [...Array(14).keys()].map((d) => world.slowPick(["visitor", "mark"], "d1|slow", at(d)));
  for (let d = 1; d < 14; d++) assert.notStrictEqual(two[d], two[d - 1], `day ${d}: ${two.join(",")}`);
  const three = [...Array(60).keys()].map((d) => world.slowPick(["visitor", "link", "mark"], "d1|slow", at(d)));
  for (let d = 1; d < 60; d++) assert.notStrictEqual(three[d], three[d - 1], `day ${d}: ${three.join(",")}`);
  const cycle = Math.ceil(world.dayOrdinal(at(0)) / 3) * 3 - world.dayOrdinal(at(0)); // turnPick's cycles of n days
  for (let d = cycle; d + 3 <= 60; d += 3) assert.strictEqual(new Set(three.slice(d, d + 3)).size, 3, `cycle at ${d}: ${three.join(",")}`);
  const other = [...Array(60).keys()].map((d) => world.slowPick(["visitor", "link", "mark"], "d2|slow", at(d)));
  assert.notDeepStrictEqual(other, three, "two devices are not in step");
});

// ---- the card's arm, tick and start, over fakes ----

function card({ facts = { visitor: true, mark: true }, free = true, question = false, used = new Set() } = {}) {
  const w = { now: 1000000, spent: [], used };
  const Card = vm.runInNewContext(`(class {\n${method("_slowArm")}\n${method("_slowTick")}\n${method("_slowStarted")}\n})`, {
    SLOW_MS: world.SLOW_MS, slowPick: world.slowPick, slowOptions: world.slowOptions,
    usedToday: (k) => w.used.has(k), oncePerDay: (k) => { w.spent.push(k); if (w.used.has(k)) return false; w.used.add(k); return true; },
    Date: { now: () => w.now }, Math: { random: () => 0.5 },
  });
  const c = Object.assign(Object.create(Card.prototype), {
    _booting: false, _slowFacts: () => facts, _freeBody: () => w.free, _questionOn: () => w.question,
  });
  Object.assign(w, { free, question, card: c, s: { ids: { device: "d1" }, nextVisitor: w.now + 90000 } });
  return w;
}

test("_slowArm: the day's first look arms one 20-40 s in; a day already spent arms none", () => {
  const w = card();
  w.card._slowArm(w.s);
  assert.strictEqual(w.s.slowAt, w.now + 30000);
  assert.strictEqual(w.s.slowDue, null);
  const spent = card({ used: new Set(["slow-d1"]) });
  spent.card._slowArm(spent.s);
  assert.strictEqual(spent.s.slowAt, 0);
});

test("_slowTick: nothing before its time, nor while the body is busy or a question is up; then one pick, its own wait pulled", () => {
  const w = card({ facts: { visitor: true } });
  w.card._slowArm(w.s);
  w.now += 10000;
  w.card._slowTick(w.s);
  assert.strictEqual(w.s.slowDue, null, "not before 20-40 s");
  w.now += 25000;
  w.free = false;
  w.card._slowTick(w.s);
  assert.strictEqual(w.s.slowDue, null, "a scene, a call, a mode or the status holds it");
  w.free = true;
  w.question = true;
  w.card._slowTick(w.s);
  assert.strictEqual(w.s.slowDue, null, "a question with buttons holds it");
  w.question = false;
  w.card._slowTick(w.s);
  assert.strictEqual(w.s.slowDue, "visitor");
  assert.strictEqual(w.s.nextVisitor, w.now, "the season visitor's first wait is pulled to now");
  assert.deepStrictEqual(w.spent, [], "the key waits for the visitor to start");
  w.card._slowStarted(w.s, "mark");
  assert.deepStrictEqual(w.spent, [], "another surface starting spends nothing");
  w.card._slowStarted(w.s, "visitor");
  assert.deepStrictEqual(w.spent, ["slow-d1"]);
  assert.strictEqual(w.s.slowDue, null);
  assert.strictEqual(w.s.slowShown.id, "visitor");
  w.card._slowStarted(w.s, "visitor");
  assert.deepStrictEqual(w.spent, ["slow-d1"], "once");
});

test("_slowTick: the day's key spent meanwhile (another tab or card) disarms it, nothing picked", () => {
  const w = card({ facts: { visitor: true } });
  w.card._slowArm(w.s);
  w.used.add("slow-d1");
  w.now += 40000;
  w.card._slowTick(w.s);
  assert.strictEqual(w.s.slowDue, null);
  assert.strictEqual(w.s.slowAt, 0);
});

test("_slowTick: only the chosen surface moves; none applies, nothing is chosen and the timers stay", () => {
  const w = card({ facts: { mark: true } });
  w.card._slowArm(w.s);
  const before = w.s.nextVisitor;
  w.now += 40000;
  w.card._slowTick(w.s);
  assert.strictEqual(w.s.slowDue, "mark");
  assert.strictEqual(w.s.nextVisitor, before, "the visitor keeps its own wait");
  const none = card({ facts: {} });
  none.card._slowArm(none.s);
  none.now += 40000;
  none.card._slowTick(none.s);
  assert.strictEqual(none.s.slowDue, null);
  assert.strictEqual(none.s.slowAt, 0, "decided for this look");
});

test("source: the three surfaces read s.slowDue and call _slowStarted where they start; the tick runs it before them", () => {
  assert.match(method("_seasonTick"), /this\._seasonVisitor\(s, season\);\n\s+this\._slowStarted\(s, "visitor"\);/);
  const link = method("_linkTick");
  assert.match(link, /const early = host\.slowDue === "link";/);
  assert.match(link, /now - this\._touchedAt < LINK_TOUCHED_MS && \(early \|\| now - this\._lookAt >= this\._linkFirstMs\)/, "still a touched look");
  assert.match(link, /this\._linkReport\(host, guest\);\n\s+this\._slowStarted\(host, "link"\);/);
  assert.match(method("_rareGlass"), /if \(early\) this\._slowStarted\(s, "mark"\);/);
  const tick = method("_tick");
  assert.ok(tick.indexOf("this._slowTick(s)") > 0 && tick.indexOf("this._slowTick(s)") < tick.indexOf("this._seasonTick(s"));
  assert.ok(tick.indexOf("this._slowTick(s)") < tick.indexOf("this._linkTick(s)"));
  assert.match(method("_firstLook"), /this\._slowArm\(s\);/);
  for (const m of ["_newLook", "_forget"]) assert.match(method(m), /slowDue = null;/, m);
});

// ---- the weather that changed while you were away ----

test("weatherOf: the weather keys' ambience classes in WEATHER's order; a known dry is \"\"; none reported is unknown (null); the room is not weather", () => {
  assert.strictEqual(F.weatherOf({}), null, "nothing reported yet (a restart): unknown, never dry");
  assert.strictEqual(F.weatherOf(null), null);
  assert.strictEqual(F.weatherOf({ tv: true, lights: "on" }), null, "the room alone says nothing about the weather");
  assert.strictEqual(F.weatherOf({ rain: false }), "");
  assert.strictEqual(F.weatherOf({ wind: true, rain: true, tv: true, lights: "on" }), "dir-wet dir-wind");
  assert.strictEqual(F.weatherOf({ rain: false, snow: true }), "dir-frost");
});

test("awayCue: weather new since the last look, as an echo; nothing kept, the same, or dry is null", () => {
  assert.strictEqual(F.awayCue(null, { rain: true }, "a1"), null, "never compared on this browser");
  assert.strictEqual(F.awayCue("dir-wet", { rain: true }, "a1"), null);
  assert.strictEqual(F.awayCue("dir-wet", {}, "a1"), null, "rain to dry plays nothing");
  assert.strictEqual(F.awayCue("", { rain: true }, ""), null, "an id is needed");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(F.awayCue("", { rain: true }, "a1"))),
    { id: "a1", kind: "rain", origin: "house", presentation: "echo", direction: "start", data: { key: "rain", value: true } });
  assert.strictEqual(F.awayCue("dir-wet", { rain: true, wind: true }, "a1").kind, "wind");
  assert.strictEqual(F.awayCue("dir-wet", { snow: true }, "a1").kind, "snow", "rain to snow");
});

function glassOf() {
  const set = new Set();
  return {
    offsetWidth: 0,
    classList: {
      add: (...c) => c.forEach((x) => set.add(x)),
      remove: (...c) => c.forEach((x) => set.delete(x)),
      toggle: (c, on) => { if (on) set.add(c); else set.delete(c); return !!on; },
      contains: (c) => set.has(c),
    },
    has: (c) => set.has(c),
  };
}
const house = (current) => ({ device_fx: { version: 1, current } });

// The card's _glassAway and _glassKeep on one slide, with the real director and device-fx, a fake storage.
function rig({ stored, env = {} } = {}) {
  const w = { now: Date.UTC(2026, 11, 7, 8), store: new Map(), days: new Set(), shown: true, lcd: true, env: { lcdOn: true, calm: false, clockKnown: true, now: 0, ...env } };
  if (stored !== undefined) w.store.set("hatch-glass-d1", stored);
  const dir = D.create({ now: () => w.now, trusted: () => true, canRender: () => w.shown, schedule: () => () => {}, recipes: F.RECIPES });
  const storage = { getItem: (k) => (w.store.has(k) ? w.store.get(k) : null), setItem: (k, v) => w.store.set(k, String(v)) };
  const Card = vm.runInNewContext(`(class {\n${method("_glassAway")}\n${method("_glassKeep")}\n})`, {
    HATCH_DEVICE_FX: F, localStorage: storage, lcdOn: () => w.lcd, dayOrdinal: () => 20000,
    usedToday: (k) => w.days.has(k), oncePerDay: (k) => (w.days.has(k) ? false : (w.days.add(k), true)),
  });
  const c = Object.assign(Object.create(Card.prototype), { _director: dir, _dirShown: () => w.shown, _dirEnv: () => w.env });
  const s = { ids: { device: "d1" }, glass: glassOf(), rim: glassOf(), subscribed: true, lookedFirst: true, glassDue: true };
  Object.assign(w, { dir, card: c, s, sync: (cur) => F.sync(dir, s, house(cur), w.env) });
  return w;
}

test("away: rain that started while you were away plays the short onset once that day, then the record is rain", () => {
  const w = rig({ stored: "" });
  w.sync({ rain: true });
  w.card._glassAway(w.s);
  assert.ok(w.s.glass.has("dir-drop") && w.s.glass.has("dir-echo"), "the echo's shortened onset");
  assert.ok(w.s.glass.has("dir-wet"), "the ambience as ever");
  assert.ok(w.days.has("weatheraway-d1"));
  assert.strictEqual(w.store.get("hatch-glass-d1"), "dir-wet");
  assert.strictEqual(w.s.glassDue, false, "compared once a look");
});

test("away: not again that day, even when the weather changes again; the record still follows", () => {
  const w = rig({ stored: "dir-wet" });
  w.days.add("weatheraway-d1");
  w.sync({ snow: true });
  w.card._glassAway(w.s);
  assert.ok(!w.s.glass.has("dir-frost-form"), "spent today");
  assert.strictEqual(w.store.get("hatch-glass-d1"), "dir-frost");
});

test("away: the same weather, a first browser (nothing kept), dry now: no onset; the record is written", () => {
  for (const [stored, cur, rec] of [["dir-wet", { rain: true }, "dir-wet"], [undefined, { rain: true }, "dir-wet"], ["dir-wet", { rain: false }, ""]]) {
    const w = rig({ stored });
    w.sync(cur);
    w.card._glassAway(w.s);
    assert.ok(![...F.CLASSES].some((c) => w.s.glass.has(c)), `no onset for ${stored} -> ${JSON.stringify(cur)}`);
    assert.ok(!w.days.has("weatheraway-d1"));
    assert.strictEqual(w.store.get("hatch-glass-d1"), rec);
  }
});

test("away: reduced motion shows the still picture (no onset, the day not spent); the switch off neither compares nor records", () => {
  const w = rig({ stored: "", env: { calm: true } });
  w.sync({ rain: true });
  w.card._glassAway(w.s);
  assert.ok(w.s.glass.has("dir-wet") && !w.s.glass.has("dir-drop"));
  assert.ok(!w.days.has("weatheraway-d1"));
  assert.strictEqual(w.store.get("hatch-glass-d1"), "dir-wet");
  const off = rig({ stored: "" });
  off.lcd = false;
  off.env.lcdOn = false;
  off.sync({ rain: true });
  off.card._glassAway(off.s);
  assert.strictEqual(off.store.get("hatch-glass-d1"), "", "untouched");
  assert.strictEqual(off.s.glassDue, false);
});

test("away: a busy body (a care call) or an onset already on the glass wins: no onset, the day not spent", () => {
  const w = rig({ stored: "" });
  w.sync({ rain: true });
  w.s.calling = true;
  w.card._glassAway(w.s);
  assert.ok(!w.s.glass.has("dir-drop"));
  assert.ok(!w.days.has("weatheraway-d1"));
  const e = rig({ stored: "" });
  e.sync({ rain: true, wind: true });
  F.live(e.dir, e.s, { id: "n1", kind: "wind_started", scope: "house" }, e.env);
  e.card._glassAway(e.s);
  assert.ok(e.s.glass.has("dir-wind-gust") && !e.s.glass.has("dir-drop"));
  assert.ok(!e.days.has("weatheraway-d1"));
});

test("away: weather not known yet (a restart) waits, still due, and is never kept as dry; known again and unchanged, no onset", () => {
  const w = rig({ stored: "dir-wet" });
  w.sync({});
  w.card._glassAway(w.s);
  assert.strictEqual(w.s.glassDue, true, "still due");
  assert.strictEqual(w.store.get("hatch-glass-d1"), "dir-wet");
  w.s.glassDue = false;
  w.card._glassKeep(w.s);
  assert.strictEqual(w.store.get("hatch-glass-d1"), "dir-wet", "unknown never overwrites the last known");
  w.s.glassDue = true;
  w.sync({ rain: true });
  w.card._glassAway(w.s);
  assert.ok(!w.s.glass.has("dir-drop"), "the rain never changed");
  assert.strictEqual(w.s.glassDue, false);
  assert.ok(!w.days.has("weatheraway-d1"));
});

test("away: waits until on show; a paint before the look's compare never writes the record", () => {
  const w = rig({ stored: "" });
  w.shown = false;
  w.sync({ rain: true });
  w.card._glassKeep(w.s);
  w.card._glassAway(w.s);
  assert.strictEqual(w.store.get("hatch-glass-d1"), "");
  assert.strictEqual(w.s.glassDue, true, "still due");
  w.shown = true;
  w.card._glassKeep(w.s);
  assert.strictEqual(w.store.get("hatch-glass-d1"), "", "due: the record waits for the compare");
  w.card._glassAway(w.s);
  assert.ok(w.s.glass.has("dir-drop"));
  w.sync({ rain: true, fog: true });
  w.card._glassKeep(w.s);
  assert.strictEqual(w.store.get("hatch-glass-d1"), "dir-wet dir-fog", "then it follows what shows");
});

test("source: the record is the class string only, under hatch-glass-<device>; device-fx stores nothing", () => {
  const body = method("_glassKeep") + method("_glassAway");
  const sets = [...body.matchAll(/localStorage\.setItem\(([^;]*)\);/g)].map((m) => m[1]);
  assert.deepStrictEqual(sets, ["`hatch-glass-${device}`, shown"]);
  assert.match(method("_glassKeep"), /const shown = HATCH_DEVICE_FX\.weatherOf\(this\._director\.ambient\(s\)\);/);
  assert.doesNotMatch(read("src/card/device-fx.js"), /localStorage/);
  assert.match(method("_dirSync"), /this\._glassKeep\(s\);/);
  assert.match(method("_firstLook"), /s\.glassDue = true;/);
});
