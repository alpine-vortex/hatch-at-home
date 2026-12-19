// The snail after rain (daily-variety 7b): woodland's garden snail, in every world, on the
// floor once the house's rain stops in the day (house.after_rain: {day, from, until}, the
// server's window, sent only while it is open). Its play is VISITOR_PLAY.snail's, its art
// visitor_woodland_snail_<n>; its greet: its own two lines and VISIT_LINES.
const RAIN_SNAIL_LINES = ["a snail! the rain brought it ♪", "hello, rainy-day snail~"];
const NIGHT_VISIT_SLOTS = 3; // the live night and up to two prior calendar days
const NIGHT_VISIT_MEMORY = new Map(); // page-local receipts when storage is blocked
class HatchPetCardVisitors extends HatchPetCardSeason {
  // --- World visitors (docs/plan-2026-10-31-visitors.md, v2) ----------------
  // The server credits the collection at the window's end. The card reports live
  // sightings for the social meter and uses one local flag for a visit or its replay.

  // The server's plan for today (house.visit: {day, id, hours, from, until}, epoch
  // seconds), null on a day with none. Undefined only for a true old server (the
  // channel up, its house with no visit key): then v1's own pick. With no channel
  // (not up yet, or failed: HA starting or reloading) null, so nothing is said or
  // played and the day's flag is left for the server's visit (v1's pick hashes the
  // device, the server's the entry, so they differ).
  _visitPlan(s) {
    if (s.house && "visit" in s.house) return s.house.visit || null;
    return s.subscribed ? undefined : null;
  }

  // The day the visit flag is keyed by: the server's day (finding #22: a browser in
  // another time zone crosses its own midnight inside one HA day), else the browser's.
  _visitDay(s, plan = this._visitPlan(s)) {
    const day = plan?.day || (plan === null && hopToday(this._hass?.config?.time_zone, new Date(serverNow())));
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
  }

  // Today's visitor for this pet, if it may come now: the server's plan inside its
  // window (or v1's pick: a visit day, inside its hours), and the screen's kind (night
  // or dim for a night visitor, else day).
  _visitorDue(s, date) {
    const list = visitorList(s.world);
    if (!list.length) return null;
    const dark = this._screenDark(s);
    const plan = this._visitPlan(s);
    if (plan !== undefined) {
      const v = plan && list.find((x) => x.id === plan.id);
      if (!v || (v.hours === "night") !== dark) return null;
      const t = (date ? date.getTime() : serverNow()) / 1000;
      return t >= plan.from && t < plan.until ? v : null;
    }
    date ||= new Date();
    const d = visitorDay(date, s.ids?.device);
    if (!d.visit) return null;
    const v = list[d.who];
    if (!v || (v.hours === "night") !== dark) return null;
    const start = v.hours === "night" ? d.night : d.day;
    return date.getHours() >= start && date.getHours() < start + 3 ? v : null;
  }

  // A first look's missed day visitor (s.lateVisit): once its first line is said and done,
  // it comes by, the look's other lines going on (its greet is a move, no line, while
  // they wait). Not over a link, game, call, the basket or a busy pet; given up after
  // LATE_VISIT_MS, when the usual check may still bring it. True: it started.
  _lateVisitTick(s, now) {
    const late = s.lateVisit;
    if (now - late.made > LATE_VISIT_MS) {
      s.lateVisit = null;
      return false;
    }
    if ((s.queue?.length || 0) > late.left) return false; // the first line not said yet
    late.after ??= Math.max(s.sayUntil || 0, now); // the line on show is done
    if (now < late.after || s !== this._slides[this._index] || this._booting || this._link || s.linking ||
      s.power || s.calling || this._basketShows(s) || !this._freeBody(s)) return false;
    if (s.lookVisit === "rain") { // the snail after rain came on this look: no visitor too (7b)
      s.lateVisit = null;
      return false;
    }
    s.lateVisit = null;
    const v = this._visitorLate(s);
    return this._playScheduledVisit(s, v);
  }

  // A night (or dim) screen: night visitors only.
  _screenDark(s) {
    return s.screen.classList.contains("night") || s.screen.classList.contains("dim");
  }

  // A missed visitor can appear on the next matching look. The server keeps the
  // last night window across midnight so an early bedtime can lead to a replay.
  _visitorLate(s) {
    if (!this._screenDark(s)) {
      const v = this._visitorMissed(s);
      return v?.hours === "day" ? v : null;
    }
    const plan = this._visitPlan(s);
    const replay = s.house && "visit_replay" in s.house
      ? s.house.visit_replay : plan?.hours === "night" ? plan : null;
    if (!replay || serverNow() / 1000 < replay.until) return null;
    if (this._visitHandled(s, replay) ||
      (this._visitorDue(s) && !this._visitHandled(s, plan))) return null;
    const v = visitorList(s.world).find((x) => x.id === replay.id && x.hours === "night");
    return v ? { ...v, replay } : null;
  }

