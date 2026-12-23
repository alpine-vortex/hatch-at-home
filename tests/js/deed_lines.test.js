// Deeds D1 (docs/plan-2026-12-23-deeds-and-memory.md): what one person did, said back to them on
// a later day. The card's lines for the server's deed notes. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "..");
const src = require("./card-source");
const model = fs.readFileSync(path.join(ROOT, "custom_components/virtual_pet/model.py"), "utf8");

const table = src.match(/\nconst DEED_LINES = \{[\s\S]*?\n\};/)[0];
const fn = src.match(/\nfunction deedLine\(n, device\) \{[\s\S]*?\n\}/)[0];
const ctx = { turnPick: (list) => list[0] };
vm.runInNewContext(`${table}${fn}\nthis.DEED_LINES = DEED_LINES; this.deedLine = deedLine;`, ctx);
const { DEED_LINES, deedLine } = ctx;
const say = (deed, when, what) => deedLine({ kind: "deed", deed, when, ...(what ? { what } : {}) }, "dev");

test("every deed the server can send has a line for both days", () => {
  const kinds = model.match(/\nDEED_KINDS = \(([^)]*)\)/)[1].match(/[a-z_]+/g);
  assert.deepStrictEqual([...kinds].sort(), Object.keys(DEED_LINES).sort());
  for (const kind of kinds) {
    for (const when of ["today", "yesterday", "other"]) {
      assert.ok(say(kind, when), `${kind} ${when}`);
      assert.ok(say(kind, when, "a-later-versions-thing"), `${kind} ${when}, a thing with no line of its own`);
    }
  }
});

test("a game's first and best name the game, and a granted wish names the wish", () => {
  const games = [...src.match(/\nconst GAMES = \[[\s\S]*?\n\];/)[0].matchAll(/key: "([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(games, ["left_right", "higher_lower", "dig"]);
  for (const game of [...games, "hop", "crate-push"]) {
    assert.notStrictEqual(say("first", "yesterday", game), say("first", "yesterday", "nothing"), `first ${game}`);
  }
  for (const game of games) assert.notStrictEqual(say("best", "other", game), say("best", "other", "nothing"), `best ${game}`);
  // The wishes a person's own care can grant (coordinator `_check_ins`' care map).
  for (const wish of ["play", "snack", "bath", "praise"]) {
    assert.notStrictEqual(say("wish", "yesterday", wish), DEED_LINES.wish.generic[0], `wish ${wish}`);
  }
});

test("the words name the right day", () => {
  assert.match(say("cured", "yesterday"), /yesterday|thanks to you/);
  assert.match(say("cured", "other"), /the other day/);
  assert.match(say("first", "yesterday", "dig"), /yesterday/);
  assert.doesNotMatch(say("first", "other", "dig"), /yesterday/);
  assert.match(say("cured", "today"), /today/);
  assert.match(say("first", "today", "hop"), /today/);
  const all = [];
  const walk = (v, day) => {
    if (typeof v === "string") all.push([v, day]);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, day));
    else for (const [k, x] of Object.entries(v)) walk(x, ["t", "y", "o"].includes(k) ? k : day);
  };
  walk(DEED_LINES, "");
  for (const [line, day] of all) {
    // A line with no day of its own is said on any of the three: it names none.
    if (day !== "t") assert.doesNotMatch(line, /\btoday\b|earlier/, line);
    if (day !== "y") assert.doesNotMatch(line, /yesterday|last night/, line);
    if (day !== "o") assert.doesNotMatch(line, /the other day|keep thinking/, line);
  }
  // An entry that names a day names all three.
  const shapes = [];
  const seek = (v) => {
    if (!v || typeof v !== "object" || Array.isArray(v)) return;
    const keys = Object.keys(v);
    if (keys.some((k) => ["t", "y", "o"].includes(k))) shapes.push(keys.sort().join(""));
    else keys.forEach((k) => seek(v[k]));
  };
  seek(DEED_LINES);
  assert.ok(shapes.length && shapes.every((s) => s === "oty"), shapes.join(" "));
});

test("the one who granted today's wish hears it in the evening line's place", () => {
  const note = src.match(/\n  _note\(s, note, madeRoom = false\) \{[\s\S]*?\n  \}\n/)[0];
  assert.match(note, /note\.deed === "wish" && note\.when === "today"[\s\S]*?q\.opts\?\.todayWish/);
  assert.match(src, /lines\.push\(\[today, 5000, \{ away: true, todayWish: Object\.values\(TODAY_WISH\)\.includes\(today\) \}\]\)/);
});

test("a kind or a shape this card does not know says nothing", () => {
  assert.strictEqual(say("ritual", "yesterday"), null);
  assert.strictEqual(say("constructor", "yesterday"), null);
  assert.strictEqual(deedLine({ kind: "deed" }, "dev"), null);
});

test("the card names the note kinds it knows only to a server that takes them", () => {
  const visit = src.match(/\n  _visit\(s\) \{[\s\S]*?\n  \}\n/)[0];
  assert.match(visit, /Array\.isArray\(s\.mine\?\.visit_knows\) \? VISIT_KNOWS\.filter[\s\S]*?if \(knows\.length\) data\.knows = knows/);
  const init = fs.readFileSync(path.join(ROOT, "custom_components/virtual_pet/__init__.py"), "utf8");
  assert.match(init, /vol\.Optional\("knows", default=list\)/);
  // The card's list is the server's, and each kind has a line.
  const coordinator = fs.readFileSync(path.join(ROOT, "custom_components/virtual_pet/coordinator.py"), "utf8");
  const served = JSON.parse(coordinator.match(/"visit_knows": (\[[^\]]*\])/)[1]);
  const named = JSON.parse(src.match(/const VISIT_KNOWS = (\[[^\]]*\]);/)[1]);
  assert.deepStrictEqual(named, served);
  const notes = src.match(/\nconst NOTES = \{[\s\S]*?\n\};/)[0];
  for (const kind of named) assert.match(notes, new RegExp(`\\n  ${kind}: `), kind);
});
