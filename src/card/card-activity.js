const ACTIVITY_STYLE = `
  .activity-panel {
    position: absolute; inset: 0; z-index: 12; box-sizing: border-box;
    display: flex; flex-direction: column; align-items: stretch; gap: 4px;
    padding: 6px 9%; background: var(--hp-ground, #27463e); color: #fff8e8;
    text-align: center; overflow: hidden; isolation: isolate;
  }
  .activity-panel > header { position: relative; z-index: 1; pointer-events: none; line-height: 1.18; }
  .activity-panel > header strong { display: block; font-size: 15px; }
  .activity-panel > header p { margin: 3px 0 0; font-size: 13px; }
  /* Only a retry makes the header interactive. Keep its footprint clear of the toy. */
  .activity-panel .save-retry {
    pointer-events: auto; cursor: pointer; border: 0; border-radius: 5px;
    width: min(100%, 8em); padding: 0 2px; background: #ffedaa; color: #392315; box-shadow: 0 2px #9d6022;
    font: inherit; font-weight: bold;
  }
  .save-retry::after { content: ""; position: absolute; inset: 0; min-height: 44px; }
  .save-retry:focus-visible { outline: 2px solid white; outline-offset: 1px; }
  .save-retry:active { background: white; }
  .activity-body { position: relative; min-height: 0; flex: 1; }
  .activity-panel.full-scene .activity-body { position: absolute; inset: 0; }
  .activity-panel.full-scene > header {
    align-self: center; max-width: 90%; padding: 2px 6px; border-radius: 5px;
    background: rgba(20, 32, 30, .90);
  }
  .activity-body button:focus-visible, .activity-panel:focus-visible {
    outline: 2px solid #fff3a5; outline-offset: 2px;
  }
  .device:has(.activity-panel) .buttons > .toy:focus-visible {
    outline: 2px solid #fff; outline-offset: 0; box-shadow: 0 0 0 3px #1d2a22;
  }
  .device:has(.activity-panel) .buttons > .toy > :nth-child(2) {
    position: relative; z-index: 1;
  }
  .compact .device:has(.activity-panel) .buttons > .toy:not([aria-hidden="true"]) > :nth-child(2) {
    color: #2b291e; background: #fff4d7; border-radius: 2px;
    box-shadow: 0 0 0 1px #fff4d7;
  }
  .compact .activity-panel > header strong { font-size: 13px; }
  .compact .activity-panel > header p { font-size: 11px; }
  ha-card.bigtext .activity-panel > header p { font-size: 15px; }
  .screen:has(.activity-panel) :is(.pat, .bubble, .basket, .attention) { visibility: hidden; }
  .screen:has(.activity-panel) ~ :is(.request, .reqx) { display: none !important; }
  .game.activity-picker-crowded:not([hidden]) {
    display: grid; align-content: center; gap: 5px; padding: 0 2% 4px;
  }
  .game.activity-picker-crowded .gpick.wrap.snug:not([hidden]) {
    position: static; gap: 5px 3px; grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .game.activity-picker-crowded .ghop { position: static; width: 100%; }
  .game.activity-picker-paged:not([hidden]) {
    display: grid; align-content: center; justify-content: center;
    grid-template-columns: repeat(2, minmax(0, 88px)); grid-auto-rows: minmax(44px, auto);
    padding: 4px 8%; gap: 6px;
  }
  .game.activity-picker-paged .gpick:not([hidden]) { display: contents; }
  .game.activity-picker-paged :is(.gpick button, .ghop) {
    position: static; display: grid; place-content: center; width: 100%; min-width: 0; min-height: 0;
    box-sizing: border-box; padding: 4px 3px; border-radius: 8px; text-align: center; text-wrap: balance;
    white-space: normal; font-size: 12px; line-height: 1.08;
  }
  .game.activity-picker-paged .ghop[hidden] { display: none; }
  .game.activity-picker-paged [data-species-game] {
    background: linear-gradient(#fff8cb, #ffda8e); border-color: #805035;
  }
  .game.activity-picker-paged :is([data-picker-nav], .ghop) {
    background: #f5ead5; box-shadow: 0 2px #3a2a1a;
  }
  .game.activity-picker-paged:not(:has([data-gameplay])) [data-species-game] { grid-column: 1 / -1; }
  .game.activity-picker-paged[data-picker-page="home"] [data-game][data-followed] { display: grid; }
  .game [data-game][data-followed]::before { content: "♥ " / ""; }
  .game [data-game][data-followed] { overflow-wrap: anywhere; }
  .game.activity-picker-paged[data-follow-chip][data-picker-page="home"] .ghop { display: none; }
  .game.activity-picker-paged[data-follow-chip][data-picker-page="games"]:not([data-low-energy]) .ghop { display: grid; }
  .game.activity-picker-paged[data-picker-page="games"] [data-game][data-followed] { display: none; }
  .game.activity-picker-paged[data-picker-page="home"] :is([data-game], [data-picker-nav="games"]),
  .game.activity-picker-paged[data-picker-page="games"] :is([data-species-game], [data-gameplay], [data-picker-nav="home"]),
  .game.activity-picker-paged[data-picker-page="games"]:not([data-low-energy]) .ghop {
    display: none;
  }
  .game .picker-note { position: absolute; z-index: 2; inset: auto 8% 4%; margin: 0; padding: 4px;
    border-radius: 6px; background: #352820; color: #ffefd0; font: 600 13px/1.16 system-ui;
    pointer-events: none; }
  ha-card.bigtext .game .picker-note { font-size: 15px; }
  ha-card.bigtext .game.activity-picker-paged :is(.gpick button, .ghop) {
    font-size: 14px;
  }
  .game .gpick button:is(:disabled,[aria-disabled="true"]) {
    color: #504538; background: #ded6c7; border-style: dashed; box-shadow: none; opacity: 1;
  }
  .screen:has(> .game:is(.activity-picker-crowded, .activity-picker-paged):not([hidden])) .bubble { visibility: hidden; }
`;
const ACTIVITY_MARK_SAVE = { key: "activity.mark" };
// An activity closed by itself, and its result was lost.
const UNSAVED_LINES = { play: "our last game didn't save, sorry", furniture: "the new furniture didn't save, sorry" };
const UNSAVED_MS = 12 * 3600 * 1000;

