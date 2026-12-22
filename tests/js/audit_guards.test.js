// Guards the 2026-12-22 audit could remove with no test failing (its finding T5). The whole card and the
// loader run here on a bare page, nothing is read out of their text. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const src = require("./card-source");

const ROOT = path.join(__dirname, "../..");
const DAY = 86400000;

function load() {
  const store = new Map();
  const said = [];
  const window = { addEventListener() {}, customElements: { get() {}, define() {} } };
  const context = {
    window, HTMLElement: class {}, setTimeout, clearTimeout, URL, location: { search: "" }, navigator: {},
    customElements: { whenDefined: () => new Promise(() => {}), get() {}, define() {} },
    document: Object.assign(new EventTarget(), { hidden: false }),
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    console: { ...console, info: (...args) => said.push(args.join(" ")) },
    fetch: async () => ({ ok: true, json: async () => ({ name: "Duck" }) }),
    localStorage: {
      getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k),
    },
  };
  const api = vm.runInNewContext(`${src}
    ;({ Card: HatchPetCard, stash: saveStashedAnswers, kept: stashedAnswers, SHARED_KEY, ANSWER_KEEP_DAYS })`, context);
  return { ...api, store, said };
}

// ---- answers kept on this device ----

function answers(reply = async () => ({})) {
  const w = load();
  const card = new w.Card();
  const sent = [];
  card._hass = { user: { id: "ada" }, callWS: (msg) => { sent.push(msg); return reply(msg); } };
  const answer = (id, age = 0) =>
    ({ id, entity: "sensor.pip_life_stage", question: "fav_season", answer: "autumn", at: Date.now() - age });
  return { ...w, card, sent, answer, ids: () => w.kept("ada").map((a) => a.id) };
}

test("a kept answer waits while the screen is shared, and goes out once it is not", async () => {
  const w = answers();
  w.stash("ada", [w.answer("a")]);
  w.store.set(w.SHARED_KEY, "on");
  await w.card._resendAnswers();
  assert.equal(w.sent.length, 0);
  assert.deepEqual([...w.ids()], ["a"]);
  w.store.delete(w.SHARED_KEY);
  await w.card._resendAnswers();
  assert.equal(w.sent.length, 1);
  assert.deepEqual([...w.ids()], []);
});

test("a screen that becomes shared while an answer is on its way sends no more of them", async () => {
  const w = answers(async () => { w.store.set(w.SHARED_KEY, "on"); });
  w.stash("ada", [w.answer("a"), w.answer("b")]);
  await w.card._resendAnswers();
  assert.equal(w.sent.length, 1);
  assert.ok(w.ids().includes("b"));
});

test("a kept answer that is too old is dropped, not sent", async () => {
  const w = answers(async () => { throw { code: "offline" }; }); // a failure keeps what is still good
  const keep = w.ANSWER_KEEP_DAYS * DAY;
  w.stash("ada", [w.answer("old", keep + 60000), w.answer("recent", keep - 60000)]);
  await w.card._resendAnswers();
  assert.equal(w.sent.length, 1);
  assert.deepEqual([...w.ids()], ["recent"]);
});

test("an answer the server refuses is dropped and the next one goes out; another error keeps both", async () => {
  for (const code of ["not_asked", "invalid_answer"]) {
    const w = answers(async () => { throw { code }; });
    w.stash("ada", [w.answer("a"), w.answer("b")]);
    await w.card._resendAnswers();
    assert.equal(w.sent.length, 2, code);
    assert.deepEqual([...w.ids()], [], code);
  }
  const w = answers(async () => { throw { code: "unknown_error" }; });
  w.stash("ada", [w.answer("a"), w.answer("b")]);
  await w.card._resendAnswers();
  await w.card._resendAnswers(); // too soon after a failure
  assert.equal(w.sent.length, 1);
  assert.deepEqual([...w.ids()], ["a", "b"]);
});

// ---- the theme ----

test("the card wears the class of Home Assistant's own theme, and none when it doesn't say", () => {
  const { Card } = load();
  const card = new Card();
  const on = new Set();
  card._card = { classList: { toggle: (name, want) => (want ? on.add(name) : on.delete(name)) } };
  card._update = () => {}; // only the theme is looked at
  for (const [darkMode, want] of [[true, ["ha-dark"]], [false, ["ha-light"]], [undefined, []]]) {
    card.hass = { themes: { darkMode }, states: {} };
    assert.deepEqual([...on], want, `darkMode ${darkMode}`);
  }
});

