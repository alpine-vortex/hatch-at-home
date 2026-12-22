// Take turns resting (docs/plan-2026-12-19-take-turns.md, T3): node --test tests/js
// The settings sheet's "take turns resting" row: three modes, the household's, shown with
// three hatched pets or more or while it is on, read-only on a shared screen. A tap moves
// to the next mode through virtual_pet/turns; a failure puts it back.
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
  const ctx = {};
  vm.runInNewContext([
    grab(/\nconst SETTINGS_AGAIN = \{[\s\S]*?\n\};\n/),
    grab(/\nconst TURNS_MODES = [^\n]*\n/),
    grab(/\nconst TURNS_COPY = \{[\s\S]*?\n\};\n/),
    grab(/\nfunction turnsRow\([\s\S]*?\n\}\n/),
    `class Card { ${method("_saving")} ${method("_savesPending")} ${method("_saveFailed")} ${method("_setTurns")} }`,
    "this.api = { TURNS_MODES, TURNS_COPY, turnsRow, Card };",
  ].join("\n"), ctx);
  return ctx.api;
}

function fakeButton(mode) {
  const classes = new Set();
  const attrs = { "data-mode": mode };
  return {
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
    setAttribute: (k, v) => { attrs[k] = v; },
    getAttribute: (k) => attrs[k],
    attrs,
    classes,
    textContent: "",
  };
}

test("the row: three modes, a button here, plain text on a shared screen", () => {
  const { turnsRow } = load();
  const off = turnsRow("off", false);
  assert.match(off, /<span>take turns resting<\/span>/);
  assert.match(off, /<button class="bell turns" data-mode="off" aria-label="take turns resting: off, change">off<\/button>/);
  assert.match(turnsRow("night", false), />every night<\/button>/);
  assert.match(turnsRow("choose", false), />when you choose<\/button>/);
  assert.match(turnsRow("night", false), /wake one to swap\./);
  const shared = turnsRow("choose", true);
  assert.doesNotMatch(shared, /<button/);
  assert.match(shared, /<span class="turnsro">when you choose<\/span>/);
  // An unknown mode (a newer server) reads as off rather than breaking the row.
  assert.match(turnsRow("weekly", false), /data-mode="off"/);
});

test("the copy is quiet: no nagging, no counts, nothing owed", () => {
  const { TURNS_COPY } = load();
  for (const line of Object.values(TURNS_COPY)) {
    assert.doesNotMatch(line, NAG, line);
    assert.doesNotMatch(line, /\bdays?\b|waiting|miss|neglect|owe|favourite|best/i, line);
  }
});

test("a tap moves to the next mode and the server hears it", async () => {
  const { Card, TURNS_MODES } = load();
  const calls = [];
  const card = new Card();
  const a = { house: { turns: { mode: "off", pets: 3 } } };
  const b = { house: { turns: { mode: "off", pets: 3 } } };
  card._slides = [a, b];
  card._hass = { callWS: async (msg) => { calls.push(msg); } };
  card._statusMessage = () => assert.fail("no failure expected");
  const button = fakeButton("off");
  const next = TURNS_MODES[(TURNS_MODES.indexOf("off") + 1) % TURNS_MODES.length];
  await card._setTurns(a, next, button);
  assert.strictEqual(JSON.stringify(calls), JSON.stringify([{ type: "virtual_pet/turns", mode: "night" }]));
  assert.strictEqual(a.house.turns.mode, "night");
  assert.strictEqual(b.house.turns.mode, "night"); // every slide at once
  assert.strictEqual(button.textContent, "every night");
  assert.strictEqual(button.attrs["data-mode"], "night");
  assert.ok(!button.classes.has("pending"));
  assert.strictEqual(TURNS_MODES.join(), "off,night,choose"); // choose wraps to off
});

test("a failed call puts the mode back and says so", async () => {
  const { Card } = load();
  const card = new Card();
  const a = { house: { turns: { mode: "night", pets: 3 } } };
  card._slides = [a];
  const order = [];
  card._hass = { callWS: async () => { throw new Error("down"); } };
  card._state = () => undefined;
  card._renderStatus = () => { order.push(`drawn ${a.house.turns.mode}`); };
  card._statusMessage = () => { order.push("said"); };
  a.settings = true;
  a.statusHtml = "as tapped";
  await card._setTurns(a, "choose", fakeButton("night"));
  assert.strictEqual(a.house.turns.mode, "night");
  assert.strictEqual(a.statusHtml, null); // drawn again even if the page's text is the same
  assert.deepStrictEqual(order, ["drawn night", "said"]); // the real mode, then the line the redraw would replace
});

