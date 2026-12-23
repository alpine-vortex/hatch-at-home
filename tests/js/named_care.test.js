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
  grab(/\nconst namedName = \(by, me = ""\) => \{[\s\S]*?\n\};\n/),
  grab(/\nconst NAMED_NOTES = [^\n]*\n/),
  grab(/\nfunction namedLine\(n, me\) \{[\s\S]*?\n\}\n/),
  `const o = {${method("_namedCare")}};`,
  "this.out = { o, NAMED_CARE, NAMED_CARE_ROWS, namedLine };",
].join("\n"), sandbox);
const { o, NAMED_CARE, NAMED_CARE_ROWS, namedLine } = sandbox.out;

// rows: [action, by, minutes ago, result]; the screen last looked ten hours ago. `others`: the
// minutes-ago of the rows the server says another account wrote (none given: an older server).
const at = (mins) => new Date(NOW - mins * 60000).toISOString();
const named = (rows, me = "Ada Lovelace", others) => {
  const card = Object.assign(Object.create(o), {
    _hass: { user: { name: me } },
    _state: () => ({ attributes: { log: rows.map(([action, by, mins, result = "ok"]) =>
      ({ action, by, at: at(mins), result })) } }),
  });
  const mine = others ? { others_care: others.map(at) } : undefined;
  return card._namedCare({ ids: { device: "dev" }, mine }, NOW - 600 * 60000);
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

test("the server's list decides whose a row is, not the display name", () => {
  // Renamed since: the row carries the old name, and is the viewer's own.
  fresh();
  assert.strictEqual(named([["medicine", "Ada L", 60]], "Ada Lovelace", []), null);
  // Two accounts with one display name: the other one's care is said.
  fresh();
  assert.strictEqual(named([["medicine", "Ada Lovelace", 60]], "Ada Lovelace", [60]), "Ada Lovelace gave me my medicine ♥");
  // A row from before the server kept the account is nobody's.
  fresh();
  assert.strictEqual(named([["medicine", "Sam", 60], ["feed", "Sam", 30]], "Ada", [30]), null);
  assert.strictEqual(world.told.size, 0);
  // Only the listed rows count towards "cared".
  fresh();
  assert.strictEqual(named([["feed", "Sam", 30], ["play", "Sam", 40], ["clean", "Sam", 50]], "Ada", [30, 40]), null);
  fresh();
  assert.strictEqual(named([["feed", "Sam", 30], ["play", "Sam", 40], ["clean", "Sam", 50]], "Ada", [30, 40, 50]), NAMED_CARE.cared[0]("Sam"));
});

test("a shared first name is said with more of the name", () => {
  fresh();
  assert.strictEqual(named([["medicine", "Sam Carter", 60]], "sam jones"), "Sam Carter gave me my medicine ♥");
  fresh();
  assert.strictEqual(named([["medicine", "Sam  Carter-Whitfield", 60]], "Sam Jones"), "Sam Carter-… gave me my medicine ♥");
  fresh();
  assert.strictEqual(named([["medicine", "Samuel Carter", 60]], "Sam Jones"), "Samuel gave me my medicine ♥");
});

// The server's `named` visit note: last night's tuck, today's granted wish, by someone else.
test("a tuck and a granted wish by someone else are said with the name", () => {
  fresh();
  assert.strictEqual(namedLine({ kind: "named", what: "tuck", name: "Sam Carter" }, "Ada"), "Sam tucked me in last night ♥");
  assert.strictEqual(namedLine({ kind: "named", what: "wish", name: "Sam Carter" }, "Ada"), "Sam made my wish come true ♥");
  assert.strictEqual(namedLine({ kind: "named", what: "wish", name: "Sam Carter" }, "Sam Jones"), "Sam Carter made my wish come true ♥");
  // A thing this card has no line for, a missing name, a name that is not text: nothing.
  for (const n of [{ what: "medicine", name: "Sam" }, { what: "cared", name: "Sam" }, { what: "constructor", name: "Sam" },
    { what: "tuck" }, { what: "tuck", name: "  " }, { what: "tuck", name: 5 }, { name: "Sam" }]) {
    assert.strictEqual(namedLine({ kind: "named", ...n }, "Ada"), null, JSON.stringify(n));
  }
  world.shared = true; // no names on a shared screen
  assert.strictEqual(namedLine({ kind: "named", what: "tuck", name: "Sam" }, "Ada"), null);
  world.shared = false;
  // The card names the kind to the server and holds its line; the viewer's name reaches it.
  assert.match(src, /const VISIT_KNOWS = \[[^\]]*"named"[^\]]*\];/);
  assert.match(src, /\n  named: \(n, device, me\) => namedLine\(n, me\),/);
  assert.match(src, /let line = noteLine\(note, s\.ids\?\.device, this\._hass\.user\?\.name\);/);
});
