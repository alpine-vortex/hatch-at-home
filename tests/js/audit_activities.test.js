// Rows 4, 10 and 14 of docs/audit-2026-12-21.md: an activity left alone gives the care buttons back,
// the keyboard never waits on Leave, and a hidden tab. The real engine (card-mode), the real activity
// shell (card-activity) and _onHidden (card-base), on a fake shell. Rows 14 (the controller's side) and
// 16 are in species_play_finishes.test.js, row 17 in dev/bench/together/lead.test.js. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const src = require("./card-source");

const part = (name) => fs.readFileSync(path.join(__dirname, `../../src/card/${name}.js`), "utf8");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};

const clock = { now: 1767225600000 };
const page = { hidden: false };
const root = { activeElement: null };
const focusable = (el) => Object.assign(el, { isConnected: true, focus() { root.activeElement = el; } });
const events = (el) => {
  const on = {};
  return Object.assign(el, { addEventListener: (type, fn) => (on[type] ||= []).push(fn),
    dispatch: (type) => (on[type] || []).forEach((fn) => fn({ stopPropagation() {} })) });
};

function fakePanel() {
  const parts = { strong: { textContent: "", setAttribute() {} }, p: { textContent: "" }, ".activity-body": { replaceChildren() {} } };
  const panel = focusable(events({ setAttribute() {}, getAttribute: () => null, querySelector: (q) => parts[q] || null, contains: (x) => x === panel }));
  panel.remove = () => { panel.isConnected = false; };
  return panel;
}

const ctx = { console, calm: () => true, Date: class extends Date { static now() { return clock.now; } } };
ctx.document = Object.defineProperty({ createElement: fakePanel }, "hidden", { get: () => page.hidden });
vm.runInNewContext(`const BASE = "/b"; const VERSION = "t";
  ${["ICON_PATHS", "ACTION_ICONS", "GAME_COPY"].map((n) => grab(new RegExp(`\\nconst ${n} = [\\s\\S]*?\\n\\};?\\n`))).join("")}
  ${grab(/\nconst GAME_IDLE_MS = .*\n/)}${grab(/\nconst ACTIONS = \[[\s\S]*?\n\];\n/)}
  ${["pixelIcon", "icon"].map((n) => grab(new RegExp(`\\nfunction ${n}\\([\\s\\S]*?\\n\\}\\n`))).join("")}
  ${part("shell-modes")}
  class HatchPetCardActions {}
  ${part("card-mode")}
  class HatchPetCardLink extends HatchPetCardMode {}
  ${part("card-activity")}
  this.out = { Card: HatchPetCardActivity, ACTIONS, GAME_IDLE_MS };`, ctx);
const { Card, ACTIONS, GAME_IDLE_MS } = ctx.out;

const onHidden = (() => {
  const base = part("card-base");
  const at = base.indexOf("  _onHidden = () => {");
  const body = base.slice(base.indexOf("{", at), base.indexOf("\n  };\n", at) + 4);
  return vm.runInNewContext(`(function () ${body})`, { document: ctx.document, Date: ctx.Date, audioPark() {}, audioWake() {}, AWAY_NOTE_AFTER_MS: Infinity });
})();

function fakeButton(action) {
  const attrs = new Map();
  const cap = { innerHTML: "" };
  const caption = { textContent: "", style: { setProperty() {} } };
  return focusable({ dataset: { action }, disabled: false, hidden: false, caption,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), getAttribute: (k) => attrs.get(k) ?? null,
    children: [cap, { firstElementChild: caption }], querySelector: () => cap });
}

