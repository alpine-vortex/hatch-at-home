class HatchPetCardLooks extends HatchPetCardTick {
  // When this browser last saw the pet, as the page found it (0: never), before _seen moves it on.
  _seenBefore(s) {
    if (s.seenBefore === undefined) s.seenBefore = this._seenRead(s.ids?.device)?.seen || 0;
    return s.seenBefore;
  }

  // The find it treasures (model.keepsake on the life stage sensor), or null.
  _keepsake(s) {
    const id = this._state(s, "sensor.life_stage")?.attributes?.keepsake;
    return typeof id === "string" && /^[a-z0-9_]{1,40}$/.test(id) && s.worldKey ? id : null;
  }

  // Caught in the act (owner, 2026-12-14): looking in after CAUGHT_AWAY_MS or more (less than
  // LONG_AWAY_MS, which has its own welcome hop), you find it busy in its favourite spot with its
  // pastime (character spot, pastime), until it notices you and comes over its own way (greeting):
  // eager rushes over with a hop, cool takes its time and perks, shy looks away first. Once per page
  // per pet. Not calm, busy, asleep, calling or an egg; the plain character (card-check's pin) has
  // none. The hello and the first look's lines wait for it (_greet: _free; _sayQueued: caughtUntil).
  _caught(s) {
    if (s.caughtTried || !s.species || !s.pet || !this._channelHeard(s)) return;
    s.caughtTried = true;
    const c = this._character(s);
    const seen = this._seenBefore(s);
    const away = Date.now() - seen;
    if (!CAUGHT_PASTIMES.includes(c.pastime) || !CAUGHT_GREETINGS.includes(c.greeting)) return;
    if (calm() || !seen || away < CAUGHT_AWAY_MS || away >= LONG_AWAY_MS) return;
    if (!this._free(s) || this._eggMinutes(this._state(s, "sensor.life_stage")) !== null) return;
    const keep = c.pastime === "treasure" ? this._keepsake(s) : null;
    const pastime = c.pastime === "treasure" && !keep ? "watch" : c.pastime;
    const notice = CAUGHT_NOTICE_MS[c.greeting];
    const back = CAUGHT_BACK_MS[c.greeting];
    const gen = (s.caughtGen || 0) + 1;
    Object.assign(s, { caughtGen: gen, caughtUntil: Date.now() + notice + back, caught: { pastime, greeting: c.greeting } });
    this._moving(s, notice + back);
    const live = () => s.caughtGen === gen && !s.scene && !s.asleep && !s.calling &&
      !this._owned(s) && !s.power && !s.linking && !s.screen.classList.contains("show-status");
    const end = () => this._drain(s, { group: "caught" });
    // Its spot: a persistent place, so `translate` (AGENTS.md, motion), off when it comes over.
    // ms: how long the move takes (0: at once); null: the pet's own transitions back.
    const x = Math.round(c.spot * CAUGHT_SPOT * s.screen.clientWidth);
    const box = s.screen.getBoundingClientRect();
    const body = s.pet.getBoundingClientRect();
    const place = (px, ms) => {
      s.pet.style.transition = ms == null ? "" : `translate ${ms}ms ease-in-out, rotate .2s ease-out, scale .25s steps(2)`;
      s.pet.style.translate = px ? `${px}px 0` : "";
      if (s.perch) {
        s.perch.style.transition = ms == null ? "" : `translate ${ms}ms ease-in-out`;
        s.perch.style.translate = s.pet.style.translate;
      }
    };
    place(x, 0);
    let prop = null;
    let heldSleepPose = false;
    let sleepUntil = 0;
    if (pastime === "doze") {
      const frames = s.framesOf?.("sleepy");
      if (frames?.length) {
        heldSleepPose = true;
        s.poseFrames = frames;
        sleepUntil = Date.now() + notice;
        s.poseUntil = sleepUntil;
        this._show(s, s.pet, frames[0]);
      }
    } else if (pastime === "watch") {
      this._look(s, notice - 100); // turned to the glass, looking out
    } else if (pastime === "chase") {
      prop = document.createElement("span");
      prop.className = "speck caught";
      s.screen.append(prop);
      this._later(s, 500, () => {
        if (!live()) return end();
        this._look(s, Math.max(300, notice - 700));
      }, { group: "caught" });
    } else if (pastime === "treasure") {
      prop = document.createElement("img");
      prop.className = "keepsake";
      prop.alt = "";
      prop.src = `${BASE}/ui/find_${s.worldKey}_${keep}.png?v=${VERSION}`;
      prop.style.left = `${Math.round(body.left - box.left + body.width * 0.74 + x)}px`;
      prop.style.bottom = `${Math.max(0, Math.round(box.bottom - body.bottom))}px`;
      s.screen.append(prop);
      this._animate(s, s.pet, "rock", 600); // admiring it; a second rock only if it ends before the notice's move
      if (notice >= 1600) this._later(s, 900, () => {
        if (!live()) return end();
        this._animate(s, s.pet, "rock", 600);
      }, { group: "caught" });
    }
    const done = () => {
      if (s.caughtGen !== gen) return;
      // Scene start asks for a snap before measuring the pet. Disable transitions through the
      // translate reset, flush that placement, then return control to the card's CSS.
      if (s.caughtSnap === gen) {
        s.pet.style.transition = "none";
        s.pet.style.translate = "";
        if (s.perch) {
          s.perch.style.transition = "none";
          s.perch.style.translate = "";
        }
        void s.pet.offsetWidth;
        s.pet.style.transition = "";
        if (s.perch) s.perch.style.transition = "";
        s.caughtSnap = 0;
      } else place(0, null);
      prop?.remove();
      if (heldSleepPose && s.poseUntil === sleepUntil) s.poseUntil = 0;
      s.caughtUntil = 0;
      s.caught = null;
    };
    const over = (ms) => {
      s.poseUntil = 0; // awake and looking at you
      if (prop) prop.classList.add("gone");
      place(0, ms);
    };
    // It notices you: each its own way over.
    this._later(s, notice, () => {
      if (!live()) return end();
      if (c.greeting === "eager") {
        over(back);
        this._animate(s, s.pet, "greethop", 1400);
      } else if (c.greeting === "cool") {
        over(back);
        this._later(s, back - 300, () => {
          if (!live()) return end();
          this._animate(s, s.pet, "perk", 320);
        }, { group: "caught" });
      } else {
        this._look(s, 500); // a look away, then over
        this._later(s, 600, () => {
          if (!live()) return end();
          over(back - 600);
        }, { group: "caught" });
        this._later(s, back - 300, () => {
          if (!live()) return end();
          this._animate(s, s.pet, "perk", 320);
        }, { group: "caught" });
      }
    }, { group: "caught" });
    this._later(s, notice + back + 50, done, { group: "caught", undo: done });
  }

  // The tip-off (birthday plan 4.4): the house says a birthday is 1-3 days off. Once a day per
  // device, not per count (a birthday changed that day can't say it twice), the day read off the
  // server's clock (never the browser's alone); only when your own countdown is not running,
  // never on a shared screen, never an egg.
  _houseTipOff(s, days) {
    if (!Number.isInteger(days) || days < 1 || days > 3 || sharedScreen() || s.egg) return;
    if (this._birthdayPrefs(s).days !== null || !this._hass.user?.id) return;
    const day = new Date(serverNow()).toDateString();
    if (!usedUpTo(`housetip-${s.ids?.device}-${this._hass.user.id}-${day}`, 1)) return;
    this._queue(s, houseTipOffLine(days), 4500, { personal: true });
  }

  // Kept moments that landed while nobody could see the card (_liveMoment), told once it is seen again.
  // With a first look due, that look's own catch-up tells them. Another tab may have said them by then:
  // the mark knows.
  _missedMoments(s) {
    const room = FIRST_LOOK_LINES - (s.queue?.length || 0);
    if (!s.missed || !s.lookedFirst || s.asleep || room <= 0) return;
    const said = this._seenRead(s.ids?.device)?.said ?? s.missed - 1; // no storage: from the first missed
    s.missed = undefined;
    for (const [text, at] of this._catchUp(s, said, room)) this._queue(s, text, 5000, { at });
  }

  // The first look at this pet on this device: what happened while you were
  // out, this morning's dream and today's wish (each once a day per device).
  _firstLook(s) {
    if (!this._channelHeard(s)) return; // the viewer's bond and wish first
    if (this._resumeHeld()) return; // fresh states first
    if (s.lookedFirst || !s.species || s.asleep || this._eggMinutes(this._state(s, "sensor.life_stage")) !== null) return;
    s.lookedFirst = true;
    s.missed = undefined; // in this look's catch-up
    followTextSweep(); // M1, again at each first look
    s.firstMoveAt = Date.now() + FIRST_MOVE_MS;
    s.openingDue = this._openingDue(s); // a slot's first look: the pet is mid-something from ~0 s (daily-variety 2)
    this._slowArm(s); // the day's first look: one slow surface 20-40 s in (daily-variety 4)
    s.glassDue = true; // the weather changed while you were away: _glassAway compares, once on show (daily-variety 4)
    const stage = this._state(s, "sensor.life_stage")?.attributes || {};
    const device = s.ids?.device;
    // At most FIRST_LOOK_LINES lines, in this order, the newest first; what doesn't fit isn't said
    // (the dream and wish come again at the next first look; the visit's notes
    // are budgeted on the server from what's queued here).
    const lines = [];
    const mark = this._seenRead(device);
    // The fresh-expand extras below (the cure, L10, the trick, the promise) leave a waiting
    // gift its slot (audit 2026-11-01b B1): the gift's place in the look stays as it was.
    const extras = FIRST_LOOK_LINES - (this._giftDue(s) ? 1 : 0);
    const home = (s.privateMoments || []).find((m) => m.type === "friend_home");
    const at = home && new Date(home.at).getTime();
    const homeWelcome = at && !sharedScreen() && Date.now() - at < FRIEND_WELCOME_MS && this._welcomeDue(s, at);
    // Back after two days or more (E8 A-a): a hop and a welcome first, the news before the
    // care misses, and no away note (this takes its slot). Once per return: seen is rewritten.
    // A close friend's own "welcome home" says it instead (one welcome, room for the news).
    const longAway = !!mark?.seen && Date.now() - mark.seen >= LONG_AWAY_MS;
    if (longAway) {
      if (!homeWelcome) lines.push([turnPick(WELCOME_BACK, `${device}|welcome`), 4500]);
      if (!calm()) this._animate(s, s.pet, "greethop", 1400);
    }
    if (homeWelcome) {
      // A close friend who came home while the card was closed: welcome them first.
      const bond = this._bond(s);
      const first = short(this._hass.user?.name?.trim().split(/\s+/)[0]);
      lines.push([`welcome home, ${(bond?.level >= BOND.nickname && bond.nickname) || first || "friend"}! ♥`, 5000]);
      if (HOME_WEATHER[home.weather]) lines.push([HOME_WEATHER[home.weather], 4500]);
    }
    // The day after your party (birthday plan 7.4): its thanks, once (the server's year, this device).
    if (lines.length < FIRST_LOOK_LINES && this._leftoversDue(s, "look-")) {
      // spent when said, not when queued: a card closed first says it next time (Luna, 7.4)
      lines.push([yourPartyLine(LEFTOVERS.look, this._birthdayName(s)), 5000, { then: () => this._leftoversFirst(s, "look-") }]);
    }
    let wishTold = false;
    // Kept milestones said nowhere here (the card was closed): once, as lines of
    // this look. A browser with no record yet starts from now, so a new one
    // never replays the house's history.
    if (typeof mark?.said === "number") {
      for (const [text, at, type] of this._catchUp(s, mark.said, FIRST_LOOK_LINES - lines.length, { news: longAway })) {
        lines.push([text, 5000, { at }]);
        if (type === "wish_granted") wishTold = true; // the today line won't tell it again
      }
    } else {
      this._seenWrite(device, { said: serverNow() });
    }
    // A week old (gaps-seams 1b): on a first look during its 8th day, once per pet and
    // generation on this browser.
    if (stage.age_days >= 7 && stage.age_days < 8 && lines.length < FIRST_LOOK_LINES && onceEver(`week-${device}-${stage.generation || 1}`)) {
      lines.push([this._pick(WEEK_OLD), 5000]);
    }
    const dreamt = s.house?.dream || stage.dream; // a show or song's, from the house
    // The hold ran out on states that may be yesterday's: no dream or wish this look (their
    // keys stay unused for the next).
    const stale = !!this._resumedAt;
    // The day after your party (plan 8.2): a party dream takes the dream's slot, spent when said (the
    // day's dream with it); then the year to go, only in a spare slot (one the gift doesn't need).
    if (this._leftoversDue(s, "dream-") && lines.length < FIRST_LOOK_LINES) {
      lines.push([LEFTOVERS.dream, 5000, { then: () => this._leftoversFirst(s, "dream-") && oncePerDay(`dream-${device}`) }]);
      if (lines.length < extras) lines.push([LEFTOVERS.year, 4500]);
    }
    const dreamLine = !stale && !this._leftoversDue(s, "dream-") && this._dreamText(s, dreamt);
    if (dreamLine && lines.length < FIRST_LOOK_LINES && oncePerDay(`dream-${device}`)) {
      lines.push([dreamLine, 5000]);
      if (dreamt.kind === "picked") this._dreamStoryTold(s, dreamt.pick); // its callback (F2)
    }
    const wish = !stale && stage.wish?.open !== false && !stage.wish?.granted && stage.wish && this._wishLine(stage.wish, s);
    if (wish && lines.length < FIRST_LOOK_LINES && oncePerDay(`wish-${device}`)) lines.push([this._wishSaid(s, stage.wish, wish), 5000, { type: "wish" }]);
    // The day after a cure seen here (E4 M-a): after the wish, before the away note.
    const cured = lines.length < extras && this._curedLine(s);
    if (cured) lines.push([cured, 4500, { cured: true }]);
    // A follow-up beat for the viewer (F1, E13, F5, F7), when their mine says one may wait:
    // its slot kept here, as the gift's (the reply is async), after the cure and before
    // the rest (FM Q2 A on the reconcile). A reply of {} leaves it unsaid.
    // A waiting gift keeps its own slot over it, as over the other fresh-expand extras.
    let follow = this._followWanted(s, "look") && lines.length < extras;
    const cap = FIRST_LOOK_LINES - (follow ? 1 : 0);
    const capExtras = extras - (follow ? 1 : 0);
    // What happened while you were out comes after what's new (fresh-moment 2, owner Q2).
    // From TODAY_FROM_HOUR, once a day here: a line about its day, in the away note's place.
    const today = !longAway && this._evening() && lines.length < cap && this._todayLine(s, wishTold);
    const seen = mark?.seen || 0;
    if (today && oncePerDay(`today-${device}`)) {
      this._todayTold(s); // its bit, so tomorrow's tells another (daily-variety 1)
      lines.push([today, 5000, { away: true, todayWish: Object.values(TODAY_WISH).includes(today) }]);
    }
    else if (!longAway && seen && Date.now() - seen >= AWAY_NOTE_AFTER_MS && lines.length < cap) {
      // Deeds D4: someone else's care since then, by name, takes the note's place (once a day here).
      const note = this._namedCare(s, seen) || this._awayNote(s, seen);
      if (note) lines.push([note, 5500, { away: true }]);
    }
    // A best friend's own screen, at most once a week (E8 B-a).
    const fav = lines.length < capExtras && this._favLine(s);
    if (fav) {
      lines.push([fav, 4500]);
      this._chirp(s, "win");
    }
    // An adult's new trick, the first look of the month it learns one (E8 LS-a).
    const trick = lines.length < capExtras && this._trickNew(s, stage);
    if (trick) {
      lines.push([turnPick(TRICK_LINES, `${device}|trick`), 4500]);
      s.trickSaid = new Date().toDateString(); // F7's payoff skips this look's (Q5 A)
      if (!calm()) this._later(s, 600, () => this._trickMove(s, trick));
      s.lookMoveAt = Date.now() + 600; // a slot's opening waits for it (_openingTick)
    }
    // A dream story told here 2-4 days ago, once (F2).
    const callback = !stale && lines.length < capExtras && this._dreamCallback(s);
    if (callback) lines.push([callback, 4500]);
    // The pet's own promise (F3): day 0 says it, day 4 (to 7) the payoff, with the move.
    const promise = lines.length < capExtras && this._promiseLook(s);
    if (promise) {
      lines.push([promise.line, 4500]);
      if (promise.move) {
        this._later(s, 600, () => this._promiseMove(s, promise.move));
        s.lookMoveAt = Date.now() + 600; // a slot's opening waits for it (_openingTick)
      }
    }
    // Last, and only if there is room: an adult on how it was raised, once a week.
    const raised = this._state(s, "sensor.life_stage")?.state === "adult" && UPBRINGING_LINES[stage.upbringing];
    if (raised && lines.length < cap && upbringingDue(device)) lines.push([raised, 5000]);
    // Then a gift waiting for the viewer (visitors v2 §5): its slot is kept here, as the
    // reply that says it is async; it wins over the missed visitor (review Q3).
    let gift = this._giftDue(s) && lines.length < cap;
    if (!gift && follow && this._giftDue(s) && lines.length < FIRST_LOOK_LINES) {
      follow = false; // the gift's place stays as it was: the beat waits for a later look
      gift = true;
    }
    const room = FIRST_LOOK_LINES - (gift ? 1 : 0) - (follow ? 1 : 0);
    // Very last, flavour: today's visitor came and went with nobody here to see it
    // (its window over, the day's visit flag unset). Said once, and the flag used up,
    // so the visit can't also play; only with room, so it never pushes a line out.
    // A day visitor on a day screen comes by live. Server-planned night visitors
    // save their flag for a replay on a dark screen.
    const missed = !this._visitorLate(s) && this._visitorMissed(s);
    if (missed && (missed.hours !== "night" || this._visitPlan(s) === undefined) &&
      lines.length < room && oncePerDay(`visit-${device}`, this._visitDay(s))) {
      const baby = this._babyStage(s) === "baby";
      // Their favourite, on their own screen, in its own line (opp #4).
      const fav = !baby && !sharedScreen() && s.mine?.fav_visitor === missed.id && FAVV_LINES.missed(missed.name);
      lines.push([baby ? "hi hi! ♪" : fav || missed.catchup || `a ${missed.name} came by today ♪`, 4500, { cls: FLAVOUR }]);
    }
    // The day's own beats (daily-variety 3, 3b): the slot's (the afternoon's), then the thought of the
    // day, by the one allocation rule (lookAllot): a free line at the end, else one extra line said once
    // the queue has drained. The afternoon's last resort and the thought share the day's key, so only
    // one of them plays a day. Each key is spent when its line is said, never when it's dropped.
    const beat = this._afternoonBeat(s, lines, stale);
    const { inline, extra } = lookAllot(lines.length, room, [beat, !beat?.day && this._thoughtWant(s)]);
    for (const w of inline) lines.push([w.text, w.ms, this._beatOpts(s, w)]);
    s.lookExtra = extra ? { text: extra.text, ms: extra.ms, opts: this._beatOpts(s, extra), made: Date.now() } : null;
    s.lookOwn = { inline: inline.map((w) => w.id), extra: extra?.id || null }; // what was allotted (card-check, the probe)
    for (const [text, ms, opts] of lines.slice(0, FIRST_LOOK_LINES)) this._queue(s, text, ms, opts);
    // A missed visitor comes by right after this look's first line, not after them
    // all (fresh-moment 3, review s2622 #7): _visitorTick starts it once the queue is down
    // to the rest and the line on show is done.
    s.lateVisit = this._visitorLate(s) ? { left: Math.max(Math.min(lines.length, FIRST_LOOK_LINES) - 1, 0), made: Date.now() } : null;
    s.giftAgain = false; // this look is the one a tab coming back would have had
    if (gift) this._giftTake(s);
    if (follow) this._followFetch(s);
  }

  // --- The day's own beats (daily-variety 3, 3b) --------------------------------------

  // The afternoon's beat, at the first look of the afternoon on this device (`beat-afternoon-<device>`,
  // spent when said): the first that applies of a find from today waiting in the basket, a moment
  // from today this device hasn't told (as a bit), the day's wish if its mention hasn't come (in its
  // own words), and last the type's afternoon line, which shares the day's key with the thought (3b).
  // Nothing this look already says. A want ({id, text, ms, keys, type?, then?, day?}) or null.
  _afternoonBeat(s, lines, stale = false) {
    const device = s.ids?.device;
    const key = `beat-afternoon-${device}`;
    if (this._daySlot() !== "afternoon" || usedToday(key)) return null;
    const life = this._state(s, "sensor.life_stage");
    const grown = life?.state === "teen" || life?.state === "adult";
    const want = (branch, text, more = {}) => ({ id: `afternoon:${branch}`, text, ms: 4500, ...more, keys: [key, ...(more.keys || [])] });
    // 1. A find that came today (house.basket_today: an older server sends none, an older save's entry
    // has no day) and still waits in the basket. A child (no name for it: the basket says no ids) skips it.
    // basket_day is the day HA counted for; a browser whose own date differs (another time zone, or
    // the count from before midnight) skips the branch rather than call another day's find today's.
    const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const sameDay = !s.house?.basket_day || s.house.basket_day === ymd(new Date());
    if (s.house?.basket_today > 0 && sameDay && this._basketCount(s) > 0) {
      const baby = this._babySet(s, "find");
      const text = grown ? this._fresh(s, "afternoon|find", AFTERNOON_LINES.find) : baby && pick(baby);
      if (text) return want("find", text, { then: () => this._later(s, BASKET_GLANCE_MS, () => this._basketGlance(s)) });
    }
    // 2. A moment from today, as the today line words it, that neither this look nor this device has told.
    if (grown) {
      const told = lines.map(([text]) => text).join("\n");
      const bit = this._dayBits(s, new Date().setHours(0, 0, 0, 0), false).find((b) => b !== "napped" &&
        b !== "got my wish" && !b.startsWith("found ") && !told.includes(b) && !usedToday(this._bitKey(s, b)) &&
        [...AFTERNOON_LINES.bit(b)].length <= 40);
      if (bit) return want("bit", AFTERNOON_LINES.bit(bit), { keys: [this._bitKey(s, bit)] });
    }
    // 3. The day's wish, said now if its mention hasn't come (it comes 10-15 min into a page) and this
    // look doesn't say it; spends the mention, so it doesn't come twice. Told here already today: in
    // tomorrow's turn of its words (W-a's turns never give the same two days running), not this morning's.
    const wish = life?.attributes?.wish;
    const line = !stale && wish && wish.open !== false && !wish.granted && !usedToday(`wishmention-${device}`) &&
      !lines.some(([, , opts]) => opts?.type === "wish") && this._wishLine(wish, s);
    if (line) {
      const told = usedToday(`wish-${device}`);
      const text = this._wishSaid(s, wish, line, told ? new Date(turnNow().getTime() + 864e5) : undefined);
      return want("wish", text, { keys: [`wishmention-${device}`], type: "wish" });
    }
    // 3b. The little project (daily-variety 7a), out on the floor today and on show now (_projectSync's
    // s.projectOn): how it is coming along. Teens and adults; after the wish, so it never pushes that back.
    const project = grown && s.projectOn && AFTERNOON_LINES.project?.[s.projectOn.id];
    if (project) return want("project", project);
    // 4. The type's afternoon line, on a day the thought hasn't been said here (one or the other).
    const type = this._persona(s);
    const day = `thought-${device}`;
    if (type?.afternoon?.length && !usedToday(day)) {
      return want("type", turnPick(type.afternoon, `${device}|afternoon`), { keys: [day], day: true });
    }
    return null;
  }

  // The thought of the day (3b): a teen's or adult's, once a day on this device (`thought-<device>`,
  // the afternoon's last resort's key too). Babies and children have none. A want or null.
  _thoughtWant(s) {
    const type = this._persona(s);
    const key = `thought-${s.ids?.device}`;
    if (!type?.thought?.length || usedToday(key)) return null;
    const born = this._state(s, "sensor.life_stage")?.attributes?.hatched_on || s.ids?.device;
    const text = thoughtPick(type.thought, DAY_THOUGHTS, `${born}|thought`);
    return text ? { id: "thought", text, ms: 4500, keys: [key] } : null;
  }

  // A told bit's once-key (the afternoon's beat writes it, the evening's today line reads it): a hash,
  // never the bit's text (a house moment's words stay off storage).
  _bitKey(s, bit) {
    return `toldbit-${s.ids?.device}-${turnHash(bit)}`;
  }

  // A want's queue options: spent when said (then), dropped unsaid if another look said it first (still).
  _beatOpts(s, w) {
    return {
      type: w.type,
      still: () => w.keys.every((k) => !usedToday(k)),
      then: () => {
        w.keys.forEach((k) => oncePerDay(k));
        w.then?.();
      },
    };
  }

  // The look's one extra line (lookAllot's), once its queue has drained and the pet is free: no
  // question, no follow-up or gift on its way, nothing on show. Dropped after LOOK_EXTRA_MS (a look
  // that's long over), unspent.
  _lookExtraTick(s) {
    const x = s.lookExtra;
    if (!x) return;
    if (Date.now() - x.made > LOOK_EXTRA_MS) {
      s.lookExtra = null;
      return;
    }
    if (s.queue?.length || s.asking || s.following || s.gifting || this._questionOn(s) || !this._free(s)) return;
    s.lookExtra = null;
    this._queue(s, x.text, x.ms, x.opts);
  }

  // The find beat's glance: over to the basket (it sits at the right) and back, as the basket opening;
  // BASKET_GLANCE_MS after its line comes, once the line's perk (_sayLine) is done: one move at a time.
  _basketGlance(s) {
    if (calm() || !this._freeBody(s) || this._petOneShot(s) || !this._basketShows(s)) return;
    this._hold(s, s.pet, "wander-r", 2200, { remove: ["wander-r", "look"] });
    this._moving(s, 3100);
  }

  // --- Follow-ups (fresh-expand F1, E13) ------------------------------------------
  // The viewer's own: never on a shared screen. The text they type is sent once over the
  // websocket (never a service, so never on the bus), said back only in the reply to
  // them, and written as text. Nothing of it is kept in this browser.

  // at: "look" (a first look, a tab's return, the evening) or "picker" (F6); only when
  // the viewer's own mine says a beat may wait there today.
  _followWanted(s, at = "look") {
    return !sharedScreen() && !!this._hass?.user && !!s.ids?.["sensor.life_stage"] && !s.following &&
      Array.isArray(s.mine?.follow_at) && s.mine.follow_at.includes(at);
  }

  // One virtual_pet/follow: the server marks the beat said for this person (their other
  // screens get {}). An older server has no command: nothing is said.
  async _followFetch(s, at = "look") {
    const entity = s.ids?.["sensor.life_stage"], viewer = this._hass?.user?.id;
    if (!this._followWanted(s, at)) return null;
    const clock = this._followClock(s);
    // Audit 0.43.0 F-01: an evening's "how did it go?" would take the open question's
    // answer (and may not show): wait for a later tick, not consumed.
    if (at === "look" && clock.eve && (s.asking || this._owned(s))) return null;
    s.following = true;
    let reply = null;
    try {
      // The picker only reads a game's beat; _followShown marks it once the player can see it.
      reply = await this._hass.callWS({ type: "virtual_pet/follow", entity_id: entity, at, ...(at === "picker" && { hold: true }) });
      // F-02: the evening is tried once a day, but only once the server has answered.
      // A deferred evening (the server's open question first) isn't tried yet.
      if (at === "look" && clock.eve && !reply?.deferred) s.followEve = clock.day;
      else if (at === "look" && clock.eve) s.followRetry = Date.now() + FOLLOW_RETRY_MS;
    } catch (err) {
      reply = null; // an older server: no follow-ups; a failed call tries again later
      if (at === "look" && clock.eve) s.followRetry = Date.now() + FOLLOW_RETRY_MS;
    }
    s.following = false;
    if (!reply?.kind || sharedScreen() || s.ids?.["sensor.life_stage"] !== entity ||
        this._hass?.user?.id !== viewer) return null; // a reply for someone who has since switched away is dropped
    if (at === "picker") return reply; // F6: the picker says it
    // Audit s2635 H1: a big day's evening is its "how did it go?" (opp #1), asked in this
    // slot with how_day's buttons; the plain evening line only when an ask can't show.
    if (reply.ask === "big_how" && !s.asking && !this._owned(s)) {
      const it = this._followIt(reply);
      s.asking = true;
      (s.queue ??= []).push({ text: it ? BIG_DAY.howText(it) : BIG_DAY.how, ms: ASK_MS, ask: true, cls: KEPT, perk: true,
        then: () => this._ask(s, "big_how", entity) });
      return reply;
    }
    // F7: one trick line a look: LS-a's monthly one said here today wins (Q5 A).
    if (reply.kind === "trick" && s.trickSaid === new Date().toDateString()) return null;
    const line = this._followLine(s, reply);
    if (!line) return null;
    const soft = reply.kind === "soft";
    const move = reply.kind === "trick" && this._trickToShow(s);
    if (move) s.followTrick = { move, day: new Date().toDateString() }; // in its idle moves today
    this._queue(s, line, 5000, {
      personal: true, type: "follow", still: () => !sharedScreen(),
      then: soft && !calm() ? () => this._bondHearts(s) : move && !calm() ? () => this._trickMove(s, move) : undefined,
    });
    return reply;
  }

  // F7: a trick the pet hasn't learned yet (a teen's first; an adult's next), or null.
  _trickToShow(s) {
    const st = this._state(s, "sensor.life_stage");
    const learned = st?.state === "adult" ? tricksBy(trickMonth(st.attributes?.age_days)) : [];
    return TRICKS.find((t) => !learned.includes(t)) || null;
  }

  // The day and whether it is the evening, by Home Assistant's clock (audit 0.43.0 F-03):
  // the server decides the beats by it, so the gate and the daily marker follow it. An
  // older server sends none: this browser's clock, as before.
  _followClock(s) {
    const m = s.mine;
    if (typeof m?.follow_day === "string" && typeof m.follow_evening === "boolean") {
      return { day: m.follow_day, eve: m.follow_evening };
    }
    const now = new Date();
    return { day: now.toDateString(), eve: now.getHours() >= FOLLOW_EVENING_HOUR };
  }

  // Once at the first tick from FOLLOW_EVENING_HOUR on a day (a big day's evening beat).
  _followEvening(s) {
    const clock = this._followClock(s);
    if (!s.lookedFirst || s.asleep || !clock.eve) return;
    if (s.followEve === clock.day || !this._followWanted(s) || !this._channelHeard(s)) return;
    if (s.queue?.length || s.asking || this._owned(s)) return; // the first look's lines first: a fourth would crowd them
    if (s.followRetry && Date.now() < s.followRetry) return; // a deferred or failed try waits, not every tick
    this._followFetch(s);
  }

  // A beat's line: E13's soft morning (the type's 2 and the shared 4; a baby's own), or
  // a big day's morning or evening, with their words or the type's and the shared 3.
  _followLine(s, reply) {
    const device = s.ids?.device;
    const type = PERSONA[this._typeKey(s)] || {};
    if (reply.kind === "soft") {
      const baby = this._babySet(s, "soft");
      return baby ? pick(baby) : turnPick([...(type.soft || []), ...SOFT_MORNING], `${device}|soft`);
    }
    if (reply.kind === "big_day" && (reply.beat === "morning" || reply.beat === "evening")) {
      const am = reply.beat === "morning";
      const it = this._followIt(reply);
      const salt = `${device}|bigday|${reply.beat}`;
      if (it) return turnPick(am ? BIG_DAY.amText : BIG_DAY.pmText, salt)(it);
      return turnPick([...((am ? type.bigday_am : type.bigday_pm) || []), ...(am ? BIG_DAY.am : BIG_DAY.pm)], salt);
    }
    if (reply.kind === "weekend" && reply.beat === "monday") {
      const it = this._followIt(reply);
      return it ? turnPick(WEEKEND.monText, `${device}|weekend`)(it) : turnPick(WEEKEND.mon, `${device}|weekend`);
    }
    if (reply.kind === "trick" && reply.beat === "shown") return turnPick(TRICK_ASK.shown, `${device}|trickshown`);
    return null;
  }

  // Their words for this beat: this browser's own copy (it typed them), else the server's
  // on a phone or the app only (owner Q2 A); else none, and the plain line is said.
  _followIt(reply, server = true) {
    const user = this._hass?.user?.id;
    const own = user && followTextRead(user, reply.kind);
    if (own) return cleanTyped(own);
    return server && phoneLike() ? cleanTyped(reply.text) : null;
  }

  // A follow-up answer, fire and forget: only to a server that takes them, never on a
  // shared screen, never stashed or retried. shared: false, so the server may keep a game
  // pick or a great day in their memory (memory plan R3, M1 B1), or a big day's tag (M2).
  _sendFollow(s, entity, question, answer, text = null, day = null, tag = null) {
    if (!this._followOk || sharedScreen() || !entity) return Promise.resolve(false);
    const msg = { type: "virtual_pet/answer", entity_id: entity, question, answer, shared: false };
    if (text) msg.text = text;
    if (day) msg.day = day; // the big day's (opp #2)
    if (tag) msg.tag = tag; // memory plan M2: one fixed-list tag, on the one "yes"
    return this._hass.callWS(msg).then((r) => r || true, () => false);
  }

  // After a big day's "yes": "what is it?", then one input with "ok" and "skip". However
  // it ends (ok, skip, empty, the time, a slide switch, the tab hiding) the "yes" is sent
  // once, with the text only if there is one, and the tag (step.tag) only if one was picked.
  _askTextStart(s, entity, kind = "big_day", day = null) {
    if (!this._followOk || sharedScreen()) {
      this._sendFollow(s, entity, kind, "yes", null, day);
      return;
    }
    const step = s.textStep = { entity, kind, day, sent: false, until: Date.now() + ASK_MS * 2 };
    s.asking = true;
    (s.queue ??= []).push({ text: BIG_DAY.what, ms: ASK_MS, ask: true, cls: KEPT, perk: true, then: () => this._askText(s, step) });
  }

  _askText(s, step) {
    if (s.textStep !== step || s.ids?.["sensor.life_stage"] !== step.entity || sharedScreen()) {
      this._askTextEnd(s);
      return;
    }
    s.screen.querySelector(".askday")?.remove();
    // Someone is using the box: its time starts again at each letter and each tag (UX audit 2026-12-23,
    // U7). It used to close 60 s after it opened, mid-word, and the words were dropped.
    step.keep = () => {
      if (s.textStep !== step || step.sent) return;
      step.until = Date.now() + ASK_MS + 1000;
      this._later(s, ASK_MS, () => this._askTextEnd(s), { key: "ask.text" }); // the same key: it replaces the last
      this._askTextLine(s);
    };
    const box = document.createElement("div");
    box.setAttribute("role", "group");
    // Nothing typed here reaches the screen behind, or HA's own shortcuts (e, c, a, m).
    for (const type of ["click", "change", "pointerdown", "pointerup", "keydown", "keyup", "keypress"]) {
      box.addEventListener(type, (e) => e.stopPropagation());
    }
    // Memory's tags come first, with the screen to themselves, then the field (UX audit 2026-12-23,
    // U12, the owner's pick: nine chips beside the field were 26 px high with 11 px words). `phase`
    // is "text" once a tag, or "no tag", has been tapped; with no chips to show it is the field at once.
    const tags = step.phase === "text" ? null : this._tagChips(s, step);
    if (tags) {
      step.viaTags = true;
      box.className = "askday asktext tagpick";
      box.setAttribute("aria-label", MEMORY_TAG_CHIPS.q);
      box.append(...tags);
      s.screen.append(box);
      this._askPlace(s, box);
      // Where the chips' prompt would cover the pet's "what is it?", or squeeze the chips (300 and
      // 330 px), it goes (FM s2784 Q3); the chip row's own label still says it to a screen reader.
      if (box.classList.contains("tight") || covers(tags[0], s.bubble)) {
        tags[0].hidden = true;
        this._askPlace(s, box);
      }
      // Still squeezed (330 px): a pixel off each chip and gap lets three rows of 43 in, before
      // _askPlace's own tight fit, which is the 300 px screen's.
      if (box.classList.contains("tight")) {
        box.classList.add("snug");
        this._askPlace(s, box);
      }
    } else {
      box.className = "askday asktext";
      box.setAttribute("aria-label", BIG_DAY.what);
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = FOLLOW_TEXT_MAX;
      input.autocomplete = "off";
      input.value = step.typed || ""; // what was typed before a look back at the tags
      input.setAttribute("enterkeyhint", "done");
      input.setAttribute("aria-label", BIG_DAY.what);
      const ok = document.createElement("button");
      ok.textContent = "ok";
      const skip = document.createElement("button");
      skip.textContent = "skip";
      ok.addEventListener("click", () => this._askTextEnd(s, cleanTyped(input.value), true));
      skip.addEventListener("click", () => this._askTextEnd(s, null, true));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") this._askTextEnd(s, cleanTyped(input.value), true);
      });
      input.addEventListener("input", step.keep);
      if (step.viaTags) box.append(this._tagBack(s, step, input));
      box.append(input, ok, skip);
      s.screen.append(box);
      this._askPlace(s, box);
    }
    step.box = box;
    step.until = Date.now() + ASK_MS + 1000;
    this._later(s, ASK_MS, () => this._askTextEnd(s), { key: "ask.text" });
    this._askTextLine(s);
  }

  // The pet's "what is it?" stays up for as long as the tags or the field under it do (UX second
  // pass 2026-12-23, V5). The line had a minute of its own, from when it was asked: the time on the
  // tags came out of it, and a field kept open by typing outlived its question. Each tag, each
  // letter and each tick renews it; once another line is done, the tick says it again.
  _askTextLine(s) {
    const step = s.textStep;
    if (!step?.box || step.sent) return;
    const now = Date.now();
    if (askTextOn(s)) {
      s.sayUntil = Math.max(s.sayUntil || 0, step.until);
      return;
    }
    if (s.sayUntil > now || s.queue?.some((q) => q.ask && q.text === BIG_DAY.what)) return; // a line on show, or it is on its way back
    this._write(s, BIG_DAY.what, Math.max(0, step.until - now), KEPT);
    s.sayEntry = { text: BIG_DAY.what, ms: ASK_MS, ask: true, cls: KEPT, shownAt: now };
  }

  // The picked tag over the field, on a row of its own: a tap goes back to the tags to change it,
  // and what was typed is kept (U12).
  _tagBack(s, step, input) {
    const label = step.tag ? MEMORY_TAG_CHIPS.labels[step.tag] : MEMORY_TAG_CHIPS.none;
    const row = document.createElement("div");
    row.className = "tagrow";
    const back = document.createElement("button");
    back.className = "tag tagback";
    back.textContent = `‹ ${label}`;
    back.setAttribute("aria-label", `${MEMORY_TAG_CHIPS.change}: ${label}`);
    back.addEventListener("click", () => {
      if (step.sent) return;
      const keyed = this.shadowRoot?.activeElement === back;
      step.typed = input.value;
      step.phase = "tags";
      this._askText(s, step);
      if (keyed) step.box?.querySelector('button.tag[aria-pressed="true"]')?.focus({ preventScroll: true });
    });
    row.append(back);
    return row;
  }

  // Memory's tag chips (plan M2, FM s2782 Q2), the text step's first screen (U12): the prompt, then
  // "no tag" and the eight tags, the one picked so far pressed. A tap picks it into step.tag ("no
  // tag": none) and goes on to the field. Only while their memory is on, this pet allows it and the
  // screen is their own; else null, and the step is the field alone, as it ever was.
  _tagChips(s, step) {
    if (!this._mineSwitch(s, "memory_on", this._memoryOn) || !this._mineSwitch(s, "memory_allowed", s.memoryAllowed) ||
      sharedScreen()) return null;
    const prompt = document.createElement("div");
    prompt.className = "tagq";
    prompt.textContent = MEMORY_TAG_CHIPS.q;
    const row = document.createElement("div");
    row.className = "tags";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", MEMORY_TAG_CHIPS.q);
    const chips = [["", MEMORY_TAG_CHIPS.none], ...Object.entries(MEMORY_TAG_CHIPS.labels)].map(([key, label]) => {
      const chip = document.createElement("button");
      chip.className = "tag";
      chip.dataset.tag = key;
      chip.textContent = label;
      chip.setAttribute("aria-label", label);
      chip.setAttribute("aria-pressed", String(key === (step.tag || "")));
      return chip;
    });
    row.addEventListener("click", (e) => {
      const chip = e.target.closest("button.tag");
      if (!chip || step.sent) return;
      const keyed = this.shadowRoot?.activeElement === chip;
      step.tag = chip.dataset.tag || null;
      step.phase = "text";
      this._tapped(chip, s, { perk: false });
      this._askText(s, step); // the field, its time starting again (U7)
      if (keyed) step.box?.querySelector("input")?.focus({ preventScroll: true }); // a keyboard's next move is to type
    });
    row.append(...chips);
    return [prompt, row];
  }

  _askTextEnd(s, text = null, said = false) {
    const step = s.textStep;
    if (!step || step.sent) return;
    step.sent = true;
    s.textStep = null;
    step.box?.remove();
    this._stop(s, { key: "ask.text" });
    s.asking = false;
    if (s.queue?.length) s.queue = s.queue.filter((q) => q.text !== BIG_DAY.what || !q.ask);
    // The question goes with its field (UX second pass 2026-12-23, V6): after an app or pet switch,
    // or an ok the server was slow to answer, it stayed up with nothing to answer it. The next tick
    // says the mood's line.
    if (askTextOn(s)) this._write(s, "", 0);
    // "I'll remember" only once the server kept it (a step ending past midnight is refused).
    const kind = step.kind || "big_day";
    const user = this._hass?.user?.id;
    // A send the server never answers gives up after CALL_DEADLINE_MS, as a care call does (V6):
    // before, nothing was said at all.
    const send = () => {
      const target = {};
      const late = new Promise((resolve) => {
        const expire = () => resolve(SEND_LATE);
        this._later(s, CALL_DEADLINE_MS, expire, { target, undo: expire });
      });
      return Promise.race([this._sendFollow(s, step.entity, kind, "yes", text, step.day, step.tag), late]).then((reply) => {
        this._stop(s, { target }); // answered: its deadline goes
        return reply;
      });
    };
    const slipped = () => {
      if (s.ids?.["sensor.life_stage"] === step.entity) this._line(s, MINE, "hm, that one slipped away ♪", 3500, { write: true });
    };
    const kept = (ok) => {
      if (ok && text && user && typeof ok.until === "string") followTextKeep(user, kind, text, ok.until);
      else if (ok && user) followTextKeep(user, kind, "", "0000-00-00"); // no words: an old copy goes
      if (ok && said && s.ids?.["sensor.life_stage"] === step.entity) this._line(s, MINE, BIG_DAY.kept, 3500);
    };
    send().then((ok) => {
      if (ok === SEND_LATE) {
        // No answer in 10 s: a second send would wait as long. Words are said to be lost; a bare
        // "yes" stays quiet, as it does when it is refused.
        if (text) slipped();
        return;
      }
      if (ok || !text) {
        kept(ok);
        return;
      }
      // Typed words that did not arrive: sent once more, as an answer is (ANSWER_RETRY_MS), and if they
      // are lost the pet says so, in the lost answer's own line. Before, nothing was said (U7).
      this._later(s, ANSWER_RETRY_MS, () => send().then((again) => {
        const got = again === SEND_LATE ? false : again;
        kept(got);
        if (!got) slipped();
      }));
    });
  }

  // --- Gifts (plan visitors v2 §5) ----------------------------------------------
  // Only the viewer's own `mine.gift`, never on a shared screen (there it waits), and
  // nothing of it in localStorage. Said at a first look, or when the tab comes back
  // after being hidden at least AWAY_NOTE_AFTER_MS (owner Q1); never while watching.

  _giftDue(s, birthday = false) {
    if (!findsShown() || !s.mine?.gift || sharedScreen() || s.gifting) return false;
    if (birthday) return s.mine.birthday_gift === true;
    // On a birthday, the coordinator names the present before we take it.
    return !s.mine.birthday_gift &&
      !(typeof s.mine.birthday_due === "boolean" && this._yourPartyOn(s));
  }

  _birthdayGiftTick(s) {
    if (!this._yourPartyOn(s) || !findsShown()) return false;
    const birthday = this._birthdayPrefs(s);
    if (birthday.due && !this._birthdayShown(s, birthday.until)) return false;
    const reveal = s.mine?.birthday_reveal;
    if (reveal) {
      if (this._birthdayPresentInView(s, reveal) || !this._birthdayCanSpeak(s) ||
        s.queue?.some((q) => q.opts?.presentToken === reveal.token)) return false;
      this._queueBirthdayPresent(s, reveal);
      return false;
    }
    if (!s.mine?.birthday_gift) return false;
    const elapsed = Date.now() - (s.birthdayGiftAt || 0);
    if (s.gifting) return elapsed < BIRTHDAY_HOLD_MS;
    if (elapsed < BIRTHDAY_REPLY_MS || !this._giftDue(s, true) || !this._birthdayCanSpeak(s)) return false;
    s.birthdayGiftAt = Date.now();
    this._giftTake(s, Object.hasOwn(s.mine, "birthday_reveal"));
    return true;
  }

  _birthdayPresentInView(s, reveal) {
    const { token } = reveal;
    if (s.birthdayPresentAck?.token === token) {
      const ack = s.birthdayPresentAck;
      const id = s.ids?.["sensor.life_stage"];
      if (!id || ack.done || ack.retryAt > Date.now()) return true;
      ack.retryAt = Date.now() + BIRTHDAY_REPLY_MS;
      this._hass.callWS({ type: "virtual_pet/collect", entity_id: id, shared: false, present_shown: token })
        .then(() => { ack.done = true; }).catch(() => {});
      return true;
    }
    const pop = s.giftPop;
    if (pop?.presentToken !== token) return false;
    const img = pop.el.firstChild;
    if (img.complete && img.naturalWidth > 0 && !this._has(s, { key: "birthday.reveal" })) {
      this._birthdayAfterPaint(s, "birthday.reveal", () => {
        if (s.giftPop !== pop || s.mine?.birthday_reveal?.token !== token || !this._yourPartyOn(s)) return;
        s.birthdayPresentAck = { token };
        this._birthdayPresentInView(s, reveal);
      });
    }
    return true;
  }

  // The take: one virtual_pet/collect {gift}, and only a non-empty reply speaks (another
  // screen of the same person may have taken it: {gift: null}). The reply alone decides:
  // the server's push of mine.gift = null to this screen arrives before it. An error (an
  // older server, or `shared`) is no gift.
  async _giftTake(s, resumable = false) {
    const entity = s.ids?.["sensor.life_stage"];
    if (!entity || !this._hass || !findsShown()) return;
    s.gifting = true;
    const epoch = s.giftEpoch = (s.giftEpoch || 0) + 1;
    let gift = null;
    try {
      const reply = await this._hass.callWS({ type: "virtual_pet/collect", entity_id: entity, gift: true, shared: false });
      gift = reply?.gift || null;
    } catch (err) {
      console.warn("hatch-pet-card: the gift", err?.message || err);
    }
    if (s.giftEpoch !== epoch || s.ids?.["sensor.life_stage"] !== entity) return; // dropped meanwhile
    s.gifting = false;
    // A resumable present is queued from the stored receipt in the private
    // channel. The response remains compatible with ordinary gift callers.
    if (resumable) return;
    const find = gift && typeof gift.world === "string" && findOf(this._worlds, gift.world, gift.id);
    if (!find || sharedScreen()) return; // one this card doesn't know: nothing
    const g = { id: find.id, world: gift.world };
    const still = () => !sharedScreen();
    if (this._yourPartyOn(s)) {
      this._queueBirthdayPresent(s, g, find);
      return;
    }
    this._queue(s, this._giftLine(s, find), GIFT_LINE_MS, {
      type: "gift", still, then: () => this._giftPop(s, g),
    });
  }

  _queueBirthdayPresent(s, gift, find = findOf(this._worlds, gift.world, gift.id)) {
    if (!find) return;
    const { token } = gift;
    const still = () => !sharedScreen() && (!token || s.mine?.birthday_reveal?.token === token);
    this._queue(s, yourPartyLine(PARTY_PRESENT, this._birthdayName(s)), PRESENT_OPEN_MS, {
      type: "gift", birthday: true, presentToken: token, still: () => still() && this._yourPartyOn(s),
      then: () => this._giftPop(s, gift, true),
    });
    this._queue(s, this._giftLine(s, find), GIFT_LINE_MS, {
      type: "gift", birthday: true, presentToken: token, still, then: () => {
        this._giftPop(s, gift);
        if (token && s.giftPop) s.giftPop.presentToken = token;
        if (this._yourPartyOn(s)) this._confetti(s);
        this._chirp(s, "win");
      },
    });
  }

  // V5 for an ordinary find, V6 for a gift-only one, V7 (BABY.gift) for a baby.
  _giftLine(s, find) {
    const normal = !find.gift_only ? GIFT_LINES.find(find.name)
      : GIFT_MADE.includes(find.id) ? GIFT_LINES.made : GIFT_LINES.found;
    const baby = this._babySet(s, "gift");
    return baby ? pick(baby) : normal;
  }

  // The gift pops up above the pet as its line is said (a reveal's look, with no basket,
  // the basket left as it is, no sparkle); still under reduced motion. Gone with the line.
  // `wrapped`: the present's box (birthday plan 8.3), for its own line's time; the find comes after.
  _giftPop(s, g, wrapped = false) {
    this._giftPopEnd(s);
    if (sharedScreen() || !s.screen) return;
    const el = document.createElement("div");
    el.className = this._yourPartyOn(s) ? "reveal gift party" : "reveal gift";
    el.innerHTML = '<img class="rf" alt="">';
    const img = el.firstChild;
    img.src = wrapped ? `${BASE}/ui/party_present.png?v=${VERSION}` : `${BASE}/ui/find_${g.world}_${g.id}.png?v=${VERSION}`;
    img.dataset.find = `${g.world}/${g.id}`;
    if (!calm()) img.classList.add("pop");
    s.screen.append(el);
    const ms = wrapped ? PRESENT_OPEN_MS : GIFT_LINE_MS;
    const until = Date.now() + ms;
    const P = s.giftPop = { el, until };
    this._later(s, ms, () => this._giftPopEnd(s), { key: "gift.pop" });
    if (!(s.flairUntil > until)) s.flairUntil = P.until; // a pat wiggles; nothing else starts
    if (!(s.visitUntil > until)) s.visitUntil = P.until;
  }

  // The pop gone (its line's time is up, or the slide's gift is dropped).
  _giftPopEnd(s) {
    const P = s.giftPop;
    if (P) {
      s.giftPop = null;
      this._stop(s, { key: "gift.pop" });
      P.el.remove();
      if (s.flairUntil === P.until) s.flairUntil = 0;
      if (s.visitUntil === P.until) s.visitUntil = 0;
    }
  }

  // The gift's state on a slide forgotten: the pop, its line, and a take still on its
  // way (its reply is dropped). On a shared screen, another pet, or the card leaving.
  _dropGift(s) {
    this._giftPopEnd(s);
    s.giftEpoch = (s.giftEpoch || 0) + 1;
    s.gifting = false;
    s.birthdayGiftAt = 0;
    s.birthdayPresentAck = null;
    this._stop(s, { key: "birthday.reveal" });
    if (s.queue?.length) s.queue = s.queue.filter((q) => q.type !== "gift");
  }

  // Owner Q1: the tab came back after being hidden at least AWAY_NOTE_AFTER_MS, and a
  // gift waits: taken now, under the first look's own conditions (each tick until they
  // hold, for the slide on show). A first look in between uses it up.
  _giftReturn(s) {
    if (!s.giftAgain || !s.lookedFirst || !this._channelHeard(s)) return;
    if (!s.species || s.asleep || this._eggMinutes(this._state(s, "sensor.life_stage")) !== null) return;
    s.giftAgain = false;
    if (this._giftDue(s)) this._giftTake(s);
    if (this._followWanted(s)) this._followFetch(s); // F1: a beat may be due now
  }

  // Each "came home" is welcomed once in this browser, by any pet (seen live,
  // or at the next look).
  // This pet's own entry on the integration page, as HA's frontend opens it after a config
  // flow; the plain integration page when the device carries no entry id.
  _petEntryPath(s) {
    const entry = this._hass.devices?.[s.ids?.device]?.config_entries?.[0];
    return `/config/integrations/integration/virtual_pet${entry ? `#config_entry=${entry}` : ""}`;
  }

  _welcomeDue(s, at) {
    const key = `hatch-welcomed-${this._hass.user?.id}`;
    try {
      // Each pet reports the same arrival a moment apart: one welcome for it.
      if (Number(localStorage.getItem(key) || 0) + WELCOME_SAME_ARRIVAL_MS >= at) return false;
      localStorage.setItem(key, String(at));
    } catch (err) {
      // no storage: once per page load
    }
    return true;
  }

  // Today's wish in the pet's words and short: [line, status text], or null.
  // One aimed at the viewer (their own "mine") speaks to them; everyone else,
  // and every shared screen, sees the plain wish.
  _wishLine(wish, s) {
    if (!WISHES[wish.kind]) return null;
    if (!this._aimedAtMe(wish, s)) return WISHES[wish.kind];
    const bond = this._bond(s);
    const aimed = WISHES_FOR[wish.kind];
    return [withName(aimed[0], bond?.level >= BOND.nickname ? bond.nickname : null), aimed[1]("you")];
  }

  _aimedAtMe(wish, s) {
    return !!(WISHES_FOR[wish.kind] && s.mine?.wish_for_you && !sharedScreen());
  }

  // The wish as the pet says it: in baby talk if it's on (not an aimed wish:
  // that keeps its words; the status screen's short text never changes).
  _wishSaid(s, wish, line, date = turnNow()) {
    if (this._aimedAtMe(wish, s)) return line[0];
    // W-a (fresh-expand E6): its first line and WISH_MORE's take turns, a day each.
    const more = WISH_MORE[wish.kind];
    const said = more ? turnPick([line[0], ...more], `${s.ids?.device}|wish|${wish.kind}`, date) : line[0];
    return this._lines(s, `WISHES.${wish.kind}`, said).text;
  }

  // An open wish comes up once more after the first look (never all day), and
  // only while it can still come true (the server's "open").
  _wishMention(s) {
    const now = Date.now();
    const [lo, hi] = WISH_MENTION_MS;
    const today = new Date().toDateString();
    if (s.wishDay !== today) { // a new day (a tablet left on overnight): a new mention
      s.wishDay = today;
      s.nextWish = 0;
    }
    if (!s.nextWish) s.nextWish = now + lo + Math.random() * (hi - lo);
    if (now < s.nextWish || !this._free(s)) return;
    const wish0 = this._state(s, "sensor.life_stage")?.attributes.wish;
    if (!wish0 || wish0.granted || wish0.open === false) return; // not yet, or not now: keep it
    s.nextWish = Infinity;
    const wish = this._state(s, "sensor.life_stage")?.attributes.wish;
    const line = wish && !wish.granted && wish.open !== false && this._wishLine(wish, s);
    if (line && oncePerDay(`wishmention-${s.ids?.device}`)) this._queue(s, this._wishSaid(s, wish, line), 4500, { type: "wish" });
  }

  // When this device last saw the pet (for the away note), every minute.
  _seen(s) {
    const now = Date.now();
    if (this._resumeHeld()) return; // a tab back: its first look reads the old mark first (fresh-moment 1)
    if (s.seenAt && now - s.seenAt < 60000) return;
    this._seenBefore(s); // the mark as this page found it, before the first write
    s.seenAt = now;
    this._seenWrite(s.ids?.device, { seen: now }); // said stays as it is
  }
}

