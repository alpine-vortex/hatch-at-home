// This adapter exists only in the offline export. The card instances share no state.
(() => {
  // This page binds its own controller with a synthetic transport.
  HatchPetCard.prototype._togetherFor = () => null;
  const R = WoodlandRules;
  const $ = selector => document.querySelector(selector);
  const E = TogetherEngine;
  const practice = {
    deer: PracticePet.create("deer", "d".repeat(32)),
    fox: PracticePet.create("fox", "e".repeat(32)),
    bananaslug: PracticePet.create("bananaslug", "f".repeat(32)),
    bird: PracticePet.create("bird", "b".repeat(32)),
    squirrel: PracticePet.create("squirrel", "c".repeat(32)),
  };
  for(const [i,id] of Object.keys(PlayCatalog.games).entries())
    practice[id] = PracticePet.create(id, (i+1).toString(16).padStart(32,"0"));
  let day = Date.UTC(2026, 5, 15);
  const pets = {};
  const stageButtons = [...document.querySelectorAll(".stages button")];
  let age = "adult";
  const button = (label, fn, cls = "") => {
    const b = document.createElement("button");
    b.textContent = label;
    b.className = cls;
    b.onclick = e => { e.stopPropagation(); fn(); };
    return b;
  };
  function part(box, cls, x, y) {
    const el = document.createElement("div");
    el.className = cls;
    if (x != null) Object.assign(el.style, { left: x + "%", top: y + "%" });
    box.append(el);
    return el;
  }
  function attach(card, article, id) {
    const s = card._slides[0], title = R.titles[id];
    const start = article.querySelector("button"), output = article.querySelector("output");
    const message = line => { output.textContent = line; };

    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "scene.css";
    card.shadowRoot.append(css);
    const state = TogetherScenes.create(card,s,id,{
      start,message,send:practice[id].finish,layout:layouts[id],warm:true,
      date:()=>new Date(day).toISOString().slice(0,10),
      reuse:$("#reuse").checked,
      playing:on=>article.classList.toggle("playing",on),
    });
    const {ready,available,clear,show,join,visit,toss,touch,rest,finishCare,icons,layer}=state;
    const stage=s.drawn, ref=s.house.gameplay.pet_ref;
    const later=(ms,fn)=>card._later(s,ms,fn,{group:"woodland",hidden:"tab"});
    // Return synthetic answers to the card's own one-call care and light handlers.
    const service = card._hass.callService;
    card._hass.callService = async (domain, action, data) => {
      const key = ["feed", "clean", "lights"].find(k => data?.entity_id === s.ids[k === "lights" ? "switch.lights_out" : "button." + k]);
      if (!key) return service(domain, action, data);
      state.calls.push(key);
      clear();
      message(key === "clean" ? "Time to wash up." : key === "feed" ? "Time for a bite." : "Changing the lights…");
      const sc = s.scene;
      if (state.refuse) {
        if (sc) card._sceneAnswer(s, "refused");
        message("Care declined. Try again later.");
        return;
      }
      if (key === "lights") {
        const on = action === "turn_on";
        for (const field of ["switch.lights_out", "binary_sensor.asleep"]) {
          const entity = s.ids[field];
          card._hass.states[entity] = { ...card._hass.states[entity], state: on ? "on" : "off" };
        }
        card._lightsWatch(s);
        if (!on) message("Good morning!");
      } else if (sc) card._sceneAnswer(s, "ok");
      if (!sc) {
        if (key === "lights") {
          state.waking = action === "turn_off";
          card._redraw(s);
          if (action === "turn_off") return;
        }
        show(key);
        if (key !== "lights") state.care(key);
        later(600, () => finishCare(key));
      }
    };
    const render = card._sceneRender.bind(card);
    card._sceneRender = (slide, t) => {
      render(slide, t);
      const sc = slide.scene;
      if (!sc || sc.wake || sc.result !== "ok" || !["feed", "clean", "lights"].includes(sc.kind)) return;
      if (!sc.preview && card._sceneClock(sc, t).te >= sc.ms - 600) {
        sc.preview = true;
        show(sc.kind);
        if (sc.kind !== "lights") {
          // The outgoing broom and bowl would otherwise cover the new pose.
          sc.els.forEach(el => { el.style.visibility = "hidden"; });
          state.care(sc.kind);
        }
      }
    };
    const end = card._sceneEnd.bind(card);
    card._sceneEnd = (slide, opts) => {
      const sc = slide.scene;
      end(slide, opts);
      if (sc?.kind !== "lights" || !sc.preview || opts?.quiet || opts?.swipe || sc.wake) clear();
      if (sc?.wake && !opts?.quiet && !opts?.swipe) {
        state.waking = true;
        if (ready()) rest();
      }
      if (sc?.preview && !opts?.quiet && !opts?.swipe && !sc.wake) finishCare(sc.kind);
    };
    const pat = card._patMove.bind(card);
    let bodyKey = false;
    card._patMove = (slide, step, spot, reacting, still) => {
      if (bodyKey) spot.zone = "body";
      if (step.n > 2 || reacting || !ready()) {
        if (layer.querySelector('[data-pose="head"],[data-pose="body"]')) rest();
        return pat(slide, step, spot, reacting, still);
      }
      state.pat(step, spot, bodyKey);
      return "anim";
    };
    function bodyPat() {
      if (!ready() || !card._patOn(s)) return;
      bodyKey = true;
      try { s.pat.click(); } finally { bodyKey = false; }
    }
    s.pat.setAttribute("aria-keyshortcuts", "B");
    s.pat.setAttribute("aria-description", "Enter or Space for a head pat. B for a body pat.");
    const hint = part(s.screen, "pat-hint");
    hint.textContent = "Enter · Head   B · Body";
    hint.setAttribute("aria-hidden", "true");
    s.pat.addEventListener("keydown", e => {
      if (e.key.toLowerCase() !== "b" || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || !ready()) return;
      e.preventDefault();
      if (!e.repeat) bodyPat();
    });
    const habitat = card._habitatAct.bind(card);
    card._habitatAct = (slide, index, object) => {
      if (object === "hideout" && slide.habitatHome.spots[index].toss) return toss();
      habitat(slide, index, object);
    };
    const status = card._renderStatus.bind(card);
    card._renderStatus = (slide, log) => {
      status(slide, log);
      const entry = button(title, join, "together-entry");
      const rub = button("Body pat", () => { card._toggleStatus(s); bodyPat(); }, "together-entry");
      slide.status.prepend(entry, rub);
      entry.disabled = rub.disabled = !ready();
    };
    // Keep the shell's one writer and all its focus, caption and disabled handling.
    // Only replace the glyph when an activity slot asks for an object.
    const write = card._capWrite.bind(card);
    card._capWrite = (b, v, tinted) => {
      const changed = b.dataset.icon !== v.icon;
      write(b, v, tinted);
      if (!changed || !tinted || !Object.hasOwn(icons, v.icon)) return;
      const img = new Image(24, 24);
      img.alt = "";
      img.className = "picon";
      img.src = icons[v.icon];
      b.querySelector(".cap").replaceChildren(img);
    };
    // A click event must not be passed as join's game-picker flag.
    start.onclick = () => join();
    card._habitatSync(s);
    // The bench freezes ambient ticks. Pin the free visit at the invitation or return.
    const toggle = card._toggleStatus.bind(card);
    card._toggleStatus = (...args) => {
      const asleep = !!layer.querySelector('[data-pose="lights"]');
      if (!asleep) clear();
      const result = toggle(...args);
      if (!asleep && !s.statusOpen && !state.round) rest();
      return result;
    };
    const sync = card._patSync.bind(card);
    card._patSync = (...args) => {
      if ((state.round && !available()) || s.drawn !== stage || s.house?.gameplay?.pet_ref !== ref ||
          s.calling || s.sick || s.egg || s.resting || s.visitor || s.seasonVisit || card._questionOn(s)) {
        clear();
        if (state.round) card._activityClose(s, "unavailable");
      }
      sync(...args);
      // The wake answer can arrive before the slide has drawn the new
      // awake state. Restore its shelf only when that state owns the LCD.
      if (state.waking && ready() && card._patOn(s)) rest();
    };
    s.screen.addEventListener("click", e => {
      if (card._swiped && e.detail && e.target.closest(".dock,.together-offer")) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
    const oldClick = card._modeClick.bind(card);
    card._modeClick = (slide, i) => {
      if (!slide.mode && !slide.scene) clear();
      oldClick(slide, i);
    };
    state.clear = clear;
    visit();
    return state;
  }

  const compare = {
    "Head pat": p => p.touch("head"), "Body pat": p => p.touch("body"),
    Feed: p => p.s.buttons.feed.click(), Clean: p => p.s.buttons.clean.click(),
    Lights: p => p.s.buttons.lights.click(), Toss: p => p.toss(),
    "Next visit": p => { p.card._activityClose(p.s, "next"); p.visit(true); },
  };
  for (const [label, fn] of Object.entries(compare)) {
    $("#compare").append(button(label, () => {
      if (label === "Next visit") day += 86400000;
      for (const p of Object.values(pets)) if (!p.s.mode || label === "Next visit") fn(p);
    }));
  }
  const query = new URLSearchParams(location.search);
  const names = { bird: "Bird", squirrel: "Douglas squirrel" };
  if (!query.has("pair")) Object.assign(names, {
    deer: "Black-tailed deer", fox: "Red fox", bananaslug: "Banana slug",
  });
  const petNames = { bird: "Pip", squirrel: "Nutmeg", deer: "Clover", fox: "Ember", bananaslug: "Sunny" };
  const worlds = PlayCatalog.worlds;
  let current = Object.hasOwn(worlds, query.get("world")) ? query.get("world") : "woodland";
  const layouts = {};
  for (const [key,w] of Object.entries(worlds)) {
    const b=button(w.name,()=>mount(age,key));
    b.dataset.world=key;
    $("#worlds").append(b);
  }
  function picker(world) {
    current=world;
    $("#jump").replaceChildren();
    for (const b of $("#worlds").children) b.setAttribute("aria-pressed",String(b.dataset.world===world));
    const roster=world==="woodland" ? Object.keys(names) : worlds[world].pets;
    for(const id of roster) {
      const [short,full]=petLabels[E.activities[id]];
      petNames[id] ??= short;
      $("#jump").append(button(names[id]||short,()=>pets[id]?.card.closest("article").scrollIntoView()));
    }
    return roster;
  }
  let mounting = false;
  async function mount(next,world=current) {
    if (mounting) return;
    mounting = true;
    $("#pair").classList.add("mounting");
    try {
      for (const [id,p] of Object.entries(pets)) {
        layouts[id]=p.layout;
        p.card._activityClose(p.s, "remount");
        p.dispose();
        p.card.remove();
        delete pets[id];
      }
      $("#pair").replaceChildren();
      age = next;
      for (const b of stageButtons) b.setAttribute("aria-pressed", b.textContent.toLowerCase() === age);
      for (const id of picker(world)) {
        const article = document.createElement("article");
        article.dataset.pet = id;
        article.innerHTML = '<h2></h2><div id="stage"></div><button></button><output aria-live="polite"></output>';
        article.querySelector("h2").textContent = names[id] || petLabels[E.activities[id]][1];
        article.querySelector("button").textContent = R.titles[id];
        $("#pair").append(article);
        const width = Math.min(420, innerWidth - 16, Number(query.get("width")) || (innerWidth >= 630 ? Math.floor((innerWidth - 32) / 2) : 420));
        article.style.width = width + "px";
        const shot = { width, time: "2026-06-15T12:00:00Z", scene: "day", season: false,
          view: "card", pets: [{ world, name: petNames[id], species: id, stage: age, age_days: { baby: 0, child: 2, teen: 5, adult: 12 }[age], energy: 12, hunger: 50, poop: 1 }],
          house: { gameplay: { pet_ref: practice[id].pet_ref, together: practice[id].view(), ...(world==="woodland" && {seed_toss: true, habitat: { version: 1, revision: 0, slots: ["hideout", null] }}) } } };
        await window.bench.mount(shot);
        const stage = $("#stage");
        stage.removeAttribute("id");
        pets[id] = attach(stage.firstElementChild, article, id);
      }
    } catch (err) {
      $("#error").textContent = err.message;
      throw err;
    } finally {
      $("#pair").classList.remove("mounting");
      mounting = false;
    }
  }
  for (const b of stageButtons) b.onclick = () => mount(b.textContent.toLowerCase());
  $("#reset").onclick = () => mount(age);
  $("#reuse").onchange = () => mount(age);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) for (const p of Object.values(pets)) {
      p.card._activityClose(p.s, "hidden");
      if (!p.s.asleep) p.clear();
    } else for (const p of Object.values(pets)) {
      if (p.s.asleep) p.show("lights");
      else if (!p.s.statusOpen) p.visit();
    }
  });

  window.pair = { pets, mount, ready: mount(age) };
})();
