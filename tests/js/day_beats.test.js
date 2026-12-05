// A beat for each part of the day and a thought of the day (daily-variety slices 3 and 3b): the one
// allocation rule (lookAllot), the thought's picker (thoughtShared, thoughtPick), the afternoon beat's
// branch order and the copy's shape. node --test tests/js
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
  grab(/\nfunction lookAllot\([\s\S]*?\n\}\n/),
  grab(/\nfunction thoughtShared\([\s\S]*?\n\}\n/),
  grab(/\nconst THOUGHT_STAND_IN = [^\n]*\n/),
  grab(/\nfunction thoughtPick\([\s\S]*?\n\}\n/),
].join("");
const ctx = { Date, Math, globalThis: {} };
vm.runInNewContext(`${pure}\nObject.assign(this, { lookAllot, thoughtShared, thoughtPick, turnPick });`, ctx);
const { lookAllot, thoughtShared, thoughtPick } = ctx;
const table = (name) => vm.runInNewContext(`(${grab(new RegExp(`\\nconst ${name} = (\\{[\\s\\S]*?\\n\\});`)).replace(/^\nconst \w+ = /, "").replace(/;$/, "")})`);
const PERSONA_FRESH = table("PERSONA_FRESH");
const DAY_THOUGHTS = table("DAY_THOUGHTS");
const TYPES = ["mellow", "sweet", "bouncy", "starry", "old_soul", "fancy", "charming", "plucky"];
const day = (n) => new Date(2027, 0, 11 + n, 9, 0);

test("lookAllot: a free line at the end, beat first; with none, one extra; the rest wait", () => {
  const b = { id: "beat" };
  const t = { id: "thought" };
  const ids = (r) => ({ inline: [...r.inline].map((w) => w.id), extra: r.extra?.id || null }); // out of the vm's realm
  assert.deepStrictEqual(ids(lookAllot(1, 3, [b, t])), { inline: ["beat", "thought"], extra: null });
  assert.deepStrictEqual(ids(lookAllot(2, 3, [b, t])), { inline: ["beat"], extra: "thought" });
  assert.deepStrictEqual(ids(lookAllot(3, 3, [b, t])), { inline: [], extra: "beat" }); // the thought waits unsaid
  assert.deepStrictEqual(ids(lookAllot(3, 3, [null, t])), { inline: [], extra: "thought" });
  assert.deepStrictEqual(ids(lookAllot(2, 3, [false, t])), { inline: ["thought"], extra: null });
  // The gift's and the follow-up's kept places count as taken (room < FIRST_LOOK_LINES).
  assert.deepStrictEqual(ids(lookAllot(2, 2, [b])), { inline: [], extra: "beat" });
  assert.deepStrictEqual(ids(lookAllot(4, 3, [b])), { inline: [], extra: "beat" });
  assert.deepStrictEqual(ids(lookAllot(0, 3, [])), { inline: [], extra: null });
});

test("thoughtShared: the weekday's lines, a month's 1st and 15th, early January, December from the 8th", () => {
  const on = (y, m, d) => thoughtShared(DAY_THOUGHTS, new Date(y, m, d, 9));
  const monday = new Date(2027, 0, 18, 9); // a Monday, nothing else that day
  assert.deepStrictEqual([...thoughtShared(DAY_THOUGHTS, monday)], [...DAY_THOUGHTS.days[1]]);
  assert.ok(on(2027, 2, 1).includes(DAY_THOUGHTS.year.month_start[0]));
  assert.ok(on(2027, 2, 15).includes(DAY_THOUGHTS.year.mid_month[0]));
  assert.ok(on(2027, 0, 5).includes(DAY_THOUGHTS.year.new_year[0]));
  assert.ok(!on(2027, 0, 20).includes(DAY_THOUGHTS.year.new_year[0]));
  assert.ok(on(2027, 11, 20).includes(DAY_THOUGHTS.year.year_end[0]));
  assert.ok(!on(2027, 11, 3).includes(DAY_THOUGHTS.year.year_end[0]));
  assert.strictEqual(DAY_THOUGHTS.days.length, 7);
});

test("thoughtPick: no line two days running, the type's lines take turns, a shared line stands in now and then", () => {
  for (const type of TYPES) {
    const own = PERSONA_FRESH[type].thought;
    for (const salt of ["2026-06-01|thought", "2026-09-30|thought"]) {
      let last = null;
      let shared = 0;
      const seen = new Set();
      for (let n = 0; n < 400; n++) {
        const line = thoughtPick(own, DAY_THOUGHTS, salt, day(n));
        assert.ok(line, `${type} day ${n}: a line`);
        assert.notStrictEqual(line, last, `${type} day ${n}: "${line}" two days running`);
        if (own.includes(line)) seen.add(line);
        else {
          shared++;
          assert.ok(thoughtShared(DAY_THOUGHTS, day(n)).includes(line), `${type} day ${n}: "${line}" isn't that day's`);
        }
        last = line;
      }
      assert.strictEqual(seen.size, own.length, `${type}: every own line comes up`);
      assert.ok(shared > 60 && shared < 200, `${type}: about 1 day in 3 a shared line (${shared} of 400)`);
    }
  }
  assert.strictEqual(thoughtPick([], DAY_THOUGHTS, "x", day(0)), null);
  // Pure: the same salt and day, the same line.
  assert.strictEqual(thoughtPick(PERSONA_FRESH.mellow.thought, DAY_THOUGHTS, "a", day(3)),
    thoughtPick(PERSONA_FRESH.mellow.thought, DAY_THOUGHTS, "a", day(3)));
});

