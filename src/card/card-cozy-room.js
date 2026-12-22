// Hearth interior lighting and tactile room micro-interactions.
// Pure CSS light layer over Hearth's painted room art (bg_day/bg_dim/bg_night/bg_rain)
// plus invisible >=44px hotspots on peripheral landmarks (window, plant, basket, candle, firebox).
// All timers go through the director ledger (_later / _stop); no server state required.

const COZY_ROOM_NOTE = { key: "cozy.note" };
const COZY_ROOM_FX = { key: "cozy.fx" };
const COZY_ROOM_VISIT = { group: "cozy.visit" };

const COZY_ROOM_SPOTS = [
  { id: "window", cls: "cozy-spot-window", label: "Bay window" },
  { id: "plant", cls: "cozy-spot-plant", label: "Bookcase plant" },
  { id: "basket", cls: "cozy-spot-basket", label: "Woven pet basket" },
  { id: "candle", cls: "cozy-spot-candle", label: "Mantel candle" },
  { id: "hearth", cls: "cozy-spot-hearth", label: "Fireplace" },
];

const COZY_ROOM_STYLE = `
  .cozy-light {
    position: absolute; inset: 0; z-index: 0; pointer-events: none; overflow: hidden;
  }
  .cozy-light[hidden], .screen.show-status > .cozy-light, ha-card.mono .cozy-light { display: none; }
  .cozy-light > i {
    position: absolute; inset: 0; display: block; pointer-events: none;
    opacity: 0; transition: opacity .7s ease-in-out;
  }
  /* Firelight cast from the right-side brick firebox onto the basket and rug edge */
  .cozy-light .cozy-fire {
    background:
      radial-gradient(ellipse 46% 42% at 94% 54%, rgb(255 162 64 / .42), rgb(255 124 38 / .18) 48%, transparent 78%),
      radial-gradient(ellipse 30% 24% at 72% 58%, rgb(255 186 92 / .16), transparent 72%);
    mix-blend-mode: screen;
  }
  .cozy-light[data-fire="ember"] .cozy-fire { opacity: .45; }
  .cozy-light[data-fire="lit"] .cozy-fire { opacity: .88; }
  .cozy-light.cozy-flare .cozy-fire { opacity: 1; transition-duration: .2s; }

  /* Bay window floor light: golden hour, full moonbeam, or rainy window mist */
  .cozy-light .cozy-win {
    mix-blend-mode: screen;
  }
  .cozy-light[data-window="golden"] .cozy-win {
    opacity: .72;
    background:
      linear-gradient(128deg, rgb(255 196 108 / .34) 0%, rgb(255 168 82 / .18) 34%, transparent 56%),
      radial-gradient(ellipse 34% 16% at 26% 58%, rgb(255 204 118 / .32), transparent 75%);
  }
  .cozy-light[data-window="moon"] .cozy-win {
    opacity: .68;
    background:
      linear-gradient(132deg, rgb(176 206 255 / .22) 0%, rgb(146 184 245 / .12) 34%, transparent 55%),
      radial-gradient(ellipse 32% 14% at 25% 58%, rgb(194 218 255 / .28), transparent 76%);
  }
  .cozy-light[data-window="rain"] .cozy-win {
    opacity: .55;
    background: linear-gradient(135deg, rgb(128 158 196 / .24) 0%, rgb(112 138 172 / .1) 38%, transparent 60%);
    mix-blend-mode: normal;
  }

  /* Upper-right mantel taper candle halo */
  .cozy-light .cozy-candle-glow {
    background:
      radial-gradient(circle at 97% 17%, rgb(255 236 168 / .78) 0%, rgb(255 184 88 / .34) 10%, transparent 24%);
    mix-blend-mode: screen;
  }
  .cozy-light[data-candle="on"] .cozy-candle-glow { opacity: 1; }

  /* Room overhead lights or TV spill at night/dim */
  .cozy-light .cozy-wash { mix-blend-mode: screen; }
  .cozy-light[data-wash="lights"] .cozy-wash {
    opacity: .55;
    background: radial-gradient(ellipse 80% 55% at 50% 8%, rgb(255 224 166 / .26), transparent 78%);
  }
  .cozy-light[data-wash="tv"] .cozy-wash {
    opacity: .5;
    background: radial-gradient(ellipse 56% 32% at 28% 84%, rgb(142 188 255 / .22), transparent 74%);
  }
  /* Combo cozy-night atmosphere boosts */
  .cozy-light[data-combo="rain-hearth"] .cozy-fire { opacity: .96; }
  .cozy-light[data-combo="rain-hearth"] .cozy-win { opacity: .72; }
  .cozy-light[data-combo="moon-hearth"] .cozy-win { opacity: .82; }
  .cozy-light[data-combo="movie-night"] .cozy-wash { opacity: .68; }
  .cozy-light[data-combo="fire-music"] .cozy-fire { opacity: .94; }

  /* Pre-bedtime wind-down warm twilight vignette */
  .cozy-light .cozy-winddown {
    background: radial-gradient(ellipse 76% 68% at 54% 52%, transparent 46%, rgb(46 24 14 / .32) 100%);
  }
  .cozy-light[data-winddown="on"] .cozy-winddown { opacity: 1; }

  /* Tactile room hotspots & one-shot micro-fx. The layer has no z-index of its own, so its
     parts sit among the screen's: the spots over the pat target (2), the basket under it. */
  .cozy-room {
    position: absolute; inset: 0; pointer-events: none; overflow: hidden;
  }
  .cozy-room[hidden], .screen.show-status > .cozy-room, .slide.away-slide .cozy-room,
  .screen.fetching > .cozy-room, .screen.habitat-using > .cozy-room,
  .screen:has(> .askday, > .game:not([hidden]), > .boot:not([hidden])) > .cozy-room {
    display: none;
  }
  .cozy-room .cozy-spot {
    position: absolute; z-index: 3; min-width: 44px; min-height: 44px; padding: 0; border: 0;
    background: transparent; cursor: pointer; pointer-events: auto;
    border-radius: 8px; -webkit-tap-highlight-color: transparent;
  }
  .cozy-room .cozy-spot:focus-visible {
    outline: 2px solid #fff6cf; outline-offset: -2px;
    box-shadow: inset 0 0 0 4px #3a2718;
  }
  .cozy-spot-window { left: 6%; top: 5%; width: 34%; height: 34%; }
  .cozy-spot-plant { left: 45%; top: 5%; width: 20%; height: 30%; }
  /* The pet stands in front of the basket: a tap on the pet is a pat, so the basket takes the
     room between the pet and the fireplace (and all of it from the keyboard). */
  .cozy-room .cozy-spot-basket { z-index: 1; right: max(44px, 16%); top: max(calc(5% + 44px), 40%); width: 24%; height: 18%; }
  .cozy-spot-candle { right: 0; top: 6%; width: 16%; height: 22%; }
  .cozy-spot-hearth { right: 0; top: max(calc(6% + 44px), 34%); width: 16%; height: 26%; }

  /* Tiny pixel micro-effects (pure CSS shapes, zero extra assets) */
  .cozy-fx { position: absolute; inset: 0; z-index: 3; pointer-events: none; }
  .cozy-fx i { position: absolute; display: block; opacity: 0; }

  .cozy-fx.fx-hearth i {
    width: 4px; height: 4px; border-radius: 1px; background: #ffd46e;
    box-shadow: 0 0 4px #ff8a2a;
  }
  .cozy-fx.fx-hearth i:nth-child(1) { left: 91%; top: 54%; }
  .cozy-fx.fx-hearth i:nth-child(2) { left: 95%; top: 50%; background: #ffae42; }
  .cozy-fx.fx-hearth i:nth-child(3) { left: 88%; top: 56%; }

  .cozy-fx.fx-smoke i {
    width: 4px; height: 4px; border-radius: 50%; background: rgb(235 232 228 / .75);
  }
  .cozy-fx.fx-smoke i:nth-child(1) { left: 96%; top: 15%; }
  .cozy-fx.fx-smoke i:nth-child(2) { left: 95%; top: 13%; width: 5px; height: 5px; }

  .cozy-fx.fx-window i {
    width: 4px; height: 4px; border-radius: 50%; background: rgb(255 244 198 / .85);
  }
  .cozy-fx.fx-window.rain i { background: rgb(196 226 255 / .88); border-radius: 2px; width: 3px; height: 6px; }
  .cozy-fx.fx-window.night i { background: #fff9d6; box-shadow: 0 0 4px #fff3a8; }
  .cozy-fx.fx-window i:nth-child(1) { left: 17%; top: 20%; }
  .cozy-fx.fx-window i:nth-child(2) { left: 26%; top: 15%; }
  .cozy-fx.fx-window i:nth-child(3) { left: 32%; top: 25%; }

  .cozy-fx.fx-basket i {
    width: 5px; height: 5px; border-radius: 50%; background: rgb(255 246 224 / .82);
  }
  .cozy-fx.fx-basket i:nth-child(1) { left: 67%; top: 47%; }
  .cozy-fx.fx-basket i:nth-child(2) { left: 73%; top: 46%; }

  .cozy-fx.fx-plant i {
    width: 5px; height: 4px; border-radius: 4px 0 4px 0; background: #64a34a;
    border: 1px solid #2b4a20;
  }
  .cozy-fx.fx-plant i:nth-child(1) { left: 60%; top: 22%; }
  .cozy-fx.fx-plant i:nth-child(2) { left: 56%; top: 16%; }

  .cozy-note {
    position: absolute; left: 50%; bottom: 2%; translate: -50% 0; z-index: 3;
    width: max-content; max-width: 88%; margin: 0; padding: 2px 6px;
    border: 1px solid #33261d; border-radius: 4px; background: #fff3d1; color: #281e16;
    font-size: 12px; line-height: 1.15; text-align: center; pointer-events: none;
  }
  .cozy-note:empty { padding: 0; border: 0; }
  ha-card.bigtext .cozy-note { font-size: 14px; }

  /* The pet's place and size for a visit are \`translate\` and \`scale\`, never \`transform\`, so a
     reaction's keyframe plays on top of them (AGENTS.md "Motion on the card"). !important: the
     species scale (--k) is inline. */
  /* Pet trotting over to curl up in the woven hearth basket (right-back) */
  .screen.cozy-basket > .pet {
    translate: 36% -58%;
    scale: calc(var(--k, 1) * .66) !important;
    transition: translate .38s ease-out, rotate .2s ease-out, scale .38s ease-out;
  }
  .screen.cozy-basket[data-cozy-phase="curl"] > .pet {
    translate: 36% calc(-58% + var(--k, 1) * 3.1%);
    scale: calc(var(--k, 1) * .68) calc(var(--k, 1) * .62) !important;
  }
  /* Pet hopping up onto the cushioned bay window seat (top-left) */
  .screen.cozy-window > .pet {
    translate: -56% -78%;
    scale: calc(var(--k, 1) * .58) !important;
    transition: translate .42s ease-out, rotate .2s ease-out, scale .42s ease-out;
  }
  .screen.cozy-window[data-cozy-phase="look"] > .pet {
    translate: -56% calc(-78% - var(--k, 1) * 1.2%);
    scale: calc(var(--k, 1) * .59) calc(var(--k, 1) * .61) !important;
  }
  .screen:is(.cozy-basket, .cozy-window)[data-cozy-phase="back"] > .pet {
    translate: 0 0;
    scale: var(--k, 1) !important;
  }
  .screen:is(.cozy-basket, .cozy-window) > :is(.perch, .ghost) { visibility: hidden; }

  @media (prefers-reduced-motion: no-preference) {
    .cozy-light[data-fire="lit"] .cozy-fire {
      animation: cozy-fire-breathe 3.6s steps(4) infinite;
    }
    .cozy-light[data-candle="on"] .cozy-candle-glow {
      animation: cozy-candle-pulse 2.8s steps(3) infinite;
    }
    .cozy-fx.fx-hearth i { animation: cozy-ember-rise 1.3s ease-out both; }
    .cozy-fx.fx-hearth i:nth-child(2) { animation-delay: .18s; }
    .cozy-fx.fx-hearth i:nth-child(3) { animation-delay: .34s; }
    .cozy-fx.fx-smoke i { animation: cozy-smoke-rise 1.1s ease-out both; }
    .cozy-fx.fx-smoke i:nth-child(2) { animation-delay: .2s; }
    .cozy-fx.fx-window i { animation: cozy-mote-drift 1.4s ease-in-out both; }
    .cozy-fx.fx-window.rain i { animation: cozy-drop-slide 1.2s ease-in both; }
    .cozy-fx.fx-window i:nth-child(2) { animation-delay: .22s; }
    .cozy-fx.fx-window i:nth-child(3) { animation-delay: .4s; }
    .cozy-fx.fx-basket i { animation: cozy-puff 1s ease-out both; }
    .cozy-fx.fx-basket i:nth-child(2) { animation-delay: .15s; }
    .cozy-fx.fx-plant i { animation: cozy-leaf-fall 1.5s ease-in-out both; }
    .cozy-fx.fx-plant i:nth-child(2) { animation-delay: .28s; }
  }
  @media (prefers-reduced-motion: reduce) {
    .cozy-light > i { transition: none; }
    .cozy-fx i { opacity: .85; }
    .screen:is(.cozy-basket, .cozy-window) > .pet { transition: none; }
  }
  @keyframes cozy-fire-breathe {
    0%, 100% { opacity: .82; }
    50% { opacity: .96; }
  }
  @keyframes cozy-candle-pulse {
    0%, 100% { opacity: .86; }
    50% { opacity: 1; }
  }
  @keyframes cozy-ember-rise {
    0% { opacity: 0; translate: 0 0; }
    20% { opacity: 1; }
    100% { opacity: 0; translate: -6px -28px; }
  }
  @keyframes cozy-smoke-rise {
    0% { opacity: .8; translate: 0 0; }
    100% { opacity: 0; translate: -5px -18px; }
  }
  @keyframes cozy-mote-drift {
    0% { opacity: 0; translate: 0 0; }
    35% { opacity: .95; }
    100% { opacity: 0; translate: 8px 10px; }
  }
  @keyframes cozy-drop-slide {
    0% { opacity: 0; translate: 0 -4px; }
    25% { opacity: .9; }
    100% { opacity: 0; translate: 0 22px; }
  }
  @keyframes cozy-puff {
    0% { opacity: .9; translate: 0 0; }
    100% { opacity: 0; translate: 0 -12px; }
  }
  @keyframes cozy-leaf-fall {
    0% { opacity: 0; translate: 0 0; rotate: 0deg; }
    20% { opacity: .95; }
    60% { translate: 7px 14px; rotate: 28deg; }
    100% { opacity: 0; translate: -3px 28px; rotate: -16deg; }
  }
`;

