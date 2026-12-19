// Browser check for pet-led rounds on the joined card: every species, both
// finishes, driven through the shell buttons and compared with the rules.
// Serial, one engine: flock /tmp/hatch-parity-browser.lock node lead-check.js chromium|firefox [shots-dir]
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {normalPage} = require("./normal");
const R = require("./rules"), E = require("./engine");
const engine = process.argv[2], shots = process.argv[3];
const width = Number(process.env.HATCH_LEAD_WIDTH) || 284;
const bigText = process.env.HATCH_LEAD_BIG_TEXT === "1";
const input = process.env.HATCH_LEAD_INPUT;
const reviewOnly = process.env.HATCH_LEAD_REVIEW_ONLY === "1";

const acts = id => R.worlds.catalog.games[id] ? R.worlds.choices : ["a","b","tuck","x","rotate"];
const key = r => JSON.stringify(Object.fromEntries(Object.entries(r).sort()));
function lines(start) {
  const seen = new Set(), wins = new Map(), queue = [[start, []]];
  for (const [r, moves] of queue) {
    const k = key(r);
    if (seen.has(k)) continue;
    seen.add(k);
    if (r.phase === "done") { if (!wins.has(r.route)) wins.set(r.route, moves); continue; }
    for (const a of acts(r.id)) {
      const n = R.step(r, a);
      if (n !== r && !(a === "x" && r.phase === "choose")) queue.push([n, [...moves, a]]);
    }
  }
  return wins;
}
// The shell's eight buttons: the approach row is 0-1, later turns use 2-4.
const slotOf = (r, a) => a === "tuck" || a === "rotate" ? 4 :
  a === "x" && r.phase === "choose" ? (r.id === "fox" ? 0 : 2) :
  (r.phase === "choose" ? 0 : 2) + "abx".indexOf(a);

