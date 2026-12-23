const HABITAT_VERSION = 1;
const HABITAT_SPOTS = ["Left spot", "Right spot"];
const HABITAT_WORLDS = {
  woodland: { hint: "Find an acorn to unlock the cup.", props: {
    hideout: ["Woodland hideout", "Hideout", "Peeking out of the hideout.", "peek"],
    cup: ["Acorn-cap cup", "Cup", "A little sip from the cup.", "sip"],
  } },
  pond: { hint: "Bring back the Channel pod to grow a plant.", props: {
    reedbed: ["Reed bed", "Reeds", "Nestled among the reeds.", "settle"],
    podplant: ["Channel pod plant", "Pod", "Checking the new leaves.", "inspect"],
  } },
  tidepool: { hint: "Find green sea glass on the ridge to make a lamp.", props: {
    shellrest: ["Shell resting nook", "Shell", "Settling into the shell nook.", "settle"],
    glasslight: ["Sea-glass lamp", "Glass", "Watching the green light ripple.", "watch"],
  } },
  nightsky: { hint: "Finish Star trail to hang your constellation.", props: {
    moonperch: ["Moon perch", "Perch", "Resting beside the moon.", "settle"],
    starframe: ["Star trail lantern", "Stars", "Following the stars in the lantern.", "watch"],
  } },
  terrarium: { hint: "Finish Sun shelter to bring home the shades.", props: {
    warmstone: ["Basking stone", "Stone", "Resting on the warm stone.", "settle"],
    shadescreen: ["Sun shelter", "Shade", "Trying the shade you set.", "settle"],
  } },
  hearth: { hint: "Finish your pet's room activity to unlock the snack mat.", props: {
    braidedrug: ["Braided hearth rug", "Rug", "Curling up on the braided rug.", "settle"],
    snackmat: ["Fireside snack mat", "Mat", "Checking the snack mat.", "inspect"],
  } },
};
const HABITAT_PROPS = Object.fromEntries(Object.entries(HABITAT_WORLDS).flatMap(([world, { props }]) =>
  Object.entries(props).map(([id, [label, short, line, act]]) =>
    [id, { label, short, line, act, art: `icon_habitat_${world}_${id}` }])));
const HABITAT_USE = { group: "habitat.use" };
const HABITAT_NOTE = { key: "habitat.note" };
const HABITAT_REQUEST = { key: "habitat.request" };

