// Pick a world for a new shell (docs/plan-2026-12-19-world-pick.md, W2 and W3): node --test tests/js
// Admins add a shell from settings ("add a shell ›"), and the lay sheet's separate shell can
// hatch in another world. Both go through the server's shell_worlds, add_shell and lay_egg.
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const { NAG } = require("../../scripts/copy-scan");

const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  (?:async )?${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`)).trim();

function load() {
  let n = 0;
  const ctx = { crypto: { getRandomValues: (a) => { n += 1; return a.map((_, i) => i + n); } } };
  vm.runInNewContext([
    grab(/\nconst SETTINGS_AGAIN = \{[\s\S]*?\n\};\n/),
    grab(/\nconst ADD_SHELL_COPY = \{[\s\S]*?\n\};\n/),
    `class Card { ${method("_openAddShell")} ${method("_addShell")} }`,
    "this.api = { ADD_SHELL_COPY, Card };",
  ].join("\n"), ctx);
  return ctx.api;
}

function card(Card, answer) {
  const c = new Card();
  c.calls = [];
  c.renders = 0;
  c._hass = { callWS: async (msg) => { c.calls.push(JSON.parse(JSON.stringify(msg))); return answer(msg); } };
  c._renderStatus = () => { c.renders += 1; };
  return c;
}

test("a tap adds the egg in that world and says where it went", async () => {
  const { Card } = load();
  const c = card(Card, () => ({ name: "Biscuit", pet: "p2" }));
  const s = { settings: true, addShell: { worlds: [], busy: false, done: null, note: "" } };
  await c._addShell(s, "tidepool");
  assert.strictEqual(c.calls.length, 1);
  assert.strictEqual(c.calls[0].type, "virtual_pet/add_shell");
  assert.strictEqual(c.calls[0].world, "tidepool");
  assert.match(c.calls[0].request_id, /^[0-9a-f]{32}$/);
  assert.strictEqual(s.addShell.done, "Biscuit");
  assert.strictEqual(s.addShell.busy, false);
});

test("a retry of the same world reuses its request id; another world gets a new one", async () => {
  const { Card, ADD_SHELL_COPY } = load();
  let fail = "egg_pending";
  const c = card(Card, () => { if (fail) throw { code: fail }; return { name: "Biscuit" }; });
  const s = { settings: true, addShell: { worlds: [], busy: false, done: null, note: "" } };
  await c._addShell(s, "pond");
  assert.strictEqual(s.addShell.note, ADD_SHELL_COPY.pending);
  const first = c.calls[0].request_id;
  fail = "boom";
  await c._addShell(s, "pond");
  assert.strictEqual(c.calls[1].request_id, first);
  assert.notStrictEqual(s.addShell.note, ADD_SHELL_COPY.pending); // the general failure line
  // Another world, then the sheet left and opened again: the first world's id is still its own.
  await c._addShell(s, "tidepool");
  assert.notStrictEqual(c.calls[2].request_id, first);
  s.addShell = { worlds: [], busy: false, done: null, note: "" };
  fail = null;
  await c._addShell(s, "pond");
  assert.strictEqual(c.calls[3].request_id, first);
  assert.strictEqual(s.addShell.done, "Biscuit");
  // Answered: the next pond is another shell.
  s.addShell = { worlds: [], busy: false, done: null, note: "" };
  await c._addShell(s, "pond");
  assert.notStrictEqual(c.calls[4].request_id, first);
});

test("one still being added is shown again, not asked for twice", async () => {
  const { Card } = load();
  let answer;
  const c = card(Card, () => new Promise((resolve) => { answer = resolve; }));
  const s = { settings: true, status: {}, addShell: { worlds: [], busy: false, done: null, note: "" } };
  const sheet = s.addShell;
  const sent = c._addShell(s, "pond");
  s.addShell = null; // "‹ settings"
  c._openAddShell(s);
  assert.strictEqual(s.addShell, sheet);
  assert.strictEqual(c.calls.length, 1); // the worlds are known: nothing is asked again
  answer({ name: "Biscuit" });
  await sent;
  assert.strictEqual(sheet.done, "Biscuit");
  assert.strictEqual(s.adding, null);
});

test("the copy is quiet", () => {
  const { ADD_SHELL_COPY } = load();
  for (const value of Object.values(ADD_SHELL_COPY)) {
    const line = typeof value === "function" ? value("Pip", "x") : value;
    assert.doesNotMatch(line, NAG, line);
  }
});

test("admins only: the link, the sheet and the lay sheet's world", () => {
  const settings = method("_renderSettings");
  assert.match(settings, /this\._hass\.user\?\.is_admin === true && !sharedScreen\(\) \? `<button class="wlink addshell">/);
  assert.match(src, /if \(s\.addShell && \(sharedScreen\(\) \|\| this\._hass\.user\?\.is_admin !== true\)\) this\._closeAddShell\(s\);/);
  assert.match(method("_openLay"), /if \(this\._hass\.user\?\.is_admin === true\) this\._layWorlds\(s, s\.layDraft\);/);
  assert.match(method("_renderLaySheet"), /const worldPick = admin && !draft\.done && draft\.worlds\?\.length > 1/);
});

test("the worlds no pet has come first", () => {
  assert.match(method("_renderAddShell"), /\.sort\(\(a, b\) => Number\(!!a\.used\) - Number\(!!b\.used\)\)/);
});

test("a separate shell sends its world only when it isn't the parent's", () => {
  const submit = method("_submitLay");
  assert.match(submit, /request_id: draft\.requestId, \.\.\.\(draft\.world \? \{ world: draft\.world \} : \{\}\)/);
  assert.match(src, /draft\.world = value === this\._layHome\(s\) \? undefined : value;/);
  assert.match(src, /if \(!s\.layBusy\) draft\.requestId = undefined; \/\/ another world is another shell/);
});
