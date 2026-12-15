// Run against a private export only. One browser per process.
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const [engine, index, output] = process.argv.slice(2);

async function verify(browser) {
  const p = await browser.newPage({ viewport: {width: 890, height: 1200}, reducedMotion: "reduce" });
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  const cancelled = new Set();
  p.on("requestfailed", r => {
    const reason = r.failure().errorText;
    // Replacing an idle frame or navigating to the next fixture may
    // cancel the previous load. Require the exact file to decode below.
    if (r.resourceType() === "image" && /_content_[12]\.png$/.test(new URL(r.url()).pathname) &&
        ["net::ERR_ABORTED","NS_BINDING_ABORTED"].includes(reason)) cancelled.add(r.url());
    else errors.push(path.basename(r.url()) + " " + reason);
  });
  async function verifyRequests() {
    for (const src of cancelled) {
      await p.evaluate(async url => {
        const img = new Image();
        img.src = url;
        await img.decode();
      }, src);
      cancelled.delete(src);
    }
    assert.deepEqual([...new Set(errors)], []);
  }
  p.setDefaultTimeout(3500);
  const expectBoth = async phase => assert.deepEqual(await p.evaluate(() =>
    Object.values(pair.pets).map(pet => pet.round?.phase)), [phase, phase]);
  const press = slot => p.evaluate(i => {
    for (const {card, s} of Object.values(pair.pets)) card._modeButtons(s)[i].click();
  }, slot);
  const invoke = (key, arg) => p.evaluate(([k,a]) => {
    for (const pet of Object.values(pair.pets)) pet[k](a);
  }, [key,arg]);
  async function shot(name) {
    await p.evaluate(async () => {
      for (const {card} of Object.values(pair.pets)) {
        const imgs = card.shadowRoot.querySelectorAll(".together-layer img,.together-game img,.together-offer img");
        await Promise.all([...imgs].map(img => img.decode()));
      }
    });
    if (output && !output.startsWith("--")) await p.locator("#pair").screenshot({ path: path.join(output, name + ".png") });
  }
  async function load(width) {
    await p.goto(pathToFileURL(index).href + "?pair=1&width=" + width);
    await p.waitForFunction(() => window.pair?.mount);
    await p.evaluate(() => pair.ready);
  }
  const phases = async (bird, squirrel) => assert.deepEqual(await p.evaluate(() =>
    Object.values(pair.pets).map(pet => pet.round?.phase)), [bird, squirrel]);
  async function tap(id, slot) {
    const article = p.locator("article").nth(id === "bird" ? 0 : 1);
    await article.locator('.dock[data-slot="' + slot + '"]').click();
  }
  async function checkBoard() {
    const issues = await p.evaluate(() => {
      const problems = [];
      for (const [id, {card, s, round}] of Object.entries(pair.pets)) {
        const root = card.shadowRoot;
        const header = root.querySelector(".together-game header");
        const rect = el => el.getBoundingClientRect();
        if (header.scrollWidth > header.clientWidth + 1 || !header.textContent.trim()) problems.push("prompt");
        if (card.closest("article").querySelector("output").textContent) problems.push("duplicate instruction");
        for (const el of root.querySelectorAll(".tinted > span:nth-child(2)")) {
          if (el.scrollWidth > el.clientWidth + 1) problems.push(el.textContent + " overflow");
        }
        const docks = [...root.querySelectorAll(".dock")];
        for (const el of docks) {
          const r = rect(el);
          const button = card._modeButtons(s)[Number(el.dataset.slot)];
          const hit = root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (r.width < 44 || r.height < 44 || hit !== el || button.disabled ||
              el.getAttribute("aria-label").split(",")[0] !== button.getAttribute("aria-label"))
            problems.push([id, round.phase, el.getAttribute("aria-label"), r.width, r.height, hit?.className]);
        }
        if (docks.length === 2 && rect(docks[0]).right > rect(docks[1]).left) problems.push("overlap");
        if (calm() && s.activity.panel.getAnimations({subtree:true}).length) problems.push("unexpected motion");
      }
      return problems;
    });
    assert.deepEqual(issues, []);
  }
  const lights = async (on, compare) => {
    if (compare) await p.locator("#compare").getByText("Lights", {exact:true}).click();
    else await press(7);
    await p.waitForFunction(want => Object.values(pair.pets).every(({s}) =>
      !s.scene && !!s.asleep === want && !!s.drapeFrame === want), on);
    assert.ok(await p.evaluate(want => Object.values(pair.pets).every(({s}) => {
      const pet = s.screen.querySelector('.together-actor[data-pose="lights"]');
      if (!want) return !pet && s.drape.hidden;
      const d = getComputedStyle(s.drape);
      return pet && pet.getAnimations().length === 0 && s.drapeFrame === 3 && !s.drape.hidden &&
        d.visibility === "visible" && d.display !== "none" && +d.zIndex > +getComputedStyle(pet.parentElement).zIndex;
    }), on));
  };

  async function birdPat(moving) {
    await load(330);
    for (const age of ["adult", "baby", "child", "teen"]) {
      if (age !== "adult") await p.evaluate(a => pair.mount(a), age);
      const pat = p.locator(".pat").first();
      const box = await pat.boundingBox();
      await pat.click({position:{x:box.width / 2, y:box.height * .75}});
      // Resolve through the same image setter in both the folder and the
      // embedded sidebar, which replaces the local paths with data URLs.
      const frame = async n => p.waitForFunction(frame => {
        const {s} = pair.pets.bird;
        const actor = s.screen.querySelector('.together-layer [data-pose="body"]');
        const expected = new Image();
        expected.src = spriteSrc("bird", s.drawn + "_pat_" + frame);
        return actor && actor.src === expected.src && actor.naturalWidth &&
          !s.screen.querySelector(".finger-base") && !actor.getAnimations().length;
      }, n);
      await frame(2);
      if (moving) await frame(1);
      await shot(age + "-bird-pat");
    }
    console.log("Bird body pats use the grounded poses at every age");
  }

  async function everyday() {
    await load(330);
    const pats = p.locator(".pat");
    for (const [x, y, n, pose] of [[.2,.28,1,"head"], [.8,.28,2,"body"], [.5,.7,3,null]]) {
      for (const el of await pats.all()) {
        const rect = await el.boundingBox();
        await el.click({position:{x:rect.width * x, y:rect.height * y}});
      }
      assert.ok(await p.evaluate(([count, key]) => Object.values(pair.pets).every(({s, calls}) => {
        const actor = s.screen.querySelector(".together-actor");
        if (calls.length || s.patRun?.n !== count) return false;
        if (!key) return !actor;
        const box = actor.getBoundingClientRect(), screen = s.screen.getBoundingClientRect();
        return actor.dataset.pose === key && box.left >= screen.left && box.right <= screen.right;
      }), [n,pose]));
    }
    await p.evaluate(() => pair.mount("child"));
    await pats.first().press("b");
    await p.locator(".statusbtn").last().click();
    await p.locator("button.together-entry").filter({hasText:"Body pat"}).click();
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(({s, calls}) =>
      !calls.length && s.patRun?.n === 1 && s.screen.querySelector('[data-pose="body"]'))));
    await p.evaluate(() => pair.mount("adult"));
    for (let n = 1; n <= 6; n++) {
      await invoke("join");
      await press(1);
      await p.evaluate(() => {
        const {bird, squirrel} = pair.pets;
        const click = (pet, i) => pet.card._modeButtons(pet.s)[i].click();
        for (const slot of [2,3,2,4]) click(bird, slot);
        click(squirrel, squirrel.round.layout ? 2 : 3);
        click(squirrel, 2);
      });
      await expectBoth("done");
      await press(7);
      assert.ok(await p.evaluate(count => Object.values(pair.pets).every(({s, view}) => {
        const stage = count < 3 ? 1 : count < 6 ? 2 : 3;
        return view.revision === count && !s.screen.querySelector(".together-offer") &&
          Number(s.screen.querySelector(".keepsake")?.dataset.stage) === stage;
      }), n));
      if ([1,3,6].includes(n)) await shot("home-" + n);
    }
    await lights(true, false);
    await shot("bedtime-shelf");
    await lights(false, true);
    await p.waitForFunction(() => Object.values(pair.pets).every(({s}) => s.screen.querySelector(".keepsake")));
    await shot("morning-shelf");
    console.log("Real pats, mirrored pose bounds, keyboard, Status, six finishes, bedtime and wake shelf passed");
  }
  async function stills() {
    await birdPat(false);
    await everyday();
    await p.setViewportSize({width:390, height:800});
    await load(374);
    await p.locator("#jump button").last().click();
    await p.locator(".together-offer").last().click();
    await phases(undefined, "choose");
    await shot("phone-join");
    await p.setViewportSize({width:890, height:1200});
    await load(330);
    let revision = 0;
    for (const age of ["adult", "baby", "child", "teen"]) {
      if (age !== "adult") await p.evaluate(a => pair.mount(a), age);
      assert.deepEqual(await p.evaluate(() => Object.values(pair.pets).map(pet => pet.s.drawn)), [age, age]);
      await shot(age + "-visit");
      for (const zone of ["head", "body"]) {
        await invoke("touch", zone);
        await shot(age + "-" + zone);
      }
      await lights(true, true);
      await shot(age + "-tuck");
      await lights(false, false);
      await p.waitForFunction(() => Object.values(pair.pets).every(({card,s}) => card._freeBody(s)));
      await invoke("join");
      for (const route of [0,1]) {
        await expectBoth("choose");
        await press(route);
        await press(5);
        await expectBoth("choose");
        await press(route);
        if (route) await p.evaluate(() => pair.pets.bird.card._modeButtons(pair.pets.bird.s)[2].click());
        else await press(2);
        await phases(route ? "cross" : "brace", "sort");
        // The cap route has the basket on the right after replay.
        await p.evaluate(() => {
          for (const {card, s} of Object.values(pair.pets)) card._modeButtons(s)[card === pair.pets.bird.card ? 2 : 3].click();
        });
        assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet => pet.round.miss)));
        await shot(age + "-" + route + "-miss");
        await p.evaluate(() => {
          const {bird, squirrel} = pair.pets;
          bird.card._modeButtons(bird.s)[3].click();
          squirrel.card._modeButtons(squirrel.s)[2].click();
          if (bird.round.phase === "thread") bird.card._modeButtons(bird.s)[2].click();
        });
        await phases("feather", "nook");
        await p.evaluate(() => {
          const {bird, squirrel} = pair.pets;
          bird.card._modeButtons(bird.s)[4].click();
          squirrel.card._modeButtons(squirrel.s)[2].click();
        });
        await expectBoth("done");
        await shot(age + "-" + route + "-done");
        await press(4);
        await expectBoth("toss");
        await shot(age + "-toss");
        await press(7);
        await expectBoth(undefined);
        await shot(age + "-" + route + "-return");
        if (!route) await invoke("join");
      }
      revision += 2;
      assert.ok(await p.evaluate(n => Object.values(pair.pets).every(pet =>
        pet.view.outcome === "B" && pet.view.revision === n), revision));
    }
    console.log("All ages, reduced-motion tuck and wake, both routes, misses, undo, toss and return passed");
    for (const width of [284,300,330,420]) {
      await load(width);
      await p.locator(".together-offer").first().click();
      await p.keyboard.press("a");
      await p.keyboard.press("ArrowRight");
      await phases("brace", undefined);
      await p.keyboard.press("ArrowLeft");
      await phases("feather", undefined);
      await p.keyboard.press("z");
      await phases("brace", undefined);
      await p.keyboard.press("Escape");
      assert.equal(await p.evaluate(() => pair.pets.bird.view.revision), 0);
      await p.locator(".statusbtn").last().click();
      await p.locator(".together-entry").first().click();
      await p.locator("article > button").first().click();
      await checkBoard();
      await shot("choices-" + width);
      // Tap actual visible targets, including a stuck scale and a misplaced loop.
      for (const [bird, squirrel, a, b] of [
        [1, 0, "anchor", "scale"], [2, 3, "cross", "scale"], [2, 2, "cross", "sort"],
        [3, 3, "thread", "sort"], [3, 2, "thread", "nook"], [2, 3, "feather", "done"],
        [4, null, "done", "done"], [4, 4, "toss", "toss"],
      ]) {
        await tap("bird", bird);
        if (squirrel !== null) await tap("squirrel", squirrel);
        await phases(a,b);
        await checkBoard();
        if (a === "thread" || a === "done") await shot(a + "-" + b + "-" + width);
      }
      await press(7);
      await invoke("join");
      await tap("bird", 0);
      await tap("squirrel", 1);
      await phases("anchor", "sort");
      await checkBoard();
      await shot("cap-" + width);
      await tap("squirrel", 2);
      await tap("squirrel", 3);
      await tap("bird", 3);
      await tap("bird", 2);
      await phases("feather", "done");
      await p.keyboard.press("x");
      await expectBoth("done");
      await press(6);
      await expectBoth("choose");
      await press(7);
      await shot("exit-" + width);
    }
    console.log("Status, invitation, taps, keyboard, replay, target sizes and caption fit passed at four widths");
    await load(330);
    for (const key of ["feed","clean"]) {
      await p.evaluate(k => Object.values(pair.pets).forEach(pet => pet.s.buttons[k].click()), key);
      await shot(key);
      await p.waitForFunction(() => Object.values(pair.pets).every(pet => pet.s.screen.querySelector(".together-offer")));
      await shot(key + "-offer");
      await p.evaluate(() => Object.values(pair.pets).forEach(pet => pet.s.screen.querySelector(".together-offer").click()));
      await shot(key + "-extra");
      assert.ok(await p.evaluate(k => Object.values(pair.pets).every(pet => pet.calls.filter(c => c === k).length === 1), key));
    }
    await p.evaluate(() => Object.values(pair.pets).forEach(pet => { pet.refuse = true; pet.s.buttons.feed.click(); }));
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet => !pet.s.screen.querySelector(".together-actor,.together-offer"))));
    await p.locator("#reuse").check();
    await p.waitForFunction(() => !document.querySelector("#pair.mounting") &&
      pair.pets.squirrel?.card.isConnected && pair.pets.squirrel.calls.length === 0);
    await invoke("touch", "body");
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet => !pet.s.screen.querySelector(".together-actor").dataset.custom)));
    await shot("reuse");
    console.log("Reduced motion, one call per care, optional taps, refusal and lower-art substitution passed");
    await verifyRequests();
  }
  if (process.argv.includes("--storage")) {
    await require("./storage-check")(p, load, press, invoke, shot);
    await verifyRequests();
    return;
  }
  const motionOnly = process.argv.includes("--motion-only");
  if (process.argv.includes("--bird-pat")) {
    await birdPat(false);
    await p.emulateMedia({reducedMotion: "no-preference"});
    await birdPat(true);
    await verifyRequests();
    return;
  }
  if (process.argv.includes("--everyday")) {
    await everyday();
    await verifyRequests();
    return;
  }
  if (!motionOnly) await stills();
  if (motionOnly || process.argv.includes("--motion")) {
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await birdPat(true);
    await load(330);
    for (const key of ["feed", "clean", "lights", "lights"]) {
      await p.evaluate(k => Object.values(pair.pets).forEach(pet => pet.s.buttons[k].click()), key);
      await p.waitForFunction(() => Object.values(pair.pets).every(pet => pet.s.scene?.preview || pet.s.scene?.wake));
      await p.evaluate(() => {
        for (const pet of Object.values(pair.pets)) {
          if (pet.s.scene?.kind === "lights" && !pet.s.scene.wake)
            pet.tuck = pet.s.screen.querySelector('[data-pose="lights"]');
        }
      });
      await shot(key + "-motion");
      await p.waitForFunction(() => Object.values(pair.pets).every(pet => !pet.s.scene));
      await shot(key + "-settled");
      if (key === "lights") assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet =>
        !pet.s.asleep || (pet.tuck?.isConnected && !pet.tuck.getAnimations().length &&
          pet.s.drapeFrame === 3 && getComputedStyle(pet.s.drape).visibility === "visible"))));
    }
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet =>
      pet.calls.join() === "feed,clean,lights,lights" && !pet.s.asleep && !pet.s.screen.querySelector(".together-actor"))));
    await p.evaluate(() => Object.values(pair.pets).forEach(pet => pet.s.habitatHome.spots[0].button.click()));
    await shot("hideout");
    await p.waitForFunction(() => Object.values(pair.pets).every(pet => !pet.s.screen.querySelector(".together-actor")));
    await invoke("join");
    await press(0);
    await press(2);
    await phases("brace", "sort");
    await shot("interrupt");
    await p.evaluate(() => Object.values(pair.pets).forEach(pet => { pet.s.sick = true; pet.card._patSync(pet.s); }));
    await expectBoth(undefined);
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet =>
      !pet.view.revision && !pet.card._has(pet.s, {group: "woodland"}))));
    await verifyRequests();
    await load(330);
    await invoke("join");
    await press(1);
    await press(3);
    await phases("cross", "nook");
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(({s}) =>
      s.activity.panel.getAnimations({subtree:true}).length >= 2)));
    await press(2);
    await p.evaluate(() => {
      const {card, s} = pair.pets.bird;
      card._modeButtons(s)[3].click();
      card._modeButtons(s)[4].click();
    });
    await expectBoth("done");
    await shot("celebrate");
    await p.waitForFunction(() => Object.values(pair.pets).every(({s}) =>
      !s.activity.panel.getAnimations({subtree:true}).length));
    await shot("celebrated");
    await press(4);
    await expectBoth("toss");
    await p.waitForFunction(() => Object.values(pair.pets).every(pet => pet.round.phase === "done"));
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(({s}) =>
      !s.activity.panel.getAnimations({subtree:true}).length)));
    await press(7);
    assert.ok(await p.evaluate(() => Object.values(pair.pets).every(pet =>
      pet.view.revision === 1 && !pet.s.screen.querySelector(".together-game"))));
    await verifyRequests();
    console.log("Animated care, sleep, wake, hideout, sick interruption, finite celebrations and toss passed");
  }
}
(async () => {
  const browser = await require("playwright")[engine].launch();
  try { await verify(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