const HABITAT_STYLE = `
  .habitat-home { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
  .habitat-home[hidden], .screen.show-status > .habitat-home { display: none; }
  .habitat-spot {
    position: absolute; bottom: 14%; width: 23%; height: 33%;
    display: grid; place-items: end center;
  }
  .habitat-spot:first-child { left: 3%; }
  .habitat-spot:nth-child(2) { right: 3%; }
  .porthole .habitat-spot:first-child { left: 8%; }
  .porthole .habitat-spot:nth-child(2) { right: 8%; }
  .compact .porthole .screen:has(> .basket:not([hidden], .idle))
    > .habitat-home[data-world="tidepool"] > .habitat-spot:nth-child(2) { bottom: calc(14% + 6px); }
  .compact .habitat-home[data-world="hearth"] > .habitat-spot:nth-child(2) {
    right: calc(3% + 19px); bottom: calc(14% - 8px);
  }
  .compact .habitat-home[data-world="hearth"] { z-index: 2; }
  .screen:has(> .fetch-home:not([hidden]))
    > .habitat-home[data-world="hearth"] > .habitat-spot:first-child { bottom: calc(14% + 25px); }
  .screen:has(> .habitat-home:not([hidden])) > :is(.scene-bowl, .scene-pill) { z-index: 2; }
  .habitat-spot::before {
    content: ""; position: absolute; bottom: 4%; width: 68%; height: 8%;
    border-block-end: 2px dotted #e9d6a5; opacity: .48;
  }
  .habitat-spot:has(button:not([hidden]))::before { opacity: .75; }
  .screen .habitat-object {
    position: relative; display: grid; place-items: end center; width: 100%; height: 100%;
    min-width: 44px; min-height: 44px; padding: 0; border: 0; background: none;
    cursor: pointer; pointer-events: auto; border-radius: 7px; -webkit-tap-highlight-color: transparent;
  }
  .screen .habitat-object[hidden] { display: none; }
  .screen .habitat-object:focus-visible {
    outline: 2px solid #fff6cf; outline-offset: -2px;
    box-shadow: inset 0 0 0 4px #263024;
  }
  .screen .habitat-object > .habitat-prop, .screen .habitat-prop {
    position: relative; width: 100%; height: 100%; object-fit: contain; object-position: center bottom;
  }
  .habitat-object:active > img { filter: brightness(1.16); }
  .habitat-mark {
    position: absolute; inset: 0; pointer-events: none; container-type: size;
    display: grid; place-items: end center;
  }
  .habitat-preview .habitat-mark { inset: auto 18% 17px; height: 83%; }
  .habitat-mark > span { position: relative; width: min(100cqw, 100cqh); aspect-ratio: 1; }
  .habitat-mark i { position: absolute; }
  .habitat-mark:empty { display: none; }
  .habitat-mark :is(.star, .trail) {
    translate: -50% -50%; background: #addffa; box-shadow: 0 0 3px #7ba6ea;
  }
  .habitat-mark .star { width: 3px; height: 3px; background: #fff4ad; }
  .habitat-mark .trail { height: 1px; }
  .habitat-mark .shade {
    bottom: 34%; height: 20%; width: 16%; background: #e5ae58;
    box-shadow: inset 0 2px #ffe3a4, 0 2px #543922;
  }
  .habitat-mark .shade.closed { background: #416252; box-shadow: inset 0 2px #71967d, 0 2px #294237; }
  .habitat-mark .sprout-tag { bottom: 15%; width: 9%; height: 10%; background: #f1cd83; border: 1px solid #68502a; }
  .habitat-mark .mat-piece { position: absolute; width: 46%; bottom: 11%; left: 8%; image-rendering: pixelated; }
  .habitat-mark .mat-piece + .mat-piece { width: 38%; left: 54%; bottom: 14%; }
  .habitat-object[data-using] > .habitat-prop { filter: brightness(1.22); }
  .screen .habitat-peek {
    position: absolute; width: 34%; height: 30%; left: 33%; bottom: 12%;
    border-radius: 45% 45% 10% 10%; pointer-events: none;
    background: var(--say-img) var(--say-at) / var(--say-size) no-repeat; image-rendering: pixelated;
  }
  .screen .habitat-seed {
    position: absolute; width: 55%; height: 55%; object-fit: contain; left: 23%; bottom: 92%;
    pointer-events: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .habitat-seed:not([hidden]) { animation: seed-toss .86s ease-out both; }
    @keyframes seed-toss {
      from { translate: 0 110%; rotate: -90deg; }
      55% { translate: 0 -40%; rotate: 125deg; }
      to { translate: 0 55%; rotate: 270deg; }
    }
  }
  .habitat-seed[hidden], .habitat-peek[hidden] { display: none; }
  .habitat-note {
    position: absolute; left: 50%; bottom: 2%; translate: -50% 0;
    width: max-content; max-width: 88%; margin: 0; padding: 2px 5px;
    border: 1px solid #33261d; border-radius: 4px; background: #fff3d1; color: #281e16;
    font-size: 12px; line-height: 1.15; text-align: center;
  }
  .habitat-note:empty { padding: 0; border: 0; }
  .screen.habitat-using > .pet {
    animation: none; translate: calc(var(--habitat-step, 42%) * var(--habitat-dir)) 0;
    transition: translate .28s ease-out, transform .23s ease-out;
  }
  .screen.habitat-using > :is(.perch, .ghost) { visibility: hidden; }
  .screen.habitat-left { --habitat-dir: -1; }
  .screen.habitat-right { --habitat-dir: 1; }
  .screen.habitat-left:is([data-habitat-act="cup"], [data-habitat-beat="inspect"], [data-habitat-beat="watch"]) > .pet {
    rotate: y 180deg;
  }
  .screen.habitat-using[data-habitat-phase="back"] > .pet { translate: 0 0; rotate: none; }
  .screen.habitat-using[data-habitat-act="hideout"][data-habitat-phase="use"] > .pet { visibility: hidden; }
  .screen.habitat-using[data-habitat-act="cup"][data-habitat-phase="use"] > .pet {
    transform: translateY(6%) rotate(12deg) scaleY(.8);
  }
  .screen.habitat-using[data-habitat-act="cup"][data-habitat-phase="up"] > .pet {
    transform: translateY(-5%) rotate(-8deg) scaleY(1.04);
  }
  .screen.habitat-using[data-habitat-beat="settle"][data-habitat-phase="use"] > .pet {
    transform: translateY(3%) scaleY(.86);
  }
  .screen.habitat-using[data-habitat-beat="inspect"][data-habitat-phase="use"] > .pet {
    transform: translateY(3%) rotate(calc(7deg * var(--habitat-dir)));
  }
  .screen.habitat-using[data-habitat-beat="watch"][data-habitat-phase="use"] > .pet {
    transform: translateY(-3%) rotate(calc(-7deg * var(--habitat-dir)));
  }
  .habitat-preview {
    position: absolute; inset: 0; isolation: isolate; background: #344e3b center / cover no-repeat;
  }
  .status .status-home-links {
    display: flex; gap: 5px; margin: 2px 0 4px;
  }
  .status .status-home-links button {
    flex: 1; align-self: stretch; min-height: 44px; margin: 0; padding: 2px 4px;
    border: 1px solid #774e32; border-radius: 6px; color: #392315;
    background: #fff5df; text-decoration: none;
  }
  .status .status-home-links .furnishlink {
    background: linear-gradient(#ffefbf, #f4d598); font-weight: 700;
  }
  .status .status-home-links button:focus-visible { outline: 2px solid currentColor; outline-offset: -4px; }
  .habitat-preview .habitat-spot { width: 33%; height: 44%; bottom: 8%; z-index: 1; }
  .habitat-preview .habitat-spot.selected::before {
    width: 96%; height: 75%; border: 2px dashed #fff3bf; border-radius: 8px; opacity: 1;
  }
  .habitat-preview .habitat-prop { width: 64%; height: 83%; bottom: 17px; }
  .habitat-preview .habitat-caption {
    position: absolute; left: 0; right: 0; bottom: 0;
    padding: 2px; color: #fff9e6; background: #293c30; border: 1px solid #eee1b5;
    border-radius: 4px; font-size: 12px; line-height: 1.1;
  }
  .habitat-preview .habitat-spot.selected > .habitat-caption { background: #fff3cf; color: #2d2a20; }
  .habitat-preview .habitat-corner {
    position: absolute; top: 0; z-index: 2; box-sizing: border-box; width: 18px; height: 18px;
    display: grid; place-items: center; color: #fff9e6; background: #293c30;
    border: 1px solid #eee1b5; border-radius: 4px; font-size: 11px; font-weight: 700; line-height: 1;
  }
  .habitat-preview .habitat-spot:first-child > .habitat-corner { left: 0; }
  .habitat-preview .habitat-spot:nth-child(2) > .habitat-corner { right: 0; }
  .habitat-preview .habitat-spot.selected > .habitat-corner {
    background: #fff3cf; color: #2d2a20; border-color: #fff3bf; box-shadow: 0 0 0 1px #2d2a20;
  }
  .screen .habitat-preview .habitat-preview-pet {
    bottom: 9%; left: 50%; width: 38%; translate: -50% 0;
  }
  ha-card.bigtext .habitat-note, ha-card.bigtext .habitat-preview .habitat-caption { font-size: 14px; }
  ha-card.bigtext .habitat-preview .habitat-corner { width: 22px; height: 22px; font-size: 14px; }
  @media (prefers-reduced-motion: reduce) {
    .screen.habitat-using > .pet { transition: none; }
  }
`;