test("the copy: each type has 2 afternoon lines and 5 thoughts; about 20 shared thoughts", () => {
  for (const type of TYPES) {
    assert.strictEqual(PERSONA_FRESH[type].afternoon.length, 2, type);
    assert.strictEqual(PERSONA_FRESH[type].thought.length, 5, type);
  }
  const shared = [...DAY_THOUGHTS.days.flat(), ...Object.values(DAY_THOUGHTS.year).flat()];
  assert.ok(shared.length >= 18 && shared.length <= 24, `${shared.length} shared`);
  assert.strictEqual(new Set(shared).size, shared.length);
});

// ---- The afternoon beat's branch order (_afternoonBeat), on stubs ----

function beatWorld({ slot = "afternoon", stage = "adult", wish = { kind: "play", open: true }, basket = 0, today = 0,
  bits = [], used = [], type = { afternoon: ["a lazy sort of afternoon ♪"] } } = {}) {
  const spent = new Set(used);
  const returns = {
    _daySlot: slot,
    _state: { state: stage, attributes: { wish } },
    _basketCount: basket,
    _dayBits: bits,
    _wishLine: ["I wish we could play a game today!", "play a game together"],
    _wishSaid: "I wish we could play a game today!",
    _persona: stage === "teen" || stage === "adult" ? type : null,
    _fresh: "look what I found today! ♪",
    _babySet: stage === "baby" ? ["yay yay!"] : null,
  };
  const w = world({
    methods: ["_afternoonBeat", "_bitKey"],
    returns,
    globals: {
      usedToday: (k) => spent.has(k),
      AFTERNOON_LINES: { find: ["look what I found today! ♪"], bit: (b) => `earlier I ${b} ♪` },
      turnPick: (l) => l[0],
      turnNow: () => new Date(2027, 0, 11, 13),
      turnHash: (t) => t.length,
      pick: (l) => l[0],
    },
    slide: () => ({ ids: { device: "d1" }, house: { basket_today: today } }),
  });
  return { w, beat: (lines = []) => w.card._afternoonBeat(w.slide, lines, false) };
}

test("_afternoonBeat: only in the afternoon, once (its key unspent)", () => {
  assert.strictEqual(beatWorld({ slot: "morning" }).beat(), null);
  assert.strictEqual(beatWorld({ slot: "evening" }).beat(), null);
  assert.strictEqual(beatWorld({ used: ["beat-afternoon-d1"] }).beat(), null);
  assert.strictEqual(beatWorld().beat().keys[0], "beat-afternoon-d1");
});

test("_afternoonBeat: a find from today first, then an untold bit, then the wish, then the type's line", () => {
  assert.strictEqual(beatWorld({ basket: 1, today: 1, bits: ["watched the rain"] }).beat().id, "afternoon:find");
  // A basket with no find from today (an older save's entry, or yesterday's): the next branch.
  assert.strictEqual(beatWorld({ basket: 1, today: 0, bits: ["watched the rain"] }).beat().id, "afternoon:bit");
  const bit = beatWorld({ bits: ["napped", "watched the rain"] }).beat();
  assert.deepStrictEqual([bit.id, bit.text], ["afternoon:bit", "earlier I watched the rain ♪"]);
  assert.ok(bit.keys.includes(`toldbit-d1-${"watched the rain".length}`));
  // A bit this look already says (the away note) or this device told: not again.
  assert.strictEqual(beatWorld({ bits: ["watched the rain"] }).beat([["while you were out, I watched the rain!", 5000]]).id, "afternoon:wish");
  assert.strictEqual(beatWorld({ bits: ["watched the rain"], used: [`toldbit-d1-${"watched the rain".length}`] }).beat().id, "afternoon:wish");
  const wish = beatWorld().beat();
  assert.deepStrictEqual([wish.id, wish.type, [...wish.keys]], ["afternoon:wish", "wish", ["beat-afternoon-d1", "wishmention-d1"]]);
  // The wish this look says already, its mention spent, granted or closed: the type's line.
  assert.strictEqual(beatWorld().beat([["x", 5000, { type: "wish" }]]).id, "afternoon:type");
  assert.strictEqual(beatWorld({ used: ["wishmention-d1"] }).beat().id, "afternoon:type");
  assert.strictEqual(beatWorld({ wish: { kind: "play", granted: true } }).beat().id, "afternoon:type");
  assert.strictEqual(beatWorld({ wish: { kind: "play", open: false } }).beat().id, "afternoon:type");
  const type = beatWorld({ wish: null }).beat();
  assert.deepStrictEqual([type.id, type.day, [...type.keys]], ["afternoon:type", true, ["beat-afternoon-d1", "thought-d1"]]);
  // The thought said today: no type line (one or the other a day), so no beat at all.
  assert.strictEqual(beatWorld({ wish: null, used: ["thought-d1"] }).beat(), null);
});

test("_afternoonBeat: a baby says the reveal's find line and the wish; a child no find, no bit, no type line", () => {
  assert.strictEqual(beatWorld({ stage: "baby", basket: 1, today: 1 }).beat().text, "yay yay!");
  assert.strictEqual(beatWorld({ stage: "child", basket: 1, today: 1, bits: ["watched the rain"] }).beat().id, "afternoon:wish");
  assert.strictEqual(beatWorld({ stage: "child", wish: null, bits: ["watched the rain"] }).beat(), null);
});
