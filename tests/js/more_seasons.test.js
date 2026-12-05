// New year, spring and summer (daily-variety 7c, docs/plan-2026-12-05-more-seasons.md) as pure
// functions: node --test tests/js. The windows and their boundary days, a leap year, every art
// name each season uses resolving to a file in ui/, a costume for every species, and the copy
// rules (<= 40 characters, no question, none of the no-nag words). Pieces read from the card.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const src = require("./card-source");
const slice = (from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `${from} .. ${to}`);
  return src.slice(a, b);
};
const named = slice("const NAMED_KEY", "// The four tones");
const seasons = slice("const SEASONS = [", "const HEAD_TOPS");
const now = slice("function seasonNow(", "\n}\n") + "\n}\n";
const store = new Map();
const ctx = {
  Intl, Math,
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
  pick: (list) => list[0],
};
vm.runInNewContext(`${named}\n${seasons}\n${now}\nObject.assign(this, { SEASONS, seasonNow, seasonArt, seasonLines, FESTIVAL_NAMES, unnamed });`, ctx);
const { SEASONS, seasonNow, seasonArt, FESTIVAL_NAMES, unnamed } = ctx;
const NEW = ["newyear", "spring", "summer"];
const byKey = (k) => SEASONS.find((x) => x.key === k);
const key = (y, m, d) => seasonNow({}, new Date(y, m - 1, d, 12))?.key || "-";
const UI = path.join(__dirname, "../../custom_components/virtual_pet/frontend/ui");
const SPRITES = path.join(__dirname, "../../custom_components/virtual_pet/frontend/sprites");

test("the windows, boundary day by boundary day", () => {
  const want = [
    [2026, 12, 31, "winter"], [2027, 1, 1, "newyear"], [2027, 1, 7, "newyear"], [2027, 1, 8, "-"],
    [2027, 3, 19, "-"], [2027, 3, 20, "spring"], [2027, 5, 20, "spring"], [2027, 5, 21, "-"],
    [2027, 6, 20, "-"], [2027, 6, 21, "summer"], [2027, 8, 31, "summer"], [2027, 9, 1, "-"],
    [2027, 10, 19, "-"], [2027, 10, 20, "halloween"],
  ];
  for (const [y, m, d, k] of want) assert.strictEqual(key(y, m, d), k, `${y}-${m}-${d}`);
});

test("a leap year: 29 February is no season, the windows hold", () => {
  assert.strictEqual(key(2028, 2, 29), "-");
  assert.strictEqual(key(2028, 3, 19), "-");
  assert.strictEqual(key(2028, 3, 20), "spring");
  assert.strictEqual(key(2028, 1, 1), "newyear");
  assert.strictEqual(key(2028, 1, 8), "-");
  assert.strictEqual(key(2028, 8, 31), "summer");
});

test("each new season has its treat on its first day; no countdown; no deco art of its own", () => {
  const first = { newyear: [1, 1], spring: [3, 20], summer: [6, 21] };
  for (const k of NEW) {
    const s = byKey(k);
    assert.deepStrictEqual([...s.treat], first[k], k);
    assert.deepStrictEqual([...s.from], first[k], k);
    assert.strictEqual(s.countdown, undefined, k);
    assert.strictEqual(s.deco, false, k);
  }
  assert.strictEqual(byKey("newyear").visitor, undefined); // confetti instead
  assert.strictEqual(byKey("newyear").confetti, true);
  assert.strictEqual(byKey("spring").visitor.walk, true);
  assert.strictEqual(byKey("summer").visitor.walk, true);
  for (const k of ["spring", "summer"]) assert.strictEqual(byKey(k).flyer.dayOnly, true, k);
});

test("seasonArt: own art by key, a borrowed one as ui/<name>", () => {
  assert.strictEqual(seasonArt({ key: "winter" }, "mug"), "season_winter_mug");
  assert.strictEqual(seasonArt({ key: "newyear" }, "ui/party_bunting"), "party_bunting");
});

test("every art name of every season is a file in ui/", () => {
  const missing = [];
  for (const s of SEASONS) {
    const names = [...(s.lanterns || []), ...(s.costumes || []).map((c) => c.art), ...(s.flyer?.art || []),
      ...(s.visitor?.art || []), ...(s.nightFlyer ? [s.nightFlyer.art].flat() : [])];
    for (const n of ["corner", "sweet", "snack"]) if (s[n]) names.push(s[n]);
    if (s.bunting) names.push(s.bunting === true ? "bunting" : s.bunting);
    if (s.leaves) names.push(...(s.leaves === true ? ["leaf_1", "leaf_2", "leaf_3"] : s.leaves));
    if (s.deco !== false) names.push("deco");
    for (const n of names) if (!fs.existsSync(path.join(UI, `${seasonArt(s, n)}.png`))) missing.push(`${s.key}: ${n}`);
  }
  assert.deepStrictEqual(missing, []);
});

test("every species has at least one costume in each new season (no fallback hat)", () => {
  const species = fs.readdirSync(SPRITES).filter((d) => fs.existsSync(path.join(SPRITES, d, "species.json")));
  assert.ok(species.length > 20);
  for (const k of NEW) {
    for (const sp of species) {
      assert.ok(byKey(k).costumes.some((c) => !c.skip?.includes(sp)), `${k}: ${sp}`);
    }
  }
});

test("the new seasons' copy keeps the copy rules", () => {
  const NAG = /\b(still|again|why|never|pleas\w*|sad|cry|alone|forgot\w*)\b/i; // scripts/copy-scan.js's
  for (const k of NEW) {
    const s = byKey(k);
    const all = [...s.lines, s.treatLine, s.treatSay, ...s.snackLines, ...(s.visitor ? [s.visitor.startle, ...s.visitor.greet] : [])];
    assert.ok(all.length >= 10, `${k}: ${all.length}`);
    for (const line of all) {
      assert.ok([...line].length <= 40, `${k}: ${line}`);
      assert.ok(!line.includes("?"), `${k}: ${line}`);
      assert.ok(!NAG.test(line), `${k}: ${line}`);
      assert.ok(!/!!!|\d/.test(line), `${k}: ${line}`);
    }
    // Only "new year" may name a day; spring and summer name no holiday at all.
    if (k !== "newyear") assert.ok(all.every((x) => !FESTIVAL_NAMES.test(x)), k);
    assert.ok(unnamed(s.lines, false).length >= 3, k); // holiday names off: lines left
  }
});

test("spring's and summer's treat lines don't echo the server's first-day lines", () => {
  const start = vm.runInNewContext(`(${slice("const SEASON_START_LINES = ", "\n};\n").replace("const SEASON_START_LINES = ", "")}\n})`);
  for (const k of ["spring", "summer"]) {
    const s = byKey(k);
    for (const line of [s.treatLine, ...s.lines]) assert.ok(!start[k].includes(line), `${k}: ${line}`);
  }
});
