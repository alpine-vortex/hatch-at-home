// A retired parent's keepsake in the journal (parent summary 9) and the lay sheet's lines about the
// room and the activities. The card checks the record again: a shape or species it doesn't know draws
// nothing, and nothing from the record reaches the page unescaped. node --test tests/js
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
const method = (name) => grab(new RegExp(`\\n  (?:async )?${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`)).trim();
const catalog = fs.readFileSync(path.join(__dirname, "../../src/card/together-catalog.js"), "utf8");

// The card's own escape, copy table and keepsake method, with the catalog's titles and routes.
function load() {
  const ctx = {};
  vm.runInNewContext([
    catalog,
    grab(/\nconst JOURNAL_COPY = \{[\s\S]*?\n\};\n/),
    grab(/\nconst escape = [^\n]*\n|\nfunction escape\([\s\S]*?\n\}\n/),
    `const BASE = "/b", VERSION = "7";
     const WoodlandRules = { titles: { bird: "Weave a nest", otter: "Pocket stone" },
       routes: { bird: ["Twig", "Grass"], otter: ["Anvil", "Hammer"] } };
     const card = { ${method("_keepsakeHtml")} };
     this.card = card;`,
  ].join("\n"), ctx);
  return ctx.card;
}
const pieces = { gift: "forked_twig", alternate: "grass_loop", detail: "nest_rim" };
const record = (keepsake, species = "bird") => ({ species, keepsake });

test("the line names the activity and the route, in lower case, with the way it was chosen", () => {
  const card = load();
  const html = card._keepsakeHtml(record({ route: "B", tier: 2, preferred: true }), pieces);
  assert.match(html, /kept: weave a nest, grass \(its favourite\)/);
  assert.match(card._keepsakeHtml(record({ route: "A", tier: 1, preferred: false }), pieces), /twig \(its last\)/);
});

test("the pieces grow with the tier, the route's own first, and only known art files", () => {
  const card = load();
  const art = (k, p = pieces) => [...card._keepsakeHtml(record(k), p).matchAll(/ui\/bird_([a-z_]+)\.png/g)].map((m) => m[1]);
  assert.deepEqual(art({ route: "A", tier: 1 }), ["forked_twig"]);
  assert.deepEqual(art({ route: "B", tier: 1 }), ["grass_loop"]);
  assert.deepEqual(art({ route: "A", tier: 3 }), ["forked_twig", "nest_rim", "grass_loop"]);
  assert.deepEqual(art({ route: "B", tier: 2 }, { alternate: "../x", detail: "nest_rim" }), ["nest_rim"]);
  assert.match(card._keepsakeHtml(record({ route: "A", tier: 2 }), undefined), /kept: weave a nest/); // no art loaded
});

test("a record the card does not know draws nothing", () => {
  const card = load();
  for (const k of [undefined, null, "x", {}, { route: "C", tier: 1 }, { route: "A", tier: 0 }, { route: "A", tier: 4 },
    { route: "A", tier: 1.5 }, { route: "A", tier: "2" }, { route: "A" }]) {
    assert.equal(card._keepsakeHtml(record(k), pieces), "", JSON.stringify(k));
  }
  assert.equal(card._keepsakeHtml(record({ route: "A", tier: 1 }, "beetle"), pieces), ""); // no activity of its own
  assert.equal(card._keepsakeHtml(undefined, pieces), "");
});

test("another world's parent is drawn by its own activity, whatever world is on show", () => {
  const card = load();
  const html = card._keepsakeHtml(record({ route: "B", tier: 3, preferred: false }, "otter"), { gift: "stone_bed", alternate: "pebble_pair", detail: "anvil" });
  assert.match(html, /kept: pocket stone, hammer \(its last\)/);
  assert.match(html, /ui\/otter_pebble_pair\.png/);
});

test("nothing from the record is written as markup", () => {
  const card = load();
  const html = card._keepsakeHtml({ species: 'bird"><b>', keepsake: { route: "A", tier: 1 } }, pieces);
  assert.equal(html, "");
  assert.ok(!/<b>/.test(card._keepsakeHtml(record({ route: "A", tier: 1, preferred: "<i>" }), pieces)));
});

test("the lay sheet says what the room and the activities become, at every width", () => {
  const sheet = method("_renderLaySheet");
  assert.match(sheet, /class="shellnote layfine" id="lay-retire-fine"/);
  assert.match(sheet, /class="shellnote layfine" id="lay-separate-fine"/);
  assert.match(sheet, /aria-describedby="lay-retire-note lay-retire-fine"/);
  const style = grab(/\n  \.laylist \.bell \{[\s\S]*?\n/);
  assert.ok(style);
  assert.doesNotMatch(src, /\.layfine[^{]*\{[^}]*display: none/); // not one of the notes the compact shell hides
});

test("the copy: the room is only named where the world has one, the creation only once one is made", () => {
  const ctx = {};
  vm.runInNewContext(grab(/\nconst LAY_FINE = \{[\s\S]*?\n\};\n/).replace("const LAY_FINE", "this.C"), ctx);
  const C = ctx.C;
  assert.equal(C.kept("weave a nest"), "journal keeps: weave a nest.");
  assert.match(C.startsOver, /empty room/);
  assert.doesNotMatch(C.startsOverBare, /room/);
  assert.match(C.separateKeeps, /room and activities/);
  assert.doesNotMatch(C.separateKeepsBare, /room/);
});