function activityStyle() {
  return ACTIVITY_STYLE + FETCH_STYLE + POND_CHANNEL_STYLE + OUTING_STYLE +
    SHORE_CRAB_STYLE + HABITAT_STYLE + FAMILY_BEDTIME_STYLE + HOUSEHOLD_HOP_STYLE +
    TASTING_STYLE + WORLD_PUZZLE_STYLE + TOGETHER_STYLE + COZY_ROOM_STYLE;
}

class HatchPetCardActivity extends HatchPetCardLink {
  // Only explicit local finishes call this. Server-owned routes credit their
  // successful mutation instead. A delayed finish belongs to the original day.
  async _activityWon(s, activity, day) {
    const gameplay = s.house?.gameplay;
    const id = s.ids?.["sensor.life_stage"];
    if (!day || day !== gameplay?.play_day || !gameplay.pet_ref || !id) return;
    try {
      await this._hass.callWS({ type: "virtual_pet/activity_wish", entity_id: id,
        pet_ref: gameplay.pet_ref, day, activity });
    } catch (err) {
      // Local play remains available offline. Only a server moment announces a wish.
    }
  }

  async _finishActivityMark(s, activity, round, { replace = false } = {}) {
    const panel = s.activity;
    const gameplay = s.house?.gameplay;
    const entityId = s.ids?.["sensor.life_stage"];
    const day = round.day ?? gameplay?.activity_day;
    if (!panel || !day || !entityId || !gameplay?.pet_ref || round.save === "saving" || round.save === "saved") return;
    if (replace !== (round.save === "changed")) return;
    if (!Object.hasOwn(round, "previous")) round.previous = gameplay.activity_marks?.[activity] ?? null;
    if (replace) round.previous = round.conflictingMark;
    const attempt = round.attempt = {};
    panel.result = round; // Status asks before it closes over one not saved yet (_statusExitMessage)
    round.save = "saving";
    this._activityUpdate(s, { keepBoard: true });
    const finish = reply => {
      if (round.attempt !== attempt || s.activity !== panel ||
          s.house?.gameplay?.pet_ref !== gameplay.pet_ref) return;
      round.attempt = null;
      this._stop(s, ACTIVITY_MARK_SAVE);
      if (reply?.result === "changed") {
        round.save = "changed";
        round.conflictingMark = reply.marks?.[activity] ?? null;
      } else if (["invalid", "pet_changed", "forbidden", "unknown_command"].includes(reply?.result)) {
        round.save = "unsaved";
      } else {
        round.save = reply?.result === "ok" ? "saved" : "retry";
      }
      this._activityUpdate(s, { keepBoard: true });
    };
    this._later(s, 8000, finish, ACTIVITY_MARK_SAVE);
    try {
      finish(await this._hass.callWS({
        type: "virtual_pet/activity_wish", entity_id: entityId, pet_ref: gameplay.pet_ref,
        activity, day, mark: round.mark, previous: round.previous,
      }));
    } catch (err) {
      finish(["forbidden", "unknown_command"].includes(err?.code) ? { result: err.code } : null);
    }
  }

