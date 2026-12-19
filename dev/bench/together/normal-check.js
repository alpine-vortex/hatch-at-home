// Exercise everyday interactions without the private comparison adapter.
const assert = require("node:assert/strict");
const {normalPage} = require("./normal");
const engine = process.argv[2];

(async () => {
  const browser = await require("playwright")[engine].launch();
  try {
    for (const motion of ["reduce","no-preference"]) {
      const {page, mount, start, verifyRequests} = await normalPage(browser, motion);
      const gameplay = {pet_ref:"b".repeat(32),
        together:{version:1, revision:0, tier:0, outcome:null, preference:null}};
      // The cold request must visibly wrap the awake pet. A cozy pose or
      // a folded blanket on the floor alone doesn't exercise this.
      for (const id of ["bird","squirrel"]) for (const stage of ["baby","child","teen","adult"]) {
        await mount(id, gameplay, stage);
        const sequence = await page.evaluate(async () => {
          const s = slide;
          card._react(s, {action:"blanket", result:"ok"});
          const wrap = s.screen.querySelector("[data-wrap]");
          if (!wrap || s.drapeFrame || s.prop.getAttribute("src")) throw Error("wrong blanket");
          const images = [...wrap.querySelectorAll("img")];
          await Promise.all([s.pet, ...images].map(img => img.decode()));
          const mood = s.speciesId === "bird" ? "content" : "cozy";
          if (!s.pet.src.includes(s.drawn + "_" + mood + "_")) throw Error("wrong pose");
          const animations = wrap.getAnimations({subtree:true});
          if (calm() && animations.length) throw Error("moving blanket under reduced motion");
          const frames = [60,220,600].map(ms => {
            for (const a of animations) { a.pause(); a.currentTime = ms; }
            const visible = images.filter(img => {
              const css = getComputedStyle(img);
              return css.opacity === "1" && css.visibility === "visible" && img.getBoundingClientRect().width;
            });
            return visible.map(img => img.src.match(/_(\d)\.png/)[1]).join("");
          });
          if (s.drawn === "baby") {
            bench.hide(true);
            bench.hide(false);
          } else {
            card._react(s, {action:"fan", result:"ok"});
            await Promise.all([s.pet, s.prop].map(img => img.decode()));
          }
          if (wrap.isConnected) throw Error("stale wrap");
          const moodId = s.ids["sensor.mood"];
          const states = card._hass.states;
          const cozy = async flags => {
            states[moodId] = {...states[moodId], state:"cozy", attributes:{flags}};
            s.poseUntil = 0;
            card._redraw(s);
            await new Promise(requestAnimationFrame);
            await s.pet.decode();
          };
          await cozy(["cozy","wrapped"]);
          const held = s.screen.querySelector("[data-wrap] img");
          if (!held || !s.pet.src.includes(s.drawn + "_" + mood + "_")) throw Error("lost wrap");
          await held.decode();
          if (!held.src.includes("_3.png") || held.getAnimations().length) throw Error("replayed wrap");
          await cozy(["cozy","fireside"]);
          if (held.isConnected) throw Error("wrap survived comfort");
          return frames.join(",");
        });
        assert.equal(sequence, motion === "reduce" ? "3,3,3" : "1,2,3", id + " " + stage);
      }
      await mount("bird", gameplay);
      const pose = () => page.evaluate(async () => {
        const actor = slide.screen.querySelector(".together-actor");
        if (actor) await actor.decode();
        return actor?.dataset.pose;
      });
      assert.deepEqual(await page.evaluate(() => {
        const results = ["sleepy", "hungry", "dirty"].map(mood => {
          slide.moodState = mood;
          return card._togetherIdle(slide);
        });
        slide.moodState = "content";
        return results;
      }), [false,false,false]);
      // A pet nobody has played with is invited at its first idle (an experienced one at its third).
      // A covered LCD and an occupied request position leave no place for Join.
      // The next free visit offers it, and the rest of the day does not.
      assert.deepEqual(await page.evaluate(() => {
        const obstacle = document.createElement("button");
        obstacle.style.cssText = "position:absolute; inset:0";
        slide.screen.append(obstacle);
        slide.request.classList.add("show");
        const first = card._togetherIdle(slide);
        const waits = slide.together.retryAt > Date.now();
        obstacle.remove();
        slide.request.classList.remove("show");
        slide.together.retryAt = 0;
        const rest = [1,2,3,4].map(() => card._togetherIdle(slide));
        return [first, waits, ...rest];
      }), [false,true,true,false,false,false]);
      assert.equal(await pose(), "invite");
      await page.locator(".pat").press("Enter");
      assert.equal(await pose(), "head");
      assert.equal(await page.evaluate(() => slide.movingUntil > Date.now()), motion !== "reduce");
      await page.locator(".pat").press("b");
      assert.equal(await pose(), "body");
      assert.match(await page.locator(".together-actor").getAttribute("src"), /adult_pat_[12]\.png/);
      await page.locator(".pat").press("Enter");
      assert.equal(await pose(), undefined);
      for (const [first,second,expected] of [
        ["left","left","head"], ["left","right","body"], ["right","left","body"],
        ["left","low","body"], ["Enter","Enter","head"], ["Space","Space","head"],
        ["right","Enter","head"], ["Space","left","head"],
      ]) {
        await mount("bird", gameplay);
        const pat = page.locator(".pat");
        const hit = async action => {
          if (action === "Enter" || action === "Space") return pat.press(action);
          const {width,height} = await pat.boundingBox();
          await pat.tap({position:{x:width*(action==="right" ? .75 : .25),y:height*(action==="low" ? .75 : .2)}});
        };
        await hit(first);
        assert.equal(await pose(),"head");
        await hit(second);
        assert.equal(await pose(),expected,first+" then "+second);
        assert.equal(await page.evaluate(()=>slide.patRun.n),2);
      }
      await mount("bird", gameplay);
      await start();
      await page.locator(".dock").first().tap();
      assert.equal(await page.evaluate(() => {
        slide.calling = true;
        card._patSync(slide);
        return !slide.activity && !slide.mode && !slide.together.round;
      }), true);
      await mount("gecko", gameplay);
      await start();
      assert.equal(await page.evaluate(() => {
        const old = slide.together;
        slide.drawn = "teen";
        card._patSync(slide);
        return !slide.activity && !old.layer.isConnected && slide.together.stage === "teen" &&
          slide.screen.querySelectorAll(".together-layer").length === 1;
      }), true);

      for (const action of ["feed","clean"]) {
        await mount("bird",gameplay);
        await page.evaluate(async key => {
          window.calls = 0;
          card._hass.callService = async (domain,service,data) => {
            if (data?.entity_id === slide.ids["button." + key]) ++window.calls;
          };
          slide.buttons[key].click();
          if (slide.scene) {
            slide.scene.paused = true;
            await new Promise(requestAnimationFrame);
            await slide.pet.decode();
          }
        },action);
        assert.equal(await pose(), undefined);
        await page.evaluate(key => {
          card._sceneOffer(slide, {action:key, result:"ok"}, true);
          if(slide.scene) card._sceneRender(slide,slide.scene.ms-300);
        },action);
        assert.equal(await pose(), action);
        await page.evaluate(() => {if(slide.scene)card._sceneEnd(slide);});
        await page.waitForFunction(() => !!slide.together.extraAction);
        await page.locator(".statusbtn").tap();
        await page.locator('[data-focus="extra-play"]').tap();
        assert.equal(await pose(),action);
        assert.equal(await page.evaluate(() => window.calls),1);
        // Let the last frame of care finish loading before detaching the card.
        await page.evaluate(async () => {
          if (slide.pet.getAttribute("src")) await slide.pet.decode();
          card.remove();
        });
        assert.equal(await page.locator(".together-layer").count(),0);
      }
      await mount("bird",gameplay);
      await page.evaluate(async () => {
        slide.buttons.feed.click();
        if (slide.scene) {
          slide.scene.paused = true;
          await new Promise(requestAnimationFrame);
          await slide.pet.decode();
        }
        card._sceneOffer(slide,{action:"feed",result:"full"},true);
        if(slide.scene) card._sceneEnd(slide);
      });
      assert.equal(await pose(),undefined);
      assert.equal(await page.evaluate(() => !!slide.together.extraAction),false);
      await page.evaluate(() => {
        card._channel(slide,{house:{gameplay:{...slide.house.gameplay,
          together:{version:1, revision:1, tier:1, outcome:"B", preference:null}}}});
      });
      assert.equal(await page.locator(".keepsake").getAttribute("data-route"),"1");
      assert.deepEqual(await verifyRequests(),[]);
      // A furnished shelf leaves one corner for the nest. The pet's own
      // find briefly takes its place, then gives it back before dusk.
      if (motion === "no-preference") {
        const time = "2026-06-15T19:00:00Z";
        await page.clock.setFixedTime(new Date(time));
        await page.evaluate(async ({time, gameplay}) => {
          localStorage.clear();
          localStorage.setItem("hatch-booted","1");
          await bench.mount({
            width:284, time, scene:"day", season:false, view:"card", project:3,
            look:{seenAgo:3, timers:true, opening:"dusk"},
            pets:["bird","squirrel","deer","fox"].map(species => ({
              species, world:"woodland", stage:"adult", keepsake:"acorn",
              character:{spot:1, pastime:"treasure", greeting:"cool"},
            })),
            house:{gameplay:{...gameplay,
              together:{version:1, revision:6, tier:3, outcome:"B", preference:"B"},
              habitat:{version:1, revision:1, slots:["hideout",null], cup:true}}},
          });
          window.card=document.querySelector("hatch-pet-card");
          window.slide=card._slides[0];
          card._visitorTick=()=>{}; // A visitor takes the floor instead of the opening.
        }, {time, gameplay});
        const advance = async ms => {
          await page.clock.setFixedTime(new Date(Date.parse(time)+ms));
          // A simulated 250 ms tick takes only a few real milliseconds.
          // Finish loading the frame before the next tick replaces it.
          await page.evaluate(() => bench.step());
          await page.waitForFunction(() => slide.pet.complete && slide.pet.naturalWidth > 0);
        };
        await advance(250);
        assert.equal(await page.evaluate(() => card._slides.filter(s => !s.deferred).length),2);
        const nest = page.locator(".together-layer .keepsake");
        assert.equal(await nest.count(),1);
        assert.equal(await nest.isVisible(),false);
        await page.locator("img.keepsake").waitFor({state:"visible"});
        assert.equal(await page.evaluate(() => !!slide.opened),false);
        for (let ms=500; ms<=5000; ms+=250) await advance(ms);
        await page.evaluate(() => bench.lookEnd());
        assert.equal(await page.evaluate(() => slide.opened?.id),"dusk");
        assert.equal(await nest.isVisible(),true);
        // The hideout and the nest occupy the floor. The little project
        // stays on the back ledge, clear of the nest on the right.
        const project = page.locator(".project").first();
        assert.equal(await project.getAttribute("data-side"),"ledge");
        assert.equal(await project.isVisible(),true);
        const ledge = await project.boundingBox(), shelf = await nest.boundingBox();
        assert.ok(ledge.x + ledge.width < shelf.x + shelf.width / 2);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false);
      }
      // Simulate a stale asset cache. Retrying the action must use an
      // existing age-specific frame without another failed request.
      await mount("squirrel", gameplay);
      await page.evaluate(async () => {
        const play=slide.together;
        const actor=play.show("head");
        await actor.decode();
        if (!actor.src.includes("adult_together_cheek_cup.png")) throw Error("stock head");
        actor.dispatchEvent(new Event("error"));
        await actor.decode();
        const retry=play.show("head");
        await retry.decode();
        if (retry.src!==actor.src || retry.dataset.custom) throw Error("head fallback");
        play.show("feed");
        play.care("feed");
        const item=play.layer.querySelector("img:not(.together-actor)");
        await item.decode();
        if (!item.src.includes("/ui/squirrel_cone_scale.png")) throw Error("stock detail");
        item.dispatchEvent(new Event("error"));
        await item.decode();
        if (!item.src.includes("find_woodland_acorncup.png")) throw Error("detail fallback");
      });
      assert.deepEqual(await verifyRequests(),[]);
      await page.close();
      console.log(engine, motion, "normal card passed");
    }
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