function cozyNightCombo({ worldKey, scene, flags = [], fx = {} } = {}) {
  if (worldKey !== "hearth") return null;
  const dark = scene === "night" || scene === "dim";
  const fire = !!(fx.fireplace || flags.includes("fireside"));
  const rainy = scene === "rain" || flags.includes("rainy") || flags.includes("storm") || fx.rain === true || fx.storm === true;
  const music = !!(fx.music || flags.includes("dancing"));
  const tv = !!(fx.tv || flags.includes("watching_tv"));
  const lightsOff = fx.lights !== "on";
  if (fire && rainy) return { id: "rain-hearth", line: "Rain on the glass, a warm fire." };
  if (dark && fire && music) return { id: "fire-music", line: "A warm fire and soft tunes." };
  if (dark && fire && flags.includes("full_moon")) return { id: "moon-hearth", line: "Moonlight by the fireside." };
  if (dark && tv && lightsOff) return { id: "movie-night", line: "A cozy movie night in." };
  return null;
}

function cozyRoomLightState({ worldKey, scene, flags = [], fx = {}, sunElevation = null, candleOverride = null, sleeping = false } = {}) {
  if (worldKey !== "hearth") return null;
  const dark = scene === "night" || scene === "dim";
  const windDown = !sleeping && flags.includes("sleepy");
  const fire = (fx.fireplace || flags.includes("fireside")) ? "lit" : (dark || windDown) ? "ember" : "none";
  const rainy = scene === "rain" || flags.includes("rainy") || fx.rain === true;
  let win = "none";
  if (rainy) win = "rain";
  else if (dark && flags.includes("full_moon")) win = "moon";
  else if (scene === "day" && typeof sunElevation === "number" && sunElevation >= -2 && sunElevation <= 18) win = "golden";
  const candle = candleOverride === null ? ((dark || windDown) ? "on" : "off") : (candleOverride ? "on" : "off");
  let wash = "none";
  if (dark) {
    if (fx.lights === "on") wash = "lights";
    else if (fx.tv || flags.includes("watching_tv")) wash = "tv";
  }
  const combo = cozyNightCombo({ worldKey, scene, flags, fx });
  return { fire, window: win, candle, wash, windDown, combo: combo ? combo.id : "none", comboLine: combo ? combo.line : null };
}

