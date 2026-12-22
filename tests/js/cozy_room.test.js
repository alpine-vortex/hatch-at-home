const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../../src/card/card-cozy-room.js"), "utf8");

function makeEl(tag = "div") {
  const classes = new Set();
  const attrs = {};
  const listeners = {};
  const el = {
    tag,
    hidden: false,
    className: "",
    textContent: "",
    title: "",
    dataset: {},
    children: [],
    offsetWidth: 100,
    classList: {
      add(...xs) { xs.forEach((x) => classes.add(x)); },
      remove(...xs) { xs.forEach((x) => classes.delete(x)); },
      contains(x) { return classes.has(x); },
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k]; },
    addEventListener(ev, fn) { listeners[ev] = fn; },
    append(...xs) { this.children.push(...xs); },
    after(other) { this._after = other; },
    click() { listeners.click?.({ stopPropagation() {} }); },
  };
  return el;
}

function fixture(reduced = false) {
  const document = { createElement: (tag) => makeEl(tag) };
  const api = vm.runInNewContext(
    `${source}\n({ Card: HatchPetCardCozyRoom, cozyRoomLightState, cozyNightCombo, COZY_ROOM_SPOTS })`,
    { HatchPetCardTogether: class {}, calm: () => reduced, document },
  );
  const card = new api.Card();
  const timers = [];
  const animated = [];
  const chirps = [];
  card._hass = { states: { "sun.sun": { state: "above_horizon", attributes: { elevation: 12 } } } };
  card._state = (s, key) => (key === "sensor.mood" ? { attributes: { flags: s._flags || [] } } : null);
  card._sceneKey = (states, flags, sleeping) => {
    if (sleeping) return "dim";
    if (states["sun.sun"]?.state === "below_horizon") return "night";
    return flags.includes("rainy") ? "rain" : "day";
  };
  card._owned = () => false;
  card._animate = (_, el, cls, ms) => animated.push({ el, cls, ms });
  card._chirp = (_, name) => chirps.push(name);
  card._later = (_, delay, run, options) => timers.push({ delay, run, options });
  card._drain = (_, selector) => {
    for (let i = timers.length - 1; i >= 0; i--) {
      if (timers[i].options.group === selector.group) {
        const [t] = timers.splice(i, 1);
        t.options.undo?.();
      }
    }
  };
  card._stop = (_, selector) => {
    for (let i = timers.length - 1; i >= 0; i--) {
      if (timers[i].options.key === selector.key) timers.splice(i, 1);
    }
  };
  const s = {
    worldKey: "hearth",
    bg: makeEl("img"),
    pet: makeEl("img"),
    screen: makeEl("div"),
    house: { device_fx: { current: {} } },
    _flags: [],
  };
  return { ...api, card, s, timers, animated, chirps };
}

test("cozyRoomLightState returns null outside Hearth", () => {
  const { cozyRoomLightState } = fixture();
  assert.equal(cozyRoomLightState({ worldKey: "woodland", scene: "day" }), null);
  assert.equal(cozyRoomLightState({ worldKey: "pond", scene: "night" }), null);
});

test("cozyRoomLightState derives fire, window, candle, wash and combo from room signals", () => {
  const { cozyRoomLightState } = fixture();
  const state = (args) => ({ ...cozyRoomLightState(args) });
  assert.deepEqual(
    state({ worldKey: "hearth", scene: "day", sunElevation: 45 }),
    { fire: "none", window: "none", candle: "off", wash: "none", windDown: false, combo: "none", comboLine: null },
  );
  assert.deepEqual(
    state({ worldKey: "hearth", scene: "day", sunElevation: 10 }),
    { fire: "none", window: "golden", candle: "off", wash: "none", windDown: false, combo: "none", comboLine: null },
  );
  assert.deepEqual(
    state({ worldKey: "hearth", scene: "rain", flags: ["rainy"], sunElevation: 10 }),
    { fire: "none", window: "rain", candle: "off", wash: "none", windDown: false, combo: "none", comboLine: null },
  );
  assert.deepEqual(
    state({ worldKey: "hearth", scene: "night", flags: ["full_moon"], fx: { fireplace: true, tv: true } }),
    {
      fire: "lit",
      window: "moon",
      candle: "on",
      wash: "tv",
      windDown: false,
      combo: "moon-hearth",
      comboLine: "Moonlight by the fireside.",
    },
  );
  assert.deepEqual(
    state({ worldKey: "hearth", scene: "dim", fx: { lights: "on", tv: true }, candleOverride: false }),
    { fire: "ember", window: "none", candle: "off", wash: "lights", windDown: false, combo: "none", comboLine: null },
  );
  assert.deepEqual(
    state({ worldKey: "hearth", scene: "day", flags: ["sleepy"], sunElevation: 40 }),
    { fire: "ember", window: "none", candle: "on", wash: "none", windDown: true, combo: "none", comboLine: null },
  );
});