function habitatView(raw, world = "woodland") {
  if (!Object.hasOwn(HABITAT_WORLDS, world) || (raw?.world ?? "woodland") !== world) return null;
  if (raw?.version !== HABITAT_VERSION || !Number.isSafeInteger(raw.revision) || raw.revision < 0 ||
      !Array.isArray(raw.slots) || raw.slots.length !== 2) return null;
  const props = Object.keys(HABITAT_WORLDS[world].props);
  const unlocked = Array.isArray(raw.unlocked) ? props.filter((id) => raw.unlocked.includes(id))
    : world === "woodland" && raw.cup === true ? props : props.slice(0, 1);
  const known = (id) => unlocked.includes(id) ? id : null;
  const [left, right] = raw.slots.map(known);
  return { revision: raw.revision, world, unlocked, slots: [left, left === right ? null : right] };
}

// The one short line after the first choice: the chosen spot and what is in it, as drafted.
function habitatCaption(edit) {
  const id = edit.draft[edit.spot];
  return `${edit.spot ? "Right" : "Left"} · ${id ? HABITAT_PROPS[id].short : "Empty"}`;
}

function habitatAssign(slots, spot, prop) {
  const next = [...slots];
  if (prop && next[1 - spot] === prop) next[1 - spot] = null;
  next[spot] = prop;
  return next;
}

