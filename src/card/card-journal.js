class HatchPetCardJournal extends HatchPetCardSheets {
  // Set the pet's head, cropped from the sprite on show, as the background of `el` (a square of
  // 2 * cx px, 28 by default, the crop the settings bubble and the status band use); (cx, cy) is where
  // the head's centre and top sit in it. The sprite is drawn at 75 px (a 96-sprite-px window), so the box
  // shows a face and not just the crown that species.head marks (UX7 F2). A species that still
  // shows a back, a wing or a shell there gives species.json "face": {stage: [x, y, size]}: the face's
  // centre and the width of the window around it, in sprite px, and that wins.
  _headCrop(s, el, cx, cy) {
    if (!s.pet?.src || !s.drawn) return false;
    const [hx, hy] = s.species?.head?.[s.drawn] || [128, 96];
    const face = s.species?.face?.[s.drawn];
    let top = face ? hy : this._headTop(s.pet, hx, hy); // the head's top, where a hat sits
    if (top === null && !s.pet.complete) { // not drawn yet (a status opened at once): crop again when it is
      s.pet.addEventListener("load", () => { if (el.isConnected) this._headCrop(s, el, cx, cy); }, { once: true });
    }
    top ??= hy;
    // px per sprite px: the face's window fills the box; else a fixed 75 px sprite
    const k = face ? (cx * 2) / face[2] : (HEAD_SPRITE * (cx / 14)) / 256; // the 75 px sprite scales with the box
    el.style.setProperty("--say-img", `url("${s.pet.src}")`);
    el.style.setProperty("--say-size", `${(256 * k).toFixed(2)}px`);
    el.style.setProperty("--say-at", face ? `${(cx - face[0] * k).toFixed(2)}px ${(cx - face[1] * k).toFixed(2)}px`
      : `${(cx - hx * k).toFixed(2)}px ${(cy - top * k).toFixed(2)}px`);
    return true;
  }

  _statusMessage(s, message) {
    const note = s.status.querySelector(".status-feedback");
    if (!note) return;
    note.textContent = message;
    if (note.classList.contains("say")) this._headCrop(s, note, 14, 3); // its head, cropped from the sprite on show
    note.hidden = false;
    note.style.top = "";
    note.style.bottom = "";
    const tap = this._tapRect && Date.now() - this._tapRect.at < 6000 ? this._tapRect : null;
    if (tap && !note.classList.contains("say")) { // the foot note (sticky): lift it clear of the tapped row, not over it
      const hits = (box) => box.bottom > tap.top - 2 && box.top < tap.bottom + 2;
      if (hits(note.getBoundingClientRect())) {
        note.style.bottom = `${Math.max(0, s.status.getBoundingClientRect().bottom - tap.top + 2)}px`;
        if (hits(note.getBoundingClientRect())) note.style.bottom = ""; // no room above: leave it at the foot
      }
    }
    if (tap && note.classList.contains("say")) { // never hide the row just changed: the bubble drops to the foot
      const hits = (top, bottom) => bottom > tap.top - 2 && top < tap.bottom + 2;
      const box = note.getBoundingClientRect();
      const foot = s.status.getBoundingClientRect().bottom - 4 - box.height;
      if (hits(box.top, box.bottom) && !hits(foot, foot + box.height)) {
        note.style.top = `${foot - s.status.querySelector(".shead").getBoundingClientRect().top}px`;
      }
    }
    // Keyed: a new note restarts the 3.5 s, and the earlier timer is stopped silently (a forget drains it).
    const hide = () => {
      note.hidden = true;
      note.textContent = "";
    };
    this._later(s, 3500, hide, { key: "status.note", undo: hide });
  }

  // Fill the status screen; false if it already shows this (kept as is, so
  // its scroll position and focus survive the update).
  _setStatus(s, html) {
    if (s.statusHtml === html) return false;
    this._eraseLeft(s, html);
    // Keep focus on the same control (a toggle, the journal link) across the redraw.
    const active = this.shadowRoot?.activeElement;
    const key = s.status.contains(active) && active?.dataset?.focus;
    const controls = () => [...s.status.querySelectorAll("[data-focus]")];
    const index = key ? controls().indexOf(active) : -1;
    const keep = !s.status.contains(active) ? null
      : active.dataset?.finish !== undefined ? `.tile[data-finish="${active.dataset.finish}"]` // its marks move
        : active.className
          // not the classes a tap puts on for a moment (_tapped), or the redrawn button never matches (F4)
          ? `.${active.className.trim().split(/\s+/).filter((c) => !PASSING_CLASSES.has(c)).join(".")}${active.dataset?.gen ? `[data-gen="${active.dataset.gen}"]` : ""}` : null;
    s.statusHtml = html;
    s.status.innerHTML = html;
    this._statusCueWatch(s);
    if (key) {
      const buttons = controls();
      const target = buttons.find((b) => b.dataset.focus === key) ||
        buttons[Math.min(index, buttons.length - 1)] || s.status.querySelector(".sback");
      target?.focus({ preventScroll: true });
    } else if (keep) s.status.querySelector(keep)?.focus({ preventScroll: true });
    this._eraseNote(s); // an armed erase keeps saying what it erases through a redraw
    return true;
  }

  // "journal ›" on the status page (open) or "‹ status" in the journal's top band (back).
  _journalLink(s, open) {
    s.status.querySelector(open ? ".jlink" : ".sback")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      s.journal = open;
      s.finds = false;
      s.olderOpen = false; // older generations fold up with the journal
      s.tileSaid = null;
      s.refocus = null;
      s.journalAt = null; // a new open starts at the top, with no place to go back to
      if (open) this._loadPhotos(s); // a best friend's photos, theirs only
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      s.status.scrollTop = 0; // a new view starts at its top
      this._wipe(s);
      // Open: the band's back link, at the top where the view is (F5). Back: the link just used.
      s.status.querySelector(open ? ".sback" : ".jlink")?.focus({ preventScroll: true });
    });
  }

  // The top band of a deeper page, as the settings sheet has (UX fix 2, F3): the way back at
  // the left, the page's heading at the right, sticky. `page` marks which page is on show.
  _pageBand(back, title, page, note = "") {
    return `<div class="shead" data-page="${page}"><button class="sback">${back}</button>` +
      `<span class="stitle">${title}</span>${note}</div>`;
  }

  // Is this page (not its loading view) already on show? Then a redraw keeps it and its place (F2).
  _pageShown(s, page) {
    return !!s.status.querySelector(`.shead[data-page="${page}"]`);
  }

  // Focus a control once the page that has it is drawn (the back link lands on the door it used).
  _refocus(s) {
    if (!s.refocus) return;
    s.status.querySelector(s.refocus)?.focus({ preventScroll: true });
    s.refocus = null;
  }

  // Where the journal was being read, kept while a page opened from it is on show: the scroll,
  // for this pet and this kind of screen. _renderJournal uses it once, on the way back.
  _journalPlace(s) {
    return { top: s.status.scrollTop, id: s.ids?.["sensor.life_stage"], shared: sharedScreen() };
  }

  // Scroll to `top`, and again as a picture above it settles, until the reader scrolls.
  _holdScroll(s, top) {
    s.status.scrollTop = top;
    let last = s.status.scrollTop;
    s.status.querySelectorAll("img").forEach((img) => {
      if (img.complete) return;
      img.addEventListener("load", () => {
        if (s.status.scrollTop !== last || !s.journal) return;
        s.status.scrollTop = top;
        last = s.status.scrollTop;
      }, { once: true });
    });
  }

  // The world's creatures (unraised ones as silhouettes) and this device's past pets.
  async _renderJournal(s) {
    const heading = `journal · ${escape(this._worldName(s).toLowerCase())}`;
    const loading = `
      ${this._pageBand("‹ status", `${heading} · opening…`, "loading")}
      <div class="log">Gathering your pet's memories…</div>`;
    // Already drawn: a redraw (a tick, a message, the photos) replaces it in one go and keeps
    // its place, instead of passing through the short loading view (F2).
    if (!this._pageShown(s, "journal") && this._setStatus(s, loading)) this._journalLink(s, false);
    const stage = this._state(s, "sensor.life_stage")?.attributes || {};
    const roster = stage.roster || [];
    const raised = new Set();
    for (const other of this._slides) {
      const st = this._state(other, "sensor.life_stage")?.attributes;
      if (st?.world === stage.world) (st.raised || []).forEach((r) => raised.add(r));
    }
    const now = {
      generation: stage.generation || 1, name: this._hass.devices?.[s.ids?.device]?.name_by_user
        || this._hass.devices?.[s.ids?.device]?.name || "", species: stage.species,
      traits: stage.traits || [], levels: stage.trait_levels || {}, inherited: stage.inherited_trait,
      games: stage.games || {},
      upbringing: this._state(s, "sensor.life_stage")?.state === "adult" ? stage.upbringing : null,
      // Settled only on becoming a teen: a younger one's (a downgrade, a hand
      // edit) isn't shown.
      personality: ["teen", "adult"].includes(this._state(s, "sensor.life_stage")?.state) ? stage.personality : null,
      current: true,
    };
    const every = [...(stage.journal || []), now];
    const past = every.slice(-4);
    const older = every.slice(0, -4); // behind "older generations (N)"
    const ids = [...new Set([...roster, ...every.map((p) => p.species).filter(Boolean)])];
    const names = {};
    const pieces = {}; // each species' own activity pieces, for a retired parent's keepsake
    await Promise.all(ids.map((id) => loadJson(`sprites/${id}/species.json`)
      .then((d) => { names[id] = d.name; pieces[id] = d.together?.pieces; }).catch(() => { names[id] = id; })));
    if (!s.journal || s.finds) return; // closed (or on to the finds) while the names loaded
    const tiles = roster.map((id) => {
      const known = raised.has(id);
      return `<div class="jtile${known ? "" : " locked"}" data-id="${escape(id)}" data-name="${known ? escape(names[id]).toLowerCase() : ""}">` +
        `<img src="${BASE}/sprites/${id}/child_content_1.png?v=${VERSION}" alt="">` +
        `<span>${known ? escape(names[id]).toLowerCase() : "???"}</span></div>`;
    });
    // The family line, oldest first: each generation and its traits.
    const line = (p, at = "") =>
      `<div class="gen${p.current ? " now" : ""}"${at}>gen ${p.generation}${p.current ? " (now)" : ""} · ` +
      `${escape(p.name)} · ${escape((names[p.species] || "egg").toLowerCase())}` +
      `${p.age_days != null ? ` · ${Math.round(p.age_days)} days` : ""}` +
      `${p.upbringing ? ` · ${escape(p.upbringing)}` : ""}` +
      `${p.personality ? ` · ${escape(String(p.personality).replaceAll("_", " "))}` : ""}` +
      `${gamesPlayed(p.games) ? ` · ${gamesPlayed(p.games)} games` : ""}` +
      `${p.traits?.length ? `<br><span class="gt">${p.traits.map((t) =>
        traitLabel(t, p.levels?.[t], t === p.inherited)).join(" ")}</span>` : ""}` +
      `${this._keepsakeHtml(p, pieces[p.species])}</div>`;
    const attempts = this._bond(s)?.attempts;
    const record = attempts
      ? `<div class="gen">you two · ${attempts.finished + attempts.left} started · ${attempts.finished} finished · ${attempts.left} left early</div>`
      : "";
    const lines = past.map((p) => line(p));
    // The rest, oldest first, above the newest four; opened for as long as the journal is, and
    // then part of the page, so a redraw keeps the scroll and the focus (the first row's).
    const olderLines = () => older.map((p, i) => line(p, i ? "" : ' tabindex="-1" data-focus="older"')).join("");
    const olderLink = older.length && !s.olderOpen
      ? `<button class="jolder">older generations (${older.length})</button>` : "";
    const html = `
      ${this._pageBand("‹ status", `${heading} · gen ${stage.generation || 1}`, "journal", SAY_NOTE)}
      ${this._dreamSaid(s) ? `<div class="jdream">${escape(this._dreamSaid(s))}</div>` : ""}
      ${this._weekStrip(s)}
      <button class="flink">${findsShown() ? "finds" : "visitors"} ›</button>
      <div class="jgrid">${tiles.join("")}</div>
      <button class="wlink">every world ›</button>
      ${this._photoRow(s)}
      ${this._partyRow(s)}
      <div class="jlist">${record}${olderLink}<div class="jmore">${s.olderOpen ? olderLines() : ""}</div>${lines.join("")}${past.length < 2 ? "<div class=\"gt\">a week into adulthood, a pet can lay an egg</div>" : ""}${this._memories(stage.memories, now.name)}</div>`;
    const top = s.status.scrollTop;
    if (!this._setStatus(s, html)) {
      s.journalAt = null; // the page is already drawn: nothing to go back to
      return;
    }
    s.status.scrollTop = top; // the place a redraw found it at
    this._journalLink(s, false);
    this._findsLink(s, true);
    this._everyWorldLink(s, true);
    this._tileLines(s);
    this._refocus(s);
    const keepArt = () => s.status.querySelectorAll(".kart img").forEach((img) =>
      img.addEventListener("error", () => img.remove(), { once: true })); // a missing piece is left out
    keepArt();
    s.status.querySelector(".jolder")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      s.status.querySelector(".jmore").innerHTML = olderLines();
      keepArt();
      s.status.querySelector(".jolder")?.remove();
      s.olderOpen = true;
      // the button is gone: focus moves to the first revealed generation
      s.status.querySelector(".jmore .gen")?.focus({ preventScroll: true });
    });
    // Back from the finds or every world: the place the reading was left at, once, after the
    // older generations are open (the page has its full height). Only for the same pet and screen.
    const at = s.journalAt;
    s.journalAt = null;
    if (at && at.id === s.ids?.["sensor.life_stage"] && at.shared === sharedScreen()) this._holdScroll(s, at.top);
    s.status.querySelectorAll(".psave").forEach((button) => button.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      this._savePhoto(s, Number(e.currentTarget.dataset.gen));
    }));
  }

  // A retired parent's signature creation (its journal record's `keepsake`: {route "A"|"B", tier 1-3,
  // preferred}), as its own activity's pieces and a line naming the activity and the route. The
  // record is checked again here: a species or shape this card doesn't know draws nothing, and
  // the line stands without the pictures. Read-only; the new pet's own activity starts fresh.
  _keepsakeHtml(p, pieces) {
    const k = p?.keepsake;
    const route = k?.route === "A" ? 0 : k?.route === "B" ? 1 : -1;
    const title = WoodlandRules.titles[p?.species];
    const name = WoodlandRules.routes[p?.species]?.[route];
    if (route < 0 || !Number.isInteger(k.tier) || k.tier < 1 || k.tier > 3 || !title || !name) return "";
    const slots = route ? ["alternate", "detail", "gift"] : ["gift", "detail", "alternate"];
    const art = slots.slice(0, k.tier).map((slot) => pieces?.[slot]).filter((n) => typeof n === "string"
      && /^[a-z0-9_]+$/.test(n)).map((n) => `<img src="${BASE}/ui/${escape(p.species)}_${n}.png?v=${VERSION}" alt="">`);
    const way = k.preferred === true ? JOURNAL_COPY.keptFavourite : JOURNAL_COPY.keptLast;
    return `<br><span class="gk"><span class="kart">${art.join("")}</span>` +
      `<span>${JOURNAL_COPY.kept} ${escape(title.toLowerCase())}, ${escape(String(name).toLowerCase())} (${way})</span></span>`;
  }

  // --- A best friend's photo ---------------------------------------------------
  // Only the viewer's (virtual_pet/photos, never a sensor), never on a shared
  // screen; each drawn once and kept as a Blob behind a short blob: URL.

  // The journal's "photos" row: a print per generation, oldest first.
  _photoRow(s) {
    if (sharedScreen() || !s.photos?.size) return "";
    const prints = [...s.photos.values()].map(({ photo, url }) =>
      `<figure class="print"><img src="${url}" alt="${escape(this._photoAlt(photo))}">` +
      `<button class="bell psave" data-gen="${photo.generation}" ` +
      `aria-label="${escape(`save the photo of ${photo.name}, generation ${photo.generation}`)}">save</button></figure>`);
    return `<div class="photos"><span>photos</span><div class="prow">${prints.join("")}</div></div>`;
  }

  // The journal's "birthday parties" row (birthday plan 4.3, 7.2): a print for each year kept, the
  // viewer's own (mine, else the last visit's reply), the pet as it is now in the party hat with the
  // lit cake, and the line under it. Until a print is drawn (or when none can be: an egg, a tainted
  // canvas) the small cake icon stands in. None on a shared screen, and gone with the list
  // ("forget my birthday" empties it).
  _partyRow(s) {
    if (sharedScreen()) return "";
    const years = this._partyYears(s);
    if (!years.length) return "";
    const name = this._birthdayName(s);
    const want = this._partyPrintWant(s);
    if (want && years.some((y) => s.partyPrints?.get(y)?.sig !== want.sig(y))) this._loadPartyPrints(s);
    const prints = [];
    const lines = [];
    for (const y of years) {
      const line = escape(partyKeepsakeLine(name, y));
      const p = want && s.partyPrints?.get(y);
      if (p?.url && p.sig === want.sig(y)) {
        prints.push(`<figure class="print pparty"><img src="${p.url}" alt="${escape(`photo of ${want.name || "your pet"}, ${partyKeepsakeLine(name, y)}`)}">` +
          `<figcaption>${line}</figcaption></figure>`);
      } else {
        lines.push(`<div class="gen"><img src="${BASE}/ui/party_cake_lit.png?v=${VERSION}" alt="" ` +
          `style="width:20px;height:18px;image-rendering:pixelated;vertical-align:middle"> ${line}</div>`);
      }
    }
    return `<div class="photos"><span>birthday parties</span>${prints.length ? `<div class="prow">${prints.join("")}</div>` : ""}${lines.join("")}</div>`;
  }

  _partyYears(s) {
    return [...new Set((s.mine?.parties || s.bdayReply?.parties || []).filter((y) => typeof y === "string"))];
  }

  // The party print's pet: the one on this slide as it is now (accepted, plan 7.2: after it grows, the
  // print shows the new stage). null for an egg or a pet not known yet.
  _partyPrintWant(s) {
    const life = this._state(s, "sensor.life_stage");
    const species = life?.attributes?.species;
    const stage = life?.state;
    if (!species || !stage || stage === "egg" || s.egg) return null;
    const dev = this._hass.devices?.[s.ids?.device];
    const name = dev?.name_by_user || dev?.name || "";
    return { species, stage, name, sig: (y) => JSON.stringify([species, stage, name, y]) };
  }

  // Draw the party prints the row wants, one load in flight per slide. A draw that fails is kept as
  // failed (no URL), so the redraw it asks for does not ask again.
  _loadPartyPrints(s) {
    if (!s.partyLoad) s.partyLoad = this._drawPartyPrints(s).finally(() => { s.partyLoad = null; });
    return s.partyLoad;
  }

  async _drawPartyPrints(s) {
    const id = s.ids?.["sensor.life_stage"];
    const want = this._partyPrintWant(s);
    if (!id || !want || sharedScreen()) return;
    const epoch = s.photoEpoch || 0;
    const years = this._partyYears(s);
    const kept = s.partyPrints || new Map();
    const next = new Map();
    const made = [];
    for (const y of years) {
      const sig = want.sig(y);
      const had = kept.get(y);
      if (had?.sig === sig) {
        next.set(y, had);
        continue;
      }
      const photo = { species: want.species, stage: want.stage, name: want.name };
      const print = await this._renderPhoto(photo, { party: { year: y } }).then((canvas) => new Promise((resolve, reject) => {
        try {
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no print"))), "image/png");
        } catch (err) {
          reject(err);
        }
      })).then((blob) => ({ url: URL.createObjectURL(blob) })).catch(() => ({ url: null }));
      if (print.url) made.push(print.url);
      next.set(y, { ...print, sig });
    }
    // Dropped meanwhile (another pet, a shared screen), or the journal closed: nothing kept.
    if ((s.photoEpoch || 0) !== epoch || s.ids?.["sensor.life_stage"] !== id || sharedScreen() || !s.journal) {
      made.forEach((url) => URL.revokeObjectURL(url));
      return;
    }
    for (const [y, p] of kept) if (next.get(y) !== p && p.url) URL.revokeObjectURL(p.url);
    s.partyPrints = next;
    if (s.journal && !s.finds) this._renderJournal(s); // never over the finds page
  }

  _photoAlt(photo) {
    return `photo of ${photo.name}, best friends, ${localDay(photo.on, this._hass?.locale?.language)}`;
  }

  // Fetch the viewer's photos when the journal opens, and draw the new ones.
  _loadPhotos(s) {
    // One load in flight per slide: a second open shares it.
    if (!s.photoLoad) s.photoLoad = this._fetchPhotos(s).finally(() => { s.photoLoad = null; });
    return s.photoLoad;
  }

  async _fetchPhotos(s) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id || !this._hass.user || sharedScreen()) return;
    const epoch = s.photoEpoch || 0;
    let photos;
    try {
      photos = (await this._hass.callWS({ type: "virtual_pet/photos", entity_id: id }))?.photos || [];
    } catch (err) {
      return; // an older integration: no photos
    }
    const kept = s.photos || new Map();
    const next = new Map();
    const made = [];
    for (const photo of photos) {
      const sig = JSON.stringify(photo);
      const had = kept.get(photo.generation);
      if (had?.sig === sig) {
        next.set(photo.generation, had);
        continue;
      }
      // A tainted canvas (a Cast receiver) or a missing creature: no print.
      const print = await this._printPhoto(photo).catch(() => null);
      if (print) {
        made.push(print);
        next.set(photo.generation, { ...print, sig, photo });
      }
    }
    if ((s.photoEpoch || 0) !== epoch || s.ids?.["sensor.life_stage"] !== id || sharedScreen()) {
      made.forEach((p) => URL.revokeObjectURL(p.url)); // dropped meanwhile
      return;
    }
    for (const [gen, p] of kept) if (next.get(gen) !== p) URL.revokeObjectURL(p.url);
    s.photos = next;
    if (s.journal && !s.finds) this._renderJournal(s); // never over the finds page
  }

  // A photo as a PNG: the Blob, its URL, and the File a share sheet takes
  // (made now, so "save" can share straight from the tap).
  async _printPhoto(photo) {
    const canvas = await this._renderPhoto(photo);
    const blob = await new Promise((resolve, reject) => {
      try {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no print"))), "image/png");
      } catch (err) {
        reject(err);
      }
    });
    const name = `${String(photo.name).replace(/[\\/:*?"<>|]+/g, "").trim() || "pet"}-best-friends.png`;
    const file = typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null;
    return { blob, url: URL.createObjectURL(blob), file, name };
  }

  // Draw a photo: a cream print with a thicker bottom edge, the creature's day
  // backdrop cropped square, the pet as it was (its drawn stage, scale and
  // perch, as on the shelf), one flair per place, its name and the day.
  // sprite: false leaves the pet out (card-check compares the two). party: {year} makes the
  // birthday party print (plan 7.2): no flair, the party hat on the pet and the lit cake beside it,
  // "birthday party ♪" and the year under its name.
  async _renderPhoto(photo, { sprite = true, party = null } = {}) {
    const sp = await loadJson(`sprites/${photo.species}/species.json`);
    const { w, h, px, pic, edge } = PHOTO;
    const stage = sp.stages?.includes(photo.stage) ? photo.stage
      : sp.stage_fallback?.[photo.stage] || sp.stages?.[sp.stages.length - 1];
    const traits = party ? [] : (photo.traits || []).filter((t) => FLAIR[t]);
    const shown = ["head", "air", "ground"].map((place) => [place, traits.find((t) => FLAIR[t].place === place)])
      .filter(([, t]) => t);
    const flairSrc = (t) => `${BASE}/ui/flair_${FLAIR[t].art ? `${t}_1` : t}.png?v=${VERSION}`;
    const bg = sp.backgrounds?.day || Object.values(sp.backgrounds || {})[0];
    const srcs = [
      bg ? spriteSrc(photo.species, bg) : null,
      sprite ? spriteSrc(photo.species, `${stage}_content_1`) : null,
      sp.perch ? spriteSrc(photo.species, sp.perch) : null,
      ...shown.map(([, t]) => flairSrc(t)),
    ];
    let back, pet, perch, pieces;
    try {
      [back, pet, perch, ...pieces] = await Promise.all(srcs.map((src, i) => (src ? (i > 2 ? loadImage(src).catch(() => null) : loadImage(src)) : null)));
    } finally {
      releaseImages(srcs.filter(Boolean)); // the locals hold them for the draw; the map does not keep them
    }
    let hatImg = null, cakeImg = null;
    if (party) {
      const props = [`${BASE}/ui/season_party_${PARTY.costumes[0].art}.png?v=${VERSION}`, `${BASE}/ui/party_cake_lit.png?v=${VERSION}`];
      try {
        [hatImg, cakeImg] = await Promise.all(props.map((src) => loadImage(src).catch(() => null)));
      } finally {
        releaseImages(props);
      }
    }
    try {
      await document.fonts?.load("22px Tiny5");
    } catch (err) {
      // no font loading: the fallback face draws the words
    }
    const canvas = document.createElement("canvas");
    canvas.width = w * px;
    canvas.height = h * px;
    const g = canvas.getContext("2d");
    g.scale(px, px);
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#f6efdc";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#3a2a1a";
    g.fillRect(edge - 2, edge - 2, pic + 4, pic + 4);
    g.save();
    g.beginPath();
    g.rect(edge, edge, pic, pic);
    g.clip();
    if (back) {
      const side = Math.min(back.naturalWidth, back.naturalHeight);
      g.drawImage(back, (back.naturalWidth - side) / 2, back.naturalHeight - side, side, side, edge, edge, pic, pic);
    } else {
      g.fillStyle = "#2b2f3a";
      g.fillRect(edge, edge, pic, pic);
    }
    // The shelf's pet box: 62% of the scene's height, its feet 4% up, centred;
    // species.json "scale" grows it about its feet. The scene is 384 px tall.
    const ks = pic / 384;
    const box = 0.62 * pic * (sp.scale?.[stage] || 1);
    const cx = edge + pic / 2;
    const left = cx - box / 2;
    const top = edge + pic * 0.96 - box;
    const k = box / 256;
    const [hx, hy] = sp.head?.[stage] || [128, 96];
    const head = { x: left + hx * k, y: top + hy * k };
    if (cakeImg) { // behind the pet, beside it
      const c = partyCakeBox({ edge, pic, cx, box, away: head.x >= cx ? -1 : 1, ratio: cakeImg.naturalWidth / cakeImg.naturalHeight });
      g.drawImage(cakeImg, c.x, c.y, c.w, c.h);
    }
    if (perch) g.drawImage(perch, left, top, box, box);
    if (pet) g.drawImage(pet, left, top, box, box);
    const seat = hatImg && pet ? partyHatSeat(sp, stage, (x, y) => this._headTop(pet, x, y)) : null;
    if (seat) { // placed by its bottom middle, brim sunk in, as _costume places it on the screen
      const { sink, width } = PARTY.costumes[0];
      const hw = width * ks;
      const hh = hw * hatImg.naturalHeight / hatImg.naturalWidth;
      g.drawImage(hatImg, left + seat.x * k - hw / 2, top + (seat.top + sink) * k - hh, hw, hh);
    }
    const fy = top + 224 * k;
    const half = box * 0.32;
    const away = head.x >= cx ? -1 : 1; // the air's flair on the other side from the head
    shown.forEach(([place, t], i) => {
      const img = pieces[i];
      if (!img) return;
      const fw = img.naturalWidth * ks;
      const fh = img.naturalHeight * ks;
      // Placed by its bottom middle, as the shelf's flair is.
      const at = place === "head" ? [head.x + (t === "thunder_heart" ? 6 : 0), head.y - 6 * ks]
        : place === "air" ? [cx + away * half * 1.4, head.y + 18 * ks]
          : [cx + (PHOTO_GROUND[t] ?? 1.35) * half, fy + (PHOTO_GROUND_DY[t] ?? 2) * ks];
      g.drawImage(img, at[0] - fw / 2, at[1] - fh, fw, fh);
    });
    g.restore();
    g.fillStyle = "#3a2a1a";
    g.textAlign = "center";
    g.font = "400 22px Tiny5, monospace";
    g.fillText(photo.name, w / 2, edge + pic + 36, pic);
    g.font = "400 14px Tiny5, monospace";
    g.fillText(party ? PARTY_PRINT : "best friends ♥", w / 2, edge + pic + 58, pic);
    g.font = "400 12px Tiny5, monospace";
    g.fillStyle = "#6a5a44";
    g.fillText(party ? String(party.year) : localDay(photo.on, this._hass?.locale?.language), w / 2, edge + pic + 78, pic);
    return canvas;
  }

  // "save": the share sheet where there is one (straight from the tap: WebKit
  // drops the gesture after an await), else the picture in a dialog.
  _savePhoto(s, gen) {
    const p = s.photos?.get(gen);
    if (!p || sharedScreen()) return;
    const files = p.file ? [p.file] : null;
    if (files && navigator.canShare?.({ files })) {
      navigator.share({ files, title: "best friends ♥" }).then(
        () => this._statusMessage(s, "shared"),
        (err) => { if (err?.name !== "AbortError") this._photoDialog(s, gen); }, // cancelled: done
      );
      return;
    }
    this._photoDialog(s, gen);
  }

  // The picture full size, above everything (a modal <dialog>: focus kept in
  // it, Escape closes), to press and hold; a download link outside the apps.
  _photoDialog(s, gen) {
    const p = s.photos?.get(gen);
    if (!p) return;
    let dialog = this.shadowRoot.querySelector(".photo-dialog");
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "photo-dialog";
      dialog.innerHTML = `<img class="pbig" alt=""><p>press and hold the picture to save it</p>` +
        `<p class="pcomputer" hidden>you can save it from a computer</p><a class="pdownload"></a><button class="bell pclose">close</button>`;
      // It stops every tap: nothing behind it reacts. A tap outside it closes it.
      dialog.addEventListener("click", (e) => {
        e.stopPropagation();
        const box = dialog.getBoundingClientRect();
        const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
        if (e.target === dialog && !inside) {
          this._touchChirp(e, this._photoFor?.s);
          dialog.close();
        }
      });
      dialog.querySelector(".pclose").addEventListener("click", () => dialog.close());
      dialog.querySelector(".pdownload").addEventListener("click", () => {
        if (this._photoFor) this._statusMessage(this._photoFor.s, "saved");
      });
      dialog.addEventListener("close", () => {
        const was = this._photoFor;
        this._photoFor = null;
        // Back to its "save" (the journal may have been redrawn meanwhile).
        was?.s.status.querySelector(`.psave[data-gen="${was.gen}"]`)?.focus({ preventScroll: true });
      });
      this.shadowRoot.append(dialog);
    }
    const img = dialog.querySelector(".pbig");
    img.src = p.url;
    img.alt = this._photoAlt(p.photo);
    const link = dialog.querySelector(".pdownload");
    link.href = p.url;
    link.download = p.name;
    link.textContent = p.name;
    link.hidden = inCompanionApp(); // the apps don't download; press and hold there
    dialog.querySelector(".pcomputer").hidden = !inAndroidApp();
    this._photoFor = { s, gen };
    if (!dialog.open) {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute("open", "");
    }
  }

  // --- Every world (top10 8a) ---------------------------------------------------
  // Each world's creatures, one row a world: drawn and named if a pet on this card has
  // raised it (any world: a device that changed world keeps its `raised`), "???" if
  // not, as in the journal. Nothing locked, nothing counted (owner Q6), no new state.

  // "every world ›" under the journal's grid (open) or "‹ journal" on the page (back).
  _everyWorldLink(s, open) {
    s.status.querySelector(open ? ".wlink" : ".sback")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      if (open) s.journalAt = this._journalPlace(s); // back to the same place in the journal
      s.everyWorld = open;
      s.journal = !open;
      s.tileSaid = null;
      // Open: the band's back link (F5). Back: the journal's "every world ›", once it's drawn.
      s.refocus = open ? null : ".wlink";
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      s.status.scrollTop = 0; // a new view starts at its top
      this._wipe(s);
      if (open) s.status.querySelector(".sback")?.focus({ preventScroll: true });
    });
  }

  async _renderEveryWorld(s) {
    const loading = this._pageBand("‹ journal", "every world · opening…", "loading");
    if (!this._pageShown(s, "every") && this._setStatus(s, loading)) this._everyWorldLink(s, false); // F2
    const raised = new Set();
    for (const other of this._slides) (this._state(other, "sensor.life_stage")?.attributes.raised || []).forEach((r) => raised.add(r));
    // The pet's own world first, then the rest in catalog order (F11).
    const worlds = Object.entries(this._worlds || {})
      .sort(([a], [b]) => (b === s.worldKey) - (a === s.worldKey));
    // A creature whose species.json won't load isn't ready: no tile (never a broken image).
    const names = {};
    await Promise.all(worlds.flatMap(([, w]) => (w.roster || []).map((id) => loadJson(`sprites/${id}/species.json`)
      .then((d) => { names[id] = d.name || id; }).catch(() => {}))));
    if (!s.everyWorld) return; // closed (or back to the journal) while the names loaded
    const rows = worlds.map(([, w]) => {
      const tiles = (w.roster || []).filter((id) => names[id]).map((id) => {
        const known = raised.has(id);
        return `<div class="jtile${known ? "" : " locked"}" data-id="${escape(id)}" data-name="${known ? escape(names[id]).toLowerCase() : ""}">` +
          `<img src="${BASE}/sprites/${id}/child_content_1.png?v=${VERSION}" alt="">` +
          `<span>${known ? escape(names[id]).toLowerCase() : "???"}</span></div>`;
      });
      return tiles.length ? `<div class="sec lc">${escape((w.name || "").toLowerCase())}</div><div class="jgrid">${tiles.join("")}</div>` : "";
    });
    const html = `
      ${this._pageBand("‹ journal", "every world", "every", SAY_NOTE)}
      ${rows.join("")}`;
    const top = s.status.scrollTop;
    if (!this._setStatus(s, html)) return;
    s.status.scrollTop = top; // F2: a redraw keeps its place
    this._everyWorldLink(s, false);
    this._tileLines(s);
    this._refocus(s);
  }

  // A tap on a creature's tile: the pet says one line, once a tile for as long as the page
  // is open (UX fix 2, F14). A raised one it names, an unmet one is still a silhouette.
  _tileLines(s) {
    s.status.querySelectorAll(".jtile").forEach((tile) => tile.addEventListener("click", () => {
      const said = (s.tileSaid ??= new Set());
      if (said.has(tile.dataset.id)) return;
      said.add(tile.dataset.id);
      const at = tile.getBoundingClientRect(); // the bubble must not cover the tile just tapped
      this._tapRect = { top: at.top, bottom: at.bottom, at: Date.now() };
      this._statusMessage(s, tile.classList.contains("locked") ? STATUS_COPY.tileUnmet
        : STATUS_COPY.tileRaised(tile.dataset.name));
    }));
  }

  // --- The finds page (visitors v2 §4, V-D) --------------------------------------
  // This world's visitors and finds, read on open from virtual_pet/collection (never a
  // sensor) and kept only while the page is: never in localStorage. The viewer's gifts
  // (`gifts`, sent only when `shared` is false) put a ♥ on their tiles, on their own
  // screen only; a shared screen's flip drops the page and its ♥ (_dropFinds).

  // "finds ›" in the journal's foot (open) or "‹ journal" on the page (back).
  _findsLink(s, open) {
    s.status.querySelector(open ? ".flink" : ".sback")?.addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      s.finds = open;
      s.journal = !open;
      s.tileSaid = null;
      s.refocus = open ? null : ".flink"; // back lands on "finds ›" once the journal is drawn
      if (open) {
        this._dropFinds(s); // read again on each open: the page only grows
        s.journalAt = this._journalPlace(s); // back to the same place in the journal
        this._loadFinds(s);
      }
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      s.status.scrollTop = 0; // a new view starts at its top
      this._wipe(s);
    });
  }

  // Read the page once per open (one read in flight a slide); a reply for another pet,
  // or from before a shared-screen flip, is dropped. An error keeps the page on show with a
  // "retry" (s.findsError): only that tap reads again, never a redraw.
  _loadFinds(s) {
    if (!s.findsLoad) {
      // After the assignment, so an instant failure finds its own read already in place.
      const load = Promise.resolve().then(() => this._fetchFinds(s)).finally(() => { if (s.findsLoad === load) s.findsLoad = null; });
      s.findsLoad = load;
    }
    return s.findsLoad;
  }

  async _fetchFinds(s) {
    const id = s.ids?.["sensor.life_stage"];
    const epoch = s.findsEpoch || 0;
    const shared = sharedScreen();
    const stale = () => (s.findsEpoch || 0) !== epoch || s.ids?.["sensor.life_stage"] !== id || sharedScreen() !== shared;
    let reply = null;
    try {
      if (!id) throw new Error("no pet");
      reply = await this._hass.callWS({ type: "virtual_pet/collection", entity_id: id, shared });
      if (!reply || typeof reply !== "object") throw new Error("no page");
    } catch (err) {
      if (stale() || !s.finds) return;
      s.findsError = true;
      s.findsLoad = null; // it is over: the retry may start the next
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      return;
    }
    if (stale()) return;
    s.findsError = false;
    s.findsData = { reply, own: !shared, id };
    if (s.finds) this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
  }

  _renderFinds(s) {
    // Data for another pet, or read on the other kind of screen (its ♥ are the viewer's), is not shown.
    const data = s.findsData && s.findsData.id === s.ids?.["sensor.life_stage"] && s.findsData.own === !sharedScreen()
      ? s.findsData : null;
    if (!data && !s.findsLoad && !s.findsError) this._loadFinds(s); // dropped meanwhile (a shared-screen flip)
    const key = data?.reply?.world || s.worldKey;
    const world = this._worlds?.[key];
    // Named by what it shows: visitors only when FINDS_SHOWN is off (top10 7a).
    const head = `${findsShown() ? "finds" : "visitors"} · ${escape((world?.name || this._worldName(s)).toLowerCase())}`;
    let html;
    if (!data && s.findsError) {
      const busy = !!s.findsLoad;
      html = `
      ${this._pageBand("‹ journal", head, "finds", SAY_NOTE)}
      <div class="log ferror" role="status">couldn't load the ${findsShown() ? "finds" : "visitors"}.</div>
      <button class="bell fretry" data-focus="fretry" aria-disabled="${busy}">${busy ? "trying…" : "retry"}</button>`;
    } else if (!data) {
      html = this._pageBand("‹ journal", `${head} · opening…`, "loading");
    } else {
      const own = data.own && !sharedScreen();
      const tile = (t) => {
        const src = t.kind === "visitor" ? `${BASE}/ui/visitor_${t.artWorld || key}_${t.id}_1.png?v=${VERSION}`
          : `${BASE}/ui/find_${key}_${t.id}.png?v=${VERSION}`;
        const cls = `ftile${t.kind === "visitor" ? " vis" : ""}${t.met ? "" : " locked"}`;
        // An unmet one: the art's silhouette, with no name, no alt and no label.
        if (!t.met) return `<div class="${cls}"><img src="${src}" alt=""></div>`;
        return `<div class="${cls}"><img src="${src}" alt=""><span>${escape(t.name || "")}</span>` +
          `${t.heart ? `<span class="fheart">♥</span>` : ""}</div>`;
      };
      const tiles = collectionTiles(world, data.reply, own);
      html = `
      ${this._pageBand("‹ journal", head, "finds", SAY_NOTE)}
      <div class="fgrid">${tiles.filter((t) => t.kind === "visitor").map(tile).join("")}</div>
      ${findsShown() ? `<div class="fgrid">${tiles.filter((t) => t.kind === "find").map(tile).join("")}</div>` : ""}`;
    }
    if (!this._setStatus(s, html)) return;
    this._findsLink(s, false);
    const retry = s.status.querySelector(".fretry");
    if (retry) {
      retry.addEventListener("click", (e) => {
        e.stopPropagation(); // the screen behind would close the status
        if (!s.finds || !s.findsError || s.findsLoad) return; // a read is already running, or the page is gone
        this._tapped(e.currentTarget);
        this._loadFinds(s);
        this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      });
      // The failure just drawn: focus moves from the back link to "retry". Never from elsewhere.
      const active = this.shadowRoot?.activeElement;
      if (!s.findsLoad && active?.classList.contains("sback") && s.status.contains(active)) retry.focus({ preventScroll: true });
    }
  }

  // Forget a slide's finds page (another pet, a shared-screen flip, the sheet closed).
  _dropFinds(s) {
    s.findsEpoch = (s.findsEpoch || 0) + 1;
    s.findsLoad = null; // a read still running will find its epoch stale
    s.findsData = null;
    s.findsError = false;
    s.journalAt = null; // the place goes with the page it was kept for
  }

  // Forget a slide's photos (another pet on it, or a shared screen now).
  _dropPhotos(s) {
    s.photoEpoch = (s.photoEpoch || 0) + 1;
    s.photoLoad = null; // a load still running will find its epoch stale
    s.photos?.forEach((p) => URL.revokeObjectURL(p.url));
    s.photos = null;
    s.partyLoad = null;
    s.partyPrints?.forEach((p) => { if (p.url) URL.revokeObjectURL(p.url); });
    s.partyPrints = null;
    if (this._photoFor?.s === s) this.shadowRoot.querySelector(".photo-dialog")?.close();
  }

  // Seasonal firsts and other moments the family remembers, newest first.
  // `name` is the pet's now: a row from a pet without its own name (an old save) uses it.
  _memories(memories, name) {
    if (!memories?.length) return "";
    let sitter = 0;
    const shown = [...memories].reverse().slice(0, MEMORIES_SHOWN)
      .filter((m) => m.kind !== "sitter_visit" || ++sitter <= SITTER_MEMORIES_SHOWN);
    const items = shown.map((m) => {
      const when = new Date(m.at * 1000).toLocaleDateString(undefined,
        { month: "short", day: "numeric", year: "numeric" });
      const label = MEMORY_LINES[m.kind]?.(m, name) || MEMORY_LABELS[m.kind] || m.kind.replace("_", " ");
      return `${escape(label)}, ${escape(when)}`;
    });
    return `<div class="gen"><span class="gt">memories: ${items.join(" · ")}</span></div>`;
  }

  _worldName(s) {
    return s.world?.name || "";
  }
}

