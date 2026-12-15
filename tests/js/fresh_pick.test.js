// freshPick (daily-variety slice 1): a live line with a memory. Never one of the last
// `keep` picks for a key on this browser; the ring is indices in localStorage
// (`hatch-bag-<key>`), never text; in memory without storage; pruned with the day keys.
// The today bit (todayBitAvoid / todayBitTold) rides the same rules. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const world = [
  grab(/\nconst turnNow = [^\n]*\n/),
  grab(/\nconst dayOrdinal = [^\n]*\n/),
  grab(/\nconst TODAY_BIT_PREFIX = [\s\S]*?\nfunction todayBitTold\([\s\S]*?\n\}\n/),
  grab(/\nconst BAG_PREFIX = [\s\S]*?\nfunction freshPick\([\s\S]*?\n\}\n/),
  grab(/\nconst OPENING_PREFIX = [^\n]*\n/),
  grab(/\nconst PRUNE_DAYS = [^\n]*\n/),
  grab(/\nconst DATED_KEY = [^\n]*\n/),
  grab(/\nfunction pruneDatedKeys\([\s\S]*?\n\}\n/),
].join("");

// A browser's storage, shared across "page loads" (each load is a fresh vm: fresh module state).
function storage() {
  const map = new Map();
  return {
    map,
    get length() { return map.size; },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}
const broken = {
  get length() { throw new Error("denied"); },
  key() { throw new Error("denied"); },
  getItem() { throw new Error("denied"); },
  setItem() { throw new Error("denied"); },
  removeItem() { throw new Error("denied"); },
};
function load(localStorage) {
  const ctx = { localStorage, Date, Math, JSON };
  vm.runInNewContext(`${world}\nObject.assign(this, { freshPick, todayBitAvoid, todayBitTold, pruneDatedKeys, BAG_RING });`, ctx);
  return ctx;
}

const LISTS = [["a", "b"], ["a", "b", "c"], ["a", "b", "c", "d"], Array.from({ length: 9 }, (_, i) => `l${i}`)];

test("no repeat within keep (default min(3, n - 1)), over many picks, every line in use", () => {
  for (const list of LISTS) {
    const { freshPick } = load(storage());
    const keep = Math.min(3, list.length - 1);
    const run = Array.from({ length: 300 }, () => freshPick("dev|idle", list));
    for (let i = 1; i < run.length; i++) {
      const recent = run.slice(Math.max(0, i - keep), i);
      assert.ok(!recent.includes(run[i]), `${list.length}: ${run[i]} within ${keep} at ${i}`);
    }
    assert.deepStrictEqual([...new Set(run)].sort(), [...list].sort(), `${list.length}: all in use`);
  }
});

test("an explicit keep is honoured, capped below the list's distinct lines", () => {
  const { freshPick } = load(storage());
  const list = ["a", "b", "c", "d", "e"];
  const run = Array.from({ length: 200 }, () => freshPick("k", list, 1));
  for (let i = 1; i < run.length; i++) assert.notStrictEqual(run[i], run[i - 1]);
  const all = Array.from({ length: 200 }, () => freshPick("k2", list, 99)); // keep 4: a fixed rotation of 5
  for (let i = 5; i < all.length; i++) assert.strictEqual(all[i], all[i - 5]);
});

test("a 1-item list (and an empty one) gives its item and touches no storage", () => {
  const store = storage();
  const { freshPick } = load(store);
  assert.strictEqual(freshPick("one", ["only"]), "only");
  assert.strictEqual(freshPick("one", ["only"]), "only");
  assert.strictEqual(freshPick("none", []), undefined);
  assert.strictEqual(freshPick("none", null), undefined);
  assert.strictEqual(store.map.size, 0);
});

test("a 2-item list alternates", () => {
  const { freshPick } = load(storage());
  const run = Array.from({ length: 20 }, () => freshPick("two", ["x", "y"]));
  for (let i = 1; i < run.length; i++) assert.notStrictEqual(run[i], run[i - 1]);
});

test("a line listed twice (a weight) is still never said twice running", () => {
  const { freshPick } = load(storage());
  const list = ["hello", "hi hi!", "hello"];
  const run = Array.from({ length: 100 }, () => freshPick("greet", list));
  for (let i = 1; i < run.length; i++) assert.notStrictEqual(run[i], run[i - 1], `at ${i}`);
});

test("the ring survives a reload: a fresh page with the same storage still avoids the last picks", () => {
  const store = storage();
  const list = ["a", "b", "c", "d", "e", "f"];
  let last = [];
  for (let page = 0; page < 40; page++) {
    const { freshPick } = load(store); // a reload: new module state, the same localStorage
    const said = freshPick("dev|greet", list);
    assert.ok(!last.includes(said), `page ${page}: ${said} after ${last}`);
    last = [...last, said].slice(-3);
  }
});

test("the ring holds indices and a day, never text, under hatch-bag-<key>", () => {
  const store = storage();
  const { freshPick, BAG_RING } = load(store);
  const list = ["morning, Sam!", "Sam!! hi!", "oh hey, Sam... ♪", "secret words"];
  for (let i = 0; i < 20; i++) freshPick("dev1|greet|named|base|", list);
  assert.deepStrictEqual([...store.map.keys()], ["hatch-bag-dev1|greet|named|base|"]);
  const raw = store.map.get("hatch-bag-dev1|greet|named|base|");
  for (const line of list) assert.ok(!raw.includes(line), raw);
  assert.ok(!/Sam|secret/.test(raw), raw);
  const kept = JSON.parse(raw);
  assert.deepStrictEqual(Object.keys(kept).sort(), ["r", "t"]);
  assert.strictEqual(kept.t, Math.floor(Date.now() / 864e5));
  assert.ok(kept.r.length <= BAG_RING && kept.r.every((i) => Number.isInteger(i) && i >= 0 && i < list.length), raw);
});

test("a list that got shorter drops the indices past its end", () => {
  const store = storage();
  store.setItem("hatch-bag-k", JSON.stringify({ t: 1, r: [7, 8, 9] }));
  const { freshPick } = load(store);
  const run = Array.from({ length: 30 }, () => freshPick("k", ["a", "b", "c"]));
  for (let i = 1; i < run.length; i++) assert.notStrictEqual(run[i], run[i - 1]);
  assert.ok(JSON.parse(store.getItem("hatch-bag-k")).r.every((i) => i < 3));
});

test("without storage: in memory for the page's life, and nothing thrown", () => {
  const page = load(broken);
  const list = ["a", "b", "c", "d"];
  const run = Array.from({ length: 100 }, () => page.freshPick("k", list));
  for (let i = 1; i < run.length; i++) assert.ok(!run.slice(Math.max(0, i - 3), i).includes(run[i]), `at ${i}`);
  const noStore = load(undefined); // no localStorage at all
  const two = Array.from({ length: 10 }, () => noStore.freshPick("k", ["x", "y"]));
  for (let i = 1; i < two.length; i++) assert.notStrictEqual(two[i], two[i - 1]);
});

test("pruned with the day keys: a ring unused for PRUNE_DAYS goes, a recent one and others stay", () => {
  const store = storage();
  const today = Math.floor(Date.now() / 864e5);
  store.setItem("hatch-bag-old", JSON.stringify({ t: today - 20, r: [1] }));
  store.setItem("hatch-bag-new", JSON.stringify({ t: today - 2, r: [1] }));
  store.setItem("hatch-bag-junk", "not json");
  store.setItem("hatch-todaybit-old", JSON.stringify({ t: today - 30, h: 1, a: null }));
  store.setItem("hatch-todaybit-new", JSON.stringify({ t: today, h: 1, a: null }));
  store.setItem("hatch-opening-d1|morning", JSON.stringify({ t: today - 15, id: "flair" })); // daily-variety 2
  store.setItem("hatch-opening-d1|evening", JSON.stringify({ t: today - 1, id: "dusk" }));
  store.setItem("hatch-shelf-x", "y");
  store.setItem("hatch-sky-d1-Mon Jan 04 2021", "1");
  load(store).pruneDatedKeys();
  assert.deepStrictEqual([...store.map.keys()].sort(), ["hatch-bag-new", "hatch-opening-d1|evening", "hatch-shelf-x", "hatch-todaybit-new"]);
});

test("the today bit: yesterday's bit is avoided all of today, and a day with none frees it", () => {
  const store = storage();
  const { todayBitAvoid, todayBitTold } = load(store);
  assert.strictEqual(todayBitAvoid("d1", 100), null);
  todayBitTold("d1", 42, 100); // day 100 told the sunset (42)
  assert.strictEqual(todayBitAvoid("d1", 100), null, "the day it was told: nothing was avoided");
  assert.strictEqual(todayBitAvoid("d1", 101), 42, "the next day avoids it");
  todayBitTold("d1", null, 101); // day 101: the type's line
  assert.strictEqual(todayBitAvoid("d1", 101), 42, "still avoided later the same day (the status page agrees)");
  assert.strictEqual(todayBitAvoid("d1", 102), null, "free again the day after");
  todayBitTold("d1", 42, 102);
  assert.strictEqual(todayBitAvoid("d1", 104), null, "a gap of a day: nothing to avoid");
  assert.strictEqual(todayBitAvoid("d2", 103), null, "per device");
  const raw = store.getItem("hatch-todaybit-d1");
  assert.deepStrictEqual(JSON.parse(raw), { t: 102, h: 42, a: null });
  const page = load(broken); // no storage: in memory
  page.todayBitTold("d1", 7, 200);
  assert.strictEqual(page.todayBitAvoid("d1", 201), 7);
});

test("prefer: the pick stays in the preferred indices while one is free, else any free line", () => {
  const { freshPick } = load(storage());
  const list = ["base1", "base2", "own1", "own2", "own3"];
  const own = [2, 3, 4];
  const run = Array.from({ length: 60 }, () => freshPick("g", list, undefined, own));
  for (let i = 1; i < run.length; i++) assert.ok(!run.slice(Math.max(0, i - 3), i).includes(run[i]), `at ${i}`);
  // three own lines with keep 3: every fourth pick has to leave the pool
  assert.ok(run.some((x) => x.startsWith("base")) && run.some((x) => x.startsWith("own")));
  const first = load(storage()).freshPick("h", list, undefined, own);
  assert.ok(first.startsWith("own"), first);
});

test("storage that reads but won't write (full, private mode): the ring lives in memory", () => {
  const store = storage();
  store.setItem = () => { throw new Error("quota"); };
  const page = load(store);
  const run = Array.from({ length: 60 }, () => page.freshPick("k", ["a", "b", "c", "d"]));
  for (let i = 1; i < run.length; i++) assert.ok(!run.slice(Math.max(0, i - 3), i).includes(run[i]), `at ${i}`);
  page.todayBitTold("d1", 9, 300);
  assert.strictEqual(page.todayBitAvoid("d1", 301), 9);
});

test("memory wins over stale readable storage after a write fails", () => {
  const store = storage();
  store.setItem("hatch-bag-k", JSON.stringify({ t: 1, r: [0] }));
  store.setItem("hatch-todaybit-d1", JSON.stringify({ t: 299, h: 1, a: null }));
  store.setItem = () => { throw new Error("quota"); };
  const page = load(store);

  const random = Math.random;
  try {
    Math.random = () => 0;
    assert.strictEqual(page.freshPick("k", ["a", "b"]), "b");
    assert.strictEqual(page.freshPick("k", ["a", "b"]), "a", "the new ring overrides the stale readable ring");
  } finally {
    Math.random = random;
  }
  page.todayBitTold("d1", 9, 300);
  assert.strictEqual(page.todayBitAvoid("d1", 301), 9, "the newer told bit overrides the stale record");
});

test("a ring cleared from storage is gone (memory holds only what storage refused)", () => {
  const store = storage();
  const page = load(store);
  for (let i = 0; i < 5; i++) page.freshPick("k", ["a", "b", "c", "d"]);
  store.map.clear();
  const r = Math.random;
  try {
    Math.random = () => 0; // first free index: 0 only if the ring is empty
    assert.strictEqual(page.freshPick("k", ["a", "b", "c", "d"]), "a");
  } finally {
    Math.random = r;
  }
});
