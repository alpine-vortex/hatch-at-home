// UX audit 2026-12-23, U8 and U9. U8: the settings sheet was 883 px of rows in a window 149 to 204 px
// high. It folds now: each heading is a button, one section is open at a time, and the sheet opens as
// its headings. U9: what "my day", "baby talk", "big text" and "birthday on my phone" do was told to a
// screen reader only; each has a line under its row.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");
const src = require("./card-source");
const { world } = require("./timer_trace");

// A method's text: from its first line to the next method's (two spaces, a name, its arguments, a brace).
const method = (name) => {
  const a = src.indexOf(`\n  ${name}(`);
  assert.ok(a >= 0, `the card still has ${name}`);
  const rest = src.slice(a + 1);
  const next = rest.slice(1).search(/\n  (?:async )?[_a-zA-Z]\w*\([^)\n]*\) \{\n/);
  return next < 0 ? rest : rest.slice(0, next + 1);
};
const settings = method("_renderSettings");

// A child of the status box: its classes, and aria-expanded for a heading.
const child = (cls, expanded) => {
  const set = new Set(cls.split(" "));
  return { cls: set, matches: (q) => q.split(",").some((one) => set.has(one.trim().slice(1))),
    getAttribute: (k) => (k === "aria-expanded" ? String(expanded) : null),
    classList: { toggle: (c, on) => (on ? set.add(c) : set.delete(c)) } };
};

test("a shut heading's rows are hidden up to the next heading; the band and the build note always show", () => {
  const w = world({ methods: ["_settingsFold"] });
  const kids = [child("shead"), child("sec secfold", false), child("ssub"), child("row srow"), child("shellnote swnote"),
    child("sec secfold", true), child("row srow"), child("shellnote nophone"), child("wlink addshell"),
    child("sec secfold", false), child("row srow"), child("shellnote sharednote"), child("shellnote buildnote")];
  w.slide.status = { children: kids };
  w.card._settingsFold(w.slide);
  assert.deepStrictEqual(kids.map((k) => k.cls.has("fold")),
    [false, false, true, true, true, false, false, false, false, false, true, true, false]);
  // Opened: the class comes off again.
  kids[1].getAttribute = () => "true";
  w.card._settingsFold(w.slide);
  assert.deepStrictEqual(kids.slice(2, 5).map((k) => k.cls.has("fold")), [false, false, false]);
});

test("the sheet has four folding headings, each a button that says whether it is open", () => {
  for (const key of ["screen", "you", "pet", "shared"]) assert.match(settings, new RegExp(`sec\\("${key}", `), key);
  assert.strictEqual((settings.match(/\bsec\("pet", /g) || []).length, 2, "the pet's heading, personal and shared");
  assert.match(settings, /<button class="sec secfold" data-sec="\$\{key\}" data-focus="sec-\$\{key\}" aria-expanded="\$\{unfolded\(key\)\}">/);
  assert.doesNotMatch(settings, /<div class="sec">/, "no plain heading is left on the sheet");
});

test("the gear opens the sheet with every section shut; a sheet drawn without the gear shows them all", () => {
  assert.match(method("_gearLink"), /s\.settings = true;\n\s+s\.fold = null;/);
  const unfolded = vm.runInNewContext(`(s) => ${/const unfolded = (\(key\) => [^;]+);/.exec(settings)[1]}`);
  assert.deepStrictEqual(["screen", "you"].map(unfolded({ fold: null })), [false, false]);
  assert.deepStrictEqual(["screen", "you"].map(unfolded({ fold: "you" })), [false, true]);
  assert.deepStrictEqual(["screen", "you"].map(unfolded({ fold: "all" })), [true, true]);
  assert.deepStrictEqual(["screen", "you"].map(unfolded({})), [true, true]);
});

test("a heading opens its section and shuts the other; a tap on the open one shuts it", () => {
  assert.match(settings, /s\.fold = s\.fold === key \? null : key;/);
  assert.match(settings, /this\._settingsFold\(s\);/);
});

test("a shut row takes no room, and a heading is 44 px to tap", () => {
  assert.match(src, /\.screen \.status > \.fold \{ display: none !important; \}/);
  assert.match(src, /\.secfold \{[^}]*min-height: 44px;/);
});

test("what a switch does is written under its row, in one short line", () => {
  const notes = vm.runInNewContext(`(${/const SWITCH_NOTES = (\{[\s\S]*?\});/.exec(src)[1]})`);
  assert.deepStrictEqual(Object.keys(notes), ["bigtext", "myday", "bdayphone", "babytalk"]);
  for (const [key, text] of Object.entries(notes)) {
    assert.ok(text.length <= 29, `${key}: one line at 300 px (${text.length})`);
    assert.strictEqual(text, text.toLowerCase(), `${key}: lowercase, as the page's other notes`);
    // The note comes right after its own switch's row in the sheet.
    assert.match(settings, new RegExp(`class="bell ${key}"[^\\n]*\\n?[^\\n]*swnote\\("${key}"\\)`), key);
  }
});

// ---- UX second pass 2026-12-23: V3, V16, V18 ----

test("V3: a redraw of the sheet on show keeps its scroll, and the sheet takes no scroll anchoring", () => {
  // Every row is drawn, then the shut ones fold: anchoring took that height off the scroll (315 px).
  assert.match(settings, /const top = s\.status\.querySelector\("\.secfold"\) \? s\.status\.scrollTop : null;\n\s*if \(!this\._setStatus\(s, html\)\) return;\n\s*this\._settingsFold\(s\);\n\s*if \(top !== null && s\.status\.scrollTop !== top\) s\.status\.scrollTop = top;/);
  assert.match(src, /\n  \.status:has\(\.secfold\) \{ overflow-anchor: none; \}/);
});

test("V16: back from the shell picker, and from \"add a shell\", the row that led there is halfway down with the focus", () => {
  const w = world({ methods: ["_settingsBackTo"] });
  const s = w.slide;
  let focused = null;
  let band = 150;
  s.status = { scrollTop: 0, getBoundingClientRect: () => ({ top: 100, bottom: 300 }),
    querySelector: (q) => (q === ".shead" ? { getBoundingClientRect: () => ({ bottom: band }) } : null) };
  const link = { focus: (o) => { focused = o; }, getBoundingClientRect: () => ({ top: 560, bottom: 604 }) };
  w.card._settingsBackTo(s, link);
  assert.deepStrictEqual({ ...focused }, { preventScroll: true });
  assert.strictEqual(s.status.scrollTop, 382, "the row's middle (582) at the box's middle (200)");
  w.card._settingsBackTo(s, null); // a sheet without the row: left where it is
  assert.strictEqual(s.status.scrollTop, 382);
  // A short screen: halfway would put the row's top (178) under the band (to 190): it stops 2 px clear.
  s.status.scrollTop = 0;
  band = 190;
  w.card._settingsBackTo(s, link);
  assert.strictEqual(s.status.scrollTop, 368, "the row's top (560) at the band's foot and 2 px (192)");
  const back = (cls, row) => new RegExp(`querySelector\\("\\.${cls}"\\)\\.addEventListener\\("click", \\(e\\) => \\{[\\s\\S]{0,420}?this\\._settingsBackTo\\(s, s\\.status\\.querySelector\\("\\.${row}"\\)\\);`);
  assert.match(src, back("pback", "shellrow"));
  assert.match(src, back("aback", "addshell"));
});

test("V18: a heading's mark is not part of its name", () => {
  assert.match(src, /\n  \.secfold::after \{ content: "›"; content: "›" \/ "";/);
});