test("a button drawn while the call is out waits too, on every pet's sheet", async () => {
  const { Card } = load();
  const card = new Card();
  let answer;
  const slide = (device) => {
    const s = { ids: { device }, house: { turns: { mode: "off", pets: 3 } }, button: fakeButton("off") };
    s.status = { querySelector: (q) => (q === ".bell.turns" ? s.button : null) };
    return s;
  };
  const [a, b] = card._slides = [slide("pip"), slide("bo")];
  card._hass = { callWS: () => new Promise((resolve) => { answer = resolve; }) };
  const sent = card._setTurns(a, "night", a.button);
  a.button = fakeButton("night"); // a redraw
  card._savesPending(a);
  assert.ok(a.button.classes.has("pending"));
  assert.ok(b.button.classes.has("pending"));
  answer();
  await sent;
  assert.ok(!a.button.classes.has("pending"));
  assert.ok(!b.button.classes.has("pending"));
});

test("a switch that is one pet's waits on that pet's sheet only", () => {
  const { Card } = load();
  const card = new Card();
  const slide = (device) => {
    const button = fakeButton("off");
    return { ids: { device }, button, status: { querySelector: () => button } };
  };
  const [a, b] = card._slides = [slide("pip"), slide("bo")];
  card._saving("resting", true, a);
  card._savesPending(b);
  assert.ok(a.button.classes.has("pending"));
  assert.ok(!b.button.classes.has("pending"));
  card._saving("resting", false, a);
  assert.ok(!a.button.classes.has("pending"));
});

test("the sheet shows the row from three pets, or while it is on, under resting", () => {
  const status = method("_renderSettings");
  assert.match(status, /turnsView\.mode !== "off" \|\| turnsView\.pets >= 3/);
  assert.match(status, /\$\{resting\}\n\s*\$\{turns\}/);
  assert.match(status, /!resting && !turns \? ""/);
});

test("no rest offer while take turns is on: it rests them already", () => {
  const offer = method("_offerRest");
  assert.match(offer, /if \(s\.house\?\.turns\?\.mode && s\.house\.turns\.mode !== "off"\) return;/);
});

// --- The wake pill (owner 2026-12-19: wake a resting pet from the screen) ---

function loadWake() {
  const ctx = {};
  vm.runInNewContext([
    grab(/\nconst WAKE_PILL = [^\n]*\n/),
    `class Card { ${method("_wake")} }`,
    "this.api = { WAKE_PILL, Card };",
  ].join("\n"), ctx);
  return ctx.api;
}

test("the pill wakes the pet through the resting switch's websocket", async () => {
  const { Card } = loadWake();
  const card = new Card();
  const calls = [];
  card._hass = { callWS: async (msg) => { calls.push(msg); } };
  card._speak = () => assert.fail("no failure expected");
  const pill = fakeButton();
  const s = { ids: { "sensor.life_stage": "sensor.pip_life_stage" }, wakepill: pill };
  await card._wake(s);
  assert.strictEqual(JSON.stringify(calls),
    JSON.stringify([{ type: "virtual_pet/rest", entity_id: "sensor.pip_life_stage", enabled: false }]));
  assert.ok(!pill.classes.has("pending"));
});

test("a failed wake says so on the screen, kindly", async () => {
  const { Card, WAKE_PILL } = loadWake();
  const card = new Card();
  let said = null;
  card._hass = { callWS: async () => { throw new Error("down"); } };
  card._speak = (_s, text) => { said = text; };
  const pill = fakeButton();
  await card._wake({ ids: { "sensor.life_stage": "x" }, wakepill: pill });
  assert.strictEqual(said, WAKE_PILL.failed);
  assert.ok(!pill.classes.has("pending"));
  for (const line of [WAKE_PILL.text, WAKE_PILL.failed, WAKE_PILL.aria("Pip")]) assert.doesNotMatch(line, NAG, line);
});

test("the pill shows for a resting pet on a personal screen only, and its tap is its own", () => {
  const layout = method("_renderSlide");
  assert.match(layout, /const wakeable = !!rest && !sharedScreen\(\) && this\._state\(s, "switch\.resting"\)\?\.state === "on";/);
  assert.match(layout, /s\.wakepill\.hidden = !wakeable;/);
  assert.match(src, /s\.wakepill\.addEventListener\("click", \(e\) => \{\n\s*e\.stopPropagation\(\);/);
  assert.match(src, /\.screen\.in-scene :is\(\.awaylabel, \.wakepill\) \{ visibility: hidden; \}/);
});