  _playScheduledVisit(s, v) {
    if (!v || this._visitHandled(s, v.replay || this._visitPlan(s), true)) return false;
    this._visitorStart(s, v, v.replay ? { count: false } : {});
    return true;
  }

  // A night replay and the current live window can overlap. Key each receipt
  // by its HA calendar day so one can't spend or erase the other's chance.
  _visitHandled(s, plan, record = false) {
    const key = `visit-${s.ids?.device}`;
    const day = this._visitDay(s, plan);
    const ordinal = plan?.hours === "night" ? Date.parse(plan.day) / 86400000 : NaN;
    if (!Number.isInteger(ordinal)) return record ? !oncePerDay(key, day) : usedToday(key, day);
    if (usedToday(key, day)) return true; // the date-suffixed receipt from older cards

    const bucket = (ordinal % NIGHT_VISIT_SLOTS + NIGHT_VISIT_SLOTS) % NIGHT_VISIT_SLOTS;
    const slot = `hatch-${key}-night-${bucket}`;
    let latest = NIGHT_VISIT_MEMORY.get(slot) ?? -Infinity;
    try {
      const stored = Number(localStorage.getItem(slot) ?? NaN);
      if (Number.isInteger(stored)) latest = Math.max(latest, stored);
    } catch (err) {
      // Use the page's receipt if localStorage can't be read.
    }
    if (ordinal <= latest) return true; // an older window can't overwrite a reused slot
    if (record) {
      try {
        localStorage.setItem(slot, String(ordinal));
      } catch (err) {
        NIGHT_VISIT_MEMORY.set(slot, ordinal);
      }
    }
    return false;
  }

  // Today's visitor if its window is over (the first look's catch-up line).
  _visitorMissed(s, date) {
    const list = visitorList(s.world);
    const plan = this._visitPlan(s);
    if (plan !== undefined) {
      const v = plan && list.find((x) => x.id === plan.id);
      return v && (date ? date.getTime() : serverNow()) / 1000 >= plan.until ? v : null;
    }
    return visitorMissed(list, date || new Date(), s.ids?.device);
  }

  // May a visit start? The pet on show VISIT_SHOWN_MS and past its first look, free
  // (_linkFree: idle and awake, nothing queued or said, no game, scene, status or egg),
  // no link, low-battery gag or call, not within VISIT_AFTER_MS of a link, and no
  // basket on show.
  _visitorFree(s, now = Date.now()) {
    return s === this._slides[this._index] && !this._booting && !!s.lookedFirst && !s.visitor &&
      !this._link && !s.linking && !s.power && !s.calling && (this._linkFree(s) || this._askOnly(s)) &&
      !this._basketShows(s) && // the basket's floor line: the visitor waits (review C7)
      now - (this._visitShown?.s === s ? this._visitShown.at : now) >= VISIT_SHOWN_MS &&
      now - (this._linkEndedAt ?? -Infinity) >= VISIT_AFTER_MS;
  }

  // Still fine to go on (each beat checks): the slide on show, awake, no game, scene,
  // link, gag, call or status. Else the visit ends at once, its picture gone.
  _visitorLive(s) {
    return s === this._slides[this._index] && !s.asleep && !this._owned(s) && !s.scene && !s.linking &&
      !s.power && !s.calling && !s.screen.classList.contains("show-status");
  }

  // From _tick, for the slide on show: at most one look every VISIT_CHECK_MS.
  _visitorTick(s, birthdayFirst) {
    const now = Date.now();
    if (this._visitShown?.s !== s) this._visitShown = { s, at: now };
    if (s.seasonVisit && !this._visitorLive(s)) this._seasonVisitEnd(s);
    if (s.visitor) {
      if (!this._visitorLive(s)) this._visitorEnd(s);
      return;
    }
    if (birthdayFirst) return;
    if (s.lateVisit && this._lateVisitTick(s, now)) return;
    if (this._partyGuestTick(s, now)) return;
    if (now < (s.nextVisitCheck || 0)) return;
    s.nextVisitCheck = now + VISIT_CHECK_MS;
    if (!this._visitorFree(s, now)) return;
    if (s.lookVisit === "rain") return; // the snail after rain came on this look: no visitor too (7b)
    const due = this._visitorDue(s);
    if (this._playScheduledVisit(s, due)) return;
    const late = this._visitorLate(s);
    if (this._playScheduledVisit(s, late)) return;
    // The snail after rain (7b): once a day on this screen, in the server's window, on a look
    // no visitor started on this look (none due, or the day's visit was already spent).
    const r = !s.lookVisit && !s.seasonVisit && this._rainSnailDue(s);
    if (r && oncePerDay(`visit-rain-${s.ids?.device}`, this._rainDay(s))) {
      this._visitorStart(s, r, { world: r.art_world || "woodland", count: false, rain: true });
      return;
    }
    // A no-visit day's rare guest from another world (E10 V-c): once a day, in its window.
    const g = !due && !late && this._visitorGuest(s);
    if (g && oncePerDay(`guest-${s.ids?.device}`, this._visitDay(s))) this._visitorStart(s, g.v, { world: g.world, guest: true });
  }