  _activityMarkLine(round, saved) {
    if (round.save === "saving") return "Saving…";
    if (round.save === "changed") return "Another screen saved first. Replay or replace.";
    if (round.save === "retry") return "Not saved yet. Tap Save.";
    if (round.save === "unsaved") return "Couldn't save.";
    return saved;
  }

  _activityMarkControls(s, activity, round, again) {
    if (round.save === "changed") return [
      { ...again, label: "Play again", cap: "Replay", act: () => again.act(round.conflictingMark) },
      null,
      { label: "Replace saved result", cap: "Replace", icon: "icon_mode_keep",
        act: () => this._finishActivityMark(s, activity, round, { replace: true }) },
    ];
    if (round.save === "retry") return [{
      label: "Save again", cap: "Save", icon: "icon_mode_keep", keys: ["s"], retrySave: true,
      act: () => this._finishActivityMark(s, activity, round),
    }];
    return [{ ...again, label: "Play again", cap: "Replay", disabled: round.save === "saving", act: () => again.act() }];
  }

  _activityPicker(s) {
    const gameplay = s.house?.gameplay;
    const entry = [
      [gameplay?.pond_channel, "Channel", () => this._pondChannel(s, s.buttons.play)],
      [gameplay?.outing, "Outing", () => this._outingOpen(s, s.buttons.play)],
      [gameplay?.tasting, "Make a snack", () => this._tastingOpen(s, s.buttons.play)],
      [s.worldKey === "hearth" && HEARTH_NESTS[s.speciesId] && !!gameplay?.pet_ref,
        HEARTH_NESTS[s.speciesId]?.title, () => this._hearthNest(s)],
      [s.worldKey === "nightsky", "Star trail", () => this._worldPuzzle(s)],
      [s.worldKey === "terrarium", "Sun shelter", () => this._worldPuzzle(s)],
    ].find(([enabled]) => enabled);
    if (!entry) return;
    const button = document.createElement("button");
    button.dataset.gameplay = "";
    button.textContent = entry[1];
    button.dataset.label = entry[1];
    button.addEventListener("click", () => {
      if (!this._activityReady(s) || !entry[2]()) {
        this._endGame(s, s.sick ? "medicine first, please" : s.calling ? "answer my call first" : "try again in a moment");
      }
    });
    s.gameBox.querySelector(".gpick").append(button);
  }

  _activityAvailability(s) {
    const b = s.gameBox.querySelector("[data-gameplay]");
    if (!b) return;
    const ready = this._activityReady(s);
    b.setAttribute("aria-disabled", String(!ready));
    b.textContent = ready ? b.dataset.label : s.sick ? "Medicine first" : s.calling ? "Care first" : "Not ready";
    b.setAttribute("aria-label", ready ? b.dataset.label : b.dataset.label + ", " + b.textContent);
  }

  _activityReady(s) {
    return s === this._slides?.[this._index] && !!s.species && !s.egg &&
      !s.asleep && !s.calling && !s.sick && !s.reloading && !s.empty &&
      !this._booting && !s.power;
  }

