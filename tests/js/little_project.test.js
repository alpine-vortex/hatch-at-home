// The pet's little project (daily-variety 7a): out on about 3 days in 7 per device, never two
// running; its stage follows the part of the day (the small hours are the evening before's); one
// project per world, its art in ui/; the card's sync (what hides it), the afternoon beat's line, and
// the floor spot left of the pet. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const fs = require("fs");
const path = require("path");

const src = require("./card-source");
const { world } = require("./timer_trace");

const UI = path.join(__dirname, "../../custom_components/virtual_pet/frontend/ui");
const worlds = JSON.parse(fs.readFileSync(path.join(__dirname, "../../custom_components/virtual_pet/frontend/worlds.json"), "utf8"));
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
  grab(/\nconst PROJECTS = \{[\s\S]*?\n\};\n/),
  grab(/\nconst PROJECT_STAGE = [^\n]*\n/),
  grab(/\nconst PROJECT_WEEKS = [^\n]*\n/),
  grab(/\nfunction projectDay\([\s\S]*?\n\}\n/),
  grab(/\nfunction projectAt\([\s\S]*?\n\}\n/),
].join("");
const ctx = { Date, Math, globalThis: {} };
vm.runInNewContext(`${pure}\nObject.assign(this, { PROJECTS, projectDay, projectAt });`, ctx);
const { PROJECTS, projectDay, projectAt } = ctx;
const DEVICES = ["d1", "a9f3c0", "kitchen-tablet", ""];
const at = (n, h = 9) => new Date(2027, 0, 11 + n, h, 0); // day n from Monday 11 Jan 2027

test("projectDay: about 3 days in 7 over 70 days, never two running, the same all day", () => {
  for (const device of DEVICES) {
    const on = Array.from({ length: 70 }, (_, n) => projectDay(device, at(n)));
    const count = on.filter(Boolean).length;
    assert.ok(count >= 28 && count <= 32, `${device}: ${count} of 70`);
    for (let n = 1; n < 70; n++) assert.ok(!(on[n] && on[n - 1]), `${device}: two running at day ${n}`);
    for (let n = 0; n < 70; n++) assert.strictEqual(projectDay(device, at(n, 23)), on[n], `${device}: day ${n} late`);
  }
  // Over a long run it is 3 in 7 exactly (each 7-day cycle has 3), and two pets are not in step.
  const long = Array.from({ length: 700 }, (_, n) => projectDay("d1", at(n))).filter(Boolean).length;
  assert.strictEqual(long, 300);
  const a = Array.from({ length: 70 }, (_, n) => projectDay("d1", at(n)));
  const b = Array.from({ length: 70 }, (_, n) => projectDay("kitchen-tablet", at(n)));
  assert.notDeepStrictEqual(a, b);
  // The days move week to week (not one fixed weekday pattern).
  const weeks = new Set();
  for (let wk = 0; wk < 10; wk++) weeks.add(a.slice(wk * 7, wk * 7 + 7).join());
  assert.ok(weeks.size > 1, "the same days every week");
});

test("projectAt: its stage follows the slot; the small hours are the evening before's; off days none", () => {
  const device = "d1";
  const n = Array.from({ length: 14 }, (_, i) => i).find((i) => projectDay(device, at(i)));
  const off = Array.from({ length: 14 }, (_, i) => i).find((i) => !projectDay(device, at(i)) && !projectDay(device, at(i - 1)));
  const stage = (slot, h) => projectAt("woodland", device, slot, at(n, h))?.stage ?? null;
  assert.deepStrictEqual([stage("morning", 9), stage("afternoon", 13), stage("evening", 19)], [1, 2, 3]);
  assert.strictEqual(projectAt("woodland", device, "afternoon", at(off, 13)), null);
  // 02:00 the next day: still today's, finished (whatever the next day is).
  assert.deepStrictEqual({ ...projectAt("woodland", device, "morning", at(n + 1, 2)) },
    { id: "twig_den", stage: 3, art: "project_woodland_3" });
  // 02:00 after a day off: nothing, even if the new day is a project day.
  assert.strictEqual(projectAt("woodland", device, "morning", at(off + 1, 2)), null);
  // 05:00 on: the new day's own (begun, or none).
  const five = projectAt("woodland", device, "morning", at(n + 1, 5));
  assert.strictEqual(five, projectDay(device, at(n + 1)) ? five : null);
  if (five) assert.strictEqual(five.stage, 1);
  // A world with none, and the day pinned by the card's own `on`.
  assert.strictEqual(projectAt("ocean", device, "evening", at(n, 19)), null);
  assert.strictEqual(projectAt("woodland", device, "evening", at(off, 19), () => true).stage, 3);
  assert.strictEqual(projectAt("woodland", device, "evening", at(n, 19), () => false), null);
});