  // The snail after rain if it may come now (7b): the server's window open (house.after_rain)
  // and a day screen. Null otherwise, and with no window (an older server sends none).
  _rainSnailDue(s, date) {
    const w = s.house?.after_rain;
    if (!w || !Number.isFinite(w.from) || !Number.isFinite(w.until) || this._screenDark(s)) return null;
    const t = (date ? date.getTime() : serverNow()) / 1000;
    return t >= w.from && t < w.until ? this._rainSnail(s) : null;
  }

  // The local rain visitor uses the shared garden snail sprite.
  _rainSnail(s) {
    return visitorList(s.world, { rain: true }).find((v) => v.id === "snail") ||
      visitorList(this._worlds?.woodland).find((v) => v.id === "snail") ||
      { ...VISITOR_PLAY.snail, id: "snail", name: "snail", hours: "day" };
  }

  // The day its once-a-day flag is keyed by: the window's (HA's) day, else the browser's.
  _rainDay(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.house?.after_rain?.day || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
  }

  // --- Party guests (birthday plan 7.3) ---------------------------------------------
  // On your party day (_yourPartyOn: your own screen, never an egg) guests drop by, one at a time,
  // PARTY_GUEST_GAP_MS apart, at most PARTY_GUESTS_MAX a day on this device for this person (kept as
  // the party's other keys: _yourPartyKey). Never the day's visit, a friend's count or the social meter.
  _partyGuestTick(s, now) {
    if (now < (s.nextPartyGuest || 0) || !this._yourPartyOn(s)) return false;
    s.nextPartyGuest = now + VISIT_CHECK_MS;
    if (s.seasonVisit || !this._visitorFree(s, now)) return false;
    const log = this._partyGuestLog(s);
    if (log.n >= PARTY_GUESTS_MAX || now - log.at < PARTY_GUEST_GAP_MS) return false;
    const go = this._partyGuestPick(s, log.n);
    if (!go) return false;
    this._partyGuestLog(s, { n: log.n + 1, at: now });
    go();
    return true;
  }

  // {n, at}: the guests so far today and when the last came. With `put`, stores it. No storage: this
  // card's memory.
  _partyGuestLog(s, put) {
    const key = this._yourPartyKey(s, "guests-");
    try {
      if (put) localStorage.setItem(key, JSON.stringify(put));
      else {
        const log = JSON.parse(localStorage.getItem(key) || "null");
        return log && typeof log === "object" ? { n: Number(log.n) || 0, at: Number(log.at) || 0 } : { n: 0, at: 0 };
      }
    } catch (err) {
      if (put) (this._partyGuests ??= new Map()).set(key, put);
      else return this._partyGuests?.get(key) || { n: 0, at: 0 };
    }
    return put;
  }

  // The nth guest: its kind by turn (PARTY_GUEST_TURNS), else the next kind that has one. A function
  // that starts it, or null.
  _partyGuestPick(s, n) {
    for (let i = 0; i < PARTY_GUEST_TURNS.length; i++) {
      const go = this._partyGuestOf(s, PARTY_GUEST_TURNS[(n + i) % PARTY_GUEST_TURNS.length], n);
      if (go) return go;
    }
    return null;
  }

  _partyGuestOf(s, kind, n) {
    const roll = turnHash(`${s.ids?.device}|${this._birthdayPrefs(s).year}|partyguest|${n}`);
    if (kind === "world") {
      const ids = PARTY_GUEST_ART[s.worldKey] || [];
      const list = visitorList(s.world).filter((v) => !v.cross && (ids.includes(v.id) || v.party_hat));
      const v = list[roll % list.length];
      return list.length ? () => this._visitorStart(s, v, { ltr: PARTY_GUEST_LTR(v), count: false, party: true }) : null;
    }
    if (kind === "season") {
      const season = seasonNow(this._config);
      const party = season?.visitor?.party;
      return party ? () => this._seasonVisitor(s, { ...season, visitor: { ...season.visitor, ...party } }) : null;
    }
    if (kind === "pet") {
      // A stranger pet (plan 7.5): a species from any world but this pet's, at this pet's stage. Not
      // the household's: drawn here alone, never a link, never reported.
      const ids = [...new Set(Object.values(this._worlds || {}).flatMap((w) => w.roster || []))].filter((id) => id !== s.speciesId);
      if (!ids.length) return null;
      const id = ids[roll % ids.length];
      const stage = s.drawn || "adult";
      return () => this._partyPetArt(id, stage).then((v) => {
        if (v && !s.visitor && !s.seasonVisit && this._visitorFree(s) && this._yourPartyOn(s)) {
          this._visitorStart(s, v, { ltr: PARTY_GUEST_LTR(v), count: false, party: true });
        }
      });
    }
    return null;
  }