function habitatSame(left, right) {
  return left[0] === right[0] && left[1] === right[1];
}

function habitatArt(prop) {
  return `${BASE}/ui/${HABITAT_PROPS[prop].art}.png?v=${VERSION}`;
}

function habitatMark(prop, marks) {
  if (prop === "podplant" && [0, 1].includes(marks?.channel)) return marks.channel;
  if (prop === "snackmat" && [0, 1, 2, 3].includes(marks?.hearth)) return marks.hearth;
  if (prop === "shadescreen" && Number.isInteger(marks?.shelter) && marks.shelter >= 0 && marks.shelter <= 7) {
    return marks.shelter;
  }
  if (prop === "starframe" && Array.isArray(marks?.stars) && marks.stars.length >= 3 && marks.stars.length <= 9 &&
      marks.stars.every((cell) => Number.isInteger(cell) && cell >= 0 && cell <= 8)) return marks.stars;
  return null;
}

function habitatMarkDraw(layer, id, mark, speciesId) {
  layer.replaceChildren();
  if (mark === null) return;
  const square = document.createElement("span");
  layer.append(square);
  const piece = (cls, style) => {
    const el = document.createElement("i");
    el.className = cls;
    Object.assign(el.style, style);
    square.append(el);
  };
  if (id === "podplant") piece("sprout-tag", { left: mark ? "63%" : "29%" });
  if (id === "snackmat") {
    const nest = HEARTH_NESTS[speciesId];
    if (nest) for (const [step, pick] of [Math.floor(mark / 2), mark % 2].entries()) {
      const img = document.createElement("img");
      img.className = "mat-piece";
      img.src = `${BASE}/ui/${nest.choices[step][pick][1]}.png?v=${VERSION}`;
      img.alt = "";
      square.append(img);
    }
  }
  if (id === "shadescreen") {
    for (let i = 0; i < 3; i++) {
      piece(mark & (1 << i) ? "shade" : "shade closed", { left: `${24 + i * 18}%` });
    }
  }
  if (id === "starframe") {
    const points = mark.map((cell) => [34 + cell % 3 * 16, 37 + Math.floor(cell / 3) * 13]);
    for (const [i, [x, y]] of points.entries()) {
      if (!i) continue;
      const [px, py] = points[i - 1];
      if (px !== x && py !== y) continue;
      const distance = Math.abs(px - x) + Math.abs(py - y);
      piece("trail", { left: `${(px + x) / 2}%`, top: `${(py + y) / 2}%`,
        width: `${distance}%`, rotate: px === x ? "90deg" : "none" });
    }
    for (const [x, y] of points) piece("star", { left: `${x}%`, top: `${y}%` });
  }
}

class HatchPetCardHabitat extends HatchPetCardShoreCrab {
  _habitatRead(s) {
    const game = s.house?.gameplay;
    if (!game?.pet_ref) return null;
    const layout = habitatView(game.habitat, s.worldKey);
    if (!layout) return null;
    const receipt = s.habitatReceipt;
    if (receipt?.ref === game.pet_ref && receipt.layout.world === layout.world &&
        receipt.layout.revision > layout.revision) {
      return { ...receipt.layout, unlocked: [...new Set([...layout.unlocked, ...receipt.layout.unlocked])] };
    }
    s.habitatReceipt = null;
    return layout;
  }

  _habitatOpen(s, from) {
    const layout = this._habitatRead(s);
    const id = s.ids?.["sensor.life_stage"];
    if (!layout || !id) return false;
    const edit = {
      base: layout, draft: [...layout.slots], spot: 0, note: "", request: null, chosen: false,
      ref: s.house.gameplay.pet_ref, id,
    };
    const status = this._card?.querySelector(".statusbtn");
    const hint = s.speciesId === "corgi" && layout.world === "hearth"
      ? "Make a snack to unlock the snack mat." : HABITAT_WORLDS[layout.world].hint;
    const opened = this._activityOpen(s, {
      id: "furnish", title: "Furnish", from: status || from, scene: true,
      // Before the first choice: the title and the instruction. After it: one short line over the
      // scene (the spot and its item, or the save's note), the spots wearing corner markers.
      heading: () => edit.chosen ? edit.note || habitatCaption(edit) : "Furnish",
      text: () => edit.chosen ? "" : edit.note || (edit.base.unlocked.length === 2 ? "Choose a spot and an item." : hint),
      buttons: () => this._habitatButtons(s, edit),
      render: (box) => this._habitatPreview(box, s, edit),
      close: () => {
        this._stop(s, HABITAT_REQUEST);
        s.habitatEdit = null;
      },
    });
    if (!opened) return false;
    edit.activity = s.activity;
    s.habitatEdit = edit;
    this._habitatSync(s);
    return true;
  }

