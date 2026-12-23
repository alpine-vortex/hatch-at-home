// Deeds D4 (docs/plan-2026-12-23-deeds-and-memory.md): someone else's care since this screen
// last looked, said by name in the away note's place. The card's own method in a vm.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  ${name}\\([^\\n]*\\{\\n[\\s\\S]*?\\n  \\}\\n`));

const NOW = Date.parse("2026-12-23T18:00:00Z");
const world = { shared: false, told: new Set() };
const sandbox = {
  sharedScreen: () => world.shared,
  oncePerDay: (key) => !world.told.has(key) && !!world.told.add(key),
  turnPick: (list) => list[0],
  out: null,
};
vm.runInNewContext([
  grab(/\nconst short = \(text, max = 30\) => \{[\s\S]*?\n\};\n/),
  grab(/\nconst NAMED_CARE = \{[\s\S]*?\n\};\n/),
  grab(/\nconst NAMED_CARE_ACTIONS = [^\n]*\n/),
  grab(/\nconst NAMED_CARE_ROWS = [^\n]*\n/),
  `const o = {${method("_namedCare")}};`,
  "this.out = { o, NAMED_CARE, NAMED_CARE_ROWS };",
].join("\n"), sandbox);
const { o, NAMED_CARE, NAMED_CARE_ROWS } = sandbox.out;

// rows: [action, by, minutes ago, result]; the screen last looked ten hours ago.
const named = (rows, me = "Ada Lovelace") => {
  const card = Object.assign(Object.create(o), {
    _hass: { user: { name: me } },
    _state: () => ({ attributes: { log: rows.map(([action, by, mins, result = "ok"]) =>
      ({ action, by, at: new Date(NOW - mins * 60000).toISOString(), result })) } }),
  });
  return card._namedCare({ ids: { device: "dev" } }, NOW - 600 * 60000);
};
const fresh = () => { world.shared = false; world.told.clear(); };

test("someone else's medicine is said with their first name", () => {
  fresh();
  assert.strictEqual(named([["medicine", "Sam Carter", 60]]), "Sam gave me my medicine ♥");
  fresh();
  assert.strictEqual(named([["feed", "Sam Carter", 30], ["medicine", "Grace", 60]]), "Grace gave me my medicine ♥");
});

test("a few acts of care by one person are said; fewer are not", () => {
  assert.strictEqual(NAMED_CARE_ROWS, 3);
  fresh();
  assert.strictEqual(named([["feed", "Sam", 30], ["play", "Sam", 40], ["clean", "Sam", 50]]), NAMED_CARE.cared[0]("Sam"));
  fresh();
  assert.strictEqual(named([["feed", "Sam", 30], ["play", "Sam", 40]]), null);
  fresh();
  assert.strictEqual(named([["feed", "Sam", 30], ["play", "Grace", 40], ["clean", "Linus", 50]]), null);
  fresh();
  assert.strictEqual(named([["game", "Sam", 30, "won"], ["game", "Sam", 40, "lost"], ["snack", "Sam", 50]]), NAMED_CARE.cared[0]("Sam"));
});

test("never the viewer's own care, a row from nobody, a refusal or an older row", () => {
  fresh();
  assert.strictEqual(named([["medicine", "Ada Lovelace", 60]]), null);
  assert.strictEqual(named([["medicine", null, 60]]), null); // an automation, the sitter
  assert.strictEqual(named([["medicine", "Sam", 60, "not_sick"]]), null);
  assert.strictEqual(named([["medicine", "Sam", 700]]), null); // before this screen last looked
  assert.strictEqual(named([["praise", "Sam", 10], ["praise", "Sam", 20], ["scold", "Sam", 30]]), null);
  assert.strictEqual(world.told.size, 0); // nothing said: today's turn is not spent
});

test("never on a shared screen, and once a day on a screen", () => {
  fresh();
  world.shared = true;
  assert.strictEqual(named([["medicine", "Sam", 60]]), null);
  world.shared = false;
  assert.strictEqual(named([["medicine", "Sam", 60]]), "Sam gave me my medicine ♥");
  assert.strictEqual(named([["medicine", "Sam", 60]]), null);
});

test("a long first name is cut to the scan's length, and the name is text only", () => {
  fresh();
  const line = named([["medicine", "Bartholomewington Smith", 60]]);
  assert.strictEqual(line, "Bartholomew… gave me my medicine ♥");
  // The line goes to the bubble through _queue (textContent), as the away note does.
  const look = src.match(/const note = this\._namedCare\(s, seen\) \|\| this\._awayNote\(s, seen\);\n\s+if \(note\) lines\.push/);
  assert.ok(look);
});
