// The first tap of the two erasing controls says what it erases, as the server does it
// (virtual_pet/memory off drops only the memory; forget_me drops the person's whole record
// for every pet, and bonds stay). `on` is the armed button, so a note never outlives its page.
const ERASE_EXPLAIN = {
  memory_off: {
    on: ".bell.memory, .mstop",
    armed: "turn off", // the armed button says what the next tap does
    text: "all pets forget what you told them. birthday and bonds stay.",
  },
  forget_me: {
    on: ".bell.forgetme",
    armed: "erase data",
    text: "erase your birthday, answers and settings on all pets. bonds stay.",
  },
};
let ERASE_SEQ = 0;
class HatchPetCardSheets extends HatchPetCardStatus {
  // --- The shell picker (in the settings sheet) --------------------------------

  // The picker opens only on a personal screen, and only if the server offers shells.
  _shellPickable(s) {
    return !sharedScreen() && Array.isArray(this._state(s, "sensor.life_stage")?.attributes.shell_finish_options);
  }

  // A pick's name: a finish, or (null, or the world's own key) the world's own.
  _shellName(s, key) {
    return key == null || key === s.world.shell?.finish ? `${this._worldName(s).toLowerCase()} (default)` : finishName(key);
  }

  // A tile's data-finish: "" is the world's own, listed first.
  _tileId(s, key) {
    return key == null || key === s.world.shell?.finish ? "" : key;
  }

  // Leave the picker: an unsaved preview goes and the shell wears its pick again.
  // Every exit calls it: back, the status closing (_toggleStatus), a swipe (_go),
  // another pet (_forget), a shared screen (_goShared).
  _closePicker(s) {
    s.picker = false;
    s.pickerNote = null;
    if (s.previewFinish === undefined) return;
    s.previewFinish = undefined;
    if (s.device && s.world) this._dress(s, this._shellKey(s));
  }

  // Back on the settings sheet from a page under it (the shell picker, "add a shell"): the row that
  // led there takes the focus and sits halfway down, not wherever the other page's scroll was. On a
  // short screen (149 px at 300) halfway would tuck its top under the sticky band: it stops 2 px clear.
  _settingsBackTo(s, link) {
    if (!link) return;
    link.focus({ preventScroll: true });
    const box = s.status.getBoundingClientRect();
    const at = link.getBoundingClientRect();
    const band = s.status.querySelector(".shead")?.getBoundingClientRect().bottom ?? box.top;
    s.status.scrollTop += Math.min((at.top + at.bottom - box.top - box.bottom) / 2, at.top - band - 2);
  }

