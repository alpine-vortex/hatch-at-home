// Normal card bench, with every request fulfilled from this checkout.
// No comparison hooks, private art, server, credentials or network.
const fs = require("node:fs");
const path = require("node:path");
const {join} = require("../../../scripts/build-card");
const {worlds} = require("./rules");
const solve = require("./solve");

function winningSlots(id) {
  const paths = {
    bird: [1,2,3,2,4], squirrel: [1,3,2], deer: [1,3,2,3],
    fox: [2,3,2], bananaslug: [1,2,3,2,3],
  };
  return paths[id] ?? solve(id, 1, 0).map((a,i) => worlds.choices.indexOf(a) + (i ? 2 : 0));
}

async function normalPage(browser, reducedMotion = "reduce", { width = 284, bigText = false } = {}) {
  const page = await browser.newPage({
    viewport: {width: Math.max(300, width), height: 800}, hasTouch: true, reducedMotion,
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message.slice(0,120)));
  const cancelled = new Set();
  page.on("requestfailed", req => {
    const reason = req.failure()?.errorText;
    // Browsers cancel superseded image frames during a remount or redraw.
    // Decode the exact URL separately before accepting the cancellation.
    if (req.resourceType() === "image" && ["NS_BINDING_ABORTED", "net::ERR_ABORTED"].includes(reason))
      cancelled.add(req.url());
    else errors.push(new URL(req.url()).pathname + " " + reason);
  });
  async function verifyRequests() {
    for (const src of [...cancelled]) {
      await page.evaluate(async url => {
        const img = new Image();
        img.src = url;
        await img.decode();
      }, src);
    }
    return errors;
  }
  page.on("response", res => {
    const name = new URL(res.url()).pathname;
    if (!res.ok()) errors.push(name + " HTTP " + res.status());
  });
  const base = "http://bench.invalid";
  await page.route("**/*", route => {
    const {origin,pathname} = new URL(route.request().url());
    if (origin !== base) return route.abort();
    if (pathname === "/virtual_pet/frontend/hatch-pet-card.js")
      return route.fulfill({body: join(), contentType:"text/javascript"});
    if (["/dev/bench/index.html", "/dev/bench/page.js"].includes(pathname))
      return route.fulfill({path:path.resolve(__dirname, "..", path.basename(pathname))});
    if (/^\/virtual_pet\/frontend\/[\w/-]+\.(json|woff2|png)$/.test(pathname)) {
      const file = path.resolve(__dirname, "../../../custom_components" + pathname);
      return fs.existsSync(file) ? route.fulfill({path:file}) : route.fulfill({status:404});
    }
    return route.abort();
  });
  await page.goto(base + "/dev/bench/index.html");
  async function mount(species, gameplay, stage = "adult") {
    const world = worlds.catalog.worldOf[species];
    await page.evaluate(async ({species, world, gameplay, stage, width, bigText}) => {
      localStorage.setItem("hatch-booted", "1");
      await bench.mount({
        width, bigText, time:"2026-06-15T12:00:00Z", scene:"day", season:false, view:"card",
        pets:[{world, species, name:"Pip", stage, age_days:12, energy:12, hunger:50, poop:1}],
        house:{gameplay},
      });
      const card = window.card = document.querySelector("hatch-pet-card");
      const s = window.slide = card._slides[0];
      card._patSync(s);
      if (!s.together) throw Error("Missing controller for " + species);
      const ws = card._hass.callWS;
      card._hass.callWS = ({type,...data}) => type === "virtual_pet/together"
        ? window.testFinish(data) : ws({type,...data});
    }, {species,world,gameplay,stage,width,bigText});
  }
  async function start() {
    await page.locator(".statusbtn").tap();
    await page.locator(".together-entry").first().tap();
    await page.locator(".together-game").waitFor();
  }
  return {page, mount, start, verifyRequests};
}
module.exports = {normalPage, winningSlots};