test("cozyNightCombo recognizes rain+hearth, fire+music, moon+hearth and dim movie night, and announces once", () => {
  const { card, s, cozyNightCombo } = fixture();
  assert.equal(cozyNightCombo({ worldKey: "woodland", scene: "night", fx: { fireplace: true, rain: true } }), null);
  assert.equal(cozyNightCombo({ worldKey: "hearth", scene: "rain", fx: { fireplace: true } }).id, "rain-hearth");
  assert.equal(cozyNightCombo({ worldKey: "hearth", scene: "night", fx: { fireplace: true, music: true } }).id, "fire-music");
  assert.equal(cozyNightCombo({ worldKey: "hearth", scene: "night", fx: { tv: true, lights: "off" } }).id, "movie-night");
  assert.equal(cozyNightCombo({ worldKey: "hearth", scene: "night", fx: { tv: true, lights: "on" } }), null);

  // Announces once when entering a combo, does not repeat on the next sync.
  s._flags = ["rainy", "fireside"];
  card._cozyRoomSync(s);
  assert.equal(s.cozyRoom.light.dataset.combo, "rain-hearth");
  assert.match(s.cozyRoom.note.textContent, /Rain on the glass/i);
  s.cozyRoom.note.textContent = "";
  card._cozyRoomSync(s);
  assert.equal(s.cozyRoom.note.textContent, "");
});

test("Hearth sync mounts layers and hides them for non-Hearth or owned screens", () => {
  const { card, s } = fixture();
  card._cozyRoomSync(s);
  assert.equal(s.cozyRoom.light.hidden, false);
  assert.equal(s.cozyRoom.layer.hidden, false);
  assert.equal(s.cozyRoom.light.dataset.window, "golden");

  card._owned = () => true;
  card._cozyRoomSync(s);
  assert.equal(s.cozyRoom.light.hidden, false);
  assert.equal(s.cozyRoom.layer.hidden, true);

  s.worldKey = "woodland";
  card._cozyRoomSync(s);
  assert.equal(s.cozyRoom.light.hidden, true);
  assert.equal(s.cozyRoom.layer.hidden, true);
});

test("tapping fireplace, candle, window, basket and plant runs micro-fx via the ledger", () => {
  const { card, s, timers, animated } = fixture();
  card._cozyRoomSync(s);

  // Fireplace poke flares the glow, spawns embers and settles the pet.
  s.cozyRoom.buttons.hearth.click();
  assert.equal(s.cozyRoom.light.classList.contains("cozy-flare"), true);
  assert.equal(s.cozyRoom.fx.className, "cozy-fx fx-hearth");
  assert.match(s.cozyRoom.note.textContent, /embers/i);
  assert.equal(animated.length, 1);
  assert.equal(animated[0].cls, "settle");

  // Running the fx timer clears the flare and fx classes.
  const fxTimer = timers.find((t) => t.options.key === "cozy.fx");
  assert.equal(fxTimer.options.hidden, "tab");
  fxTimer.run();
  assert.equal(s.cozyRoom.light.classList.contains("cozy-flare"), false);
  assert.equal(s.cozyRoom.fx.className, "cozy-fx");

  // Candle tap toggles on -> off with smoke puff.
  s.cozyRoom.buttons.candle.click();
  assert.equal(s.cozyRoom.light.dataset.candle, "on");
  assert.equal(s.cozyRoom.buttons.candle.getAttribute("aria-pressed"), "true");
  s.cozyRoom.buttons.candle.click();
  assert.equal(s.cozyRoom.light.dataset.candle, "off");
  assert.equal(s.cozyRoom.fx.className, "cozy-fx fx-smoke");

  // Window adapts to weather and hops an awake pet onto the window seat.
  s._flags = ["rainy"];
  card._cozyRoomSync(s);
  s.cozyRoom.buttons.window.click();
  assert.equal(s.cozyRoom.fx.className, "cozy-fx fx-window rain");
  assert.equal(s.screen.classList.contains("cozy-window"), true);
  const winTimers = timers.filter((t) => t.options.group === "cozy.visit");
  assert.equal(winTimers.length, 3);
  winTimers[0].run();
  assert.equal(s.screen.dataset.cozyPhase, "look");
  assert.match(s.cozyRoom.note.textContent, /at the window/i);
  card._cozyRoomVisitStop(s);
  assert.equal(s.screen.classList.contains("cozy-window"), false);

  // Basket sends an awake free pet to curl up in the basket, then cleans up on drain.
  s.cozyRoom.buttons.basket.click();
  assert.equal(s.cozyRoom.fx.className, "cozy-fx fx-basket");
  assert.equal(s.screen.classList.contains("cozy-basket"), true);
  assert.equal(s.screen.dataset.cozyPhase, "approach");
  const basketTimers = timers.filter((t) => t.options.group === "cozy.visit");
  assert.equal(basketTimers.length, 3);
  basketTimers[0].run();
  assert.equal(s.screen.dataset.cozyPhase, "curl");
  assert.match(s.cozyRoom.note.textContent, /Curled up/i);
  card._cozyRoomVisitStop(s);
  assert.equal(s.screen.classList.contains("cozy-basket"), false);
  assert.equal(s.cozyVisit, null);

  // Plant rustles a falling leaf.
  s.cozyRoom.buttons.plant.click();
  assert.equal(s.cozyRoom.fx.className, "cozy-fx fx-plant");
});