  _habitatButtons(s, edit) {
    const disabled = !!edit.request;
    const [starter, earned] = Object.keys(HABITAT_WORLDS[edit.base.world].props);
    const refresh = () => {
      edit.chosen = true;
      edit.retrySave = false;
      edit.note = "";
      this._activityUpdate(s);
    };
    const spot = (index, key) => ({
      label: HABITAT_SPOTS[index], cap: index ? "right" : "left",
      icon: index ? "icon_mode_right" : "icon_mode_left",
      keys: [key], disabled, selected: edit.spot === index,
      act: () => { edit.spot = index; refresh(); },
    });
    const prop = (id, key) => ({
      label: id ? HABITAT_PROPS[id].label : "Empty this spot",
      cap: id ? HABITAT_PROPS[id].short : "empty",
      icon: id ? HABITAT_PROPS[id].art : "−",
      keys: [key], disabled: disabled || !!id && !edit.base.unlocked.includes(id),
      selected: edit.draft[edit.spot] === id,
      act: () => { edit.draft = habitatAssign(edit.draft, edit.spot, id); refresh(); },
    });
    return [
      spot(0, "ArrowLeft"), prop(starter, edit.base.world === "woodland" ? "h" : "1"),
      prop(earned, edit.base.world === "woodland" ? "c" : "2"), spot(1, "ArrowRight"),
      prop(null, "e"),
      { label: "Swap the two spots", cap: "swap", icon: "↔", keys: ["s"],
        disabled: disabled || habitatSame(edit.draft, [null, null]),
        act: () => { edit.draft = [...edit.draft].reverse(); refresh(); } },
      { label: "Confirm furnishings", cap: "save", icon: "icon_mode_keep",
        retrySave: edit.retrySave,
        disabled: disabled || habitatSame(edit.draft, edit.base.slots),
        act: () => this._habitatConfirm(s, edit) },
    ];
  }

  _habitatPreview(box, s, edit) {
    const scene = document.createElement("div");
    scene.className = "habitat-preview";
    const bg = s.bg.getAttribute("src");
    if (bg) scene.style.backgroundImage = `url("${bg}")`;
    for (const [i, label] of HABITAT_SPOTS.entries()) {
      const spot = document.createElement("div");
      spot.className = "habitat-spot";
      spot.classList.toggle("selected", i === edit.spot);
      const id = edit.draft[i];
      spot.setAttribute("role", "group");
      spot.setAttribute("aria-label", `${label}, ${id ? HABITAT_PROPS[id].label : "empty"}`);
      if (i === edit.spot) spot.setAttribute("aria-current", "true");
      if (id) {
        const prop = document.createElement("img");
        prop.className = "habitat-prop";
        prop.src = habitatArt(id);
        prop.alt = "";
        spot.append(prop);
        const mark = document.createElement("div");
        mark.className = "habitat-mark";
        mark.setAttribute("aria-hidden", "true");
        habitatMarkDraw(mark, id, habitatMark(id, s.house?.gameplay?.activity_marks), s.speciesId);
        spot.append(mark);
      }
      const caption = document.createElement("span");
      caption.setAttribute("aria-hidden", "true"); // the spot's own label names it
      if (edit.chosen) { // a corner marker; the one caption is the panel's heading
        caption.className = "habitat-corner";
        caption.textContent = i ? "R" : "L";
      } else {
        caption.className = "habitat-caption";
        caption.textContent = `${i ? "Right" : "Left"} · ${id ? HABITAT_PROPS[id].short : "Empty"}`;
      }
      spot.append(caption);
      scene.append(spot);
    }
    const src = s.pet.getAttribute("src");
    if (src) {
      const pet = document.createElement("img");
      pet.className = "habitat-preview-pet";
      pet.alt = "";
      pet.src = src;
      pet.style.scale = s.pet.style.scale;
      scene.append(pet);
    }
    box.append(scene);
  }

