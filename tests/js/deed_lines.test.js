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
  assert.strictEqual(say("someday", "yesterday"), null);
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

// ---- D5: rituals -------------------------------------------------------------------------------
const rates = fs.readFileSync(path.join(ROOT, "custom_components/virtual_pet/rates.py"), "utf8");
const words = (name, text) => text.match(new RegExp(`\\n${name} = \\(([^)]*)\\)`))[1];

test("D5: every run the server can mark has a line of its own, with no day word", () => {
  const kinds = words("RUN_KINDS", model).match(/[a-z]+/g);
  const marks = words("RITUAL_RUNS", rates).match(/\d+/g);
  assert.deepStrictEqual(kinds, ["tuck", "meal", "board"]);
  assert.deepStrictEqual(marks, ["3", "7"]);
  for (const kind of kinds) {
    for (const n of marks) {
      for (const when of ["today", "yesterday", "other"]) {
        const line = say("ritual", when, `${kind}${n}`);
        assert.ok(DEED_LINES.ritual[`${kind}${n}`].includes(line), `${kind}${n} ${when}`);
        // Said the same evening or days later: it names a run, never the day.
        assert.ok(!/today|yesterday|the other day/.test(line), line);
      }
    }
  }
  assert.strictEqual(say("ritual", "yesterday", "nap3"), DEED_LINES.ritual.generic[0]);
});

test("D5: a line for each part of the day and for an early look; nothing for anything else", () => {
  const table = src.match(/\nconst RITUAL_LINES = \{[\s\S]*?\n\};/)[0];
  const fn = src.match(/\nfunction ritualLine\(n, device\) \{[\s\S]*?\n\}/)[0];
  const ctx = { turnPick: (list) => list[0] };
  vm.runInNewContext(`${table}${fn}\nthis.RITUAL_LINES = RITUAL_LINES; this.ritualLine = ritualLine;`, ctx);
  const { RITUAL_LINES, ritualLine } = ctx;
  const parts = words("DAY_PARTS", model).match(/[a-z]+/g);
  assert.deepStrictEqual(Object.keys(RITUAL_LINES.part), parts);
  for (const part of parts) assert.strictEqual(ritualLine({ kind: "ritual", ritual: "part", part }, "dev"), RITUAL_LINES.part[part][0]);
  assert.strictEqual(ritualLine({ kind: "ritual", ritual: "early" }, "dev"), RITUAL_LINES.early[0]);
  for (const n of [{ ritual: "late" }, { ritual: "part", part: "brunch" }, { ritual: "part" }, { ritual: "part", part: "constructor" }, {}]) {
    assert.strictEqual(ritualLine({ kind: "ritual", ...n }, "dev"), null, JSON.stringify(n));
  }
  // Positive only (owner, 2026-12-23): no line about a late look, a missed day or a run that ended.
  const all = [...Object.values(RITUAL_LINES.part).flat(), ...RITUAL_LINES.early, ...Object.values(DEED_LINES.ritual).flat()];
  for (const line of all) assert.ok(!/\b(late|missed|miss|broke|ended|lost|where were)\b/i.test(line), line);
});

// Found by the 2026-12-23 audit: a note's kind is looked up as an own key only.
test("a visit note says a line only for a kind the card holds, and only a string", () => {
  const fn = src.match(/\nfunction noteLine\(note, device, me = ""\) \{[\s\S]*?\n\}/)[0];
  const ctx = {};
  vm.runInNewContext(`const NOTES = { hello: () => "hi ♥", empty: () => "", odd: () => ({ text: "x" }), dev: (n, device) => device };
    ${fn}\nthis.noteLine = noteLine;`, ctx);
  const { noteLine } = ctx;
  assert.strictEqual(noteLine({ kind: "hello" }, "d"), "hi ♥");
  assert.strictEqual(noteLine({ kind: "dev" }, "d1"), "d1");
  for (const kind of ["constructor", "toString", "__proto__", "hasOwnProperty", "a-later-kind", "", undefined, null, 5]) {
    assert.strictEqual(noteLine({ kind }, "d"), null, String(kind));
  }
  assert.strictEqual(noteLine({ kind: "empty" }, "d"), null);
  assert.strictEqual(noteLine({ kind: "odd" }, "d"), null);
  assert.strictEqual(noteLine(null, "d"), null);
  assert.strictEqual(noteLine(undefined, "d"), null);
  // No other call into NOTES by a note's kind is left in the card.
  assert.strictEqual(src.match(/NOTES\[note\.kind\]/g).length, 1);
});

