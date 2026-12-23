// The species-play invitation: a pet nobody has played with is invited at its first calm opening
// (a pat, a meal, a slot's opening), an experienced one at its third idle; the day is spent only
// when Join is on the screen. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "..");
const ctx = { calm: () => false, document: { hidden: false } };
vm.runInNewContext(`class HatchPetCardWorldPuzzles {}\n${fs.readFileSync(path.join(ROOT, "src/card/card-together.js"), "utf8")}\nthis.T = HatchPetCardTogether;`, ctx);

function setup({ early = true, visit = () => true, mood = "content", busy = false } = {}) {
  const card = new ctx.T();
  const calls = { visit: 0, later: [] };
  const play = { ready: () => true, early: () => early, idles: 0, retryAt: 0, offered: null, extraAction: null,
    date: () => "2026-12-19", visit() { calls.visit += 1; return visit(); } };
  const s = { moodState: mood, statusOpen: false, together: play, scene: busy ? {} : null, queue: [], movingUntil: 0 };
  card._togetherFor = () => play;
  card._freeBody = () => !busy;
  card._petOneShot = () => false;
  card._later = (scope, ms, fn, opts) => calls.later.push({ ms, fn, opts });
  return { card, play, s, calls };
}

test("a new pet is invited at its first calm opening, once a day", () => {
  const t = setup();
  assert.strictEqual(t.card._togetherIdle(t.s, "opening"), true);
  assert.strictEqual(t.play.offered, "2026-12-19");
  assert.strictEqual(t.card._togetherIdle(t.s, "pat"), false);
  assert.strictEqual(t.calls.visit, 1);
});

test("an experienced pet is not invited by an opening, only by its third idle", () => {
  const t = setup({ early: false });
  assert.strictEqual(t.card._togetherIdle(t.s, "meal"), false);
  assert.strictEqual(t.calls.visit, 0);
  assert.deepStrictEqual([1, 2, 3, 4].map(() => t.card._togetherIdle(t.s)), [false, false, true, false]);
});

test("a new pet's first idle also invites", () => {
  const t = setup();
  assert.strictEqual(t.card._togetherIdle(t.s), true);
});

test("a busy screen or a bad mood spends nothing and asks nothing", () => {
  const busy = setup({ busy: true });
  assert.strictEqual(busy.card._togetherIdle(busy.s, "pat"), false);
  assert.strictEqual(busy.calls.visit, 0);
  assert.strictEqual(busy.play.offered, null);
  for (const mood of ["sleepy", "hungry", "dirty", "sick"]) {
    const t = setup({ mood });
    assert.strictEqual(t.card._togetherIdle(t.s, "opening"), false, mood);
    assert.strictEqual(t.calls.visit, 0);
  }
  const queued = setup();
  queued.s.queue.push({});
  assert.strictEqual(queued.card._togetherIdle(queued.s, "meal"), false);
});

test("no room for Join: not spent, one try a minute, and the offer comes once the screen clears", () => {
  let room = false;
  const t = setup({ visit: () => (room ? true : undefined) });
  let clock = Date.now();
  ctx.Date = { now: () => clock };
  try {
    assert.strictEqual(t.card._togetherIdle(t.s, "opening"), false);
    assert.strictEqual(t.play.offered, null);
    assert.strictEqual(t.card._togetherIdle(t.s, "pat"), false, "inside the minute: no new try");
    assert.strictEqual(t.calls.visit, 1);
    room = true;
    clock += 61000;
    assert.strictEqual(t.card._togetherIdle(t.s, "meal"), true, "still offered later the same day");
    assert.strictEqual(t.play.offered, "2026-12-19");
  } finally {
    delete ctx.Date;
  }
});

test("a day the engine already spent only draws the keepsake", () => {
  const t = setup({ visit: () => "spent" });
  assert.strictEqual(t.card._togetherIdle(t.s, "opening"), false);
  assert.strictEqual(t.play.offered, "2026-12-19");
  assert.strictEqual(t.card._togetherIdle(t.s), false);
  assert.strictEqual(t.calls.visit, 1);
});

