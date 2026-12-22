const test = require("node:test");
const assert = require("node:assert/strict");
const { startServer } = require("../../dev/bench/server");
const { ensureBuilt } = require("../../scripts/build-card");

let chromium;
try { ({ chromium } = require("playwright")); } catch {}
const skip = chromium ? false : "Playwright is not installed";
const assets = "/virtual_pet/frontend/";
const payload = /\/hatch-pet-card\.js(?:\?|$)/;

async function withPage(run) {
  ensureBuilt({ quiet: true });
  const { server, url } = await startServer();
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 430, height: 850 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(`${url}/`, (route) => route.fulfill({
      contentType: "text/html",
      body: '<main id="stage" style="width: 420px"></main>',
    }));
    await page.goto(url);
    await page.evaluate(() => {
      customElements.define("ha-form", class extends HTMLElement {});
      localStorage.setItem("hatch-booted", "1");
      window.registerHA = () => customElements.define("home-assistant", class extends HTMLElement {});
      window.makeShelf = ({ count = 1 } = {}) => {
        const types = [
          ["woodland", "bird"], ["woodland", "squirrel"], ["terrarium", "gecko"], ["terrarium", "tarantula"],
          ["hearth", "kitten"], ["hearth", "bunny"], ["tidepool", "otter"], ["tidepool", "octopus"],
        ];
        const states = { "sun.sun": { state: "above_horizon", attributes: {} } };
        const entities = {}, devices = {};
        const subscriptions = new Map();
        const connection = {
          subscribeMessage(fn, request) {
            subscriptions.set(request.entity_id, fn);
            queueMicrotask(() => fn({ moments: [], house: {}, mine: {} }));
            return Promise.resolve(() => {
              if (subscriptions.get(request.entity_id) === fn) subscriptions.delete(request.entity_id);
            });
          },
        };
        for (const [i, [world, species]] of types.slice(0, count).entries()) {
          const device = `pet_${i}`;
          devices[device] = { name: `Pet ${i}` };
          function put(key, state, attributes = {}) {
            const entity_id = `sensor.${device}_${key}`;
            entities[entity_id] = { device_id: device, platform: "virtual_pet", entity_id, translation_key: key };
            states[entity_id] = { state, attributes, last_updated: "2026-12-04T12:00:00Z" };
          }
          put("life_stage", "adult", { world, species, roster: [species] });
          put("mood", "content", { flags: [] });
        }
        const card = document.createElement("hatch-pet-card");
        card.setConfig({ seasonal: false });
        card.hass = {
          states, devices, entities, connection, callWS: async () => ({}),
          callService: async () => ({}), user: { id: "synthetic" },
        };
        document.getElementById("stage").append(card);
        return { card, subscriptions };
      };
    });
    await run(page, `${url}${assets}`);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    server.close();
  }
}

test("dashboard discovery is small, and editor and cards share the implementation", { skip }, async () => {
  await withPage(async (page, base) => {
    const requests = [];
    page.on("request", (request) => { if (payload.test(request.url())) requests.push(request.url()); });
    await page.addScriptTag({ url: `${base}hatch-card-loader.js`, type: "module" });
    assert.equal(await page.evaluate(() => window.customCards[0].type), "hatch-pet-card");
    assert.equal(await page.evaluate(() => customElements.get("hatch-pet-card") === undefined), true);
    await page.evaluate(() => window.registerHA());
    await page.waitForFunction(() => customElements.get("hatch-pet-card"));
    assert.equal(requests.length, 0);

    await page.evaluate(async () => {
      const editor = await customElements.get("hatch-pet-card").getConfigElement();
      editor.hass = { entities: {} };
      editor.setConfig({});
      document.body.append(editor);
    });
    await page.locator("hatch-pet-card-runtime-editor ha-form").waitFor({ state: "attached" });
    assert.equal(requests.length, 1);
    assert.match(requests[0], /\?v=[0-9a-f]{8}$/);
    await page.evaluate(() => { window.makeShelf(); window.makeShelf(); });
    await page.waitForFunction(() => document.querySelectorAll("hatch-pet-card-runtime").length === 2);
    assert.equal(requests.length, 1);
  });
});

