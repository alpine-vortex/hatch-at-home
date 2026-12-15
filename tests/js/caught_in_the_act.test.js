// Caught in the act (owner, 2026-12-14): node --test tests/js
// Looking in after a while, the pet is busy in its own spot with its own pastime, then notices you
// and comes over its own way. _caught runs once per page per pet, only between CAUGHT_AWAY_MS and
// LONG_AWAY_MS since this browser last saw it, never for the plain character (card-check's pin),
// under reduced motion, or for a busy pet; the hello and the first look's lines wait for it.
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const { world } = require("./timer_trace");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  ${name}\\([^\\n]*\\{\\n[\\s\\S]*?\\n  \\}\\n`));

const clock = { now: 1e12 };
const ctx = {
  Date: { now: () => clock.now }, Math, calmOn: false, BASE: "/vp", VERSION: "t",
  document: { createElement: (tag) => el(tag) },
};
ctx.calm = () => ctx.calmOn;
vm.runInNewContext([
  grab(/\nconst LONG_AWAY_MS = [^\n]*\n/),
  grab(/\nconst CAUGHT_AWAY_MS = [^\n]*\n/),
  grab(/\nconst CAUGHT_PASTIMES = [^\n]*\n/),
  grab(/\nconst CAUGHT_GREETINGS = [^\n]*\n/),
  grab(/\nconst CAUGHT_SPOT = [^\n]*\n/),
  grab(/\nconst CAUGHT_NOTICE_MS = [^\n]*\n/),
  grab(/\nconst CAUGHT_BACK_MS = [^\n]*\n/),
  `class Card {${["_seenBefore", "_keepsake", "_caught"].map(method).join("")}}`,
  "this.out = { Card, CAUGHT_NOTICE_MS, CAUGHT_BACK_MS, CAUGHT_AWAY_MS };",
].join("\n"), ctx);
const { Card, CAUGHT_NOTICE_MS, CAUGHT_BACK_MS } = ctx.out;

function el(tag) {
  const cls = new Set();
  return {
    tag, style: {}, src: "", alt: "", className: "", removed: false,
    classList: { add: (c) => cls.add(c), has: (c) => cls.has(c), contains: (c) => cls.has(c) },
    get offsetWidth() { return 0; },
    getBoundingClientRect: () => (tag === "screen" ? { left: 0, bottom: 300, width: 400 } : { left: 150, bottom: 280, width: 100 }),
    remove() { this.removed = true; },
    get clientWidth() { return 400; },
  };
}

function setup({ character, keepsake = null, seenAgoMin = 60, free = true, egg = null } = {}) {
  const c = new Card();
  const log = [];
  const timers = [];
  const appended = [];
  const s = {
    species: {}, pet: el("pet"), perch: el("perch"), worldKey: "hearth", ids: { device: "dev1" },
    screen: Object.assign(el("screen"), { append: (x) => appended.push(x) }),
    framesOf: (m) => [`adult_${m}_1`, `adult_${m}_2`],
  };
  Object.assign(c, {
    _channelHeard: () => true,
    _character: () => ({ spot: 0, pastime: null, greeting: null, ...character }),
    _seenRead: () => (seenAgoMin === null ? null : { seen: clock.now - seenAgoMin * 60000 }),
    _state: (_s, id) => (id === "sensor.life_stage" ? { attributes: { keepsake } } : null),
    _free: () => free,
    _eggMinutes: () => egg,
    _moving: (_s, ms) => log.push(["moving", ms]),
    _look: (_s, ms) => log.push(["look", ms]),
    _animate: (_s, _el, cls, ms) => log.push(["animate", cls, ms]),
    _show: (_s, _el, frame) => log.push(["show", frame]),
    _later: (_s, ms, fn, opts) => timers.push({ at: clock.now + ms, fn, opts }),
    _owned: (slide) => !!slide.mode,
    _drain: (_s, sel) => {
      const drained = timers.filter((t) => t.opts?.group === sel.group);
      for (const t of drained) timers.splice(timers.indexOf(t), 1);
      for (const t of drained) t.opts?.undo?.();
      return drained.length;
    },
  });
  const run = (ms) => { // the clock on, each due timer in order (a timer may add more)
    const until = clock.now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > until) break;
      timers.shift();
      clock.now = next.at;
      next.fn();
    }
    clock.now = until;
  };
  return { c, s, log, timers, appended, run };
}

test("the plain pet (no pastime), a short or a long time away, calm or busy: nothing, and only once", () => {
  for (const opts of [
    { character: {} },
    { character: { pastime: "doze", greeting: "eager" }, seenAgoMin: 5 },
    { character: { pastime: "doze", greeting: "eager" }, seenAgoMin: 49 * 60 },
    { character: { pastime: "doze", greeting: "eager" }, seenAgoMin: null }, // never seen here
    { character: { pastime: "doze", greeting: "eager" }, free: false },
    { character: { pastime: "doze", greeting: "eager" }, egg: 10 },
    { character: { pastime: "nap", greeting: "eager" } }, // a pastime this card doesn't know
  ]) {
    const { c, s, log } = setup(opts);
    c._caught(s);
    assert.ok(!s.caughtUntil, JSON.stringify(opts));
    assert.deepStrictEqual(log, []);
    assert.strictEqual(s.caughtTried, true);
  }
  ctx.calmOn = true;
  const calm = setup({ character: { pastime: "doze", greeting: "eager" } });
  calm.c._caught(calm.s);
  assert.ok(!calm.s.caughtUntil);
  ctx.calmOn = false;
});

test("busy in its spot, it notices you and comes over its own way, then is itself again", () => {
  for (const greeting of ["eager", "cool", "shy"]) {
    const { c, s, log, run } = setup({ character: { pastime: "doze", greeting, spot: 1 } });
    c._caught(s);
    const notice = CAUGHT_NOTICE_MS[greeting];
    const back = CAUGHT_BACK_MS[greeting];
    assert.strictEqual(s.caughtUntil, clock.now + notice + back);
    assert.deepStrictEqual(log[0], ["moving", notice + back]); // no idle and no hello till then
    assert.strictEqual(s.pet.style.translate, `${Math.round(400 * 0.18)}px 0`); // its spot, at once
    assert.strictEqual(s.perch.style.translate, s.pet.style.translate);
    assert.deepStrictEqual(log.find((x) => x[0] === "show"), ["show", "adult_sleepy_1"]); // dozing
    c._caught(s); // once per page
    assert.strictEqual(log.filter((x) => x[0] === "moving").length, 1);
    run(notice + 1);
    if (greeting === "eager") assert.ok(log.some((x) => x[1] === "greethop"));
    if (greeting === "shy") assert.ok(log.some((x) => x[0] === "look" && x[1] === 500)); // a look away first
    run(back + 100);
    assert.strictEqual(s.pet.style.translate, ""); // its usual place, its own transitions back
    assert.strictEqual(s.pet.style.transition, "");
    assert.strictEqual(s.caughtUntil, 0);
    if (greeting !== "eager") assert.ok(log.some((x) => x[1] === "perk"));
  }
});

test("its keepsake sits by it while it treasures it, and goes as it comes over; none found: it watches", () => {
  const { c, s, appended, run } = setup({ character: { pastime: "treasure", greeting: "cool" }, keepsake: "button" });
  c._caught(s);
  const img = appended.find((x) => x.className === "keepsake");
  assert.ok(img);
  assert.strictEqual(img.src, "/vp/ui/find_hearth_button.png?v=t");
  run(CAUGHT_NOTICE_MS.cool + 10);
  assert.ok(img.classList.has("gone"));
  run(CAUGHT_BACK_MS.cool + 100);
  assert.ok(img.removed);
  const none = setup({ character: { pastime: "treasure", greeting: "cool" } });
  none.c._caught(none.s);
  assert.strictEqual(none.appended.length, 0);
  assert.ok(none.log.some((x) => x[0] === "look"));
  const odd = setup({ character: { pastime: "treasure", greeting: "cool" }, keepsake: "../x" });
  odd.c._caught(odd.s);
  assert.strictEqual(odd.appended.length, 0); // a keepsake id that isn't one is no picture
});

test("the hello and the first look's lines wait for it; a drain puts it back", () => {
  assert.match(grab(/\n  _sayQueued\([\s\S]*?\n  \}\n/), /if \(s\.caughtUntil > now\) return;/);
  assert.match(src, /this\._caught\(s\); \/\/ busy in its own way first[^\n]*\n\s*this\._greet\(s\);/);
  const { c, s, timers } = setup({ character: { pastime: "chase", greeting: "eager", spot: -1 } });
  c._caught(s);
  const last = timers.find((x) => x.opts?.undo);
  assert.ok(last, "the last timer has an undo for a drain");
  last.opts.undo();
  assert.strictEqual(s.pet.style.translate, "");
  assert.strictEqual(s.caughtUntil, 0);
});

test("a scene taking over before notice ends each greeting without its move", () => {
  for (const greeting of ["eager", "cool", "shy"]) {
    const { c, s, log, timers, appended, run } = setup({ character: { pastime: "chase", greeting } });
    c._caught(s);
    const notice = CAUGHT_NOTICE_MS[greeting];
    // Model _sceneStart's ownership handoff; its source assertion below pins the real call/order.
    s.scene = {};
    s.caughtSnap = s.caughtGen;
    c._drain(s, { group: "caught" });
    run(notice + CAUGHT_BACK_MS[greeting] + 100);
    assert.ok(!log.some((x) => x[0] === "animate" && ["greethop", "perk"].includes(x[1])), greeting);
    assert.strictEqual(s.pet.style.translate, "", greeting);
    assert.strictEqual(s.caughtUntil, 0, greeting);
    assert.strictEqual(timers.length, 0, greeting);
    assert.ok(appended[0].removed, greeting);
  }
  const start = grab(/\n  _sceneStart\(s, kind\) \{[\s\S]*?\n  \}\n/);
  assert.match(start, /s\.caughtSnap = s\.caught \? s\.caughtGen : 0;\n\s*this\._drain\(s, \{ group: "caught" \}\);\n\s*const held/);
});

test("sleeping or calling before notice drains the catch and removes its prop", () => {
  for (const field of ["asleep", "calling"]) {
    const { c, s, log, appended, run } = setup({ character: { pastime: "chase", greeting: "eager" } });
    c._caught(s);
    run(CAUGHT_NOTICE_MS.eager - 1);
    s[field] = true;
    run(CAUGHT_NOTICE_MS.eager + CAUGHT_BACK_MS.eager + 100);
    assert.ok(!log.some((x) => x[0] === "animate" && x[1] === "greethop"), field);
    assert.strictEqual(s.pet.style.translate, "", field);
    assert.strictEqual(s.caughtUntil, 0, field);
    assert.ok(appended[0].removed, field);
  }
});

test("shy taken after looking away does not walk over or perk", () => {
  const { c, s, log, run } = setup({ character: { pastime: "chase", greeting: "shy" } });
  c._caught(s);
  run(CAUGHT_NOTICE_MS.shy + 500);
  assert.ok(log.some((x) => x[0] === "look" && x[1] === 500));
  s.mode = { busy: true };
  run(CAUGHT_BACK_MS.shy + 700);
  assert.ok(!log.some((x) => x[0] === "animate" && x[1] === "perk"));
  assert.strictEqual(s.caughtUntil, 0);
  assert.strictEqual(s.pet.style.translate, "");
});

test("a firing caught timer can drain its group and run the remaining undo", () => {
  const w = world();
  const { card, slide: s, director } = w;
  const events = [];
  card._later(s, 10, () => {
    events.push("fired");
    card._drain(s, { group: "caught" });
  }, { group: "caught" });
  card._later(s, 20, () => events.push("late"), { group: "caught", undo: () => events.push("undo") });
  w.advance(10);
  assert.deepStrictEqual(events, ["fired", "undo"]);
  assert.strictEqual(director.pending(s), 0);
});