  // A stranger pet's visit art (plan 7.5): its content frames at `stage` with the party hat, seated as the
  // party print seats it (partyHatSeat), drawn once on canvases. A visitor-like {id, name, walk, srcs,
  // lines}, or null when anything fails to load (no guest then).
  async _partyPetArt(id, want) {
    try {
      const sp = await loadJson(`sprites/${id}/species.json`);
      const stage = sp.stages?.includes(want) ? want : sp.stage_fallback?.[want] || sp.stages?.[sp.stages.length - 1];
      const srcs = [1, 2].map((n) => spriteSrc(id, `${stage}_content_${n}`));
      const hatSrc = `${BASE}/ui/season_party_${PARTY.costumes[0].art}.png?v=${VERSION}`;
      let frames, hat;
      try {
        [hat, ...frames] = await Promise.all([hatSrc, ...srcs].map(loadImage));
      } finally {
        releaseImages([hatSrc, ...srcs]);
      }
      // The hat in sprite px, as the print sizes it against a pet box of 62% of a 384 px scene.
      const { sink, width } = PARTY.costumes[0];
      const hw = (width * 256) / (384 * 0.62 * (sp.scale?.[stage] || 1));
      const hh = (hw * hat.naturalHeight) / hat.naturalWidth;
      const art = frames.map((img) => {
        const seat = partyHatSeat(sp, stage, (x, y) => this._headTop(img, x, y));
        const c = document.createElement("canvas");
        c.width = 256;
        c.height = 256 + PARTY_PET_PAD;
        const g = c.getContext("2d");
        g.imageSmoothingEnabled = false;
        g.drawImage(img, 0, PARTY_PET_PAD, 256, 256);
        if (seat) g.drawImage(hat, seat.x - hw / 2, PARTY_PET_PAD + seat.top + sink - hh, hw, hh);
        return c.toDataURL();
      });
      const name = (sp.short || sp.name || id).toLowerCase();
      return { id, name, a: `${/^[aeiou]/.test(name) ? "an" : "a"} ${name}`, walk: true, srcs: art, lines: PARTY_PET_LINES };
    } catch (err) {
      return null;
    }
  }

  // --- Fresh-expand E10: a rare pair, a guest from another world (card only) --------

  // This pet's roll for a rare kind of day (pure: the device, the day and the kind).
  _rareDay(s, kind, odds) {
    return turnHash(`${s.ids?.device}|${this._visitDay(s).toDateString()}|${kind}`) % odds === 0;
  }

  // V-b: a same-hours friend joins on pair days. A visitor alone at those hours
  // can have a companion from another world. Only the planned visitor earns credit.
  _visitorPair(s, v) {
    if (v.cross || !this._rareDay(s, "pair", PAIR_ODDS)) return null;
    const matches = (x) => x.id !== v.id && x.hours === v.hours && !x.cross;
    const local = visitorList(s.world).find(matches);
    if (local || !v.companion) return local || null;
    const [world, id] = v.companion;
    const pal = visitorList(this._worlds?.[world]).find((x) => x.id === id && matches(x));
    return pal ? { ...pal, world } : null;
  }

  // V-c: on a day the server plans no visit, a guest day: in the day or night window of
  // this screen's kind, a visitor from another world with those hours. {v, world} or null.
  _visitorGuest(s, date = new Date(serverNow())) {
    if (!s.house || !("visit" in s.house) || s.house.visit !== null || !this._rareDay(s, "guest", GUEST_ODDS)) return null;
    const hours = this._screenDark(s) ? "night" : "day";
    const from = GUEST_HOURS[hours];
    const hour = this._houseHour(date);
    if (hour < from || hour >= from + 3) return null;
    const all = Object.entries(this._worlds || {}).filter(([w]) => w !== s.worldKey)
      .flatMap(([w, world]) => visitorList(world).filter((x) => x.hours === hours).map((x) => ({ v: x, world: w })));
    if (!all.length) return null;
    return all[turnHash(`${s.ids?.device}|${this._visitDay(s).toDateString()}|guestwho`) % all.length];
  }

