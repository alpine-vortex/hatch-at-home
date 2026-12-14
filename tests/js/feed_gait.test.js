// How each kind walks up to its bowl (owner, 2026-12-14): node --test tests/js
// GAITS names a way for every shipped kind; gaitAt says where it is along the way. Each starts at
// the pet's place, never steps back, and ends at the bowl on the ground, upright, so the bites and
// the step back after the meal are the scene's own, whatever the kind.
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
  grab(/\nconst GAITS = \{[\s\S]*?\n\};\n/),
  grab(/\nconst GAIT_OF = [^\n]*\n/),
  grab(/\nfunction gaitAt\([\s\S]*?\n\}\n/),
  "this.out = { GAITS, GAIT_OF, gaitAt };",
].join("\n"), ctx);
const { GAITS, GAIT_OF, gaitAt } = ctx.out;

const sprites = path.join(__dirname, "../../custom_components/virtual_pet/frontend/sprites");
const kinds = fs.readdirSync(sprites).filter((d) => fs.existsSync(path.join(sprites, d, "species.json")))
  .filter((d) => JSON.parse(fs.readFileSync(path.join(sprites, d, "species.json"), "utf8")).ready);

test("every kind the card can show has its own way to the bowl, and each way is used", () => {
  assert.ok(kinds.length >= 30, kinds.length);
  const missing = kinds.filter((k) => !GAIT_OF[k]);
  assert.deepStrictEqual(missing, []);
  const named = Object.values(GAITS).flat();
  assert.strictEqual(new Set(named).size, named.length, "a kind in two gaits");
  for (const [gait, list] of Object.entries(GAITS)) assert.ok(list.length > 0, gait);
  assert.ok(Object.keys(GAITS).length >= 6);
});

test("each way starts at its place, never steps back, and ends at the bowl, grounded and upright", () => {
  for (const gait of Object.keys(GAITS)) {
    const start = gaitAt(gait, 0);
    const end = gaitAt(gait, 1);
    assert.ok(Math.abs(start.x) < 1e-9, `${gait} starts away: ${start.x}`);
    assert.ok(Math.abs(end.x - 1) < 1e-9, `${gait} stops short: ${end.x}`);
    assert.ok(Math.abs(end.y) < 1e-9 && Math.abs(end.lean) < 1e-9, `${gait} ends off the ground or leaning`);
    let x = 0;
    let moved = false;
    for (let i = 0; i <= 200; i++) {
      const at = gaitAt(gait, i / 200);
      assert.ok(at.x >= x - 1e-9, `${gait} steps back at ${i / 200}`);
      assert.ok(Math.abs(at.y) <= 0.08, `${gait} lifts too far: ${at.y}`);
      assert.ok(Math.abs(at.lean) <= 6, `${gait} leans too far: ${at.lean}`);
      moved ||= Math.abs(at.y) > 0.005 || Math.abs(at.lean) > 0.5 || (i % 50 && Math.abs(at.x - i / 200) > 0.05);
      x = at.x;
    }
    assert.ok(moved, `${gait} is a plain glide`);
  }
  assert.strictEqual(gaitAt(null, 0.5), null); // no gait: the scene's own ease
  assert.deepStrictEqual({ ...gaitAt("hop", 2) }, { ...gaitAt("hop", 1) }); // past the end: at the bowl
});

test("the ways differ from each other", () => {
  const trace = (gait) => Array.from({ length: 21 }, (_, i) => {
    const at = gaitAt(gait, i / 20);
    return [at.x.toFixed(3), at.y.toFixed(3), at.lean.toFixed(2)].join(",");
  }).join(" ");
  const traces = Object.keys(GAITS).map(trace);
  assert.strictEqual(new Set(traces).size, traces.length);
});

test("the feed scene walks with it, fits the walk before the first bite, and a glide is as before", () => {
  const feed = grab(/\n  feed: \{[\s\S]*?\n  \},\n  \/\//);
  assert.match(feed, /: GAIT_OF\[s\.speciesId\] \?\? null;/);
  assert.match(feed, /sc\.walkFrom = !sc\.gait \? \(v === "B" \? 600 : 450\)/); // the old start for a glide
  assert.match(feed, /gaitAt\(sc\.gait, ramp\(sc\.walkFrom, sc\.gate\)\)/); // done by the gate
  assert.match(feed, /walk \? walk\.x : ease\(sc\.walkFrom, sc\.gate\)/);
});
