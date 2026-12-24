// The card bench's page side: a fake `hass` for the real hatch-pet-card.js.
// scripts/bench.js calls window.bench.mount(shot) once per shot; nothing here
// talks to a server beyond static files. Looks only: no server logic.

(() => {
  const BASE = "/virtual_pet/frontend";
  let WORLDS = null; // the one object the card's cache holds; reset per shot
  let HAVE = new Set(); // species with a species.json, as the server's catalog.roster keeps
  let SPECIES_NAME = {}; // id -> its species.json name, for the lay sheet's egg_roster
  const rosterOf = (world) => world.roster.filter((sp) => HAVE.has(sp));

  // The card reads worlds.json through fetch and keeps the parsed object, so
  // serve it from here: a shot can then override one world's shell.
  const realFetch = window.fetch.bind(window);
  window.fetch = (url, ...rest) => {
    if (String(url).includes("/worlds.json") && WORLDS) {
      return Promise.resolve({ ok: true, json: async () => WORLDS });
    }
    return realFetch(url, ...rest);
  };

  const mulberry32 = (a) => () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const NAMES = ["Pip", "Mochi", "Bean", "Juniper", "Waffle", "Comet", "Nori", "Sprout"];
  // A dig shot's start with no `digReplies`: round 2, 2 banked, 2 in the basket.
  const DIG_REPLY = { result: "ok", game: "dig", round: 1, rounds: 5, wins: 2, basket: 2, leaves: 6, win_at: 5, done: false };

  // The virtual_pet/collection reply for the lead pet's world. `collection`: true, a
  // part-met page (two visitors; three plain finds and one with a `when`; gifts: one met,
  // one the house never found, the gift-only one); "empty"; or an object
  // {visitors, finds, gifts} given as is (`finds` a list of ids or an {id: day} map).
  function collectionOf(spec, worlds, world) {
    const w = worlds[world] || {};
    const day = "2026-10-30";
    if (spec && typeof spec === "object") {
      const finds = Array.isArray(spec.finds) ? Object.fromEntries(spec.finds.map((id) => [id, day])) : (spec.finds || {});
      return { world, visitors: [...(spec.visitors || [])], finds, gifts: [...(spec.gifts || [])] };
    }
    if (spec === "empty") return { world, visitors: [], finds: {}, gifts: [] };
    const fs = w.finds || [];
    const plain = fs.filter((f) => !f.gift_only && !f.when?.length);
    const timed = fs.filter((f) => !f.gift_only && f.when?.length);
    const gift = fs.find((f) => f.gift_only);
    const v = w.visitors || [];
    return {
      world,
      visitors: [v[0], v[2]].filter(Boolean).map((x) => x.id),
      finds: Object.fromEntries([plain[0], plain[1], plain[2], timed[0]].filter(Boolean).map((f) => [f.id, day])),
      gifts: [plain[0], plain[4], gift].filter(Boolean).map((f) => f.id),
    };
  }

  function buildHass(shot, worlds) {
    const now = new Date(shot.time);
    const base0World = worlds[shot.pets[0]?.world] ? shot.pets[0].world : Object.keys(worlds)[0];
    const iso = (min) => new Date(now.getTime() + min * 60000).toISOString();
    const states = {};
    const entities = {};
    const devices = {};
    states["sun.sun"] = { state: shot.scene === "night" ? "below_horizon" : "above_horizon", attributes: {}, last_updated: iso(-60) };
    (shot.empty ? [] : shot.pets).forEach((pet, i) => { // `empty`: no pets at all (first run)
      const device = `bench_dev_${i}`;
      const base = `bench_${i}`;
      const world = worlds[pet.world] ? pet.world : Object.keys(worlds)[0];
      devices[device] = { id: device, name: pet.name || NAMES[i % NAMES.length], name_by_user: null, config_entries: [`bench_entry_${i}`] };
      const put = (domain, key, state, attributes = {}) => {
        const id = `${domain}.${base}_${key}`;
        entities[id] = { entity_id: id, platform: "virtual_pet", translation_key: key, device_id: device };
        states[id] = { entity_id: id, state, attributes, last_updated: iso(-30 - i) };
      };
      const stage = pet.stage || "adult";
      const attrs = { world, roster: rosterOf(worlds[world]), species: pet.species, age_days: pet.age_days ?? 12 };
      if (stage === "egg") attrs.hatches_at = iso(pet.hatch_minutes ?? 600);
      if (pet.personality) attrs.personality = pet.personality; // a teen or adult's type (P2a/P2b)
      if (pet.character) attrs.character = pet.character; // its own character (model.character_for): quirk, style, voice
      if (pet.keepsake) attrs.keepsake = pet.keepsake; // the find it treasures (model.keepsake), for a caught look
      if (pet.hatched_on) attrs.hatched_on = pet.hatched_on;
      if (pet.upbringing) attrs.upbringing = pet.upbringing;
      // Today's wish and dream (`{kind, granted}`, `{kind}`) and traits, for a `look` shot.
      for (const key of ["wish", "dream", "traits", "trait_levels", "raised", "generation", "next_egg", "next_world"]) {
        if (pet[key]) attrs[key] = pet[key];
      }
      // The lay sheet (settings S2): `lay: true` (or `{next_world, outside}`) makes this pet ask to
      // lay: egg_roster for the egg's world, the next-egg select and the lay_egg request.
      // `raised` (ids, default the first three of the world's) sets the offer.
      if (attrs.raised === "world") attrs.raised = rosterOf(worlds[world]).slice(0, 3); // a few of its own world's
      if (pet.lay) {
        const lay = pet.lay === true ? {} : pet.lay;
        const eggWorld = worlds[lay.egg_world || world];
        attrs.egg_roster = rosterOf(eggWorld).map((id) => ({ id, name: SPECIES_NAME[id] || id }));
        if (!attrs.raised) attrs.raised = rosterOf(worlds[world]).slice(0, 3);
      }
      if (shot.journal && i === 0) {
        // The journal's data: every creature of the world raised, the two pets before
        // this one, a trait or two and a memory. `journal: {..}` overrides any of it.
        const roster = rosterOf(worlds[world]);
        const past = (k) => ({ generation: k + 1, name: ["Pip", "Mochi"][k], species: roster[(k + 1) % roster.length],
          age_days: 31 + k * 9, upbringing: ["playful", "caring"][k], personality: ["bold", "gentle"][k], games: { left_right: 3 + k },
          traits: ["sunny"], trait_levels: { sunny: 2 } });
        Object.assign(attrs, { raised: roster, generation: 3, traits: ["sunny", "cuddly"], trait_levels: { sunny: 1, cuddly: 3 },
          inherited_trait: "sunny", journal: [past(0), past(1)], memories: [{ kind: "first_frost", at: Math.floor(now.getTime() / 1000) - 5 * 86400 }],
          ...(typeof shot.journal === "object" ? shot.journal : {}) });
      }
      // The shell the server would send (the lead pet): its pick, the finishes it may
      // wear and the locked ones with their stage. Left out, the card hides the row.
      if (i === 0 && shot.senses !== undefined) attrs.senses = shot.senses; // top10 2b: the kinds the house shows it
      // S7: the pet's bedtime target (the options' defaults unless the shot says; `false`: an older server).
      if (i === 0 && shot.sleepTimes !== false) attrs.sleep_times = shot.sleepTimes || { bedtime: "23:00", wake: "07:00" };
      if (i === 0 && shot.social !== undefined) attrs.social_level = shot.social; // top10 §6: the social meter, 0-10
      if (i === 0 && shot.shellOptions !== undefined) {
        Object.assign(attrs, { shell_finish: shot.shellFinish ?? null, shell_finish_options: shot.shellOptions,
          shell_locked: shot.shellLocked || {} });
      }
      // Ship 3b: `hopDay: "solved" | "tidy"` is the sensor's hop_day for today (the Hop row's state); left out, none.
      if (i === 0 && shot.hopDay) {
        attrs.hop_day = { day: hopToday(undefined, now), stage, done: true, tidy: shot.hopDay === "tidy" };
      }
      put("sensor", "life_stage", stage, attrs);
      const mood = pet.mood || "content";
      // The mood's own need shows as a flag (the button it wants lights up).
      const flags = [...new Set([...(["hungry", "bored", "dirty", "sick", "sleepy"].includes(mood) ? [mood] : []), ...(pet.flags || [])])];
      if (shot.scene === "rain" && !flags.includes("rainy")) flags.push("rainy");
      if (pet.resting && !flags.includes("resting")) flags.push("resting"); // R1: the mood's flag
      const moodAttrs = { flags, ...(pet.lay ? { requests: ["lay_egg"] } : {}), ...(pet.reason ? { reason: pet.reason, reason_key: pet.reason_key } : {}) };
      // Sitter visits S2: `sitter: "day" | "night"` is a visit in progress on the lead pet (`night` also draws
      // the night scene unless the shot names one). The sensors say what the server says: with privacy off
      // the mood is "away" (the asleep sensor is real); with `privacy: "on"` the mood is "asleep" and the
      // asleep sensor "on" (the mask). The channel's `house.sitter` view is the real mood either way
      // (set below with the house; `noChannel: true` leaves it out, the card's degraded fallback).
      const visit = i === 0 && !!shot.sitter;
      if (visit) {
        const reason = pet.reason || (mood === "hungry" ? "I'm hungry" : "I'm fine");
        const reasonKey = pet.reason_key || (mood === "hungry" ? "hungry" : "content");
        shot.sitterView = { mood, key: mood, reason, reason_key: reasonKey, flags: ["away", ...flags], asleep: mood === "asleep",
          lights_out: false, last: null };
        if (shot.privacy === "on") {
          put("sensor", "mood", "asleep", { ...moodAttrs, flags: ["asleep"], reason: "zzz", reason_key: "asleep" });
        } else {
          put("sensor", "mood", "away", { ...moodAttrs, flags: ["away", ...flags], reason: "the sitter's here", reason_key: "away" });
        }
      } else put("sensor", "mood", mood, moodAttrs);
      // `moments`: [{type, ago (minutes), ...}], the public moments the away note reads; an `at`
      // (ISO) instead of `ago` holds still across a rehass (the fresh probe's kept page).
      const moments = (pet.moments || []).map(({ ago = 30, ...m }) => ({ ...m, at: m.at || iso(-ago) }));
      put("sensor", "last_care", iso(-45), { log: pet.log || [], ...(pet.moments ? { moments } : {}) });
      put("sensor", "energy", String(pet.energy ?? 80));
      if (pet.happiness !== undefined) put("sensor", "happiness", String(pet.happiness));
      if (pet.weight !== undefined) put("sensor", "weight", String(pet.weight));
      if (pet.hunger !== undefined) {
        put("sensor", "hunger", String(pet.hunger), typeof pet.full === "boolean" ? { full: pet.full } : {});
      }
      put("sensor", "poop", String(pet.poop ?? (mood === "dirty" ? 2 : 0)));
      put("sensor", "care_misses", "0");
      put("binary_sensor", "calling", pet.calling || mood === "calling" ? "on" : "off");
      put("binary_sensor", "asleep", mood === "asleep" || (visit && shot.privacy === "on") ? "on" : "off");
      for (const key of ["feed", "snack", "play", "clean", "medicine", "scold", "praise", ...(pet.lay ? ["lay_egg"] : [])]) put("button", key, "unknown");
      if (pet.lay) { // the select: "Surprise me" then the names, its state the pick
        const names = attrs.egg_roster.map((r) => r.name);
        put("select", "next_egg", attrs.next_egg || "Surprise me", { options: ["Surprise me", ...names] });
      }
      put("switch", "lights_out", shot.scene === "dim" ? "on" : "off");
      // R1: `pet.resting` (true/false) adds the resting switch; left out, an older server's none.
      if (pet.resting !== undefined) put("switch", "resting", pet.resting ? "on" : "off");
    });
    const noop = () => Promise.resolve(() => {});
    return {
      states, entities, devices,
      user: { id: "bench-user", name: "Sam Bench", is_admin: shot.admin !== false },
      locale: { language: "en", ...(shot.timeFormat ? { time_format: shot.timeFormat } : {}) }, language: "en",
      themes: shot.haDark === undefined ? {} : { darkMode: !!shot.haDark }, selectedTheme: null,
      // The card asks once for a server clock reading; none arrives here.
      connection: { subscribeEvents: noop, subscribeMessage: noop },
      // `digReplies`: play_game answers, in order, for a `game: "dig"` shot (the server's dig is random).
      // `hopReply`: the `hop` service's `board` answer (a canned reply from hop.py, see hopBoard).
      callService: async (domain, service, data) => ({ response: service === "visit" ? (shot.visit || { counted: true })
        : service === "hop" && data?.action === "settle" ? (shot.settleReply ||
          { result: "ok", won: true, tidy: false, paid: true, found: false, already: false })
        : service === "hop" ? (shot.hopReply || {})
        : service === "play_game" && shot.digReplies?.length ? shot.digReplies.shift() : {} }),
      callWS: async (msg) => {
        if (msg.type === "virtual_pet/photos") return { photos: [] };
        // The "things you told me" page (memory M3a): `memory` is memory_get's answer (the
        // shared fixture's shape) or "error"; memory_forget answers one gone.
        if (msg.type === "virtual_pet/memory_get") {
          if (!shot.memory || shot.memory === "error") throw { code: "not_asked" };
          return JSON.parse(JSON.stringify(shot.memory));
        }
        if (msg.type === "virtual_pet/memory_forget") return { forgot: 1 };
        // A new shell (plan world-pick): `shellWorlds` is shell_worlds' answer (default: every
        // world of the bench, the pet's own used); add_shell answers `addShell` (an error code) or a name.
        if (msg.type === "virtual_pet/shell_worlds") {
          if (shot.shellWorlds === "error") throw { code: "unknown_command" };
          return { worlds: shot.shellWorlds || Object.entries(worlds).map(([id, w]) => ({
            id, name: w.name || id, used: id === base0World, creatures: (w.roster || []).slice(0, 5).map((c) => c.replace(/^\w/, (x) => x.toUpperCase())) })) };
        }
        if (msg.type === "virtual_pet/add_shell") {
          if (shot.addShell) throw { code: shot.addShell };
          return { name: "Biscuit", pet: "bench-new" };
        }
        // The name sheet (settings S3): `rename` is an error code the server would answer with.
        if (msg.type === "virtual_pet/rename") {
          if (shot.rename) throw { code: shot.rename };
          return { name: msg.name };
        }
        // The finds page (visitors v2 §4): `collection` ({visitors, finds, gifts?}, see
        // collectionOf); its gifts only to an unshared screen, as the server sends them.
        if (msg.type === "virtual_pet/collection") {
          if (shot.collection === "error") throw { code: "unknown_command" };
          const page = collectionOf(shot.collection, worlds, base0World);
          if (msg.shared) delete page.gifts;
          return page;
        }
        // A gift's take (`gift` shot field) answers as the server would for its own person.
        if (msg.type === "virtual_pet/collect" && msg.gift === true && msg.shared === false) return { gift: shot.gift || null };
        return {};
      },
      callApi: async () => ({}),
    };
  }

  // The basket's reveal through the card's own _revealStart and _revealFind, timers
  // stopped: `{finds: [{id, world?, new?, from?}], at}` (or one find as the object), shown
  // up to the find at `at` (default the last), its line in the bubble and its pop and
  // sparkle paused just in. world defaults to the pet's. Under motion "reduce" the
  // find is still, as the card shows it.
  async function revealShot(card, s, rv) {
    const finds = (rv.finds || [rv]).map((f) => ({ world: s.worldKey, new: false, ...f }));
    for (const f of finds) if (!findOf(card._worlds, f.world, f.id)) throw new Error(`no find ${f.world}/${f.id}`);
    Object.assign(s, { sayUntil: 0, queue: [] }); // the greeting's line gives way
    const R = card._revealStart(s, finds);
    card._stop(s, { group: "reveal" }); // the beat is frozen: the ledger entries go, the card does not move on
    const last = Math.min(rv.at ?? finds.length - 1, finds.length - 1);
    for (let i = 0; i <= last; i++) card._revealFind(s, R, finds[i], calm());
    await settled(card);
    for (const el of R.el.querySelectorAll(".rf, .burst")) {
      for (const a of el.getAnimations()) {
        a.pause();
        a.currentTime = el.classList.contains("burst") ? 120 : 300;
      }
    }
  }

  // A gift waiting for the viewer (`gift: {id, world}`, visitors v2 §5) at the card's own
  // first look: mine.gift set, the look forced (its other lines dropped, so the gift's is
  // the one said), the take answered by the fake callWS, the line said and the pop paused
  // just in. An asleep, away or egg pet's first look doesn't run: nothing is taken or said.
  async function giftShot(card, s, gift, open = false) {
    s.mine = { bond: { level: 6, nickname: null }, ...(s.mine || {}), gift };
    Object.assign(s, { subscribed: true, lookedFirst: false, queue: [], sayUntil: 0 });
    card._firstLook(s);
    s.queue = (s.queue || []).filter((q) => q.type === "gift");
    for (let n = 0; s.gifting && n < 200; n++) await new Promise((r) => setTimeout(r, 5));
    card._sayQueued(s);
    if (open) { // `giftOpen` (plan 8.3): the present's second line, the box opened to the find
      s.sayUntil = 0;
      card._sayQueued(s);
    }
    if (s.giftPop) card._director.stop(s, { key: "gift.pop" }); // held for the shot
    window.bench.info = { lookedFirst: !!s.lookedFirst, said: s.sayEntry?.type === "gift" ? s.sayEntry.text : null,
      pop: s.giftPop ? s.giftPop.el.querySelector(".rf").dataset.find : null };
    await settled(card);
    for (const el of s.screen.querySelectorAll(".reveal.gift .rf")) {
      for (const a of el.getAnimations()) {
        a.pause();
        a.currentTime = 300;
      }
    }
  }

  // `deviceFx`: see the call in mount. Everything goes through the card's methods (_dirSync, _channel,
  // _dirView), the clock is read (noteServerTime) as a snapshot's `now` would.
  function deviceFxShot(card, s, shot) {
    const fx = shot.deviceFx;
    const key = fx.key || "rain"; // the weather key the onset and the echo are about (device-alive 4B)
    noteServerTime(new Date(shot.time).toISOString());
    // `fx.kinds` names the wire kinds when they are not `<key>_started`/`_stopped` (device-alive 4D: lights_on/lights_off).
    const kindOf = (kind) => (fx.kinds ? fx.kinds[kind === "start" ? 0 : 1] : `${key}_${kind === "start" ? "started" : "stopped"}`);
    const entry = (kind, agoMs, n) => ({ id: `bench-${n}`, kind: kindOf(kind), scope: "house",
      occurred_at: new Date(Date.parse(shot.time) - agoMs).toISOString(), expires_at: new Date(Date.parse(shot.time) - agoMs + 90000).toISOString() });
    s.subscribed = true;
    s.house = { ...(s.house || {}) };
    // `current` is the house's device_fx.current as the server sends it ({snow: true, wind: false}); `rain` is the
    // 3B shorthand. Neither: no device_fx at all (nothing to paint, the moon aside).
    const current = { ...(fx.rain !== undefined ? { rain: fx.rain } : {}), ...(fx.current || {}) };
    if (Object.keys(current).length) s.house.device_fx = { version: 1, current };
    card._dirSync(s);
    if (fx.echo) {
      s.dirViewed = false;
      s.dirRecent = [entry(fx.echo, 20000, 1)];
      card._dirView(s);
    } else {
      s.dirViewed = true;
      if (fx.onset) card._channel(s, { fx: entry(fx.onset, 0, 2) });
    }
    // the glass, and the rim too (lights and the fireplace paint and cue on the rim, 4D)
    for (const a of [...s.glass.getAnimations({ subtree: true }), ...s.rim.getAnimations({ subtree: true })]) {
      if (typeof CSSTransition !== "undefined" && a instanceof CSSTransition) a.finish();
      else { a.pause(); a.currentTime = fx.at ?? 600; }
    }
    window.bench.info = { glass: s.glass.className, rim: s.rim.className, effect: s.dirEffect || 0, canRender: card._director.inspect(s)?.tracks || null };
  }

  // `glassMark` (device-alive slice 6): {kind: "paw"|"smudge"|"edge", spot: "bl"|"br"|"ml"|"mr", at}. The rare glass mark through
  // the card's own gate (_rareGlass, due, the pick fixed to the kind): the first spot clear of the pet, or with a `spot` that spot. Its `dir-mark-life` is paused `at` ms in (default 2000), so a frame is the same
  // every run.
  function glassMarkShot(card, s, shot) {
    const g = shot.glassMark;
    const want = `dir-mark-${g.kind}`;
    // The card's module keeps HATCH_DEVICE_FX out of reach: a spot is forced by answering the gate's own question for it.
    const realClear = card._markClear;
    if (g.spot) card._markClear = function (sl, k, c) { realClear.call(this, sl, k, c); return c === `dir-mark-${g.spot}`; };
    s.glassSeen = true;
    s.glassViewed = 3600000;
    card._rareGlass(s, Date.now(), (l) => l.find((k) => k === want) || l[0]);
    card._markClear = realClear;
    for (const a of s.mark.getAnimations()) {
      a.pause();
      a.currentTime = g.at ?? 2000;
    }
    const r = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
    window.bench.info = { mark: s.mark.className, drawn: !!s.markUntil, box: r(s.mark), pet: r(s.pet), screen: r(s.screen), canRender: card._director.inspect(s)?.tracks || null };
  }

  // `rimCue` (device-alive 3C): {action, at}. The card's own `_rimCue` for the toy's data-action (feed, play,
  // clean, lights; medicine and the rest have none), the rim's animations paused `at` ms in (default 500), so a
  // frame is the same every run. After a `care` scene is seeked, a running scene wins (no cue).
  function rimShot(card, s, shot) {
    const cue = shot.rimCue;
    s.subscribed = true;
    card._rimCue(s, cue.action);
    for (const a of s.rim.getAnimations({ subtree: true })) {
      if (typeof CSSTransition !== "undefined" && a instanceof CSSTransition) a.finish();
      else { a.pause(); a.currentTime = cue.at ?? 500; }
    }
    (window.bench.info ||= {}).rim = { classes: s.rim.className, effect: s.dirEffect || 0, scene: s.scene?.kind || null,
      busy: card._director.busyOwners(s) };
  }

  // `momentCue` (device-alive 4D): {moment, variant, at}. The card's own `_momentCue` (what the doorbell, the appliance,
  // the vacuum and the heating's wash call from their moment's callback), the rim layer's animations paused `at` ms in
  // (default 500). Use `clip: "device"`. The switch comes from `lcd`, reduced motion from `motion`.
  function momentShot(card, s, shot) {
    const cue = shot.momentCue;
    s.subscribed = true;
    s.dirViewed = true;
    card._momentCue(s, cue.moment, cue.variant);
    for (const a of s.rim.getAnimations({ subtree: true })) {
      if (typeof CSSTransition !== "undefined" && a instanceof CSSTransition) a.finish();
      else { a.pause(); a.currentTime = cue.at ?? 500; }
    }
    (window.bench.info ||= {}).rim = { classes: s.rim.className, effect: s.dirEffect || 0, busy: card._director.busyOwners(s) };
  }

  // `look`: a look played over time by the card's own tick (the driver moves the pinned
  // clock and calls bench.step): {at: seconds in, resumed: a tab back after 3 h hidden
  // (fresh-moment 1), seenAgo: hours since this device last looked (the away note)}.
  // The first look, greeting, idle and flair run; the channel counts as heard. `carry: true`
  // (scripts/fresh-probe.js) keeps this browser's greet keys, as one device would.
  let petBase = new Set(); // the pet's classes at rest (a look's start): a class beyond these is a move
  function lookStart(card, s, look) {
    if (!look.carry) for (const k of Object.keys(localStorage)) if (/^hatch-greet-/.test(k)) localStorage.removeItem(k);
    petBase = new Set(s.pet.classList);
    mark();
    if (look.seenAgo !== undefined) {
      localStorage.setItem(`hatch-seen-${s.ids.device}`, JSON.stringify({ seen: Date.now() - look.seenAgo * 3600e3, said: Date.now() }));
    }
    Object.assign(s, { subscribed: true, queue: [], sayUntil: 0, nextIdle: 0, nextFlair: 0, voicedAt: 0, visitedAt: Date.now() });
    Object.assign(s, { seenBefore: undefined, caughtTried: false }); // caught in the act reads seenAgo
    // `timers: true`: the card's timers run on the pinned clock (step runs each one due), and every
    // animation or transition begun in the look is seeked to its age at the shot (lookEnd), so a beat
    // after the first tick (caught in the act: the notice, the walk over) is in the shot.
    if (look.timers) {
      const clock = { queue: [], next: 1, realSet: window.setTimeout, realClear: window.clearTimeout, born: new Map(),
        before: new Set(s.screen.getAnimations({ subtree: true })) };
      window.setTimeout = (fn, ms = 0, ...args) => {
        const id = `look-${clock.next++}`;
        clock.queue.push({ id, due: Date.now() + Math.max(0, Number(ms) || 0), fn: () => fn(...args) });
        return id;
      };
      window.clearTimeout = (id) => {
        const i = clock.queue.findIndex((q) => q.id === id);
        if (i >= 0) clock.queue.splice(i, 1);
        else clock.realClear(id);
      };
      window.bench.lookClock = clock;
    }
    // `opening` (daily-variety 2): the slot's opening pinned to this id, when it applies (else none).
    if (look.opening) card._openingPick = (_s, _slot, options) => (options.includes(look.opening) ? look.opening : null);
    if (look.resumed) {
      Object.assign(s, { lookedFirst: true, greeted: true }); // this page looked before it was hidden
      card._hiddenAt = Date.now() - 3 * 3600e3 - 1000;
      card._onHidden(); // visible again
      card.hass = { ...card._hass, states: { ...card._hass.states } }; // fresh states
    } else {
      Object.assign(s, { lookedFirst: false, greeted: false });
    }
  }

  // One step of a `look`: a tick, each line written whole (typing needs a running clock).
  function step() {
    const card = document.querySelector("hatch-pet-card");
    const clock = window.bench.lookClock;
    const tag = () => {
      if (!clock) return;
      const cur = card._slides[card._index];
      for (const a of cur.screen.getAnimations({ subtree: true })) {
        if (!clock.before.has(a) && !clock.born.has(a)) clock.born.set(a, Date.now());
      }
    };
    for (; clock;) { // the timers due by now, in order (look.timers)
      clock.queue.sort((a, b) => a.due - b.due);
      if (!clock.queue.length || clock.queue[0].due > Date.now()) break;
      clock.queue.shift().fn();
      tag();
    }
    if (probeClock.on) runDue();
    card._tick();
    tag();
    card._slides.forEach((x) => card._stopTyping(x));
    // What the bubble said and the moves made, in order (written beside the shot).
    const s = card._slides[card._index];
    const info = window.bench.info ||= { said: [], moves: [] };
    info.said ||= []; // a shot's own info (deviceFx's glass) under a look
    info.moves ||= [];
    const text = s.bubble.textContent;
    if (text && s.sayUntil > Date.now() && info.said.at(-1) !== text) info.said.push(text);
    const move = s.screen.querySelector(".flair") ? "flair" : s.poseUntil > Date.now() ? "pose" : s.movingUntil > Date.now() ? "move" : null;
    if (move && info.moves.at(-1)?.[0] !== move) info.moves.push([move, Date.now()]);
    if (move === "flair" && !info.flairAt) info.flairAt = Date.now();
    observe(card, s, info);
  }

  // The fresh probe's finer log (scripts/fresh-probe.js), beside `said` and `moves`: `rest`, the
  // resting line the tick writes with no hold; `acts`, each move by name (a flair, the pose's sprite,
  // a class on the pet beyond its resting ones, a speck); `surfaces`, the passive things on show (a
  // visitor, the season's visitor, the basket, a link, a glass mark, the glass's dir-* cue, the little project by stage).
  function observe(card, s, info) {
    const now = Date.now();
    const text = s.bubble.textContent;
    if (text && !(s.sayUntil > now) && !info.said.includes(text) && (info.rest ||= []).at(-1) !== text) info.rest.push(text);
    const parts = [];
    const flair = s.screen.querySelector(".flair");
    if (flair) parts.push(flair.classList.contains("costume") ? "costume" : "flair");
    if (s.poseUntil > now) parts.push(`pose:${(s.pet.getAttribute("src") || "").split("/").pop().replace(/(_\d)?\.png.*$/, "")}`);
    for (const c of s.pet.classList) if (!petBase.has(c)) parts.push(c);
    if (s.screen.querySelector(".speck")) parts.push("speck");
    if (s.screen.dataset.habitatAct) parts.push(`habitat:${s.screen.dataset.habitatAct}`); // a furnishing in use
    const act = parts.join("+");
    if (s.opened?.at >= (info.t0 ?? 0) && !info.opening) info.opening = s.opened.id; // this look's slot opening (daily-variety 2)
    if (act && (info.acts ||= []).at(-1)?.[0] !== act) info.acts.push([act, now]);
    const glass = s.screen.closest(".slide")?.querySelector(".hw.glass");
    const on = [
      s.visitor && `visitor:${s.visitor.v?.id || "?"}`,
      s.seasonVisit && "season-visitor",
      card._basketShows?.(s) && "basket",
      (s.linking || card._link) && "link",
      s.markUntil > now && "glass-mark",
      s.projectOn && s.project && getComputedStyle(s.project).opacity !== "0" && `project:${s.projectOn.stage}`, // the little project (7a)
      ...[...(glass?.classList || [])].filter((c) => c.startsWith("dir-")).map((c) => `glass:${c}`),
    ].filter(Boolean);
    for (const x of on) if (!(info.surfaces ||= []).includes(x)) info.surfaces.push(x);
  }

  // The fresh probe's timers on the pinned clock (`virtual(true)`, after mount, for the page's life): the page's
  // setTimeout and setInterval queue on Date.now and run at the next step() past their time, so a
  // class taken off, a visitor's beat or a ledger entry lands inside the look it belongs to, not on
  // the wall clock after it. An interval more than 10 s behind (a gap between looks) runs once and
  // starts again from now. Off by default: every other shot runs on real timers.
  const probeClock = { on: false, queue: [], next: 1 };
  function virtual(on) {
    const c = probeClock;
    if (on && !c.on) {
      Object.assign(c, { realClear: window.clearTimeout, realStop: window.clearInterval });
      const add = (fn, ms, args, every) => {
        const id = `probe-${c.next++}`;
        c.queue.push({ id, seq: c.next, due: Date.now() + Math.max(0, Number(ms) || 0), every, fn: () => fn(...args) });
        return id;
      };
      window.setTimeout = (fn, ms = 0, ...args) => add(fn, ms, args, 0);
      window.setInterval = (fn, ms = 0, ...args) => add(fn, Math.max(10, Number(ms) || 0), args, Math.max(10, Number(ms) || 0));
      const drop = (real) => (id) => {
        const i = c.queue.findIndex((q) => q.id === id);
        if (i >= 0) c.queue.splice(i, 1);
        else real(id);
      };
      window.clearTimeout = drop(c.realClear);
      window.clearInterval = drop(c.realStop);
    }
    c.on = c.on || !!on; // once on, for the page's life (the probe reloads or closes the page)
  }
  function runDue() {
    const c = probeClock;
    const now = Date.now();
    for (let n = 0; n < 5000; n++) {
      c.queue.sort((a, b) => a.due - b.due || a.seq - b.seq);
      const q = c.queue[0];
      if (!q || q.due > now) return;
      if (q.every) {
        q.due += q.every;
        if (now - q.due > 10000) q.due = now + q.every;
      } else c.queue.shift();
      q.fn();
    }
  }

  // A fresh log for the next watched look on a kept page (the fresh probe's resumed and tablet runs).
  function mark() {
    window.bench.info = { said: [], moves: [], rest: [], acts: [], surfaces: [], t0: Date.now() };
  }

  // New states on the mounted card (a later day's wish, dream, moments or mood), as HA pushes them.
  function rehass(shot) {
    const card = document.querySelector("hatch-pet-card");
    card.hass = buildHass(shot, WORLDS);
  }

  // The tab hidden or shown: document.hidden as the browser would say it, and its visibilitychange.
  let hiddenNow = false;
  function hide(flag) {
    if (!hide.patched) {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hiddenNow });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (hiddenNow ? "hidden" : "visible") });
      hide.patched = true;
    }
    hiddenNow = !!flag;
    document.dispatchEvent(new Event("visibilitychange"));
  }

  // The end of a `look`: a flair's CSS runs on the real clock, so it is seeked to the
  // pinned clock's time since it began, and held.
  function lookEnd() {
    const card = document.querySelector("hatch-pet-card");
    const s = card._slides[card._index];
    const info = window.bench.info || {};
    const clock = window.bench.lookClock;
    if (clock) { // look.timers: each move begun in the look at its age now; the real timers back
      for (const [a, born] of clock.born) {
        a.pause();
        a.currentTime = Math.max(0, Date.now() - born);
      }
      window.setTimeout = clock.realSet;
      window.clearTimeout = clock.realClear;
      window.bench.lookClock = null;
    } else {
      // The pet's transitions (a look's flip, a wander's slide) to their end: the pinned clock ran the look in
      // a moment of wall time, so the shot would catch them mid-turn.
      for (const a of s.pet.getAnimations()) if (typeof CSSTransition !== "undefined" && a instanceof CSSTransition) a.finish();
    }
    for (const el of s.screen.querySelectorAll(".flair, .flair *")) {
      for (const a of el.getAnimations()) {
        a.pause();
        a.currentTime = Date.now() - (info.flairAt || Date.now());
      }
    }
  }

  // Care B2 (the snack catch sheet): the snack's centre and the pet's opaque box on screen, for the pass rule.
  async function snackBox(cur, sc) {
    const img = cur.pet;
    await img.decode().catch(() => {}); // the beat's frame may have just been set
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    const r = img.getBoundingClientRect();
    const flipped = img.classList.contains("look");
    const sx = r.width / c.width;
    const sy = r.height / c.height;
    const left = flipped ? r.left + (c.width - 1 - x1) * sx : r.left + x0 * sx;
    const right = flipped ? r.left + (c.width - x0) * sx : r.left + (x1 + 1) * sx;
    const s = sc.snack.getBoundingClientRect();
    return { cx: s.left + s.width / 2, cy: s.top + s.height / 2, box: [left, r.top + y0 * sy, right, r.top + (y1 + 1) * sy], head: cur.species?.head?.[cur.drawn] || null };
  }

  // D: what a lights shot shows, for its pass rules (bench.js lightsPass): the pet's frame and the drape
  // by name, the dim, and the pet's and the drape's boxes (a settle or a pat moves both).
  // The alpha box of an image as drawn, in page px: its drawn pixels, found on a canvas at the sprite's
  // own size, mapped through the element's box (care reactions D: a pixel check on the drape's place).
  function drawnBox(img) {
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return null;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const a = g.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (a[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return null;
    const r = img.getBoundingClientRect();
    return [r.left + (x0 / w) * r.width, r.top + (y0 / h) * r.height, r.left + ((x1 + 1) / w) * r.width, r.top + ((y1 + 1) / h) * r.height];
  }
  function lightsInfo(cur) {
    const name = (img) => (img.getAttribute("src") || "").replace(/^.*\/(sprites\/[^?]*|ui\/[^?]*)\?.*$/, "$1");
    const box = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
    return {
      scene: !!cur.scene, pet: name(cur.pet), drape: cur.drape.hidden ? null : name(cur.drapeImg), dim: cur.screen.classList.contains("dim"),
      said: cur.bubble.textContent, petBox: box(cur.pet), drapeBox: cur.drape.hidden ? null : box(cur.drape),
      petDrawn: drawnBox(cur.pet), drapeDrawn: cur.drape.hidden ? null : drawnBox(cur.drapeImg),
      drapeAnim: [...cur.drape.getAnimations()].length, drapeInline: cur.drape.style.cssText,
    };
  }

  // A care scene seeked on the bench's own clock, so a shot is the same every run (plan
  // care-reactions 4.1). The card's rAF loop is stopped (it would end the scene on real time),
  // and the scene is played from 0 to `careAt` in 10 ms steps with the page's timers on a
  // virtual clock: a beat's setTimeout (a class taken off, a prop's leave) runs at its scene
  // time or not at all, and a CSS animation a beat starts is paused at `careAt` minus the
  // step it began on. Timers still pending at `careAt` are dropped.
  // The scene's own prop is decoded first: the card measures it at the tap, and an image
  // still loading has no width (a first tap in a browser can differ; the bench must not).
  async function careSeek(card, cur, shot) {
    const at = shot.careAt ?? 1500;
    const own = {
      medicine: cur.species?.props?.medicine || "bird/medicine",
      feed: cur.species?.props?.feed || "bird/bowl_food",
      // B2: snack
      snack: cur.species?.props?.snack || "snack",
    }[shot.care];
    if (own) {
      const img = new Image();
      img.src = spriteSrc(cur.speciesId, own);
      await img.decode().catch(() => {});
      window.bench.warm = img; // kept, so it stays in the page's image cache
    }
    // D: a lights scene draws the drape's three frames; they are decoded first, as the prop is.
    const drape = shot.care === "lights" ? drapeOf(cur.speciesId, cur.drawn) : null;
    if (drape) {
      window.bench.warmDrape = await Promise.all([1, 2, 3].map(async (n) => {
        const img = new Image();
        img.src = card._drapeSrc(drape.size, n);
        await img.decode().catch(() => {});
        return img;
      }));
    }
    // D: `live`, [{at, asleep, lights?}]: the fake hass's binary_sensor.asleep (and switch.lights_out,
    // which follows it unless `lights` says) flips at that scene ms and the slide is drawn from it,
    // the card's own read of the live state (a hass update). `calledAt` (default 60, false: never) is when
    // _call came back true; the quiet exit counts from it.
    const live = [].concat(shot.live || []);
    const applyLive = (ev) => {
      const states = { ...card._hass.states };
      const stamp = new Date(Date.parse(shot.time || "2026-06-15T12:00:00Z") + 1000 + (applyLive.n = (applyLive.n || 0) + 1)).toISOString();
      for (const [key, on] of [["binary_sensor.asleep", ev.asleep], ["switch.lights_out", ev.lights ?? ev.asleep]]) {
        const id = cur.ids[key];
        states[id] = { ...states[id], state: on ? "on" : "off", last_updated: stamp };
      }
      const moodId = cur.ids["sensor.mood"]; // the server's mood is "asleep" while it sleeps
      states[moodId] = { ...states[moodId], state: ev.asleep ? "asleep" : "content", last_updated: stamp };
      card._hass = { ...card._hass, states };
      cur.drawnSig = null;
      card._renderSlide(cur);
    };
    const before = new Set(cur.screen.getAnimations({ subtree: true }));
    const born = new Map();
    const realSet = window.setTimeout;
    const realClear = window.clearTimeout;
    const queue = [];
    let now = 0;
    let next = 1;
    const tag = () => {
      for (const a of cur.screen.getAnimations({ subtree: true })) if (!before.has(a) && !born.has(a)) born.set(a, now);
    };
    window.setTimeout = (fn, ms = 0, ...args) => {
      const id = `bench-${next++}`;
      queue.push({ id, due: now + Math.max(0, Number(ms) || 0), fn: () => fn(...args) });
      return id;
    };
    window.clearTimeout = (id) => {
      const i = queue.findIndex((q) => q.id === id);
      if (i >= 0) queue.splice(i, 1);
      else realClear(id);
    };
    const runDue = (t) => {
      for (;;) {
        queue.sort((a, b) => a.due - b.due);
        if (!queue.length || queue[0].due > t) return;
        const q = queue.shift();
        now = q.due;
        q.fn();
        tag();
      }
    };
    try {
      card._sceneStart(cur, shot.care);
      const sc = cur.scene;
      if (!sc) { // calm: no scene, the state arrives; a pose the tap made lasts 700 ms, so it is over by then
        for (const ev of live.filter((e) => e.at <= at)) applyLive(ev);
        if (at >= 700) { cur.poseUntil = 0; cur.drawnSig = null; card._renderSlide(cur); }
      }
      if (sc) {
        cancelAnimationFrame(sc.raf);
        sc.paused = true;
        tag();
        // `answer`: {at, result} answers it at that scene ms, through the card's own _sceneAnswer
        // (with none, a scene with a gate holds there, then gives up 2 s on: plan 4.3).
        // A list of them is each in turn (an ok, then a full: the push-away after the gate).
        // Medicine and clean wait for the answer too (UX audit 2, V4): a shot of theirs that names none
        // gets the ordinary one, an ok at 100 ms; `answer: null` is the call that hangs.
        const quick = ["medicine", "clean"].includes(shot.care) && shot.answer === undefined ? [{ at: 100, result: "ok" }] : [];
        const answers = [].concat(shot.answer || quick);
        let spent = 0;
        let liveSpent = 0;
        let called = shot.calledAt === false;
        let renderMs = 0;
        let renders = 0;
        for (let t = 0; cur.scene === sc; t = Math.min(at, t + 10)) {
          sc.at = t; // the scene's own clock for what it reads (the live answer, the call's return)
          runDue(t);
          now = t;
          while (liveSpent < live.length && t >= live[liveSpent].at) {
            applyLive(live[liveSpent++]);
            tag();
          }
          if (!called && t >= (shot.calledAt ?? 60)) {
            called = true;
            sc.called = shot.calledAt ?? 60;
          }
          while (spent < answers.length && t >= answers[spent].at) {
            card._sceneAnswer(cur, answers[spent].result || "ok", answers[spent].at);
            spent++;
            tag();
          }
          if (cur.scene !== sc) break;
          const r0 = performance.now();
          card._sceneRender(cur, t);
          renderMs += performance.now() - r0;
          renders++;
          tag();
          if (t >= at) break;
          if (card._sceneOver(cur, t)) { // over before careAt: the shot is what the card shows after it
            card._sceneEnd(cur);
            tag();
            break;
          }
        }
        // What one frame of the scene costs here (plan 8: the first mate reads it once).
        window.bench.info = { renderMs: renders ? renderMs / renders : 0, els: sc.els.length };
        // `snackCatch` (care B2): where the snack's centre is and the pet's opaque box is, in screen px, at
        // this beat: the catch point's pass rule (bench.js snackCatchPass) is the first inside the second.
        if (shot.snackCatch && sc.snack && cur.scene === sc) window.bench.info.snack = await snackBox(cur, sc);
      }
    } finally {
      window.setTimeout = realSet;
      window.clearTimeout = realClear;
    }
    for (const [a, t] of born) {
      if (a instanceof CSSTransition) continue;
      a.pause();
      a.currentTime = Math.max(0, at - t);
    }
    // `animsEnd`: every animation the scene started runs to its end, so a compare against a plain state is
    // not about a move half way (D: the hand-over and the dim step).
    if (shot.animsEnd) for (const a of cur.screen.getAnimations({ subtree: true })) if (!(a instanceof CSSTransition)) a.finish();
    if (shot.care === "lights") (window.bench.info ||= {}).lights = lightsInfo(cur);
  }

  async function settled(card) {
    const deadline = performance.now() + 8000;
    for (;;) {
      const imgs = [...(card.shadowRoot?.querySelectorAll("img") || [])].filter((i) => i.getAttribute("src"));
      const slides = card._slides || [];
      const busy = !slides.length || slides.some((s) => !s.deferred && (!s.species || !s.world)) || imgs.some((i) => !i.complete);
      if (!busy) return;
      if (performance.now() > deadline) throw new Error("card never settled (sprites missing?)");
      await new Promise((r) => setTimeout(r, 25));
    }
  }

  // A world visitor (the card's visitorList) through the card's own _visitorStart and _visitorGreet,
  // its timers stopped and its moves paused, so a beat is the same every run:
  // {id, beat: "arrive"|"greet"|"leave", frame: 1|2, side: "left"|"right"}. The id is
  // looked up in the pet's world (default: its first visitor). Under motion "reduce"
  // the card shows the still visit (one frame, at its edge) on its own.
  async function visitorShot(card, s, vis, petAt) {
    // `guest: "<world>"` (fresh-expand E10 V-c): a visitor from that world, its home
    // world's guest line. `pair: true` (V-b): the day is a pair day, so a friend of its
    // world comes in behind from the other side.
    const home = vis.guest ? card._worlds?.[vis.guest] : s.world;
    if (vis.guest && !home) throw new Error(`no world ${vis.guest}`);
    const list = visitorList(home);
    // `pet: "<species>"` (birthday plan 7.5): a stranger pet at this pet's stage, in its party hat.
    // `rain: true` (daily-variety 7b): the snail after rain, woodland's snail in this pet's world.
    const v = vis.rain ? card._rainSnail(s) : vis.pet ? await card._partyPetArt(vis.pet, s.drawn || "adult")
      : list.find((x) => x.id === vis.id) || list[0];
    if (!v) throw new Error(`no visitor ${vis.id} in ${vis.guest || s.worldKey}`);
    // `friend` (fresh-expand E3): seen here on enough days already, so the greet is a
    // friend line (the coin pinned to the friend side).
    if (vis.friend) {
      localStorage.setItem(card._visitFriendKey(s), JSON.stringify({ [v.id]: { n: 3, day: card._visitDay(s).toDateString() } }));
    }
    const rare = card._rareDay;
    if (vis.pair) card._rareDay = (sl, kind, odds) => kind === "pair" || rare.call(card, sl, kind, odds);
    let V;
    try {
      V = card._visitorStart(s, v, vis.rain ? { ltr: vis.side !== "right", world: "woodland", count: false, rain: true } : vis.guest
        ? { ltr: vis.side !== "right", world: vis.guest, guest: true }
        : { ltr: vis.side !== "right", ...(vis.party ? { count: false, party: true } : {}) }); // `party` (plan 7.3): in a hat
    } finally {
      card._rareDay = rare;
    }
    if (vis.pair && !V.pair) throw new Error(`no pair for ${v.id} in ${s.worldKey}`);
    // The friend comes in on its own timer (PAIR_BEHIND_MS; before the greet's).
    if (vis.pair) for (let i = 0; i < 80 && V.els.length < 2; i++) await new Promise((r) => setTimeout(r, 25));
    card._stop(s, { group: "visitor" }); // frozen as above (the pair step has run)
    const beat = vis.beat || "greet";
    if (beat === "leave") V.el.classList.replace("in", "out");
    const random = Math.random;
    if (vis.friend || vis.species) Math.random = () => 0; // `species` (N2): the species roll taken (an untyped pet; the line is the first cell)
    try {
      if (beat === "greet") card._visitorGreet(s, v);
    } finally {
      Math.random = random;
    }
    await settled(card);
    const inMs = parseFloat(V.el.style.getPropertyValue("--in-ms")) || 1400;
    for (const el of V.els) {
      for (const a of el.getAnimations()) {
        a.pause();
        a.currentTime = beat === "greet" ? (v.cross ? V.greetAt : inMs) : inMs / 2;
      }
    }
    for (const img of V.els.flatMap((el) => [...el.querySelectorAll("img")])) {
      for (const a of img.getAnimations()) {
        a.pause();
        a.currentTime = vis.frame === 2 ? 250 : 0; // the flap: .5s, frame b from 250 ms
      }
    }
    if (petAt === undefined) for (const a of s.pet.getAnimations()) { a.pause(); a.currentTime = 0; }
  }

  // The infrared link greeting, caught as the visit screen opens (reduced motion:
  // no beam, so it opens at once). `link.waves` is put on both species as a fake
  // species.json "waves" key; leave it out for a species without any.
  async function linkGreeting(card, link) {
    const [host, guest] = card._slides;
    if (link.waves) for (const s of [host, guest]) s.species = { ...s.species, waves: link.waves };
    const mm = window.matchMedia.bind(window);
    // `link.cheer`: the full visit (beam and all, ~2.5 s) so the cheer at "hi hi" plays; wait ~1900 past the screen.
    if (!link.cheer) window.matchMedia = (q) => (String(q).includes("reduced-motion") ? { matches: true, addListener() {}, addEventListener() {} } : mm(q));
    // `link.rolls`: what Math.random gives _linkStart first (all its rolls are made there),
    // in order: the host's normal pick, its type coin and pick, the guest's the same, then
    // the kindred odds and pick. E.g. [0, 0, 0, 0, 0, 0, 0, 0] is type lines and the extra.
    const seeded = Math.random;
    const rolls = [...(link.rolls || [])];
    Math.random = () => (rolls.length ? rolls.shift() : seeded());
    card._linkStart(host, guest);
    Math.random = seeded;
    window.matchMedia = mm;
    for (const t = Date.now() + 3000; !(host.linkFrames && card._link?.img?.getAttribute("src")) && Date.now() < t;) await new Promise((r) => setTimeout(r, 25));
    // Past the sprite check (150 ms), before the guest's first swap (700 ms), unless
    // `link.wait` waits for it: a wave that fails to load is dropped at that swap.
    await new Promise((r) => setTimeout(r, link.wait ?? 150));
    // `link.say`: "host" or "extra", the host's queued line on show (the tick is stopped,
    // so the bench says it through the card's own _sayQueued). The visit is held there.
    if (link.say) {
      card._director.stop(card._dirCard, { group: "link" }); // the visit is held: its steps, swap and flap go from the ledger
      for (let n = link.say === "extra" ? 2 : 1; n > 0; n--) {
        host.sayUntil = 0;
        card._sayQueued(host);
      }
      card._stopTyping?.(host, false);
    }
    card._show(host, host.pet, host.linkFrames[0]);
    await settled(card);
    // The guest steps in and the host shifts over: bring both to rest.
    for (const a of card.shadowRoot.getAnimations()) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish();
  }

  // The low-battery gag pinned mid-play: "battery" (one blinking bar, first line)
  // or "line" (full battery, second line). The timers stop, the blink holds still.
  function powerGag(card, cur, at) {
    card._powerGag(cur);
    card._director.stop(cur, { group: "power" });
    cur.screen.classList.remove("blank");
    cur.batt.classList.remove("blink");
    if (at === "line") {
      cur.batt.dataset.level = "3";
      cur.poseUntil = 0;
      card._write(cur, "all charged! hi! ♥", 1e9);
    } else card._write(cur, "w-whoa... did someone pull my battery?", 1e9);
  }

  // The infrared beam held mid-flight (400 ms of 1100: the head over the host's
  // shell, its trail behind it). Drawn by the card's own _linkBeam, no visit around it. _linkBeam
  // takes its timers from the card's ledger (`_dirCard`), so this needs a card that has been built.
  function irBeam(card) {
    const [host, guest] = card._slides;
    card._link = {};
    card._linkBeam(host, guest, true);
    const L = card._link;
    card._director.stop(card._dirCard, { group: "link" }); // the flap and the beam's two timers: the beam is held
    for (const a of L.beam.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 400; }
    card._link = null;
  }

  // The season's visitor (SEASONS visitor: the turkey, the snow hare) put on through
  // the card's own _seasonFly and paused `at` (0-1 of its crossing, default .45),
  // frame 1 or 2, with its first greet in the bubble: {season, at, frame, side}.
  async function seasonVisitorShot(card, cur, sv) {
    const season = card.constructor.seasons.find((x) => x.key === sv.season);
    const { art, cls, ms, walk, greet } = sv.party ? { ...season.visitor, ...season.visitor.party } : season.visitor; // `party` (plan 7.3)
    const el = card._seasonFly(cur, season, art, cls, ms, { ltr: sv.side !== "right", walk: !!walk });
    await settled(card);
    for (const a of el.getAnimations()) {
      a.pause();
      a.currentTime = ms * (sv.at ?? 0.45);
    }
    for (const img of el.querySelectorAll("img")) {
      for (const a of img.getAnimations()) {
        a.pause();
        a.currentTime = sv.frame === 2 ? a.effect.getTiming().duration / 2 : 0;
      }
    }
    card._write(cur, greet[0], 1e9);
  }

  // Your party day (birthday plan 3.6): the card's own ticks run a few times on the frozen slide, so the
  // first look's confetti and hat, the props and the season guard are the card's. `treatToday` pins the
  // season's treat to today first (Thanksgiving's turkey): a party day shows no season costume then.
  // bench.info.party: the costume art on show, whether the props are up, whether the treat's costume came.
  async function partyDayShot(card, cur, pd) {
    const season = card.constructor.seasons.find((x) => x.key === (pd.season || card._config.seasonal));
    const was = season?.treat;
    if (season && pd.treatToday) {
      const d = new Date();
      season.treat = [d.getMonth() + 1, d.getDate()];
    }
    for (let i = 0; i < 3; i++) {
      Object.assign(cur, { sayUntil: 0, flairUntil: 0, nextCostume: 0, nextYourParty: 0, nextParty: 0, treated: false });
      card._seasonTick(cur);
      card._partyTick(cur);
      await new Promise((r) => setTimeout(r, 60));
    }
    if (pd.blow) { // the cake's tap (plans 4.1, 8.1): the wish's ask ("ask"), else past the beat: the candles out, the lean and the line
      cur.screen.querySelector(".yp-cake").click();
      await new Promise((r) => setTimeout(r, pd.blow === "ask" ? 700 : 3300));
    }
    for (let i = 0; i < (pd.pop || 0); i++) { // the balloons' taps (plan 7.1): the last one's puff is on show
      if (i) await new Promise((r) => setTimeout(r, 600));
      cur.screen.querySelector(".yp-balloons").click();
    }
    await new Promise((r) => setTimeout(r, pd.pop ? 120 : 450)); // the hat's fade-in (a pop: its puff, mid-way)
    if (season && pd.treatToday) season.treat = was;
    const art = [...cur.screen.querySelectorAll(".costume img")].map((i) => i.getAttribute("src").replace(/^.*\/ui\//, "").replace(/\?.*/, ""));
    window.bench.info = { party: { costumes: art, props: !!cur.screen.querySelector(".yparty"), confetti: !!cur.screen.querySelector(".confetti"), cake: cur.screen.querySelector(".yp-cake img")?.getAttribute("src").replace(/^.*\/ui\//, "").replace(/\?.*/, ""), cakeOff: !!cur.screen.querySelector(".yp-cake")?.disabled,
      balloons: cur.screen.querySelector(".yp-balloons img")?.getAttribute("src")?.replace(/^.*\/ui\//, "").replace(/\?.*/, "") || null, popped: cur.yPops || 0 } };
  }

  // Put on the costume `art` of `season` (frame 1 or 2 showing) and wait out the
  // pet's little perk, so the shot holds the hat still.
  async function dress(card, cur, { season, art, frame = 1 }) {
    const base = card.constructor.seasons.find((x) => x.key === season);
    const costume = base.costumes.find((c) => c.art === art);
    const frames = card._frames(cur);
    card._show(cur, cur.pet, frames[(frame - 1) % frames.length]);
    card._hatSeat(cur); // load every frame the scan reads
    await new Promise((r) => setTimeout(r, 300));
    card._costume(cur, { ...base, costumes: [costume] }, base.treatLine || base.lines?.[0] || "", false);
    await new Promise((r) => setTimeout(r, 450));
    const hat = cur.screen.querySelector(".costume .hat").getBoundingClientRect();
    const pet = cur.pet.getBoundingClientRect();
    window.bench.info = {
      frame0: card._frames(cur)[0], shown: frame, drawn: cur.drawn, seat: card._hatSeat(cur),
      brimTop: hat.top, petTop: pet.top, k: pet.height / 256, sink: costume.sink,
    };
  }

  // Hop of the Day (ship 2b). `board: {fixture, moves, take, lit, special, reply}`: the fixture
  // (dev/bench/hop-boards.json, built by scripts/hop_bench_boards.py from hop.py) names a canned
  // `board` reply; `moves` is "win", "tidy" or move letters, played through the card's own
  // _hopMove (`take`: only the first n); `lit` a cell lit (the first tap of a two-tap commit);
  // `special` the special key armed; `reply` replaces the fixture's (a malformed one); ship 4b: `parity` (0 or 1)
  // pins the move count's parity (a pool's phase on the next move), `lantern: "lit"` sinks the lantern (lit is
  // derived: sunk or under the pet; "unlit" leaves it).
  // Crate push (`view: "crate"`, `crate: {level, moves, take}`): dev/bench/crate-boards.json (scripts/crate_bench_boards.py)
  // names one canned `board` reply and its fewest-moves solution per level; `moves` is "win" or letters,
  // played through the card's own _crateMove. The shot's `world` picks the skin.
  let CRATE_FIXTURES;
  async function crateBoard(shot) {
    CRATE_FIXTURES ||= await (await realFetch("/dev/bench/crate-boards.json")).json();
    for (const k of Object.keys(localStorage)) if (k.startsWith("hatch-crate")) localStorage.removeItem(k);
    const level = shot.crate?.level || "normal";
    const fx = CRATE_FIXTURES.boards[level];
    if (!fx) throw new Error(`no crate fixture ${level}`);
    return { level, fx };
  }
  let HOP_FIXTURES;
  async function hopBoard(shot) {
    HOP_FIXTURES ||= await (await realFetch("/dev/bench/hop-boards.json")).json();
    for (const k of Object.keys(localStorage)) if (k.startsWith("hatch-hop|")) localStorage.removeItem(k); // no parked list from a shot before
    const b = shot.board || {};
    const fx = HOP_FIXTURES.boards[b.fixture || "hop-adult"];
    if (!fx) throw new Error(`no hop fixture ${b.fixture}`);
    shot.hopReply = b.reply || fx.reply;
    // `done: true | "tidy"`: the day is already solved (a reload on the same day, ship 3b): the board reply says so.
    if (b.done) shot.hopReply = { ...shot.hopReply, done: true, tidy: b.done === "tidy" };
    return fx;
  }
  // What the shot measured, into the shot's .json: the cell and key sizes the board drew, and the
  // picker's buttons and the Hop row's rects (overlap with the close button, the prompt, each other).
  function hopInfo(card, s) {
    const r = (el) => el && !el.hidden && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" ? el.getBoundingClientRect() : null;
    const box = s.gameBox.getBoundingClientRect();
    const rel = (q) => q && [q.left - box.left, q.top - box.top, q.right - box.left, q.bottom - box.top].map((n) => Math.round(n * 10) / 10);
    const hit = (a, b) => a && b && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const info = { box: [Math.round(box.width * 10) / 10, Math.round(box.height * 10) / 10] };
    if (s.game?.kind === "hop") {
      info.cell = s.game.cell;
      // Shell modes slice 3: the keys are the shell's eight buttons (the `hop` mode), the board takes the whole
      // overlay (`box`): the grid's margins, whether it is centred, and whether any cell is clipped by it.
      const toys = card._modeButtons(s);
      info.key = Math.round(toys[0].getBoundingClientRect().width * 10) / 10;
      info.oneTap = s.game.cell >= 44;
      info.grid = rel(r(s.gameBox.querySelector(".hgrid")));
      const gr = r(s.gameBox.querySelector(".hgrid"));
      const margins = [gr.left - box.left, gr.top - box.top, box.right - gr.right, box.bottom - gr.bottom];
      info.margins = margins.map((n) => Math.round(n * 10) / 10);
      info.centred = Math.abs(margins[0] - margins[2]) <= 1 && Math.abs(margins[1] - margins[3]) <= 1;
      info.clipped = [...s.gameBox.querySelectorAll(".hc")].some((c) => {
        const q = c.getBoundingClientRect();
        return q.left < box.left - 0.5 || q.top < box.top - 0.5 || q.right > box.right + 0.5 || q.bottom > box.bottom + 0.5;
      });
      info.mode = s.mode?.id || null;
      info.moves = s.game.moves.length;
      info.uses = s.game.st.uses;
      info.done = s.game.done;
      info.tidy = s.game.tidy;
      // Ship 4: the twist cells' labels and state (a pool's phase, a half-sunk crackle, the dark cells).
      info.labels = [...s.gameBox.querySelectorAll('.hc[role="img"]')].map((c) => [Number(c.dataset.i), c.getAttribute("aria-label")]);
      if (s.game.st.parity !== undefined) info.parity = s.game.st.parity;
      if (s.game.st.half !== undefined) info.half = s.game.st.half;
      info.keyState = Object.fromEntries(["left", "up", "down", "right", "special", "undo", "restart", "quit"].map((name, i) => [name,
        `${toys[i].getAttribute("aria-disabled") === "true" ? "off" : "on"}: ${toys[i].getAttribute("aria-label")}` +
        ` [${toys[i].children[1].textContent}${toys[i].getAttribute("aria-pressed") === "true" ? " pressed" : ""}]`]));
    } else {
      const bubble = r(s.bubble);
      const row = r(s.gameBox.querySelector(".ghop"));
      const games = [...s.gameBox.querySelectorAll(".gpick button")].map(r);
      info.games = games.map(rel);
      info.row = rel(row);
      info.rowClass = row ? s.gameBox.querySelector(".ghop").className : null;
      info.pick = s.gameBox.querySelector(".gpick").className;
      info.overlaps = [];
      const all = [["prompt", bubble], ["row", row], ...games.map((g, i) => [`game${i}`, g])];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        if (hit(all[i][1], all[j][1])) info.overlaps.push(`${all[i][0]}+${all[j][0]}`);
      }
      info.offFoot = games.concat(row).filter(Boolean).some((q) => q.bottom > box.bottom + 0.5);
      const collisions = info.overlaps.filter((pair) => !pair.startsWith("prompt+"));
      if (collisions.length || info.offFoot) throw new Error("picker buttons overlap or clip: " + collisions.join(", "));
      for (const button of s.gameBox.querySelectorAll(".gpick button, .ghop")) {
        const rect = r(button);
        if (!rect || button.disabled) continue;
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        for (const [px, py] of [[x, y], [rect.left + 6, y], [rect.right - 6, y], [x, rect.top + 5], [x, rect.bottom - 5]]) {
          if (!button.contains(card.shadowRoot.elementFromPoint(px, py))) throw new Error("blocked picker button: " + button.textContent);
        }
      }
    }
    return info;
  }

  let FINDS_DEFAULT;
  async function mount(shot) {
    await customElements.whenDefined("hatch-pet-card");
    const stage = document.getElementById("stage");
    stage.querySelector("hatch-pet-card")?.remove();
    stage.style.width = `${shot.width}px`;
    Math.random = mulberry32(shot.seed ?? 7);

    // The card keeps the first worlds object it fetched, so refill that one in place.
    const fresh = JSON.parse(await (await realFetch(`${BASE}/worlds.json`)).text());
    if (WORLDS) {
      for (const k of Object.keys(WORLDS)) delete WORLDS[k];
      Object.assign(WORLDS, fresh);
    } else WORLDS = fresh;
    const every = [...new Set(Object.values(WORLDS).flatMap((w) => w.roster || []))];
    SPECIES_NAME = {};
    HAVE = new Set((await Promise.all(every.map(async (sp) => {
      const res = await realFetch(`${BASE}/sprites/${sp}/species.json`);
      if (res.ok) SPECIES_NAME[sp] = (await res.json()).name || sp;
      // Unfinished roster entries (beetle) return 404. Drain that response
      // too, so Chromium doesn't abort an unread body between bench mounts.
      else await res.text();
      return res.ok ? sp : null;
    }))).filter(Boolean));
    const world = WORLDS[shot.pets[0].world];
    if (world && shot.shell) {
      world.shell = { ...world.shell, ...shot.shell };
      if (shot.shell.finish === "none") delete world.shell.finish;
    }

    // `deco`: a name (left) or {left, right} pins the floor decor (a pool of one); without it the
    // world's own pools stand, so the day's pick (the card's turnPick on the pinned date) shows.
    for (const w of Object.values(WORLDS)) {
      w.__pool ||= JSON.stringify(w.deco_pool || null);
      w.deco_pool = JSON.parse(w.__pool);
    }
    if (shot.deco && world) {
      const d = typeof shot.deco === "string" ? { left: shot.deco } : shot.deco;
      for (const k of ["left", "right"]) if (d[k]) world.deco_pool = { ...world.deco_pool, [k]: [d[k]] };
    }

    // FINDS_SHOWN (the card's release switch): `findsShown: true` turns it
    // on for this shot; every other shot gets the card's own default back.
    const Card = customElements.get("hatch-pet-card");
    if (FINDS_DEFAULT === undefined) FINDS_DEFAULT = Card.findsShown;
    Card.findsShown = shot.findsShown === undefined ? FINDS_DEFAULT : !!shot.findsShown;

    if (shot.view === "board") await hopBoard(shot);
    const crateFx = shot.view === "crate" ? await crateBoard(shot) : null;
    const card = document.createElement("hatch-pet-card");
    // Hop is on for every card; `hop: true` only marks a picker shot that is about the Hop row.
    card.setConfig({ seasonal: shot.season === "auto" ? undefined : shot.season,
      ...(shot.config || {}) });
    card.hass = buildHass(shot, WORLDS);
    // The moon (device-alive 4B) follows the card's server clock, and the default pinned day is a real new
    // moon, so every shot would carry the halo. The bench holds it off unless a shot asks: `moon: "full"` or
    // `"new"` pins a full or a new day for the card's own `_dirEnv` (the part and the CSS are the card's).
    const moonAt = { full: "2026-11-24T12:00:00Z", new: "2026-11-09T12:00:00Z" }[shot.moon];
    const dirEnv = card._dirEnv.bind(card);
    card._dirEnv = () => ({ ...dirEnv(), now: moonAt ? Date.parse(moonAt) : NaN });
    // `project` (daily-variety 7a): 1, 2 or 3 pins the pet's little project out at that stage (its slot,
    // morning, afternoon or evening, through the card's own _daySlot); false pins it off. Unset: off, so
    // no other shot changes with the pinned day, except a `look` (the fresh probe), where the card's own
    // day pick stands. `projectSmall: true` (with `time` before 05:00 and a stage) leaves _daySlot alone.
    const proj = shot.project ?? (shot.look ? "auto" : false);
    if (proj !== "auto") card._projectDay = () => !!proj;
    if (proj && proj !== "auto" && !shot.projectSmall) card._daySlot = () => ["morning", "afternoon", "evening"][proj - 1];
    stage.append(card);
    await settled(card);
    await document.fonts.ready;

    // Freeze: no ticking timer, so no frame flips, wanders or idle chatter.
    clearInterval(card._timer);
    const slides = card._slides;
    slides.forEach((s) => { s.voicedAt = Date.now() + 1e9; s.nextIdle = Date.now() + 1e9; });
    card._tick();
    slides.forEach((s) => { s.frame = 0; const f = card._frames(s); if (f.length) card._show(s, s.pet, f[0]); });
    const cur = slides[card._index];
    // `acts`: a fake species.json "acts" put on every pet's species (`{eat: [stages], cheer: [...]}`).
    if (shot.acts) for (const s of slides) s.species = { ...s.species, acts: shot.acts };
    if (shot.look) lookStart(card, cur, shot.look);
    if (shot.ask) card._ask(cur, shot.ask);
    if (shot.say !== undefined) card._write(cur, shot.say, 1e9);
    // `fx`: a house effect class (fx-heat, fx-cool, fx-suds, fx-tumble, fx-chime) held on the screen, its
    // animation paused 1 s in (at full strength; reduced motion has none, so it just shows).
    if (shot.fx) {
      cur.screen.classList.add(shot.fx);
      for (const a of cur.screen.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 1000; }
    }
    if (shot.ask && shot.say !== undefined) card._askPlace(cur, cur.screen.querySelector(".askday")); // the line is in the bubble now
    // `idle`: the pet's idle mumble through the card's own _idle, the first move (a mumble)
    // and the type's side of the coin forced (draws: next-idle delay, move, coin).
    if (shot.idle) {
      const real = Math.random;
      let n = 0;
      // `idle.draw`: the draw after the delay, for the sky reaction's line pick (0 the first line, .99 the second).
      Math.random = () => { const i = n++; return i === 1 && shot.idle.draw !== undefined ? shot.idle.draw : i < 2 ? 0 : 0.1; };
      // `idle.species` (species nature N2): the species' own action line. The persona's coin is forced to fail and the
      // roll to pass: the delay 0, the move 0 (mumble), [the neighbour roll, with another pet on the shelf: over the odds],
      // pick(lines) 0.1, [the coin 0.9, a typed pet only], the roll 0.1, then `idle.draw` (0 the first cell, .99 the second).
      if (shot.idle.species) {
        const seq = [0, 0];
        if (card._slides.length > 1) seq.push(0.99);
        seq.push(0.1);
        if (card._persona(cur)?.idle) seq.push(0.9);
        seq.push(0.1, shot.idle.draw ?? 0);
        Math.random = () => (n < seq.length ? seq[n++] : (n++, 0.5));
      }
      Object.assign(cur, { moodState: shot.idle.mood || "content", nextIdle: 1, sayUntil: 0, poseUntil: 0, movingUntil: 0 });
      // `idle.pose` (1 or 2, species nature N4): the move list is just "pose", so the child's own extra or the
      // adult's species.json "signature" plays through the card's own _idle, held on that frame.
      const moves = card._idleMoves;
      if (shot.idle.pose) card._idleMoves = () => ["pose"];
      card._idle(cur);
      card._idleMoves = moves;
      if (shot.idle.pose && cur.poseFrames) {
        card._show(cur, cur.pet, cur.poseFrames[Math.min(shot.idle.pose, cur.poseFrames.length) - 1]);
        cur.poseUntil = Date.now() + 1e9;
      }
      Math.random = real;
      cur.sayUntil = Date.now() + 1e9;
    }
    // `moment`: a public moment (`{type: "sunset"}`) put through the card's own _moment, so the line it says is shown.
    if (shot.moment) {
      Object.assign(cur, { sayUntil: 0, sayEntry: null, queue: [] });
      card._moment(cur, { at: new Date().toISOString(), ...shot.moment });
      card._stopTyping(cur);
      cur.sayUntil = Date.now() + 1e9;
    }
    const root = card.shadowRoot;
    if (shot.link) await linkGreeting(card, shot.link);
    if (shot.power) powerGag(card, cur, shot.power);
    // The viewer's own view from the private channel (none arrives here): a bond,
    // so "you two" and "my day" show, and the switches behind the settings rows.
    if (shot.mine) {
      const mine = { bond: { level: 6, nickname: null }, notify_me: true, my_day: true, birthday_kept: true, birthday_phone: false };
      // An array is one view per pet (the favourite's heart is one pet's, R2).
      const over = (i) => (Array.isArray(shot.mine) ? shot.mine[i] || {} : typeof shot.mine === "object" ? shot.mine : {});
      slides.forEach((s, i) => { s.mine = { ...mine, ...over(i) }; });
    }
    // The birthday prefs the private channel would send (birthday plan 3.6): `yourBirthdayIn` (0-5,
    // with birthday_year the page's year) and `callMe`; each gives the slides a viewer's own view.
    // `yourBirthdayAfter` (plan 7.4): the day after, birthday_after with the page's year.
    if (shot.yourBirthdayIn !== undefined || shot.callMe || shot.parties || shot.yourBirthdayAfter) {
      const extra = {
        ...(shot.yourBirthdayIn !== undefined ? { birthday_in: shot.yourBirthdayIn, birthday_year: String(new Date().getFullYear()) } : {}),
        ...(shot.yourBirthdayAfter ? { birthday_after: true, birthday_after_year: String(new Date().getFullYear()) } : {}),
        ...(shot.callMe ? { call_me: shot.callMe } : {}),
        ...(shot.parties ? { parties: shot.parties } : {}),
      };
      slides.forEach((s) => { s.mine = { bond: { level: 6, nickname: null }, ...(s.mine || {}), ...extra }; });
    }
    // `houseBirthdayIn` (1-3): the visit reply's house_birthday_in through the card's own tip-off
    // (birthday plan 4.4), its line held in the bubble.
    if (shot.houseBirthdayIn) {
      localStorage.clear();
      card._houseTipOff(cur, shot.houseBirthdayIn);
      const tip = cur.queue?.pop();
      if (tip) card._write(cur, tip.text, 1e9);
    }
    // `visitNote`: one note of the visit reply (deeds D1: `{kind: "deed", deed, when, what}`)
    // through the card's own _note, its line held in the bubble.
    if (shot.visitNote) {
      cur.queue = [];
      card._note(cur, shot.visitNote);
      const told = cur.queue?.pop();
      if (told) card._write(cur, told.text, 1e9);
      window.bench.info = { ...(window.bench.info || {}), note: told?.text ?? null };
    }
    // `textStep`: the big day's (or weekend's) typed step through the card's own
    // _askTextStart and _askText, its line in the bubble and the box held (no timer):
    // {kind, day, tag}. With mine's memory_on and memory_allowed the step opens on memory's tag
    // chips (plan M2; UX audit 2026-12-23, U12: a screen of their own). `tag` taps one, which goes
    // on to the field with the pick over it; `tag: ""` taps "no tag".
    if (shot.textStep) {
      const ts = shot.textStep;
      card._followOk = true;
      card._memoryOn = !!cur.mine?.memory_on;
      cur.memoryAllowed = !!cur.mine?.memory_allowed;
      card._askTextStart(cur, cur.ids?.["sensor.life_stage"], ts.kind || "big_day", ts.day || null);
      const step = cur.textStep;
      const line = step && cur.queue?.pop();
      if (step) {
        card._write(cur, line.text, 1e9);
        card._askText(cur, step);
        clearTimeout(step.timer);
        step.until = Date.now() + 1e9;
        const chip = typeof ts.tag === "string" && cur.screen.querySelector(`.askday button.tag[data-tag="${ts.tag}"]`);
        if (chip) {
          chip.click(); // the field's box replaces the chips'
          step.until = Date.now() + 1e9;
        }
      }
    }
    // The sitter's view, as the channel sends it (`house.sitter`), unless the shot has no channel.
    if (shot.sitterView && !shot.noChannel) {
      const s = slides[0];
      s.house = { ...(s.house || {}), sitter: shot.sitterView };
      card._sitterLook = shot.sitterLook ?? null; // --sitter-look <finish|base>: whose sitter, instead of the pet's shell (6.6)
      card._redraw(s);
      // The art loads on the first sitter shown (card-sitter.js): wait for it, as a person's eye would.
      for (let i = 0; i < 200 && !(card._sitArt && card._sitterSettled(s)); i++) await new Promise((r) => setTimeout(r, 25));
      // `sitterPose` "<pose>[:frame]" pins the sitter in a pose; `sitterBeat` "<kind>:<ms>" pins a beat at ms
      // (arrive, leave, round-feed, ...) on a fixed clock: no timer runs, so the shot is the same every run.
      if (shot.sitterPose) {
        const [pose, frame = "1"] = shot.sitterPose.split(":");
        const st = card._sit(s);
        st.step = { pose, ms: Infinity, kind: "pose" };
        st.until = Infinity;
        st.frame = Math.max(0, Number(frame) - 1);
        s.sitterEl.hidden = false;
      }
      if (shot.sitterBeat) {
        const [kind, ms = "0"] = shot.sitterBeat.split(":");
        card._sitterAt(s, kind, Number(ms));
      }
      card._sitterPaint(s);
      const img = s.sitterEl.querySelector(".sit-img");
      for (let i = 0; i < 200 && s.sitterEl.classList.contains("art") && !(img.complete && img.naturalWidth); i++) await new Promise((r) => setTimeout(r, 25));
    }
    // The house view the channel would send (`house`, an object over it), and `basket`:
    // how many finds wait (house.basket, 0-3), so the basket shows through _basketSync.
    if (shot.house || shot.basket !== undefined) {
      slides.forEach((s) => {
        s.house = { ...(s.house || {}), ...(typeof shot.house === "object" ? shot.house : {}) };
        if (shot.basket !== undefined) s.house.basket = shot.basket;
        if (s.deferred) return; // Store the snapshot, but its furniture needs a mounted screen.
        card._basketSync(s);
        card._habitatSync?.(s); // house.gameplay.habitat: the Woodland furnishings
      });
    }
    // A seasonal costume put on through the card's own _costume: {season, art, frame}.
    // The seat it used is kept in bench.info (bench.js writes it beside the shot).
    window.bench.info = null;
    // `deviceFx` (device-alive 3B, 4B): the weather on the glass, through the card's own adapter and channel.
    // {rain: bool, current: {snow: bool, ...}, key: "snow", onset: "start"|"end", echo: "start"|"end", at: ms}.
    // `rain` and `current` are the house's device_fx.current (missing: none; `key` names the weather the
    // onset and the echo are about, rain by default). The moon follows the shot's `time`; `onset` a live {"fx"} entry with the slide already viewed;
    // `echo` a ring entry from 20 s before, played at the slide's first view. `at` pauses the
    // glass's animation that many ms in (default 600), so a frame is the same every run.
    if (shot.deviceFx) deviceFxShot(card, cur, shot);
    if (shot.glassMark) glassMarkShot(card, cur, shot);
    if (shot.costume) await dress(card, cur, shot.costume);
    if (shot.partyDay) await partyDayShot(card, cur, shot.partyDay);
    if (["status", "settings", "picker", "addshell"].includes(shot.view)) root.querySelector(".statusbtn").click();
    if (["settings", "picker", "addshell"].includes(shot.view)) {
      root.querySelector(".gear").click();
      // The sheet opens folded (UX audit 2026-12-23, U8). A shot shows every section open, as the
      // sheet was before, unless it names one: `fold: "screen" | "you" | "pet" | "shared"`, or
      // "none" for the sheet as it opens.
      cur.fold = shot.fold === "none" ? null : shot.fold || "all";
      cur.statusHtml = null;
      card._renderStatus(cur, card._state(cur, "sensor.last_care")?.attributes.log || []);
    }
    // A new shell's sheet (plan world-pick): the worlds as shell_worlds answers; `addWorld` taps one.
    if (shot.view === "addshell") {
      root.querySelector(".addshell").click();
      for (let i = 0; i < 50 && !root.querySelector(".addworld"); i++) await new Promise((r) => setTimeout(r, 10));
      await settled(card);
      if (shot.addWorld) {
        root.querySelector(`.addworld[data-world="${shot.addWorld}"]`).click();
        await settled(card);
      }
    }
    if (shot.view === "lay") { // settings S2: the lay sheet opens; an admin's world select fills in (world-pick W3)
      cur.request.click();
      for (let i = 0; i < 50 && shot.admin !== false && !root.querySelector(".layworldpick"); i++) await new Promise((r) => setTimeout(r, 10));
    }
    // Settings S3: the name sheet, opened as a lay that hatched a new egg opens it. `nameText` is what
    // is typed in the field; `rename` an error code the fake server answers a tap on "name it" with.
    if (shot.view === "name") {
      card._openName(cur, "lay");
      const field = cur.status.querySelector(".nameinput");
      if (shot.nameText !== undefined) field.value = shot.nameText;
      if (shot.rename) {
        cur.nameSheetAt = 0;
        await card._nameSave(cur);
      }
    }
    if (shot.view === "picker") {
      root.querySelector(".shellrow").click();
      // `preview`: a tile tapped (its finish on the live shell, unsaved); "" is the world's own.
      if (shot.preview !== undefined) root.querySelector(`.tile[data-finish="${shot.preview}"]`).click();
    }
    // `note`: a line in the sheet's or picker's feedback bubble, as the card's own _statusMessage shows it.
    if (shot.note && ["settings", "picker"].includes(shot.view)) card._statusMessage(cur, shot.note);
    // `afterChange`: the sheet closed after that change (a SETTINGS_REACT key such as "monoOn"), through the
    // card's own _settingsChanged and Status chip: the pet perks and says its line (settings UX F14).
    if (shot.afterChange && shot.view === "settings") {
      card._settingsChanged(cur, shot.afterChange);
      root.querySelector(".statusbtn").click();
      await new Promise((r) => setTimeout(r, shot.afterWait ?? 1500));
    }
    // `scrollEnd` on the status box's own views: its end (the bigtext preset's status-end).
    if (shot.scrollEnd && ["status", "settings", "picker"].includes(shot.view)) cur.status.scrollTop = cur.status.scrollHeight;
    // `scroll`: a selector in the status box brought into view (the picker's list scrolls).
    if (shot.scroll) {
      const box = cur.status;
      const el = box.querySelector(shot.scroll);
      const head = box.querySelector(".shead")?.offsetHeight || 0; // just below the sticky back row
      box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top - head - 2;
    }
    if (shot.view === "journal") {
      root.querySelector(".statusbtn").click();
      root.querySelector(".jlink").click();
      // The journal loads the species names first: wait for its tiles.
      // (Date is pinned, so count the tries instead of reading the clock.)
      for (let n = 0; !root.querySelector(".jgrid") && n < 120; n++) await new Promise((r) => setTimeout(r, 25));
      // The party prints (birthday plan 7.2) are drawn after the journal opens: wait for them.
      if (shot.parties) {
        for (let n = 0; !root.querySelector(".pparty img") && n < 200; n++) await new Promise((r) => setTimeout(r, 25));
        await Promise.all([...root.querySelectorAll(".pparty img")].map((img) => img.decode().catch(() => {})));
      }
      if (shot.scrollEnd) cur.status.scrollTop = cur.status.scrollHeight; // the memories line (H7's seasons preset)
      if (shot.journalScroll) cur.status.querySelector(shot.journalScroll)?.scrollIntoView({ block: "center" }); // e.g. the parties row
    }
    // The journal's "every world ›" page (top10 8a); `journal: {raised: [..]}` sets what's drawn.
    if (shot.view === "everyworld") {
      root.querySelector(".statusbtn").click();
      root.querySelector(".jlink").click();
      for (let n = 0; !root.querySelector(".wlink") && n < 120; n++) await new Promise((r) => setTimeout(r, 25));
      root.querySelector(".wlink").click();
      for (let n = 0; !root.querySelector(".jgrid") && n < 120; n++) await new Promise((r) => setTimeout(r, 25));
      await Promise.all([...root.querySelectorAll(".jgrid img")].map((img) => img.decode().catch(() => {})));
      if (shot.scrollEnd) cur.status.scrollTop = cur.status.scrollHeight;
    }
    if (shot.view === "collection") {
      root.querySelector(".statusbtn").click();
      root.querySelector(".jlink").click();
      for (let n = 0; !root.querySelector(".flink") && n < 120; n++) await new Promise((r) => setTimeout(r, 25));
      root.querySelector(".flink").click();
      // The page reads virtual_pet/collection: wait for its tiles, then their art.
      for (let n = 0; !root.querySelector(".fgrid") && n < 120; n++) await new Promise((r) => setTimeout(r, 25));
      await Promise.all([...root.querySelectorAll(".fgrid img")].map((img) => img.decode().catch(() => {})));
      if (shot.scrollEnd) cur.status.scrollTop = cur.status.scrollHeight; // the foot's links
    }
    // The "things you told me" page (memory M3a): the link, the gate's one tap (not with
    // `memoryGate`), then the rows from `memory`.
    if (shot.view === "memory") {
      root.querySelector(".statusbtn").click();
      root.querySelector(".mlink").click();
      if (!shot.memoryGate) {
        root.querySelector(".mshow").click();
        for (let n = 0; !cur.memoryData && !cur.memoryFailed && n < 120; n++) await new Promise((r) => setTimeout(r, 25));
      }
      if (shot.scrollEnd) cur.status.scrollTop = cur.status.scrollHeight;
    }
    if (shot.view === "games") card._startGame(cur, cur.buttons.play); // the button itself can be disabled
    // Open the picker activity and exercise its real shell slots in order (one-based).
    if (shot.view === "activity") {
      card._startGame(cur, cur.buttons.play);
      cur.gameBox.querySelector("[data-gameplay]")?.click();
      if (!cur.activity) throw new Error("Activity did not open: " + shot.name);
      for (const slot of shot.slots || []) card._modeClick(cur, slot - 1);
      const panel = cur.activity.panel;
      await Promise.all([...panel.querySelectorAll("img")].map((img) => img.decode()));
      if (panel.scrollHeight > panel.clientHeight + 1 || panel.scrollWidth > panel.clientWidth + 1) {
        throw new Error("Activity clipped: " + shot.name);
      }
    }
    // `pickWait`: ms to hold the picker, so a long line has given way to "pick a game!" (2 s) before the shot.
    if (shot.view === "games" && shot.pickWait) await new Promise((r) => setTimeout(r, shot.pickWait));
    if (shot.view === "board") {
      const fx = await hopBoard(shot);
      card._startGame(cur, cur.buttons.play);
      await card._hopOpen(cur);
      const b = shot.board || {};
      const list = b.moves === "win" ? fx.win : b.moves === "tidy" ? fx.tidy : b.moves || "";
      const cells = [...list].map((ch) => HATCH_HOP_LETTERS.indexOf(ch)).slice(0, b.take ?? 1e9);
      // `spent`: stop at the first move the winning list pays a use for (none: all of it).
      for (const c of cells) {
        const uses = cur.game.st.uses;
        card._hopMove(cur, c);
        if (b.spent && cur.game.st.uses < uses) break;
      }
      if (b.special) { cur.game.special = true; }
      if (b.lit === "first") { // the first legal cell: the board's first tap of a two-tap commit
        const t = card._hopTargets(cur.game);
        cur.game.lit = [...t.plain, ...t.special][0];
      } else if (b.lit !== undefined) cur.game.lit = b.lit;
      if (b.parity !== undefined) cur.game.st.parity = b.parity;
      if (b.lantern === "lit") {
        const at = cur.game.board.grid.join("").indexOf("*");
        if (at < 0) throw new Error(`no lantern on ${b.fixture}`);
        cur.game.st.sunk |= 1 << at;
      }
      if (b.special || b.lit !== undefined || b.parity !== undefined || b.lantern) card._hopDraw(cur, false);
      card._hopPlace(cur, false); // the piece is on its cell, not on its way
    }
    if (shot.view === "crate") {
      const { level, fx } = crateFx;
      card._crateFetch = async () => ({ ...fx.reply, rounds: { ...fx.reply.rounds } });
      card._crateSend = async () => ({ result: "ok", paid: 24, found: false, next_round: 2 });
      card._startGame(cur, cur.buttons.play);
      if (shot.crate?.picker) { // `crate.picker`: stop at the level choice (the three levels and Practice)
        card._crateLevels(cur);
        await new Promise((r) => setTimeout(r, 250));
        return;
      }
      await card._crateOpen(cur, level);
      const b = shot.crate || {};
      const list = b.moves === "win" ? fx.win : b.moves || "";
      for (const letter of [...list].slice(0, b.take ?? 1e9)) card._crateMove(cur, letter);
      card._cratePlace(cur, false);
      await new Promise((r) => setTimeout(r, 250));
      // `crate.hint`: a hint reply ({kind: "step", letter, push} or {kind: "stuck", back}) answered to the
      // hint key, then the pulse is shot while it runs (it lasts 1.6 s).
      if (b.hint) {
        card._crateHintSend = async () => ({ result: "ok", ...b.hint });
        await card._crateHint(cur);
        await new Promise((r) => setTimeout(r, 120));
      }
    }
    // `game: "dig"`: a Berry dig started through the card's own picker, then `digTaps`
    // ("dig" or "keep") played, each answered by the next of `digReplies` (scripted).
    // Held on the last reply, before its pause (a bee still shows).
    // `game: "left_right"` or `"higher_lower"` the same way (UX fix 6): `digReplies` answers the
    // start (default: round 0, number 5) and the guesses; `digTaps` are "left" / "right" (or
    // "lower" / "higher"). A held shot is taken at the last reply.
    if (shot.game === "dig" || shot.game === "left_right" || shot.game === "higher_lower") {
      const start = shot.game === "dig" ? DIG_REPLY
        : { result: "ok", game: shot.game, round: 0, rounds: 5, wins: 0, number: 5 };
      shot.digReplies = [...(shot.digReplies || [start])];
      card._startGame(cur, cur.buttons.play);
      await card._pickGame(cur, shot.game);
      for (const tap of shot.digTaps || []) {
        await card._guess(cur, tap === "keep" || tap === "left" || tap === "lower" ? "left" : "right");
      }
    }
    // `classes`: screen states the fake hass cannot pin (`lit`, `faded`...), put on last.
    for (const c of shot.classes || []) cur.screen.classList.add(c);
    // `capClasses`: `{feed: ["pressed"], clean: ["failed"]}`, classes on a toy button by action key (`lights`
    // too): the press states (`pressed`, `pending`, `failed`) the bench cannot hold with `:active`.
    for (const [key, list] of Object.entries(shot.capClasses || {})) {
      cur.buttons[key]?.classList.add(...list);
      // `pending` pulses forever: held at its first frame, so a shot is the same every run.
      for (const a of cur.buttons[key]?.querySelector(".cap")?.getAnimations() || []) { a.pause(); a.currentTime = 0; }
    }
    // `petClasses`: classes on the pet itself (a reaction such as `droop`); `petAt` pauses
    // its animation that many ms in, so a mid-motion frame is the same every run.
    // `visitor`: one world visit pinned (see visitorShot).
    if (shot.visitor) await visitorShot(card, cur, shot.visitor, shot.petAt);
    if (shot.seasonVisitor) await seasonVisitorShot(card, cur, shot.seasonVisitor);
    // `reveal`: the basket's reveal pinned (see revealShot).
    if (shot.reveal) await revealShot(card, cur, shot.reveal);
    // `gift`: a gift said at the first look (see giftShot).
    if (shot.gift) await giftShot(card, cur, shot.gift, shot.giftOpen);
    // `lookLine: n`: the first look's line n said (its queue from there; plan 8.2's party dream).
    // bench.info.look: every line the look queued.
    if (shot.lookLine !== undefined) {
      Object.assign(cur, { subscribed: true, lookedFirst: false, queue: [], sayUntil: 0 });
      card._firstLook(cur);
      const lines = (cur.queue || []).map((q) => q.text);
      cur.queue = cur.queue.slice(shot.lookLine);
      card._sayQueued(cur);
      window.bench.info = { look: lines };
      await settled(card);
    }
    // A flush first, so a class that is a CSS transition (`look`, `wander-l`) starts one `petAt` can seek.
    void cur.pet.offsetWidth;
    for (const c of shot.petClasses || []) cur.pet.classList.add(c);
    card._drapeMirror(cur); // the drape wears the pet's classes (the card's observer would, a microtask on)
    // `petStretch`: a mockup only (gaps-seams Q2): the pet drawn that much wider, its
    // height kept, over the species' own scale.
    if (shot.petStretch) {
      const k = Number(cur.pet.style.scale) || 1;
      cur.pet.style.scale = `${k * shot.petStretch} ${k}`;
    }
    if (shot.petAt !== undefined) {
      if (!cur.drape.hidden) await new Promise((r) => requestAnimationFrame(r)); // both boxes' animations are running
      for (const a of [...cur.pet.getAnimations(), ...cur.drape.getAnimations()]) {
        a.pause();
        a.currentTime = shot.petAt;
      }
    }
    // `fxProbe` (perf s2933): `{confetti, speck: "ltr"|"rtl", at}`: the birthday confetti and/or a speck put on
    // through the card's own _confetti and its speck markup with a fixed random (a seeded walk), then every
    // animation on the screen paused `at` ms in, so a before/after of the CSS that moves them is pixel for pixel.
    // With `at` alone it seeks what is already there (the rain's streaks, a season's leaves, a glass drop).
    if (shot.fxProbe) {
      const fp = shot.fxProbe;
      const random = Math.random;
      let seed = 12345;
      Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
      try {
        if (fp.confetti) card._confetti(cur);
        if (fp.speck) {
          const sp = document.createElement("span");
          sp.className = `speck${fp.speck === "rtl" ? " rtl" : ""}`;
          cur.screen.append(sp);
        }
      } finally { Math.random = random; }
      void cur.screen.offsetWidth;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      for (const a of cur.screen.getAnimations({ subtree: true })) {
        if (a instanceof CSSTransition) continue;
        a.pause();
        a.currentTime = fp.at ?? 0;
      }
    }
    // `statusClose`: ms. The status sheet (`view: "status"`) closed through the card's own _toggleStatus, its
    // wipe-up paused that many ms in (motion ship 2). Needs `view: "status"`; with `motion: reduce` it just closes.
    if (shot.statusClose !== undefined) {
      card._toggleStatus(cur);
      card._director.stop(cur, { key: "wipe" }); // the card's 170 ms timer would take the sheet off before the shot
      for (const a of cur.status.getAnimations()) { a.pause(); a.currentTime = shot.statusClose; }
    }
    // `gnumFlip`: `{at, win}` (use with `game: "higher_lower"`): the counter as the next number comes in, through
    // the card's own _flipNumber, paused `at` ms into its .16 s. The swap is a real timer at 80 ms: the bench
    // waits it out, then shows the old digit for `at` under 80 and the new one from 80.
    if (shot.gnumFlip) {
      const old = cur.gameNum.innerHTML;
      card._flipNumber(cur, (Number(cur.gameNum.dataset.n) % 9) + 1, !!shot.gnumFlip.win);
      await new Promise((r) => setTimeout(r, 140));
      if (shot.gnumFlip.at < 80 && shot.motion !== "reduce") cur.gameNum.innerHTML = old;
      cur.gameNum.style.animation = getComputedStyle(cur.gameNum).animation; // outlives the card's class timer
      for (const a of cur.gameNum.getAnimations()) { a.pause(); a.currentTime = shot.gnumFlip.at; }
    }
    // `basketLands`: `{at, more}` (with `basket: n`): a find landing, the basket's pop and rock paused `at` ms in
    // (`more`: a fuller basket, the rock alone). Not under `motion: reduce` (the basket just shows).
    if (shot.basketLands) {
      cur.basket.classList.add(shot.basketLands.more ? "lands-more" : "lands");
      for (const a of cur.basket.getAnimations()) { a.pause(); a.currentTime = shot.basketLands.at; }
    }
    // `attentionAt`: the call icon as it arrives (`.arrive`, the pop then the pulse), paused that many ms in.
    if (shot.attentionAt !== undefined) {
      cur.attention.classList.add("arrive");
      for (const a of cur.attention.getAnimations()) {
        a.pause();
        a.currentTime = shot.attentionAt;
      }
    }
    // `react`: a care reaction (PR 3c) started through the card's own `_reactFrames`
    // (`fed`, `praised`, `refused`, `tucked`); `petAt` pauses its move mid-way.
    if (shot.react) card._reactFrames(cur, shot.react);
    // `reactEntry`: a care log entry (`{action, result}`) through the card's own `_react`, the whole
    // floor path (frames, move, prop, hearts, line); `variant` pins its picks (`{"refused.full": "shake"}`,
    // `{praise: "spin"}`, `{medicine: "sniff"}`); `reactAt` pauses every animation on the screen that many ms in.
    if (shot.variant) cur.pinVariant = shot.variant;
    // `pinFood`: the snack scene's food (art S3): a name from FOODS, or "none" (the default: no draw, so
    // every older snack shot is unchanged); `undefined` is never passed, so the odds never run on the bench.
    cur.pinFood = shot.pinFood ?? "none";
    if (shot.reactEntry) {
      card._react(cur, { at: Date.now() / 1000, ...shot.reactEntry });
      await new Promise((r) => setTimeout(r, 80)); // the prop's sprite and any pose probe
      if (shot.reactAt !== undefined) {
        for (const a of cur.screen.getAnimations({ subtree: true })) {
          if (a instanceof CSSTransition) continue;
          a.pause();
          a.currentTime = shot.reactAt;
        }
      }
    }
    // `care`: a care scene started through _sceneStart, paused and seeked to `careAt` ms (careSeek).
    if (shot.care) await careSeek(card, cur, shot);
    if (shot.rimCue) rimShot(card, cur, shot);
    if (shot.momentCue) momentShot(card, cur, shot);
    // `bowlStep`: the feed bowl on the floor at step 0 (full) to 3 of its clip, through the card's own
    // _bowlClip (plan care-reactions 5.1); `bowlRim` stands in for species.json "bowl_rim".
    if (shot.bowlStep !== undefined) {
      if (shot.bowlRim !== undefined) cur.species = { ...cur.species, bowl_rim: shot.bowlRim };
      card._propShow(cur, cur.species.props?.feed || "bird/bowl_food", 1e9);
      await cur.prop.decode().catch(() => {});
      for (const a of cur.prop.getAnimations()) a.finish();
      card._bowlClip(cur, cur.prop, shot.bowlStep);
    }
    // `reactWait`: ms to let sprite probes (and a failed one's swap back) finish before the shot.
    if (shot.reactWait) await new Promise((r) => setTimeout(r, shot.reactWait));
    // `patTap`: a pat on the pet through the card's own `_pat` (acts.pat shows for ~900 ms). `true` is one
    // keyboard pat (the head, no side). An object `{n, zone: "head"|"body", side: "left"|"right", gap, at}`
    // runs n pats `gap` ms apart on a pinned clock (default 600), landing in that zone of the pat box (the
    // card reads its rect at the tap), then lets every transition finish (the lean) and, with `at`, seeks
    // the animations to `at` ms. The lean's release timer is held so the shot sees the lean.
    if (shot.patTap) {
      const t = shot.patTap === true ? null : shot.patTap;
      if (!t) card._pat(cur, { stopPropagation() {}, detail: 0 });
      else {
        const rect = cur.pat.getBoundingClientRect();
        const ev = { stopPropagation() {}, detail: 1,
          clientX: rect.left + rect.width * (t.side === "left" ? 0.25 : 0.75),
          clientY: rect.top + rect.height * (t.zone === "body" ? 0.7 : 0.2) };
        const realNow = Date.now;
        const t0 = realNow();
        try {
          for (let i = 0; i < (t.n ?? 1); i++) {
            Date.now = () => t0 + i * (t.gap ?? 600);
            card._pat(cur, ev);
          }
        } finally {
          Date.now = realNow;
        }
        card._director.stop(cur, { key: "lean" }); // hold the lean for the shot: its release is on the ledger
        await new Promise((r) => setTimeout(r, 30));
        for (const a of cur.screen.getAnimations({ subtree: true })) {
          if (a instanceof CSSTransition) a.finish();
          else if (t.at !== undefined) { a.pause(); a.currentTime = t.at; }
        }
      }
    }
    // `patBox`: the pat's clear hit box outlined, so a shot shows where a tap pats (or, in a
    // state that hides it, that there is none).
    if (shot.patBox) cur.pat.style.outline = "2px dashed #ff00d0";
    // `bubblePop`: a clean's extra bubble (fresh-expand M-b) through the card's own
    // `_bubblePop`, its roll pinned, paused at `bubblePop` (0-1 of its 1.2 s; true: .7, up and about to pop).
    if (shot.bubblePop) {
      const random = Math.random;
      Math.random = () => 0;
      let made;
      try { made = card._bubblePop(cur); } finally { Math.random = random; }
      card._director.stop(cur, { group: "fx" }); // freeze the pop: its removal is on the ledger
      const pop = made.img;
      await pop.decode().catch(() => {});
      for (const a of pop?.getAnimations() || []) { a.pause(); a.currentTime = 1200 * (shot.bubblePop === true ? 0.7 : shot.bubblePop); }
    }
    if (shot.beam) irBeam(card);
    // Date is pinned, so a line would never finish typing: write each whole.
    slides.forEach((x) => card._stopTyping(x));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    // The shelf and slides come to rest at once: a shot mid-slide is off the pixel grid.
    // (Not the pet's own when `petAt` pauses it: a turn or a wander is a transition, seeked there.)
    for (const a of root.getAnimations()) {
      if (a instanceof CSSTransition && !(shot.petAt !== undefined && a.effect.target === cur.pet)) a.finish();
    }
    // The status's LCD wipes (UX fix 2, F13) run to their end too: a shot never catches a half-drawn page.
    for (const a of root.getAnimations()) if (/^lcd-wipe/.test(a.animationName || "") && !(shot.statusClose !== undefined && a.animationName === "lcd-wipe-up")) a.finish();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await settled(card);
    window.bench.screenClass = cur.screen.className;
    if (shot.checkBasketRequest) {
      // The lay request and its close button occupy both positions used by
      // care requests. Check all three controls together, including the
      // basket's transparent tap area outside the artwork.
      for (const button of [cur.basket, cur.request, cur.reqx]) {
        const r = button.getBoundingClientRect();
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const d = button === cur.basket ? 21 : 0;
        for (const [dx, dy] of [[0, 0], [-d, -d], [-d, d], [d, -d], [d, d]]) {
          if (!r.height || root.elementFromPoint(x + dx, y + dy) !== button) {
            throw new Error(`Blocked ${button.className} at ${dx},${dy} in ${shot.name}`);
          }
        }
      }
    }
    if (shot.deco) {
      const shell = cur.device.getBoundingClientRect();
      const shelf = card._viewport.getBoundingClientRect();
      for (const img of root.querySelectorAll(".deco")) {
        const r = img.getBoundingClientRect();
        if (!r.width && card._card.classList.contains("compact")) continue;
        if (r.width && (r.left < shelf.left || r.right > shelf.right ||
            (r.left < shell.right && r.right > shell.left))) throw new Error("Decor behind shell: " + shot.name);
      }
    }
    if (shot.view === "board" || shot.view === "games" || shot.view === "crate") (window.bench.info ||= {}).hop = hopInfo(card, cur);
    if (shot.lightsAlign) (window.bench.info ||= {}).lights = lightsInfo(cur);
    if (shot.mode) (window.bench.info ||= {}).mode = await modeInfo(card, cur, shot);
    if (shot.project !== undefined) {
      card._projectSync(cur); // the next tick's (the bench's timer is stopped): a furnishing or the party set up after the render
      void cur.project.offsetWidth;
      for (const a of cur.project.getAnimations()) a.finish(); // its fade, at rest
      (window.bench.info ||= {}).project = projectInfo(card, cur);
    }
    return true;
  }

  // bench.info.project (daily-variety 7a): the little project's art, its stage, whether it shows, its
  // drawn box (the art's opaque part, from its 32-pixel canvas: projectArt) and every box on the screen it
  // overlaps (the pet's drawn box, the bubble, the basket, the season's pieces, a visitor, the sitter, the
  // party, the furnishings), each as [left, top, right, bottom] in screen percent.
  function projectInfo(card, s) {
    const img = s.project;
    const sc = s.screen.getBoundingClientRect();
    const pct = (b) => [(b.left - sc.left) / sc.width, (b.top - sc.top) / sc.height,
      (b.right - sc.left) / sc.width, (b.bottom - sc.top) / sc.height].map((v) => Math.round(v * 1000) / 10);
    const shown = (el) => el && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden" &&
      Number(getComputedStyle(el).opacity) > 0 && el.getBoundingClientRect().width > 0;
    const art = (img.getAttribute("src") || "").replace(/^.*\/ui\/|\.png.*$/g, "");
    const on = shown(img);
    const r = img.getBoundingClientRect();
    const bb = PROJECT_BOXES[art.replace(/^project_/, "")];
    const drawn = bb && { left: r.left + r.width * bb[0] / 32, top: r.top + r.height * bb[1] / 32,
      right: r.left + r.width * bb[2] / 32, bottom: r.top + r.height * bb[3] / 32 };
    const others = {
      pet: s.pet, bubble: s.bubble.textContent ? s.bubble : null, basket: s.basket, sitter: s.sitterEl,
      party: s.screen.querySelector(".yparty .yp-cake"), balloons: s.screen.querySelector(".yparty .yp-balloons"),
    };
    s.screen.querySelectorAll(".season > *, .habitat-object").forEach((el, i) => { others[`${el.className.split(" ")[0]}-${i}`] = el; });
    const hits = {};
    if (on && drawn) {
      for (const [k, el] of Object.entries(others)) {
        if (!shown(el)) continue;
        // The pet's own drawn box: its frame's opaque columns are not known here, so its CSS box (the
        // pet's box is 64 cells, the art inside it narrower): a hit on it is a near miss, read the shot.
        const b = el.getBoundingClientRect();
        if (b.left < drawn.right && b.right > drawn.left && b.top < drawn.bottom && b.bottom > drawn.top) hits[k] = pct(b);
      }
    }
    return { art, stage: s.projectOn?.stage ?? null, on, box: on ? pct(r) : null, drawn: on && drawn ? pct(drawn) : null, hits,
      screen: [sc.left, sc.top, sc.right, sc.bottom].map(Math.round) };
  }
  // The project art's opaque box in its 32 art pixels ([left, top, right, bottom]), measured from the PNGs.
  const PROJECT_BOXES = {
    hearth_1: [1, 20, 30, 32], hearth_2: [1, 13, 31, 32], hearth_3: [1, 8, 30, 32],
    nightsky_1: [5, 11, 26, 32], nightsky_2: [5, 11, 26, 32], nightsky_3: [4, 5, 28, 32],
    pond_1: [1, 19, 31, 32], pond_2: [1, 23, 31, 32], pond_3: [1, 0, 31, 32],
    terrarium_1: [2, 19, 29, 32], terrarium_2: [1, 13, 30, 32], terrarium_3: [1, 3, 31, 32],
    tidepool_1: [3, 21, 29, 32], tidepool_2: [3, 14, 28, 32], tidepool_3: [1, 6, 31, 32],
    woodland_1: [3, 17, 28, 32], woodland_2: [3, 7, 29, 32], woodland_3: [1, 7, 31, 32],
  };

  // `mode: "probe"` (shell modes slice 1, acceptance 10 and 11): a probe shell mode, an object the bench
  // injects (not a SHELL_MODES entry), entered through the card's own _modeEnter. Its captions are the
  // longest set a planned mode has (Hop's eight, with the special's count), so the fit is the worst case;
  // test copy only, never shipped. Measures every .toy and .cap rect, each caption's fit in its column, the
  // eight caps' computed colour and the device's --cap-tones before, during and after the mode, and the
  // shot is taken with the mode on. Writes `<shot>.json` (`mode`).
  // The special is "✦2", the plan's fallback (3.6) for a column too narrow for "special 2"; that longer
  // caption is measured on its own (`long`) at every width.
  const PROBE_CAPS = [["◀", "left"], ["▲", "up"], ["▼", "down"], ["▶", "right"], ["✦", "✦2"], ["↶", "undo"], ["↻", "restart"], ["✕", "quit"]];
  const PROBE_LONG = "special 2";
  const probeMode = () => ({
    id: "bench-probe", tint: "game", announce: "probe on",
    slots: PROBE_CAPS.map(([icon, cap]) => ({ icon, cap, aria: `probe ${cap}`, act: () => {} })),
    exit: { slot: 8, escape: true, status: "end" },
  });
  // `mode: "table"` with `modeId` (slice 4A, the `mode-icons` preset): a real SHELL_MODES entry, with a stub
  // `s.game` so its slot functions read live keys (no server, no board). `modeKeys` names the keys to block
  // (Hop: blocked keys read 0.6 opacity); `modeSpecial` arms Hop's special; `modeCount` is its count.
  // Left in place after the shot (the pass reads `during`, the shot shows the mode); the exit reason
  // "replace" skips the mode's onExit (it would end a game that is a stub).
  function tableState(shot) {
    const blocked = new Set(shot.modeKeys || []);
    if (shot.modeId === "hop") {
      const key = (n) => ({ enabled: !blocked.has(n), label: n, count: n === "special" ? shot.modeCount ?? 2 : undefined });
      return { keys: Object.fromEntries(["left", "up", "down", "right", "special", "undo", "restart"].map((n) => [n, key(n)])), special: !!shot.modeSpecial };
    }
    if (shot.modeId === "dig") return { basket: blocked.has("keep") ? 0 : 1 };
    return {};
  }
  async function modeInfo(card, cur, shot = {}) {
    const root = card.shadowRoot;
    const table = shot.mode === "table";
    const entry = () => {
      if (!table) return probeMode();
      cur.game = { kind: shot.modeId, ...tableState(shot) };
      return SHELL_MODES[shot.modeId];
    };
    const rest = async () => {
      card._director.stop(cur, { key: "mode.swap" });
      for (const b of Object.values(cur.buttons)) b.classList.remove("swap");
      for (const a of root.getAnimations()) if (a instanceof CSSTransition) a.finish();
      await settled(card);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    };
    const box = (el) => {
      const b = el.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 100) / 100);
    };
    const captionWidth = (caption) => {
      const range = document.createRange();
      range.selectNodeContents(caption);
      return Math.round(range.getBoundingClientRect().width * 100) / 100;
    };
    const read = () => card._modeButtons(cur).map((b) => {
      const caption = b.querySelector(".caption > span");
      const width = captionWidth(caption);
      const ic = b.querySelector(".cap > img, .cap > svg, .cap > .glyph");
      return { toy: box(b), cap: box(b.querySelector(".cap")), icon: ic ? { kind: ic.localName, box: box(ic), ...(ic.localName === "img" ? { src: ic.getAttribute("src").replace(/\?.*/, ""), natural: [ic.naturalWidth, ic.naturalHeight] } : {}) } : null,
        aria: b.getAttribute("aria-label"), blocked: b.getAttribute("aria-disabled") === "true", armed: b.classList.contains("armed"), caption: caption.textContent, captionW: width,
        column: b.clientWidth, fits: width <= b.clientWidth + 0.5, color: getComputedStyle(b.querySelector(".cap")).backgroundColor };
    });
    const tones = () => getComputedStyle(cur.device).getPropertyValue("--cap-tones");
    await document.fonts.ready;
    await rest();
    const before = read();
    const tonesBefore = tones();
    card._modeEnter(cur, entry());
    await rest();
    const during = read();
    const tonesDuring = tones();
    let long = null;
    if (!table) {
      const slot5 = card._modeButtons(cur)[4].querySelector(".caption > span");
      const chars = slot5.style.getPropertyValue("--caption-chars");
      slot5.textContent = PROBE_LONG; // measured in slot 5's column, then put back
      slot5.style.setProperty("--caption-chars", PROBE_LONG.length);
      long = { caption: PROBE_LONG, width: captionWidth(slot5), column: slot5.parentElement.clientWidth };
      long.fits = long.width <= long.column;
      slot5.textContent = PROBE_CAPS[4][1];
      slot5.style.setProperty("--caption-chars", chars);
    }
    const tint = getComputedStyle(cur.device).getPropertyValue("--mode-tint").trim();
    const probe = document.createElement("i");
    probe.style.color = tint;
    document.body.append(probe);
    const tintRgb = getComputedStyle(probe).color;
    probe.remove();
    card._modeExit(cur, table ? "replace" : "quit");
    if (table) cur.game = null;
    await rest();
    const after = read();
    const tonesAfter = tones();
    card._modeEnter(cur, entry()); // the shot shows the mode
    await rest();
    return { modeId: table ? shot.modeId : "bench-probe", finish: [...cur.device.classList].find((c) => c.startsWith("finish-")) || null, tint, tintRgb,
      long, before, during, after, tonesSame: tonesBefore === tonesDuring && tonesDuring === tonesAfter, tonesSet: !!tonesBefore };
  }

  const HATCH_HOP_LETTERS = "abcdefghijklmnopqrstuvwx";
  window.bench = { mount, step, lookEnd, mark, rehass, hide, virtual };
})();