  // One visit: in from a side to the edge, the pet looks, then greets it (one line),
  // and it goes back the way it came; a crosser streaks straight over. Reduced motion:
  // the first frame, standing still at the edge for VISIT_CALM_MS; the greet's frame
  // and the line, no look or hop. `rain`: the snail after rain (7b): woodland's art (`world`),
  // never counted, no pair, no "seen today", its own greet.
  _visitorStart(s, v, { ltr = Math.random() < 0.5, count = true, world = s.worldKey, guest = false, party = false, rain = false } = {}) {
    this._visitorEnd(s);
    if (!party) s.lookVisit = rain ? "rain" : "visit"; // one a look with the snail after rain (7b)
    const regular = count && !guest && !party && !rain && !v.replay;
    if (regular) {
      this._visitFriendCount(s, v);
      this._visitorReport(s, v);
    }
    const isCalm = calm();
    const inMs = v.in || (v.cross ? 1800 : VISIT_IN_MS);
    const stay = (v.stay || VISIT_STAY_MS) * (sharedScreen() ? 2 : 1); // a shared screen: longer (E8 Sh-a)
    const greetAt = isCalm ? 600 : v.cross ? Math.round(inMs * 0.6) : inMs + 1000;
    const total = isCalm ? VISIT_CALM_MS : v.cross ? greetAt + 3000 : greetAt + stay + inMs;
    const frames = isCalm ? [1] : [1, 2];
    const hatted = party && v.party_hat;
    const el = document.createElement("div");
    el.className = `vis vis-${v.id} ${v.walk ? "walk" : "fly"} ${ltr ? "ltr" : "rtl"}` +
      `${frames.length > 1 ? " flap" : ""}${isCalm ? "" : v.cross ? " cross" : " in"}${party ? " party" : ""}${hatted ? " hatted" : ""}`;
    el.dataset.visitor = `${world}/${v.id}`;
    el.style.setProperty("--in-ms", `${inMs}ms`);
    el.innerHTML = frames.map((n) => {
      const src = v.srcs?.[n - 1] ||
        `${BASE}/ui/visitor_${world}_${v.id}${party && !hatted ? "_party" : ""}_${n}.png?v=${VERSION}`;
      const frame = `<img src="${src}" alt="">`;
      if (!hatted) return frame;
      const [x, y] = hatted[n - 1];
      const hat = `${BASE}/ui/season_party_hat.png?v=${VERSION}`;
      return `<span class="hatframe">${frame}<img class="visit-hat" src="${hat}" alt="" ` +
        `style="left:${x / 72 * 100}%;top:${y / 72 * 100}%"></span>`;
    }).join("");
    if (v.srcs) el.classList.add("petguest"); // a stranger pet (plan 7.5): its art drawn on the card
    s.seasonBox.append(el);
    const now = Date.now();
    const V = s.visitor = { el, els: [el], v, until: now + total, greetAt, guest: guest ? world : null, party, rain };
    if (regular) { // seen here today, for the evening's today line (fresh-moment 4)
      try {
        localStorage.setItem(`hatch-visitseen-${s.ids?.device}`, JSON.stringify({ day: this._visitDay(s).toDateString(), name: v.name }));
      } catch (err) {
        // no storage: no visitor in the today line
      }
    }
    s.flairUntil = s.visitUntil = V.until; // nothing else meanwhile; a pat wiggles, no line
    s.nextVisitor = Math.max(s.nextVisitor || 0, now + total + VISIT_AFTER_MS); // a seasonal one later
    const at = (ms, fn) => this._later(s, ms, () => {
      if (s.visitor !== V) return;
      if (this._visitorLive(s)) fn();
      else this._visitorEnd(s);
    }, { group: "visitor" });
    // The art faces right, so only a visitor on the left is faced (UX8 F2): held through
    // the greet and the stay, never turned away from one coming in on the right.
    if (!isCalm && !v.cross && ltr) at(inMs, () => this._look(s, greetAt + stay - inMs));
    // A friend of its world along, now and then (E10 V-b): the other side, a little behind.
    const pal = !guest && !party && !rain && !v.replay && this._visitorPair(s, v);
    if (pal) {
      V.pair = pal;
      at(isCalm ? 0 : PAIR_BEHIND_MS, () => {
        const el2 = el.cloneNode(false);
        el2.className = el.className.replace(/\bvis-\S+/, `vis-${pal.id}`).replace(/\b(ltr|rtl)\b/, ltr ? "rtl" : "ltr")
          .replace(/\b(walk|fly)\b/, pal.walk ? "walk" : "fly");
        const palWorld = pal.world || world;
        el2.dataset.visitor = `${palWorld}/${pal.id}`;
        el2.innerHTML = frames.map((n) =>
          `<img src="${BASE}/ui/visitor_${palWorld}_${pal.id}_${n}.png?v=${VERSION}" alt="">`).join("");
        s.seasonBox.append(el2);
        V.els.push(el2);
      });
    }
    at(greetAt, () => this._visitorGreet(s, v));
    if (v.cross && !isCalm) at(inMs, () => el.remove());
    else if (!isCalm) at(greetAt + stay, () => V.els.forEach((x) => x.classList.replace("in", "out")));
    at(total, () => this._visitorEnd(s));
    return V;
  }