function shell() {
  root.activeElement = null;
  page.hidden = false;
  const card = new Card();
  const keys = [...ACTIONS.map((a) => a.key), "lights"];
  const buttons = Object.fromEntries(keys.map((k) => [k, fakeButton(k)]));
  const all = Object.values(buttons);
  const none = () => {};
  const s = { buttons, careTaps: [], species: {}, worldKey: "pond", modeLive: {}, house: { gameplay: { pet_ref: "pet:1" } },
    device: { classList: { add: none, remove: none }, style: { setProperty: none, removeProperty: none } },
    el: { contains: (x) => all.includes(x) || x === s.activity?.panel },
    screen: { append: none, classList: { contains: () => false } } };
  Object.assign(card, { shadowRoot: root, _slides: [s], _index: 0 });
  for (const name of ["_tapped", "_stop", "_patSync", "_clearAsk", "_endActivityFlair", "_syncStatusExit", "_closeStatusExit",
    "_activityAffordances", "_askTextEnd", "_stopTyping", "_memoryPageClose", "_dirPause", "_dirView"]) card[name] = none;
  card._activityLeavePicker = () => true;
  card._paintCaps(s, card._careRest());
  const closed = [];
  const round = { waits: false };
  const open = () => card._activityOpen(s, { id: "outing", title: "Outing", text: () => "", from: buttons.play,
    buttons: () => [{ label: "Walk", icon: "icon_play", disabled: round.waits, act() { round.waits = true; card._activityUpdate(s); } }],
    close: (reason) => closed.push(reason) });
  return { card, s, all, closed, round, open, leave: all[7],
    pass(ms) { clock.now += ms; card._modeGuard(s); },
    hide(on) { page.hidden = on; onHidden.call(card); } };
}

test("row 4: an activity left alone for the games' idle time gives the care buttons back", () => {
  const h = shell();
  assert.ok(h.open());
  h.pass(GAME_IDLE_MS - 1);
  assert.ok(h.s.activity);
  h.pass(1);
  assert.equal(h.s.activity, null);
  assert.equal(h.s.mode, null);
  assert.deepEqual(h.closed, ["idle"]);
});

test("row 4: a press on the shell or on the board restarts the idle time; a redraw doesn't", () => {
  for (const press of [(h) => h.card._modeClick(h.s, 0), (h) => h.s.activity.panel.dispatch("pointerdown"),
    (h) => h.s.activity.panel.dispatch("keydown")]) {
    const h = shell();
    h.open();
    h.pass(GAME_IDLE_MS - 1);
    press(h);
    h.pass(GAME_IDLE_MS - 1);
    assert.ok(h.s.activity);
    h.card._activityUpdate(h.s);
    h.pass(1);
    assert.equal(h.s.activity, null);
  }
});

test("row 4: time in a hidden tab is not idle time", () => {
  const h = shell();
  h.open();
  h.hide(true);
  h.pass(GAME_IDLE_MS * 60);
  assert.ok(h.s.activity);
  h.hide(false);
  h.pass(GAME_IDLE_MS - 1);
  assert.ok(h.s.activity);
  h.pass(1);
  assert.equal(h.s.activity, null);
});

test("row 10: while a reply is awaited the board holds the focus, not Leave, then the first live button", () => {
  const h = shell();
  h.all[4].focus(); // Play, on the shell
  h.open();
  assert.equal(root.activeElement, h.all[0]);
  h.card._modeClick(h.s, 0); // the request is out: only Leave is live
  assert.equal(h.leave.getAttribute("aria-disabled"), null);
  assert.equal(root.activeElement, h.s.activity.panel);
  h.round.waits = false;
  h.card._activityUpdate(h.s);
  assert.equal(root.activeElement, h.all[0]);
});

test("row 10: focus the player put on Leave, or on the board, stays there after a reply", () => {
  for (const pick of [(h) => h.leave, (h) => h.s.activity.panel]) {
    const h = shell();
    h.all[4].focus();
    h.open();
    pick(h).focus();
    h.card._activityUpdate(h.s);
    assert.equal(root.activeElement, pick(h));
  }
});

test("row 14: a hidden tab drops a species-play round, but not a finish that can still be saved", () => {
  for (const keeps of [false, true]) {
    const h = shell();
    const dropped = [];
    h.card._togetherDrop = (x) => dropped.push(x);
    h.s.together = { keeps: () => keeps };
    h.hide(true);
    assert.equal(dropped.length, keeps ? 0 : 1);
  }
});
