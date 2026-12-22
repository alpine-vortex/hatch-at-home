// Only the opt-in pytest bridge launches this. Stdout carries synthetic finishes.
// The browser has no server address or credentials and can only submit a turn.
const assert = require("node:assert/strict");
const {normalPage, winningSlots} = require("./normal");
const {worlds} = require("./rules");
const solve = require("./solve");
const {createInterface} = require("node:readline");
const [engine, species, scenario] = process.argv.slice(2);
const input = createInterface({input:process.stdin});
const lines = input[Symbol.asyncIterator]();
async function receive() {
  const line = await lines.next();
  if (line.done) throw Error("Test channel closed");
  return JSON.parse(line.value);
}

(async () => {
  const initial = await receive();
  const browser = await require("playwright")[engine].launch();
  try {
    const {page, mount, start, verifyRequests} = await normalPage(browser);
    await page.exposeFunction("testFinish", async data => {
      process.stdout.write(JSON.stringify(data) + "\n");
      const response = await receive();
      if (!response) throw Error("Disconnected after save");
      return response;
    });
    await mount(species, initial);
    await start();
    const led = initial.together.tier === 3;
    const slots = led ? solve(species, 1, 0, 1).map((action, i) =>
      worlds.choices.indexOf(action) + (i ? 2 : 0)) : winningSlots(species);
    if (led) await page.locator(".dock.lead-tap").tap();
    for (const slot of slots) {
      await page.locator('.dock[data-slot="' + slot + '"]').tap();
    }
    if (scenario === "retry") await page.getByRole("button",{name:"Retry saving",exact:true}).tap();
    await page.waitForFunction(() => slide.together.status === "saved");
    assert.equal(await page.locator(".together-game header p").textContent(), "Saved");
    await page.getByRole("button",{name:"Leave activity"}).tap();
    assert.deepEqual(await page.evaluate(() => [
      slide.together.view.revision, slide.screen.querySelector(".keepsake")?.dataset.route
    ]), [initial.together.revision + 1,"1"]);
    assert.deepEqual(await verifyRequests(), []);
  } finally {
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => input.close());