test("reduced motion skips pet settle animation and still curls cleanly in basket", () => {
  const { card, s, animated, timers } = fixture(true);
  card._cozyRoomSync(s);
  s.cozyRoom.buttons.hearth.click();
  s.cozyRoom.buttons.basket.click();
  assert.equal(animated.length, 0);
  assert.equal(s.screen.classList.contains("cozy-basket"), true);
  assert.equal(s.screen.dataset.cozyPhase, "curl");
  const basketTimer = timers.find((t) => t.options.group === "cozy.visit");
  basketTimer.run();
  assert.equal(s.screen.classList.contains("cozy-basket"), false);
});

test("wind-down ritual, autonomous cozy idle and soft foley chirps work together", () => {
  const { card, s, timers, chirps } = fixture();
  card._hass.states["sun.sun"].attributes.elevation = 45; // midday: neither golden hour nor cozy
  card._cozyRoomSync(s);

  // Not cozy yet: autonomous idle stays quiet.
  assert.equal(card._cozyRoomIdle(s), false);

  // Enter pre-bedtime wind-down: candle lights, twilight vignette turns on, announces once.
  s._flags = ["sleepy"];
  card._cozyRoomSync(s);
  assert.equal(s.cozyRoom.light.dataset.winddown, "on");
  assert.equal(s.cozyRoom.light.dataset.candle, "on");
  assert.match(s.cozyRoom.note.textContent, /almost bedtime/i);

  // Every 4th idle during wind-down sends the pet to curl up in the basket automatically.
  assert.equal(card._cozyRoomIdle(s), false);
  assert.equal(card._cozyRoomIdle(s), false);
  assert.equal(card._cozyRoomIdle(s), false);
  assert.equal(card._cozyRoomIdle(s), true);
  assert.equal(s.screen.classList.contains("cozy-basket"), true);
  const curlStep = timers.find((t) => t.options.group === "cozy.visit");
  curlStep.run();
  assert.match(s.cozyRoom.note.textContent, /cozy rest/i);
  card._cozyRoomVisitStop(s);

  // When both rain and wind-down are active, the next idle alternates to the window seat.
  s._flags = ["sleepy", "rainy"];
  card._cozyRoomSync(s);
  for (let i = 0; i < 3; i++) assert.equal(card._cozyRoomIdle(s), false);
  assert.equal(card._cozyRoomIdle(s), true);
  assert.equal(s.screen.classList.contains("cozy-window"), true);
  card._cozyRoomVisitStop(s);

  // Soft foley chirps fire on hearth poke, candle snuff, window hop, and basket fluff.
  s.cozyRoom.buttons.hearth.click();
  s.cozyRoom.buttons.candle.click(); // was lit -> snuffs
  s.cozyRoom.buttons.window.click();
  card._cozyRoomVisitStop(s);
  s.cozyRoom.buttons.basket.click();
  assert.deepEqual(chirps, ["cozyEmber", "cozyCandle", "cozyWindow", "cozyFluff"]);
});

test("a visit holds the pet by translate and scale, so a reaction's transform plays on top", () => {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [...css.matchAll(/(\.screen[^{}]*cozy-(?:basket|window)[^{}]*> \.pet)\s*\{([^{}]*)\}/g)]
    .filter((m) => /translate:/.test(m[2]));
  assert.equal(rules.length, 5);
  for (const [, selector, body] of rules) {
    assert.doesNotMatch(body, /transform/, selector);
    assert.match(body, /scale:[^;]*var\(--k, 1\)[^;]*!important/, selector); // the species scale is inline
  }
});

test("the pet's pat target is over the basket and under the other spots", () => {
  const style = fs.readFileSync(path.join(__dirname, "../../src/card/style.js"), "utf8");
  const z = (css, selector) => {
    const at = css.indexOf(`${selector} {`);
    assert.notEqual(at, -1, selector);
    return Number(css.slice(at, css.indexOf("}", at)).match(/z-index: (\d+)/)?.[1]);
  };
  const pat = z(style, "  .screen .pat");
  assert.ok(z(source, ".cozy-room .cozy-spot-basket") < pat);
  assert.ok(z(source, ".cozy-room .cozy-spot") > pat);
  assert.ok(Number.isNaN(z(source, "  .cozy-room"))); // a z-index here would lift the basket with it
});

test("a pat during a visit adds no actor and no body move from the ladder", () => {
  const tick = fs.readFileSync(path.join(__dirname, "../../src/card/card-tick.js"), "utf8");
  assert.match(tick, /const seated = !!s\.cozyVisit;\s*const moved = seated \? "" : this\._togetherPat/);
});