test("a failed lazy request can retry, and a classic manual resource still works", { skip }, async () => {
  await withPage(async (page, base) => {
    let requests = 0;
    await page.route(payload, (route) => {
      requests++;
      return requests === 1 ? route.fulfill({ status: 503 }) : route.continue();
    });
    await page.evaluate(() => window.registerHA());
    await page.addScriptTag({ url: `${base}hatch-card-loader.js` });
    await page.evaluate(async () => {
      await customElements.whenDefined("hatch-pet-card");
      window.makeShelf();
    });
    await page.getByRole("button", { name: "Retry" }).click();
    await page.locator("hatch-pet-card-runtime .title").getByText("Pet 0").waitFor();
    assert.equal(requests, 2);
    await page.addScriptTag({ url: `${base}hatch-pet-card.js` });
    assert.equal(await page.evaluate(() => window.customCards.length), 1);
  });
  await withPage(async (page, base) => {
    await page.evaluate(() => window.registerHA());
    await page.addScriptTag({ url: `${base}hatch-pet-card.js` });
    await page.addScriptTag({ url: `${base}hatch-card-loader.js` });
    await page.evaluate(() => window.makeShelf());
    await page.locator("hatch-pet-card .title").getByText("Pet 0").waitFor();
    assert.equal(await page.locator("hatch-pet-card-runtime").count(), 0);
  });
});

test("an offscreen shelf waits, then builds the first two pets and materializes a jump", { skip }, async () => {
  await withPage(async (page, base) => {
    await page.evaluate(() => window.registerHA());
    await page.addScriptTag({ url: `${base}hatch-pet-card.js` });
    await page.evaluate(() => {
      document.getElementById("stage").style.marginTop = "2000px";
      window.shelf = window.makeShelf({ count: 8 });
    });
    await page.waitForFunction(() => window.shelf.card._card?.classList.contains("offscreen"));
    assert.equal(await page.evaluate(() => window.shelf.card._slides.length), 0);
    await page.evaluate(() => document.getElementById("stage").scrollIntoView());
    await page.waitForFunction(() => {
      const { card, subscriptions } = window.shelf;
      return subscriptions.size === 8 && card._slides[1]?.pendingArt === false;
    });
    assert.equal(await page.locator("hatch-pet-card .device").count(), 2);
    await page.evaluate(() => {
      window.shelf.subscriptions.get("sensor.pet_4_life_stage")({
        moments: [], house: {}, mine: { open_on: true },
      });
    });
    await page.waitForFunction(() => window.shelf.card._index === 4 && window.shelf.card._slides[4]?.pendingArt === false);
    assert.equal(await page.locator("hatch-pet-card .device").count(), 5);
    await page.getByRole("button", { name: "Show Pet 7" }).click();
    await page.waitForFunction(() => window.shelf.card._slides[7]?.pendingArt === false);
    assert.equal(await page.locator("hatch-pet-card .device").count(), 7);
    assert.equal(await page.evaluate(() => window.shelf.card._index), 7);
    await page.getByRole("button", { name: "Previous device" }).press("Enter");
    await page.waitForFunction(() => window.shelf.card._index === 6 && window.shelf.card._slides[6]?.pendingArt === false);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForFunction(() => !window.shelf.card._visible);
    await page.evaluate(() => {
      const { card } = window.shelf;
      document.getElementById("stage").style.width = "330px";
      card.setConfig({ seasonal: false, devices: ["pet_7", "pet_0", "pet_4"] });
      card.hass = card._hass;
    });
    await page.evaluate(() => document.getElementById("stage").scrollIntoView());
    await page.waitForFunction(() => {
      const { card } = window.shelf;
      return card._slides.length === 3 && card._slides[card._index]?.pendingArt === false;
    });
    assert.deepEqual(await page.evaluate(() => window.shelf.card._slides.map((slide) => slide.ids.device)),
      ["pet_7", "pet_0", "pet_4"]);
    await page.evaluate(() => window.shelf.card.remove());
    assert.equal(await page.evaluate(() => window.shelf.subscriptions.size), 0);
  });
});

test("the loader passes a bad devices option on to Home Assistant before the card has loaded", { skip }, async () => {
  await withPage(async (page, base) => {
    await page.evaluate(() => window.registerHA());
    await page.addScriptTag({ url: `${base}hatch-card-loader.js` });
    const set = (tag) => page.evaluate(async (tag) => {
      await customElements.whenDefined(tag);
      return ["pet_0", ["pet_0"], undefined, null, { a: 1 }, 5].map((devices) => {
        try { document.createElement(tag).setConfig({ devices }); } catch (err) { return err.message; }
        return "taken";
      });
    }, tag);
    const loader = await set("hatch-pet-card");
    const bad = "devices must be a device ID or a list of device IDs";
    assert.deepEqual(loader, ["taken", "taken", "taken", "taken", bad, bad]);
    await page.addScriptTag({ url: `${base}hatch-pet-card.js` });
    assert.deepEqual(await set("hatch-pet-card-runtime"), loader, "the card and its loader agree");
  });
});
