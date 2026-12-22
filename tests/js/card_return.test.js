// The card out of view and back, in a real browser: Home Assistant takes a hidden tab's panel out of the page
// after 5 minutes and puts it back inside its own visibilitychange handler; a conditional card is taken off the
// page and still gets hass; a kept moment lands while nobody can see it; a pet leaves the shelf.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServer } = require("../../dev/bench/server");
const { ensureBuilt } = require("../../scripts/build-card");

let chromium;
try { ({ chromium } = require("playwright")); } catch {}
const skip = chromium ? false : "Playwright is not installed";
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

async function withCard(run, { pets = 1, attached = true, parks = false } = {}) {
  ensureBuilt({ quiet: true });
  const { server, url } = await startServer();
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 430, height: 850 }, reducedMotion: "reduce", timezoneId: "UTC" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.install({ time: new Date("2026-11-10T09:00:00Z") });
    await page.route(`${url}/`, (route) => route.fulfill({
      contentType: "text/html", body: '<main id="stage" style="width: 420px"></main>',
    }));
    await page.goto(url);
    await page.addScriptTag({ url: `${url}/virtual_pet/frontend/hatch-pet-card.js` });
    await page.evaluate(async ({ pets, attached, parks }) => {
      customElements.define("home-assistant", class extends HTMLElement {});
      await customElements.whenDefined("hatch-pet-card");
      localStorage.setItem("hatch-booted", "1");
      let hidden = false;
      Object.defineProperty(document, "hidden", { get: () => hidden });
      const stage = document.getElementById("stage");
      if (parks) { // as HA's partial-panel-resolver does; its listener is there before the card's
        let timer, panel;
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) {
            timer = setTimeout(() => { panel = stage.lastChild; panel.remove(); }, 300000);
          } else {
            clearTimeout(timer);
            if (panel) stage.append(panel);
            panel = null;
          }
        });
      }
      window.setHidden = (value) => { hidden = value; document.dispatchEvent(new Event("visibilitychange")); };
      window.calls = [];
      window.channels = [];
      const ready = window.ready = new Set();
      const connection = {
        addEventListener: (type, fn) => { if (type === "ready") ready.add(fn); },
        removeEventListener: (type, fn) => ready.delete(fn),
        subscribeMessage(fn) {
          channels.push(fn);
          queueMicrotask(() => fn({ moments: [], house: {}, mine: {} }));
          return Promise.resolve(() => { window.channels = channels.filter((f) => f !== fn); });
        },
      };
      const states = {}, entities = {}, devices = {};
      for (let i = 0; i < pets; i++) {
        devices[`pet_${i}`] = { name: `Pet ${i}` };
        const put = (key, state, attributes = {}) => {
          const entity_id = `sensor.pet_${i}_${key}`;
          entities[entity_id] = { device_id: `pet_${i}`, platform: "virtual_pet", entity_id, translation_key: key };
          states[entity_id] = { state, attributes, last_updated: new Date().toISOString() };
        };
        put("life_stage", "child", { world: "tidepool", species: "otter", roster: ["otter"], age_days: 3 });
        put("mood", "content", { flags: [] });
        put("last_care", "feed", { log: [], moments: [] });
      }
      window.hass = {
        states, entities, devices, connection, user: { id: "one", name: "Ann" }, callWS: async () => ({}),
        callService: async (_domain, service) => { calls.push(service); return {}; },
      };
      // A state push; `moments` also go on the first pet's list.
      window.push = (...moments) => {
        const id = "sensor.pet_0_last_care";
        const was = hass.states[id];
        const now = new Date().toISOString();
        window.hass = { ...hass, states: { ...hass.states, [id]: { ...was, last_updated: now,
          attributes: { ...was.attributes, moments: [...moments.map((m) => ({ at: now, ...m })), ...was.attributes.moments] } } } };
        for (const c of cards) c.hass = hass;
      };
      window.leave = (i) => {
        const device = `pet_${i}`;
        const keep = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !k.includes(device)));
        window.hass = { ...hass, states: keep(hass.states), entities: keep(hass.entities), devices: keep(hass.devices) };
        for (const c of cards) c.hass = hass;
      };
      window.said = [];
      window.looks = 0;
      window.cards = [];
      window.makeCard = () => {
        const card = document.createElement("hatch-pet-card");
        card.setConfig({});
        const say = card._sayLine, look = card._newLook;
        card._sayLine = function (s, q) { said.push(q.text); return say.call(this, s, q); };
        card._newLook = function (...args) { window.looks++; return look.apply(this, args); };
        cards.push(card);
        card.hass = hass;
        return card;
      };
      window.card = makeCard();
      if (attached) stage.append(card);
    }, { pets, attached, parks });
    if (attached) await settle(page);
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
}

