// The resting line's pools (docs/plan-2026-12-05-daily-variety.md, known limits): each type's six
// lines for each of the four moods it words itself, and no line back within 3 days: node --test tests/js.
// The other PERSONA keys are scanned by card-check (section "personality").
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const ctx = {};
vm.runInNewContext([
  grab(/\nconst dayOrdinal = [^\n]*\n/),
  grab(/\nconst turnHash = [\s\S]*?\n\};\n/),
  grab(/\nconst turnOrder = [\s\S]*?\n\};\n/),
  grab(/\nfunction turnPick\([\s\S]*?\n\}\n/),
  grab(/\nconst PERSONA = \{[\s\S]*?\n\};\n/),
  `class Card { ${grab(/\n {2}_say\(s, mood\) \{[\s\S]*?\n {2}\}\n/)} ${grab(/\n {2}_moodOwn\(s, key\) \{[\s\S]*?\n {2}\}\n/)}
    _persona(s) { return PERSONA[s.type]; } _state() { return { attributes: { hatched_on: this.born } }; } }`,
  "let now; const turnNow = () => now; this.out = { PERSONA, Card, at: (d) => { now = d; } };",
].join("\n"), ctx);
const { PERSONA, Card, at } = ctx.out;

const MOODS = ["content", "excited", "cozy", "bored"];
const model = fs.readFileSync(path.join(__dirname, "../../custom_components/virtual_pet/model.py"), "utf8");
const reasons = model.split("\n_MOOD_REASONS = {")[1].split("\n}")[0];
const REASON = Object.fromEntries(MOODS.map((m) => [m, reasons.match(new RegExp(`"${m}": "([^"]+)"`))[1]]));

test("six lines a mood for every type, none shared between its moods or with the server's sentences", () => {
  assert.strictEqual(Object.keys(PERSONA).length, 8);
  for (const [type, keys] of Object.entries(PERSONA)) {
    const all = [...Object.values(REASON)];
    for (const m of MOODS) {
      assert.strictEqual(keys[`mood_${m}`].length, 6, `${type}.${m}`);
      all.push(...keys[`mood_${m}`]);
    }
    assert.deepStrictEqual(all.filter((l, i) => all.indexOf(l) !== i), [], type);
  }
});

test("the lines keep the copy rules", () => {
  for (const [type, keys] of Object.entries(PERSONA)) {
    for (const m of MOODS) for (const line of keys[`mood_${m}`]) {
      assert.ok(line.length <= 40, `${type}: ${line}`);
      assert.doesNotMatch(line, /\b(still|again|why|never|pleas\w*|sad|cry|alone|forgot\w*)\b/i, type);
      assert.doesNotMatch(line, /\?|!!!|\d/, type);
      assert.doesNotMatch(line, /\b(\w+)\W+\1\W+\1\b/i, type);
    }
  }
});

test("on the card: one line all day, and none back within 3 days in half a year", () => {
  const card = new Card();
  for (const type of Object.keys(PERSONA)) for (const m of MOODS) for (const born of ["2026-01-01", "2026-05-17", "2026-11-30"]) {
    card.born = born;
    const say = () => card._say({ type }, { attributes: { reason: REASON[m], reason_key: m } });
    const last = new Map();
    for (let d = 0; d < 182; d++) {
      at(new Date(2027, 0, 1 + d, 7, 30));
      const line = say();
      at(new Date(2027, 0, 1 + d, 18, 30));
      assert.strictEqual(say(), line);
      const gap = d - (last.get(line) ?? -99);
      assert.ok(gap > 3, `${type} ${m} ${born} day ${d}: "${line}" after ${gap}`);
      last.set(line, d);
    }
    assert.strictEqual(last.size, 7);
  }
});