// ---- the journal ----

test("a pet's name is text in the journal's family line, for the pet now and those before it", async () => {
  const { Card } = load();
  const card = new Card();
  const evil = (n) => `<img src=x onerror=alert(${n})>`;
  let html = "";
  const s = {
    journal: true, ids: { device: "dev", "sensor.life_stage": "sensor.pip_life_stage" },
    status: {
      scrollTop: 0, set innerHTML(x) { html = x; }, get innerHTML() { return html; },
      contains: () => false, querySelector: () => null, querySelectorAll: () => [], classList: { toggle() {}, remove() {}, add() {} },
    },
  };
  card._slides = [s];
  card._statusCueWatch = () => {}; // the "more below" cue measures a real page
  card.shadowRoot = { activeElement: null };
  card._hass = {
    user: { id: "ada" }, devices: { dev: { name: evil(2) } },
    states: { "sensor.pip_life_stage": { state: "child", attributes: {
      world: "pond", species: "duck", roster: ["duck"], generation: 2, journal: [{ generation: 1, name: evil(1), species: "duck" }],
    } } },
  };
  await card._renderJournal(s);
  const rows = html.match(/<div class="gen[^]*?<\/div>/g) || [];
  assert.equal(rows.length, 2);
  rows.forEach((row, i) => {
    assert.match(row, new RegExp(`gen ${i + 1}\\b`));
    assert.ok(!row.includes("<img"), row);
    assert.ok(row.includes(`&#60;img src=x onerror=alert(${i + 1})&#62;`), row);
  });
});

test("the journal's photos are not drawn on a shared screen", () => {
  const { Card, store, SHARED_KEY } = load();
  const card = new Card();
  const s = { photos: new Map([[1, { photo: { name: "Pip", generation: 1, species: "duck" }, url: "blob:pip" }]]) };
  assert.match(card._photoRow(s), /blob:pip/);
  store.set(SHARED_KEY, "on");
  assert.equal(card._photoRow(s), "");
});

// ---- the loader ----

test("each retry of a card that did not load asks for a new address (a browser remembers a failed import)", async () => {
  const asked = [];
  const defined = new Map();
  const customElements = {
    get: (tag) => defined.get(tag), define: (tag, cls) => defined.set(tag, cls), whenDefined: async () => {},
  };
  const window = { customElements };
  // The loader as it is, but for import(): a vm script's own needs a node flag, so a stand-in is called.
  const loader = fs.readFileSync(path.join(ROOT, "src/card-loader.js"), "utf8").split("import(url)");
  assert.equal(loader.length, 2);
  vm.runInNewContext(loader.join("importCard(url)"), {
    window, customElements, HTMLElement: class {}, document: {},
    importCard: async (url) => { asked.push(url); throw new Error("offline"); },
  });
  await new Promise(setImmediate);
  const Loader = defined.get("hatch-pet-card");
  for (let i = 0; i < 3; i++) await assert.rejects(Loader.getConfigElement(), /offline/);
  assert.equal(asked.length, 3);
  assert.equal(new Set(asked).size, 3, asked.join("\n"));
  const at = (url) => new URL(url, "http://ha.local");
  for (const url of asked) {
    assert.equal(at(url).pathname, at(asked[0]).pathname);
    assert.equal(at(url).searchParams.get("v"), at(asked[0]).searchParams.get("v"));
  }
});

// ---- the version ----

test("the card says the integration's own version", () => {
  const dir = path.join(ROOT, "custom_components/virtual_pet");
  const { version } = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const banner = load().said.find((line) => line.includes("HATCH-PET-CARD"));
  assert.equal(banner.match(/\d+\.\d+\.\d+\S*/)[0], version);
  // Python's own constant, which test_init.py also holds to the manifest.
  assert.equal(fs.readFileSync(path.join(dir, "const.py"), "utf8").match(/^VERSION = "([^"]+)"/m)[1], version);
});

test("the card asks for a whole section, the loader and the card alike (half is 183 px on a phone)", () => {
  const read = (file) => fs.readFileSync(path.join(__dirname, "../../src", file), "utf8")
    .match(/getGridOptions\(\) \{\s*return (\{[^}]*\})/)[1];
  assert.match(read("card-loader.js"), /\bcolumns: 12\b/);
  assert.equal(read("card/card-base.js"), read("card-loader.js"));
});