test("one project per world, its three stages' art in ui/ (project_<world>_<n>.png)", () => {
  assert.deepStrictEqual(Object.keys(PROJECTS).sort(), Object.keys(worlds).sort());
  for (const [key, list] of Object.entries(PROJECTS)) {
    assert.strictEqual(list.length, 1, key);
    for (const [slot, n] of [["morning", 1], ["afternoon", 2], ["evening", 3]]) {
      const p = projectAt(key, "d1", slot, at(0, 12), () => true);
      assert.strictEqual(p.art, `project_${key}_${n}`);
      assert.ok(fs.existsSync(path.join(UI, `${p.art}.png`)), `${p.art}.png`);
    }
  }
  const ids = Object.values(PROJECTS).flat().map((p) => p.id);
  assert.strictEqual(new Set(ids).size, ids.length);
});

// ---- The card's sync, on a fake slide ----
const sync = grab(/\n {2}_projectSync\(s\) \{[\s\S]*?\n {2}\}\n/);
function synced(slide = {}, { owned = false, basket = false, project = { id: "twig_den", stage: 2, art: "project_woodland_2" } } = {}) {
  const attrs = {};
  const img = { style: { display: "none" }, dataset: {}, getAttribute: (k) => attrs[k], setAttribute: (k, v) => { attrs[k] = v; } };
  const s = { project: img, species: { name: "Robin" }, ...slide };
  const card = vm.runInNewContext(`const BASE = "b", VERSION = "v"; (class { ${sync} })`);
  const c = Object.assign(new card(), { _owned: () => owned, _project: () => project, _basketShows: () => basket });
  c._projectSync(s);
  return { s, img, attrs };
}

test("_projectSync: shown at its stage; none on an egg, a scene, a game, a link, an empty or reloading slide", () => {
  const on = synced();
  assert.strictEqual(on.img.style.display, "");
  assert.strictEqual(on.attrs.src, "b/ui/project_woodland_2.png?v=v");
  assert.strictEqual(on.img.dataset.stage, "2");
  assert.strictEqual(on.s.projectOn.id, "twig_den");
  for (const slide of [{ egg: true }, { scene: {} }, { linking: true }, { empty: true }, { reloading: true }, { pendingArt: true }, { species: null }]) {
    const off = synced(slide);
    assert.strictEqual(off.img.style.display, "none", JSON.stringify(slide));
    assert.strictEqual(off.s.projectOn, null);
  }
  assert.strictEqual(synced({}, { owned: true }).img.style.display, "none");
  assert.strictEqual(on.img.dataset.side, "left");
  // Its spot held for a while: the sitter or your party's props, on either side.
  const screen = (party) => ({ querySelector: (sel) => (party && sel === ".yparty" ? {} : null) });
  const home = (left, right, hidden = false) => ({ layer: { hidden }, spots: [{ id: left }, { id: right }] });
  const season = (cls) => ({ querySelector: (sel) => (cls && sel.split(", ").includes(`.${cls}`) ? {} : null) });
  const hidden = (slide, opts) => {
    const r = synced(slide, opts);
    return r.img.style.display === "none" && r.s.projectOn === null;
  };
  assert.ok(hidden({ sitter: { mood: "content" } }));
  assert.ok(hidden({ screen: screen(true) }));
  assert.ok(hidden({ habitatHome: home("hideout", null), sitter: { mood: "content" } }));
  // A left furnishing moves the project right, or to the ledge when both spots are busy.
  const right = synced({ habitatHome: home("hideout", null) });
  assert.deepStrictEqual([right.img.style.display, right.img.dataset.side], ["", "right"]);
  assert.equal(synced({ habitatHome: home("hideout", "cup") }).img.dataset.side, "ledge");
  // Earned species play pieces live on the right. A new round with no finish leaves it free.
  const together = { view: { tier: 1 } };
  assert.equal(synced({ habitatHome: home("hideout", null), together }).img.dataset.side, "ledge");
  assert.strictEqual(synced({ together }).img.dataset.side, "left");
  assert.strictEqual(synced({ habitatHome: home("hideout", null), together: { view: { tier: 0 } } }).img.dataset.side, "right");
  assert.equal(synced({ habitatHome: home("hideout", null), seasonBox: season("lantern") }).img.dataset.side, "ledge");
  assert.equal(synced({ habitatHome: home("hideout", null), seasonBox: season("sweet") }).img.dataset.side, "ledge");
  assert.equal(synced({ habitatHome: home("hideout", null) }, { basket: true }).img.dataset.side, "ledge");
  for (const [slide, opts] of [[{ habitatHome: home(undefined, "cup") }], [{ habitatHome: home("hideout", null, true) }],
    [{ seasonBox: season("lantern") }], [{}, { basket: true }], [{ screen: screen(false) }]]) {
    const r = synced(slide, opts);
    assert.deepStrictEqual([r.img.style.display, r.img.dataset.side], ["", "left"], JSON.stringify(slide));
  }
  assert.doesNotThrow(() => synced({ project: undefined })); // a deferred slide: nothing built yet
});

