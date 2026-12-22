// Browser regression for the joined card. Set HATCH_PARITY_SHOTS to retain
// full-card proof. Run sequentially for chromium and firefox.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalPage } = require("./normal");
const solve = require("./solve");
const rules = require("./rules");
const { worlds: { catalog } } = rules;
const hop = require("../hop-boards.json").boards["hop-adult"].reply;

const engine = process.argv[2];
const out = process.env.HATCH_PARITY_SHOTS;
const ref = "b".repeat(32);
const gameplay = { pet_ref: ref, activity_day: "2026-06-15", activity_marks: {},
  together: { version: 1, revision: 0, tier: 0, outcome: null, preference: null } };
const representatives = ["bird", "gecko", "kitten", "otter", "treefrog", "bat"];
const roster = world => Object.keys(catalog.worldOf).filter(id => catalog.worldOf[id] === world);

function mistake(id) {
  const queue = [[rules.starts(id), []]];
  const seen = new Set();
  for (const [board, path] of queue) {
    const key = JSON.stringify(board);
    if (board.phase === "done" || seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 800) throw Error("Unbounded board for " + id);
    for (const action of ["a", "b", "x"]) {
      const next = rules.step(board, action);
      if (next === board) continue;
      const moves = [...path, action];
      if (next.miss) return moves;
      queue.push([next, moves]);
    }
  }
  throw Error("No mistake reaches a visible recovery state for " + id);
}