  _activityOpen(s, options) {
    if (!this._activityReady(s) || !this._activityLeavePicker(s)) return false;
    if (s.screen.classList.contains("show-status")) this._toggleStatus(s);
    this._clearAsk(s);
    this._endActivityFlair(s);
    const panel = document.createElement("section");
    panel.className = options.scene ? "activity-panel full-scene" : "activity-panel";
    panel.tabIndex = -1;
    panel.innerHTML = '<header><strong></strong><p role="status"></p></header><div class="activity-body"></div>';
    if (options.heading) panel.querySelector("strong").setAttribute("aria-live", "polite");
    panel.addEventListener("click", (event) => event.stopPropagation());
    // A press on the board counts as one on the shell: it restarts the idle clock.
    for (const type of ["pointerdown", "keydown"]) panel.addEventListener(type, () => { s.modeAt = Date.now(); });
    const activity = s.activity = { ...options, panel, ref: s.house?.gameplay?.pet_ref, world: s.worldKey };
    s.screen.append(panel);
    if (!this._activityUpdate(s)) {
      this._activityClear(s, activity, "invalid");
      return false;
    }
    this._patSync(s, true);
    this._activityFocus(s);
    return true;
  }

  _endActivityFlair(s) {
    this._visitorEnd(s);
    this._seasonVisitEnd(s);
    if (this._link?.host === s || this._link?.guest === s) this._linkEnd();
  }

  _activityUpdate(s, { keepBoard = false } = {}) {
    const activity = s.activity;
    if (!activity) return false;
    const active = this.shadowRoot?.activeElement;
    const focused = activity.panel.contains(active) || this._modeButtons(s).includes(active);
    const { panel } = activity;
    const title = shellText(activity.title, s);
    panel.setAttribute("aria-label", title);
    const heading = panel.querySelector("strong");
    const headingText = activity.heading ? shellText(activity.heading, s) : title;
    if (heading.textContent !== headingText) heading.textContent = headingText;
    const text = panel.querySelector("p");
    const line = shellText(activity.text, s);
    if (text.textContent !== line) text.textContent = line;
    text.hidden = !line;
    const box = panel.querySelector(".activity-body");
    if (!keepBoard) {
      box.replaceChildren();
      activity.render?.(box, s);
    }

    const controls = activity.buttons?.(s) || [];
    const exitSlot = activity.exitSlot ?? SHELL_SLOTS;
    const retry = controls.findIndex(item => item?.retrySave);
    const old = panel.querySelector(".save-retry");
    if (retry >= 0 && !old) {
      const prompt = line ? text : heading;
      const button = document.createElement("button");
      button.className = "save-retry";
      button.textContent = prompt.textContent;
      button.onclick = () => {
        if (s.activity !== activity || !panel.contains(button)) return;
        this._modeClick(s, retry);
        // The prompt disappears while saving. Keep Enter away from Leave.
        if (s.activity === activity) this._modeButtons(s)[retry].focus({ preventScroll: true });
      };
      prompt.replaceChildren(button);
    } else if (retry < 0 && old) old.replaceWith(old.textContent);
    const slots = Array.from({ length: SHELL_SLOTS }, (_, i) => {
      const item = controls[i];
      return item ? {
        cap: item.cap || item.label, aria: item.aria || item.label, icon: item.icon, keys: item.keys,
        enabled: () => !item.disabled, on: item.selected == null ? undefined : () => item.selected,
        act: () => item.act(),
      } : null;
    });
    slots[exitSlot - 1] = activity.leave?.(s) || {
      cap: "leave", aria: "Leave activity", icon: "icon_mode_quit",
      act: () => this._activityClose(s, "leave"),
    };
    const mode = {
      id: activity.id, tint: "game", announce: title, slots,
      // Left alone it gives the care buttons back, as a game does. Not while the tab is hidden:
      // _onHidden restarts the clock on the way back. A result not saved yet is tried once more first.
      exit: {
        slot: exitSlot, escape: true, status: "end", on: ["egg", "calling"],
        idleMs: GAME_IDLE_MS, idleHold: () => document.hidden || this._activityLastSave(s, activity),
      },
      onExit: (_, slide, reason) => this._activityClear(slide, activity, reason),
    };
    const entered = this._modeEnter(s, mode, { from: activity.from });
    if (entered && focused && (active === panel && activity.focusWaits || !active?.isConnected || active.disabled ||
        !activity.holdCapFocus && active.getAttribute("aria-disabled") === "true")) this._activityFocus(s);
    this._syncStatusExit(s);
    return entered;
  }

