// Deeds plan M3 (docs/plan-2026-12-23-deeds-and-memory.md): the evening after "did you sleep
// well?". The card's lines for the server's sleep_wish note, and when the card sends the answer.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "..");
const src = require("./card-source");
const people = fs.readFileSync(path.join(ROOT, "custom_components/virtual_pet/people.py"), "utf8");

const table = src.match(/\nconst SLEEP_WISH = \{[\s\S]*?\n\};/)[0];
const note = src.match(/\n  sleep_wish: \(n\) => [^\n]*\n/)[0];
const ctx = { pick: (list) => list[0] };
vm.runInNewContext(`${table}\nthis.SLEEP_WISH = SLEEP_WISH; this.NOTES = {${note}};`, ctx);
const { SLEEP_WISH, NOTES } = ctx;

test("every sleep answer the server keeps has lines, and no other has", () => {
  const kept = people.match(/\n    "slept": \(([^)]*)\),/)[1].match(/[a-z_]+/g);
  assert.deepStrictEqual([...kept].sort(), Object.keys(SLEEP_WISH).sort());
  for (const slept of kept) {
    assert.ok(SLEEP_WISH[slept].length >= 2, slept);
    assert.strictEqual(NOTES.sleep_wish({ kind: "sleep_wish", slept }), SLEEP_WISH[slept][0]);
  }
});

test("each line is about tonight, and an answer this card does not know says nothing", () => {
  for (const line of Object.values(SLEEP_WISH).flat()) assert.match(line, /tonight/, line);
  assert.strictEqual(NOTES.sleep_wish({ kind: "sleep_wish", slept: "ok" }), null);
  assert.strictEqual(NOTES.sleep_wish({ kind: "sleep_wish", slept: "constructor" }), null);
  assert.strictEqual(NOTES.sleep_wish({ kind: "sleep_wish" }), null);
});

test("the card sends the answer only to a server that makes the line, with memory on and allowed", () => {
  const send = src.match(/if \(kind === "slept" && answer !== "ok"[\s\S]*?\n      \}\n/)[0];
  assert.match(send, /s\.mine\?\.visit_knows\?\.includes\?\.\("sleep_wish"\)/);
  assert.match(send, /_mineSwitch\(s, "memory_on", this\._memoryOn\)/);
  assert.match(send, /_mineSwitch\(s, "memory_allowed", s\.memoryAllowed\)/);
  // The card's "not really" is the server's not_really; _sendFollow refuses a shared screen.
  assert.match(send, /_sendFollow\(s, entity, "slept", answer === "great" \? "great" : "not_really"\)/);
  const follow = src.match(/\n  _sendFollow\([\s\S]*?\n  \}\n/)[0];
  assert.match(follow, /sharedScreen\(\)/);
  assert.match(follow, /shared: false/);
});