// Art loads on the real network, the rest on the page's clock.
async function settle(page) {
  for (let i = 0; i < 40; i++) {
    await page.clock.runFor(1000);
    if (await page.evaluate(() => card._slides?.length && card._slides[card._index].pendingArt === false)) break;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  await page.clock.runFor(30000);
  await page.evaluate(() => { said.length = calls.length = 0; window.looks = 0; });
}
const seen = (page) => page.evaluate(() => ({ looks, visits: calls.filter((c) => c === "visit").length, hiddenAt: card._hiddenAt }));

for (const parks of [false, true]) {
  test(`back after hours hidden is one new look, on fresh states (${parks ? "the panel was taken out" : "the card stayed"})`, { skip }, () =>
    withCard(async (page) => {
      await page.evaluate(() => setHidden(true));
      await page.clock.runFor(6 * MIN);
      assert.equal(await page.evaluate(() => card.isConnected), !parks);
      await page.clock.fastForward(20 * HOUR); // over midnight too: the day's own new look is this one
      await page.evaluate(() => { setHidden(false); card.hass = hass; });
      await page.clock.runFor(3000);
      assert.deepEqual(await seen(page), { looks: 1, visits: 0, hiddenAt: null }, "held on yesterday's states");
      await page.evaluate(() => push());
      await page.clock.runFor(20000);
      assert.deepEqual(await seen(page), { looks: 1, visits: 1, hiddenAt: null });
      await page.evaluate(() => setHidden(true));
      await page.clock.runFor(10000);
      await page.evaluate(() => { setHidden(false); push(); });
      await page.clock.runFor(10000);
      assert.equal((await seen(page)).looks, 1, "ten seconds away is no new look");
    }, { parks }));
}

test("a card taken off the page before the tab hid also looks again, once", { skip }, () => withCard(async (page) => {
  await page.evaluate(() => card.remove());
  await page.clock.runFor(1000);
  await page.evaluate(() => setHidden(true));
  await page.clock.fastForward(5 * HOUR);
  await page.evaluate(() => { setHidden(false); stage.append(card); });
  await page.clock.runFor(1000);
  assert.deepEqual(await seen(page), { looks: 1, visits: 0, hiddenAt: null });
  // Back on the page first, and the tab shown after: the same one look.
  await page.evaluate(() => { push(); card.remove(); setHidden(true); });
  await page.clock.fastForward(5 * HOUR);
  await page.evaluate(() => { stage.append(card); setHidden(false); });
  await page.clock.runFor(1000);
  assert.equal((await seen(page)).looks, 2);
  // Off the page for a moment (a view switch): nothing starts again.
  await page.evaluate(() => { push(); card.remove(); });
  await page.clock.runFor(MIN);
  await page.evaluate(() => { stage.append(card); });
  await page.clock.runFor(1000);
  assert.equal((await seen(page)).looks, 2);
}));

const TEEN = /I'm a teen now!/;
const teens = async (page) => (await page.evaluate(() => said)).filter((text) => TEEN.test(text));
const HIDE = {
  "a hidden tab": [() => setHidden(true), () => setHidden(false)],
  "a card off the page": [() => card.remove(), () => { stage.append(card); }],
};
for (const [how, [away, back]] of Object.entries(HIDE)) {
  for (const gone of [2 * MIN, 4 * HOUR]) {
    test(`a kept moment in ${how} is told on the return after ${gone / MIN} min, once`, { skip }, () => withCard(async (page) => {
      await page.evaluate(away);
      await page.clock.runFor(MIN);
      await page.evaluate(() => push({ type: "stage_changed", stage: "teen" }));
      await page.clock.runFor(5000);
      assert.deepEqual(await page.evaluate(() => said), [], "nothing is said to nobody");
      await page.clock.fastForward(gone);
      await page.evaluate(back);
      await page.evaluate(() => push());
      await page.clock.runFor(40000);
      assert.deepEqual(await teens(page), ["guess what! I'm a teen now!"]);
      // Not again: a push, another short absence, a fresh page.
      await page.evaluate(away);
      await page.clock.runFor(MIN);
      await page.evaluate(back);
      await page.evaluate(() => { push(); cards.pop().remove(); window.card = makeCard(); stage.append(card); });
      await page.clock.runFor(40000);
      assert.equal((await teens(page)).length, 1);
    }));
  }
}

test("the viewer's own moment in a hidden tab waits too, and is not told on a shared screen", { skip }, () => withCard(async (page) => {
  const bond = () => channels.forEach((fn) => fn({ moment: { type: "bond_up", level: 2, at: new Date().toISOString() } }));
  await page.evaluate(() => setHidden(true));
  await page.evaluate(bond);
  await page.clock.runFor(1000);
  assert.deepEqual(await page.evaluate(() => said), []);
  await page.evaluate(() => { setHidden(false); push(); });
  await page.clock.runFor(20000);
  assert.equal((await page.evaluate(() => said)).length, 1);
  await page.evaluate(() => { said.length = 0; setHidden(true); });
  await page.clock.runFor(1000);
  await page.evaluate(bond);
  await page.evaluate(() => { localStorage.setItem("hatch-shared-screen", "on"); setHidden(false); push(); });
  await page.clock.runFor(20000);
  assert.equal(await page.evaluate(() => sharedScreen()), true);
  assert.deepEqual(await page.evaluate(() => said), []);
}));

test("a moment another tab has said is not told again on the return", { skip }, () => withCard(async (page) => {
  await page.evaluate(() => setHidden(true));
  await page.evaluate(() => push({ type: "stage_changed", stage: "teen" }));
  await page.clock.runFor(1000);
  await page.evaluate(() => {
    card._markSaid(card._slides[0], hass.states["sensor.pet_0_last_care"].attributes.moments[0].at); // the other tab
    setHidden(false);
  });
  await page.clock.runFor(20000);
  assert.deepEqual(await teens(page), []);
}));

test("a pet to the left leaves: the pet on show and its open page stay", { skip }, () => withCard(async (page) => {
  await page.evaluate(() => { card._go(1); card._toggleStatus(card._slides[1]); window.was = card._slides[1]; });
  await page.clock.runFor(2000);
  const now = () => page.evaluate(() => ({ pet: card._slides[card._index].ids.device, same: card._slides[card._index] === was,
    open: was.screen.classList.contains("show-status"), title: card.shadowRoot.querySelector(".title").textContent,
    pets: card._slides.map((s) => s.ids.device), slides: card.shadowRoot.querySelectorAll(".slide").length }));
  await page.evaluate(() => leave(0));
  await page.clock.runFor(2000);
  assert.deepEqual(await now(), { pet: "pet_1", same: true, open: true, title: "Pet 1", pets: ["pet_1", "pet_2"], slides: 2 });
  await page.evaluate(() => leave(2));
  await page.clock.runFor(2000);
  assert.deepEqual(await now(), { pet: "pet_1", same: true, open: true, title: "Pet 1", pets: ["pet_1"], slides: 1 });
}, { pets: 3 }));

test("the pet on show leaves: its neighbour comes forward, with nothing open", { skip }, () => withCard(async (page) => {
  await page.evaluate(() => { card._go(1); card._toggleStatus(card._slides[1]); });
  await page.clock.runFor(2000);
  await page.evaluate(() => leave(1));
  await page.clock.runFor(2000);
  assert.deepEqual(await page.evaluate(() => {
    const s = card._slides[card._index];
    return [s.ids.device, s.screen.classList.contains("show-status"), card.shadowRoot.querySelector(".title").textContent];
  }), ["pet_2", false, "Pet 2"]);
}, { pets: 3 }));

test("a card off the page holds no listener on the connection, whatever hass it gets", { skip }, () => withCard(async (page) => {
  const listeners = () => page.evaluate(() => ready.size);
  assert.equal(await listeners(), 1);
  await page.evaluate(() => { card.remove(); push(); });
  assert.equal(await listeners(), 0);
  await page.evaluate(() => { stage.append(card); push(); });
  assert.equal(await listeners(), 1);
  await page.evaluate(() => { makeCard(); });
  assert.equal(await listeners(), 1, "nor a card never put on the page");
}));

test("devices takes one ID or a list, and anything else is a config error", { skip }, () => withCard(async (page) => {
  assert.deepEqual(await page.evaluate(() => ["pet_1", ["pet_1"]].map((devices) => {
    card.setConfig({ devices });
    return card._devices().map((d) => d.device);
  })), [["pet_1"], ["pet_1"]]);
  assert.deepEqual(await page.evaluate(() => [{ a: 1 }, 5, true].map((devices) => {
    try { card.setConfig({ devices }); } catch (err) { return err.message; }
    return "taken";
  })), Array(3).fill("devices must be a device ID or a list of device IDs"));
  assert.equal(await page.evaluate(() => { card.setConfig({ devices: null }); return card._devices().length; }), 2);
}, { pets: 2 }));