  // The picker: the world's own first, then every finish by group; a locked one shows
  // the stage that opens it. Drawn from the saved pick only, so a hass update leaves
  // it (and its scroll) alone; the preview's mark is put on in place (_pickerMarks).
  _renderPicker(s) {
    const stage = this._state(s, "sensor.life_stage")?.attributes || {};
    const options = new Set(stage.shell_finish_options || []);
    const locked = stage.shell_locked || {};
    const own = s.world.shell?.finish;
    const color = s.world.shell?.color || "#e8834a";
    const now = this._tileId(s, this._shellChoice(s));
    const tile = (key) => {
      const id = this._tileId(s, key);
      const isOwn = key == null || key === own;
      const name = isOwn ? this._worldName(s).toLowerCase() : finishName(key); // the world's own: its name only (F6)
      const open = key == null || options.has(key);
      const at = open ? null : locked[key];
      const unlock = at === "teen" ? "teen · 5 days" : at;
      const aria = at ? `${name} shell, opens at ${at}${at === "teen" ? ", after 5 days of growth" : ""}` : `${name} shell`;
      return `<button class="tile${id === now ? " now" : ""}${open ? "" : " locked"}" data-finish="${id}" ` +
        `aria-label="${escape(aria)}"><span class="sw" style="background: ${finishSwatch(key ?? own, color)}"></span>` +
        `<span class="tname">${escape(name)}</span><span class="tsub">${isOwn ? (id === now ? "default · now" : "default") : id === now ? "now" : unlock ? escape(unlock) : ""}</span></button>`;
    };
    const groups = SHELL_GROUPS.map(([head, keys], i) => `<div class="sec" data-group="${head}">${head}</div><div class="tiles">` +
      `${i === 0 ? tile(null) : ""}${keys.filter((k) => k !== own).map(tile).join("")}</div>`).join("");
    const html = `
      <div class="shead"><button class="sback pback" aria-label="back to settings">‹ settings</button>
        <button class="bell puse" aria-label="${escape(this._useAria(s, this._shellChoice(s)))}" aria-disabled="true">use</button>${SAY_NOTE}</div>
      ${Object.keys(locked).length ? '<div class="shellnote">locked finishes open when your pet grows. each tile shows the stage it needs.</div>' : ""}
      ${groups}`;
    if (!this._setStatus(s, html)) return;
    this._pickerMarks(s);
    if (s.pickerNote && Date.now() < s.pickerNote.until) this._statusMessage(s, s.pickerNote.text); // a redraw dropped it
    const log = () => this._state(s, "sensor.last_care")?.attributes.log || [];
    s.status.querySelectorAll(".sec, .shead").forEach((h) => h.addEventListener("click", (e) => e.stopPropagation()));
    s.status.querySelector(".pback").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      this._closePicker(s);
      this._renderStatus(s, log());
      // Back at the shell row, not at the sheet's top with the row some 370 px down (V16).
      s.status.scrollTop = 0;
      this._settingsBackTo(s, s.status.querySelector(".shellrow"));
    });
    s.status.querySelectorAll(".tile").forEach((t) => t.addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(t);
      if (t.classList.contains("locked")) {
        const at = locked[t.dataset.finish];
        this._pickerNote(s, at === "teen" ? "opens at teen, after 5 days of growth" : `opens at ${at}`);
        return;
      }
      // The live shell is the preview: no save, no redraw of the view.
      s.previewFinish = t.dataset.finish || null;
      this._dress(s, this._shellKey(s));
      this._pickerMarks(s);
    }));
    s.status.querySelector(".puse").addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.currentTarget.getAttribute("aria-disabled") === "true") return; // nothing new to save (F7)
      this._tapped(e.currentTarget);
      this._saveShell(s, s.previewFinish);
    });
  }

  // The tile on the shell now (a preview, else the pick) is marked, and `use` names it.
  _pickerMarks(s) {
    if (!s.picker) return;
    const key = s.previewFinish !== undefined ? s.previewFinish : this._shellChoice(s);
    const sel = this._tileId(s, key);
    const now = this._tileId(s, this._shellChoice(s));
    s.status.querySelectorAll(".tile").forEach((t) => {
      const on = t.dataset.finish === sel;
      t.classList.toggle("sel", on);
      t.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const use = s.status.querySelector(".puse");
    use?.setAttribute("aria-label", this._useAria(s, key));
    // `use` is the confirm step: dimmed until the preview differs from the saved pick (F7).
    use?.setAttribute("aria-disabled", String(s.previewFinish === undefined || this._tileId(s, s.previewFinish) === now));
  }

  // `use`'s label: the finish it saves, or the world's own.
  _useAria(s, key) {
    return this._tileId(s, key) === "" ? "use the world's own shell" : `use ${finishName(key)} shell`;
  }

  // A picker line that a redraw (the sensor's push after a save) puts back.
  _pickerNote(s, text) {
    s.pickerNote = { text, until: Date.now() + 3500 };
    this._statusMessage(s, text);
  }

  // Save a pick (null: the world's own) through the websocket only: no service
  // fallback, since a service call is logged with who made it. The shell wears the
  // pick from the tap (so closing before the reply doesn't flicker); a failure puts
  // it back on the saved one and keeps the picker open.
  _saveShell(s, key) {
    const id = s.ids?.["sensor.life_stage"];
    this._shellSettled(s);
    s.shellPending = key;
    const failed = (code) => {
      if (s.ids?.["sensor.life_stage"] !== id) return; // another pet by now
      if (s.shellPending === key) this._shellSettled(s);
      s.previewFinish = undefined;
      this._dress(s, this._shellKey(s));
      if (code === "shell_locked") s.statusHtml = null; // its options moved on: draw them again
      if (s.picker) this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      this._pickerMarks(s);
      this._pickerNote(s, SHELL_ERRORS[code] || "hmm, that didn't work. try again soon");
    };
    if (!id) {
      failed("no_pet");
      return;
    }
    let timer;
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject({ code: "timeout" }), 10000); });
    Promise.race([this._hass.callWS({ type: "virtual_pet/set_shell", entity_id: id, finish: key }), late])
      .finally(() => clearTimeout(timer))
      .then(() => {
        if (s.ids?.["sensor.life_stage"] !== id) return;
        clearTimeout(s.shellPendingTimer);
        if (s.shellPending === key) s.shellPendingTimer = setTimeout(() => {
          s.shellPending = undefined;
          this._redraw(s);
        }, 5000);
        s.previewFinish = undefined;
        this._dress(s, this._shellKey(s));
        if (s.picker) this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []); // `now` moves
        this._pickerNote(s, key === null ? "back to the world's own ♪" : "shell saved ♪");
        this._settingsChanged(s, "shell");
      })
      .catch((err) => failed(err?.code));
  }

  // The gear in the status view's corner: opens the settings sheet.
  _gearButton() {
    return `<button class="gear" aria-label="settings">${GEAR_ICON}</button>`;
  }

  _gearLink(s) {
    s.status.querySelector(".gear").addEventListener("click", (e) => {
      e.stopPropagation(); // the screen behind would close the status
      this._tapped(e.currentTarget);
      s.settings = true;
      s.fold = null; // every section shut: the sheet opens as its headings (U8)
      s.addShell = null; // the settings sheet opens on itself
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      s.status.scrollTop = 0; // a new view starts at its top
      this._wipe(s);
      s.status.querySelector(".sback")?.focus({ preventScroll: true });
    });
  }

  // --- A new shell (plan world-pick W2): admins pick its world in settings ----------------

  // Open the sheet, then ask the server for the ready worlds (an admin's command).
  _openAddShell(s) {
    // One still being added is shown as it is, not a fresh list that would add another.
    const sheet = s.addShell = s.adding || { worlds: null, busy: false, done: null, note: "" };
    this._renderStatus(s, []);
    s.status.scrollTop = 0;
    if (sheet.worlds) return;
    this._hass.callWS({ type: "virtual_pet/shell_worlds" }).then((reply) => {
      if (s.addShell !== sheet) return; // closed, or opened afresh
      sheet.worlds = Array.isArray(reply?.worlds) ? reply.worlds : [];
    }).catch(() => {
      if (s.addShell !== sheet) return;
      sheet.worlds = [];
      sheet.note = SETTINGS_AGAIN.failed;
    }).finally(() => {
      if (s.addShell === sheet && s.settings) this._renderStatus(s, []);
    });
  }

  _closeAddShell(s) {
    s.addShell = null;
  }

  // The worlds, the ones no pet here has first (catalog order otherwise), each with its
  // creatures. One tap adds; a done sheet says where the egg went.
  _renderAddShell(s) {
    const sheet = s.addShell;
    const C = ADD_SHELL_COPY;
    const worlds = [...(sheet.worlds || [])].sort((a, b) => Number(!!a.used) - Number(!!b.used));
    const off = sheet.busy ? ' aria-disabled="true"' : "";
    const list = sheet.done || !sheet.worlds ? "" : worlds.map((w) => {
      const creatures = (w.creatures || []).join(", ").toLowerCase();
      const sub = `${w.used ? `${C.have} · ` : ""}${creatures}`;
      return `<button class="bell addworld" data-world="${escape(w.id)}" data-focus="world-${escape(w.id)}"${off} aria-label="${escape(C.aria(w.name, sub))}">
        <span class="wname">${escape(w.name)}</span><span class="shellnote">${escape(sub)}</span></button>`;
    }).join("");
    const message = sheet.done ? (this._hasPetFilter() ? C.doneFiltered : C.done)(escape(sheet.done)) : sheet.busy ? C.adding : !sheet.worlds ? C.loading : escape(sheet.note || "");
    // In the band while there is a list, so it is in view from any world; the done line is the page's.
    const say = `<div class="addmsg" role="status" aria-live="polite">${message}</div>`;
    const html = `
      <div class="shead"><button class="sback aback" aria-label="back to settings">‹ settings</button>${sheet.done ? "" : say}</div>
      <div class="sec">${C.heading}</div>
      ${sheet.done ? say : `<div class="shellnote">${C.help}</div>`}
      <div class="worldlist">${list}</div>`;
    if (!this._setStatus(s, html)) return;
    s.status.querySelectorAll(".sec, .shead, .status > .shellnote, .addmsg").forEach((h) => h.addEventListener("click", (e) => e.stopPropagation()));
    s.status.querySelector(".aback").addEventListener("click", (e) => {
      e.stopPropagation();
      this._tapped(e.currentTarget);
      this._closeAddShell(s);
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      this._settingsBackTo(s, s.status.querySelector(".addshell"));
    });
    s.status.querySelectorAll(".addworld").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      if (sheet.busy) return;
      this._tapped(b);
      this._addShell(s, b.getAttribute("data-world"));
    }));
  }

  // One tap adds the egg. A retry of the same world reuses its request id, so a reply lost
  // on the way back finds the shell the first try made instead of making two. The card keeps
  // each world's id until an egg answers it: leaving the sheet or trying another world doesn't
  // forget it.
  async _addShell(s, world) {
    const sheet = s.addShell;
    if (!sheet || sheet.busy) return;
    const asked = (this._shellAsks ||= new Map());
    if (!asked.has(world)) {
      asked.set(world, Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join(""));
    }
    sheet.busy = true;
    s.adding = sheet;
    sheet.note = "";
    this._renderStatus(s, []);
    try {
      const reply = await this._hass.callWS({ type: "virtual_pet/add_shell", world, request_id: asked.get(world) });
      sheet.done = reply?.name || "the new egg";
      asked.delete(world);
    } catch (err) {
      sheet.note = err?.code === "egg_pending" ? ADD_SHELL_COPY.pending : SETTINGS_AGAIN.failed;
    } finally {
      sheet.busy = false;
      s.adding = null;
      if (s.addShell === sheet && s.settings) this._renderStatus(s, []);
    }
  }

  // --- The lay sheet (plan-2026-11-02-settings-setup S2) ------------------------------
  // The creatures the next egg may be: the server's `egg_roster` (id and select option,
  // in catalog order) that this card's pets have raised in the egg's world (the pending
  // world's if one waits, else the current one). Never cached: every draw asks the state.
  // null: an older server, or no select to choose with. `surprise` is the select's own
  // first option, sent verbatim; `choice` the offered creature picked now (if any);
  // `outside` a pick made in Home Assistant that is not offered (never named here).
  _eggOffer(s) {
    const stage = this._state(s, "sensor.life_stage")?.attributes;
    const select = this._hass.states[s.ids?.["select.next_egg"]];
    if (!Array.isArray(stage?.egg_roster) || !select?.attributes.options?.length) return null;
    const world = stage.next_world
      ? Object.keys(this._worlds || {}).find((k) => this._worlds[k]?.name === stage.next_world)
      : stage.world;
    if (!world) return null;
    const raised = new Set();
    for (const other of this._slides || []) {
      const st = this._state(other, "sensor.life_stage")?.attributes;
      if (st?.world === world) (st.raised || []).forEach((r) => raised.add(r));
    }
    const offered = stage.egg_roster.filter((r) => raised.has(r.id));
    const picked = stage.next_egg ?? null;
    const choice = offered.find((r) => r.name === picked) || null;
    return { offered, choice, outside: !!picked && !choice, surprise: select.attributes.options[0],
      entity: select.entity_id };
  }

  // C15': the egg's first look, when an offered creature was chosen for it: a line on the
  // screen (an egg doesn't talk), once on this device for this generation.
  _eggComing(s) {
    const choice = this._eggOffer(s)?.choice;
    if (!choice) return null;
    const generation = this._state(s, "sensor.life_stage")?.attributes.generation ?? 1;
    return onceEver(`eggcoming-${s.ids?.device}-${generation}`) ? SETUP_COPY.eggComing(choice.name) : null;
  }

  // The separate shell's worlds (plan world-pick W3): an admin's list, as the "add a shell"
  // sheet asks for it. An older server answers nothing useful: the shell keeps the parent's world.
  _layWorlds(s, draft) {
    this._hass.callWS({ type: "virtual_pet/shell_worlds" }).then((reply) => {
      if (s.layDraft !== draft || !Array.isArray(reply?.worlds)) return;
      draft.worlds = reply.worlds;
      if (s.laySheet && !s.layBusy) this._renderLaySheet(s);
    }).catch(() => {});
  }

  // The world the parent's next egg hatches in (its own, or the one set in HA), as _eggOffer reads it.
  _layHome(s) {
    const stage = this._state(s, "sensor.life_stage")?.attributes;
    return (stage?.next_world
      ? Object.keys(this._worlds || {}).find((k) => this._worlds[k]?.name === stage.next_world)
      : stage?.world) || s.worldKey;
  }

  // Open the lay sheet in the status box (a status already up is redrawn as the sheet).
  _openLay(s) {
    if (s.laySheet || s.layBusy) return;
    s.confirm = null;
    s.layDraft = { generation: this._state(s, "sensor.life_stage")?.attributes.generation, opened: Date.now() };
    if (this._hass.user?.is_admin === true) this._layWorlds(s, s.layDraft); // the separate shell's world (W3)
    s.statusHtml = null;
    s.screen.classList.remove("show-status");
    this._toggleStatus(s, true);
    s.status.scrollTop = 0;
    s.status.querySelector(".layback")?.focus({ preventScroll: true });
  }

  // "not now" (owner, 2026-12-04): the "lay an egg?" chip goes for good for this pet's
  // generation on this device, and the status page's link (SETUP_COPY.layLink) stays the way
  // in. Only the sheet's "not now" writes it: cancel, Escape, a swipe or a lay do not.
  _layLaterName(s) {
    const generation = this._state(s, "sensor.life_stage")?.attributes.generation ?? 1;
    return `laylater-${s.ids?.device}-${generation}`;
  }

  _layLater(s) {
    return onceSeen(this._layLaterName(s));
  }

  _layLaterSet(s) {
    onceEver(this._layLaterName(s));
    if (s.request.dataset.key === "lay_egg") { // now, not at the next push (_renderSlide reads it)
      s.request.classList.remove("show", "closable");
      delete s.request.dataset.key;
      s.reqx.hidden = true;
    }
  }

  _closeLay(s) {
    if (s.screen.classList.contains("show-status")) this._toggleStatus(s);
    s.laySheet = false;
  }

  _renderLaySheet(s) {
    const draft = s.layDraft;
    if (!draft) return;
    const offer = this._eggOffer(s);
    const admin = this._hass.user?.is_admin === true;
    const inactive = s.layBusy ? ' aria-disabled="true"' : "";
    const closeLabel = draft.done ? "done" : s.layBusy ? "close" : SETUP_COPY.layBack;
    const selected = draft.pick ?? offer?.choice?.id ?? (offer?.outside ? "#outside" : "");
    const option = (id, label) =>
      `<option value="${escape(id)}"${id === selected ? " selected" : ""}>${escape(label)}</option>`;
    // What each choice does with the room and the activities: in the page (the buttons' own notes
    // are hidden on a compact shell), so it is read at every width. The room is only said where
    // this world has one to furnish; the creation only once a round has been finished.
    const play = s.house?.gameplay;
    const room = !!play?.habitat;
    const made = play?.together?.revision > 0 ? WoodlandRules.titles[s.speciesId] : null;
    const retireFine = [made && LAY_FINE.kept(made.toLowerCase()),
      room ? LAY_FINE.startsOver : LAY_FINE.startsOverBare].filter(Boolean).join(" ");
    const separateFine = room ? LAY_FINE.separateKeeps : LAY_FINE.separateKeepsBare;
    // The separate shell's world (W3): admins, once the worlds are known, with more than one.
    const home = this._layHome(s);
    const worldNow = draft.world || home;
    const worldPick = admin && !draft.done && draft.worlds?.length > 1
      ? `<label class="laychoice layworld">${ADD_SHELL_COPY.layWorld}
        <select class="layworldpick"${s.layBusy ? " disabled" : ""}>
          ${draft.worlds.map((w) => `<option value="${escape(w.id)}"${w.id === worldNow ? " selected" : ""}>${escape(String(w.name).toLowerCase())}</option>`).join("")}
        </select></label>${worldNow !== home ? `<div class="shellnote layworldnote">${ADD_SHELL_COPY.laySurprise}</div>` : ""}`
      : "";
    const html = `
      <div class="shead layhead"><div class="sec">${SETUP_COPY.laySheetHeading}</div>
        <button class="sback layback">${closeLabel}</button></div>
      <div class="laymessage" role="status" aria-live="polite"></div>
      ${draft.done ? "" : `<div class="shellnote layfine" id="lay-retire-fine">${escape(retireFine)}</div>
      <div class="laylist">
        <button class="bell laygo"${inactive} aria-labelledby="lay-retire" aria-describedby="lay-retire-note lay-retire-fine">
          <span id="lay-retire">${SETUP_COPY.layRetire}</span>
          <span class="shellnote layfull" id="lay-retire-note">${SETUP_COPY.layRetireNote} ${SETUP_COPY.layReplaceNote}</span>
          <span class="shellnote layshort" aria-hidden="true">${SETUP_COPY.layReplaceShort}</span></button>
        <button class="bell layseparate"${admin ? inactive : ' aria-disabled="true"'} aria-labelledby="lay-separate" aria-describedby="lay-separate-note lay-separate-fine">
          <span id="lay-separate">${SETUP_COPY.laySeparate}</span>
          <span class="shellnote${admin ? " layfull" : ""}" id="lay-separate-note">${admin ? SETUP_COPY.laySeparateNote : SETUP_COPY.layAdmin}</span>
          ${admin ? `<span class="shellnote layshort" aria-hidden="true">${SETUP_COPY.laySeparateShort}</span>` : ""}</button>
      </div>
      <div class="shellnote layfine" id="lay-separate-fine">${separateFine}</div>
      ${worldPick}
      ${offer?.offered.length ? `<label class="laychoice">${SETUP_COPY.layPrompt}
        <select class="laypick"${s.layBusy ? " disabled" : ""}>
          ${offer.outside ? option("#outside", SETUP_COPY.layOutside) : ""}
          ${option("", SETUP_COPY.laySurprise)}
          ${offer.offered.map((r) => option(r.id, r.name.toLowerCase())).join("")}
        </select></label>` : ""}
      ${s.layBusy ? "" : `<button class="laylater" aria-label="${SETUP_COPY.layLaterAria}">${SETUP_COPY.layLater}</button>`}`}`;
    if (this._setStatus(s, html)) {
      s.status.querySelector(".layback").addEventListener("click", (e) => {
        e.stopPropagation();
        this._tapped(e.currentTarget);
        this._closeLay(s);
        if (s.request.classList.contains("show")) s.request.focus({ preventScroll: true });
      });
      s.status.querySelector(".laylater")?.addEventListener("click", (e) => {
        e.stopPropagation();
        this._tapped(e.currentTarget);
        this._layLaterSet(s);
        this._closeLay(s);
        this._card.querySelector(".statusbtn")?.focus({ preventScroll: true });
      });
      s.status.querySelector(".layworldpick")?.addEventListener("change", (e) => {
        e.stopPropagation();
        const value = e.currentTarget.value;
        draft.world = value === this._layHome(s) ? undefined : value;
        if (!s.layBusy) draft.requestId = undefined; // another world is another shell
        this._renderLaySheet(s);
        s.status.querySelector(".layworldpick")?.focus({ preventScroll: true });
      });
      s.status.querySelector(".layworldpick")?.addEventListener("click", (e) => e.stopPropagation());
      s.status.querySelector(".laypick")?.addEventListener("change", (e) => {
        draft.pick = e.currentTarget.value;
      });
      for (const [selector, separate] of [[".laygo", false], [".layseparate", true]]) {
        s.status.querySelector(selector)?.addEventListener("click", (e) => {
          e.stopPropagation();
          this._submitLay(s, e.currentTarget, separate);
        });
      }
    }
    if (draft.message) {
      const feedback = s.status.querySelector(".laymessage");
      if (feedback.textContent !== draft.message) feedback.textContent = draft.message;
    }
  }

  async _submitLay(s, button, separate) {
    const draft = s.layDraft;
    if (s.layBusy || draft.done || button.getAttribute("aria-disabled") === "true"
        || Date.now() - draft.opened < CONFIRM_GAP_MS) return;
    const entity = s.ids?.["sensor.life_stage"];
    if (!entity) return;
    const offer = this._eggOffer(s);
    const species = draft.pick ? offer?.offered.find((r) => r.id === draft.pick) : null;
    if (draft.pick && draft.pick !== "#outside" && !species) {
      draft.message = "the hatch choices changed. pick again.";
      draft.pick = undefined;
      this._renderLaySheet(s);
      return;
    }
    const choice = species ? { species: species.id } : draft.pick === "" ? { species: null } : {};
    if (separate) draft.requestId ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
    this._tapped(button, s);
    s.layBusy = true;
    draft.message = separate ? "adding the new shell…" : "laying the egg…";
    this._renderLaySheet(s);
    const mark = separate ? null : this._layWatch(s);
    const isOpen = () => s.laySheet && s.layDraft === draft && s.ids?.["sensor.life_stage"] === entity;
    try {
      const result = await this._hass.callWS({
        type: "virtual_pet/lay_egg", entity_id: entity, generation: draft.generation, ...choice,
        ...(separate ? { request_id: draft.requestId, ...(draft.world ? { world: draft.world } : {}) } : {}),
      });
      if (!isOpen()) return;
      if (separate) {
        draft.done = true;
        draft.message = `egg added in ${result.name}'s shell. ${this._hasPetFilter()
          ? "edit this card's pet list to show it." : "use the shelf arrows to find it."}`;
      } else {
        this._closeLay(s);
      }
    } catch (err) {
      if (mark && s.layAt === mark) this._layDrop(s);
      if (!isOpen()) return;
      if (err?.code === "unknown_command" && !separate) {
        // Older integrations still expose the original retirement button.
        try {
          if (s.ids?.["sensor.life_stage"] === entity && this._state(s, "sensor.life_stage")?.attributes.generation === draft.generation) {
            if ("species" in choice) await this._hass.callService("select", "select_option",
              { entity_id: offer.entity, option: species?.name || offer.surprise });
            if (isOpen()) {
              this._press(s, "lay_egg");
              this._closeLay(s);
            }
          }
        } catch {
          draft.message = "the egg wasn't laid. check your Home Assistant permissions.";
        }
      } else {
        const messages = {
          admin_required: SETUP_COPY.layAdmin,
          bad_species: "the hatch choices changed. pick again.",
          egg_pending: "the new shell is still being added. check again in a moment.",
          egg_setup: "check the new shell in Home Assistant's integrations.",
          not_now: "your pet can't lay an egg right now.",
          read_only: "this login can't lay an egg.",
          unknown_command: "update the Home Assistant integration to add a separate shell.",
        };
        draft.message = messages[err?.code] || "couldn't confirm the egg. try again.";
      }
    } finally {
      s.layBusy = false;
      if (isOpen()) {
        this._renderLaySheet(s);
        s.status.scrollTop = 0;
        if (draft.done) {
          s.status.querySelector(".layback")?.focus({ preventScroll: true });
        }
      }
    }
  }

  // --- Naming the new generation (settings S3) -------------------------------------------
  // The pet's name as the household sees it: the device's own name if set, else its name.
  _petName(s) {
    const device = this._hass.devices?.[s.ids?.device];
    return device?.name_by_user || device?.name || "";
  }

  // The tap of a lay: remember which generation it is leaving. The name sheet opens when this
  // pet's life-stage sensor shows an egg of the next one (_nameWatch). A lay the server refuses
  // changes nothing, so nothing opens; the wait is dropped after 30 s (longer while the entry
  // reloads, as it does after a lay that moves the world), on a pet change and on a failed press.
  _layWatch(s) {
    const generation = Number(this._state(s, "sensor.life_stage")?.attributes.generation);
    this._layDrop(s);
    if (!Number.isFinite(generation)) return null;
    const mark = { generation, at: Date.now() };
    s.layAt = mark;
    const check = () => {
      if (s.layAt !== mark) return;
      if (s.reloading && Date.now() - mark.at < NAME_WAIT_MAX_MS) {
        s.layTimer = setTimeout(check, 5000); // still reloading: keep waiting
        return;
      }
      s.layAt = null;
    };
    s.layTimer = setTimeout(check, NAME_WAIT_MS);
    return mark;
  }

  _layDrop(s) {
    s.layAt = null;
    clearTimeout(s.layTimer);
  }

  // Called with each drawn state of a pet that is not reloading: opens the name sheet when the
  // lay this screen made has hatched a new egg, and closes it when it has nothing left to name.
  _nameWatch(s, stageState) {
    const stage = stageState?.state;
    const generation = Number(stageState?.attributes.generation);
    if (s.layAt && stage === "egg" && generation === s.layAt.generation + 1) {
      this._layDrop(s);
      this._openName(s, "lay");
    }
    if (s.nameSheet && ((stage !== "egg" && stage !== "baby") || !Object.is(generation, s.nameGen))) {
      this._closeName(s); // a child, or another generation: nothing to name here
    }
  }

  // Open the sheet: from the lay (the status box opens on it) or from the status page's row.
  _openName(s, from) {
    this._clearNameTimers(s);
    s.confirm = null;
    s.nameFrom = from;
    s.nameSession = {};
    s.statusHtml = null;
    s.nameGen = Number(this._state(s, "sensor.life_stage")?.attributes.generation);
    s.nameBusy = false;
    if (from === "lay") {
      this._activityClose(s, "unavailable"); // the old pet's: an unsaved draft of it asks nothing (_toggleStatus)
      s.screen.classList.remove("show-status");
      this._toggleStatus(s, false, true);
    } else {
      s.nameSheet = true;
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      this._wipe(s);
    }
    s.nameSheetAt = Date.now();
    s.status.scrollTop = 0;
    s.status.querySelector(".nameinput")?.focus({ preventScroll: true });
  }

  // Every exit comes here (the status chip and the page flags go through _toggleStatus, which
  // clears the flag itself).
  _closeName(s) {
    const from = s.nameFrom;
    this._clearNameTimers(s);
    s.nameSheet = false;
    s.nameFrom = null;
    s.nameBusy = false;
    if (from === "status" && s.screen.classList.contains("show-status")) {
      this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
      s.status.scrollTop = 0;
      this._wipe(s);
      s.status.querySelector(".namechange")?.focus({ preventScroll: true });
    } else if (s.screen.classList.contains("show-status")) {
      this._toggleStatus(s);
    }
  }

  _clearNameTimers(s) {
    s.nameSession = null;
    clearTimeout(s.nameRetry);
    s.nameRetry = null;
  }

  _renderNameSheet(s) {
    const stage = this._state(s, "sensor.life_stage")?.state;
    if (stage !== "egg" && stage !== "baby") {
      this._closeName(s);
      return;
    }
    // Keep the live field (including IME composition, selection and errors)
    // during unrelated pushes. A new opening always creates its own field.
    if (s.nameSession?.input && s.status.contains(s.nameSession.input)) return;
    const name = this._petName(s);
    const html = `
      <div class="shead"><button class="sback nameback">${escape(SETUP_COPY.nameKeep(name || "Pet"))}</button>
        <button class="bell namego">${SETUP_COPY.nameSave}</button></div>
      <div class="sec">${SETUP_COPY.nameHeading}</div>
      <input class="nameinput" type="text" value="${escape(name)}" maxlength="${NAME_MAX}"
        aria-label="the new egg's name, up to ${NAME_MAX} characters" aria-describedby="nameerr"
        autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">
      <div class="nameerr" id="nameerr" role="alert" hidden></div>
      <div class="status-feedback" role="status" aria-live="polite" hidden></div>`;
    if (!this._setStatus(s, html)) return;
    const input = s.status.querySelector(".nameinput");
    s.nameSession.input = input;
    s.status.querySelectorAll(".sec, .shead").forEach((h) => h.addEventListener("click", (e) => e.stopPropagation()));
    input.addEventListener("click", (e) => e.stopPropagation());
    input.addEventListener("input", () => this._nameError(s, null));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        this._nameSave(s);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation(); // "keep", not the status's own Escape
        this._nameKeep(s);
      }
    });
    s.status.querySelector(".nameback").addEventListener("click", (e) => {
      e.stopPropagation();
      if (Date.now() - (s.nameSheetAt || 0) < CONFIRM_GAP_MS) return; // the tap that opened it
      this._tapped(e.currentTarget);
      this._nameKeep(s);
    });
    s.status.querySelector(".namego").addEventListener("click", (e) => {
      e.stopPropagation();
      if (Date.now() - (s.nameSheetAt || 0) < CONFIRM_GAP_MS) return;
      this._tapped(e.currentTarget, s);
      this._nameSave(s);
    });
  }

  _nameKeep(s) {
    if (s.nameBusy) return;
    this._closeName(s);
  }

  // The error line under the field (null clears it).
  _nameError(s, line) {
    const note = s.status.querySelector(".nameerr");
    if (!note) return;
    note.textContent = line || "";
    note.hidden = !line;
  }

  async _nameSave(s) {
    if (s.nameBusy || !s.nameSheet) return;
    const input = s.status.querySelector(".nameinput");
    const typed = input.value.normalize("NFC").split(/\s+/).filter(Boolean).join(" ");
    if (!nameShows(typed)) {
      this._nameError(s, SETUP_COPY.nameBad);
      input.focus({ preventScroll: true });
      return;
    }
    const generation = s.nameGen;
    const session = s.nameSession;
    const still = () => s.nameSheet && s.nameSession === session && Object.is(s.nameGen, generation);
    s.nameBusy = true;
    s.status.querySelector(".namego")?.classList.add("pending");
    const entity = s.ids?.["sensor.life_stage"];
    let name = null;
    let code = null;
    for (let attempt = 0; attempt < 2 && name === null; attempt++) {
      try {
        const reply = await this._hass.callWS({ type: "virtual_pet/rename", entity_id: entity, name: typed });
        name = reply?.name || typed;
      } catch (err) {
        code = err?.code || "unknown";
        // The entry is reloading (a lay that moved the world): once more in 2 s, then N18.
        if (!still() || code !== "not_ready" || attempt) break;
        await new Promise((resolve) => { s.nameRetry = setTimeout(resolve, NAME_RETRY_MS); });
        if (!still()) return;
      }
    }
    if (!still()) return; // the sheet closed meanwhile (a swipe, the chip, a child)
    s.nameBusy = false;
    s.status.querySelector(".namego")?.classList.remove("pending");
    if (name === null) {
      this._nameError(s, NAME_ERRORS[code] ? SETUP_COPY[NAME_ERRORS[code]] : SETUP_COPY.nameFailed);
      input.focus({ preventScroll: true });
      return;
    }
    const line = SETUP_COPY.nameSaved(name);
    this._deedBeat(s, "name"); // deeds D3: the name they chose (never from a shared screen)
    const stage = this._state(s, "sensor.life_stage")?.state;
    const from = s.nameFrom;
    this._closeName(s);
    if (from === "status") this._statusMessage(s, line); // the status page is where the tap was
    else if (stage === "egg") this._write(s, line, 4000); // an egg can't talk: the line on the screen
    else this._speak(s, line, 4000);
  }

  // A tap on a two-tap control (confirmTap): true when it confirms. Otherwise
  // the button says "sure? tap again" until the window closes, then redraw().
  _confirmed(s, key, button, redraw) {
    const was = s.confirm?.key;
    if (confirmTap(s, key)) return true;
    if (was && was !== key) s.confirmRedraw?.(); // the other one disarmed
    s.confirmRedraw = redraw;
    // Which control it is, for a page that no longer has it (_eraseLeft).
    if (ERASE_EXPLAIN[key]) s.confirm.cls = ["mstop", "memory", "forgetme"].find((c) => button.classList?.contains(c));
    button.textContent = ERASE_EXPLAIN[key]?.armed || "sure? tap again"; // in place: a redraw would drop focus
    button.setAttribute("aria-label", CONFIRM_ARIA[key]);
    s.statusHtml = null; // the screen no longer matches it: the next redraw writes
    this._later(s, s.confirm.at + CONFIRM_MS + 50 - Date.now(), redraw, { key: "confirm" });
    this._eraseNote(s);
    return false;
  }

  // An armed erase whose control is not on the page being written (a back to the status page,
  // from settings to the picker or from the memory page to settings): the person left it, so
  // it disarms, and coming back needs a fresh first tap.
  _eraseLeft(s, html) {
    const cls = s.confirm?.cls;
    if (cls && !new RegExp(`class="(?:[^"]*\\s)?${cls}[\\s"]`).test(html)) this._cancelErase(s);
  }

  // What the armed erase would erase, in a line under its row, for as long as it stays armed.
  // The status box is a few lines high on a small shell, so it is a line in the page (it scrolls,
  // it covers nothing), not the bubble. A redraw writes the page again and drops it, so
  // _setStatus calls this too; the window closing redraws and drops it for good. The button keeps
  // its name and gains the line as its description. Only while that control is on the page and the
  // screen is the person's own.
  _eraseNote(s) {
    const key = s.confirm?.key;
    const copy = ERASE_EXPLAIN[key];
    if (!copy || sharedScreen() || !confirmArmed(s, key) || !s.status) return;
    const button = s.status.querySelector(copy.on);
    if (!button) return;
    button.textContent = copy.armed; // a redraw wrote "sure? tap again"; the name (aria-label) is unchanged
    if (s.status.querySelector(".erasenote")) return;
    const id = (s.eraseNoteId ||= `erasenote${++ERASE_SEQ}`);
    const note = document.createElement("div");
    note.className = "shellnote erasenote";
    note.id = id;
    note.setAttribute("role", "status");
    note.textContent = copy.text;
    (button.closest(".row") || button.parentElement).after(note);
    button.setAttribute("aria-describedby", id);
    // In view, under the band, with the button: the page moves only as far as the note needs.
    const box = s.status.getBoundingClientRect();
    const fade = s.status.closest?.(".porthole") ? 11 : 0; // the lens fades its last 10 px
    const over = note.getBoundingClientRect().bottom - (box.bottom - 4 - fade);
    const band = s.status.querySelector(".shead")?.getBoundingClientRect().bottom ?? box.top;
    const room = button.getBoundingClientRect().top - band - 2;
    if (over > 0 && room > 0) s.status.scrollTop += Math.min(over, room);
  }

  // A settings switch's call is out (`on`) or back. Kept by the button's class, since a redraw
  // meanwhile draws a new button: _renderSettings puts the pending look (the handlers' guard
  // against a second call, F3) on it. `s`: a switch that is one pet's, not one for them all.
  _saving(cls, on, s = null) {
    const out = (this._savesOut ||= new Set());
    out[on ? "add" : "delete"](s ? `${cls} ${s.ids.device}` : cls);
    for (const x of s ? [s] : this._slides || []) x.status?.querySelector(`.bell.${cls}`)?.classList.toggle("pending", on);
  }

  _savesPending(s) {
    for (const key of this._savesOut || []) {
      const [cls, device] = key.split(" ");
      if (!device || device === s.ids?.device) s.status.querySelector(`.bell.${cls}`)?.classList.add("pending");
    }
  }

  // The call failed, and the caller has put the state back: draw the sheet from it (the button
  // on show may be a later one than the button tapped), then say so.
  _saveFailed(s) {
    s.statusHtml = null;
    if (s.settings) this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
    this._statusMessage(s, SETTINGS_AGAIN.failed);
  }

  // Resting (R1) is the household's, for this pet: a websocket command, so who flipped it
  // isn't recorded. The switch entity's state confirms it; the pet says so as it wakes.
  async _setResting(s, enabled, button) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id) return;
    this._saving("resting", true, s);
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? "on" : "off";
    try {
      await this._hass.callWS({ type: "virtual_pet/rest", entity_id: id, enabled });
    } catch (err) {
      this._saveFailed(s);
    } finally {
      this._saving("resting", false, s);
    }
  }

  // The wake pill (plan take-turns): the resting switch off, as the settings row does. With take
  // turns on the server swaps (the pet up longest rests). The switch's state hides the pill; the
  // pet's "good stretch! i'm back" (rest_ended) is the answer. A failure says so on the screen.
  async _wake(s) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id) return;
    s.wakepill.classList.add("pending");
    try {
      await this._hass.callWS({ type: "virtual_pet/rest", entity_id: id, enabled: false });
    } catch (err) {
      this._speak(s, WAKE_PILL.failed);
    } finally {
      s.wakepill.classList.remove("pending");
    }
  }

  // Take turns resting (plan take-turns): the household's, so a websocket command anyone
  // signed in may send. Shown at once on every slide; the channel's push confirms it (and
  // redraws the note), a failure puts it back.
  async _setTurns(s, mode, button) {
    const slides = this._slides || [];
    const before = slides.map((x) => x.house?.turns?.mode);
    this._saving("turns", true);
    button.setAttribute("data-mode", mode);
    button.setAttribute("aria-label", `${TURNS_COPY.label}: ${TURNS_COPY[mode]}, change`);
    button.textContent = TURNS_COPY[mode];
    for (const x of slides) if (x.house?.turns) x.house.turns.mode = mode;
    try {
      await this._hass.callWS({ type: "virtual_pet/turns", mode });
    } catch (err) {
      slides.forEach((x, i) => { if (x.house?.turns) x.house.turns.mode = before[i]; });
      this._saveFailed(s);
    } finally {
      this._saving("turns", false);
    }
  }

  // The pet a card opens on (favourite §5.3): this person's ("me", one pet: setting it here
  // moves it from another), or, for an admin, where shared screens open ("house"). A
  // websocket command, off the event bus; the channel's push confirms it.
  async _setOpenOn(s, enabled, scope, button) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id) return;
    const key = scope === "house" ? "house_open_on" : "open_on";
    const cls = scope === "house" ? "openhouse" : "openon";
    const before = (this._slides || []).map((x) => x.mine?.[key]);
    // The server says if the person has a favourite on any pet, shown here or not (R3 audit).
    const hadFavourite = (this._slides || []).some((x) => x.mine?.has_open_on === true);
    this._saving(cls, true);
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? "on" : "off";
    for (const x of this._slides || []) { // at once, so a redraw before the push keeps it
      if (x.mine && (enabled || x === s)) x.mine[key] = enabled && x === s;
    }
    if (scope === "me") {
      openOnWrite(this._openKey(), enabled ? s.ids.device : null);
      this._renderShelf(); // the heart moves now
      if (!enabled && !this._restOffer?.busy) this._restOffer = null; // the toggle off takes the offer with it (§6.2), unless its answer is in flight (a new one waits for that)
    }
    let ok = false;
    try {
      await this._hass.callWS({ type: "virtual_pet/open_on", entity_id: id, enabled, scope, shared: sharedScreen() });
      ok = true;
    } catch (err) {
      (this._slides || []).forEach((x, i) => { if (x.mine) x.mine[key] = before[i]; });
      if (scope === "me") {
        this._openOnSync();
        this._renderShelf();
      }
      this._saveFailed(s);
    } finally {
      this._saving(cls, false);
    }
    if (ok) this._offerRest(s, scope, enabled, before, hadFavourite); // after the call: a failure offers nothing
  }

  // The other pets on this card that "rest them" would rest (favourite §6.2 rule 4): a pet
  // the card knows (not unavailable or unknown, which would only answer "egg" or "no_pet"),
  // not an egg, not resting already. An away one counts: it may rest while away (§3.4).
  // This card's slides only (config.devices): a pet the card doesn't show isn't rested.
  _othersToRest(s) {
    return (this._slides || []).filter((x) => {
      if (x === s || !x.ids || x.empty) return false;
      const stage = this._state(x, "sensor.life_stage")?.state;
      return !!stage && !["unavailable", "unknown", "egg"].includes(stage)
        && this._state(x, "switch.resting")?.state !== "on";
    });
  }

  // The offer to rest the others (favourite §6.3): only on a person's first pick, the edge
  // per person (no slide said mine.open_on before the call, so moving the favourite never
  // offers), on their own screen, never for "house" or _openOnSync's late move (which never
  // calls this). Not shown and not marked when no other pet can rest (Q5). Card state only:
  // a button answers it; leaving the sheet clears it and saves nothing (Q1).
  _offerRest(s, scope, enabled, before, hadFavourite) {
    if (scope !== "me") return;
    if (s.house?.turns?.mode && s.house.turns.mode !== "off") return; // take turns rests them already
    if (!enabled || sharedScreen() || before.some((on) => on === true)) return;
    if (hadFavourite) return; // a favourite on a pet this card doesn't show: a move, not a first pick
    if (s.mine?.rest_offer !== false || (this._slides || []).some((x) => x.mine?.rest_offer === true)) return;
    if (!this._othersToRest(s).length) return;
    // The call took a round trip: the sheet may be closed, the card on another pet, or the
    // last offer still busy (toggled off and on again); none of these makes a new offer.
    if (!s.settings || (this._slides || [])[this._index] !== s || this._restOffer?.busy) return;
    this._restOffer = { device: s.ids.device };
    s.statusHtml = null;
    if (s.settings) this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
  }

  // The offer's buttons (§6.3): "rest them" rests each other pet that can (one call each,
  // each with its own refill rule; the offer reads no refill time), then marks the person;
  // "not now" only marks them. Answered if one rest went through (Q4); any failure says so
  // once, with no retry (each pet's own sheet has its resting row). The row then goes.
  async _answerRestOffer(s, rest, button) {
    const offer = this._restOffer;
    if (!offer || offer.busy || offer.device !== s.ids?.device) return; // a call is in flight
    offer.busy = true;
    for (const b of button?.parentElement?.querySelectorAll(".bell") || []) b.classList.add("pending");
    let failed = false;
    let answered = !rest;
    if (rest) {
      const done = await Promise.allSettled(this._othersToRest(s).map((x) =>
        this._hass.callWS({ type: "virtual_pet/rest", entity_id: x.ids["sensor.life_stage"], enabled: true })));
      failed = done.some((r) => r.status === "rejected");
      answered = done.some((r) => r.status === "fulfilled");
    }
    if (answered) {
      try {
        await this._hass.callWS({ type: "virtual_pet/rest_offer", entity_id: s.ids["sensor.life_stage"], shared: sharedScreen() });
        this._setMine("rest_offer", true); // at once; the channel's push confirms it
      } catch (err) {
        failed = true;
      }
    }
    if (this._restOffer === offer) this._restOffer = null; // the row just goes (Q6)
    s.statusHtml = null;
    if (s.settings) this._renderStatus(s, this._state(s, "sensor.last_care")?.attributes.log || []);
    if (failed) this._statusMessage(s, SETTINGS_AGAIN.failed); // after the redraw, which would replace it
  }

  // "My day" is per person too: steps, stairs and sleep from their own phones.
  async _setMyDay(s, enabled, button) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id) return;
    this._saving("myday", true);
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? "on" : "off";
    this._setMine("my_day", enabled); // at once, so a redraw before the push keeps it
    try {
      await this._callOwn("my_day", { entity_id: id, enabled });
      this._myDay = enabled; // one switch per person, for every pet
      this._statusMessage(s, enabled ? SETTINGS_COPY.myDayOn : SETTINGS_COPY.myDayOff);
    } catch (err) {
      this._setMine("my_day", !enabled);
      this._saveFailed(s);
    } finally {
      this._saving("myday", false);
    }
  }

  // Memory (plan M1a) is the person's, for every pet: a websocket command only (never a
  // service: who turned it on would be recorded), and only from their own screen.
  async _setMemory(s, enabled, button) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id || sharedScreen()) return;
    this._saving("memory", true);
    button.setAttribute("aria-pressed", String(enabled));
    button.setAttribute("aria-label", `remember me: the pets keep what you tell them, ${enabled ? "on" : "off"}, change`);
    button.textContent = enabled ? "on" : "off";
    this._setMine("memory_on", enabled); // at once, so a redraw before the push keeps it
    try {
      await this._hass.callWS({ type: "virtual_pet/memory", entity_id: id, enabled, shared: false });
      this._memoryOn = enabled; // one switch per person, for every pet
      this._statusMessage(s, enabled ? SETTINGS_AGAIN.memoryOn : SETTINGS_AGAIN.memoryOff);
    } catch (err) {
      this._setMine("memory_on", !enabled);
      this._saveFailed(s);
    } finally {
      this._saving("memory", false);
    }
  }

  // Baby talk is the person's, for every pet and device: kept on the server
  // (a websocket command, off the event bus), cached here by user ID.
  async _setBabyTalk(s, enabled, button) {
    const id = s.ids?.["sensor.life_stage"];
    const user = this._hass.user?.id;
    if (!id || !user) return;
    this._saving("babytalk", true);
    button.setAttribute("aria-pressed", String(enabled));
    button.textContent = enabled ? "on" : "off";
    setBabyTalk(user, enabled); // at once, so a re-render mid-call draws the new state
    this._setMine("baby_talk", enabled);
    try {
      await this._hass.callWS({ type: "virtual_pet/baby_talk", entity_id: id, enabled });
      if (enabled) {
        // The status screen hides the bubble, so the note always shows; a baby
        // or child on screen says hello as well, for when the screen closes.
        this._statusMessage(s, SETTINGS_COPY.babyTalkOn);
        if (this._babyStage(s)) {
          const name = short(this._hass.user?.name?.trim().split(/\s+/)[0], 16);
          const baby = this._babySet(s, "greet"); // a child's hello is the normal one
          this._speak(s, name ? (baby ? pick(baby)(name) : this._hourHello(name)) : "hi hi!", 4000);
        }
      }
    } catch (err) {
      setBabyTalk(user, !enabled);
      this._setMine("baby_talk", !enabled);
      this._saveFailed(s);
    } finally {
      this._saving("babytalk", false);
    }
  }

  // The viewer's own switches: from the channel's "mine" once it has spoken,
  // else as the last visit reply had them (undefined: not known yet).
  _mineSwitch(s, key, fallback) {
    return s.mine ? !!s.mine[key] : fallback;
  }

  // A switch of the viewer's own (one per person, for every pet): every
  // slide's copy at once; the channel's push confirms it.
  _setMine(key, value) {
    for (const slide of this._slides || []) if (slide.mine) slide.mine[key] = value;
  }

  // "notify me" and "my day" as websocket commands (off the event bus). A
  // server older than this card has only the services: those, then.
  async _callOwn(command, data) {
    try {
      return await this._hass.callWS({ type: `virtual_pet/${command}`, ...data });
    } catch (err) {
      if (err?.code !== "unknown_command") throw err;
      return this._hass.callService("virtual_pet", command, data);
    }
  }

  // The note under "notify me" while it is on with no phone to reach (U2): put in or taken out in
  // place, as the switch is (the sheet's own draw writes it from `s.noPhone` too).
  _notifyNote(s) {
    const row = s.status.querySelector(".bell.notify")?.closest(".row");
    if (!row) return;
    const note = row.nextElementSibling?.classList.contains("nophone") ? row.nextElementSibling : null;
    const text = noPhoneNote(s.noPhoneWhy); // what to do depends on why (V9)
    if (s.noPhone && !note) row.insertAdjacentHTML("afterend", `<div class="shellnote nophone">${text}</div>`);
    else if (s.noPhone && note.textContent !== text) note.textContent = text;
    if (!s.noPhone) note?.remove();
  }

  // Phone notifications are per user: this only changes them for whoever is signed in.
  async _setNotify(s, enabled) {
    const id = s.ids?.["sensor.life_stage"];
    if (!id) return false;
    const button = s.status.querySelector(".bell.notify");
    this._saving("notify", true, s);
    if (button) {
      button.setAttribute("aria-pressed", String(enabled));
      button.textContent = enabled ? "on" : "off";
    }
    // At once, so a redraw before the push keeps it (this pet's, not every pet's).
    if (s.mine) s.mine.notify_me = enabled;
    try {
      const reply = await this._callOwn("notify_me", { entity_id: id, enabled });
      // The server says whether this person has a phone in the Home Assistant app (U2). Without one
      // nothing would arrive, so the pet says that and the row keeps a note. An older server says
      // nothing: as before.
      s.noPhone = enabled && reply?.phone === false;
      // And why (V9): "name" and "push" are a phone that is signed in, so "sign in" would be wrong.
      s.noPhoneWhy = s.noPhone && Object.hasOwn(NO_PHONE_WHY, reply.why) ? reply.why : null;
      this._notifyNote(s);
      const none = s.noPhoneWhy ? SETTINGS_COPY.notifyNoReach : SETTINGS_COPY.notifyNoPhone;
      this._statusMessage(s, !enabled ? SETTINGS_COPY.notifyOff : s.noPhone ? none : SETTINGS_COPY.notifyOn);
      this._settingsChanged(s, enabled && !s.noPhone ? "notifyOn" : null);
      return true;
    } catch (err) {
      if (s.mine) s.mine.notify_me = !enabled;
      this._saveFailed(s);
      return false;
    } finally {
      this._saving("notify", false, s);
    }
  }
}