  // The first live button. With none (a reply is awaited) the panel holds the focus, never Leave:
  // the next Enter would quit. _activityUpdate moves it on once a button is live.
  _activityFocus(s) {
    if (!s.activity) return;
    const controls = this._modeButtons(s);
    const exit = (s.activity.exitSlot ?? SHELL_SLOTS) - 1;
    const first = controls.find((b, i) => i !== exit && !b.disabled &&
      b.getAttribute("aria-disabled") !== "true");
    s.activity.focusWaits = !first;
    (first || s.activity.panel).focus({ preventScroll: true });
  }

  _activityClose(s, reason = "leave") {
    if (s.activity) this._modeExit(s, reason);
  }

  // How the save of its result stands (as _statusExitMessage reads it).
  _activitySave(s) {
    return s.activity?.id === "species-play" ? s.together?.status : s.activity?.result?.save;
  }

  // Left alone with a save that failed: press its Save once more, and wait for the answer. True: wait.
  // Never a first save: furniture nobody saved, or another screen's result, is not ours to decide.
  _activityLastSave(s, activity) {
    if (this._activitySave(s) === "saving" || s.habitatEdit?.activity === activity && s.habitatEdit.request) return true;
    if (activity.lastSaveAt === s.modeAt) return false; // tried since the last press
    const save = activity.buttons?.(s).find((item) => item?.retrySave && !item.disabled);
    if (!save) return false;
    activity.lastSaveAt = s.modeAt;
    save.act();
    return s.activity === activity;
  }

  // What closing now loses, for the pet to say until the next press (_say), or null.
  _activityUnsaved(s) {
    const edit = s.habitatEdit;
    const text = edit && edit.activity === s.activity && !habitatSame(edit.draft, edit.base.slots) ? UNSAVED_LINES.furniture
      : ["saving", "retry", "changed", "conflict", "unsaved"].includes(this._activitySave(s)) ? UNSAVED_LINES.play : null;
    return text && { text, ref: s.activity.ref, at: Date.now() };
  }

  _activityClear(s, activity, reason) {
    if (s.activity !== activity) return;
    const focused = activity.panel.contains(this.shadowRoot?.activeElement);
    this._closeStatusExit(s);
    if (reason === "idle") s.unsaved = this._activityUnsaved(s);
    s.activity = null;
    this._stop(s, ACTIVITY_MARK_SAVE);
    activity.panel.remove();
    activity.close?.(reason, s);
    this._activityAffordances(s);
    if (focused && s === this._slides?.[this._index] && reason !== "slide") {
      // Play may still be off (the eight get their care state back after this): then the status button.
      [activity.from, s.buttons.play, this._card?.querySelector(".statusbtn")]
        .find((b) => b?.isConnected && !b.hidden && !b.disabled)?.focus({ preventScroll: true });
    }
  }

  _patSync(s, hide) {
    const activity = s.activity;
    const ref = s.house?.gameplay?.pet_ref;
    if (activity && (s.calling || s.egg || s.asleep && !activity.keepOnSleep?.() ||
        s.sick || activity.ref && ref && ref !== activity.ref || activity.world && s.worldKey !== activity.world)) {
      this._activityClose(s, "unavailable");
      if (s.sick || s.calling) this._write(s, s.sick ? "medicine first, please" : "answer my call first");
    }
    super._patSync(s, hide);
    this._togetherSync?.(s);
    this._activityAffordances(s);
  }

  _activityAffordances(s) {
    this._fetchAffordance(s);
    this._shoreCrabAffordance(s);
    this._habitatSync(s);
    this._familyBedtimeAffordance(s);
    this._householdHopSync(s);
    this._cozyRoomSync(s);
  }
}