  // Is this layout one of the edit's own saves whose answer never came (a timeout, a lost connection)?
  // Then nobody else saved first: the draft made since stands on it.
  _habitatOwn(edit, layout) {
    const { sent } = edit;
    return !!sent && layout.revision === sent.revision + 1 && sent.tries.some((slots) => habitatSame(layout.slots, slots));
  }

  async _habitatConfirm(s, edit) {
    if (s.activity !== edit.activity || edit.request || habitatSame(edit.draft, edit.base.slots)) return;
    const request = edit.request = {};
    const world = edit.base.world;
    const current = () => this.isConnected && s.activity === edit.activity && edit.request === request &&
      s.house?.gameplay?.pet_ref === edit.ref && s.worldKey === world;
    const failed = (forbidden = false) => {
      if (!current()) return;
      edit.request = null;
      edit.retrySave = !forbidden;
      edit.note = forbidden ? "This login can't change the room." : "Not saved yet. Tap Save.";
      this._habitatSync(s); // the save may have landed: its push came while the answer was awaited
      this._activityUpdate(s);
    };
    edit.retrySave = false;
    edit.note = "Saving furnishings…";
    this._activityUpdate(s);
    this._later(s, 8000, failed, HABITAT_REQUEST);
    const { revision } = edit.base;
    if (edit.sent?.revision !== revision) edit.sent = { revision, tries: [] };
    edit.sent.tries.push([...edit.draft]);
    let reply;
    try {
      reply = await this._hass.callWS({
        type: "virtual_pet/habitat", action: "confirm", entity_id: edit.id, pet_ref: edit.ref,
        version: HABITAT_VERSION, world, revision, slots: [...edit.draft],
      });
    } catch (err) {
      if (!current()) return;
      this._stop(s, HABITAT_REQUEST);
      failed(err?.code === "forbidden");
      return;
    }
    if (!current()) return;
    this._stop(s, HABITAT_REQUEST);
    if (["pet_changed", "world_changed"].includes(reply?.result)) {
      this._activityClose(s, "unavailable");
      return;
    }
    const layout = habitatView(reply, world);
    if (!layout || !["ok", "changed", "illegal"].includes(reply.result)) {
      failed();
      return;
    }
    const own = reply.result === "changed" && this._habitatOwn(edit, layout);
    edit.sent = null;
    if (own && !habitatSame(edit.draft, layout.slots)) { // save again, on top of it
      edit.base = layout;
      edit.request = null;
      await this._habitatConfirm(s, edit);
      return;
    }
    const latest = this._habitatRead(s);
    edit.base = latest?.revision > layout.revision ? latest : layout;
    edit.draft = [...edit.base.slots];
    edit.request = null;
    // Deeds D3: a saved layout with something in it is this person's choice (never a shared screen's).
    if (reply.result === "ok" && layout.slots.some(Boolean)) this._deedBeat(s, "home");
    edit.note = reply.result === "changed" ? "Another screen saved first. Choose a spot and item."
      : reply.result === "illegal" ? "That doesn't fit there. Choose a spot and item." : "Furnishings saved.";
    s.habitatReceipt = { ref: edit.ref, layout: edit.base };
    this._habitatSync(s);
    this._activityUpdate(s);
  }