class HatchPetCardCozyRoom extends HatchPetCardTogether {
  _cozyRoomMount(s) {
    if (s.cozyRoom) return s.cozyRoom;
    const light = document.createElement("div");
    light.className = "cozy-light";
    light.hidden = true;
    light.setAttribute("aria-hidden", "true");
    light.innerHTML = `<i class="cozy-fire"></i><i class="cozy-win"></i><i class="cozy-candle-glow"></i><i class="cozy-wash"></i><i class="cozy-winddown"></i>`;
    s.bg.after(light);

    const layer = document.createElement("div");
    layer.className = "cozy-room";
    layer.hidden = true;
    const fx = document.createElement("div");
    fx.className = "cozy-fx";
    fx.setAttribute("aria-hidden", "true");
    fx.innerHTML = "<i></i><i></i><i></i>";
    const note = document.createElement("p");
    note.className = "cozy-note";
    note.setAttribute("aria-live", "polite");
    const buttons = {};
    for (const spot of COZY_ROOM_SPOTS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `cozy-spot ${spot.cls}`;
      button.setAttribute("aria-label", spot.label);
      button.title = spot.label;
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        this._cozyRoomTap(s, spot.id);
      });
      buttons[spot.id] = button;
      layer.append(button);
    }
    layer.append(fx, note);
    light.after(layer);
    s.cozyRoom = { light, layer, fx, note, buttons, candleOverride: null, idleCount: 0, wasWindDown: false };
    return s.cozyRoom;
  }

  _cozyRoomSync(s) {
    const room = s.worldKey === "hearth" ? this._cozyRoomMount(s) : s.cozyRoom;
    if (!room) return;
    if (s.worldKey !== "hearth" || s.empty || s.reloading) {
      room.light.hidden = true;
      room.layer.hidden = true;
      return;
    }
    const mood = this._state(s, "sensor.mood");
    const flags = mood?.attributes.flags || [];
    const scene = this._sceneKey(this._hass?.states || {}, flags, s.asleep || s.lightsOut);
    const fx = s.house?.device_fx?.current || {};
    const sunEl = this._hass?.states?.["sun.sun"]?.attributes?.elevation;
    const state = cozyRoomLightState({
      worldKey: s.worldKey,
      scene,
      flags,
      fx,
      sunElevation: typeof sunEl === "number" ? sunEl : null,
      candleOverride: room.candleOverride,
      sleeping: !!(s.asleep || s.lightsOut),
    });
    room.light.hidden = false;
    room.light.dataset.fire = state.fire;
    room.light.dataset.window = state.window;
    room.light.dataset.candle = state.candle;
    room.light.dataset.wash = state.wash;
    room.light.dataset.combo = state.combo;
    room.light.dataset.winddown = state.windDown ? "on" : "off";
    room.scene = scene;
    room.flags = flags;
    room.windDown = state.windDown;
    room.buttons.candle.setAttribute("aria-pressed", state.candle === "on" ? "true" : "false");
    room.buttons.candle.setAttribute("aria-label", state.candle === "on" ? "Mantel candle · lit" : "Mantel candle · unlit");
    room.buttons.candle.title = state.candle === "on" ? "Snuff mantel candle" : "Light mantel candle";

    const interactive = !s.egg && !s.activity && !this._owned(s) && !s.screen.classList.contains("show-status");
    room.layer.hidden = !interactive;
    if (!interactive || s.asleep || s.lightsOut || s.sick || s.calling) this._cozyRoomVisitStop(s);
    if (interactive && !s.asleep && !s.lightsOut) {
      if (state.combo !== "none" && state.combo !== room.lastCombo) {
        this._cozyRoomMessage(s, state.comboLine);
      } else if (state.windDown && !room.wasWindDown) {
        this._cozyRoomMessage(s, "Getting sleepy. Almost bedtime.");
      }
    }
    room.lastCombo = state.combo;
    room.wasWindDown = state.windDown;
  }

  _cozyRoomVisitStop(s) {
    if (!s.cozyVisit) return;
    this._drain(s, COZY_ROOM_VISIT);
  }

  _cozyRoomSpotVisit(s, spot, { snug = false, line = null } = {}) {
    if (s.cozyVisit) return;
    const reduced = calm();
    const cls = spot === "window" ? "cozy-window" : "cozy-basket";
    const holdPhase = spot === "window" ? "look" : "curl";
    const visit = s.cozyVisit = { spot };
    const cleanup = () => {
      if (s.cozyVisit !== visit) return;
      s.cozyVisit = null;
      s.screen.classList.remove("cozy-basket", "cozy-window");
      delete s.screen.dataset.cozyPhase;
    };
    const total = reduced ? 2400 : (snug ? 4400 : 3800);
    const backAt = snug ? 3900 : 3300;
    const note = line || (spot === "window"
      ? "Up on the window seat."
      : snug ? "Tucked into the basket for a cozy rest." : "Curled up in the hearth basket.");
    s.screen.dataset.cozyPhase = "approach";
    s.screen.classList.add(cls);
    this._moving?.(s, total);
    const later = (ms, step) => this._later(s, ms, step, { ...COZY_ROOM_VISIT, hidden: "tab", undo: cleanup });
    if (reduced) {
      s.screen.dataset.cozyPhase = holdPhase;
      this._cozyRoomMessage(s, note);
      later(2400, cleanup);
      return;
    }
    later(400, () => {
      s.screen.dataset.cozyPhase = holdPhase;
      this._cozyRoomMessage(s, note);
    });
    later(backAt, () => { s.screen.dataset.cozyPhase = "back"; });
    later(total, cleanup);
  }

  _cozyWindowLine(room, hopping) {
    const flags = room.flags || [];
    const rainy = room.scene === "rain" || flags.includes("rainy");
    const snowy = flags.includes("snowy");
    const dark = room.scene === "night" || room.scene === "dim";
    const golden = room.light?.dataset.window === "golden";
    if (hopping) {
      if (snowy) return "Watching snowflakes at the window.";
      if (rainy) return "Watching raindrops at the window.";
      if (dark && flags.includes("full_moon")) return "Watching the moon at the window.";
      if (dark) return "Peeking out at the quiet night.";
      if (golden) return "Basking in the window sun.";
      return "Settled on the window seat.";
    }
    if (snowy) return "Snowflakes drift past the pane.";
    if (rainy) return "Raindrops tap the glass.";
    if (dark) return "Quiet night outside.";
    return "Warm sun on the floorboards.";
  }

  _cozyRoomIdle(s) {
    const room = s.cozyRoom;
    if (!room || room.layer.hidden || s.worldKey !== "hearth" || s.cozyVisit || s.habitatUse) return false;
    if (s.asleep || s.lightsOut || s.sick || s.calling || s.scene || s.poseUntil > Date.now()) return false;
    const flags = room.flags || [];
    const windowGood = room.scene === "rain" || flags.includes("rainy") || flags.includes("snowy") ||
      flags.includes("full_moon") || room.light?.dataset.window === "golden";
    const basketGood = room.windDown || s.moodState === "cozy" || flags.includes("fireside") || flags.includes("dim");
    if (!basketGood && !windowGood) return false;
    if (++room.idleCount < 4) return false;
    room.idleCount = 0;
    const spot = windowGood && (!basketGood || room.lastIdleSpot === "basket") ? "window" : "basket";
    room.lastIdleSpot = spot;
    if (spot === "window") {
      this._cozyRoomSpotVisit(s, "window", { line: this._cozyWindowLine(room, true) });
    } else {
      this._cozyRoomSpotVisit(s, "basket", { snug: !!room.windDown });
    }
    return true;
  }

  _sceneStart(s, kind) {
    this._cozyRoomVisitStop(s);
    return super._sceneStart(s, kind);
  }

  _cozyRoomMessage(s, line) {
    const room = s.cozyRoom;
    if (!room) return;
    this._stop(s, COZY_ROOM_NOTE);
    room.note.textContent = line;
    const clear = () => { room.note.textContent = ""; };
    this._later(s, 2200, clear, { ...COZY_ROOM_NOTE, hidden: "tab", undo: clear });
  }

  _cozyRoomPlayFx(s, cls, ms, extra = null) {
    const room = s.cozyRoom;
    if (!room) return;
    this._stop(s, COZY_ROOM_FX);
    room.fx.className = "cozy-fx";
    room.light.classList.remove("cozy-flare");
    void room.fx.offsetWidth;
    room.fx.className = `cozy-fx ${cls}`;
    if (extra === "flare") room.light.classList.add("cozy-flare");
    const clear = () => {
      room.fx.className = "cozy-fx";
      room.light.classList.remove("cozy-flare");
    };
    this._later(s, ms, clear, { ...COZY_ROOM_FX, hidden: "tab", undo: clear });
  }

  _cozyRoomTap(s, id) {
    const room = s.cozyRoom;
    if (!room || room.layer.hidden) return;
    const reduced = calm();
    const awakeFree = !s.asleep && !s.lightsOut && !s.sick && !s.calling && !s.scene && !(s.poseUntil > Date.now());
    switch (id) {
      case "hearth":
        this._cozyRoomPlayFx(s, "fx-hearth", reduced ? 900 : 1500, "flare");
        this._chirp?.(s, "cozyEmber");
        this._cozyRoomMessage(s, room.windDown ? "Soft embers glow for bedtime." : "The embers pop and glow.");
        if (awakeFree && !reduced) this._animate(s, s.pet, "settle", 1400);
        break;
      case "candle": {
        const next = room.light.dataset.candle !== "on";
        room.candleOverride = next;
        room.light.dataset.candle = next ? "on" : "off";
        room.buttons.candle.setAttribute("aria-pressed", next ? "true" : "false");
        room.buttons.candle.setAttribute("aria-label", next ? "Mantel candle · lit" : "Mantel candle · unlit");
        room.buttons.candle.title = next ? "Snuff mantel candle" : "Light mantel candle";
        if (!next) {
          this._cozyRoomPlayFx(s, "fx-smoke", reduced ? 700 : 1150);
          this._chirp?.(s, "cozyCandle");
        }
        this._cozyRoomMessage(s, next ? "Warm candlelight on the mantel." : "Candle snuffed.");
        break;
      }
      case "window": {
        const flags = room.flags || [];
        const rainy = room.scene === "rain" || flags.includes("rainy");
        const snowy = flags.includes("snowy");
        const dark = room.scene === "night" || room.scene === "dim";
        const kind = rainy || snowy ? "rain" : dark ? "night" : "";
        this._cozyRoomPlayFx(s, kind ? `fx-window ${kind}` : "fx-window", reduced ? 800 : 1450);
        this._chirp?.(s, "cozyWindow");
        if (awakeFree && !s.cozyVisit && !s.habitatUse) {
          this._cozyRoomSpotVisit(s, "window", { line: this._cozyWindowLine(room, true) });
        } else {
          this._cozyRoomMessage(s, this._cozyWindowLine(room, false));
        }
        break;
      }
      case "basket":
        this._cozyRoomPlayFx(s, "fx-basket", reduced ? 700 : 1100);
        this._chirp?.(s, "cozyFluff");
        if (awakeFree && !s.cozyVisit && !s.habitatUse) {
          this._cozyRoomSpotVisit(s, "basket", { snug: !!room.windDown });
        } else {
          this._cozyRoomMessage(s, "Fluffed the hearth basket.");
        }
        break;
      case "plant":
        this._cozyRoomPlayFx(s, "fx-plant", reduced ? 800 : 1550);
        this._cozyRoomMessage(s, "A little leaf drifts down.");
        break;
    }
  }
}
