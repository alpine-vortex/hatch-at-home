// Keyboard focus after "Bedtime with parent" (audit 2026-12-22, G3): the entry is hidden once the baby
// is tucked in and Play is still off, so the closing activity leaves the focus on the status button.
// The real card on the bench page. Needs Playwright (NODE_PATH, as the bench does); skipped without it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalPage } = require("../../dev/bench/together/normal");

let chromium = null;
try {
  ({ chromium } = require("playwright"));
} catch (err) {
  // no Playwright here
}
const skip = chromium ? false : "Playwright is not installed (set NODE_PATH as scripts/bench.js does)";

test("the keyboard has somewhere to be after a bedtime, and after leaving one", { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, mount, verifyRequests } = await normalPage(browser);
    const focused = () => page.evaluate(() => card.shadowRoot.activeElement?.className ?? null);
    for (const how of ["tuck", "leave"]) {
      await mount("kitten", { pet_ref: "b".repeat(32), family_bedtime: { offer: true },
        together: { version: 1, revision: 0, tier: 0, outcome: null, preference: null } });
      await page.evaluate(() => {
        const callWS = card._hass.callWS;
        card._hass.callWS = async (msg) => {
          if (msg.type !== "virtual_pet/family_bedtime") return callWS(msg);
          if (msg.action === "tuck") slide.house.gameplay.family_bedtime = null;
          return { result: "ok", parent: { species: "kitten", asleep: false } };
        };
        card._patSync(slide);
      });
      await page.locator(".family-bedtime-entry").focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => card._modeButtons(slide)[7] === card.shadowRoot.activeElement);
      await page.keyboard.press(how === "tuck" ? "Enter" : "Escape");
      await page.waitForFunction(() => !slide.activity);
      assert.match(await focused() ?? "nothing", how === "tuck" ? /statusbtn/ : /family-bedtime-entry/, how);
    }
    assert.deepEqual(await verifyRequests(), []);
  } finally {
    await browser.close();
  }
});