// Deeds D3, the second half: an answered call, an outing, the pat flop, the name, more firsts.
test("the later deeds name their thing", () => {
  assert.match(say("answered", "yesterday"), /called/);
  assert.match(say("answered", "today"), /today/);
  assert.match(say("outing", "yesterday", "pool"), /sea star/);
  assert.match(say("outing", "yesterday", "ridge"), /sea glass/);
  assert.strictEqual(say("outing", "yesterday", "a-later-route"), DEED_LINES.outing.generic[0]);
  assert.match(say("flop", "today"), /flopped/);
  assert.match(say("chose", "yesterday", "name"), /name/);
  assert.match(say("chose", "yesterday", "home"), /home/);
  for (const thing of ["tuck", "together", "outing"]) {
    assert.notStrictEqual(say("first", "yesterday", thing), DEED_LINES.first.generic[0], thing);
  }
  // The outing's endings are the server's own list (model.DEED_BEATS) and the card's check.
  const beats = model.match(/\nDEED_BEATS: [^=]*= \{([\s\S]*?)\n\}/)[1];
  assert.deepStrictEqual([...beats.matchAll(/"([a-z]+)": \(([^)]*)\)/g)].map((m) => [m[1], m[2].match(/[a-z]+/g) || []]),
    [["flop", []], ["outing", ["pool", "ridge"]], ["together", []], ["name", []], ["home", []]]);
  assert.deepStrictEqual(Object.keys(DEED_LINES.outing), ["pool", "ridge", "generic"]);
});

test("the card tells the server the five things only it sees, never from a shared screen", () => {
  const beat = src.match(/\n  _deedBeat\(s, kind, what\) \{[\s\S]*?\n  \}\n/)[0];
  const sent = [];
  const world = { shared: false };
  const box = { sharedScreen: () => world.shared, out: null };
  vm.runInNewContext(`const o = {${beat}}; this.out = o;`, box);
  const card = Object.assign(Object.create(box.out), { _hass: { callWS: (msg) => { sent.push(msg); return Promise.resolve({}); } } });
  const slide = (beats) => ({ ids: { "sensor.life_stage": "sensor.pip_life_stage" }, mine: beats ? { deed_beats: beats } : {} });
  card._deedBeat(slide(["flop", "outing"]), "flop");
  card._deedBeat(slide(["flop", "outing"]), "outing", "pool");
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sent)), [
    { type: "virtual_pet/deed", entity_id: "sensor.pip_life_stage", kind: "flop" },
    { type: "virtual_pet/deed", entity_id: "sensor.pip_life_stage", kind: "outing", what: "pool" },
  ]);
  sent.length = 0;
  card._deedBeat(slide(["flop"]), "name"); // a server that takes no such beat
  card._deedBeat(slide(null), "flop"); // an older server
  card._deedBeat({ ids: {}, mine: { deed_beats: ["flop"] } }, "flop"); // no pet entity
  world.shared = true;
  card._deedBeat(slide(["flop"]), "flop");
  assert.deepStrictEqual(sent, []);
  // The four places it is sent from.
  assert.match(src, /if \(step\.flop\) this\._deedBeat\(s, "flop"\);/);
  assert.match(src, /this\._deedBeat\(s, "outing", reply\.completed\);/);
  assert.match(src, /if \(reply\?\.result === "ok"\) this\._deedBeat\(s, "together"\);/);
  assert.match(src, /const line = SETUP_COPY\.nameSaved\(name\);\n\s+this\._deedBeat\(s, "name"\);/);
  assert.match(src, /if \(reply\.result === "ok" && layout\.slots\.some\(Boolean\)\) this\._deedBeat\(s, "home"\);/);
  assert.strictEqual(src.match(/this\._deedBeat\(/g).length, 5);
});

test("the first tuck's line takes the plain thanks' place in one look", () => {
  assert.match(src, /const firstTuck = \(reply\.notes \|\| \[\]\)\.some\(\(n\) => n\?\.kind === "deed" && n\.deed === "first" && n\.what === "tuck"\);\n\s+\(reply\.notes \|\| \[\]\)\.filter\(\(n\) => !\(firstTuck && n\?\.kind === "tucked_in"\)\)/);
});
