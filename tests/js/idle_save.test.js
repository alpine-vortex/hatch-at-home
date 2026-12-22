// An activity left alone closes itself. A save that failed is tried once more first, and what is
// still lost is said until somebody presses (audit 2026-12-22, G2). The real card on the bench page.
// Needs Playwright (NODE_PATH, as the bench does); skipped without it. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalPage, winningSlots } = require("../../dev/bench/together/normal");

let chromium = null;
try {
  ({ chromium } = require("playwright"));
} catch (err) {
  // no Playwright here
}
const skip = chromium ? false : "Playwright is not installed (set NODE_PATH as scripts/bench.js does)";
const LOST = "our last game didn't save, sorry";

async function withPage(run) {
  const browser = await chromium.launch();
  try {
    const at = await normalPage(browser);
    const { page } = at;
    at.idle = () => page.evaluate(async () => {
      slide.modeAt -= 3 * 60 * 1000;
      card._modeGuard(slide);
      await new Promise((r) => setTimeout(r, 50));
    });
    at.now = () => page.evaluate(() => ({ open: !!slide.activity, status: slide.together?.status, sent: window.sent }));
    // What a tick later shows (the tick also closes what is due).
    at.see = () => page.evaluate(() => {
      slide.sayUntil = 0;
      card._tick();
      return { open: !!slide.activity, sent: window.sent, says: slide.bubble.textContent };
    });
    at.finish = async (reply) => {
      await at.mount("bird", { pet_ref: "b".repeat(32), together: { version: 1, revision: 0, tier: 0, outcome: null, preference: null } });
      await page.evaluate(() => {
        window.sent = 0;
        window.ok = (d) => ({ result: "ok", version: 1, revision: d.revision + 1, tier: 1, outcome: d.approach, preference: null });
        window.testFinish = () => { window.sent += 1; return Promise.reject({ code: "unknown_error" }); };
      });
      await at.start();
      for (const n of winningSlots("bird")) await page.evaluate((i) => card._modeClick(slide, i), n);
      await page.waitForFunction(() => slide.together.status === "retry");
      if (reply) await page.evaluate((body) => { window.testFinish = new Function("d", `window.sent += 1; ${body}`); }, reply);
    };
    await run(at);
  } finally {
    await browser.close();
  }
}

test("a result that failed to save is tried once more, then the activity closes", { skip }, () => withPage(async (at) => {
  await at.finish("return window.ok(d)");
  await at.idle();
  assert.deepEqual(await at.now(), { open: true, status: "saved", sent: 2 });
  await at.idle();
  const after = await at.see();
  assert.equal(after.open, false);
  assert.notEqual(after.says, LOST);
}));

test("still not saved: it closes and the pet says so until a press", { skip }, () => withPage(async (at) => {
  await at.finish();
  await at.idle();
  assert.deepEqual(await at.now(), { open: true, status: "retry", sent: 2 });
  const lost = await at.see();
  assert.equal(lost.open, false);
  assert.equal(lost.sent, 2, "one more try, not a loop");
  assert.equal(lost.says, LOST);
  if (process.env.SHOT) await at.page.screenshot({ path: process.env.SHOT });
  await at.page.evaluate(() => { slide.calling = true; });
  assert.notEqual(await at.page.evaluate(() => card._say(slide, null)), LOST, "a call comes first");
  await at.page.evaluate(() => { slide.calling = false; });
  await at.page.locator(".toy").first().dispatchEvent("pointerdown");
  assert.notEqual((await at.see()).says, LOST);
}));

test("the save is waited for while its answer is out", { skip }, () => withPage(async (at) => {
  await at.finish("return new Promise((r) => { window.answer = () => r(window.ok(d)); })");
  await at.idle();
  await at.idle();
  const waiting = await at.now();
  assert.deepEqual([waiting.open, waiting.status, waiting.sent], [true, "saving", 2]);
  await at.page.evaluate(() => window.answer());
  await at.idle();
  const after = await at.see();
  assert.equal(after.open, false);
  assert.notEqual(after.says, LOST);
}));

test("furniture nobody saved is not saved for them, and the pet says it was lost", { skip }, () => withPage(async (at) => {
  await at.mount("bird", { pet_ref: "b".repeat(32), habitat: { version: 1, revision: 1, slots: ["hideout", null], cup: true },
    together: { version: 1, revision: 0, tier: 0, outcome: null, preference: null } });
  const wrote = await at.page.evaluate(() => {
    window.wrote = 0;
    const ws = card._hass.callWS;
    card._hass.callWS = (m) => { if (m.type === "virtual_pet/habitat") window.wrote += 1; return ws(m); };
    card._habitatOpen(slide);
    slide.habitatEdit.draft = [null, "hideout"];
    card._activityUpdate(slide);
    return !!slide.activity;
  });
  assert.equal(wrote, true);
  await at.idle();
  const after = await at.see();
  assert.equal(after.open, false);
  assert.equal(after.says, "the new furniture didn't save, sorry");
  assert.equal(await at.page.evaluate(() => window.wrote), 0);
}));
