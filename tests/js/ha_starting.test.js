// A card that is open while Home Assistant starts: the pet's entities have no state yet, and the
// integration's files answer 404 for a while. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const { startServer } = require("../../dev/bench/server");
const { ensureBuilt } = require("../../scripts/build-card");

let chromium;
try { ({ chromium } = require("playwright")); } catch {}
const skip = chromium ? false : "Playwright is not installed";

async function withCard({ stage = "baby", clock = false, before } = {}, run) {
  ensureBuilt({ quiet: true });
  const { server, url } = await startServer();
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 430, height: 850 }, reducedMotion: "reduce" });
    if (clock) await page.clock.install();
    await page.route(`${url}/`, (route) => route.fulfill({
      contentType: "text/html", body: '<main id="stage" style="width: 420px"></main>',
    }));
    await before?.(page);
    await page.goto(url);
    await page.evaluate(() => {
      customElements.define("home-assistant", class extends HTMLElement {});
      localStorage.setItem("hatch-booted", "1");
    });
    await page.addScriptTag({ url: `${url}/virtual_pet/frontend/hatch-pet-card.js` });
    await page.evaluate((stage) => {
      const entities = {};
      const states = { "sun.sun": { state: "above_horizon", attributes: {} } };
      const put = (key, state, attributes = {}) => {
        const entity_id = `sensor.pip_${key}`;
        entities[entity_id] = { device_id: "pip", platform: "virtual_pet", entity_id, translation_key: key };
        states[entity_id] = { state, attributes, last_updated: "2026-12-04T12:00:00Z" };
      };
      put("life_stage", stage, { world: "woodland", species: "bird", roster: ["bird"] });
      put("mood", "content", { flags: [] });
      const connection = { subscribeMessage: (fn) => {
        queueMicrotask(() => fn({ moments: [], house: {}, mine: {} }));
        return Promise.resolve(() => {});
      } };
      window.hass = {
        states, entities, devices: { pip: { name: "Pip" } }, connection,
        callWS: async () => ({}), callService: async () => ({}), user: { id: "synthetic" },
      };
      window.card = document.createElement("hatch-pet-card");
      window.card.setConfig({ seasonal: false });
      window.card.hass = window.hass;
      document.getElementById("stage").append(window.card);
    }, stage);
    await page.waitForFunction(() => window.card._slides[0]?.pendingArt === false);
    await run(page);
  } finally {
    await browser?.close();
    server.close();
  }
}

const drawn = (page) => page.evaluate(() => {
  const s = window.card._slides[0];
  return { reloading: s.reloading, bubble: s.bubble.textContent, egg: s.egg, seen: s.stageSeen,
    faded: s.screen.classList.contains("faded") };
});
const setHass = (page, change) => page.evaluate(async (change) => {
  const { hass, card } = window;
  const next = { ...hass, states: { ...hass.states }, entities: { ...hass.entities } };
  if (change !== "back") delete next.states["sensor.pip_life_stage"];
  if (change === "disabled") delete next.entities["sensor.pip_life_stage"];
  next.states["sensor.pip_mood"] = { ...hass.states["sensor.pip_mood"], last_updated: change };
  card._config = { ...card._config, devices: ["pip"] };
  card.hass = next;
  await new Promise((r) => setTimeout(r, 100));
}, change);

for (const stage of ["baby", "egg"]) {
  test(`a ${stage} whose life stage has no state yet is reloading, and comes back`, { skip }, async () => {
    await withCard({ stage }, async (page) => {
      const before = await drawn(page);
      assert.equal(before.reloading, false);
      await setHass(page, "missing");
      const gone = await drawn(page);
      assert.equal(gone.reloading, true);
      assert.equal(gone.faded, true);
      assert.equal(gone.egg, before.egg, "the last picture stays");
      assert.equal(gone.seen, before.seen, "it never reads as another stage");
      await setHass(page, "back");
      const back = await drawn(page);
      assert.equal(back.reloading, false);
      assert.equal(back.faded, false);
      assert.equal(back.egg, before.egg);
    });
  });
}

test("a pet whose life stage entity is disabled or removed is not stuck on reloading", { skip }, async () => {
  await withCard({}, async (page) => {
    await setHass(page, "disabled");
    const now = await drawn(page);
    assert.equal(now.reloading, false);
    assert.equal(now.faded, false);
  });
});

test("art that failed while Home Assistant started is fetched again", { skip }, async () => {
  let failures = 0;
  await withCard({ before: (page) => page.route(/\/frontend\/.*\.png/, (route) => {
    if (/day|night/.test(route.request().url()) && failures < 1) {
      failures++;
      return route.fulfill({ status: 404 });
    }
    return route.continue();
  }) }, async (page) => {
    await page.waitForFunction(() => window.card._slides[0].bg.naturalWidth > 0, null, { timeout: 8000 });
    assert.equal(failures, 1);
  });
});

test("missing art is retried a few times and no more, and never over a newer picture", { skip }, async () => {
  const asked = {};
  await withCard({ clock: true, before: (page) => page.route(/\/(gone|moved)\.png/, (route) => {
    const name = /(gone|moved)\.png/.exec(route.request().url())[1];
    asked[name] = (asked[name] || 0) + 1;
    return route.fulfill({ status: 404 });
  }) }, async (page) => {
    // Two images of the slide that nothing else draws on a well pet.
    await page.evaluate(() => {
      const s = window.card._slides[0];
      s.poops[0].setAttribute("src", "/gone.png");
      s.poops[1].setAttribute("src", "/moved.png");
    });
    await page.waitForTimeout(200);
    await page.evaluate(() => window.card._slides[0].poops[1].setAttribute("src", "data:,new"));
    for (let i = 0; i < 12; i++) {
      await page.clock.runFor(61000);
      await page.waitForTimeout(60);
    }
    assert.equal(asked.gone, 6, "once, then five more");
    assert.equal(asked.moved, 1);
    assert.equal(await page.evaluate(() => window.card._slides[0].poops[1].getAttribute("src")), "data:,new");
  });
});