  // The greet: acts.cheer (else the excited frame and a hop; a child, the line only)
  // and one flavour line, said now or not at all (a kept line, a game or a question
  // wins; the visitor still passes). A baby says baby talk.
  _visitorGreet(s, v) {
    const asking = this._questionOn(s); // its bubble stays: the greet is a move, no line (5a)
    if (!asking && !this._mayInterrupt(s, FLAVOUR)) return;
    const before = s.poseUntil;
    this._reactFrames(s, "greet");
    // The wave frames (the link greeting's loader and fallbacks) replace the greet
    // pose when it ran; a child, or a species without waves, keeps the greet as it was.
    if (s.poseUntil && s.poseUntil !== before && s.drawn !== "child" && s.species?.waves?.[s.drawn]) {
      const mine = this._linkPose(s.species, s.drawn, s.speciesId, (f) => {
        if (s.poseFrames === mine) { s.poseFrames = f; this._show(s, s.pet, f[0]); }
      });
      s.poseFrames = mine;
      this._show(s, s.pet, mine[0]);
    }
    if (asking) return;
    const V = s.visitor;
    // The snail after rain (7b) greets as its own visitor: its two lines and everyone's, in a bag
    // of its own; never the favourite's or a friend's (no roster id "rainsnail").
    if (V?.rain) v = { ...v, id: "rainsnail", lines: RAIN_SNAIL_LINES };
    const baby = this._babySet(s, "visit");
    // A guest says where it's from; a pair, that there are two (E10); else the viewer's
    // favourite (F4); else a friend's line (E3), else the usual. Baby talk stays.
    const rare = V?.party ? (baby ? "cake! ♪"
      : pick(v.srcs ? v.lines : PARTY_GUEST_LINES).replace("{v}", () => v.name).replace("{a}", () => v.a))
      : !baby && (V?.guest ? VISIT_GUEST[V.guest] : V?.pair ? turnPick(PAIR_LINES, `${s.ids?.device}|pair`) : null);
    // The favourite: on the viewer's own screen, 1 visit in 2, with a hop and hearts.
    if (!baby && !rare && !sharedScreen() && s.mine?.fav_visitor === v.id && Math.random() < 0.5) {
      this._line(s, FLAVOUR, turnPick(FAVV_LINES.greet, `${s.ids?.device}|favv`)(v.name), 3000);
      if (!calm()) {
        this._animate(s, s.pet, "greethop", 1400);
        this._bondHearts(s);
      }
      return;
    }
    const friend = !rare && this._visitFriendLine(s, v);
    const { text } = rare || friend ? { text: rare || friend } : this._lines(s, "visit", this._bag(s, `visit|${v.id}`, [...VISIT_LINES, ...v.lines]), undefined, { nature: "visit" });
    this._line(s, FLAVOUR, text, 3000);
  }

  // Visitors become friends (fresh-expand E3, V-a). This pet's sighting days of each
  // visitor on this browser: {id: {n, day}}, one key per pet and generation (a new
  // generation hasn't met anyone yet). Never shown or sent; names no person.
  _visitFriendKey(s) {
    return `hatch-visitfriends-${s.ids?.device}-${this._state(s, "sensor.life_stage")?.attributes?.generation || 1}`;
  }

  _visitFriends(s) {
    try {
      const tally = JSON.parse(localStorage.getItem(this._visitFriendKey(s)) || "{}");
      return tally && typeof tally === "object" ? tally : {};
    } catch (err) {
      return {};
    }
  }

  // A live visit adds 1 on a day this visitor wasn't counted yet; this pet's keys from
  // other generations go, so one key per pet.
  // Tell the server the day's visitor was played here (UX8 F4, the social meter): on any
  // screen, a shared one too, which the hourly visit call never credits. The server counts
  // it once a day, inside the visit's window. Nobody's name goes.
  _visitorReport(s, v) {
    const id = s.ids?.["sensor.life_stage"];
    const plan = this._visitPlan(s);
    const now = serverNow() / 1000;
    if (!id || plan?.id !== v.id || now < plan.from || now >= plan.until) return;
    this._hass.callWS({ type: "virtual_pet/greeted", entity_id: id }).catch(() => {
      // an older integration has no such command: the visit's own credit stands
    });
  }

