// The journal's Finds (parity item 10): the link sits near the top, a failed read keeps the page
// with "retry" (one read at a time, never an automatic one), a late or foreign reply is dropped,
// and coming back keeps the journal's scroll and focus. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  (?:async )?${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`)).trim();

function load(reads) {
  const store = new Map();
  const ctx = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem() {}, removeItem() {} } };
  vm.runInNewContext([
    grab(/\nconst SHARED_KEY = [^\n]*\n/),
    grab(/\nfunction sharedScreen\(\) \{[\s\S]*?\n\}\n/),
    "const findsShown = () => true; const escape = (x) => String(x); const collectionTiles = () => [];",
    "const SAY_NOTE = ''; const BASE = ''; const VERSION = 1;",
    `function makeCard(reads) {
      const card = {
        renders: 0, retriesStarted: 0,
        _hass: { callWS(msg) { card.retriesStarted++; return reads.shift()(msg); } },
        _worlds: {}, shadowRoot: { activeElement: null },
        _worldName() { return "Hearth"; },
        _state() { return null; },
        _renderStatus(s) { card.renders++; if (s.finds) card._renderFinds(s); },
        _setStatus(s, html) { if (s.statusHtml === html) return false; s.statusHtml = html; s.html = html; return true; },
        _findsLink() {},
        _tapped() {},
        ${method("_pageBand")},
        ${method("_journalPlace")},
        ${method("_holdScroll")},
        ${method("_loadFinds")},
        ${method("_fetchFinds")},
        ${method("_renderFinds")},
        ${method("_dropFinds")},
      };
      return card;
    }
    function makeSlide(id = "sensor.pip_life_stage") {
      const handlers = [];
      const status = { scrollTop: 0, contains: () => false, querySelectorAll: () => [],
        querySelector(sel) { return sel === ".fretry" && /fretry/.test(status.html || "") ? { addEventListener(t, fn) { handlers.push(fn); }, focus() {} } : null; } };
      const s = { ids: { "sensor.life_stage": id }, finds: true, journal: false, status, handlers };
      Object.defineProperty(status, "html", { get: () => s.html });
      return s;
    }`,
    "this.out = { makeCard, makeSlide, SHARED_KEY };",
  ].join("\n"), ctx);
  return { ...ctx.out, store };
}
const tick = () => new Promise((r) => setImmediate(r));
const click = (s) => s.handlers.at(-1)({ stopPropagation() {}, currentTarget: {} });

