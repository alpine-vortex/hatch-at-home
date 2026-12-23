// One controller per incarnation and stage. Both the offline bench and the
// normal card resolve the same drawings. Only the bench warms them on mount.
const TogetherScenes = (() => {
  const R = WoodlandRules, E = TogetherEngine;
  const home = {
    ...WoodlandScenes.kits, ...WorldScenes.kits,
    bird: { gift:"terrarium_curledbark", alternate:"pond_willowleaf", detail:"terrarium_mosscrown",
      meal:"terrarium_seedpod", wash:"terrarium_dewdrop", eat:"Scatter seeds", rinse:"Splash" },
    squirrel: { gift:"woodland_pinecone", alternate:"hearth_pinesprig", detail:"woodland_acorn",
      meal:"woodland_acorncup", wash:"terrarium_pressedfern", eat:"Lift scale", rinse:"Flip brush" },
  };
  const missing = new Set();
  const toy = name => BASE + "/ui/find_" + name + ".png";

  const feather = toy("woodland_jayfeather");
  const mushroom = toy("terrarium_tinymushroom");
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
  function imageAt(box, src, x, y, width, rotate = 0) {
    const img = new Image();
    img.alt = "";
    img.src = src;
    Object.assign(img.style, { width: width + "%", left: x + "%", top: y + "%", rotate: rotate + "deg" });
    img.style.transformOrigin = "0 0";
    box.append(img);
    return img;
  }
  function create(card, s, id, options) {
    const bird = id === "bird", title = R.titles[id];
    const {art, pieces} = s.species.together;
    const kit = {...home[id], ...pieces};
    const world = PlayCatalog.worlds[PlayCatalog.worldOf[id]];
    const maple = toy(world.toy), poses = s.species.together.poses[s.drawn];
    const {message, start, send} = options;
    const group = { group: "woodland", hidden: "tab" };
    const later = (ms, fn) => card._later(s, ms, fn, group);
    function motion(el, frames, duration) {
      if (calm() || (state.round?.phase === "done" && state.round.settled)) return;
      card._waapi(s, el, frames, { duration, easing: "ease-in-out" }, group);
    }
    const wild = !bird && id !== "squirrel";
    const fallback = new Map();
    const prop = name => {
      const src = BASE + "/ui/" + id + "_" + name + ".png?v=" + VERSION;
      if (!fallback.has(src)) {
        const slot = Object.keys(pieces).find(k => pieces[k] === name);
        fallback.set(src, toy(home[id][slot] || world.toy));
      }
      return missing.has(src) ? fallback.get(src) : src;
    };
    function guard(img, src) {
      if (fallback.has(src)) img.onerror = () => {
        img.onerror = null;
        missing.add(src);
        img.src = fallback.get(src);
      };
      return img;
    }
    const picture = (box, src, ...args) => guard(imageAt(box, src, ...args), src);
    const warm = (options.warm ? Object.values(pieces) : []).map(name => {
      const src = prop(name), img = guard(new Image(), src);
      img.src = src;
      return img;
    });
    const idle = () => spriteSrc(id, card._frames(s)[0] || s.drawn + "_content_2");
    const frame = name => spriteSrc(id, stage + "_" + name);
    const birdPat = n => frame("pat_" + n);
    function pose(key) {
      if (bird && key === "body") return birdPat(calm() ? 2 : 1);
      const src = frame(art[key]);
      return options.reuse || missing.has(src) ? frame(poses[key]) : src;
    }
    const layer = part(s.screen, "together-layer");
    const ref = s.house.gameplay.pet_ref, stage = s.drawn;
    let session;
    const state = { card, s, warm, calls: [], layout: options.layout ?? 0,
      get round() { return session?.board; },
      get status() { return session?.status; },
      get view() { return E.read(s.house?.gameplay?.together); },
      send, show, join, toss, visit, pat, touch, keeps: () => keeps() };
    const scene = wild && (WorldScenes.kits[id] ? WorldScenes : WoodlandScenes).create(id, stage, {
      motion, part, actor, picture, token, dock, toy, maple, mushroom, layer, message, prop, later, poses, kit, stage,
    });
    // A finish that is saving, or can still be saved, outlives a hidden tab. An unfinished round ends.
    const keeps = () => ["done", "toss"].includes(state.round?.phase) && ["saving", "retry"].includes(state.status);
    const available = () => card.isConnected && (!document.hidden || keeps()) && card._activityReady(s) &&
      s.drawn === stage && s.speciesId === id && s.house?.gameplay?.pet_ref === ref &&
      !s.resting && !s.lightsOut && !s.scene && !s.visitor && !s.seasonVisit &&
      !s.linking && !s.habitatUse && !card._questionOn(s);
    const ready = () => available() && !card._owned(s);
    function clear(keepAction = false) {
      if (!keepAction) state.extraAction = null;
      state.waking = false;
      state.painted = null;
      card._drain(s, group);
      layer.replaceChildren();
      state.offerButton?.remove();
      state.offerButton = null;
    }
    function actor(box, key, x = 50, y = 65, width = 46.5) {
      const src = key ? pose(key) : idle();
      const el = picture(box, src, x, y, width);
      el.className = "together-actor";
      el.style.transformOrigin = "center";
      el.dataset.pose = key || "idle";
      if (key && !(bird && key === "body") && src === frame(art[key])) {
        el.dataset.custom = "true";
        el.onerror = () => {
          missing.add(src);
          delete el.dataset.custom;
          el.onerror = () => { el.onerror = null; el.src = idle(); };
          el.src = frame(poses[key]);
          if (el.previousElementSibling?.classList.contains("landing-ledge")) el.previousElementSibling.remove();
          if (key === "lights" && el.isConnected) card._drapeShow(s, 3);
        };
      } else if (key) el.onerror = () => { el.onerror = null; el.src = idle(); };
      // Only the younger puffin drawings without a rock need a separate ledge.
      if (id === "puffin" && el.dataset.custom && (stage === "baby" || stage === "teen")) {
        const ledge = picture(box, prop(kit.detail), x, y + width * .54, width * .78);
        ledge.className = "landing-ledge";
        el.before(ledge);
      }
      return el;
    }
    function offer(label, src, fn) {
      const b = button(label, fn, "together-offer");
      const joinOffer = label === "Join";
      if (joinOffer && !options.warm) b.classList.add("join-offer");
      const img = guard(new Image(), src);
      img.src = src;
      img.alt = "";
      b.prepend(img);
      s.screen.append(b);
      state.offerButton = b;
      state.painted=state.view?.revision;
      // The live screen may also have a Fetch ball or a furnishing. Keep
      // the Status entry available when no free corner fits this offer.
      if(!options.warm){
        const obstacles=[s.pat,...s.screen.querySelectorAll("button:not(.together-offer),.bubble,.basket,.attention")];
        const occupied=obstacles.filter(el=>el && !el.hidden && getComputedStyle(el).visibility==="visible")
          .map(el=>el.getBoundingClientRect()).filter(a=>a.width && a.height);
        const margins = joinOffer ? ["5%", "2%", "0%"] : ["5%"];
        const placed = margins.some(margin => ["right", "left"].some(x => ["top", "bottom"].some(y => {
          for (const k of ["left", "right", "top", "bottom"]) b.style[k] = k === x || k === y ? margin : "auto";
          const rect = b.getBoundingClientRect();
          if (occupied.some(o => rect.left < o.right && rect.right > o.left &&
              rect.top < o.bottom && rect.bottom > o.top)) return false;
          if (!joinOffer || !card.shadowRoot?.elementFromPoint) return true;
          // The round lens can clip a corner even when its rectangular bounds fit.
          return [rect.left + 7, rect.right - 7].every(left =>
            [rect.top + 7, rect.bottom - 7].every(top =>
              b.contains(card.shadowRoot.elementFromPoint(left, top))));
        })));
        if (!placed && joinOffer && s.request && !s.request.classList.contains("show")) {
          // The pat remains a stable target on very small screens. Use the
          // request-chip styling above the LCD while no care request is shown.
          s.screen.after(b);
          b.style.cssText = "";
          b.classList.add("request", "show");
          b.addEventListener("click", event => {
            if (!event.detail || !card._swiped) return;
            event.preventDefault();
            event.stopImmediatePropagation();
          }, {capture:true});
          const rect = b.getBoundingClientRect();
          const hit = card.shadowRoot?.elementFromPoint?.(rect.x + rect.width / 2, rect.y + rect.height / 2);
          if (!hit || !b.contains(hit)) b.remove();
        } else if (!placed) b.remove();
        if(joinOffer)later(1600,()=>{layer.replaceChildren();keepsake(false);});
      }
      return b;
    }
    function show(key, side) {
      if (key === "lights" && layer.querySelector('[data-pose="lights"]')) return;
      clear();
      const el = actor(layer, key);
      if (wild) scene.show(el, key, side, state.layout);
      if (key === "lights") {
        if (!wild && el.dataset.custom) el.style.top = ({ baby: 62, child: 65, teen: 63, adult: 64 })[s.drawn] + "%";
        keepsake(false);
        card._drapeShow(s, 3);
        return el;
      }
      if (wild) return el;
      if (bird && key === "body" && !calm()) {
        // Both pat drawings share a foot line. Pip lifts its chin, then
        // settles back into the first frame before the idle takes over.
        later(180, () => { el.src = birdPat(2); });
        later(820, () => { el.src = birdPat(1); });
      }
      if (side === "l" && key === "head") el.style.transform = "translate(-50%, -50%) scaleX(-1)";
      if (key === "invite") motion(el, [{ top: "65%" }, { top: "60%" }, { top: "65%" }], 360);
      return el;
    }
    const heart = BASE + "/ui/stat_heart_full.png";
    // Only a pointer can accept the side offered by a previous pointer pat.
    // Keyboard and assistive clicks have no side and keep their explicit zone.
    function pat(step, spot, bodyKey) {
      const contact = step.n === 2 && spot.side && state.crown && spot.side !== state.crown;
      const zone = bodyKey || contact ? "body" : spot.zone;
      state.crown = step.n === 1 && zone === "head" ? spot.side : null;
      touch(zone, spot.side, step.n === 2);
    }
    function touch(zone, side, second = false) {
      if (!ready()) return;
      const left = side === "l";
      const el = show(zone, side);
      const head = zone === "head";
      if (wild) scene.touch(el, head, left);
      else if (head) {
        const lean = left ? -1 : 1;
        motion(el, bird ? [
          { left: "50%", rotate: "0deg" },
          { left: 50 + lean * 4 + "%", rotate: lean * 9 + "deg", offset: .28 },
          { left: 50 - lean * 3 + "%", rotate: -lean * 7 + "deg", offset: .77 }, {},
        ] : [{}, { scale: "1.05 .92" }, { scale: ".98 1.03" }, { scale: "1.04 .94" }, {}], 760);
      } else if (!bird) {
        if (left) el.style.transform = "translate(-50%, -50%) scaleX(-1)";
        motion(el, [{}, { left: left ? "45%" : "55%" }, { left: "50%" }], 600);
      }
      if (second || !head) {
        const mark = picture(layer, heart, left ? 33 : 67, 38, 9);
        motion(mark, [{ top: "53%", opacity: 0 }, { top: "42%", opacity: 1 }, { top: "36%" }], 640);
      }
      if (!wild) message(bird ? (head ? "A little tilt. Now the other cheek?" : "Eyes closed, chin up.")
        : (head ? "Two paws against soft cheeks." : "A tiny paw rests in your hand."));
      later(1080, rest);
    }
    // On a frozen bench a short-lived overlay must explicitly give the
    // screen back. Leave the pet free for the card's next reaction.
    function rest({ visiting = false } = {}) {
      clear();
      if (visiting || ready() && card._patOn(s)) keepsake(false);
    }
    // The return gesture uses the full floor. Between interactions and at
    // bedtime the same objects sit beside the pet, clear of the hideout.
    function keepsake(arrival) {
      state.painted = state.view?.revision;
      const last = E.route(state.view?.outcome);
      if (last == null) return;
      const stage = state.view.tier;
      const shelf = part(layer, "keepsake");
      shelf.dataset.stage = stage;
      shelf.dataset.route = last;
      shelf.dataset.world = PlayCatalog.worldOf[id];
      shelf.classList.toggle("resting-keepsake", !arrival);
      if (wild) return scene.keepsake(shelf, last, stage, arrival, state.layout);
      const put = (src, x, y, size, angle) => picture(shelf, src, x, y, size, angle);
      if (bird) {
        const x = arrival ? 50 : 82;
        const size = arrival ? 48 : 24;
        if (arrival) {
          const pet = actor(shelf, null, 48, last ? 58 : 53, 46);
          motion(pet, [{ left: "36%", top: "39%" }, { top: last ? "61%" : "56%", offset: .72 }, {}], 840);
        }
        if (last) {
          const rim = put(prop(kit.detail), x, 79, size);
          if (arrival) motion(rim, [{}, {top:"82%", offset:.72}, {}], 840);
          if (stage >= 2) {
            put(prop(kit.alternate), x-7, 82, size * .48, -13);
            put(prop(kit.alternate), x+7, 81, size * .48, 13);
          }
        } else {
          const branch = put(prop(kit.gift), x + 3, 77, size, 52);
          branch.style.zIndex = "-1";
          if (stage >= 2) put(prop(kit.detail), x - size * .17, 82, size * .67);
        }
        if (stage === 3) put(feather, x + size * .34, arrival ? 68 : 72, arrival ? 19 : 13, -17);
      } else {
        const x = arrival ? 73 : 82;
        if (arrival) {
          const pet = actor(shelf, last ? "work" : "body", 46, 64, 45);
          motion(pet, [{ left: "41%" }, { left: "53%", rotate: last ? "-6deg" : "5deg" }, {}], 1100);
        }
        if (last) {
          put(prop(kit.alternate), x, 76, 27);
          const cap = put(mushroom, x - (stage >= 2 ? 5 : 0), 64, 16);
          if (arrival) motion(cap, [{rotate:"-20deg"}, {rotate:"28deg"}, {}], 1060);
          if (stage >= 2) put(prop(kit.gift), x + 7, 81, 17, -29);
          if (stage === 3) put(prop(kit.detail), x, 84, 22);
        } else {
          if (stage >= 2) put(basket, x - 5, 81, 25);
          if (stage === 3) put(prop(kit.detail), x - 11, 79, 14);
          const cone = put(prop(kit.gift), x + (stage === 1 ? 0 : 5), stage === 1 ? 77 : 72, 22, -26);
          if (arrival) motion(cone, [{left:"58%", rotate:"-184deg"}, {top:"68%"}, {}], 900);
        }
      }
    }
    let storage;
    try { storage = localStorage; } catch { /* unavailable */ }
    let invite = E.invitations(storage, ref);
    // A pet nobody has played with yet gets its first invitation at the first
    // calm opening. Once the player has opened the activity (even without
    // finishing it) the ordinary cadence takes over.
    const seenKey = "together-seen-" + ref;
    state.early = () => state.view?.revision === 0 && !s.sick &&
      !(() => { try { return !!storage?.getItem(seenKey); } catch { return false; } })();
    const visitLine = route => R.prompt({
      id, phase: "done", route, ending: route ? "curl" : "catch",
    });
    // true: an offer is on the screen and today's invitation is spent. "spent":
    // today's invitation is already used, only the keepsake is drawn. Anything
    // else (not ready, no free corner for Join): nothing was spent.
    function visit(newDay = false) {
      if (!ready() || s.statusOpen || state.extraAction) return;
      clear();
      const last = E.route(state.view?.outcome);

      if (newDay) invite = E.invitations(storage, ref);
      const invitation = invite(
        options.date(), 2, E.route(state.view?.preference), true);
      if (!invitation) {
        keepsake(false);
        message(last == null ? "" : visitLine(last));
        return "spent";
      }
      const {suggestion} = invitation;
      if (last != null) {
        keepsake(true);
        message(visitLine(last).replace(" for next time.", " from last visit."));
      } else {
        show("invite");
        message(wild ? kit.invite : bird ? "A spare twig! Join Bird at the nest." : "A cone for you. Help stock the pantry.");
      }
      const item = suggestion ?? last ?? 0;
      const src = wild ? prop(item ? kit.alternate : kit.gift) : item ? (bird ? prop(kit.alternate) : mushroom) : prop(kit.gift);
      const b = offer("Join", src, () => {
        const busy = card._togetherWait(s, state);
        if (busy) card._write(s, busy, 1600);
        else join();
      });
      if (!b.isConnected) {
        // No free corner: the player cannot use it, so it is not spent.
        clear();
        message("");
        return;
      }
      invitation.spend();
      // Deeds D0 (plan-2026-12-23): the keepsake beside this invitation is from the last
      // finished play. The offer is on the screen, so the card may say so.
      if (last != null) options.recall?.();
      b.setAttribute("aria-label", title);
      b.setAttribute("aria-description", R.routes[id][item] + " offered. Both choices available.");
      return true;
    }
    function extra(key) {
      if (!ready()) return;
      const eat = key === "feed";
      const pet = show(key);
      if (wild) { message(""); scene.extra(pet, eat); }
      else if (bird && eat) {
        // Three successive pecks follow the kernels. Keep the low beak
        // aligned to the plate on the smaller baby canvas.
        const tip = { baby: 11, child: 15, teen: 13, adult: 16 }[s.drawn];
        const beats = [];
        for (const [i, x] of [47, 62, 77].entries()) {
          const seed = part(layer, "crumb", x, 81);
          const t = i * .3;
          motion(seed, [{ left: "39%", top: "74%", opacity: 0 },
            { left: "39%", top: "74%", opacity: 1, offset: t + .04 },
            { top: 58 - i * 4 + "%", opacity: 1, offset: t + .13 },
            { left: x + "%", top: "81%", opacity: 1, offset: t + .22 },
            { opacity: 0, offset: t + .29 }, { opacity: 0 }], 1280);
          beats.push({ left: x - tip + "%", top: "60%", offset: t + .08 },
            { left: x - tip + "%", top: "67%", offset: t + .26 });
        }
        motion(pet, [...beats, {}], 1280);
        message("Peck, peck, peck. Found the last one!");
      } else if (bird) {
        pet.style.top = "57%";
        const bath = picture(layer, prop(kit.wash), 51, 82, 40);
        bath.style.height = "27%";
        bath.style.objectFit = "fill";
        for (const [i, x] of [29, 40, 62, 73].entries()) {
          const drop = part(layer, "spray", x, 46 + (i % 2) * 12);
          motion(drop, [{ left: "50%", top: "77%", opacity: 0 },
            { top: 33 + (i % 2) * 11 + "%", opacity: 1, offset: .56 },
            { top: "78%", opacity: 0 }], 780 + i * 95);
        }
        motion(pet, [{}, { rotate: "-9deg" }, { rotate: "8deg" }, { rotate: "-5deg" }, {}], 780);
        message("A splash and a shake. All fluffed up.");
      } else if (eat) {
        const cone = picture(layer, prop(kit.gift), 76, 78, 22, 180);
        const scale = picture(layer, prop(kit.meal), 83, 84, 12, 55);
        motion(scale, [{ left: "62%", top: "68%", rotate: "0deg" },
          { top: "41%", rotate: "125deg", offset: .42 }, {}], 970);
        motion(cone, [{ rotate: "0deg" }, { top: "60%", rotate: "195deg" }, {}], 1080);
        motion(pet, [{}, { left: "54%", rotate: "6deg" }, {}], 680);
        message("One last shake. An empty cone!");
      } else {
        const brush = picture(layer, prop(kit.wash), 29, 82, 23, 175);
        motion(brush, [{ left: "26%", top: "76%", rotate: "0deg" },
          { left: "38%", top: "52%", rotate: "65deg" }, {}], 940);
        motion(pet, [{}, { left: "54%", rotate: "5deg" }, { rotate: "-4deg" }, {}], 920);
        for (const [i, x] of [18, 33].entries()) {
          const leaf = picture(layer, toy("woodland_frostedleaf"), x, 64 + 7 * i, 10);
          motion(leaf, [{ left: "37%", top: "52%", rotate: "-50deg" },
            { top: 33 + i * 8 + "%", rotate: "85deg" }, { top: "81%", rotate: "210deg" }], 1030 + i * 145);
        }
        message("A tail flick sends the last leaves flying.");
      }
      later(1480, rest);
    }
    function finishCare(key) {
      if (key === "lights") {
        if (!card._lightsLive(s).asleep) return clear();
        show("lights");
        message("Lights out. Tap the lamp to wake up.");
        return;
      }
      if (!ready()) return clear();
      const eat = key === "feed", label = eat ? kit.eat : kit.rinse;
      const action = {label, act: () => extra(key)};
      if (!options.warm && eat && card._togetherIdle(s, "meal")) {
        // Leave the meal's extra play in Status while Join is on the LCD.
        state.extraAction = action;
        return;
      }
      clear();
      const src = prop(eat ? kit.meal : kit.wash);
      message(label + " for a little extra play.");
      // At the smallest size a scaled pet can leave less than 44px on
      // either side. Status keeps the same voluntary action reachable.
      state.extraAction = action;
      offer(label, src, state.extraAction.act);
    }
    function toss() {
      if (!ready()) return;
      clear();
      flight(layer);
      message(R.prompt({ phase: "toss", id }));
      later(1250, rest);
    }
    function flight(box) {
      if (wild) return scene.flight(box);
      const pet = actor(box, bird ? "head" : "work", bird ? 46 : 31, bird ? 48 : 67, 45);
      const seed = picture(box, maple, bird ? 67 : 49, bird ? 82 : 55, 16);
      motion(pet, bird ? [{ top: "65%" }, { top: "44%" }, { top: "65%" }]
        : [{ left: "46%" }, { left: "55%" }, { left: "31%" }], 1050);
      motion(seed, [{ left: "12%", top: "77%", rotate: "-165deg" },
        { left: bird ? "62%" : "71%", top: bird ? "38%" : "49%", rotate: "30deg", offset: .48 },
        { left: bird ? "67%" : "49%", top: bird ? "82%" : "55%", rotate: "0deg" }], 1050);
    }
    function line() {
      if (state.round.phase === "done") {
        return {
          saving: "Saving…", retry: "Not saved yet. Tap Save.",
          conflict: "Another screen saved first.",
          unsaved: "Couldn't save.",
          local: "Saving unavailable.",
          saved: "Saved",
        }[state.status] || "";
      }
      return R.prompt(state.round);
    }
    function refreshFinish() {
      const panel = s.activity.panel;
      panel.dataset.beat = finishBeat();
      panel.querySelector(".dock").setAttribute("aria-disabled", String(state.status === "saving"));
      card._activityUpdate(s, {keepBoard: true});
    }
    const finishBeat = () => ["retry", "unsaved", "conflict", "local"].includes(state.status) ? "retry" : "done";
    function begin(layout, lead) {
      session?.close();
      session = E.open({
        species: id, entity_id: s.ids["sensor.life_stage"], pet_ref: ref, stage,
        view: state.view, layout, lead, active: () => available() && s.activity?.id === "species-play",
        send: async data => state.send(data),
        update(_status, saved) {
          card._stop(s, {key: "woodland.save"});
          if (saved && state.view && saved.revision >= state.view.revision) s.house.gameplay.together = saved;
          refreshFinish();
        },
      });
    }
    function join(picker = false) {
      if (!(picker ? available() : ready())) return;
      if (!card._freeBody(s, { status: false, picker })) return;
      if (s.screen.classList.contains("show-status")) card._toggleStatus(s);
      clear();
      begin(state.layout);
      const ok = card._activityOpen(s, {
        id: "species-play", from: start, title, scene: true,
        heading: () => state.round.phase === "done" ? R.prompt(state.round) : title,
        text: line, buttons, render: board, holdCapFocus: true,
        close: reason => {
          session?.close();
          session = null;
          clear();
          options.playing?.(false);
          if (reason === "leave" || reason === "escape") rest();
        },
      });
      if (!ok) { session?.close(); session = null; return; }
      try { storage?.setItem(seenKey, "1"); } catch { /* mounted visit only */ }
      options.playing?.(true);
      message("");
      card._habitatSync(s);
    }
    function move(action) {
      if (!session || !available()) {
        card._activityClose(s, "unavailable");
        return;
      }
      if (action === "restart") {
        if (state.status === "saving" || state.status === "retry") return;
        const again = R.replay(state.round);
        begin(again.layout, again.lead);
      } else if (!session.play(action)) return;
      const retry = action === "retry";
      if (!retry) clear();
      const next = state.round;
      if (next.phase === "done") state.layout = R.replay(next).layout;
      if (state.status === "saving") {
        const current = session;
        card._later(s, 8000, () => current.timeout(), {...group, hidden: "keep", key: "woodland.save"});
      }
      if (retry) refreshFinish();
      else card._activityUpdate(s);
      if (next.phase === "toss") card._later(s, 1300, () => {
        if (state.round === next) {
          session.endToss();
          card._activityUpdate(s);
        }
      }, {...group, hidden: "keep"});
    }
    const basket = BASE + "/ui/deco_item_basket.png";
    const icons = { Toss: maple };
    const shellIcons = { a: "icon_mode_left", b: "icon_mode_right", toss: "icon_play" };
    if (bird) Object.assign(icons, { Twig:prop(kit.gift), Grass:prop(kit.alternate), Tuck:feather });
    if (id === "squirrel") Object.assign(icons, { Cone:prop(kit.gift), Cap:mushroom, Rack:prop(kit.alternate), Basket:basket });
    function buttons() {
      const r = state.round;
      const slots = [];
      const slot = (action, cap, icon, keys, label = cap) =>
        ({ label, cap, icon: !options.warm && Object.hasOwn(icons,icon) ?
          shellIcons[action] || "icon_mode_keep" : icon, keys,
          retrySave: action === "retry" && state.status === "retry",
          get disabled() { return state.status === "saving" || action === "restart" && state.status === "retry"; },
          act: () => move(action) });
      if (r.phase === "feather") slots[4] = slot("tuck", "Tuck", "Tuck", ["x"], "Tuck in the feather");
      else if (r.phase === "done") slots[4] = slot("toss", "Toss", "Toss", ["t"], world.toy === "woodland_mapleseed" ? "Toss maple seed" : "Toss toy");
      else if (wild && r.phase !== "toss") scene.buttons(r, slots, slot);
      else if (r.phase !== "toss") {
        for (const i of [0, 1]) {
          const side = i ? "Right" : "Left";
          const choice = r.phase === "choose";
          const item = choice ? R.routes[id][i] : r.phase === "sort" ? (r.layout === i ? "Basket" : "Rack") : null;
          const object = r.phase === "nook" ? "nook" : r.phase === "scale" ? "scale" : "peg";
          const label = item || side + " " + object;
          const key = i ? "b" : "a";
          slots[(choice ? 0 : 2) + i] = slot(key, item || side, item || "icon_mode_" + side.toLowerCase(),
            [key, "Arrow" + side], label);
        }
      }
      // A mastered pet may lead. The shell keeps the same eight buttons.
      if (r.lead === 0 && r.phase === (id === "fox" ? "hide" : "choose"))
        slots[id === "fox" ? 0 : 2] = slot("x", "Lead", "icon_mode_special", ["x"], "Let the pet lead");
      if (["retry", "saving"].includes(state.status) && r.phase === "done")
        slots[5] = slot("retry", "Save", "icon_mode_keep", ["y"], "Retry saving");
      else if (session.undo) slots[5] = slot("undo", "Undo", "icon_mode_undo", ["z"]);
      if (r.phase !== "toss") slots[6] = r.phase === "done"
        ? slot("restart", "Replay", "icon_mode_restart", ["r"], "Play again")
        : slot("restart", "Reset", "icon_mode_restart", ["r"]);
      return slots;
    }

    // Keep the two work stations fixed throughout the round, even when an
    // object rocks, slips, falls or is picked up by the pet.
    const station = i => i ? 83 : 54;
    function dock(box, slot, x, y, cls = "") {
      const control = buttons()[slot];
      const tap = button("", () => card._modeClick(s, slot), "dock " + cls);
      tap.setAttribute("aria-label", control.label);
      tap.dataset.slot = slot;
      tap.setAttribute("aria-disabled", String(control.disabled));
      Object.assign(tap.style, { left: x + "%", top: y + "%" });
      box.append(tap);
      return tap;
    }
    function token(box, src, x, y, size, angle) {
      const el = picture(box, src, x, y, size, angle);
      el.classList.add("piece");
      return el;
    }
    // Give the opening pair one baseline in every world. The art and
    // caption belong to the button so they move together on a press.
    function leadTap(box, slot, x, y, cls = "") {
      const tap = dock(box, slot, x, y, "lead-tap " + cls);
      const label = document.createElement("span");
      label.textContent = "Lead";
      tap.append(label);
    }
    function choice(box) {
      actor(box, "invite", 18, 59, 34);
      if (state.round.lead === 0) leadTap(box, 2, 18, 60);
      const preferred = E.route(state.view?.preference);
      R.routes[id].forEach((name, i) => {
        const selected = preferred === i;
        const tap = dock(box, i, 51 + 32 * i, 62, "pick approach" + (selected ? " favorite" : ""));
        const src = wild ? prop(i ? kit.alternate : kit.gift) : icons[name];
        const art = picture(tap, src, 50, 35, 62);
        art.className = "choice-art";
        const caption = document.createElement("span");
        caption.textContent = name;
        if (name.length > 7 && !name.includes(" ")) caption.className = "long-label";
        tap.append(caption);
        if (selected) {
          tap.setAttribute("aria-label", name + ", favourite");
          picture(tap, heart, 82, 15, 28);
        }
      });
    }
    function nest(box, r) {
      const first = r.anchor, other = 1 - first;
      const raised = r.phase === "brace", threading = r.phase === "thread";
      const x = station(first);
      // The peck frame puts the tip of the beak just above the peg.
      const tip = { baby: 10, child: 14, teen: 12, adult: 15 }[s.drawn];
      const pet = actor(box, r.phase === "anchor" ? "head" : "feed", 25, 57, 43);
      const rim = token(box, prop(kit.detail), 69, 78, 52);
      if (raised) rim.style.rotate = first ? "10deg" : "-10deg";
      for (const i of [0, 1]) {
        const up = raised && i === other;
        part(box, "peg" + (up ? " raised" : ""), station(i), up ? 49 : 60);
        dock(box, i + 2, station(i), 62, "socket");
      }
      if (r.phase === "anchor") {
        token(box, icons[R.routes.bird[r.route]], 26, 79, 24, r.route ? 0 : 52).classList.add("front");
        return;
      }
      if (!r.route) {
        const stick = token(box, icons.Twig, 69, 60, 44, first ? 61 : 39);
        motion(stick, [{ top: "44%", rotate: "50deg" }, { top: "65%" }, {}], 600);
        motion(pet, [{ left: "25%" }, { left: x - tip + "%", top: "56%" }, { left: "25%" }], 650);
      } else {
        const wrap = i => token(box, icons.Grass, station(i), 66, 25);
        wrap(first);
        if (threading) {
          part(box, "strand across", 54, 67);
          wrap(other);
        }
        // The free end reaches the beak. Pull from the new wrap back
        // towards the bird, keeping its far end pinned to the peg.
        const end = threading ? other : first;
        const strand = part(box, "strand", station(end), 66);
        const reach = station(end) - tip;
        strand.style.width = station(end) - 25 - tip + "%";
        motion(strand, [{ scale: ".12 1" }, { scale: ".12 1", offset: .38 }, { scale: "1 1" }], 820);
        motion(pet, [{ left: "25%" }, { left: reach + "%", offset: .38 }, { left: "25%" }], 820);
      }
      const target = threading ? first : other;
      const notch = part(box, "notch", station(target), raised ? 39 : 44);
      motion(notch, [{ top: "35%" }, { top: "42%" }, {}], 530);
      if (r.miss) {
        const slipped = token(box, r.route ? icons.Grass : icons.Twig, station(1 - target), 81, 19, 32);
        motion(slipped, [{ top: "56%" }, { top: "83%" }, {}], 460);
      }
    }
    function pantry(box, r) {
      const scale = r.phase === "scale";
      const nooks = r.phase === "nook";
      const holdsCone = scale || (r.route && !nooks);
      const pet = actor(box, holdsCone ? "invite" : "work", 21, scale || nooks ? 61 : 68, 42);
      if (scale) {
        token(box, icons.Cone, 69, 61, 44, 50);
        for (const i of [0, 1]) {
          const loose = i === r.layout;
          const piece = token(box, prop(kit.meal), station(i), loose ? 55 : 67, 22, loose ? -25 : 35);
          if (loose) {
            part(box, "notch", station(i), 40);
            motion(piece, [{ top: "64%" }, { top: "49%" }, {}], 560);
          } else if (r.miss) motion(piece, [{ rotate: "35deg" }, { rotate: "47deg" }, { rotate: "35deg" }], 360);
          dock(box, i + 2, station(i), 62, "socket");
        }
        return;
      }
      const rackX = station(1 - r.layout);
      const drawRack = (x, y, size) => {
        token(box, icons.Rack, x, y, size);
        const cap = token(box, mushroom, x, y - size * .46, size * .68);
        if (!r.miss) motion(cap, [{ left: "33%", top: "56%" }, { top: "35%" }, {}], 740);
      };
      if (nooks) {
        drawRack(42, 50, 22);
        for (const i of [0, 1]) {
          part(box, "nook", station(i), 73);
          dock(box, i + 2, station(i), 70, "socket");
        }
        token(box, basket, 25, 78, 25).classList.add("front");
        token(box, prop(kit.detail), 25, 70, 20).classList.add("front");
        fall(box, 25, 70);
        return;
      }
      if (r.route) {
        token(box, icons.Rack, rackX, 64, 25);
        // While you hang the cap, Squirrel pulls the scale away.
        const shell = token(box, prop(kit.meal), 33, 75, 11, 48);
        motion(pet, [{ rotate: "0deg" }, { rotate: "-8deg", top: "64%" }, { rotate: "0deg" }], 690);
        motion(shell, [{ left: "31%", top: "70%" }, { top: "47%", rotate: "145deg" }, {}], 690);
        token(box, prop(kit.detail), 30, 82, 20).classList.add("front");
        shell.classList.add("front");
        fall(box, 30, 82);
      } else {
        drawRack(rackX, 66, 24);
        if (!calm() && !r.miss) {
          const scale = token(box, prop(kit.meal), 32, 68, 17);
          scale.style.opacity = "0";
          motion(scale, [{ left: station(r.layout) + "%", top: "55%", opacity: 1 },
            { top: "38%", rotate: "120deg", opacity: 1 }, { opacity: 0 }], 590);
        }
      }
      token(box, basket, station(r.layout), 66, 25);
      const item = token(box, r.route ? mushroom : prop(kit.detail), 24, 39, 20);
      item.classList.add("cargo");
      if (r.miss) {
        const wrong = station(r.route ? r.layout : 1 - r.layout);
        item.style.rotate = "-24deg";
        part(box, "notch", station(r.route ? 1 - r.layout : r.layout), 40);
        motion(item, [{ left: wrong + "%", top: "56%" }, { top: "75%" }, {}], 670);
      } else motion(pet, [{ top: "61%" }, { top: "55%" }, {}], 540);
      for (const i of [0, 1]) {
        const x = station(i);
        dock(box, i + 2, x, 62, "pick");
        part(box, "tag", x, 81).textContent = i === r.layout ? "Basket" : "Rack";
      }
    }
    // Temporary details are invisible in the still result, including when
    // reduced motion is requested or the director drains a cancelled round.
    function fall(box, x, y) {
      if (calm()) return;
      for (const i of [-1, 0, 1]) {
        const seed = part(box, "kernel", x + i * 5, y);
        motion(seed, [{ opacity: 1, left: "32%", top: "56%" },
          { opacity: 1, top: 38 + i * 6 + "%" }, { opacity: 1, top: y + "%", offset: .92 }, { opacity: 0 }], 680 + i * 110);
      }
    }
    function finish(box, r) {
      if (bird) {
        const pet = actor(box, null, 46, 55, 48);
        pet.style.zIndex = "2";
        const twig = !r.route && token(box, icons.Twig, 54, 75, 46, r.anchor ? 61 : 39);
        if (twig) twig.style.zIndex = "1";
        const rim = token(box, prop(kit.detail), 46, 76, 51);
        if (r.route) {
          part(box, "strand across", 31, 70);
          token(box, icons.Grass, 36, 76, 21, -18);
          token(box, icons.Grass, 56, 76, 21, 18);
        }
        const plume = token(box, feather, 67, 68, 18, -12);
        motion(plume, [{ left: "80%", top: "47%" }, { left: "67%", top: "68%", offset: .35 }, {}], 1100);
      motion(pet, [{ top: "54%" }, { top: "60%" }, { top: "51%" }, { top: "56%" }, {}], 1340);
        for (const el of [rim, twig].filter(Boolean)) {
          motion(el, [{}, { top: "80%" }, {}, { top: "79%" }, {}], 1340);
        }
      } else {
        const x = station(r.nook);
        const rack = station(1 - r.nook);
        // The tall drying rack and its caps sit below the Toss hit area,
        // even when the selected nook puts them at the right station.
        token(box, icons.Rack, rack, r.route ? 81 : 75, r.route ? 25 : 21);
        token(box, mushroom, rack, r.route ? 71 : 67, r.route ? 18 : 14);
        if (r.route) token(box, mushroom, rack-9, 76, 13, -15);
        part(box, "nook", x, 77);
        if (!r.route) token(box, basket, x, 80, 30);
        token(box, prop(kit.detail), x, 76, r.route ? 20 : 25);
        fall(box, x, 74);
        const lid = token(box, prop(kit.meal), x, 73, 16, 31);
        motion(lid, [{ left: "35%", top: "55%" }, { left: "46%", top: "41%", offset: .36 },
          { left: "59%", top: "71%", offset: .61 }, {}], 1320);
        const pet = actor(box, "head", 24, 63, 44);
        motion(pet, [{ opacity: 0 }, { opacity: 0, offset: .73 },
          { opacity: 1, top: "64%", offset: .74 }, { top: "51%" }, {}], 1600);
        if (!calm() && !r.settled) {
          // Follow the scale down with both paws, then lean in to check it.
          const paw = actor(box, "work", 23, 63, 42);
          paw.style.opacity = "0";
          const reach = x - (s.drawn === "baby" ? 11 : 16) + "%";
          motion(paw, [{ opacity: 1 }, { opacity: 1, left: reach, top: "61%", offset: .44 },
            { opacity: 1, left: reach, top: "77%", rotate: "12deg", offset: .69 },
            { opacity: 1, left: reach, top: "68%", rotate: "6deg", offset: .82 },
            { opacity: 1, left: "24%", offset: .99 }, { opacity: 0 }], 1190);
        }
      }
      const heart = token(box, BASE + "/ui/stat_heart_full.png", bird ? 25 : 11, 48, 9);
      motion(heart, [{ opacity: 0 }, { top: "58%", opacity: 0, offset: .7 }, { top: "46%", opacity: 1 }, {}], 1750);
    }
    function finishBoard(box, r) {
      const art = part(box, "finish-art");
      if (wild) scene.board(art, r, E.route(state.view?.preference));
      else finish(art, r);
      // Toss stays on the full LCD. The result scene can make room for
      // the heading without changing the target or the in-flight toy.
      const [x, y] = id === "bananaslug" ? [17, 81] : WorldScenes.kits[id] ? [84, 40] : [86, 39];
      token(box, maple, x, y, 16).classList.add("front");
      dock(box, 4, x, y, "single");
    }
    function board(box) {
      const r = state.round;
      const panel = box.parentElement;
      panel.classList.add("together-game");
      panel.dataset.world = PlayCatalog.worldOf[id];
      panel.dataset.beat = r.phase === "done" ? finishBeat() : r.miss ? "retry" : r.phase;
      panel.dataset.finish = r.phase === "done" ? (id === "bananaslug" ? "low-toy" : "side-toy") : "";
      box.classList.remove("field-play");
      part(box, "mat");
      if (r.phase === "choose") choice(box);
      else if (r.phase === "done") finishBoard(box, r);
      else if (wild && r.phase !== "toss") {
        scene.board(box, r, E.route(state.view?.preference));
        if (id === "fox" && r.lead === 0 && r.phase === "hide") leadTap(box, 0, 50, 60, "slim"); // the ferret hides too, after its choice
      } else if (r.phase === "toss") flight(box);
      else if (r.phase === "feather") {
        const pet = actor(box, "work", 38, 60, 57);
        motion(pet, [{ top: "54%" }, { top: "63%" }, {}], 650);
        token(box, feather, 79, 58, 26, 18);
        dock(box, 4, 79, 58, "pick");
      } else if (bird) nest(box, r);
      else pantry(box, r);
    }

    return Object.assign(state, {ready, available, clear, rest, finishCare, icons, layer, kit, prop,
      care: key => {
        if (scene) scene.care(key);
        else if (key === "feed") {
          const [x,y] = poses.contact;
          picture(layer, prop(kit.meal), 50+(x-.5)*46.5, 65+(y-.5)*62+5, 14);
        } else picture(layer, prop(kit.wash),75,79,22);
      },
      calmCare(key) {
        show(key);
        state.care(key);
        later(600, () => finishCare(key));
      },
      dispose() { session?.close(); clear(); layer.remove(); },
    });
  }
  return Object.freeze({create});
})();
