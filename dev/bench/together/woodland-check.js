// Exercise the five-card export at phone width. Run once per engine.
const assert = require("node:assert/strict");
const {pathToFileURL} = require("node:url");
const [engine, index, mode] = process.argv.slice(2);
const ids = ["deer", "fox", "bananaslug"];
async function check(browser) {
  const moving = mode === "--motion";
  const p = await browser.newPage({viewport:{width:moving ? 390 : 300,height:810},
    reducedMotion:moving ? "no-preference" : "reduce", offline:true, hasTouch:true});
  p.setDefaultTimeout(4600);
  const errors = [];
  p.on("requestfailed", r => errors.push(r.url().split("/").pop()));
  p.on("pageerror", e => errors.push(e.message));
  await p.goto(pathToFileURL(index).href);
  await p.evaluate(() => pair.ready);
  assert.equal(await p.locator("article").count(),5);
  const article = id => p.locator('[data-pet="'+id+'"]');
  const phase = async (id,expected) => assert.equal(await p.evaluate(id => pair.pets[id].round?.phase,id),expected,id);
  const art = () => p.evaluate(async () => {
    for (const {s} of Object.values(pair.pets)) {
      const imgs = s.screen.querySelectorAll(".together-layer img,.together-game img,.together-offer img");
      await Promise.all([...imgs].map(el => el.decode()));
    }
  });
  if (mode === "--touch") {
    for (const id of ids) {
      const a = article(id);
      await a.scrollIntoViewIfNeeded();
      const pat = a.locator(".pat");
      for (const zone of ["head","body"]) {
        const b = await pat.boundingBox();
        await pat.tap({position:{x:b.width*.5, y:b.height*(zone === "head" ? .2 : .79)}});
        assert.equal(await a.locator(".together-actor").getAttribute("data-pose"),zone);
      }
      await a.locator(":scope > button").tap();
      const tap = i => a.locator('.dock[data-slot="'+i+'"]').tap();
      if (id === "deer") {
        await tap(0);
        await p.keyboard.press("z");
        await phase(id,"choose");
        await p.keyboard.press("b");
        await tap(3);
        await tap(3);
        await tap(2);
      } else if (id === "fox") {
        await tap(3);
        await p.keyboard.press("r");
        await phase(id,"hide");
        await tap(2);
        await tap(3);
        await tap(2);
      } else {
        await tap(1);
        await p.keyboard.press("ArrowDown");
        await tap(4);
        await tap(3);
        await tap(2);
        await tap(3);
      }
      await phase(id,"done");
      await art();
      await p.keyboard.press("Escape");
      await phase(id,undefined);
    }
  } else {
    for (const age of moving ? ["adult"] : ["adult","baby","child","teen"]) {
      if (age !== "adult") await p.evaluate(a => pair.mount(a),age);
      for (const zone of ["head","body","toss"]) {
        await p.evaluate(z => Object.values(pair.pets).forEach(pet =>
          z === "toss" ? pet.toss() : pet.touch(z)),zone);
        await art();
      }
      for (const k of ["feed","clean","lights","lights"]) {
        await p.evaluate(k => Object.values(pair.pets).forEach(pet => pet.s.buttons[k].click()),k);
        await p.waitForFunction(() => Object.values(pair.pets).every(({s}) => !s.scene));
        if (k !== "lights") {
          await p.waitForFunction(() => Object.values(pair.pets).every(({s}) => s.screen.querySelector(".together-offer")));
          await p.evaluate(() => Object.values(pair.pets).forEach(({s}) => s.screen.querySelector(".together-offer").click()));
        }
        await art();
      }
      assert.ok(await p.evaluate(() => Object.values(pair.pets).every(({s,calls}) =>
        !s.asleep && calls.join() === "feed,clean,lights,lights")));
      await p.waitForFunction(() => Object.values(pair.pets).every(({card,s}) => card._freeBody(s)));
      for (const id of ids) {
        const problems = await p.evaluate(async id => {
          const pet = pair.pets[id], {s,card} = pet, root = card.shadowRoot;
          const errors = [], check = (test,text) => { if (!test) errors.push([id,pet.round?.phase,text]); };
          card.closest("article").scrollIntoView();
          const press = i => card._modeButtons(s)[i].click();
          async function move(i, miss = false) {
            const b = s.activity.panel.querySelector('.dock[data-slot="'+i+'"]');
            check(!!b,"missing dock "+i);
            const rect = b.getBoundingClientRect();
            check(rect.width >= 44 && rect.height >= 44 && root.elementFromPoint(
              rect.x + rect.width/2, rect.y + rect.height/2) === b, "hit area "+i);
            check(b.getAttribute("aria-label").split(",")[0] === card._modeButtons(s)[i].getAttribute("aria-label"),"label");
            const header = s.activity.panel.querySelector("header");
            check(header.scrollWidth <= header.clientWidth+1,"prompt");
            // scrollWidth includes the unscaled label in Firefox. Check the
            // painted edges against the slot after the caption is fitted.
            for (const cap of root.querySelectorAll(".toy.tinted .caption")) {
              const slot = cap.getBoundingClientRect();
              const label = cap.firstElementChild.getBoundingClientRect();
              check(label.left >= slot.left - 1 && label.right <= slot.right + 1, "caption "+cap.textContent);
            }
            b.click();
            check(pet.round.miss === miss,"miss");
            const imgs = s.activity.panel.querySelectorAll("img");
            await Promise.all([...imgs].map(img => img.decode()));
            if (calm()) check(!s.activity.panel.getAnimations({subtree:true}).length,"motion");
          }
          pet.join();
          // Replay flips the rustle. Try Wait and Walk on each side.
          const routes = id === "deer" ? [0,1,0,1] : [0,1];
          for (const [round,route] of routes.entries()) {
            const rev = pet.view.revision, layout = pet.round.layout;
            if (id === "deer") {
              await move(route);
              await move(3-pet.round.prints,true);
              await move(2+pet.round.prints);
              const walk = round < 2 ? route : 1-route;
              await move(2+walk);
              const target = walk ? layout : 1-layout;
              await move(3-target,true);
              await move(2+target);
              const toss = s.activity.panel.querySelector('.dock[data-slot="4"]').getBoundingClientRect();
              // The meadow also uses a hoofprint as a stationary marker.
              const images = s.activity.panel.querySelectorAll(walk ?
                'img[src*="deer_hoof_print"]:not(.piece)' : 'img[src*="visitor_woodland_chickadee"]');
              check(images.length === (walk ? 3 : 1), "missing trail or chickadee");
              for (const img of images) {
                const rect = img.getBoundingClientRect();
                check(rect.right <= toss.left || rect.left >= toss.right || rect.bottom <= toss.top || rect.top >= toss.bottom,
                  "Toss overlaps " + (walk ? "hoofprint" : "chickadee") + " on side " + layout);
              }
            } else if (id === "fox") {
              await move(2+layout);
              await move(2+route);
              await move(2+pet.round.guard,true);
              await move(3-pet.round.guard);
            } else {
              await move(route);
              for (let n=0; n<4; n++) {
                const bend = WoodlandRules.bend(pet.round) ?? 0;
                if (n === 2) { await move(3-bend,true); await move(4); }
                else await move(2+bend);
              }
            }
            check(pet.status === "saved" && pet.view.revision === rev+1 && pet.view.outcome === "AB"[route],"finish");
            if (!calm()) check(s.activity.panel.getAnimations({subtree:true}).length,"no animation");
            const next = pet.round.exit ?? 1-layout;
            if (round < routes.length-1) { press(6); check(pet.round.layout === next,"replay"); }
            else press(4);
          }
          return errors;
        },id);
        assert.deepEqual(problems,[]);
      }
      await p.waitForFunction(ids => ids.every(id => pair.pets[id].round.phase === "done"), ids);
      await p.evaluate(() => document.querySelector("#compare button:last-child").click());
      await art();
      assert.ok(await p.evaluate(ids => ids.every(id => {
        const {s,view} = pair.pets[id];
        return s.screen.querySelector(".keepsake")?.dataset.route === "1" &&
          !!s.screen.querySelector(".together-offer") && view.tier === WoodlandRules.growth(view.revision);
      }),ids));
    }
  }
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),0);
  assert.deepEqual(errors,[]);
  console.log(engine, mode || "four ages", "Woodland checks passed");
}
(async () => {
  const browser = await require("playwright")[engine].launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