test("the journal puts the finds link near the top, with no foot row", () => {
  const html = src.match(/const html = `\n\s+\$\{this\._pageBand\("‹ status", `\$\{heading\} · gen[\s\S]*?\n      `|const html = `\n\s+\$\{this\._pageBand\("‹ status"[\s\S]*?<\/div>`;/)[0];
  assert.ok(html.indexOf('class="flink"') > 0);
  assert.ok(html.indexOf('class="flink"') < html.indexOf('class="jgrid"'));
  assert.ok(!/jfoot/.test(html));
});

test("a failed read keeps the page with retry, and nothing reads again by itself", async () => {
  const reads = [() => Promise.reject(new Error("x"))];
  const { makeCard, makeSlide } = load();
  const card = makeCard(reads);
  const s = makeSlide();
  card._renderFinds(s); // opens: one read
  assert.match(s.html, /opening…/);
  await tick(); await tick();
  assert.equal(s.finds, true);
  assert.equal(s.findsError, true);
  assert.match(s.html, /class="log ferror" role="status">couldn't load the finds\./);
  assert.match(s.html, /class="bell fretry" data-focus="fretry" aria-disabled="false">retry</);
  const calls = card.retriesStarted;
  for (let i = 0; i < 5; i++) card._renderFinds(s); // ticks redraw the page
  await tick();
  assert.equal(card.retriesStarted, calls);
});

test("retry reads once, shows trying…, ignores a second tap, and a success replaces the page", async () => {
  let release;
  const reads = [() => Promise.reject(new Error("x")), () => new Promise((r) => { release = r; })];
  const { makeCard, makeSlide } = load();
  const card = makeCard(reads);
  const s = makeSlide();
  card._renderFinds(s);
  await tick(); await tick();
  click(s);
  click(s); // a double tap
  await tick();
  assert.equal(card.retriesStarted, 2);
  assert.match(s.html, /aria-disabled="true">trying…</);
  release({ world: "hearth" });
  await tick(); await tick();
  assert.equal(s.findsError, false);
  assert.match(s.html, /class="fgrid"/);
  assert.ok(!/fretry/.test(s.html));
});

test("a second failure puts retry back", async () => {
  const reads = [() => Promise.reject(new Error("x")), () => Promise.reject(new Error("y"))];
  const { makeCard, makeSlide } = load();
  const card = makeCard(reads);
  const s = makeSlide();
  card._renderFinds(s);
  await tick(); await tick();
  click(s);
  await tick(); await tick();
  assert.equal(s.findsError, true);
  assert.match(s.html, /aria-disabled="false">retry</);
});

test("a reply that comes after the page was dropped, or for another pet, is not shown", async () => {
  let release;
  const reads = [() => new Promise((r) => { release = r; })];
  const { makeCard, makeSlide } = load();
  const card = makeCard(reads);
  const s = makeSlide();
  card._renderFinds(s);
  await tick();
  card._dropFinds(s); // a shared-screen flip or another pet
  release({ world: "hearth" });
  await tick(); await tick();
  assert.equal(s.findsData, null);
  // data read for another pet is not drawn either
  s.findsData = { reply: { world: "hearth" }, own: true, id: "sensor.other_life_stage" };
  s.statusHtml = null;
  const before = card.retriesStarted;
  card._renderFinds(s);
  await tick();
  assert.equal(card.retriesStarted, before + 1); // it reads this pet's own
});

test("a failure that lands after a drop leaves no error behind", async () => {
  let fail;
  const reads = [() => new Promise((_, r) => { fail = r; })];
  const { makeCard, makeSlide } = load();
  const card = makeCard(reads);
  const s = makeSlide();
  card._renderFinds(s);
  await tick();
  card._dropFinds(s);
  fail(new Error("x"));
  await tick(); await tick();
  assert.equal(s.findsError, false);
});

test("the journal's place is kept for the same pet and screen only, and goes with the page", () => {
  const { makeCard, makeSlide } = load();
  const card = makeCard([]);
  const s = makeSlide();
  s.status.scrollTop = 321;
  assert.deepEqual(JSON.parse(JSON.stringify(card._journalPlace(s))), { top: 321, id: "sensor.pip_life_stage", shared: false });
  s.journalAt = card._journalPlace(s);
  card._dropFinds(s);
  assert.equal(s.journalAt, null);
  const body = method("_renderJournal");
  assert.match(body, /at\.id === s\.ids\?\.\["sensor\.life_stage"\] && at\.shared === sharedScreen\(\)\) this\._holdScroll\(s, at\.top\)/);
  assert.ok(body.indexOf("if (older.length && s.olderOpen) showOlder();") < body.indexOf("this._holdScroll"));
  assert.match(method("_journalLink"), /s\.journalAt = null;/);
});

test("scroll is held again when a picture above settles, until the reader scrolls", () => {
  const { makeCard, makeSlide } = load();
  const card = makeCard([]);
  const s = makeSlide();
  s.journal = true;
  let onLoad;
  s.status.querySelectorAll = () => [{ complete: false, addEventListener(t, fn) { onLoad = fn; } }];
  card._holdScroll(s, 400);
  assert.equal(s.status.scrollTop, 400);
  s.status.scrollTop = 120; // the page was short, clamped: still where the hold left it? no: reader moved
  onLoad();
  assert.equal(s.status.scrollTop, 120); // a reader's scroll is not fought
});