test("an opening schedules one timer on the ledger, a card without the activity none", () => {
  const t = setup();
  t.card._togetherOpening(t.s, "pat", 1500);
  assert.strictEqual(t.calls.later.length, 1);
  assert.strictEqual(t.calls.later[0].ms, 1500);
  assert.strictEqual(t.calls.later[0].opts.key, "together.invite");
  t.calls.later[0].fn();
  assert.strictEqual(t.calls.visit, 1);
  const none = setup();
  none.s.together = null;
  none.card._togetherFor = () => null;
  none.card._togetherOpening(none.s, "meal");
  assert.strictEqual(none.calls.later.length, 0);
});

// Deeds D0 (docs/plan-2026-12-23-deeds-and-memory.md): an invitation that shows the keepsake of
// the last finished play tells the card, and the pet says it kept it.
function visitHarness({ outcome, corner = true, invitation = true }) {
  const source = fs.readFileSync(path.join(ROOT, "src/card/together-controller.js"), "utf8");
  const visit = source.match(/    function visit\(newDay = false\) \{[\s\S]*?\n    \}\n    function extra\(/)[0]
    .replace(/\n    function extra\($/, "");
  const log = [];
  const box = {
    ready: () => true, s: { statusOpen: false }, state: { view: { outcome, preference: null } },
    clear: () => {}, E: { route: (v) => (v == null ? null : v), invitations: () => () => null },
    invite: () => (invitation ? { suggestion: null, spend: () => log.push("spend") } : null),
    storage: null, ref: "pet-1", options: { date: () => "2026-12-23", recall: () => log.push("recall") },
    keepsake: () => {}, message: () => {}, visitLine: () => "Kept for next time.", show: () => {},
    wild: true, bird: false, kit: { invite: "", gift: "g", alternate: "a" }, prop: (x) => x, mushroom: "m",
    offer: () => ({ isConnected: corner, setAttribute: () => {} }), card: {}, join: () => {}, title: "Play",
    R: { routes: { fox: ["Dart", "Turn"] } }, id: "fox",
  };
  vm.runInNewContext(`${visit}this.visit = visit;`, box);
  return { result: box.visit(), log };
}

test("the card hears of a keepsake only once its invitation is on the screen", () => {
  assert.deepStrictEqual(visitHarness({ outcome: 1 }).log, ["spend", "recall"]);
  assert.deepStrictEqual(visitHarness({ outcome: null }).log, ["spend"], "a first invitation has nothing to recall");
  const crowded = visitHarness({ outcome: 1, corner: false });
  assert.deepStrictEqual(crowded.log, [], "no free corner: nothing spent, nothing said");
  assert.strictEqual(crowded.result, undefined);
  const spent = visitHarness({ outcome: 1, invitation: false });
  assert.deepStrictEqual(spent.log, [], "today's invitation already used");
  assert.strictEqual(spent.result, "spent");
});

test("the pet says it kept the keepsake once a day, as flavour", () => {
  const said = [];
  const days = new Set();
  const recall = { FLAVOUR: 1, TOGETHER_RECALL: ["a ♪", "b ♪"], turnPick: (list) => list[0],
    oncePerDay: (name) => !days.has(name) && !!days.add(name), document: { hidden: false }, calm: () => false };
  vm.runInNewContext(`class HatchPetCardWorldPuzzles {}\n${fs.readFileSync(path.join(ROOT, "src/card/card-together.js"), "utf8")}\nthis.T = HatchPetCardTogether;`, recall);
  const card = new recall.T();
  card._line = (s, cls, text, ms) => said.push([cls, text, ms]);
  const s = { together: { ref: "pet-1" } };
  card._togetherRecall(s);
  card._togetherRecall(s);
  assert.deepStrictEqual(said, [[1, "a ♪", 3500]]);
  card._togetherRecall({ together: null });
  assert.strictEqual(said.length, 1, "no play on this slide: nothing said");
  assert.deepStrictEqual([...days], ["together-recall-pet-1"]);
});