  _visitFriendCount(s, v) {
    const key = this._visitFriendKey(s);
    const day = this._visitDay(s).toDateString();
    const tally = this._visitFriends(s);
    if (tally[v.id]?.day === day) return;
    tally[v.id] = { n: Math.min((Number(tally[v.id]?.n) || 0) + 1, 99), day };
    try {
      const mine = new RegExp(`^hatch-visitfriends-${s.ids?.device}-\\d+$`);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k !== key && mine.test(k)) localStorage.removeItem(k);
      }
      localStorage.setItem(key, JSON.stringify(tally));
    } catch (err) {
      // no storage: no friends, the usual greet
    }
  }

  // A friend's greet half the time (not a baby: it keeps its baby talk), else null.
  _visitFriendLine(s, v) {
    const lines = VISIT_FRIENDS[v.id];
    if (!lines || this._babySet(s, "visit") || (Number(this._visitFriends(s)[v.id]?.n) || 0) < VISIT_FRIEND_AFTER) return null;
    return Math.random() < 0.5 ? turnPick(lines, `${s.ids?.device}|${v.id}`) : null;
  }

  _visitorEnd(s) {
    const V = s.visitor;
    if (!V) return;
    s.visitor = null;
    this._stop(s, { group: "visitor" });
    (V.els || [V.el]).forEach((x) => x.remove());
    if (s.flairUntil === V.until) s.flairUntil = 0;
    if (s.visitUntil === V.until) s.visitUntil = 0;
  }

  // --- The basket (docs/plan-2026-11-01-visitors-v2.md §3) ---------------------
  // The server rolls finds into the basket; house.basket says how many wait (0-3, no
  // ids: an older server sends no key, so no basket). Opening the card says nothing. A
  // tap sends virtual_pet/collect (a websocket command: who tapped isn't recorded) and
  // the reply's finds are shown one by one over the basket, the pet saying a line for
  // each (flavour). The server empties the basket for every screen at once; a screen
  // that didn't tap (or lost the race: an empty reply) just loses the basket, quietly.

  // How many wait, as the picture shows them (no number anywhere).
  _basketCount(s) {
    if (!findsShown()) return 0; // FINDS_SHOWN off: no basket, no tap, no reveal
    const n = s.house?.basket;
    return Number.isInteger(n) && n > 0 ? Math.min(n, 3) : 0;
  }

  // May the basket be tapped? The pet on show and free as for a visitor (_visitorLive:
  // awake, no game, scene, link, gag, call or status), out of its egg, not booting, and
  // no tap or reveal already going. Else a tap never reaches the server (review C1: a
  // basket emptied unseen is lost to this screen), and goes through to the screen.
  _basketLive(s) {
    return this._basketCount(s) > 0 && !s.egg && !!s.species && !this._booting &&
      !s.collecting && !s.reveal && this._visitorLive(s);
  }
  // Shown with something in it, live or not (compact too; the CSS hides it under the
  // status). While a tap waits on its reply, the picture is held as it was:
  // the server's publish of the empty basket can come first (review C2).
  _basketSync(s) {
    const b = s.basket;
    if (!b || s.collecting) return;
    const n = this._basketCount(s);
    const show = n > 0 && !s.reveal && !s.egg && !!s.species && !this._owned(s) && !s.scene;
    if (show) {
      const src = `${BASE}/ui/basket_${n}.png?v=${VERSION}`;
      const img = b.firstElementChild;
      if (img.getAttribute("src") !== src) img.src = src;
    }
    if (b.hidden === show) b.hidden = !show;
    // A find lands: the basket pops in with its first and rocks once; a fuller one only rocks. Seen live
    // (not on load: basketSeen starts undefined), and not under reduced motion.
    const before = s.basketSeen;
    s.basketSeen = n;
    if (show && before !== undefined && n > before && !calm()) {
      b.classList.remove("lands", "lands-more");
      this._animate(s, b, before === 0 ? "lands" : "lands-more", 1000);
    }
    const live = show && this._basketLive(s);
    b.classList.toggle("idle", !live);
    b.tabIndex = live ? 0 : -1;
  }

  // Is the basket on show (a visitor waits while it is: the same floor line)?
  _basketShows(s) {
    return !!s.reveal || !!s.collecting ||
      (!!s.basket && !s.basket.hidden && getComputedStyle(s.basket).display !== "none");
  }

  // The tap: once (re-entry guarded until the reply), then the reveal. An error keeps
  // the basket; an empty reply (another screen was first) shows nothing and says nothing.
  async _basketTap(s, e) {
    e?.stopPropagation(); // not the status, not a pat
    if (s !== this._slides[this._index] || (e && e.detail !== 0 && this._swiped)) return;
    this._basketSync(s);
    if (!this._basketLive(s)) return;
    const entity = s.ids?.["sensor.life_stage"];
    if (!entity) return;
    s.collecting = true;
    this._tapped(s.basket);
    let finds = null;
    try {
      const reply = await this._hass.callWS({ type: "virtual_pet/collect", entity_id: entity });
      finds = Array.isArray(reply?.finds) ? reply.finds : [];
    } catch (err) {
      console.warn("hatch-pet-card: the basket", err?.message || err);
    }
    if (s.ids?.["sensor.life_stage"] !== entity) return; // another pet here now
    s.collecting = false;
    // Only finds this card knows (a newer server's are skipped), at most the basket's three.
    const known = (finds || []).filter((f) => findOf(this._worlds, f?.world, f?.id)).slice(0, 3);
    if (finds && finds.length) {
      s.house = { ...(s.house || {}), basket: 0, basket_today: 0 }; // gone here too, whatever came first
    }
    if (known.length && s === this._slides[this._index]) this._revealStart(s, known);
    this._basketSync(s);
  }

  // The reveal: the basket drawn once, and every FIND_STEP_MS the next find pops up over
  // it, the pet says its line, and a first-ever find sparkles. Calm: the find appears,
  // still. Flavour, started by a person: a line goes out only when the bubble is free of
  // anyone else's; once one can't, the rest of the reveal is shown without lines. A pat
  // meanwhile wiggles; nothing else starts. Each beat checks _visitorLive, else it ends.
  _revealStart(s, finds) {
    this._revealEnd(s);
    const isCalm = calm();
    const el = document.createElement("div");
    el.className = "reveal";
    el.innerHTML = `<img class="rb" alt="" src="${BASE}/ui/basket_${Math.min(finds.length, 3)}.png?v=${VERSION}">` +
      '<img class="rf" alt="" hidden>';
    s.screen.append(el);
    const total = finds.length * FIND_STEP_MS;
    const R = s.reveal = { el, finds, until: Date.now() + total, quiet: false, said: null, shown: [] };
    s.flairUntil = s.visitUntil = R.until; // a pat wiggles, no line; nothing else meanwhile
    s.basket.hidden = true;
    const at = (ms, fn) => this._later(s, ms, () => {
      if (s.reveal !== R) return;
      if (this._visitorLive(s)) fn();
      else this._revealEnd(s);
    }, { group: "reveal" });
    finds.forEach((f, i) => at(i * FIND_STEP_MS, () => this._revealFind(s, R, f, isCalm)));
    at(total, () => this._revealEnd(s));
    return R;
  }

  // One find out of the basket: its picture, its sparkle (first-ever), its line.
  _revealFind(s, R, f, isCalm) {
    const img = R.el.querySelector(".rf");
    img.classList.remove("pop");
    img.src = `${BASE}/ui/find_${f.world}_${f.id}.png?v=${VERSION}`;
    img.dataset.find = `${f.world}/${f.id}`;
    img.hidden = false;
    if (!isCalm) {
      void img.offsetWidth; // restart the pop
      img.classList.add("pop");
    }
    R.shown.push(`${f.world}/${f.id}`);
    if (f.new) {
      const ring = document.createElement("span");
      ring.className = "burst";
      R.el.append(ring);
      this._later(s, 600, () => ring.remove(), { group: "reveal", hidden: "tab", undo: () => ring.remove() });
      if (!R.soundedNew) {
        R.soundedNew = true;
        this._chirp(s, "newFind");
      }
    }
    if (R.quiet) return;
    // The reveal's own line still up doesn't hold the next one; anyone else's does.
    const own = R.said && s.sayEntry?.text === R.said && s.sayUntil > Date.now();
    if (own) s.sayUntil = 0;
    if (!this._mayInterrupt(s, FLAVOUR)) {
      R.quiet = true;
      return;
    }
    R.said = this._findLine(s, f);
    this._line(s, FLAVOUR, R.said, FIND_LINE_MS);
  }

  // A find's line (§7): V3 when a visitor left it (its roster name, a new one too: the
  // sparkle says new), else V2 for a first-ever find, else one of V1 for the day. Baby
  // talk: BABY.find. Each from the find's own world (an old world's find, its own line).
  _findLine(s, f) {
    const find = findOf(this._worlds, f.world, f.id);
    const a = find?.a || find?.name || "something";
    const roster = this._worlds?.[f.world]?.visitors;
    const who = f.from && Array.isArray(roster) && roster.find((v) => v?.id === f.from)?.name;
    const normal = who ? FIND_LINES.left[0](a, who)
      : f.new ? FIND_LINES.fresh[0](a)
        : dailyPick(FIND_LINES.find, `${f.world}|${f.id}`)(a);
    return this._lines(s, "find", normal, undefined, { nature: who || f.new ? null : "find" }).text;
  }

  _revealEnd(s) {
    const R = s.reveal;
    if (!R) return;
    s.reveal = null;
    this._stop(s, { group: "reveal" });
    R.el.remove();
    if (s.flairUntil === R.until) s.flairUntil = 0;
    if (s.visitUntil === R.until) s.visitUntil = 0;
    this._basketSync(s);
  }
}

