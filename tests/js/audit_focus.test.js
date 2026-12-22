// Rows 18, 19 and 21 of docs/audit-2026-12-21.md: the keyboard's place, and the scroll, through a
// journal redraw, a wake and Escape on the status. The card's own methods. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const src = require("./card-source");

const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  (?:async )?${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`)).trim();

// ---- row 18: the journal ----

// A status box that reads its own markup: the older rows, the "older generations" button. New markup
// puts the scroll at the top and drops the focus, as a browser does when the content goes.
function journal(generations) {
  const root = { activeElement: null };
  let nodes = {};
  const status = {
    scrollTop: 0, shown: "",
    set innerHTML(html) {
      this.shown = html;
      this.scrollTop = 0;
      nodes = {};
      root.activeElement = null;
      if (html.includes('class="jolder"')) {
        const button = nodes.jolder = { className: "jolder", dataset: {}, on: {}, addEventListener(type, fn) { this.on[type] = fn; }, remove() { delete nodes.jolder; } };
        button.focus = () => { root.activeElement = button; };
      }
      if (html.includes('class="jmore"')) nodes.jmore = { set innerHTML(rows) { older(rows); } };
      older(html.match(/<div class="jmore">([\s\S]*?)<\/div><div class="gen/)?.[1] || "");
    },
    contains: (el) => !!el && Object.values(nodes).includes(el),
    querySelector: (q) => ({ ".jolder": nodes.jolder, ".jmore": nodes.jmore, ".jmore .gen": nodes.first })[q] || null,
    querySelectorAll: (q) => (q === "[data-focus]" && nodes.first ? [nodes.first] : []),
  };
  function older(rows) {
    const key = rows.match(/^<div class="gen" tabindex="-1" data-focus="(\w+)"/)?.[1];
    if (!key) return;
    const first = nodes.first = { className: "gen", dataset: { focus: key }, focus: () => { root.activeElement = first; } };
  }
  const life = { state: "child", attributes: { world: "pond", roster: [], species: "duck", generation: generations + 1,
    journal: Array.from({ length: generations }, (_, i) => ({ generation: i + 1, name: `Pip ${i + 1}`, species: "duck" })) } };
  const ctx = {};
  vm.runInNewContext(`const BASE = ""; const VERSION = "1"; const SAY_NOTE = ""; const PASSING_CLASSES = new Set();
    const escape = String; const sharedScreen = () => false; const findsShown = () => true; const gamesPlayed = () => 0;
    const loadJson = async () => ({ name: "Duck" });
    this.make = (more) => ({ ${["_setStatus", "_refocus", "_renderJournal"].map(method).join(",\n")}, ...more });`, ctx);
  const none = () => {};
  const card = ctx.make({ shadowRoot: root, _hass: {}, _worldName: () => "Pond", _pageBand: () => "", _pageShown: () => true,
    _state: () => life, _bond: () => ({ attempts: { finished: life.finished || 0, left: 0 } }), _dreamSaid: () => "", _weekStrip: () => "",
    _photoRow: () => "", _partyRow: () => "", _memories: () => "", _keepsakeHtml: () => "" });
  for (const name of ["_eraseLeft", "_eraseNote", "_statusCueWatch", "_journalLink", "_findsLink", "_everyWorldLink", "_tileLines", "_tapped"]) card[name] = none;
  const s = { status, journal: true, ids: {} };
  card._slides = [s];
  return { card, s, status, root, life, nodes: () => nodes };
}

test("row 18: a journal redraw keeps the scroll and the focus with the older generations open", async () => {
  const h = journal(7);
  await h.card._renderJournal(h.s);
  assert.ok(!h.nodes().first && h.nodes().jolder);
  h.nodes().jolder.on.click({ stopPropagation() {}, currentTarget: h.nodes().jolder });
  assert.equal(h.root.activeElement, h.nodes().first);
  assert.equal(h.nodes().jolder, undefined);
  h.status.scrollTop = 462;
  const [before, was] = [h.status.shown, h.nodes().first];
  h.life.finished = 3; // a game ended
  await h.card._renderJournal(h.s);
  assert.notEqual(h.status.shown, before);
  assert.notEqual(h.nodes().first, was);
  assert.match(h.status.shown, /<div class="jmore"><div class="gen"[^>]*>gen 1 /, "the rows are in the page that is drawn, not added after");
  assert.equal(h.status.scrollTop, 462);
  assert.equal(h.root.activeElement, h.nodes().first);
  assert.equal(h.nodes().jolder, undefined);
});

// ---- row 19: the wake pill ----

test("row 19: a pill that goes while it has the focus passes it to the status chip, and only then", () => {
  const body = grab(/ {4}const wakeable = [\s\S]*?\n {4}s\.wakepill\.hidden = !wakeable;\n/);
  const run = new Function("s", "rest", "sharedScreen", body);
  for (const [state, focused, moved] of [["off", true, true], ["off", false, false], ["on", true, false]]) {
    const chip = { focus() { card.shadowRoot.activeElement = chip; } };
    const s = { wakepill: { hidden: false } };
    const elsewhere = {};
    const card = { shadowRoot: { activeElement: focused ? s.wakepill : elsewhere }, _state: () => ({ state }),
      _card: { querySelector: (q) => (q === ".statusbtn" ? chip : null) } };
    run.call(card, s, "resting", () => false);
    assert.equal(s.wakepill.hidden, state === "off");
    assert.equal(card.shadowRoot.activeElement, moved ? chip : focused ? s.wakepill : elsewhere);
  }
});

// ---- row 21: Escape ----

function escapeCard({ open = true, ...state } = {}) {
  const { make } = vm.runInNewContext(`({ make: () => ({ ${method("_statusEscape")} }) })`);
  const log = [];
  const card = Object.assign(make(), { _toggleStatus: () => log.push("close"), _nameKeep: () => log.push("keep"),
    _card: { querySelector: (q) => ({ focus: () => log.push(`focus ${q}`) }) } });
  const s = { ...state, screen: { classList: { contains: (c) => c === "show-status" && open } },
    status: { querySelector: (q) => ({ click: () => log.push(`click ${q}`) }) } };
  const press = (key = "Escape", defaultPrevented = false) => {
    const e = { key, defaultPrevented, preventDefault() { e.defaultPrevented = true; } };
    card._statusEscape(s, e);
    return e;
  };
  return { card, log, press };
}

test("row 21: Escape closes the status from anywhere on the card, or steps back one page", () => {
  assert.match(src, /this\._card\.addEventListener\("keydown", \(e\) => this\._statusEscape\(this\._slides\?\.\[this\._index\], e\)\);/);
  assert.match(src, /s\.status\.addEventListener\("keydown", \(e\) => this\._statusEscape\(s, e\)\);/);
  for (const [state, log] of [[{}, ["close", "focus .statusbtn"]], [{ laySheet: true }, ["click .layback"]], [{ nameSheet: true }, ["keep"]],
    ...["settings", "journal", "finds", "everyWorld", "memoryPage"].map((page) => [{ [page]: true }, ["click .sback"]])]) {
    const h = escapeCard(state);
    assert.ok(h.press().defaultPrevented);
    assert.deepEqual(h.log, log);
  }
});

test("row 21: with no status open, another key, or an Escape something else used, nothing happens", () => {
  const shut = escapeCard({ open: false });
  assert.equal(shut.press().defaultPrevented, false); // a mode's own Escape still hears it
  const open = escapeCard();
  open.press("Enter");
  open.press("Escape", true);
  assert.deepEqual([...shut.log, ...open.log], []);
  assert.doesNotThrow(() => open.card._statusEscape(undefined, { key: "Escape" })); // no pet yet
});