test("_projectSync runs from _renderSlide and every _tick (a slot turning on a wall tablet), with no timer of its own", () => {
  assert.match(grab(/\n {2}_tick\(\) \{[\s\S]*?\n {2}\}\n/), /this\._projectSync\(s\)/);
  assert.match(grab(/\n {2}_renderSlide\(s\) \{[\s\S]*?\n {2}\}\n/), /this\._projectSync\(s\)/);
  assert.doesNotMatch(sync, /_later|_hold|setTimeout|setInterval/);
});

test("the spot: beside the pet's box (left, or right), early in the screen, yielding to what takes it", () => {
  const css = grab(/\n {2}\.screen \.project \{[^\n]*\n/);
  const left = Number(css.match(/left: ([\d.]+)%/)[1]);
  const width = Number(css.match(/width: ([\d.]+)%/)[1]);
  assert.ok(left + width < 26.75, `${left} + ${width} reaches the pet's box (26.75%)`);
  const right = grab(/\n {2}\.screen \.project\[data-side="right"\] \{[^\n]*\n/);
  assert.ok(100 - Number(right.match(/right: ([\d.]+)%/)[1]) - width > 73.25, "the right one reaches the pet's box (73.25%)");
  const porthole = grab(/\n {2}\.porthole \.screen \.project \{[^\n]*\n/);
  // The porthole's --edge is 12%: 3% + 7.2% in, then its width, on either side.
  assert.ok(3 + 12 * Number(porthole.match(/--edge, 0%\) \* ([\d.]+)/)[1]) + Number(porthole.match(/width: ([\d.]+)%/)[1]) < 26.75);
  assert.match(grab(/\n {2}\.porthole \.screen \.project\[data-side="right"\] \{[^\n]*\n/), /right: calc\(3% \+ var\(--edge, 0%\) \* \.6\)/);
  const yields = grab(/\n {2}\.screen:has\(> \.sitter[\s\S]*?\{ opacity: 0; \}\n/);
  for (const k of [".sitter", ".yparty", ".vis.walk.ltr", ".habitat-spot:first-child", ".vis.walk.rtl", "> .basket:not([hidden])",
    ".habitat-spot:nth-child(2)", '.project[data-side="right"]', '.project[data-side="left"]']) assert.ok(yields.includes(k), k);
  const html = grab(/<img class="bg" alt="">[\s\S]*?<div class="season">/);
  assert.match(html, /<img class="project"/, "before the season, the poops and the pet");
});

// ---- The afternoon beat's line (_afternoonBeat), on stubs ----
const LINES = vm.runInNewContext(`(${grab(/\nconst AFTERNOON_LINES = (\{[\s\S]*?\n\});/).replace(/^\nconst \w+ = /, "").replace(/;$/, "")})`);
const NAG = /\b(still|again|why|never|pleas\w*|sad|cry|alone|forgot\w*)\b/i;

test("each project has an afternoon line within the copy rules", () => {
  for (const { id } of Object.values(PROJECTS).flat()) {
    const line = LINES.project[id];
    assert.ok(line, id);
    assert.ok([...line].length <= 40, line);
    assert.ok(!line.includes("?") && !NAG.test(line), line);
  }
});

function beat({ stage = "adult", wish = null, projectOn = { id: "reed_raft", stage: 2 }, used = [] } = {}) {
  const spent = new Set(used);
  const w = world({
    methods: ["_afternoonBeat", "_bitKey"],
    returns: {
      _daySlot: "afternoon", _state: { state: stage, attributes: { wish } }, _basketCount: 0, _dayBits: [],
      _wishLine: ["I wish we could play a game today!", "play a game together"], _wishSaid: "I wish we could play a game today!",
      _persona: stage === "teen" || stage === "adult" ? { afternoon: ["a lazy sort of afternoon ♪"] } : null,
      _fresh: "x", _babySet: null,
    },
    globals: {
      usedToday: (k) => spent.has(k), AFTERNOON_LINES: LINES, turnPick: (l) => l[0],
      turnNow: () => new Date(2027, 0, 11, 13), turnHash: (t) => t.length, pick: (l) => l[0],
    },
    slide: () => ({ ids: { device: "d1" }, house: {}, projectOn }),
  });
  return w.card._afternoonBeat(w.slide, [], false);
}

test("_afternoonBeat: the project's line after the wish, before the type's; grown pets only; only while it shows", () => {
  const b = beat();
  assert.deepStrictEqual([b.id, b.text, [...b.keys]], ["afternoon:project", LINES.project.reed_raft, ["beat-afternoon-d1"]]);
  assert.strictEqual(beat({ wish: { kind: "play", open: true } }).id, "afternoon:wish");
  assert.strictEqual(beat({ projectOn: null }).id, "afternoon:type");
  assert.strictEqual(beat({ stage: "child", projectOn: { id: "reed_raft", stage: 2 } }), null);
  assert.strictEqual(beat({ projectOn: { id: "unknown", stage: 2 } }).id, "afternoon:type");
});