  _habitatBuild(s) {
    const layer = document.createElement("div");
    layer.className = "habitat-home";
    const spots = HABITAT_SPOTS.map((label, index) => {
      const pad = document.createElement("div");
      pad.className = "habitat-spot";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "habitat-object";
      button.hidden = true;
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        if (!this._swiped) this._habitatTap(s, index);
      });
      const art = document.createElement("img");
      art.className = "habitat-prop";
      art.alt = "";
      const peek = document.createElement("span");
      peek.setAttribute("aria-hidden", "true");
      peek.className = "habitat-peek";
      peek.hidden = true;
      const seed = document.createElement("img");
      seed.className = "habitat-seed";
      seed.alt = "";
      seed.hidden = true;
      const mark = document.createElement("span");
      mark.className = "habitat-mark";
      mark.setAttribute("aria-hidden", "true");
      button.append(art, mark, peek, seed);
      pad.append(button);
      layer.append(pad);
      return { label, button, art, mark, peek, seed, id: undefined };
    });
    const note = document.createElement("p");
    note.className = "habitat-note";
    note.setAttribute("role", "status");
    layer.append(note);
    s.pat.after(layer);
    return s.habitatHome = { layer, spots, note };
  }

  _habitatSync(s) {
    const layout = this._habitatRead(s);
    const edit = s.habitatEdit;
    const ref = s.house?.gameplay?.pet_ref;
    if (edit && s.activity === edit.activity && (!layout || edit.ref !== ref || edit.base.world !== layout.world)) {
      this._activityClose(s, "unavailable");
    } else if (edit && layout && !edit.request && this._habitatOwn(edit, layout)) {
      edit.base = layout;
      edit.sent = null;
      edit.retrySave = false;
      edit.note = habitatSame(edit.draft, layout.slots) ? "Furnishings saved." : "";
      this._activityUpdate(s);
    } else if (edit && layout && !edit.request) {
      const clean = habitatSame(edit.draft, edit.base.slots);
      if ((clean && layout.revision !== edit.base.revision) || !habitatSame(layout.unlocked, edit.base.unlocked)) {
        edit.base = clean ? layout : { ...edit.base, unlocked: layout.unlocked };
        if (clean) edit.draft = [...layout.slots];
        this._activityUpdate(s);
      }
    }
    const home = s.habitatHome || (layout && this._habitatBuild(s));
    if (!home) return;
    if (home.ref !== ref || home.world !== layout?.world) {
      this._habitatStop(s);
      home.ref = ref;
      home.world = layout?.world;
      home.layer.dataset.world = layout?.world || "";
      home.idleCount = 0;
      home.lastIdle = null;
    }
    const active = s === this._slides?.[this._index] && !s.reloading && !s.empty && !s.gone;
    const covered = this._booting || s.power || s.linking || this._owned(s) ||
      this._questionOn(s) || s.screen.classList.contains("show-status");
    const visible = !!layout && active && !covered;
    const use = s.habitatUse;
    if (use && (!visible || s.scene || s.calling || s.asleep || s.lightsOut || s.egg || s.sick ||
        s.visitor || s.seasonVisit || layout.slots[use.spot] !== use.prop)) this._habitatStop(s);
    const focused = this.shadowRoot?.activeElement;
    if (!active || covered || !layout) {
      if (home.layer.contains(focused) && active && !this._owned(s)) {
        this._card?.querySelector(".statusbtn")?.focus({ preventScroll: true });
      }
      if (home.note.textContent) this._habitatQuiet(s);
    }
    home.layer.hidden = !visible;
    home.spots.forEach((spot, index) => {
      const id = layout?.slots[index];
      const toss = id === "hideout" && !!s.house?.gameplay?.seed_toss;
      const mark = habitatMark(id, s.house?.gameplay?.activity_marks);
      const markKey = JSON.stringify([id, mark, s.speciesId]);
      if (spot.markKey !== markKey) {
        spot.markKey = markKey;
        habitatMarkDraw(spot.mark, id, mark, s.speciesId);
      }
      if (spot.id === id && spot.toss === toss) return;
      spot.toss = toss;
      if (toss) spot.seed.src = `${BASE}/ui/find_woodland_mapleseed.png?v=${VERSION}`;
      spot.id = id;
      spot.button.hidden = !id;
      if (!id) {
        spot.art.removeAttribute("src");
        if (active && spot.button === focused) this._card?.querySelector(".statusbtn")?.focus({ preventScroll: true });
        return;
      }
      const label = `${HABITAT_PROPS[id].label} · ${spot.label.toLowerCase()}${toss ? " · toss a maple seed" : ""}`;
      spot.button.setAttribute("aria-label", label);
      spot.button.title = label;
      spot.art.src = habitatArt(id);
    });
  }

  _habitatAvailable(s) {
    return this._activityReady(s) && this._freeBody(s) && !this._questionOn(s) &&
      !s.seasonVisit && !s.lightsOut && !s.resting && !s.habitatUse && !s.cozyVisit;
  }

  _habitatTap(s, index) {
    const home = s.habitatHome;
    const prop = home?.spots[index].id;
    if (!prop || home.layer.hidden) return;
    if (!this._habitatAvailable(s)) {
      const line = s.habitatUse ? "Already exploring." : "Your pet is busy just now.";
      this._habitatMessage(s, line);
      return;
    }
    if (prop === "hideout" && home.spots[index].toss && s.together?.ready()) {
      s.together.toss();
      return;
    }
    this._habitatAct(s, index, prop);
  }

  // The furnishing the pet would use next on its own ({index, prop}: not the last one, while there is
  // another), or null when there is none or it can't now. The idle's, and a slot's opening (daily-variety 2).
  _habitatNext(s) {
    const home = s.habitatHome;
    if (!home || home.layer.hidden || s.vroom || !this._habitatAvailable(s)) return null;
    const options = home.spots.map((spot, index) => ({ prop: spot.id, index })).filter(({ prop }) => prop);
    return options.find(({ prop }) => prop !== home.lastIdle) || options[0] || null;
  }

  _habitatIdle(s) {
    const home = s.habitatHome;
    const next = this._habitatNext(s);
    if (!next) return false;
    if (++home.idleCount < 3) return false; // two ordinary idles between furnishing acts
    this._habitatAct(s, next.index, next.prop);
    return true;
  }

  _habitatMessage(s, line) {
    const note = s.habitatHome.note;
    this._habitatQuiet(s);
    note.textContent = line;
    const clear = () => { note.textContent = ""; };
    this._later(s, 2300, clear, { ...HABITAT_NOTE, hidden: "tab", undo: clear });
  }

  _habitatQuiet(s) {
    this._stop(s, HABITAT_NOTE);
    s.habitatHome.note.textContent = "";
  }

  _habitatAct(s, index, prop) {
    const home = s.habitatHome;
    const { button, peek, seed, toss } = home.spots[index];
    const { act, line } = HABITAT_PROPS[prop];
    const reduced = calm();
    const use = s.habitatUse = { spot: index, prop };
    const cleanup = () => {
      if (s.habitatUse !== use) return;
      s.habitatUse = null;
      s.screen.classList.remove("habitat-using", "habitat-left", "habitat-right");
      delete s.screen.dataset.habitatAct;
      delete s.screen.dataset.habitatBeat;
      delete s.screen.dataset.habitatPhase;
      if (button) delete button.dataset.using;
      s.screen.style.removeProperty("--habitat-step");
      peek.hidden = true;
      if (seed) seed.hidden = true;
    };
    home.idleCount = 0;
    home.lastIdle = prop;
    this._habitatQuiet(s);
    s.screen.dataset.habitatAct = prop;
    s.screen.dataset.habitatBeat = act;
    s.screen.dataset.habitatPhase = "approach";
    if (act === "sip" || act === "inspect" || act === "watch") {
      const head = s.species?.head?.[s.drawn]?.[0] ?? 160;
      const step = Math.max(12, Math.min(35, 45 - (head - 128) * 100 / 256));
      s.screen.style.setProperty("--habitat-step", `${step}%`);
    }
    if (act === "settle") s.screen.style.setProperty("--habitat-step", "58%");
    s.screen.classList.add("habitat-using", index ? "habitat-right" : "habitat-left");
    this._moving(s, reduced ? 1850 : 2090);
    const later = (ms, step) => this._later(s, ms, step, { ...HABITAT_USE, hidden: "tab", undo: cleanup });
    const inspect = () => {
      s.screen.dataset.habitatPhase = "use";
      if (button) button.dataset.using = "";
      if (act === "peek") {
        peek.hidden = false;
        if (toss) seed.hidden = false;
        const radius = peek.getBoundingClientRect().width / 2;
        this._headCrop(s, peek, radius, radius / 5);
      }
      this._habitatMessage(s, toss ? "A maple seed goes spinning!" : line);
    };
    if (reduced) {
      inspect();
      if (prop === "cup") later(950, () => { s.screen.dataset.habitatPhase = "up"; });
      later(1850, cleanup);
      return;
    }
    later(300, inspect);
    later(1170, () => {
      peek.hidden = true;
      if (seed) seed.hidden = true;
      if (button) delete button.dataset.using;
      s.screen.dataset.habitatPhase = "up";
    });
    later(1730, () => { s.screen.dataset.habitatPhase = "back"; });
    later(2090, cleanup);
  }

  _habitatStop(s) {
    if (!s.habitatUse) return;
    this._drain(s, HABITAT_USE);
    this._habitatQuiet(s);
  }

  _sceneStart(s, kind) {
    this._habitatStop(s);
    return super._sceneStart(s, kind);
  }
}
