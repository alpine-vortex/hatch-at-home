// The plain dreams (fresh-moment 6) and the find dreams (daily-variety 6): node --test tests/js
// model.PLAIN_DREAMS turns through its kinds, one a morning with nothing to dream about;
// each must have a line in the card's DREAMS, read from its source, that passes the
// no-nagging scan, asks nothing and fits a 330 px bubble (40 at most).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const PET = path.join(__dirname, "..", "..", "custom_components", "virtual_pet");
const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const ctx = { Date, Math, globalThis: {} };
vm.runInNewContext(`const short = (t) => t;
${grab(/\nconst turnNow = [^\n]*\n/)}
${grab(/\nconst dayOrdinal = [^\n]*\n/)}
${grab(/\nconst turnHash = [\s\S]*?\n\};\n/)}
${grab(/\nconst turnOrder = [\s\S]*?\n\};\n/)}
${grab(/\nfunction turnPick\([\s\S]*?\n\}\n/)}
${grab(/\nconst findOf = [\s\S]*?\|\| null;\n/)}
${grab(/\nconst FIND_DREAM_EVERY = [^\n]*\n/)}
${grab(/\nconst FIND_DREAMS = \[[\s\S]*?\n\];\n/)}
${grab(/\nconst DREAMS = \{[\s\S]*?\n\};\n/)}
${grab(/\nfunction dreamText\([\s\S]*?\n\}\n/)}
Object.assign(this, { DREAMS, FIND_DREAMS, FIND_DREAM_EVERY, dreamText });`, ctx);
const { DREAMS, FIND_DREAMS, FIND_DREAM_EVERY, dreamText } = ctx;
const WORLDS = JSON.parse(fs.readFileSync(path.join(PET, "frontend", "worlds.json"), "utf8"));
const model = fs.readFileSync(path.join(PET, "model.py"), "utf8");
const PLAIN = [...model.match(/\nPLAIN_DREAMS = \(([\s\S]*?)\n\)/)[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);

const NAG = /\b(still|again|why|never|pleas\w*|sad|cry|alone|forgot\w*)\b/i;

test("model.PLAIN_DREAMS: 30 kinds, none twice", () => {
  assert.strictEqual(PLAIN.length, 30);
  assert.strictEqual(new Set(PLAIN).size, PLAIN.length);
});

test("every plain dream has a card line: no nagging, no asking, 40 at most", () => {
  const bad = [];
  for (const kind of PLAIN) {
    const line = DREAMS[kind]?.({}, { food: "berries" });
    if (!line) { bad.push(`${kind}: no line`); continue; }
    if (NAG.test(line)) bad.push(`${kind}: nags`);
    if (line.includes("?")) bad.push(`${kind}: asks`);
    if (line.length > 40) bad.push(`${kind}: ${line.length} long`);
  }
  assert.deepStrictEqual(bad, []);
});

test("plain dream lines are all different", () => {
  const lines = PLAIN.map((k) => DREAMS[k]({}, { food: "berries" }));
  assert.strictEqual(new Set(lines).size, lines.length);
});

// Daily-variety 6: a find's dream names it from worlds.json, in turns by the day; a name too
// long for one turn takes the next; an unknown find, or one too long for all three, says the
// morning's plain dream (`plain`); with no plain either, no line (an older server never sends
// `find`, so this is only a hand-edited or later state).
const day = (n) => new Date(2027, 0, 11 + n, 8, 0);
const finds = Object.entries(WORLDS).flatMap(([world, w]) => (Array.isArray(w?.finds) ? w.finds : []).map((f) => ({ world, f })));

test("find dreams: three lines, within the copy rules for every find that fits", () => {
  assert.strictEqual(FIND_DREAMS.length, 3);
  assert.ok(finds.length >= 60, `${finds.length} finds`);
  const bad = [];
  let named = 0;
  for (const { world, f } of finds) {
    for (let n = 0; n < 3; n++) {
      const line = DREAMS.find({ kind: "find", id: f.id, world, plain: "flying" }, {}, WORLDS, day(n));
      if (line === DREAMS.flying()) continue;
      named++;
      if (!line.includes(f.name)) bad.push(`${f.id}: ${line}`);
      if (NAG.test(line)) bad.push(`${f.id}: nags`);
      if (line.includes("?")) bad.push(`${f.id}: asks`);
      if (line.length > 40) bad.push(`${f.id}: ${line.length} long`);
    }
  }
  assert.deepStrictEqual(bad, []);
  assert.ok(named > finds.length * 2.5, `${named} named`); // nearly every find fits
  for (const fill of FIND_DREAMS.map((t) => t("x"))) {
    assert.ok(!NAG.test(fill) && !fill.includes("?"), fill);
  }
});

test("find dreams turn by find morning (every FIND_DREAM_EVERY days), the same on every screen", () => {
  const rates = fs.readFileSync(path.join(PET, "rates.py"), "utf8");
  assert.strictEqual(FIND_DREAM_EVERY, Number(rates.match(/\nFIND_DREAM_EVERY_DAYS = (\d+)/)[1]));
  const d = { kind: "find", id: "acorn", world: "woodland", plain: "flying" };
  // The server's find mornings for a pet fall FIND_DREAM_EVERY days apart, at any offset:
  // neighbours never repeat and all three come, whatever the find.
  for (let offset = 0; offset < FIND_DREAM_EVERY; offset++) {
    for (const id of ["acorn", "pinecone"]) {
      const run = [...Array(12).keys()].map((i) => DREAMS.find({ ...d, id }, {}, WORLDS, day(offset + FIND_DREAM_EVERY * i)));
      assert.ok(run.every((t, i) => i === 0 || t !== run[i - 1]), run.join(" | "));
      assert.strictEqual(new Set(run).size, 3, run.join(" | "));
    }
  }
  const run = [0, 1, 2].map((n) => DREAMS.find(d, {}, WORLDS, day(FIND_DREAM_EVERY * n)));
  assert.ok(run.includes("I dreamed about my acorn! ♥") && run.includes("I dreamed my acorn could talk ♪") &&
    run.includes("in my dream I found a giant acorn!"), run.join(" | "));
  // "some" stardust: a giant one has no "a".
  const star = [0, 1, 2].map((n) => DREAMS.find({ ...d, id: "stardust", world: "nightsky" }, {}, WORLDS, day(FIND_DREAM_EVERY * n)));
  assert.ok(star.includes("in my dream I found giant stardust!"), star.join(" | "));
  // The house's day, when the server sends it, wins over the card's own date (two cards
  // either side of midnight, or a browser in another zone, say the same line).
  const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
  for (let n = 0; n < 3; n++) {
    const house = day(FIND_DREAM_EVERY * n);
    const want = DREAMS.find(d, {}, WORLDS, house);
    for (const shift of [-1, 1, FIND_DREAM_EVERY]) {
      assert.strictEqual(DREAMS.find({ ...d, day: iso(house) }, {}, WORLDS, day(FIND_DREAM_EVERY * n + shift)), want);
    }
  }
  // A malformed day is ignored: the card's date stands.
  assert.strictEqual(DREAMS.find({ ...d, day: "soon" }, {}, WORLDS, day(0)), run[0]);
});

test("dreamText: a kind with no line says the plain dream, else a dream with no subject; a known null stays unsaid", () => {
  const words = { food: "berries" };
  assert.strictEqual(dreamText({ kind: "later_kind", plain: "flying" }, words, WORLDS, day(0)), DREAMS.flying());
  assert.strictEqual(dreamText({ kind: "later_kind" }, words, WORLDS, day(0)), DREAMS.trait());
  assert.strictEqual(dreamText({ kind: "later_kind", plain: "toString" }, words, WORLDS, day(0)), DREAMS.trait());
  assert.strictEqual(dreamText({ kind: "visitor", id: "nobody", world: "woodland" }, words, WORLDS, day(0)), null);
  assert.strictEqual(dreamText({ kind: "rainbow" }, words, WORLDS, day(0)), DREAMS.rainbow());
  assert.strictEqual(dreamText({}, words, WORLDS, day(0)), null);
  assert.match(dreamText({ kind: "find", id: "acorn", world: "woodland" }, words, WORLDS, day(0)), /acorn/);
});

test("find dreams: too long, unknown or no worlds: the plain dream; with no plain, no line", () => {
  const plain = DREAMS.feast({}, { food: "berries" });
  const bottle = { kind: "find", id: "bottle", world: "tidepool", plain: "feast" };
  for (let n = 0; n < 3; n++) assert.strictEqual(DREAMS.find(bottle, { food: "berries" }, WORLDS, day(n)), plain);
  // Too long for its day's turn, not for another: the next turn names it.
  const clover = { kind: "find", id: "fourleafclover", world: "woodland", plain: "feast" };
  for (let n = 0; n < 3; n++) assert.strictEqual(DREAMS.find(clover, {}, WORLDS, day(n)), "I dreamed about my four-leaf clover! ♥");
  assert.strictEqual(DREAMS.find({ ...bottle, id: "nothing" }, { food: "berries" }, WORLDS, day(0)), plain);
  assert.strictEqual(DREAMS.find(bottle, { food: "berries" }, null, day(0)), plain);
  assert.strictEqual(DREAMS.find({ kind: "find", id: "nothing", world: "woodland" }, {}, WORLDS, day(0)), null);
  assert.strictEqual(DREAMS.find({ kind: "find", id: "nothing", world: "woodland", plain: "find" }, {}, WORLDS, day(0)), null);
  assert.strictEqual(DREAMS.find({ kind: "find", id: "nothing", world: "woodland", plain: "toString" }, {}, WORLDS, day(0)), null);
});
