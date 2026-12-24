class HatchPetCardStatus extends HatchPetCardMoment {
  // A small down mark in the right margin of the status box while more of the page lies below
  // (the meters can fill the box, with the rest out of sight). It follows the real overflow: the
  // box's scroll, its size and each block's size, and gone at the end. Made with the first page
  // drawn; `_statusCueWatch` (from `_setStatus`) moves the observer to the page just written.
  _statusCue(s) {
    const box = s.status;
    if (!box) return;
    if (!s.cue) {
      const cue = document.createElement("i");
      cue.className = "scrollcue";
      cue.hidden = true;
      cue.setAttribute("aria-hidden", "true");
      box.after(cue);
      s.cue = cue;
      const check = () => this._statusCue(s);
      box.addEventListener("scroll", check, { passive: true });
      box.addEventListener("load", check, true); // a picture settling moves the end
      s.cueSize = new ResizeObserver(check);
      s.cueMade = new MutationObserver(() => this._statusCueWatch(s)); // a block added or taken away
    }
    s.cue.hidden = box.scrollHeight - box.clientHeight - box.scrollTop <= 3;
    const step = box.querySelector(".scrollstep");
    if (step) {
      step.hidden = box.scrollHeight <= box.clientHeight + 3;
      const label = s.cue.hidden ? "Top" : "Scroll";
      if (step.textContent !== label) {
        step.textContent = label;
        step.setAttribute("aria-label", s.cue.hidden ? "Top of settings" : "Scroll down for more settings");
      }
      step.classList.toggle("up", s.cue.hidden);
    }
  }

  _statusCueWatch(s) {
    this._statusCue(s);
    s.cueMade.observe(s.status, { childList: true });
    s.cueSize.disconnect();
    s.cueSize.observe(s.status);
    for (const block of s.status.children) s.cueSize.observe(block);
  }

  _renderStatus(s, log) {
    if (s.laySheet) {
      this._renderLaySheet(s);
      return;
    }
    if (s.nameSheet) {
      this._renderNameSheet(s);
      return;
    }
    if (s.memoryPage) { // the "things you told me" page (memory plan M3a)
      this._renderMemory(s);
      return;
    }
    if (s.everyWorld) {
      this._renderEveryWorld(s);
      return;
    }
    if (s.finds) {
      this._renderFinds(s);
      return;
    }
    if (s.journal) {
      this._renderJournal(s);
      return;
    }
    if (s.settings) {
      if (s.picker && !this._shellPickable(s)) this._closePicker(s);
      if (s.addShell && (sharedScreen() || this._hass.user?.is_admin !== true)) this._closeAddShell(s);
      if (s.addShell) this._renderAddShell(s); // a new shell (plan world-pick)
      else if (s.picker) this._renderPicker(s);
      else this._renderSettings(s);
      return;
    }
    const value = (key) => {
      const v = Number.parseFloat(this._state(s, `sensor.${key}`)?.state);
      return Number.isFinite(v) ? v : null;
    };
    const hearts = (v, full = null) => {
      if (v === null) return "–";
      // Reserve the last half of the fullness meter for the server's feeding decision.
      const rounded = Math.round(v / 12.5);
      const halves = full === null ? rounded : full ? 8 : Math.min(7, rounded);
      const img = (n) => `<img src="${BASE}/ui/stat_heart_${n}.png?v=${VERSION}" alt="">`;
      let out = "";
      for (let i = 0; i < 4; i++) {
        const left = halves - i * 2;
        out += img(left >= 2 ? "full" : left === 1 ? "half" : "empty");
      }
      const meaning = full === null ? "" : full ? ", full" : ", can eat";
      return `<span class="hearts" role="img" aria-label="${Math.round(v)} of 100${meaning}">${out}</span>`;
    };
    const stageAttrs = this._state(s, "sensor.life_stage")?.attributes || {};
    const traits = (stageAttrs.traits || []).map((t) => traitLabel(t, stageAttrs.trait_levels?.[t],
      t === stageAttrs.inherited_trait));
    // The trait it's closest to learning, while it has room for another.
    const held = new Set(stageAttrs.traits || []);
    const cap = stageAttrs.trait_cap ?? TRAIT_CAP;
    const nextTrait = held.size < cap
      ? Object.entries(stageAttrs.trait_progress || {})
        .filter(([t, p]) => !held.has(t) && FLAIR[t] && p > 0.05 && p < 1)
        .sort((a, b) => b[1] - a[1])[0]
      : null;
    // The viewer's own bond, in five hearts (a half heart a level).
    const bond = this._bond(s);
    const bondHearts = (level) => {
      const img = (n) => `<img src="${BASE}/ui/stat_heart_${n}.png?v=${VERSION}" alt="">`;
      let out = "";
      for (let i = 0; i < BOND.max / 2; i++) {
        const left = level - i * 2;
        out += img(left >= 2 ? "full" : left === 1 ? "half" : "empty");
      }
      return `<span class="hearts" role="img" aria-label="bond level ${level} of ${BOND.max}">${out}</span>`;
    };
    // The social meter (top10 §6): the pet's week beyond the house, five hearts in
    // halves; hidden at 0 and from an older server.
    const social = Number(stageAttrs.social_level) || 0;
    const socialHearts = (level) => {
      const img = (n) => `<img src="${BASE}/ui/stat_heart_${n}.png?v=${VERSION}" alt="">`;
      let out = "";
      for (let i = 0; i < SOCIAL_MAX / 2; i++) {
        const left = level - i * 2;
        out += img(left >= 2 ? "full" : left === 1 ? "half" : "empty");
      }
      return `<span class="hearts" role="img" aria-label="friends this week: ${level} of ${SOCIAL_MAX}">${out}</span>`;
    };
    const ic = (n) => pixelIcon(n, 18);
    const bar = (v) => v === null ? "–"
      : `<div class="bar" role="img" aria-label="${Math.round(v)} of 100"><div style="width:${v}%"></div></div>`;
    const lines = log.slice(0, 3).map((e) =>
      `<div>${escape(e.action.replace("_", " "))}${e.by && !sharedScreen() ? ` by ${escape(e.by)}` : ""} · ${timeAgo(e.at)}` +
      `${e.result && e.result !== "ok" ? ` (${escape(e.result.replace("_", " "))}${e.score ? ` ${escape(e.score)}` : ""})` : ""}</div>`);
    const row = (iconName, label, value) =>
      `<div class="row">${iconName ? ic(iconName) : "<span></span>"}<span>${label}</span>${value}</div>`;
    const adult = this._state(s, "sensor.life_stage")?.state === "adult";
    const teenOrAdult = adult || this._state(s, "sensor.life_stage")?.state === "teen";
    const isEgg = this._state(s, "sensor.life_stage")?.state === "egg";
    // The creature picked for the next egg (if any), and its world if that changes.
    // Only an offered one (raised, S2) is named: a pick made in HA outside the offer reads as
    // a surprise, and an adult always has the row (S2, N7).
    const offerNow = this._eggOffer(s);
    const picked = offerNow?.choice?.name.toLowerCase();
    const heldPick = stageAttrs.next_egg && !picked ? SETUP_COPY.eggSurprise : null; // any stage
    const nextEgg = [picked || heldPick || (adult ? SETUP_COPY.eggSurprise : null),
      stageAttrs.next_world && `in ${stageAttrs.next_world}`].filter(Boolean).join(" ");
    // The way to the lay sheet besides the chip, and the only one once the chip is put off
    // ("not now", _layLater): under the chip's own rules (requests, the button, awake).
    const layLink = !s.asleep && (this._state(s, "sensor.mood")?.attributes.requests || []).includes("lay_egg")
      && !!this._state(s, "button.lay_egg");
    const nextStage = growsUp(this._state(s, "sensor.life_stage")?.state, stageAttrs.age_days);
    // What it would like most, above today's wish; none asleep or in the egg.
    const moodNow = this._state(s, "sensor.mood");
    const wantKey = moodNow?.attributes.reason_key;
    const wantsNow = (moodNow?.attributes.flags || []).includes("sick") ? "sick"
      : (moodNow?.attributes.requests || []).find((r) => r !== "lay_egg" && WANT_WORDS[r]
        && this._state(s, `button.${r}`));
    const want = s.asleep || isEgg ? null
      : (s.calling && this._canComfortPlay(s) && "company · tap Play")
        || (String(wantKey).startsWith("call_") && WANT_WORDS[wantKey]) || WANT_WORDS[wantsNow]
        || (isHeavy(value("weight")) ? "a game, to run it off" : null);
    // How care is going, beside the upbringing it shapes (top10 4a; was in settings).
    const careMisses = this._state(s, "sensor.care_misses");
    // A new pet's page doesn't open on zeros that count failures: the two rows come with the first miss (UX fix 4, F12).
    const missed = Number.parseFloat(careMisses?.state) || 0;
    const whined = Number(careMisses?.attributes.discipline_misses) || 0;
    const misses = missed || whined
      ? row(null, "missed calls", `<span>${missed}</span>`) + row(null, "ignored whines", `<span>${whined}</span>`) : "";
    // Today's wish comes first of the rest: it changes daily, the rest is there every day.
    // Its day so far (E9 St-a): the evening's today line, else today's dream. A page, not a bubble.
    // Resting (R1): said on its page whatever its pose (a sick resting pet shows sick).
    const restNow = !isEgg && (moodNow?.attributes.flags || []).includes("resting");
    const today = !isEgg && ((this._evening() && this._todayLine(s)) || this._dreamSaid(s));
    // An egg has no meters or traits to read: "you two" and when it hatches (UX fix 2, F12).
    // The status is the pet's own page: its head and name at the band's left (UX fix 2, F10).
    const petName = this._hass.devices?.[s.ids?.device]?.name_by_user || this._hass.devices?.[s.ids?.device]?.name || "";
    const who = petName ? `<span class="who">${isEgg ? "" : `<span class="whohead"></span>`}<span class="whoname">${escape(petName)}</span></span>` : "";
    const band = `<div class="shead">${who}${this._gearButton()}</div>`;
    const eggLeft = isEgg ? this._eggMinutes(this._state(s, "sensor.life_stage")) : null;
    const eggRow = eggLeft === null ? "" : row(null, "hatching", `<span>${escape(eggLeft <= 6 ? STATUS_COPY.eggCracking
      : eggLeft <= 15 ? STATUS_COPY.eggSoon : STATUS_COPY.eggGrowing)}</span>`);
    // The first day (egg and baby) can still be named, by anyone (settings S3, N11).
    const nameRow = (isEgg || this._state(s, "sensor.life_stage")?.state === "baby") && petName
      ? row(null, SETUP_COPY.nameRow, `<span class="nameval"><span class="nm">${escape(petName)}</span>` +
        `<button class="bell namechange">${SETUP_COPY.nameChange}</button></span>`) : "";
    // How that kind of creature is built (species.json `field_note`): a species fact, so every
    // hatched stage, never the egg (its `s.species` is the world's first, not the egg's own).
    const fieldNote = !isEgg && typeof s.species?.field_note === "string" ? s.species.field_note : "";
    const furnish = !s.asleep && !s.calling && !s.sick && s.house?.gameplay?.habitat;
    const journalLink = `<button class="jlink">Journal${isEgg ? " ›" : ""}</button>`;
    const homeLinks = `<div class="status-home-links">${furnish
      ? '<button class="furnishlink">Furnish</button>' : ""}${journalLink}</div>`;
    const need = want ? row(null, "would like", `<span>${escape(want)}</span>`)
      .replace('class="row"', 'class="row needrow"') : "";
    const urgent = s.sick || s.calling || wantsNow === "sick" || String(wantKey).startsWith("call_");
    const html = isEgg ? `
      ${band}
      ${bond ? row(null, "you two", bondHearts(bond.level)) : ""}
      ${eggRow}
      ${nameRow}
      ${this._memoryLinkHtml(s)}
      ${journalLink}
      <div class="status-feedback" role="status" aria-live="polite" hidden></div>` : `
      ${band}
      ${urgent ? need : ""}
      <div class="status-care">
        ${row("icon_feed", "fullness", hearts(value("hunger"), foodFull(this._state(s, "sensor.hunger"))))}
        ${row("icon_play", "happiness", hearts(value("happiness")))}
        ${row("stat_energy", "energy", bar(value("energy")))}
      </div>
      ${homeLinks}
      ${restNow ? `<div class="stoday restnow">${REST_LABEL}</div>` : ""}
      ${today ? `<div class="stoday">${escape(today)}</div>` : ""}
      ${urgent ? "" : need}
      ${stageAttrs.wish && WISHES[stageAttrs.wish.kind] ? row(null, "wish", stageAttrs.wish.granted
        ? `<span>♥ came true!</span>` : `<span>♡ ${escape(this._wishLine(stageAttrs.wish, s)[1])}</span>`) : ""}
      ${bond ? row(null, "you two", bondHearts(bond.level)) : ""}
      ${row("stat_health", "health", bar(value("health")))}
      ${row("stat_discipline", "discipline", bar(value("discipline")))}
      ${social > 0 && !isEgg ? row("stat_heart_full", "friends", socialHearts(social)).replace('class="row"', 'class="row friendsrow" role="button" tabindex="0"') : ""}
      ${row(null, "weight", `<span>${weightLabel(value("weight"))}</span>`)}
      ${row(null, traits.length > cap ? "traits" : `traits ${traits.length}/${cap}`, `<span class="status-detail">${traits.length ? traits.join(" · ") : "none yet"}</span>`)}
      ${nextTrait ? row(null, "learning", `<span class="tnext">${traitIcon(nextTrait[0])}` +
        `<span class="tname">${escape(nextTrait[0].replaceAll("_", " "))}</span>${bar(Math.round(nextTrait[1] * 100))}</span>`) : ""}
      ${stageAttrs.upbringing ? row(null, adult ? "raised" : "growing up", `<span>${escape(stageAttrs.upbringing)}</span>`) : ""}
      ${isEgg ? "" : misses}
      ${!teenOrAdult && this._quirk(s) ? row(null, "quirk", `<span>${QUIRK_NAMES[this._quirk(s)]}</span>`).replace('class="row"', 'class="row quirkrow"') : ""}
      ${stageAttrs.personality && teenOrAdult ? row(null, "personality", `<span>${escape(stageAttrs.personality.replaceAll("_", " "))}</span>`) : ""}
      ${fieldNote ? row(null, "nature", `<span>${escape(fieldNote)}</span>`).replace('class="row"', 'class="row naturerow"') : ""}
      ${this._togetherLinks?.(s,escape) || ""}
      ${nextStage ? row(null, nextStage[0], `<span>${nextStage[1]}</span>`) : ""}
      ${nextEgg ? row(null, "next egg", `<span class="status-detail">${escape(nextEgg)}</span>`) : ""}
      ${layLink ? `<button class="laylink">${SETUP_COPY.layLink}</button>` : ""}
      ${nameRow}
      <div class="log">${lines.join("") || "<div>all new here ♪</div>"}</div>
      ${this._memoryLinkHtml(s)}
      <div class="status-feedback" role="status" aria-live="polite" hidden></div>`;
    if (!this._setStatus(s, html)) return;
    // The friends row says what it counts (UX8 F9); the tap is not a tap on the screen behind.
    this._togetherStatus?.(s);
    const friends = s.status.querySelector(".friendsrow");
    friends?.addEventListener("click", (e) => {
      e.stopPropagation();
      const at = friends.getBoundingClientRect(); // the note must not cover the row (as _tapped)
      this._tapRect = { top: at.top, bottom: at.bottom, at: Date.now() };
      this._statusMessage(s, STATUS_COPY.friendsHint);
    });
    friends?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); friends.click(); }
    });
    const head = s.status.querySelector(".whohead");
    if (head) this._headCrop(s, head, 14, 3);
    this._journalLink(s, true);
    this._memoryLinkWire(s);
    s.status.querySelector(".laylink")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget, s);
      this._openLay(s);
    });
    s.status.querySelector(".furnishlink")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this._habitatOpen(s, e.currentTarget);
    });
    this._gearLink(s);
    s.status.querySelector(".namechange")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      this._openName(s, "status");
    });
  }

  // The offer to rest the others, under the "♥ open on" row (favourite §6.1-6.2): card state
  // (_offerRest), read at each render, so a channel push's redraw keeps it. A render that
  // finds it no longer true (answered elsewhere, or no other pet can rest) drops it; while
  // its calls run it stays, both buttons pending.
  _restOfferRow(s) {
    const offer = this._restOffer;
    if (!offer || offer.device !== s.ids?.device) return "";
    if (sharedScreen() || (!offer.busy && (s.mine?.rest_offer !== false || !this._othersToRest(s).length))) {
      this._restOffer = null;
      return "";
    }
    const C = REST_OFFER_COPY;
    const button = (cls, text) =>
      `<button class="bell ${cls}${offer.busy ? " pending" : ""}" aria-label="${spoken(text)}">${text}</button>`;
    return `<div class="restoffer" role="group" aria-label="${spoken(`${C.title} ${C.help}`)}">
      <div class="row srow restofferrow"><span>${C.title}</span><span>${button("restthem", C.rest)} ${button("restnot", C.notNow)}</span></div>
      <div class="shellnote restoffernote">${C.help}</div></div>`;
  }

  // Where the sheet's Scroll button goes: the first row the box cuts off, whole under the sticky
  // header, with the heading above it or, for a cut note, the row it explains. A row has 10 px of
  // blank under its pill, so one cut by 8 or less still shows whole.
  _settingsNext(box, head) {
    const foot = box.getBoundingClientRect().bottom;
    const band = head.getBoundingClientRect().bottom;
    let next = [...box.children].find((el) => el !== head && el.getBoundingClientRect().bottom > foot + (el.matches(".srow") ? 8 : 1));
    while (next?.matches(".shellnote") || next?.previousElementSibling?.matches(".sec, .ssub")) next = next.previousElementSibling;
    const by = next ? next.getBoundingClientRect().top - band - 2 : 0;
    // A block taller than the box would stay put: a page less a little overlap instead.
    return box.scrollTop + (by > 8 ? by : Math.max(1, box.clientHeight - head.offsetHeight - 16));
  }

  // The folded sections' rows are in the page and not shown: everything from a shut heading to the
  // next heading gets `fold` (the build note at the foot always shows). U8.
  _settingsFold(s) {
    let shut = false;
    for (const el of s.status.children || []) {
      if (el.matches(".secfold")) shut = el.getAttribute("aria-expanded") !== "true";
      else if (!el.matches(".shead, .buildnote")) el.classList.toggle("fold", shut);
    }
  }

  // The settings sheet, in the status box like the journal: the viewer's own
  // switches (none on a shared screen), then this browser's.
  _renderSettings(s) {
    const bond = this._bond(s);
    const notifying = !!s.mine?.notify_me;
    const myDay = this._mineSwitch(s, "my_day", this._myDay);
    const birthdayKept = this._mineSwitch(s, "birthday_kept", this._birthdayKept);
    const birthdayPhone = this._mineSwitch(s, "birthday_phone", this._birthdayPhone);
    // Memory (plan M1a): only on their own screen. The row shows where this pet allows it,
    // and wherever it is on (a pet that doesn't allow it still lets them turn it off). The
    // fallback is this pet's own visit reply (s.memoryAllowed); until that or mine, no row.
    const memoryOn = this._mineSwitch(s, "memory_on", this._memoryOn);
    const memoryAllowed = this._mineSwitch(s, "memory_allowed", s.memoryAllowed);
    const memory = !sharedScreen() && (memoryOn || memoryAllowed) && memoryAllowed !== undefined && memoryOn !== undefined
      ? memoryRow(memoryOn, confirmArmed(s, "memory_off")) : "";
    const row = (iconName, label, value) =>
      `<div class="row srow"><span>${label}</span>${value}</div>`;
    // The sheet folds (UX audit 2026-12-23, U8): each heading is a button and one section is open at
    // a time. `s.fold` is the open one's key, or null for none: the gear sets that, so the sheet opens
    // as its headings. "all", and a sheet drawn without the gear (undefined: a test's or the bench's
    // own render), shows every section's rows at once. _settingsFold hides the rest.
    const unfolded = (key) => s.fold === undefined || s.fold === "all" || s.fold === key;
    const sec = (key, label) =>
      `<button class="sec secfold" data-sec="${key}" data-focus="sec-${key}" aria-expanded="${unfolded(key)}">${label}</button>`;
    // What a switch does, under its row (U9): it was told to a screen reader only.
    const swnote = (key) => `<div class="shellnote swnote">${SWITCH_NOTES[key]}</div>`;
    // A two-tap "forget", armed or not (confirmTap).
    const forgetButton = (cls, key, aria) => {
      const sure = confirmArmed(s, key);
      return `<span><button class="bell ${cls}" aria-label="${sure ? CONFIRM_ARIA[key] : aria}">${sure ? "sure? tap again" : "forget"}</button></span>`;
    };
    // Their favourites, each with "ask me again" (memory plan M0-c): only on their own
    // screen, with a bond, for a favourite that is set. The values come from mine (their
    // own channel); a favourite visitor shows by name.
    const favRows = !bond || sharedScreen() ? "" : [
      ["fav_weather", "favourite weather", s.mine?.fav_weather],
      ["fav_season", "favourite season", s.mine?.fav_season],
      ["fav_visitor", "favourite visitor", s.mine?.fav_visitor
        && (visitorList(s.world).find((v) => v.id === s.mine.fav_visitor)?.name || s.mine.fav_visitor)],
    ].filter(([, , value]) => typeof value === "string" && value).map(([kind, label, value]) => {
      const sure = confirmArmed(s, `ask_again_${kind}`);
      return row(null, label, `<span><span class="favvalue">${escape(value)}</span> <button class="bell askagain" data-focus="${kind}" data-kind="${kind}" aria-label="${sure ? CONFIRM_ARIA[`ask_again_${kind}`] : `${label}: ${SETTINGS_AGAIN.askAgain}`}">${sure ? "sure? tap again" : SETTINGS_AGAIN.askAgain}</button></span>`);
    }).join("");
    // The pet's shell, for everyone who sees it: only if the server offers it, and
    // read-only (no pet name either) on a shared screen.
    const shellOptions = this._state(s, "sensor.life_stage")?.attributes.shell_finish_options;
    const shellName = escape(this._shellName(s, this._shellChoice(s)));
    const shellSwatch = `<span class="sw" style="background: ${finishSwatch(this._shellKey(s), s.world.shell?.color || "#e8834a")}"></span>`;
    // What the house shows it (top10 2b): the kinds the server lists, never an
    // entity; everyone sees it, and an admin gets a link to the options.
    const senses = this._state(s, "sensor.life_stage")?.attributes.senses;
    const notices = !Array.isArray(senses) ? ""
      : row(null, "notices", `<span class="senses">${senses.length ? senses.map(escape).join(" · ") : "just the clock"}</span>`)
        + (this._hass.user?.is_admin && !sharedScreen() ? `<button class="wlink connect">connect more ›</button>` : "");
    // Its bedtime and wake time (S7, N21): a read-only target, the household's own, on shared
    // screens too. An older server sends none.
    const sleep = this._state(s, "sensor.life_stage")?.attributes.sleep_times;
    const bedtime = sleep && typeof sleep.bedtime === "string" && typeof sleep.wake === "string"
      ? row(null, "bedtime", `<span class="sleeptimes">${escape(sleepLine(sleep, this._hass))}</span>`).replace('class="row srow"', 'class="row srow sleeprow"') : "";
    // The pet's group: what it notices, its bedtime, then the shell, where the server offers it
    // (read-only on a shared screen). Misses and whines moved to the status page
    // (top10 4a), so an older server's sheet has no pet group at all.
    const hasShell = Array.isArray(shellOptions);
    // Resting (R1): the household's switch, with what it means; hidden for an egg (one that
    // slipped through a downgrade keeps the row, so it can be woken). An older server has none.
    const restEnt = this._state(s, "switch.resting");
    const restOn = restEnt?.state === "on";
    const resting = restEnt && (restOn || this._state(s, "sensor.life_stage")?.state !== "egg")
      ? restRow(restOn, sharedScreen(), this._linkName(s)) : "";
    // Take turns resting (plan take-turns): the household's, with three hatched pets or more,
    // or while it is on. An older server sends no `turns`.
    const turnsView = s.house?.turns;
    const turns = turnsView && (TURNS_MODES.includes(turnsView.mode) && turnsView.mode !== "off" || turnsView.pets >= 3)
      ? turnsRow(turnsView.mode, sharedScreen()) : "";
    const shellRows = !hasShell && !notices && !bedtime && !resting && !turns ? ""
      : sharedScreen()
        ? `${sec("pet", "for the pet")}
      ${notices}
      ${bedtime}
      ${resting}
      ${turns}
      ${hasShell ? `${row(null, "shell", `<span class="shellro">${shellSwatch}${shellName}</span>`)}
      <div class="shellnote">ask a grown-up to change it</div>` : ""}`
        : `${sec("pet", `for ${escape(this._linkName(s))}`)}
      ${notices}
      ${bedtime}
      ${resting}
      ${turns}
      ${hasShell ? row(null, "shell", `<span><button class="bell shellrow" aria-label="shell: ${shellName}, change">${shellSwatch}${shellName}</button></span>`) : ""}`;
    // The pet this person's card opens on (favourite §5.3), with 2+ pets, on their own screen,
    // once the channel has said: no ranking word, just where the card opens. An admin also
    // sets where shared screens open (the household's). An older server sends neither.
    const petName = escape(this._linkName(s));
    const several = (this._slides || []).filter((x) => x.ids && !x.empty).length > 1;
    // The spoken label is made from the copy with a stand-in, then the name goes in as it is:
    // spoken() would strip a "~", a "*" or an emoji from the pet's name.
    const openRow = (cls, copy, on) =>
      row(null, copy(petName), `<span><button class="bell ${cls}" aria-label="${spoken(copy("{}")).replace("{}", () => petName)}" aria-pressed="${on}">${on ? "on" : "off"}</button></span>`);
    const openOn = !several || sharedScreen() || typeof s.mine?.open_on !== "boolean" ? ""
      : openRow("openon", OPEN_ON_COPY.mine, s.mine.open_on)
        + this._restOfferRow(s) // the offer, right under this row, never under the house's
        + (this._hass.user?.is_admin && typeof s.mine.house_open_on === "boolean"
          ? openRow("openhouse", OPEN_ON_COPY.house, s.mine.house_open_on) : "");
    // Who each part changes: the pet (everyone), the viewer (follows their login),
    // or this browser.
    const html = `
      <div class="shead"><button class="sback">${SETTINGS_COPY.backToStatus}</button>
        <button class="scrollstep" hidden></button>${SAY_NOTE}</div>
      ${sec("screen", "this screen")}
      <div class="ssub">sound</div>
      ${row(null, "sounds here", `<span><button class="bell sound" aria-label="sounds here" aria-pressed="${soundsOn()}">${soundsOn() ? "on" : "off"}</button></span>`)}
      ${s.species?.voice ? (soundsOn()
        ? row(null, "babble", `<span><button class="bell babble" aria-label="babble: the pet's voice as it talks, on this device" aria-pressed="${babbleOn()}">${babbleOn() ? "on" : "off"}</button></span>`)
        // "sounds here" is the master: babble waits for it (its own switch keeps its setting)
        : row(null, "babble", `<span><button class="bell babble" aria-label="babble: needs sounds here first" aria-pressed="false" aria-disabled="true">needs sounds</button></span>`)) : ""}
      <div class="ssub">look</div>
      ${row(null, "screen effects here", `<span><button class="bell lcdfx" aria-label="screen effects here" aria-pressed="${lcdOn()}">${lcdOn() ? "on" : "off"}</button></span>`)}
      ${row(null, "holiday names", `<span><button class="bell named" aria-label="holiday names" aria-pressed="${namedHolidays()}">${namedHolidays() ? "on" : "off"}</button></span>`)}
      ${row(null, "mono screen", `<span><button class="bell mono" aria-label="mono screen: ${monoOn() ? "on" : "off"}, change" aria-pressed="${monoOn()}">${monoOn() ? "on" : "off"}</button></span>`)}
      ${row(null, "big text", `<span><button class="bell bigtext" aria-label="big text: larger words on this screen's pages" aria-pressed="${bigOn()}">${bigOn() ? "on" : "off"}</button></span>`)}
      ${swnote("bigtext")}
      ${sharedScreen() ? "" : sec("you", "for you")}
      ${sharedScreen() ? "" : row(null, "notify me", `<span><button class="bell notify" aria-label="notify me" aria-pressed="${notifying}">${notifying ? "on" : "off"}</button></span>`)}
      ${!sharedScreen() && notifying && s.noPhone ? `<div class="shellnote nophone">${noPhoneNote(s.noPhoneWhy)}</div>` : ""}
      ${bond && myDay === undefined ? row(null, "my day", `<span>…</span>`) : ""}
      ${bond && myDay !== undefined ? row(null, "my day", `<span><button class="bell myday" aria-label="my day: let the pet notice your steps, sleep, alarm and trips" aria-pressed="${!!myDay}">${myDay ? "on" : "off"}</button></span>`) + swnote("myday") : ""}
      ${memory}
      ${birthdayKept && !sharedScreen() ? row(null, "my birthday", forgetButton("forgetbday", "forget_birthday", "forget my birthday")) +
        row(null, "birthday on my phone", `<span><button class="bell bdayphone" aria-label="birthday on my phone: a happy birthday message on your phone on the day" aria-pressed="${!!birthdayPhone}">${birthdayPhone ? "on" : "off"}</button></span>`) + swnote("bdayphone") : ""}
      ${sharedScreen() ? "" : row(null, "baby talk", `<span><button class="bell babytalk" aria-label="baby talk: simpler words while a pet is a baby or child" aria-pressed="${babyTalk(this._hass.user?.id)}">${babyTalk(this._hass.user?.id) ? "on" : "off"}</button></span>`) + swnote("babytalk")}
      ${favRows}
      ${openOn}
      ${this._hass.user?.is_admin === true && !sharedScreen() ? `<button class="wlink addshell">${ADD_SHELL_COPY.link}</button>` : ""}
      ${sharedScreen() ? "" : row(null, "my data", forgetButton("forgetme", "forget_me", "forget my data: your birthday, answers and settings for every pet; your bonds stay"))}
      ${shellRows}
      ${sec("shared", "shared screen")}
      ${row(null, "shared screen", `<span><button class="bell shared" aria-label="shared screen: nothing personal on this device" aria-pressed="${sharedScreen()}">${sharedScreen() ? "on" : "off"}</button></span>`)}
      <div class="shellnote sharednote">a family tablet? give it its own login, and we'll make friends ♥</div>
      ${this._hass.user?.is_admin && !sharedScreen() ? `<div class="shellnote sharedprivacy">${SETUP_COPY.sharedPrivacy}</div>` : ""}
      <div class="shellnote buildnote">Hatch ${VERSION} · ${BUILD}</div>`;
    // A redraw draws every section's rows, and _settingsFold then hides the shut ones. Scroll
    // anchoring took the height that went (about 315 px above "for you") off the scroll, so the row
    // under a finger jumped away (UX second pass 2026-12-23, V3). The sheet has anchoring off
    // (style.js) and a redraw of the sheet on show keeps its place.
    const top = s.status.querySelector(".secfold") ? s.status.scrollTop : null;
    if (!this._setStatus(s, html)) return;
    this._settingsFold(s);
    if (top !== null && s.status.scrollTop !== top) s.status.scrollTop = top;
    this._savesPending(s); // a call still out: its new button waits too
    // A heading opens its section and shuts the one that was open; a tap on the open one shuts it.
    s.status.querySelectorAll(".secfold").forEach((heading) => heading.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      const key = e.currentTarget.dataset.sec;
      this._tapped(e.currentTarget);
      s.fold = s.fold === key ? null : key;
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      // The opened heading goes to the top, under the sticky band, so its rows are what shows.
      const now = s.status.querySelector(`.secfold[data-sec="${key}"]`);
      const band = s.status.querySelector(".shead");
      if (now && band && s.fold === key) s.status.scrollTop += now.getBoundingClientRect().top - band.getBoundingClientRect().bottom - 2;
      this._statusCue(s);
    }));
    s.status.querySelector(".scrollstep").addEventListener("click", (e) => {
      const button = e.currentTarget;
      const box = s.status;
      box.scrollTop = button.classList.contains("up") ? 0 : this._settingsNext(box, button.parentElement);
      this._statusCue(s);
    });
    s.status.querySelector(".sback").addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      s.settings = false;
      this._restOffer = null; // leaving is not an answer: nothing saved (§6.3)
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      s.status.scrollTop = 0; // a new view starts at its top
      this._wipe(s);
      s.status.querySelector(".gear")?.focus({ preventScroll: true });
    });
    // A heading (or the back row beside its button) is not a button: a tap on it
    // leaves the sheet open.
    s.status.querySelectorAll(".sec, .ssub, .shead, .shellnote").forEach((h) => h.addEventListener("click", (e) => e.stopPropagation()));
    s.status.querySelector(".bell.shellrow")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      s.picker = true;
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      s.status.scrollTop = 0; // a new view starts at its top
      this._wipe(s);
      s.status.querySelector(".pback")?.focus({ preventScroll: true });
    });
    // An admin's way to the pet's options (Settings → Devices & services → Hatch at Home).
    s.status.querySelector(".connect")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      goHA(this._petEntryPath(s));
    });
    s.status.querySelector(".bell.resting")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.currentTarget;
      if (button.classList.contains("pending")) return; // a call is in flight (F3)
      this._tapped(button);
      this._setResting(s, button.getAttribute("aria-pressed") !== "true", button);
    });
    s.status.querySelector(".addshell")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      this._openAddShell(s);
      s.status.querySelector(".aback")?.focus({ preventScroll: true });
    });
    s.status.querySelector(".bell.turns")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.currentTarget;
      if (button.classList.contains("pending")) return; // a call is in flight
      this._tapped(button);
      const now = TURNS_MODES.indexOf(button.getAttribute("data-mode"));
      this._setTurns(s, TURNS_MODES[(now + 1) % TURNS_MODES.length], button);
    });
    for (const [cls, rest] of [["restthem", true], ["restnot", false]]) {
      s.status.querySelector(`.bell.${cls}`)?.addEventListener("click", (e) => {
        e.stopPropagation();
        const button = e.currentTarget;
        if (button.classList.contains("pending")) return; // the calls are in flight
        this._tapped(button);
        this._answerRestOffer(s, rest, button);
      });
    }
    for (const [cls, scope] of [["openon", "me"], ["openhouse", "house"]]) {
      s.status.querySelector(`.bell.${cls}`)?.addEventListener("click", (e) => {
        e.stopPropagation();
        const button = e.currentTarget;
        if (button.classList.contains("pending")) return; // a call is in flight (F3)
        this._tapped(button);
        this._setOpenOn(s, button.getAttribute("aria-pressed") !== "true", scope, button);
      });
    }
    s.status.querySelector(".bell.myday")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.currentTarget;
      if (button.classList.contains("pending")) return; // a call is in flight (F3)
      this._tapped(button);
      this._setMyDay(s, button.getAttribute("aria-pressed") !== "true", button); // its value now, not at draw
    });
    // No "notify me" row on a shared screen.
    s.status.querySelector(".bell.notify")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      const button = e.currentTarget;
      if (button.classList.contains("pending")) return; // a call is in flight (F3)
      this._tapped(button);
      this._setNotify(s, button.getAttribute("aria-pressed") !== "true", button); // its value now, not at draw
    });
    s.status.querySelector(".bell.shared").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      const on = !sharedScreen();
      try {
        localStorage.setItem(SHARED_KEY, on ? "on" : "off");
      } catch (err) {
        this._statusMessage(s, SETTINGS_COPY.cantKeep);
        return;
      }
      if (on) this._goShared();
      else this._goPersonal();
      this._settingsChanged(s, on ? "sharedOn" : null);
      window.dispatchEvent(new CustomEvent(SHARED_EVENT, { detail: { on, from: this } }));
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      this._statusMessage(s, on ? SETTINGS_COPY.sharedOn : SETTINGS_AGAIN.sharedOff);
    });
    s.status.querySelector(".bell.sound").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      const on = !soundsOn();
      try {
        localStorage.setItem(SOUND_KEY, on ? "on" : "off");
      } catch (err) {
        this._statusMessage(s, SETTINGS_COPY.cantKeepSounds);
        return; // no storage: sounds stay off
      }
      let skipped = null;
      try {
        if (on) {
          unlockAudio(); // inside the tap: phones need it even when the sample is skipped
          skipped = this._maySample(s);
          if (skipped === null) playChirp("win"); // a sample
        } else audioPark(); // turned off: a running context has nothing left to do
      } catch (err) {
        // no WebAudio: the setting stays, and stays quiet
      }
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      if (skipped) this._statusMessage(s, skipped);
    });
    s.status.querySelector(".bell.lcdfx").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      const on = !lcdOn();
      try {
        localStorage.setItem(LCD_KEY, on ? "on" : "off");
      } catch (err) {
        this._statusMessage(s, SETTINGS_COPY.cantKeep); // F9: not silent
        return; // no storage: the effects stay as they are
      }
      this._card.classList.toggle("lcd-on", on);
      this._dirSwitch(); // the glass: nothing when off, the ambience again when on
      this._settingsChanged(s, on ? null : "effectsOff");
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
    });
    s.status.querySelector(".bell.named").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      const on = !namedHolidays();
      try {
        if (on) localStorage.removeItem(NAMED_KEY);
        else localStorage.setItem(NAMED_KEY, "off");
      } catch (err) {
        this._statusMessage(s, SETTINGS_COPY.cantKeep);
        return;
      }
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
    });
    s.status.querySelector(".bell.mono").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      const on = !monoOn();
      try {
        if (on) localStorage.setItem(MONO_KEY, "4");
        else localStorage.removeItem(MONO_KEY);
      } catch (err) {
        this._statusMessage(s, SETTINGS_COPY.cantKeep); // F9: not silent
        return; // no storage: the screen stays as it is
      }
      this._card.classList.toggle("mono", on);
      this._settingsChanged(s, on ? "monoOn" : "monoOff");
      window.dispatchEvent(new CustomEvent(MONO_EVENT)); // any other card on this page
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
    });
    s.status.querySelector(".bell.bigtext").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      const on = !bigOn();
      try {
        if (on) localStorage.setItem(BIG_KEY, "on");
        else localStorage.removeItem(BIG_KEY);
      } catch (err) {
        this._statusMessage(s, SETTINGS_COPY.cantKeep);
        return;
      }
      this._card.classList.toggle("bigtext", on);
      window.dispatchEvent(new CustomEvent(MONO_EVENT)); // any other card on this page (_onMono)
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
    });
    s.status.querySelector(".bell.bdayphone")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.currentTarget;
      if (button.classList.contains("pending")) return; // a call is in flight (F3)
      this._tapped(button);
      const enabled = button.getAttribute("aria-pressed") !== "true";
      this._saving("bdayphone", true);
      button.setAttribute("aria-pressed", String(enabled)); // at once, so a second tap undoes it
      button.textContent = enabled ? "on" : "off";
      this._hass.callWS({ type: "virtual_pet/birthday_phone", entity_id: s.ids?.["sensor.life_stage"], enabled })
        .then(() => {
          this._birthdayPhone = enabled;
          this._setMine("birthday_phone", enabled);
          this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []); // first: a redraw replaces the message's line (UX audit 2026-12-23, U16)
          this._statusMessage(s, enabled ? SETTINGS_COPY.phoneOn : SETTINGS_COPY.phoneOff);
        })
        .catch(() => this._saveFailed(s))
        .finally(() => this._saving("bdayphone", false));
    });
    s.status.querySelector(".bell.babytalk")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const button = e.currentTarget;
      if (button.classList.contains("pending")) return; // a call is in flight (F3)
      this._tapped(button);
      this._setBabyTalk(s, button.getAttribute("aria-pressed") !== "true", button);
    });
    const redrawStatus = () => this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
    s.status.querySelector(".bell.memory")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      const button = e.currentTarget;
      if (button.classList.contains("pending")) return; // a call is in flight (F3)
      this._tapped(button);
      const enabled = button.getAttribute("aria-pressed") !== "true"; // its value now, not at draw
      if (!enabled && !this._confirmed(s, "memory_off", button, redrawStatus)) return; // off erases
      this._setMemory(s, enabled, button);
    });
    s.status.querySelector(".bell.forgetbday")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      if (!this._confirmed(s, "forget_birthday", e.currentTarget, redrawStatus)) return;
      this._hass.callWS({ type: "virtual_pet/forget_birthday", entity_id: s.ids?.["sensor.life_stage"] })
        .then(() => {
          this._birthdayKept = false;
          this._birthdayPhone = false;
          this._setMine("birthday_kept", false);
          this._setMine("birthday_phone", false);
          redrawStatus(); // first: a redraw replaces the message's line
          this._statusMessage(s, SETTINGS_AGAIN.forgotBirthday);
        })
        .catch(() => {
          redrawStatus(); // "forget" again, not "sure?"
          this._statusMessage(s, SETTINGS_AGAIN.failed);
        });
    });
    // "forget my data": this person's record in the people store, for every
    // pet (not their bonds), and this browser's copies of it.
    s.status.querySelector(".bell.forgetme")?.addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      if (!this._confirmed(s, "forget_me", e.currentTarget, redrawStatus)) return;
      const user = this._hass.user?.id;
      this._answerSession = {};
      answerEpoch(user, true);
      saveStashedAnswers(user, []);
      this._hass.callWS({ type: "virtual_pet/forget_me" })
        .then(() => {
          if (this._hass.user?.id !== user) return;
          setBabyTalk(user, false);
          this._myDay = false;
          this._birthdayKept = false;
          this._birthdayPhone = false;
          this._memoryOn = false; // memory went with the rest (plan M1a)
          for (const key of ["my_day", "baby_talk", "birthday_kept", "birthday_phone", "memory_on", "has_open_on", "open_on", "rest_offer"]) this._setMine(key, false);
          for (const key of ["fav_weather", "fav_season", "fav_visitor"]) this._setMine(key, null); // M0-c's, gone too
          this._openOnSync(); // the heart and the copy of the pet their card opened on
          this._restOffer = null; // and an offer on show: it may come once more (§6.4)
          for (const slide of this._slides || []) { // lines told only to them
            if (slide.queue) slide.queue = slide.queue.filter((q) => !q.personal && !q.opts?.personal && !q.ask);
          }
          try {
            localStorage.removeItem(`hatch-welcomed-${user}`);
            localStorage.removeItem(openOnKey(user, false)); // the pet their card opened on (§5.2)
            const greets = [];
            for (let i = 0; i < localStorage.length; i++) {
              const key = localStorage.key(i);
              if (key?.startsWith(`hatch-greet-${user}-`)) greets.push(key);
            }
            greets.forEach((key) => localStorage.removeItem(key));
            localStorage.removeItem(FOLLOW_TEXT_KEY + user); // their typed words (Q1 A)
          } catch (err) {
            // no storage (a private window): nothing kept here
          }
          redrawStatus(); // first: a redraw replaces the message's line
          this._statusMessage(s, SETTINGS_AGAIN.forgotMe);
        })
        .catch((err) => {
          redrawStatus(); // "forget" again, not "sure?"
          this._statusMessage(s, err?.code === "erase_pending" ? "some pets didn't save. reload them and try again" : SETTINGS_AGAIN.failed);
        });
    });
    // "ask me again": two taps, then the favourite is dropped on the server and the pet
    // asks it afresh on a later look. On this card the row goes with the value.
    s.status.querySelectorAll(".bell.askagain").forEach((button) => button.addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      const kind = button.dataset.kind;
      if (!this._confirmed(s, `ask_again_${kind}`, e.currentTarget, redrawStatus)) return;
      this._hass.callWS({ type: "virtual_pet/ask_again", entity_id: s.ids?.["sensor.life_stage"], kind, shared: false })
        .then(() => {
          this._setMine(kind, null);
          redrawStatus();
        })
        .catch(() => {
          redrawStatus(); // the row again, not "sure?"
          this._statusMessage(s, SETTINGS_AGAIN.failed);
        });
    }));
    s.status.querySelector(".bell.babble")?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!soundsOn()) return; // disabled: sounds here is off
      this._tapped(e.currentTarget);
      const on = !babbleOn();
      try {
        localStorage.setItem(BABBLE_KEY, on ? "on" : "off");
      } catch (err) {
        this._statusMessage(s, SETTINGS_COPY.cantKeepSounds);
        return;
      }
      let skipped = null;
      try {
        if (on) { // a sample; this tap also unlocks audio on phones
          unlockAudio();
          skipped = this._maySample(s);
          if (skipped === null) audio.resume().then(() => babble(`${s.species.voice.sound} hello there`, this._voice(s)));
        } else this._touchChirp(e, s);
      } catch (err) {
        // no WebAudio
      }
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      if (skipped) this._statusMessage(s, skipped);
    });
  }
}