(async () => {
  const browser = await require("playwright")[engine].launch();
  const failures = [];
  try {
    const {page, mount, start, verifyRequests} = await normalPage(browser, "reduce", {width, bigText});
    await page.evaluate(() => {
      window.testFinish = d => ({result:"ok", version:1, revision:d.revision + 1, tier:3, outcome:d.approach, preference:null});
    });
    const gameplay = {pet_ref:"b".repeat(32), together:{version:1, revision:6, tier:3, outcome:"A", preference:null}};
    const board = () => page.evaluate(() => JSON.parse(JSON.stringify(slide.together.round)));
    const click = slot => {
      const cap = page.locator("button.toy").nth(slot);
      if (input === "touch") return cap.tap();
      if (input === "keyboard") return cap.press("Enter");
      return page.evaluate(n => card._modeClick(slide, n), slot);
    };
    const capture = name => page.locator("ha-card").screenshot({
      path: `${shots}/${engine}-${name}.png`, animations: "disabled",
    });
    for (const id of reviewOnly ? [] : Object.keys(E.activities)) {
      try {
        await mount(id, gameplay);
        await page.evaluate(() => { window.testFinish = d => ({result:"ok", version:1, revision:d.revision + 1, tier:3, outcome:d.approach, preference:null}); });
        await start();
        let b = await board();
        assert.equal(b.lead, 0, id + " offers the lead at mastery");
        const tap = page.locator(".together-game .dock.lead-tap");
        assert.equal(await tap.count(), 1, id + " shows its Lead target");
        const box = await tap.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, id + " target " + JSON.stringify(box));
        if (shots) await capture(`${id}-offer`);
        const tapped = id === "bird";
        if (tapped) await tap.tap(); else await click(id === "fox" ? 0 : 2);
        b = await board();
        assert.equal(b.lead, 1);
        if (shots) await capture(`${id}-led`);
        for (let n = 0; n < 2; n++) {
          b = await board();
          assert.equal(b.lead, 1, id + " round " + n + " stays led");
          const wins = lines(R.starts(id, b.layout, 1));
          const route = n;
          let r = R.starts(id, b.layout, 1);
          for (const a of wins.get(route)) {
            await click(slotOf(r, a));
            r = R.step(r, a);
            const now = await board();
            assert.equal(key(now), key(r), id + " card and rules agree after " + a);
          }
          assert.equal(r.phase, "done");
          assert.equal(r.route, route);
          await page.waitForFunction(() => slide.together.status === "saved");
          if (shots) await capture(`${id}-done-${n ? "B" : "A"}`);
          if (n === 0) {
            await click(6); // Replay: offers the lead again, then lead again
            b = await board();
            assert.equal(b.lead, 0, id + " replay offers the lead again");
            await click(id === "fox" ? 0 : 2);
          }
        }
        // Reset in a led round keeps it led and restarts the pet's variant.
        await click(6);
        b = await board();
        assert.equal(b.lead, 0);
        await click(id === "fox" ? 0 : 2);
        await click(slotOf(await board(), "a"));
        await click(6);
        assert.equal((await board()).lead, 1, id + " reset keeps the lead");
        await click(7).catch(() => {});
      } catch (e) { failures.push(id + ": " + e.message.split("\n")[0]); }
    }
    // Drawn marks of the strengthened variants, both layouts and approaches.
    const pieces = () => page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); return [...(window.card.shadowRoot || document).querySelectorAll(".together-game .piece, .together-game .play-mark")]
      .map(el => ({cls:el.className, left:parseFloat(el.style.left), top:parseFloat(el.style.top), width:parseFloat(el.style.width)})); });
    const enterLed = async (id, route, layouts) => {
      await mount(id, gameplay);
      await page.evaluate(() => { window.testFinish = d => ({result:"ok", version:1, revision:d.revision + 1, tier:3, outcome:d.approach, preference:null}); });
      await start();
      while ((await board()).layout !== layouts) await click(6);
      if ((await board()).lead === undefined) throw Error("lead missing");
      await click(2);
      await click(route);
      return board();
    };
    for (const layout of [0, 1]) for (const route of [0, 1]) {
      try {
        const variant = `layout-${layout}-route-${route}`;
        // firefly: both ends differ on entry; a fix lights its mark.
        let b = await enterLed("firefly", route, layout);
        for (const v of b.pattern) await click(2 + v);
        b = await board();
        assert.equal(b.phase, "edit");
        const rowsOf = async () => {
          const all = await pieces();
          const top = all.filter(p => p.top === 38 && p.cls.includes("piece")).sort((x, y) => x.left - y.left);
          const low = all.filter(p => p.top === 56 && p.cls.includes("signal")).sort((x, y) => x.left - y.left);
          if (top.length !== 3 || low.length !== 3) throw Error(JSON.stringify(all.slice(0,12)));
          return top.map((p, i) => (p.width > 14) === (low[i].width > 12));
        };
        assert.deepEqual(await rowsOf(), [false, true, false], "ends differ, middle matches");
        if (shots) await capture(`firefly-${variant}-edit`);
        await click(2 + (layout ? 2 : 0));
        assert.deepEqual(await rowsOf(), layout ? [false, true, true] : [true, true, false], "first fix matches");
        if (shots) await capture(`firefly-${variant}-first-fix`);
        await click(2 + (layout ? 0 : 2));
        await page.waitForFunction(() => slide.together.round.phase === "done");
        // treefrog: the singer is drawn on the pad it hopped to.
        b = await enterLed("treefrog", route, layout);
        const singer = async seat => {
          const want = [39, 62, 85][(seat ^ b.anchor) * 2];
          const all = await pieces();
          assert.ok(all.some(p => p.top === 36 && p.left === want), "singer drawn at its pad " + want);
        };
        await singer(b.seat);
        await click(2);
        const after = await board();
        assert.equal(after.seat, 1 - b.seat);
        await singer(after.seat);
        if (shots) await capture(`treefrog-${variant}-after-hop`);
        // hamster: three seeds drawn in the cheeks.
        b = await enterLed("hamster", route, layout);
        const seeds = (await pieces()).filter(p => p.top >= 42 && p.top <= 60 && p.left >= 33 && p.left <= 45 && p.width === 11);
        assert.equal(seeds.length, 3, "three seeds drawn");
        await page.getByText(R.prompt(b), {exact:true}).waitFor({state:"visible"});
        if (shots) await capture(`hamster-${variant}-three-seeds`);
        await click(4); // Drop. With two left, the bend is now an option.
        assert.equal((await board()).load, 2);
        await page.getByText(R.prompt(R.step(b, "x")), {exact:true}).waitFor({state:"visible"});
        if (shots) await capture(`hamster-${variant}-after-drop`);
        // beaver: opens on bracing.
        b = await enterLed("beaver", route, layout);
        assert.equal(b.phase, "pack");
        assert.equal(await page.evaluate(() => (window.card.shadowRoot || document).querySelector(".together-game").dataset.beat), "pack");
        if (shots) await capture(`beaver-${variant}-brace`);
      } catch (e) { failures.push(`drawn ${layout}/${route}: ` + e.stack.split("\n").slice(0,3).join(" | ")); }
    }
    const errors = await verifyRequests();
    assert.deepEqual(errors, [], errors.join("\n"));
  } finally { await browser.close(); }
  const scope = reviewOnly ? "reviewed variants, both layouts and routes" : "all 30 species led, both finishes";
  console.log(engine, failures.length ? "FAIL\n" + failures.join("\n") : scope);
  process.exit(failures.length ? 1 : 0);
})();
