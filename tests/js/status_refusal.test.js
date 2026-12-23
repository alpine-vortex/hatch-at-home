// UX audit 2026-12-23, U6: with the status page open, Play on a sleeping pet wrote "shh... sleeping" into the
// bubble, which the page hides (.screen.show-status .bubble), and Sleep played its tuck, its refusal or its
// failed call behind the page: both looked like a dead button. Feed, clean and medicine close the page first
// (_press); now Play's refusal and Sleep do too. The lay sheet stays, as in _press.
// On the timer_trace.js sandbox.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const names = (w) => w.calls.map((c) => c.name);
// _call is async, which the sandbox does not stub: each world gets one that goes in its calls.
const lights = (slide) => {
  const w = world({ methods: ["_toggleLights"], consts: ["MINE_MATCH_MS"], slide,
    fields: { _hass: { states: { "switch.x": { state: "off" } } } } });
  w.card._call = (...args) => { w.calls.push({ name: "_call", args }); return true; };
  return w;
};
const open = (laySheet = false) => (el) => {
  const screen = el("screen");
  screen.classList.add("show-status");
  return { screen, laySheet, buttons: { lights: el("lights") }, ids: { device: "dev", "switch.lights_out": "switch.x" } };
};

test("Play on a sleeping pet closes the status page before it says so", () => {
  const w = world({ methods: ["_startGame"], globals: { REFUSALS: { asleep: "shh... sleeping" } }, slide: open() });
  w.slide.asleep = true;
  w.card._startGame(w.slide, w.el("play"));
  const order = names(w);
  assert.ok(order.includes("_toggleStatus"), "the page closes");
  assert.ok(order.indexOf("_toggleStatus") < order.indexOf("_write"), "before the line is written");
  assert.strictEqual(w.calls.find((c) => c.name === "_write").args[1], "shh... sleeping");
});

test("Play on an egg does the same", () => {
  const w = world({ methods: ["_startGame"], globals: { REFUSALS: {} }, slide: open() });
  w.slide.egg = true;
  w.card._startGame(w.slide, w.el("play"));
  const order = names(w);
  assert.ok(order.indexOf("_toggleStatus") >= 0 && order.indexOf("_toggleStatus") < order.indexOf("_write"));
});

test("a refusal leaves the lay sheet open", () => {
  const w = world({ methods: ["_startGame"], globals: { REFUSALS: { asleep: "shh... sleeping" } }, slide: open(true) });
  w.slide.asleep = true;
  w.card._startGame(w.slide, w.el("play"));
  assert.ok(!names(w).includes("_toggleStatus"));
  assert.ok(names(w).includes("_write"));
});

test("Sleep closes the status page before its scene starts", () => {
  const w = lights(open());
  w.card._toggleLights(w.slide);
  const order = names(w);
  assert.ok(order.includes("_toggleStatus"), "the page closes");
  assert.ok(order.indexOf("_toggleStatus") < order.indexOf("_sceneStart"), "before the tuck");
  assert.ok(order.includes("_call"), "and the call still goes out");
});

test("Sleep leaves the lay sheet open, and a second tap mid-tuck closes nothing", () => {
  const lay = lights(open(true));
  lay.card._toggleLights(lay.slide);
  assert.ok(!names(lay).includes("_toggleStatus"));
  const mid = lights(open());
  mid.slide.scene = { kind: "lights" };
  mid.card._toggleLights(mid.slide);
  assert.deepStrictEqual(names(mid), ["_tapped"]);
});
