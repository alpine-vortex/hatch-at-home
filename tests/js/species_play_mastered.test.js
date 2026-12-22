// A mastered pet (six finishes) offers its Lead; every species must also play a round without
// taking it (audit 2026-12-22, G1: the ferret's Hide broke the board). The real card on the bench
// page, through the shell's buttons, compared with the rules after each press.
// Needs Playwright (NODE_PATH, as the bench does); skipped without it. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalPage } = require("../../dev/bench/together/normal");
const R = require("../../dev/bench/together/rules");
const E = require("../../dev/bench/together/engine");

let chromium = null;
try {
  ({ chromium } = require("playwright"));
} catch (err) {
  // no Playwright here
}
const skip = chromium ? false : "Playwright is not installed (set NODE_PATH as scripts/bench.js does)";

const key = (r) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => k !== "settled").sort()));
const slotOf = (r, a) => (a === "tuck" || a === "rotate" ? 4 : (r.phase === "choose" ? 0 : 2) + "abx".indexOf(a));

// The shortest presses to each approach's finish, never taking the Lead.
function finishes(start) {
  const acts = R.worlds.catalog.games[start.id] ? R.worlds.choices : ["a", "b", "tuck", "x", "rotate"];
  const seen = new Set();
  const wins = new Map();
  const queue = [[start, []]];
  for (const [r, moves] of queue) {
    if (seen.has(key(r))) continue;
    seen.add(key(r));
    if (r.phase === "done") {
      if (!wins.has(r.route)) wins.set(r.route, moves);
      continue;
    }
    for (const a of acts) {
      const n = R.step(r, a);
      if (n !== r && !n.lead) queue.push([n, [...moves, a]]);
    }
  }
  return wins;
}

test("every mastered species plays both approaches without its Lead", { skip }, async () => {
  const browser = await chromium.launch();
  const failures = [];
  try {
    const { page, mount, start, verifyRequests } = await normalPage(browser);
    const board = () => page.evaluate(() => JSON.parse(JSON.stringify(slide.together.round)));
    const thrown = [];
    page.on("pageerror", (err) => thrown.push(err.message));
    for (const id of Object.keys(E.activities)) {
      for (const route of [0, 1]) {
        try {
          await mount(id, { pet_ref: "b".repeat(32), together: { version: 1, revision: 6, tier: 3, outcome: "A", preference: null } });
          await start();
          let r = await board();
          assert.equal(r.lead, 0, "offers the Lead");
          for (const a of finishes(r).get(route)) {
            await page.evaluate((n) => card._modeClick(slide, n), slotOf(r, a));
            r = R.step(r, a);
            assert.equal(key(await board()), key(r), `card and rules agree after ${a}`);
            assert.deepEqual(thrown, [], `drew the board after ${a}`);
          }
          assert.equal(r.phase, "done");
        } catch (err) {
          failures.push(`${id}, approach ${route}: ${err.message.split("\n")[0]}`);
          thrown.length = 0;
        }
      }
    }
    assert.deepEqual(failures, []);
    assert.deepEqual(await verifyRequests(), []);
  } finally {
    await browser.close();
  }
});