async function run(browser) {
  const { page, verifyRequests } = await normalPage(browser, "no-preference");
  await page.setViewportSize({ width: 530, height: 950 });
  const root = page.locator("hatch-pet-card").first();
  const shot = async name => {
    if (!out) return;
    fs.mkdirSync(out, { recursive: true });
    await root.screenshot({ path: path.join(out, engine + "-" + name + ".png") });
  };
  const mount = async (species, width = 284, energy = 70, options = {}) => {
    const world = catalog.worldOf[species];
    const caps = { ...gameplay, pond_channel: world === "pond", outing: world === "tidepool",
      ...(species === "corgi" ? { tasting: { version: 1, tasted: [], preferred: null } } : {}),
      ...options.gameplay };
    await page.evaluate(async ({ world, species, width, energy, caps, options }) => {
      localStorage.setItem("hatch-booted", "1");
      const pets = [{ world, species, name: "Pip", stage: options.stage || "adult",
        age_days: 12, energy, hunger: 50, poop: 0 }];
      await bench.mount({ width, time: "2026-06-15T12:00:00Z", scene: "day", season: false,
        view: "card", pets, house: { gameplay: caps }, ...options.shot });
      window.card = document.querySelector("hatch-pet-card");
      window.slide = card._slides[0];
      if (options.big !== false) card.shadowRoot.querySelector("ha-card").classList.add("bigtext");
      card._patSync(slide);
    }, { world, species, width, energy, caps, options });
  };
  const openPlay = () => root.locator('[data-action="play"]').tap();
  const clearCaptions = async () => {
    const gaps = await page.evaluate(async () => {
      await document.fonts.ready;
      const labels = [...card.shadowRoot.querySelectorAll(".buttons > .toy.tinted > :nth-child(2)")]
        .filter(label => label.textContent).map(label => {
          const range = document.createRange();
          range.selectNodeContents(label);
          return range.getBoundingClientRect();
        });
      return labels.slice(1).map((label, i) => Math.abs(labels[i].top - label.top) < 2
        ? label.left - labels[i].right : Infinity);
    });
    assert.ok(gaps.every(gap => gap >= 2), "activity captions have space between them");
  };
  const speciesGame = root.locator("[data-species-game]");
  const statusEntry = root.locator('[data-focus="species-play"]');
  const speciesMove = key => page.evaluate(key => {
    const index = slide.mode.slots.findIndex(item => item?.keys?.includes(key));
    if (index < 0) throw Error("Missing species-play action " + key);
    card._modeClick(slide, index);
  }, key);
  const close = () => page.keyboard.press("Escape");
  async function targetInfo(selector) {
    return page.evaluate(sel => {
      const node = card.shadowRoot.querySelector(sel);
      const area = node.getBoundingClientRect();
      const hit = (x, y) => card.shadowRoot.elementFromPoint(area.left + x * area.width, area.top + y * area.height);
      let count = 0;
      for (let x = .05; x < 1; x += .1) for (let y = .05; y < 1; y += .1) {
        const found = hit(x, y);
        if (found === node || node.contains(found)) count++;
      }
      return { count, x: area.left + area.width / 2, y: area.top + area.height / 2,
        width: area.width, height: area.height, center: node === hit(.5,.5) || node.contains(hit(.5,.5)) };
    }, selector);
  }
  async function clearFinishHeading(label, elapsed) {
    const panel = root.locator(".together-game");
    const heading = panel.locator("header");
    const art = panel.locator(".finish-art");
    const bounds = await heading.boundingBox();
    const x = Math.floor(bounds.x), y = Math.floor(bounds.y);
    const clip = { x, y, width: Math.ceil(bounds.x + bounds.width) - x,
      height: Math.ceil(bounds.y + bounds.height) - y + 4 };
    await art.evaluate((el, at) => {
      for (const animation of el.getAnimations({ subtree: true })) {
        const end = animation.effect.getComputedTiming().endTime;
        animation.pause();
        animation.currentTime = Math.min(at, end);
      }
    }, elapsed);
    // Show the scene's actual artwork on an opaque test matte. The header
    // and its siblings keep their geometry, but cannot conceal any pixels.
    const style = `
      .screen .together-game { background: #ff00ff !important; z-index: 2147483647 !important; }
      .together-game > header, .together-game .activity-body > :not(.finish-art) { visibility: hidden !important; }
    `;
    const matte = await page.screenshot({ clip, style });
    await art.evaluate(el => { el.style.visibility = "hidden"; });
    let reference;
    try {
      reference = await page.screenshot({ clip, style });
    } finally {
      await art.evaluate(el => el.style.removeProperty("visibility"));
    }
    const visibleArt = await page.evaluate(async pngs => {
      async function pixels(png) {
        const image = new Image();
        image.src = "data:image/png;base64," + png;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      }
      const [shown, empty] = await Promise.all(pngs.map(pixels));
      const isMatte = (image, i) => image[i] >= 160 && image[i + 1] <= 3 &&
        Math.abs(image[i] - image[i + 2]) <= 3;
      // Compare only the visible LCD area. Its rounded bezel can clip the
      // top corners of the rectangular screenshot, and the glass can dim
      // the magenta uniformly between two rendered frames.
      let shownLevel = 0, emptyLevel = 0;
      for (let i = 0; i < empty.length; i += 4) {
        if (!isMatte(empty, i)) continue;
        emptyLevel = Math.max(emptyLevel, empty[i]);
        if (isMatte(shown, i)) shownLevel = Math.max(shownLevel, shown[i]);
      }
      if (!shownLevel || !emptyLevel) return empty.length / 4;
      const ratio = shownLevel / emptyLevel;
      let count = 0;
      for (let i = 0; i < empty.length; i += 4) {
        if (isMatte(empty, i) && [0, 1, 2].some(channel =>
          Math.abs(shown[i + channel] - empty[i + channel] * ratio) > 3)) count++;
      }
      return count;
    }, [matte, reference].map(png => png.toString("base64")));
    if (visibleArt && out) {
      fs.mkdirSync(out, {recursive:true});
      const name = "heading-overlap-" + label.replaceAll(" ", "-").toLowerCase();
      fs.writeFileSync(path.join(out, engine + "-" + name + "-matte.png"), matte);
      await shot(name);
    }
    return visibleArt ? {label, clip, visibleArt} : null;
  }

  const group = process.env.HATCH_PARITY_GROUP;
  if (!group || group === "hearth") {
    for (const species of roster("hearth")) for (const width of [284, 330, 420]) {
      await mount(species, width);
      await page.evaluate(() => {
        window.roomHits = [];
        const tap = card._cozyRoomTap.bind(card);
        card._cozyRoomTap = (s, id) => { roomHits.push(id); tap(s, id); };
      });
      for (const id of ["window", "plant", "basket", "candle", "hearth"]) {
        const at = await targetInfo(".cozy-spot-" + id);
        assert.ok(at.center, species + " " + width + " " + id);
        if (id === "basket") assert.ok(at.count >= 94 && at.width >= 44 && at.height >= 44, JSON.stringify({species, width, at}));
      }
      if (species === "corgi") assert.ok((await targetInfo(".fetch-home")).center);
      const basket = await targetInfo(".cozy-spot-basket");
      await page.touchscreen.tap(basket.x, basket.y);
      assert.deepEqual(await page.evaluate(() => [roomHits, slide.patRun?.n || 0]), [["basket"], 0]);
      await root.locator(".cozy-spot-basket").press("Enter");
      if (species === "corgi") {
        const note = root.locator(".cozy-note");
        assert.equal(await note.textContent(), "Fluffed the hearth basket.");
        const [text, ball] = await Promise.all([note.boundingBox(), root.locator(".fetch-home").boundingBox()]);
        assert.ok(text.x >= ball.x + ball.width, "Fetch does not cover basket feedback");
        if (width === 284) await shot("hearth-corgi-basket");
      }
      await page.evaluate(() => {
        card._cozyRoomVisitStop(slide);
        slide.pet.style.rotate = "y 180deg";
      });
      await page.touchscreen.tap(basket.x, basket.y);
      assert.deepEqual(await page.evaluate(() => roomHits), ["basket", "basket", "basket"]);
      const pat = await targetInfo(".pat");
      await page.touchscreen.tap(pat.x - pat.width * .2, pat.y - pat.height * .22);
      assert.equal(await page.evaluate(() => slide.patRun?.n), 1);
      if (species === "corgi" && width === 284) {
        await page.waitForFunction(() => !slide.typing);
        assert.ok(await page.evaluate(() => slide.bubble.textContent.trim().toLowerCase() !== "h"),
          "the pat bubble does not leave a partial h after typing settles");
      }
      if (width === 284) await shot("hearth-" + species);
      if (species === "corgi") {
        await root.getByRole("button", { name: "Play fetch", exact: true }).tap();
        await root.locator(".screen.fetching .activity-panel").waitFor();
      }
    }
    console.log("Hearth basket, adjacent room targets, fetch and pat passed");
  }

  if (!group || group === "picker") {
    for (const species of representatives) for (const width of [284, 330]) {
      await mount(species, width);
      await openPlay();
      assert.equal(await speciesGame.getAttribute("aria-disabled"), "false", species + " should play immediately");
      for (const selector of ["[data-species-game]", '[data-picker-nav="home"]', ".ghop"]) {
        const at = await targetInfo(selector);
        assert.ok(at.center && at.height >= 43, JSON.stringify({species, width, selector, at}));
      }
      if (width === 284) await shot("play-" + species);
      await root.locator('[data-picker-nav="home"]').press("Enter");
      assert.equal(await page.evaluate(() => slide.gameBox.dataset.pickerPage), "games");
      await root.locator('[data-picker-nav="games"]').press("Enter");
      assert.equal(await page.evaluate(() => slide.gameBox.dataset.pickerPage), "home");
      if (width === 330) await speciesGame.press("Enter");
      else await speciesGame.tap();
      await root.locator(".together-game").waitFor();
      await close();
    }
    await mount("bird", 284, 12);
    await openPlay();
    assert.equal(await root.locator(".ghop").textContent(), "Practice boards");
    await root.locator(".ghop").tap();
    await root.locator('[data-board="crate"]').tap();
    await root.locator('[data-crate="practice"]').waitFor();
    await close();
    await openPlay();
    assert.ok((await targetInfo(".ghop")).center, "Today’s boards still receives taps after leaving the board sub-menu");
    assert.equal(await root.locator(".gpick.snug").count(), 0);
    await mount("bird", 284, 70, { shot: { hopReply: hop } });
    await openPlay();
    await root.locator(".ghop").tap();
    await root.locator('[data-board="hop"]').tap();
    await root.locator(".hopb .hc").first().waitFor();
    await close();
    await mount("bird", 284, 70, { shot: { digReplies: [
      { result: "ok", game: "dig", rounds: 5, round: 0, wins: 0, basket: 0, leaves: 8, win_at: 5 },
    ] } });
    await openPlay();
    await root.locator('[data-picker-nav="home"]').tap();
    await root.locator('[data-game="dig"]').tap();
    assert.deepEqual(await page.evaluate(() => [slide.game?.kind, slide.gameBox.dataset.pickerPage ?? null]), ["dig", null]);
    await mount("bird", 284);
    await page.evaluate(() => delete card._hass.states[slide.ids["sensor.energy"]]);
    await openPlay();
    assert.equal(await speciesGame.getAttribute("aria-disabled"), "false");
    assert.equal(await root.locator(".ghop").textContent(), "Today's boards");
    console.log("Play menu, keyboard, boards and common game passed");
  }

  if (!group || group === "status") {
    for (const width of [260, 284, 330]) {
      await mount("otter", width);
      await root.locator(".statusbtn").tap();
      await root.locator(".status-care").waitFor();
      const excess = await page.evaluate(async () => {
        await document.fonts.ready;
        return slide.status.scrollWidth - slide.status.clientWidth;
      });
      assert.equal(excess, 0, `Tidepool Big Text Status fits at ${width}px including traits and next egg`);
      await root.locator(".gear").tap();
      const step = root.locator(".scrollstep");
      await step.tap({ trial: true });
      assert.equal(await step.textContent(), "Scroll");
      const target = await targetInfo(".scrollstep");
      assert.ok(target.center && target.height >= 44 && target.width >= 44, JSON.stringify(target));
      await step.tap();
      assert.ok(await page.evaluate(() => slide.status.scrollTop > 0 && slide.settings));
      await page.evaluate(() => { slide.status.scrollTop = slide.status.scrollHeight; });
      await step.filter({hasText:"Top"}).waitFor();
      await step.press("Enter");
      assert.equal(await page.evaluate(() => slide.status.scrollTop), 0);
      assert.equal(await step.textContent(), "Scroll");
    }
    for (const species of ["bird", "bat"]) {
      await mount(species);
      await page.evaluate(() => {
        card._moving(slide, 1300);
        card._timer = setInterval(() => card._tick(), 700);
      });
      await openPlay(); await openPlay();
      await root.locator(".statusbtn").tap();
      assert.equal(await statusEntry.getAttribute("aria-disabled"), "true");
      await statusEntry.focus();
      const position = () => page.evaluate(() => [slide.status.scrollTop, card.shadowRoot.activeElement?.dataset.focus]);
      const before = await position();
      await page.waitForFunction(() => slide.status.querySelector('[data-focus="species-play"]').getAttribute("aria-disabled") === "false");
      assert.deepEqual(await position(), before);
      await page.evaluate(() => { slide.calling = true; });
      await statusEntry.press("Enter");
      assert.equal(await root.locator(".together-game").count(), 0);
      await page.evaluate(() => { slide.calling = false; slide.house.gameplay.pet_ref = "c".repeat(32); });
      await statusEntry.press("Enter");
      assert.equal(await root.locator(".together-game").count(), 0, "an old Status activation must not open a round for its replacement");
    }
    console.log("Status readiness and care/pet change guards passed");
  }

  if (!group || group === "tidepool") {
    for (const species of roster("tidepool")) for (const width of [284, 300, 330]) {
      await mount(species, width);
      await page.evaluate(() => {
        const ws = card._hass.callWS;
        let attempts = 0;
        card._hass.callWS = async msg => {
          if (msg.type !== "virtual_pet/together") return ws(msg);
          if (attempts++ === 0) return null;
          return {result:"ok", version:1, revision:1, tier:1, outcome:msg.approach, preference:null};
        };
      });
      await openPlay();
      await speciesGame.tap();
      const verifyPrompt = async phase => {
        const value = await page.evaluate(() => {
          const panel = slide.activity.panel, prompt = panel.querySelector("header p");
          const font = getComputedStyle(prompt).fontSize;
          const rect = document.createRange();
          const hit = (element, i) => {
            const text = (element.querySelector("button") || element).firstChild;
            rect.setStart(text, i); rect.setEnd(text, i + 1);
            const b = rect.getBoundingClientRect();
            const found = card.shadowRoot.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
            return element.contains(found) || (element === heading && found === prompt.querySelector("button") && !!found);
          };
          const bounds = prompt.getBoundingClientRect();
          const finish = panel.dataset.finish;
          const heading = panel.querySelector("header strong");
          panel.querySelector("header").style.pointerEvents = "auto";
          const result = { font, first: hit(prompt, 0), last: hit(prompt, prompt.textContent.length - 1), text: prompt.textContent,
            headingFont: finish ? getComputedStyle(heading).fontSize : null,
            headingClear: !finish || hit(heading, 0) && hit(heading, heading.textContent.length - 1),
            dockOverlap: [...panel.querySelectorAll(".dock")].filter(b => {
              const target = b.getBoundingClientRect();
              if (!finish) return target.top < bounds.bottom - 1;
              const {left, top, right, bottom} = panel.querySelector("header").getBoundingClientRect();
              return target.left < right && target.right > left && target.top < bottom && target.bottom > top;
            }).length };
          panel.querySelector("header").style.removeProperty("pointer-events");
          return result;
        });
        if (phase === "retry" || phase === "saved") assert.equal(value.headingFont, "15px");
        assert.equal(value.font, "15px", species + " " + width + " " + phase);
        assert.ok(value.first && value.last && value.headingClear && value.dockOverlap === 0, JSON.stringify({species,width,phase,value}));
      };
      await verifyPrompt("opening");
      for (const move of mistake(species)) await speciesMove(move);
      await verifyPrompt("mistake");
      await close();
      await openPlay();
      await speciesGame.tap();
      for (const move of solve(species, 1, 0)) await speciesMove(move);
      await page.waitForFunction(() => slide.together.status === "retry");
      await verifyPrompt("retry");
      await root.locator(".buttons .burst").first().waitFor({ state: "hidden" });
      if (width === 284) await shot("tidepool-retry-" + species);
      await root.locator(".save-retry").tap();
      await page.waitForFunction(() => slide.together.status === "saved");
      await verifyPrompt("saved");
      if (width === 284) await shot("tidepool-saved-" + species);
    }
    console.log("Tidepool prompt sizes, visible letters and board clearance passed");
  }

  if (!group || group === "finishes") {
    const watch = ["fox", "bananaslug", "bird", "kitten", "seal", "hermitcrab"];
    const speciesToCheck = process.env.HATCH_PARITY_FINISH_SPECIES?.split(",") || Object.keys(catalog.worldOf);
    const overlaps = [];
    for (const species of speciesToCheck) for (const route of [0, 1]) {
      await mount(species);
      const checkRetry = watch.includes(species);
      await page.evaluate(loseFirst => {
        const ws = card._hass.callWS;
        let lost = false;
        card._hass.callWS = async msg => {
          if (msg.type !== "virtual_pet/together") return ws(msg);
          if (loseFirst && !lost) { lost = true; return null; }
          return {result:"ok", version:1, revision:1, tier:1, outcome:msg.approach, preference:null};
        };
      }, checkRetry);
      await openPlay();
      await speciesGame.tap();
      for (const key of solve(species, route)) await page.keyboard.press(key);
      const label = species + " route " + (route ? "B" : "A");
      if (checkRetry) {
        await page.waitForFunction(() => slide.together.status === "retry");
        const overlap = await clearFinishHeading(label + " while retrying", 380);
        if (overlap) overlaps.push(overlap);
        await shot("finish-retry-" + species + "-" + (route ? "b" : "a"));
        await page.keyboard.press("y");
      }
      await page.waitForFunction(() => slide.together.status === "saved");
      assert.equal(await page.evaluate(() => slide.together.round.route), route);
      const heading = root.locator(".together-game header strong");
      assert.ok(await heading.isVisible(), label + " shows the result title");
      const toss = await targetInfo(".together-game .dock.single");
      assert.ok(toss.center && toss.width >= 44 && toss.height >= 44, JSON.stringify({ label, toss }));
      const overlap = await clearFinishHeading(label + " settled", 10000);
      if (overlap) overlaps.push(overlap);
      await root.locator(".buttons .burst").first().waitFor({ state: "hidden" });
      await shot("finish-" + species + "-" + (route ? "b" : "a"));
      await page.touchscreen.tap(toss.x, toss.y);
      await page.waitForFunction(() => slide.together.round.phase === "toss");
    }
    assert.deepEqual(overlaps, [], "finish artwork keeps a 4px gap from the title");
    console.log("Both endings, title clearance and on-board Toss passed for " + speciesToCheck.length + " ready species");
  }

  if (!group || group === "wraps") {
    for (const species of Object.keys(catalog.worldOf)) for (const stage of ["baby","child","teen","adult"]) {
      await mount(species, 284, 70, { stage });
      await page.evaluate(async () => {
        card._react(slide, { action: "blanket", result: "ok" });
        const wrap = slide.wrap?.el;
        const comfort = slide.drawn === "child" && { bat: "wing_wrap", otter: "kelp_wrap" }[slide.speciesId];
        if (comfort) {
          if (!slide.pet.getAttribute("src").includes(comfort)) throw Error("missing child " + comfort);
          await slide.pet.decode();
        } else {
          if (!wrap) throw Error("missing awake wrap for " + slide.speciesId + " " + slide.drawn);
          await Promise.all([...wrap.querySelectorAll("img")].map(img => img.decode()));
        }
        const id = slide.ids["sensor.mood"], states = card._hass.states;
        const cozy = async flags => {
          states[id] = {...states[id], state: "cozy", attributes: { flags } };
          slide.poseUntil = 0;
          card._redraw(slide);
          await new Promise(requestAnimationFrame);
        };
        await cozy(["cozy", "wrapped"]);
        if (!slide.wrap || slide.wrap.frames) throw Error(`missing reopened wrap for ${slide.speciesId} ${slide.drawn}; mood=${slide.wrapMood} sprite=${slide.pet.getAttribute("src")?.split("/").at(-1)}`);
        await cozy(["cozy", "fireside"]);
        if (slide.wrap) throw Error("fireplace added a blanket");
        await cozy(["cozy", "wrapped"]);
        if (slide.drawn === "adult") {
          card._react(slide, { action: "fan", result: "ok" });
          if (slide.wrap) throw Error("the fan left an awake wrap on " + slide.speciesId);
          await cozy(["cozy", "wrapped"]);
          const asleep = slide.ids["binary_sensor.asleep"], lights = slide.ids["switch.lights_out"];
          const sleeping = async state => {
            states[asleep] = { ...states[asleep], state };
            states[lights] = { ...states[lights], state };
            card._redraw(slide);
            await new Promise(requestAnimationFrame);
          };
          await sleeping("on");
          if (slide.wrap) throw Error("an awake wrap carried into sleep");
          if (["bat", "otter"].includes(slide.speciesId) && !slide.drape.hidden) throw Error("sleeping drape on a special sleep pose");
          await sleeping("off");
        }
      });
      if (stage === "adult" && representatives.includes(species)) await shot("awake-" + species);
    }
    console.log("120 awake comfort poses, reopened wraps and fireplace passed");
  }

  if (!group || group === "activities") {
    for (const [species, id, keys] of [
      ["kitten", "hearth", ["ArrowLeft", "ArrowRight"]],
      ["bunny", "hearth", ["ArrowRight", "ArrowLeft"]],
      ["hamster", "hearth", ["ArrowRight", "ArrowRight"]],
      ["ferret", "hearth", ["ArrowLeft", "ArrowLeft"]],
      ["gecko", "shelter", ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowDown"]],
      ["bat", "stars", ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowUp", "ArrowRight", "ArrowRight", "ArrowDown", "ArrowDown"]],
      ["treefrog", "channel", ["ArrowRight", "ArrowDown", "ArrowUp", "b", "ArrowRight", "ArrowDown", "ArrowDown"]],
    ]) {
      await mount(species);
      await page.evaluate(() => {
        window.activityCalls = [];
        const ws = card._hass.callWS;
        card._hass.callWS = async msg => {
          if (msg.type === "virtual_pet/pond_channel") return { layout: "wet" };
          if (msg.type !== "virtual_pet/activity_wish") return ws(msg);
          activityCalls.push(msg);
          if (activityCalls.length === 1) return new Promise((_, reject) => {
            window.rejectActivitySave = () => reject(new Error("test reply lost"));
          });
          Object.assign(slide.house.gameplay.activity_marks, { [msg.activity]: msg.mark });
          return { result: "ok", granted: false, marks: slide.house.gameplay.activity_marks };
        };
      });
      await openPlay();
      await root.locator("[data-gameplay]").tap();
      await root.locator(".activity-panel").waitFor();
      if (id === "channel") await root.locator(".pond-channel-board").waitFor();
      await clearCaptions();
      for (const [index, key] of keys.entries()) {
        await page.keyboard.press(key);
        if (index === 0 && id === "hearth") {
          await clearCaptions();
          await shot("activity-choices-" + species);
        }
        if (index === 0 && id === "channel") await shot("activity-wet-controls");
      }
      await page.waitForFunction(() => activityCalls.length === 1);
      const replay = root.getByRole("button", { name: "Play again", exact: true });
      assert.equal(await replay.getAttribute("aria-disabled"), "true", id + " cannot replay during the save");
      await replay.press("Enter");
      assert.ok(await replay.evaluate(button => !button.disabled && button.getRootNode().activeElement === button),
        id + " keeps the blocked Replay control focusable");
      assert.equal(await page.evaluate(() => activityCalls.length), 1);
      await page.evaluate(() => rejectActivitySave());
      await root.getByRole("button", { name: "Save again", exact: true }).waitFor();
      if (id === "channel") await page.keyboard.press("s");
      else await root.locator(".save-retry").tap();
      await page.waitForFunction(() => activityCalls.length === 2);
      assert.equal(await replay.getAttribute("aria-disabled"), null, id + " allows replay after saving");
      assert.ok(await page.evaluate(() => JSON.stringify(activityCalls[0]) === JSON.stringify(activityCalls[1])),
        id + " retries the same save request");
      assert.deepEqual(await page.evaluate(() => [activityCalls[0].activity, activityCalls[0].mark, activityCalls[1].mark]),
        await page.evaluate(activity => [activity, ...Array(2).fill(slide.house.gameplay.activity_marks[activity])], id));
      await shot("activity-" + species);
      if (id === "hearth") await page.evaluate(() => {
        slide.house.gameplay.habitat = { world: "hearth", version: 1, revision: 1,
          unlocked: ["braidedrug", "snackmat"], slots: [null, "snackmat"] };
      });
      await close();
      if (id === "hearth") {
        const pieces = root.locator(".habitat-home .mat-piece");
        assert.equal(await pieces.count(), 2);
        for (const piece of await pieces.all()) await piece.evaluate(img => img.decode());
        await shot("room-kept-" + species);
      }
      await openPlay();
      await root.locator("[data-gameplay]").tap();
      if (id === "channel") {
        await root.locator(".pond-channel-board.reverse").waitFor();
        for (const key of ["ArrowRight", "ArrowDown"]) await page.keyboard.press(key);
        assert.match(await root.locator(".activity-panel header p").textContent(), /second bend/i);
        for (const key of ["ArrowLeft", "ArrowDown", "ArrowDown"]) await page.keyboard.press(key);
        await shot("activity-treefrog-bend");
      } else if (id === "shelter") {
        assert.match(await root.locator(".activity-panel header p").textContent(), /Heat 2\/4/);
      } else if (id === "stars") {
        assert.match(await root.locator(".constellation .cursor").getAttribute("aria-label"), /Row 1, column 3/);
      }
    }
    console.log("Hearth, Pond, Sun shelter and Star trail with retry and reopening passed");
    await mount("treefrog", 284, 70, { gameplay: { activity_marks: { channel: 1 } } });
    await page.evaluate(() => {
      const ws = card._hass.callWS;
      window.activityCalls = [];
      card._hass.callWS = async msg => {
        if (msg.type === "virtual_pet/pond_channel") return { layout: "dry" };
        if (msg.type !== "virtual_pet/activity_wish") return ws(msg);
        window.activityCalls.push(msg);
        return { result: "ok", granted: false, marks: { channel: 1 } };
      };
    });
    await openPlay();
    await root.locator("[data-gameplay]").tap();
    await root.locator(".pond-channel-middle").waitFor();
    await clearCaptions();
    await shot("activity-dry-controls");
    await page.keyboard.press("ArrowLeft");
    assert.match(await root.locator(".activity-panel header p").textContent(), /use hint/i);
    await page.keyboard.press("h");
    assert.match(await root.locator(".activity-panel header p").textContent(), /far stone/i);
    for (const key of ["ArrowRight", "ArrowUp", "ArrowLeft", "ArrowDown"]) await page.keyboard.press(key);
    assert.deepEqual(await page.evaluate(() => activityCalls.map(msg => msg.mark)), [1]);
    await shot("activity-treefrog-dry");
    console.log("Saved Pond bank and the longer dry crossing passed");
    await mount("bird", 284, 70, {
      gameplay: {
        habitat: { world: "woodland", version: 1, revision: 1, unlocked: ["hideout", "cup"], slots: ["hideout", "cup"] },
        together: { version: 1, revision: 6, tier: 3, outcome: "B", preference: null },
      },
      shot: { basket: 2, project: 2, visitor: { id: "snail", side: "left" } },
    });
    await page.evaluate(() => {
      card._togetherSync(slide);
      card._projectSync(slide);
    });
    for (const selector of [".season .vis", ".basket", '.project[data-side="ledge"]', ".resting-keepsake"]) {
      assert.ok(await root.locator(selector).first().isVisible(), selector + " in the furnished scene");
    }
    assert.equal(await root.locator(".habitat-object:visible").count(), 2);
    await page.evaluate(() => { slide.bubble.hidden = true; });
    await shot("woodland-visitor-basket-keepsake");
  }
  if (!group || group === "catalog") {
    await mount("gecko");
    await root.locator(".statusbtn").tap();
    await root.locator(".jlink").tap();
    for (let i = 0; i < 2; i++) {
      await root.locator(".status .wlink").tap();
      await page.waitForFunction(() => slide.status.querySelectorAll(".jtile").length === 30);
      assert.equal(await root.locator('.jtile[data-id="beetle"]').count(), 0);
      await root.locator(".sback").tap();
    }
    console.log("Every world shows 30 ready pets on two opens, no missing assets");
  }
  if (!group || group === "activity-conflicts") {
    const other = await normalPage(browser);
    const otherCard = other.page.locator("hatch-pet-card").first();
    let saved, requests, activity;
    const save = (screen, { mark, previous }) => {
      requests.push({ screen, mark, previous });
      const result = mark === saved || previous === saved ? "ok" : "changed";
      if (result === "ok") saved = mark;
      return { result, marks: { [activity]: saved } };
    };
    await page.exposeFunction("saveActivity", msg => save("first", msg));
    await other.page.exposeFunction("saveActivity", msg => save("second", msg));
    const connect = async (page, root) => {
      await page.evaluate(() => {
        const card = document.querySelector("hatch-pet-card");
        const ws = card._hass.callWS;
        card._hass.callWS = msg => {
          if (msg.type === "virtual_pet/pond_channel") return Promise.resolve({ layout: "dry" });
          return msg.type === "virtual_pet/activity_wish" ? window.saveActivity(msg) : ws(msg);
        };
      });
      await root.locator('[data-action="play"]').tap();
      await root.locator("[data-gameplay]").tap();
    };
    for (const [species, id] of [["kitten", "hearth"], ["treefrog", "channel"]]) {
      activity = id;
      saved = null;
      requests = [];
      await mount(species);
      await other.mount(species, { ...gameplay, pond_channel: id === "channel" });
      await connect(page, root);
      await connect(other.page, otherCard);
      const play = async (page, keys) => {
        for (const key of keys) await page.keyboard.press(key);
      };
      if (id === "channel") {
        await otherCard.locator(".pond-channel-board").waitFor();
        await play(other.page, ["b", "ArrowRight", "ArrowLeft", "ArrowDown"]);
        await otherCard.locator(".activity-panel header p").filter({ hasText: "brings you the seed pod" }).waitFor();
        await root.locator(".pond-channel-board").waitFor();
        await play(page, ["ArrowLeft", "ArrowRight", "ArrowDown"]);
      } else {
        await play(other.page, ["ArrowLeft", "ArrowRight"]);
        await otherCard.locator(".activity-panel header p").filter({ hasText: "sinks into the folded edge" }).waitFor();
        await play(page, ["ArrowLeft", "ArrowLeft"]);
      }
      const prompt = root.locator(".activity-panel header p");
      await prompt.filter({ hasText: "Another screen saved first." }).waitFor();
      assert.deepEqual(requests, [
        { screen: "second", mark: 1, previous: null },
        { screen: "first", mark: 0, previous: null },
      ]);
      assert.equal(saved, 1);
      const restart = root.getByRole("button", { name: "Play again", exact: true });
      const replace = root.getByRole("button", { name: "Replace saved result", exact: true });
      assert.ok(await restart.isEnabled() && await replace.isEnabled());
      await clearCaptions();
      assert.equal(await root.getByRole("button", { name: "Save again", exact: true }).count(), 0);
      await page.keyboard.press("s");
      assert.equal(requests.length, 2);
      await restart.focus();
      await page.keyboard.press("Tab");
      assert.ok(await replace.evaluate(button => button.matches(":focus-visible")), id + " replacement takes keyboard focus");
      await page.keyboard.press("Shift+Tab");
      assert.ok(await restart.evaluate(button => button.matches(":focus-visible")), id + " restart takes keyboard focus");
      await shot("activity-conflict-" + species);
      if (id === "channel") {
        await replace.tap();
      } else {
        await restart.tap();
        await prompt.filter({ hasText: "Where should the kitten knead?" }).waitFor();
        assert.equal(requests.length, 2);
        assert.equal(saved, 1);
        await play(page, ["ArrowLeft", "ArrowLeft"]);
      }
      await prompt.filter({ hasText: id === "channel" ? "brings you the seed pod" : "tests the open corner" }).waitFor();
      assert.deepEqual(requests.at(-1), { screen: "first", mark: 0, previous: 1 });
      assert.equal(saved, 0);
    }
    assert.deepEqual(await other.verifyRequests(), []);
    await other.page.close();
    console.log("Two-screen activity conflicts preserve the saved result until a new round or explicit replacement");
  }
  assert.deepEqual(await verifyRequests(), []);
}

(async () => {
  const browser = await require("playwright")[engine].launch();
  try { await run(browser); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
