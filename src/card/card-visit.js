class HatchPetCardVisit extends HatchPetCardLooks {
  // The kept moments since said that this look should catch up: [line, at],
  // oldest first, the newest room of them. The public list, and on a personal
  // screen the viewer's own (s.privateMoments); never friend_home or tucked_in
  // (CATCHUP_SKIP) and never flavour; at most one care_miss.
  _catchUp(s, said, room, { news = false } = {}) {
    if (room <= 0) return [];
    const pub = (this._state(s, "sensor.last_care")?.attributes.moments || []).filter((m) => !CHANNEL_ONLY.has(m.type));
    const own = sharedScreen() ? [] : s.privateMoments || [];
    // Already waiting in the queue (a kept line queued while off show): not said twice.
    const waiting = new Set((s.queue || []).filter((q) => q.at).map((q) => new Date(q.at).getTime()));
    const seen = new Set();
    const missed = [...pub, ...own]
      .filter((m) => m?.type && MOMENT_CLASS[m.type] === KEPT && !CATCHUP_SKIP.has(m.type) &&
        new Date(m.at).getTime() > said && !waiting.has(new Date(m.at).getTime()) && !seen.has(momentKey(m)) && seen.add(momentKey(m)))
      .sort((a, b) => new Date(b.at) - new Date(a.at));
    // Back after days (E8 A-a): what happened goes before the care misses.
    if (news) missed.sort((a, b) => (a.type === "care_miss") - (b.type === "care_miss"));
    const out = [];
    let miss = false;
    for (const m of missed) {
      if (out.length >= room) break;
      // Care misses say one line between them (the newest), leaving room for the rest.
      if (m.type === "care_miss" && miss) continue;
      if (m.type === "care_miss") miss = true;
      const text = this._catchUpLine(s, m);
      if (text) out.push([text, m.at, m.type]);
    }
    return out.reverse();
  }

  // A missed milestone in the words of the next look (C5), or its own line.
  _catchUpLine(s, m) {
    if (m.type === "stage_changed") {
      if (m.stage === "baby" || !m.stage) return null; // hatching says hello
      const a = /^[aeiou]/.test(m.stage) ? "an" : "a";
      return this._lines(s, "catchup_stage", `guess what! I'm ${a} ${m.stage} now!`).text;
    }
    if (m.type === "trait_learned") {
      return this._lines(s, "catchup_trait", `I learned something: ${String(m.trait).replaceAll("_", " ")}!`).text;
    }
    if (m.type === "hatched") return this._lines(s, "catchup_hatched", "hello! I hatched while you were away").text;
    // The rest say what they would have said then (nothing else happens).
    const said = [];
    this._moment(s, m, said);
    return said[0] || null;
  }

  // "while you were out, I napped, watched the rain and had a snack!": up to
  // three things from the moments and care since the device last looked.
  _awayNote(s, since) {
    const all = this._dayBits(s, since, true, true);
    // The sitter's own rows (sitter plan 6.5, F9; privacy on shows them as plain feed and play, which
    // keep the old wording): when the newest two bits are all the sitter's, one approved sentence.
    // Otherwise the template, with only the bits that are not the sitter's.
    const newest = all.slice(0, 2);
    if (newest.length && newest.every((b) => b in SITTER_NOTE)) return SITTER_NOTE[newest.includes("sitter:played") ? "sitter:played" : "sitter:fed"]; // a play wins
    const bits = all.filter((b) => !(b in SITTER_NOTE));
    // A nap alone isn't news (fresh-moment 2, owner Q2): no note.
    if (bits.every((b) => b === "napped")) return null;
    const list = bits.slice(0, 2); // two at most: a bubble on a 330 px card
    // The frame takes turns (daily-variety 5): never one of the last few here; the bits unchanged.
    return this._bag(s, "away", AWAY_FRAMES).replace("{bits}", list.join(" and "));
  }

  // Deeds D3: something this person did on this screen that only the card saw (the tenth pat, a
  // finished outing or species play, the name they chose). Told to a server that takes the kind
  // (`deed_beats` in the private view), never from a shared screen (whoever is signed in there did
  // not do it). Nothing waits on it; the pet says it back at a later look.
  _deedBeat(s, kind, what) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id || sharedScreen() || !s.mine?.deed_beats?.includes?.(kind)) return;
    const msg = { type: "virtual_pet/deed", entity_id: id, kind };
    if (what) msg.what = what;
    this._hass.callWS(msg).catch(() => {
      // a deed is a nicety: a lost one is not sent again
    });
  }

  // Deeds D4: the household hears who did it. Someone else's care since this screen last looked
  // (the last-care log's `by`, which the status page shows), as one line with their first name:
  // their medicine, else NAMED_CARE_ROWS acts of care by one person. null: on a shared screen
  // (no names there), when it was the viewer's own, or once it was said here today. Whose a row
  // is: the server's own list of the rows another account wrote (`others_care` in the private
  // view), since a display name can change or be shared; the name decides only on an older server.
  _namedCare(s, since) {
    if (sharedScreen()) return null;
    const me = this._hass.user?.name?.trim() || "";
    const others = Array.isArray(s.mine?.others_care) ? new Set(s.mine.others_care) : null;
    const rows = (this._state(s, "sensor.last_care")?.attributes?.log || []).filter((e) =>
      new Date(e.at).getTime() > since && ["ok", "won", "lost"].includes(e.result) && NAMED_CARE_ACTIONS.has(e.action) &&
      typeof e.by === "string" && e.by.trim() && (others ? others.has(e.at) : e.by.trim() !== me));
    if (!rows.length) return null;
    const first = (by) => namedName(by, me);
    const device = s.ids?.device;
    const cure = rows.find((e) => e.action === "medicine" && e.result === "ok"); // newest first
    if (cure) return oncePerDay(`named-${device}`) ? NAMED_CARE.medicine(first(cure.by)) : null;
    const count = new Map();
    for (const e of rows) count.set(e.by.trim(), (count.get(e.by.trim()) || 0) + 1);
    const [by, n] = [...count].sort((a, b) => b[1] - a[1])[0];
    if (n < NAMED_CARE_ROWS || !oncePerDay(`named-${device}`)) return null;
    return turnPick(NAMED_CARE.cared, `${device}|named`)(first(by));
  }

  // What the pet did since then, newest first, as bits ("watched TV"): its moments, the
  // finds while shown, then care unless care is false (the away note's, and the
  // evening's today line's, which leaves care out).
  _dayBits(s, since, care = true, sitter = false) {
    const lastCare = this._state(s, "sensor.last_care")?.attributes || {};
    const after = (at) => new Date(at).getTime() > since;
    const bits = [];
    const add = (b) => { if (b && !bits.includes(b)) bits.push(b); };
    const MOMENT_BITS = {
      fell_asleep: "napped", woke_up: "napped", watching: "watched TV", listening: "listened to music",
      tv_on: "watched TV", music_on: "listened to music", // the public stand-ins, with no title
      news: "heard some news", sunset: "watched the sunset", wish_granted: "got my wish",
      trait_learned: "learned something new", first_snow: "saw the first snow",
      first_warm: "felt the first warm day", first_fog: "saw the first fog", // E12 Se-a
      robot_out: HOUSE_LINES.bits.robot, robot_home: HOUSE_LINES.bits.robot, // H4
      appliance_done: HOUSE_LINES.bits.machine, // H6
    };
    const houseBit = (m) => HOUSE_LINES.bits[Object.hasOwn(HOUSE_CATEGORY, m.category ?? "") ? HOUSE_CATEGORY[m.category].bit : ""]; // H8
    const WEATHER_BITS = { rain_started: "watched the rain", snow_started: "saw snow", rainbow: "saw a rainbow", sun_out: "sunbathed" };
    const CARE_BITS = { feed: "had a meal", snack: "had a snack", play: "played", game: "played a game", clean: "had a bath", chore_treat: "got a chore treat" };
    let found = 0; // "found <a find>": one a find (V8), newest first, FOUND_BITS at most
    for (const m of [...(lastCare.moments || [])].reverse()) {
      if (!after(m.at)) continue;
      if (m.type === "found") {
        if (findsShown() && found < FOUND_BITS && foundBit(this._worlds, m)) {
          found++;
          add(foundBit(this._worlds, m));
        }
        continue;
      }
      add(m.type === "weather" ? WEATHER_BITS[m.change]
        : m.type === "house_answered" ? HOUSE_LINES.bits[HOUSE_REQUEST[m.request]]
        : m.type === "season_start" ? Object.hasOwn(SEASON_START_BITS, m.season ?? "") && SEASON_START_BITS[m.season]
        : m.type === "house_moment" ? houseBit(m) : MOMENT_BITS[m.type]);
    }
    for (const e of care ? [...(lastCare.log || [])].reverse() : []) {
      if (after(e.at) && (e.result === "ok" || e.result === "won" || e.result === "lost")) {
        // The sitter's rows: only the away note reads them (a sitter_clean and a sitter_medicine add no bit: no copy for them).
        add(Object.hasOwn(SITTER_ROWS, e.action) ? sitter && SITTER_ROWS[e.action] : CARE_BITS[e.action]);
      }
    }
    return bits;
  }

  // The evening's line about the pet's own day (fresh-moment 4, owner Q4), a teen's or
  // adult's: today's wish come true (unless this look's catch-up just told it), else a
  // visitor seen here today, else the newest of today's moments as a bit (not a nap, no
  // care), else its type's line. Names nobody and never an open wish, so a shared
  // screen gets it too. null: nothing to say (the away note's turn).
  // Daily-variety 1: never yesterday's bit on this device (todayBitAvoid; an unmapped home
  // sees a sunset every day), so the next bit, else the type's line, in turns (turnPick).
  // Only reads storage (s.todayBit keeps the bit's hash): the look that says it records it (_todayTold).
  _todayLine(s, wishTold = false) {
    s.todayBit = null;
    const life = this._state(s, "sensor.life_stage");
    if (life?.state !== "teen" && life?.state !== "adult") return null;
    const wish = life.attributes?.wish;
    const toldLive = usedToday(`todaywish-${s.ids?.device}`); // said live already (E6 W-b)
    if (wish?.granted && !wishTold && !toldLive && TODAY_WISH[wish.kind]) return TODAY_WISH[wish.kind];
    const seen = this._visitSeen(s);
    if (seen) return `a ${seen} visited me today ♪`;
    const midnight = new Date().setHours(0, 0, 0, 0);
    const bits = this._dayBits(s, midnight, false) // a find's bit, once shown, only if the line fits
      .filter((b) => b !== "napped" && b !== "got my wish" && `today I ${b}! ♪`.length <= 40 &&
        !usedToday(this._bitKey(s, b))); // not one the afternoon's beat told here (daily-variety 3)
    const avoid = todayBitAvoid(s.ids?.device);
    const type = this._persona(s);
    const bit = bits.find((b) => turnHash(b) !== avoid) || (!type?.today?.length && bits[0]);
    if (bit) {
      s.todayBit = turnHash(bit);
      return `today I ${bit}! ♪`;
    }
    return type ? turnPick(type.today, `${s.ids?.device}|today`) : null;
  }

  // The today line _todayLine just gave was said here: which bit it told (its hash), or none.
  _todayTold(s) {
    todayBitTold(s.ids?.device, s.todayBit ?? null);
  }

  // The evening, for the today line: from TODAY_FROM_HOUR in the house.
  _evening() {
    return this._houseHour() >= TODAY_FROM_HOUR;
  }

  // The name of today's world visitor if it came by live on this device (for the today
  // line), else null. One key per device, overwritten: nothing piles up.
  _visitSeen(s) {
    try {
      const seen = JSON.parse(localStorage.getItem(`hatch-visitseen-${s.ids?.device}`) || "null");
      return seen?.day === this._visitDay(s).toDateString() ? seen.name : null;
    } catch (err) {
      return null;
    }
  }

  // The hour's hellos (daily-variety 5): HOUR_HELLO's for this part of the day (_daySlot), with
  // the first name or a shared screen's nameless ones. A teen's or an adult's four go in the
  // greeting's bag (rendered now, the bag keeps indices); anyone younger has the slot's first.
  _hourHellos(first, grown = false) {
    const slot = this._daySlot();
    const list = first ? HOUR_HELLO.named[slot].map((line) => line(first)) : HOUR_HELLO.shared[slot];
    return grown ? list : list.slice(0, 1);
  }

  _hourHello(first) {
    return this._hourHellos(first)[0];
  }

  // Today's greeting is said already (the hatch's hello): no "hi, <name>!" for this person on this device.
  _greetSpent(s) {
    s.greeted = true;
    try {
      localStorage.setItem(`hatch-greet-${this._hass.user?.id}-${s.ids?.device}`, String(Date.now()));
    } catch (err) {
      // no storage: once per page load, as _greet
    }
  }

  _greet(s) {
    if (s.greeted || !this._channelHeard(s) || !this._free(s) || this._sitterBusy(s)) return; // the sitter's walk-out first (6.4)
    if (s.queue?.some((q) => q.type === "birthday" || (q.opts?.birthday && this._yourPartyOn(s)))) return;
    // An egg doesn't talk (C15'): the greeting waits for the hatch, and its key stays unwritten (F2).
    if (this._state(s, "sensor.life_stage")?.state === "egg") return;
    s.greeted = true;
    if (this._yourPartyOn(s)) this._yourPartyConfetti(s); // each greeting on your day
    const user = this._hass.user;
    const bond = this._bond(s);
    const level = bond?.level || 0;
    const nickname = level >= BOND.nickname ? bond.nickname : null;
    const shared = sharedScreen(); // no names on a shared screen
    const first = shared ? null : short(user?.name?.trim().split(/\s+/)[0], 16) || nickname;
    if (!first && !shared) return;
    const key = `hatch-greet-${user?.id}-${s.ids?.device}`;
    try {
      if (Date.now() - Number(localStorage.getItem(key) || 0) < GREET_EVERY_MS) return;
      localStorage.setItem(key, String(Date.now()));
    } catch (err) {
      // no storage (private window): greet anyway, once per page load
    }
    // A teen or an adult turns through the hour's four hellos (daily-variety 5); anyone younger
    // has the one, twice, as before.
    const stage = this._state(s, "sensor.life_stage")?.state;
    const hellos = this._hourHellos(first, stage === "teen" || stage === "adult");
    const hi = first ? `${first}!! hi!` : "hi hi!";
    const plain = hellos.length > 1 ? [...hellos, hi] : [hellos[0], hi, hellos[0]];
    // Baby talk (never on a shared screen, so only with a name): each set swaps
    // on its own, and names go in after the choice.
    const baby = (key, name, normal) => this._babySet(s, key)?.map((line) => line(name)) || normal;
    const lines = first ? baby("greet", first, plain) : plain;
    if (level >= BOND.warm) lines.push(...baby("greet.warm", first, [`${first}! I missed you ♥`, `yay, ${first}'s here!`]));
    if (nickname) lines.push(...baby("greet.nickname", nickname, [`hi, ${nickname}!`, `${nickname}!! ♥`, `there's my ${nickname}!`]));
    // Its personality's hellos, filled the same way: half the time, one of
    // those. A shared screen gets the nameless ones; the bond lines need the
    // viewer's own bond (none on a shared screen), never the level alone.
    const type = this._persona(s);
    const own = !type ? [] : first ? type.hello.map((line) => line(first)) : [...type.hello_shared];
    if (type && bond && first && bond.level >= BOND.warm) own.push(...type.hello_warm.map((line) => line(first)));
    if (type && bond && first && bond.level >= BOND.hearts) own.push(...type.hello_hearts.map((line) => line(first)));
    // Resting (R1): now and then it was daydreaming; otherwise the usual hello.
    const daydream = s.resting && Math.random() < REST_DAYDREAM_ODDS
      && this._lines(s, "rest.visit", REST_LINES.visit).text;
    // One bag for both pools (daily-variety 1): never one of the last few hellos here. The coin
    // picks the pool it prefers; when all of that pool is recent, the other's. The bag keeps
    // indices, so the pools' shape is in the key: a bond step or a nickname that grows a pool
    // starts a fresh bag rather than shifting the old one's indices (Luna, slice 1). A shared
    // screen and a named one, a baby's and a grown pet's, and each part of the day (its own hellos,
    // Luna 5) have their own. Counts only, nothing personal.
    const all = [...lines, ...own];
    const prefer = own.length && Math.random() < 0.5 ? own.map((_, i) => lines.length + i) : lines.map((_, i) => i);
    const bag = `greet|${shared ? "shared" : "named"}|${this._babyStage(s) || ""}|${this._daySlot()}|${lines.length}.${own.length}`;
    this._speak(s, daydream || this._bag(s, bag, all, undefined, prefer), 4000);
    const isCalm = calm();
    const opening = s.openingUntil > Date.now(); // a slot's opening is on the body: the hello is words only
    if (level >= BOND.hop && !isCalm && !opening) this._animate(s, s.pet, "greethop", 1400);
    else if (!opening) this._animate(s, s.pet, "perk", 320);
    if (level >= BOND.hearts && !isCalm) this._bondHearts(s);
  }

  // The creature's own words (food, home), for its stage (a moth isn't a
  // caterpillar): species.json "words", with per-stage overrides.
  _words(s) {
    const words = s.species?.words || {};
    const stage = this._state(s, "sensor.life_stage")?.state;
    return { food: words.food, home: words.home, ...(words[stage] || {}) };
  }

  // The viewer's own bond with this pet: {level, nickname?, favourite?} or null.
  _bond(s) {
    if (sharedScreen()) return null; // nobody's bond on a shared screen
    return s.mine?.bond || null;
  }

  // Tell the pet who's looking in (for the bond, and a "come say hi" wish).
  _visit(s) {
    const id = s.ids?.["sensor.life_stage"];
    // Not before the first look has run (it needs the creature and the
    // channel's first word): it says what's queued.
    if (!id || !s.species || !this._channelHeard(s) || !this._hass.user || sharedScreen() ||
      Date.now() - (s.visitedAt || 0) < VISIT_EVERY_MS || this._resumeHeld()) return;
    const user = this._hass.user.id;
    const birthdayDelivery = typeof (s.mine?.birthday_due ?? s.bdayReply?.due) === "boolean";
    // If the private channel failed, let the birthday request establish which
    // protocol this server supports before a legacy visit can spend the line.
    if (s.subscribeFailed && !s.mine && !birthdayDelivery && !s.birthdayLegacy && this._hass.callWS) return;
    const started = s.visitedAt = Date.now();
    // Only kept lines count: a waiting beat or flavour may yet be dropped.
    const queued = Math.min((s.queue || []).filter((q) => lineClass(q) >= KEPT).length + (s.following ? 1 : 0), 6);
    const data = { entity_id: id, queued };
    if (birthdayDelivery) data.birthday_delivery = true;
    // Deeds D1: only to a server whose private view says its visit takes `knows` (an older one
    // refuses a field it does not know); it makes these notes only for a card that names them,
    // and the card names only the ones that server lists.
    const knows = Array.isArray(s.mine?.visit_knows) ? VISIT_KNOWS.filter((k) => s.mine.visit_knows.includes(k)) : [];
    if (knows.length) data.knows = knows;
    this._hass.callService("virtual_pet", "visit", data, undefined, false, true)
      .then((res) => {
        const reply = res?.response || {};
        if (s.ids?.["sensor.life_stage"] !== id || this._hass.user?.id !== user ||
          s.visitedAt !== started) return; // the pet or look changed while this was on the wire
        if (reply.counted === false) {
          // Not counted (it was asleep, or too soon): try again in a few minutes,
          // so the morning's lines come soon after it wakes.
          s.visitedAt = Date.now() - VISIT_EVERY_MS + VISIT_RETRY_MS;
        }
        if (sharedScreen()) return; // switched while the reply was on its way
        if (typeof reply.my_day === "boolean") this._myDay = reply.my_day;
        if (typeof reply.baby_talk === "boolean") setBabyTalk(this._hass.user?.id, reply.baby_talk);
        if (typeof reply.birthday_kept === "boolean") this._birthdayKept = reply.birthday_kept;
        if (typeof reply.birthday_phone === "boolean") this._birthdayPhone = reply.birthday_phone;
        // Memory (plan M1a): two booleans, as the channel's mine has them; never what is kept.
        if (typeof reply.memory_on === "boolean") this._memoryOn = reply.memory_on;
        if (typeof reply.memory_allowed === "boolean") s.memoryAllowed = reply.memory_allowed; // this pet's own option
        // The countdown (birthday plan 1.2), as the channel's mine has it; the server's day count
        // and year only, never a date. Read through _birthdayPrefs (mine first once it has spoken).
        this._setBirthdayReply(s, reply);
        this._houseTipOff(s, reply.house_birthday_in); // birthday plan 4.4
        if (reply.follow === 1) this._followOk = true; // F1: it takes typed text and follow-ups
        // Deeds D3: "the first time you tucked me in" says the tuck; the plain thanks steps aside.
        const firstTuck = (reply.notes || []).some((n) => n?.kind === "deed" && n.deed === "first" && n.what === "tuck");
        (reply.notes || []).filter((n) => !(firstTuck && n?.kind === "tucked_in"))
          .forEach((note) => this._note(s, note, !!reply.made_room));
        const ask = reply.ask;
        if (QUESTIONS[ask] && !s.asking) {
          s.asking = true;
          (s.queue ??= []).push({ text: this._askLine(ask), ms: ASK_MS, ask: true, cls: KEPT, perk: true, then: () => this._ask(s, ask, id) });
        }
      })
      .catch(() => {
        if (s.visitedAt === started) s.visitedAt = Date.now() - VISIT_EVERY_MS + VISIT_ERROR_RETRY_MS;
      });
  }

  _birthdayCanSpeak(s) {
    return this.isConnected && this._dirShown(s) && !s.asleep && !s.egg && !s.reloading && !s.empty &&
      !s.scene && !s.power && !this._owned(s) && !this._sitterBusy(s) &&
      !s.screen.classList.contains("show-status") && !(s.sayUntil > Date.now()) &&
      !this._birthdayCareWaiting(s);
  }

  _birthdayCareWaiting(s) {
    return s.queue?.some((q) => q.type === "became_sick" || q.type === "call_started");
  }

  _birthdayShown(s, until) {
    return s.birthdayShown?.until === until && s.birthdayShown?.user === this._hass.user?.id;
  }

  _birthdayHoldsSpeech(s) {
    if (!this._dirShown(s)) return false;
    const birthday = this._birthdayPrefs(s);
    if (birthday.stale) return true;
    return birthday.due && !this._birthdayShown(s, birthday.until) &&
      (s.birthdayHold?.key !== birthday.until ||
        Date.now() - (s.birthdayHold?.at ?? 0) < BIRTHDAY_FIRST_LOOK_MS);
  }

  _birthdayFirst(s) {
    const id = s.ids?.["sensor.life_stage"];
    const user = this._hass.user?.id;
    if (!id || !user || !s.species || sharedScreen() || !this._hass.callWS ||
      !this._channelHeard(s) || this._resumeHeld()) return false;
    this._birthdayAcknowledge(s, id, user);
    const birthday = this._birthdayPrefs(s);
    const probe = s.subscribeFailed && !s.mine && typeof s.bdayReply?.due !== "boolean" && !s.birthdayLegacy;
    if (!birthday.due && !birthday.stale && !probe) return false;
    const key = birthday.until;
    if (key && this._birthdayShown(s, key)) return false;
    const now = Date.now();
    const canSpeak = this._birthdayCanSpeak(s);
    if (birthday.due && canSpeak && (!s.birthdayHold || s.birthdayHold.key !== key)) {
      s.birthdayHold = { key, at: now };
    }
    const hold = birthday.due && s.birthdayHold?.key === key &&
      now - (s.birthdayHold?.at ?? 0) < BIRTHDAY_FIRST_LOOK_MS;
    const pending = s.birthdayRequest;
    if (pending && now - pending.at < BIRTHDAY_REPLY_MS && pending.key === key) {
      return hold || now - pending.at < BIRTHDAY_HOLD_MS;
    }
    if (!canSpeak && !probe) {
      return hold || (birthday.due && (this._sitterBusy(s) || !!this._birthdayCareWaiting(s)));
    }
    const retry = s.birthdayRetry;
    if (retry && retry.key === key && now < retry.at) return hold;

    const request = s.birthdayRequest = { at: now, key, mine: s.mine };
    this._hass.callWS({ type: "virtual_pet/birthday_line", entity_id: id, shared: false })
      .then((reply) => {
        if (s.birthdayRequest !== request || s.ids?.["sensor.life_stage"] !== id ||
          this._hass.user?.id !== user || sharedScreen()) return;
        const received = Date.now();
        if (!reply) return;
        if (reply.now) noteServerTime(reply.now);
        this._setBirthdayReply(s, reply, request);
        const current = this._birthdayPrefs(s);
        s.birthdayRetry = { key: current.until, at: received + Math.max(1000, (reply.retry_after || 0) * 1000) };
        if (!reply.note || !reply.token || !this._birthdayCanSpeak(s) ||
          !Number.isFinite(reply.valid_for) || received - now >= reply.valid_for * 1000 ||
          serverNow() >= reply.birthday_until * 1000) return;
        if (reply.birthday_in !== current.days || reply.birthday_year !== current.year || !current.due) return;
        const line = this._birthdayLine(s, reply.note);
        if (!line) return;
        this._sayLine(s, line);
        this._birthdayPainted(s, {
          id, user, token: reply.token, until: reply.birthday_until,
          entry: s.sayEntry, expires: now + reply.valid_for * 1000,
        });
      })
      .catch((err) => {
        if (s.birthdayRequest !== request) return;
        if (probe && err?.code === "unknown_command") s.birthdayLegacy = true;
        s.birthdayRetry = { key, at: Date.now() + VISIT_ERROR_RETRY_MS };
      })
      .finally(() => { if (s.birthdayRequest === request) s.birthdayRequest = null; });
    return true;
  }

  _birthdayPainted(s, view) {
    // The first callback runs before paint. Confirm on the next frame only
    // if the whole line had an opportunity to be seen on this same card.
    this._birthdayAfterPaint(s, "birthday.paint", () => {
      const { id, user, until, token } = view;
      if (s.ids?.["sensor.life_stage"] !== id || this._hass.user?.id !== user ||
        s.sayEntry !== view.entry || Date.now() >= Math.min(view.expires, s.sayUntil || 0) ||
        this._birthdayPrefs(s).until !== until) return;
      s.birthdayShown = { until, user };
      s.birthdayAck = { id, user, token, until };
      this._birthdayAcknowledge(s, id, user);
    });
  }

  _birthdayAfterPaint(s, key, confirm) {
    const options = { key, hidden: "tab" };
    this._director.frame(s, () => this._director.frame(s, () => {
      if (this.isConnected && this._dirShown(s) && !sharedScreen() &&
        !s.screen.classList.contains("show-status")) confirm();
    }, options), options);
  }

  _birthdayAcknowledge(s, id, user) {
    const ack = s.birthdayAck;
    if (!ack) return;
    if (ack.id !== id || ack.user !== user || serverNow() >= ack.until * 1000) {
      s.birthdayAck = null;
      return;
    }
    if (ack.retryAt > Date.now()) return;
    ack.retryAt = Date.now() + BIRTHDAY_REPLY_MS;
    this._hass.callWS({ type: "virtual_pet/birthday_line", entity_id: id, shared: false, shown: ack.token })
      .then(() => { if (s.birthdayAck === ack) s.birthdayAck = null; })
      .catch(() => {}); // a dropped acknowledgement can be retried while this card is open
  }

  // Something the pet has to tell only the viewer (from the visit).
  _note(s, note, madeRoom = false) {
    // F2 (FM Q4 A): with the dream's pick on the sensor, the first look tells everyone its
    // story once a day here (dream-<device>). The asker's note carries it: the story too
    // when the look had no room for it (the key unspent, so spent now), then the tail
    // ("you": their own story, then the tail). Nobody else's note repeats it.
    const picked = note.kind === "dream" && this._state(s, "sensor.life_stage")?.attributes?.dream;
    if (picked?.kind === "picked" && picked.pick === note.pick && Object.hasOwn(DREAM_STORIES, note.pick)) {
      if (!note.yours) return;
      const device = s.ids?.device;
      const untold = oncePerDay(`dream-${device}`);
      if (untold && note.pick !== "you") {
        this._queue(s, this._dreamStory(s, note.pick), 5000, { personal: true });
        this._dreamStoryTold(s, note.pick);
      }
      if (note.pick === "you") this._queue(s, turnPick(this._storyList(s, "you"), `${device}|dream|you`), 5000, { personal: true });
      this._queue(s, turnPick(DREAM_TAIL, `${device}|dreamtail`), 4000, { personal: true });
      return;
    }
    let line = noteLine(note, s.ids?.device, this._hass.user?.name);
    if (!line) return;
    if (note.kind === "deed" && note.deed === "cured" && s.queue) {
      // Deeds D1: the healer hears it was them. The plain day-after line would say the same
      // cure twice in one look, so it steps aside (if it isn't said yet).
      const plain = s.queue.findIndex((q) => q.opts?.cured);
      if (plain >= 0) s.queue.splice(plain, 1);
    }
    if (note.kind === "deed" && note.deed === "wish" && note.when === "today" && s.queue) {
      // Deeds D2: the evening's "I got my ... today" is everyone's; the one who granted it
      // hears it was them, in its place.
      const plain = s.queue.findIndex((q) => q.opts?.todayWish);
      if (plain >= 0) s.queue.splice(plain, 1);
    }
    if (note.kind === "fav_weather") oncePerDay(`favweather-said-${s.ids?.device}`); // the sky reaction skips this day (species nature)
    if (CELEBRATION_NOTES.has(note.kind) && madeRoom && s.queue) {
      // The look was full and the server made room for a celebration: it
      // takes the away note's place (if that isn't said yet).
      const away = s.queue.findIndex((q) => q.opts?.away);
      if (away >= 0) s.queue.splice(away, 1);
    }
    if (note.kind === "birthday_soon" || note.kind === "your_birthday") {
      const when = this._birthdayPrefs(s);
      const birthday = this._birthdayLine(s, note, line);
      birthday.still = () => {
        if (sharedScreen()) return false;
        const current = this._birthdayPrefs(s);
        return when.days === null || (current.days === when.days && current.year === when.year);
      };
      (s.queue ??= []).push(birthday);
      return;
    }
    if (note.kind === "up_early") { // said while it sleeps: not queued behind its sleep
      this._speak(s, line, 5000);
      return;
    }
    this._queue(s, line, 5000, { personal: true });
    if (note.kind === "friends_for") {
      this._sparkle(s);
      if (!calm()) this._bondHearts(s);
    }
  }

  _birthdayLine(s, note, base = noteLine(note, s.ids?.device)) {
    if (!base) return null;
    const name = this._birthdayName(s);
    const party = note.kind === "your_birthday" && this._yourPartyOn(s);
    let text = base;
    if (note.kind === "birthday_soon") {
      text = birthdaySoonLine(base, name);
    } else if (!note.quiet) {
      if (party) text = `HAPPY BIRTHDAY${name ? `, ${name.toUpperCase()}` : ""}!!! 🎂`;
      else if (name) text = `happy birthday, ${name}!! ♥`;
    }
    return { text, ms: party ? 6000 : 5000, type: "birthday", cls: KEPT, perk: true,
      opts: { personal: true, immediate: true }, then: () => {
        if (note.kind === "birthday_soon") s.lastBdaySoon = base;
        else if (!note.quiet) this._chirp(s, "birthday");
        this._sparkle(s);
      } };
  }

  // What the pet calls you on a birthday line (birthday plan 1.1): call_me, else its nickname for
  // you (at its level), else your Home Assistant first name, else nothing. Every other line is
  // unchanged: only the birthday lines read this.
  _birthdayName(s) {
    const callMe = this._birthdayPrefs(s).callMe;
    if (callMe) return short(callMe, 16);
    const bond = this._bond(s);
    return (bond?.level >= BOND.nickname && bond.nickname) || short(this._hass.user?.name?.trim().split(/\s+/)[0], 16) || "";
  }

  // The server's countdown for this viewer: the channel's mine once it has spoken (so a day that
  // turns reaches an open card), else the last visit's reply. Never on a shared screen.
  // { days: 1-5 | 0 | null, year, callMe, after }: `after` is the birthday's year on the day after
  // it (plan 7.4: mine's birthday_after with birthday_after_year), else null.
  _birthdayPrefs(s) {
    if (sharedScreen()) return { days: null, year: null, callMe: null, after: null };
    const mine = s.mine && this._birthdayData(s.mine);
    const reply = s.bdayReply;
    const expired = (until) => Number.isFinite(until) && until * 1000 <= serverNow();
    const refreshed = s.bdayReplyRequest?.mine === s.mine &&
      !!s.bdayReplyRequest && !expired(reply?.until);
    const m = (refreshed || reply?.until > mine?.until ? reply : mine) || reply || {};
    const stale = expired(m.until);
    const days = !stale && Number.isInteger(m.in) && m.in >= 0 && m.in <= 5 && typeof m.year === "string" ? m.in : null;
    const after = !stale && typeof m.after === "string" && /^\d{4}$/.test(m.after) ? m.after : null;
    return { days, year: days === null ? null : m.year, callMe: typeof m.callMe === "string" ? m.callMe : null,
      after, due: days !== null && m.due === true, until: m.until, stale };
  }

  _birthdayData(reply) {
    return { in: reply.birthday_in, year: reply.birthday_year, callMe: reply.call_me,
      after: reply.birthday_after === true ? reply.birthday_after_year : null,
      due: reply.birthday_due, until: reply.birthday_until,
      parties: Array.isArray(reply.parties) ? reply.parties.filter((y) => typeof y === "string") : [] };
  }

  _setBirthdayReply(s, reply, request = null) {
    if (reply && !(s.bdayReply?.until > reply.birthday_until) &&
      (request || !s.bdayReplyRequest || s.bdayReplyRequest.mine !== s.mine ||
        reply.birthday_until > s.bdayReply?.until)) {
      s.bdayReply = this._birthdayData(reply);
      s.bdayReplyRequest = request;
    }
  }

  // Now and then while the countdown runs (1-5 days): one line from BIRTHDAY_SOON, at most
  // BIRTHDAY_SOON_IDLE_MAX a device for each count, a small chirp on 1 day to go. Keyed on the
  // server's year and count, never the browser's date. Only when the pet is free (no scene,
  // game, question or line), never an egg, never a shared screen. (Plan 2.2)
  _birthdaySoonTick(s) {
    const now = Date.now();
    if (!s.nextBdaySoon) s.nextBdaySoon = now + BIRTHDAY_SOON_EVERY_MS[0];
    if (now < s.nextBdaySoon) return;
    const [lo, hi] = BIRTHDAY_SOON_EVERY_MS;
    s.nextBdaySoon = now + lo + Math.random() * (hi - lo);
    const { days, year } = this._birthdayPrefs(s);
    if (!days || !BIRTHDAY_SOON[days] || s.egg || s.resting || !this._hass.user?.id || !this._free(s)) return;
    if (!usedUpTo(`bdaysoon-${s.ids?.device}-${this._hass.user.id}-${year}-${days}`, BIRTHDAY_SOON_IDLE_MAX)) return;
    const fresh = BIRTHDAY_SOON[days].filter((l) => l !== s.lastBdaySoon); // never the same line twice running
    s.lastBdaySoon = pick(fresh.length ? fresh : BIRTHDAY_SOON[days]);
    this._speak(s, birthdaySoonLine(s.lastBdaySoon, this._birthdayName(s)), 4500);
    if (days === 1) this._chirp(s, "tap");
  }

  // E14: the week strip, oldest first, from the life stage sensor's `week`: no fixed seven
  // slots, no blanks, no counts. Each day's label says what its glyphs show.
  _weekStrip(s) {
    const week = this._state(s, "sensor.life_stage")?.attributes.week;
    if (!Array.isArray(week)) return "";
    const list = visitorList(this._worlds?.[s.worldKey]);
    const cells = week.map((c) => {
      if (!c || typeof c.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(c.day)) return "";
      const v = findsShown() && c.visit && list.find((x) => x.id === c.visit && x.name);
      const words = [c.dream && WEEK_WORD.dream, WEEK_WORD[c.weather], v && `the ${v.name}`].filter(Boolean);
      if (!words.length) return "";
      const day = DAY_SHORT[new Date(`${c.day}T12:00`).getDay()];
      const icons = (c.dream ? "✦" : "") + (WEEK_GLYPH[c.weather] || "") +
        (v ? `<img src="${BASE}/ui/visitor_${s.worldKey}_${v.id}_1.png?v=${VERSION}" alt="">` : "");
      return `<span class="wday" role="listitem" aria-label="${escape(`${day}: ${words.join(", ")}`)}">` +
        `<b aria-hidden="true">${day}</b><span aria-hidden="true">${icons}</span></span>`;
    }).filter(Boolean);
    return cells.length ? `<div class="jweek" role="list" aria-label="this week">${cells.join("")}</div>` : "";
  }

  // A question's line from the visit's ask. (The big day's evening comes as its follow
  // beat now, audit s2635 H1, which names it as the beats do; here only this browser's copy.)
  _askLine(kind) {
    const it = kind === "big_how" && this._followIt({ kind: "big_day" }, false);
    return it ? BIG_DAY.howText(it) : QUESTIONS[kind].q;
  }

  // While it asks, the pet steps back (F8): up so its feet stand on the chips' top, smaller to fit
  // under the bubble, or, when the bubble and the chips leave no room, beside the bubble. Measured
  // once the chips and the line are on show; the CSS (--ask-dx/dy/f) does the move, in 2 steps.
  // Chips that would still cover the question are packed into two rows (`tight`) and placed again.
  _askPlace(s, box, tight = false) {
    const scr = s.screen;
    const pet = s.pet;
    if (!pet || pet.offsetParent !== scr || !scr.clientHeight) return;
    scr.style.removeProperty("--ask-bw");
    box.classList.remove("nopet");
    box.classList.toggle("tight", tight);
    const k = Number(pet.style.scale) || 1;
    const W = scr.clientWidth;
    const petH = pet.offsetHeight * k;
    const petW = pet.offsetWidth * k;
    const stand = box.offsetTop - 4; // where its feet go
    const bubble = s.bubble.offsetHeight ? s.bubble : null;
    const under = bubble ? bubble.offsetTop + bubble.offsetHeight + 2 : 0;
    let f = Math.min(0.9, (stand - under) / petH);
    let dx = 0;
    if (f < 0.6) { // no room under the bubble: beside it, in a column of its own (UX7 F1)
      // Never above the screen: the pet's top stays 2 px down, so it may shrink under .4.
      f = Math.min(0.9, Math.max(0.25, (stand - 2) / petH));
      const w = petW * f;
      const inset = W * (scr.closest(".porthole") ? 0.09 : 0.04); // the porthole's rim eats the right edge
      dx = W - inset - w / 2 - W / 2;
      if (bubble) { // the bubble wraps in what is left of the row, so the two never overlap
        // The bubble's max-width is its text's: its padding and border come on top.
        const chrome = () => bubble.offsetWidth - parseFloat(getComputedStyle(bubble).width);
        const room = (taken) => `${Math.max(60, Math.floor(taken - bubble.offsetLeft - chrome()))}px`;
        scr.style.setProperty("--ask-bw", room(W - inset - w - 6));
        // Wrapped, the bubble may still reach down into the chips: then there is no room for the pet
        // at all. Its head goes in the bubble instead, and the bubble takes its whole width again.
        if (bubble.offsetTop + bubble.offsetHeight > box.offsetTop - 2 || f < 0.3) {
          box.classList.add("nopet");
          scr.style.setProperty("--ask-bw", room(W - inset));
          this._headCrop(s, bubble, 14, 3);
          dx = 0;
          if (!tight && bubble.offsetTop + bubble.offsetHeight > box.offsetTop) {
            this._askPlace(s, box, true);
            return;
          }
        }
      }
    }
    const dy = Math.min(0, stand - (pet.offsetTop + pet.offsetHeight));
    scr.style.setProperty("--ask-dx", `${Math.round(dx)}px`);
    scr.style.setProperty("--ask-dy", `${Math.round(dy)}px`);
    scr.style.setProperty("--ask-f", f.toFixed(2));
  }

  // A question with its answers as buttons (the line is already in the bubble).
  _ask(s, kind, entity = s.ids?.["sensor.life_stage"]) {
    const question = QUESTIONS[kind];
    if (!question || this._owned(s) || s.ids?.["sensor.life_stage"] !== entity) {
      s.asking = false; // a game, or another pet on this slide now: not now
      return;
    }
    s.screen.querySelector(".askday")?.remove();
    const box = document.createElement("div");
    box.className = "askday";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", question.q);
    const mine = this._state(s, "sensor.life_stage")?.attributes.catchphrase || "mine";
    const answers = question.options ? question.options(s)
      : Object.keys(kind === "big_how" ? QUESTIONS.how_day.answers : question.answers);
    box.classList.toggle("many", answers.length > 3);
    box.classList.toggle("bdaybox", kind === "birthday");
    box.classList.toggle("wide", answers.length > 6); // seven days: four and three, not three rows
    box.innerHTML = (question.picker?.() || "") + answers
      .map((a) => `<button data-answer="${escape(a)}">${escape(question.label?.(a, s, mine) ?? a)}</button>`).join("");
    const done = () => {
      box.remove();
      s.asking = false;
      this._stop(s, { key: "ask" });
    };
    // No tap in the box reaches the screen behind (it would open the status),
    // and while someone is picking, it stays.
    for (const type of ["click", "change", "pointerdown", "pointerup"]) box.addEventListener(type, (e) => e.stopPropagation());
    const wait = () => {
      this._later(s, ASK_MS, done, { key: "ask" }); // a silent replace: the box stays up (A1)
    };
    box.addEventListener("focusin", wait);
    box.addEventListener("change", wait);
    box.addEventListener("click", (e) => {
      const stepper = e.target.closest("button[data-step]");
      if (stepper) {
        wait();
        question.step?.(box, stepper.dataset.step, Number(stepper.dataset.dir));
        this._tapped(stepper);
        return;
      }
      let answer = e.target.closest("button")?.dataset.answer;
      if (!answer) return;
      if (question.value) answer = question.value(box, answer);
      if (!answer) return;
      this._tapped(e.target.closest("button"));
      done();
      s.answeredAt = Date.now();
      // The question line's own hold ends with its answer (F4): the next line is not kept
      // waiting behind it.
      s.sayUntil = 0;
      // The big day's "yes": which day, as its own ask (opp #2); no reply line before it.
      if (kind === "big_day" && answer === "yes") {
        s.asking = true;
        (s.queue ??= []).push({ text: BIG_DAY.which, ms: ASK_MS, ask: true, cls: KEPT, perk: true,
          then: () => this._ask(s, "big_day_day", entity) });
        this._sayQueued(s);
        return;
      }
      const howLike = kind === "how_day" || kind === "big_how"; // opp #1: how_day's replies
      const lines = howLike ? QUESTIONS.how_day.answers[answer]
        : question.answers[answer] ?? question.answers[e.target.closest("button").dataset.answer];
      // how_day's answers in the type's own words half the time (fresh-expand E7, Q-a).
      // The reply is the viewer's own act: kept like a care press, so no flavour line or
      // beat replaces it a moment later (F5).
      this._line(s, MINE, question.reply ? question.reply(answer, s, mine)
        : howLike ? this._lines(s, `reply_${answer}`, pick(lines)).text : pick(lines), 4500);
      const isCalm = calm();
      if (["great", "you"].includes(answer) && !isCalm) this._animate(s, s.pet, "greethop", 1400);
      else if (["tough", "not really"].includes(answer) && !isCalm) this._bondHearts(s);
      else this._animate(s, s.pet, "perk", 320);
      if (question.keep) this._keepAnswer(s, kind, answer, entity);
      // Follow-ups (F1, E13): a tough day goes to the server (memory only, a softer
      // morning tomorrow); a big day's "yes" asks what it is first. Never stashed.
      if (howLike && answer === "tough") this._sendFollow(s, entity, kind, "tough");
      // A great day reaches the server only while their memory is on and this pet allows it
      // (memory plan M1b, door 2); else it stays on the card, as ever. The server checks too.
      if (howLike && answer === "great" && this._mineSwitch(s, "memory_on", this._memoryOn) &&
        this._mineSwitch(s, "memory_allowed", s.memoryAllowed)) this._sendFollow(s, entity, kind, "great");
      // The morning's sleep answer (deeds plan M3), for a line that evening: only to a server
      // that makes the line (visit_knows), while their memory is on and this pet allows it.
      // "ok" stays on the card. The server checks too.
      if (kind === "slept" && answer !== "ok" && s.mine?.visit_knows?.includes?.("sleep_wish") &&
        this._mineSwitch(s, "memory_on", this._memoryOn) && this._mineSwitch(s, "memory_allowed", s.memoryAllowed)) {
        this._sendFollow(s, entity, "slept", answer === "great" ? "great" : "not_really");
      }
      if (kind === "big_day_day") this._askTextStart(s, entity, "big_day", answer);
      if (kind === "weekend" && answer === "yes") this._askTextStart(s, entity, kind);
      if (kind === "game") this._sendFollow(s, entity, "game", answer); // F6: the choice
      if (kind === "trick" && answer === "yes") this._sendFollow(s, entity, "trick", "yes");
      if (kind === "phone" && answer === "yes") {
        this._setNotify(s, true).then((ok) => {
          if (!ok && s.ids?.["sensor.life_stage"] === entity) this._write(s, "hm, that one slipped away ♪", 3500);
        });
      }
    });
    s.screen.append(box);
    this._askPlace(s, box);
    this._later(s, ASK_MS, done, { key: "ask" });
    // The phone question is asked for good only once it's on screen (top10 1a): one
    // dropped before this comes again another day. A websocket answer, off the bus.
    if (kind === "phone") {
      this._hass.callWS({ type: "virtual_pet/answer", entity_id: entity, question: "phone", answer: "shown" })
        .catch(() => {}); // an older server, or a lost reply: it may ask again, once
    }
    // The memory ask too (memory plan M1b, M1 S3), from their own screen only (R3).
    if (kind === "memory" && !sharedScreen()) {
      this._hass.callWS({ type: "virtual_pet/answer", entity_id: entity, question: "memory", answer: "shown", shared: false })
        .catch(() => {}); // a lost reply: it may be asked again
    }
  }

  // A websocket command, not a service call: answers stay off the event bus.
  // A failure is retried once, quietly. If that fails too, the pet says so and a
  // once-question is kept on this device for later. The bubble is written only
  // while the slide still shows the pet that was asked.
  // shared: false (memory plan R3, M1 B1): the server may add a pick to their memory only
  // from a screen that says it is their own; a shared one keeps the answer, and no memory.
  _keepAnswer(s, kind, answer, entity) {
    const user = this._hass.user?.id;
    const session = this._answerSession;
    const epoch = answerEpoch(user);
    const current = () => session === this._answerSession && user === this._hass.user?.id && epoch === answerEpoch(user);
    const send = () => this._hass.callWS({ type: "virtual_pet/answer", entity_id: entity, question: kind, answer,
      shared: sharedScreen() });
    const kept = () => {
      if (!current()) return;
      if (kind === "birthday") {
        this._birthdayKept = answer !== "skip";
        this._setMine("birthday_kept", answer !== "skip"); // the channel's push confirms it
      }
      if (kind === "memory" && answer === "yes") {
        this._memoryOn = true; // one switch per person, for every pet
        this._setMine("memory_on", true); // the channel's push confirms it
      }
    };
    send().then(kept).catch(() => {
      setTimeout(() => {
        if (!current()) return;
        send().then(kept).catch((err) => {
          if (!current()) return;
          // The server will not take it (the same person answered on another screen, or the
          // question ran out): the pet said it will remember, and nothing slipped. Silent (F6).
          if (err?.code === "not_asked" || err?.code === "invalid_answer") return;
          // A stashed kind is resent quietly later (_resendAnswers): not lost either.
          if (user && STASHED_QUESTIONS.includes(kind) && !sharedScreen()) {
            const list = stashedAnswers(user).filter((a) => a.question !== kind);
            list.push({ question: kind, answer, at: Date.now(), entity, id: Date.now() + "-" + Math.random() });
            saveStashedAnswers(user, list);
            return;
          }
          if (s.ids?.["sensor.life_stage"] === entity) this._line(s, MINE, "hm, that one slipped away ♪", 3500, { write: true });
        });
      }, ANSWER_RETRY_MS);
    });
  }

  // Hearts that float up around the pet: only for someone it's very close to.
  // The infrared link's hearts are "linkhearts", so they never touch a bond's.
  _bondHearts(s, kind = "bondhearts", n = 4) {
    s.screen.querySelector(`.${kind}`)?.remove();
    const box = document.createElement("div");
    box.className = kind;
    box.setAttribute("aria-hidden", "true");
    [[-34, 0], [30, 0.35], [-8, 0.7], [16, 1.05]].slice(0, n).forEach(([x, delay]) => {
      const img = document.createElement("img");
      img.src = `${BASE}/ui/stat_heart_full.png?v=${VERSION}`;
      img.alt = "";
      img.style.setProperty("--x", `${x}px`);
      img.style.animationDelay = `${delay}s`;
      box.append(img);
    });
    s.screen.append(box);
    this._later(s, 2800, () => box.remove(), { group: "fx", hidden: "tab", undo: () => box.remove() });
  }

  // The frames to draw now: a reaction pose while one runs, else the mood's.
  _frames(s) {
    const all = s.scene ? s.scene.frames || s.frames || []
      : s.linking && s.linkFrames?.length ? s.linkFrames
      : s.poseUntil && Date.now() < s.poseUntil ? s.poseFrames
      : s.patPoseUntil > Date.now() && s.patPoseFrames ? s.patPoseFrames : s.frames || [];
    return all.length > 1 && calm() ? all.slice(0, 1) : all; // calm: a still picture
  }

  // One entry per element and class (key "anim:" + cls, target el), replaced silently when the class is added
  // again: an earlier timer must not take the class off the restarted animation (A1; B2: a snack's chews come
  // 300 ms apart). A forget or a drain takes the class off at once (B1). No slide (s undefined): the card's scope.
  _animate(s, el, cls, ms) {
    // The pet's blanket restarts with it: the mirror (_drapeMirror) sees the same class string after a
    // remove and add, so it would not. The lie-down squash is not copied onto it.
    const drape = el === s?.pet && cls !== "lie" && s.drape && !s.drape.hidden ? s.drape : null;
    this._hold(s ?? this._dirCard, el, cls, ms, { key: `anim:${cls}`, restart: true, mirror: drape });
  }

  // A chirp, if this device turned sounds on and the pet is up at a sane hour.
  // Only the pet on show chirps: the shelf's other slides update too.
  _chirp(s, name) {
    if (!soundsOn() || !this._mayPlay(s)) return;
    // Two cards on one pet (a big and a small one, or two views) see the same event: only the first
    // chirps. Another card's chirp for this pet and this sound under 300 ms ago is the same one (UX7 F9);
    // this card's own quick repeats (taps in a game) all play.
    const device = s.ids?.device;
    const now = Date.now();
    if (name !== "touch" && lastChirp.card && lastChirp.card !== this && lastChirp.name === name && lastChirp.device === device
      && now - lastChirp.at < 300) return;
    lastChirp = { card: this, name, device, at: now };
    try {
      playChirp(name);
    } catch (err) {
      // no WebAudio: stay quiet
    }
  }

  // The pet on show, up at a sane hour, on a page in view: it may make a sound.
  _mayPlay(s) {
    if (s !== this._slides[this._index]) return false;
    const hour = new Date().getHours();
    const late = hour >= QUIET_HOURS[0] || hour < QUIET_HOURS[1];
    return !s.asleep && !s.lightsOut && !late && document.visibilityState === "visible";
  }

  // A sample from a settings tap: _mayPlay's rules. Returns the status note that
  // says why it stayed quiet ("" when it was skipped for another reason), or null
  // when it may play. The tap itself still unlocks audio (see the callers).
  _maySample(s) {
    if (this._mayPlay(s)) return null;
    const hour = new Date().getHours();
    if (hour >= QUIET_HOURS[0] || hour < QUIET_HOURS[1]) return "sounds are on: quiet till morning ♪";
    if (s.lightsOut) return "sounds are on: shh, it's napping"; // lights out puts it to sleep too
    if (s.asleep) return "sounds are on: shh, it's sleeping";
    return "";
  }

  // Heat shimmer (fx-heat) or cool wisps (fx-cool) over the screen for 2.5 s as the house
  // answers: a CSS stand-in until the art (house_heat, house_cool) lands.
  // One house effect at a time: a new one replaces the last.
  _houseFx(s, cls) {
    s.screen.classList.remove("fx-heat", "fx-cool", "fx-suds", "fx-tumble", "fx-chime");
    this._hold(s, s.screen, [cls], 2500, { key: "housefx", hidden: "tab" });
  }

  // The robot vacuum's stand-in (fx-robot, 6 s across the floor line) until the art
  // (house_robot) lands; the screen's width sets how far it goes.
  _robotFx(s) {
    s.screen.style.setProperty("--robot-w", `${(s.screen.clientWidth || 400) - 22}px`);
    this._hold(s, s.screen, ["fx-robot"], 6000, { key: "robot", hidden: "tab" });
  }

  // --- The device-alive rain adapter (plan 2026-11-03, slice 3B) --------------------------
  // The director and the wire mapping are src/card/interaction-director.js and device-fx.js;
  // these methods only hand them the card's facts. The glass classes are all `dir-`.

  // What the director asks the card, read fresh each time: the "screen effects here" switch, the OS
  // reduced-motion setting, whether the server clock has been read, and the server's now (the moon).
  _dirEnv() {
    return { lcdOn: lcdOn(), calm: calm(), clockKnown: serverClockKnown(), now: serverNow() };
  }

  // On show: the selected slide, the card on screen, the tab visible, the power-on screen gone.
  _dirShown(s) {
    return s === this._slides?.[this._index] && !s?.deferred && !s?.pendingArt &&
      this._visible !== false && !document.hidden && !this._booting;
  }

  // Weather showing on the glass now (rain, snow, fog, a storm, wind: an ambience class painted).
  _dirWeather(s) {
    return Object.values(HATCH_DEVICE_FX.WEATHER).some((w) => !!s?.glass?.classList.contains(w.ambient));
  }

  // A house view arrived (the snapshot, or a diff): the ambient state, painted.
  _dirSync(s) {
    HATCH_DEVICE_FX.sync(this._director, s, s.house, this._dirEnv());
    this._glassKeep(s); // on show after its look's compare: this browser saw it
  }

  // The weather changed while you were away (daily-variety 4, owner Q2). This browser keeps the last
  // weather it showed on a pet's glass, `hatch-glass-<device>` (the ambience class names only, "" when dry;
  // nothing else about the weather). A first look (s.glassDue, set by _firstLook) on show compares once:
  // weather that is new since then plays its short onset (the 90 s echo's), at most once that day
  // (`weatheraway-<device>`, spent when it plays). Reduced motion or the switch off: the still picture only.
  // An onset already on the glass (the first view's own echo) wins. Then the record is what shows. Weather
  // not known yet (a restart: weatherOf is null) waits, still due: unknown is never compared or kept as dry.
  _glassAway(s) {
    if (!s?.glassDue || !this._director || !this._dirShown(s) || !s.subscribed) return;
    if (lcdOn() && HATCH_DEVICE_FX.weatherOf(this._director.ambient(s)) === null) return;
    s.glassDue = false;
    const device = s.ids?.device;
    if (!device || !lcdOn()) return;
    let stored = null;
    try {
      stored = localStorage.getItem(`hatch-glass-${device}`);
    } catch (err) {
      // no storage: nothing to compare with
    }
    if (stored !== null && !usedToday(`weatheraway-${device}`) && !this._director.inspect(s)?.tracks?.shellImpulse) {
      const r = HATCH_DEVICE_FX.away(this._director, s, stored, `away-${device}-${dayOrdinal()}`, this._dirEnv());
      if (r.accepted) oncePerDay(`weatheraway-${device}`);
    }
    this._glassKeep(s);
  }

  // The record follows what the glass shows: only the slide on show with the switch on, and only once its
  // look has compared (a paint before that, a snapshot or a tab back, must not hide the change).
  _glassKeep(s) {
    const device = s?.ids?.device;
    if (!device || !s.lookedFirst || s.glassDue || !this._director || !this._dirShown(s) || !lcdOn()) return;
    const shown = HATCH_DEVICE_FX.weatherOf(this._director.ambient(s));
    if (shown === null) return; // unknown: the last known stays
    try {
      localStorage.setItem(`hatch-glass-${device}`, shown);
    } catch (err) {
      // no storage: nothing kept
    }
  }

  // A live {"fx": entry}: a pulse now, or the best one held for the first view. It never redraws.
  _dirLive(s, entry) {
    HATCH_DEVICE_FX.live(this._director, s, entry, this._dirEnv());
  }

  // The slide is on show again (selected, back in view, tab back, power-on over, or its snapshot
  // just came in): paint the ambience, and on the first view only, play at most one echo. A
  // snapshot on a slide already viewed (a reconnect) never echoes (M7). Not "viewed" until the
  // channel has been heard: a slide shown before its snapshot waits for it.
  _dirView(s) {
    if (!s || !this._director || !this._dirShown(s)) return;
    const env = this._dirEnv();
    HATCH_DEVICE_FX.paint(this._director, s, env);
    if (s.dirViewed || !s.subscribed) return;
    s.dirViewed = true;
    HATCH_DEVICE_FX.enter(this._director, s, s.dirRecent, env);
    s.dirRecent = null;
  }

  // The tab went hidden ("tab"), or the card scrolled away ("offscreen"): nothing runs; the state is
  // painted on return. The ledger hears which (G6): "tab" drains its tab-policy entries (the
  // decorative one-shots, slice X1), "offscreen" drains nothing.
  _dirPause(why) {
    for (const s of this._slides || []) this._director?.cancel(s, "paused", ["shellImpulse"]);
    this._director?.hidden(why);
  }

  // The "screen effects here" switch changed: off draws nothing at once (the CSS also hangs on
  // `lcd-on`); on paints the ambience again.
  _dirSwitch() {
    for (const s of this._slides || []) {
      if (!lcdOn()) {
        this._director?.cancel(s, "switch", ["shellImpulse"]);
        this._markEnd(s); // the rare glass mark goes with the switch
      }
      HATCH_DEVICE_FX.paint(this._director, s, this._dirEnv());
    }
  }

  // The rare glass mark (slice 6; plan section 9). A generic paw, smudge or edge shadow on the glass of the pet on
  // show, about one per 20 minutes of viewed time, in memory only (s.glassViewed, s.glassAt, s.glassSeen, s.markUntil,
  // s.markLast: nothing saved; the backstop is the ledger's key "mark": nothing saved, nothing on the wire). Called by _tick for the selected slide with the clock
  // (`now`) and the random (`choose`) as parameters, so a test needs no wait. Not a lease: it never writes s.dirEffect
  // and offers the director nothing; it only reads it (inspect: a running onset or echo; isBusy: the busy owners).
  _rareGlass(s, now = Date.now(), choose = pick) {
    const M = HATCH_DEVICE_FX.MARK;
    if (!s?.mark) return;
    if (s.markUntil && now >= s.markUntil) { // the tick is the clock; the animation and a timer are the backstops
      this._markEnd(s);
      s.glassAt = now; // the wait starts again from here, at zero
      return;
    }
    // Viewed time: only a tick on the selected slide, in view, lights on, no busy owner (asleep and the status sheet
    // are owners). Off-slide, hidden or busy time is not credited, and the next tick after it credits nothing.
    const viewed = this._dirShown(s) && lcdOn() && !s.empty && !s.reloading && !this._director?.isBusy(s);
    if (!viewed) {
      s.glassAt = 0;
      return;
    }
    const credit = s.glassAt ? Math.max(0, Math.min(now - s.glassAt, M.creditMs)) : 0;
    s.glassAt = now;
    if (s.markUntil) return; // one at a time; the wait starts again when it is gone
    s.glassViewed = (s.glassViewed || 0) + credit;
    const first = !s.glassSeen;
    s.glassSeen = true; // a mark is never drawn on the first view
    // ...but for the day's first look, which may bring one forward 20-40 s in (daily-variety 4, owner Q1: at
    // most once a day). Every other gate stands.
    const early = s.slowDue === "mark";
    if (!early && (first || s.glassViewed < M.everyMs)) return;
    // Due. Waits (still due) while reduced motion is on, an onset or echo is on the glass or the rim, or no spot is clear.
    if (calm() || this._director?.inspect(s)?.tracks?.shellImpulse) return;
    const kind = choose(M.kinds.filter((k) => k !== s.markLast));
    const spot = M.spots.find((c) => this._markClear(s, kind, c));
    if (!spot || !HATCH_DEVICE_FX.markDraw(s, kind, spot)) {
      HATCH_DEVICE_FX.markClear(s);
      return;
    }
    HATCH_DEVICE_FX.markStart(s);
    if (early) this._slowStarted(s, "mark"); // the day's key: spent by the card, not here
    s.markLast = kind;
    s.glassViewed = 0;
    s.markUntil = now + M.showMs + M.fadeMs;
    this._later(s, M.showMs + M.fadeMs + 500, () => this._markEnd(s), { key: "mark" });
  }

  // Is this spot free of the pet and of everything read or pressed on the screen, at its shown size right now? The
  // mark is laid out (not yet drawn: opacity 0 until dir-mark-on) and measured; a spot that touches one is skipped.
  _markClear(s, kind, spot) {
    if (!HATCH_DEVICE_FX.markDraw(s, kind, spot)) return false;
    const box = s.mark.getBoundingClientRect();
    if (!box.width || !box.height) return false;
    const hit = (el) => {
      if (!el || el.hidden) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
    };
    const watch = [s.pet, s.attention, s.bubble, s.pat, s.request, s.reqx, s.basket, s.gameBox, s.perch];
    return !watch.some(hit);
  }

  // The mark is gone: its classes, its timer and the time it was showing. `full` (a forgotten pet) also zeroes the
  // counter and the first-view flag, so another pet on the slide inherits nothing; a swipe or the switch off does not.
  _markEnd(s, full = false) {
    if (!s) return;
    HATCH_DEVICE_FX.markClear(s);
    this._stop(s, { key: "mark" });
    s.markUntil = 0;
    if (full) {
      s.glassViewed = 0;
      s.glassAt = 0;
      s.glassSeen = false;
      s.markLast = "";
    }
  }

  // A rim cue for a toy's press (slice 3C): the data-action names it (feed, play, clean, lights;
  // anything else has none). It is the press's own beat, called by the press (_press, _startGame) ahead of
  // a scene's start and by a tuck's end (_sceneEnd), never from the cap's classes; _tapped runs after
  // _sceneStart, when this press's own scene already counts as running and would win. The adapter makes
  // no sound and no haptic, and offers nothing under reduced motion.
  _rimCue(s, action) {
    if (!s || !this._director) return;
    this._rimSeq = (this._rimSeq || 0) + 1;
    HATCH_DEVICE_FX.rim(this._director, s, action, `rim-${this._rimSeq}`, this._dirEnv());
  }

  // A rim cue for a moment the card has just handled (slice 4D; plan 6.6c): the doorbell, the appliance's tick (the
  // kind says the lamp), the vacuum's rotor, the heating's or the cooling's wash. Called from the same callback as the
  // moment's own screen effect (the _houseFx or _robotFx call it sits beside), never on its own and never from the idle
  // _robotFx: one cue per event. A game (the handler breaks before both) and a catch-up (no callback) never reach it.
  // A moment on a slide that is not on show has no cue to play later. No sound, no haptic.
  _momentCue(s, moment, variant) {
    if (!s || !this._director || !this._dirShown(s)) return;
    this._rimSeq = (this._rimSeq || 0) + 1;
    HATCH_DEVICE_FX.offerMoment(this._director, s, moment, `moment-${this._rimSeq}`, this._dirEnv(), variant);
  }

  _sparkle(s) {
    const ring = document.createElement("span");
    ring.className = "burst big";
    s.screen.append(ring);
    this._later(s, 600, () => ring.remove(), { group: "fx", hidden: "tab", undo: () => ring.remove() });
  }
}

