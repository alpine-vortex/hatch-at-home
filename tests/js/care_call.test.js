// UX audit 2026-12-23, slice 2: a care press that fails, hangs or isn't allowed.
// U4: a Medicine or Clean whose call failed played its whole success scene under "that didn't work".
// U5: a second tap while the first call was still out replayed the scene and sent nothing; the call had no
//     deadline, so the button pulsed until a reload.
// U10: a login Home Assistant refuses got the scene, then the retry line, on every press.
// On the timer_trace.js sandbox.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

// What Home Assistant answers a service call this login may not make (tests/test_play_permission.py).
const REFUSED = { code: "home_assistant_error", message: "Unauthorized" };
const flush = () => new Promise((done) => setImmediate(done));
const COPY = { SETTINGS_AGAIN: { failed: "the stock line" }, SETUP_COPY: { readOnly: "this login can't" } };
const names = (w) => w.calls.map((c) => c.name);
const written = (w) => w.calls.filter((c) => c.name === "_write").map((c) => c.args[1]);

// _call over a callService the test gives.
function calling(callService, user = { id: "u1" }) {
  const w = world({ methods: ["_call", "_denied"], consts: ["CALL_DEADLINE_MS"], globals: COPY,
    fields: { _hass: { callService, user } } });
  return w;
}

test("a call the server never answers gives up at the deadline, as a failed one", async () => {
  const w = calling(() => new Promise(() => {}));
  const b = w.el("button");
  let done;
  w.card._call(b, w.slide, "button", "press", "button.feed").then((ok) => { done = ok; });
  await flush();
  assert.ok(b.classList.contains("pending"), "pulsing while it is out");
  w.run(9990);
  await flush();
  assert.strictEqual(done, undefined, "not before the deadline");
  w.run(20);
  await flush();
  assert.strictEqual(done, false);
  assert.ok(!b.classList.contains("pending"), "the pulse stops");
  assert.deepStrictEqual(written(w), ["the stock line"]);
  assert.strictEqual(w.card._inflight.has(b), false, "the button takes a press again");
});

test("an answered call leaves no deadline behind", async () => {
  const w = calling(async () => ({}));
  const ok = await w.card._call(w.el("button"), w.slide, "button", "press", "button.feed");
  assert.strictEqual(ok, true);
  assert.strictEqual(w.director.pending(w.slide), 0);
  assert.deepStrictEqual(written(w), []);
});

test("a call with no slide keeps its deadline on the card's own scope", async () => {
  const w = calling(() => new Promise(() => {}));
  let done;
  w.card._call(w.el("button"), undefined, "button", "press", "button.feed").then((ok) => { done = ok; });
  await flush();
  w.run(10010);
  await flush();
  assert.strictEqual(done, false);
});

test("a login Home Assistant refuses is told so, and the next press sends nothing", async () => {
  let sent = 0;
  const w = calling(() => { sent += 1; return Promise.reject(REFUSED); });
  const b = w.el("button");
  assert.strictEqual(await w.card._call(b, w.slide, "button", "press", "button.feed"), false);
  assert.deepStrictEqual(written(w), ["this login can't"]);
  assert.strictEqual(w.card._denied(w.slide, "button.feed", b), true, "this entity, this login");
  assert.deepStrictEqual(written(w), ["this login can't", "this login can't"]);
  assert.strictEqual(sent, 1);
  assert.strictEqual(w.card._denied(w.slide, "button.clean", b), false, "another entity is still tried");
  w.card._hass.user = { id: "u2" };
  assert.strictEqual(w.card._denied(w.slide, "button.feed", b), false, "another login is still tried");
});

test("any other failure says the stock line and marks nothing", async () => {
  const w = calling(() => Promise.reject({ code: "home_assistant_error", message: "Something else" }));
  const b = w.el("button");
  await w.card._call(b, w.slide, "button", "press", "button.feed");
  assert.deepStrictEqual(written(w), ["the stock line"]);
  assert.strictEqual(w.card._denied(w.slide, "button.feed", b), false);
});

// _press over a stubbed _call (async, so the sandbox does not stub it).
function pressing({ inflight = false, denied = false } = {}) {
  const w = world({ methods: ["_press", "_denied"], consts: ["MINE_MATCH_MS"],
    globals: { ...COPY, SCENES: {}, sceneKind: (a) => a },
    fields: { _hass: { user: { id: "u1" } } },
    slide: (el) => ({ screen: el("screen"), buttons: { feed: el("feed") }, ids: { device: "dev", "button.feed": "button.x" } }) });
  w.card._call = (...args) => { w.calls.push({ name: "_call", args }); return true; };
  if (inflight) w.card._inflight = new WeakSet([w.slide.buttons.feed]);
  if (denied) w.slide.denied = new Map([["button.x", "u1"]]);
  return w;
}

test("a press starts its scene and sends its call", () => {
  const w = pressing();
  w.card._press(w.slide, "feed");
  assert.ok(names(w).includes("_sceneStart") && names(w).includes("_call"));
});

test("a second tap while the first call is out is the ring only: no scene, no call", () => {
  const w = pressing({ inflight: true });
  w.card._press(w.slide, "feed");
  assert.deepStrictEqual(names(w), ["_tapped"]);
});

test("a press this login was refused before says the line and starts nothing", () => {
  const w = pressing({ denied: true });
  w.card._press(w.slide, "feed");
  assert.ok(!names(w).includes("_sceneStart") && !names(w).includes("_call"));
  assert.deepStrictEqual(written(w), ["this login can't"]);
});

// _sceneFail
function failing(kind, scenes) {
  const w = world({ methods: ["_sceneFail", "_sceneNow"], globals: { SCENES: scenes } });
  w.slide.scene = { kind, at: 0 };
  return w;
}

test("a failed call ends a scene that has no exit beat, at once", () => {
  for (const kind of ["medicine", "clean"]) {
    const w = failing(kind, { [kind]: {} });
    const sc = w.slide.scene;
    w.card._sceneFail(w.slide);
    assert.deepStrictEqual(names(w), ["_sceneEnd"], kind);
    assert.strictEqual(sc.failed, true, "no reply is coming: no owe");
    assert.strictEqual(sc.failAt, undefined);
  }
});

test("a scene with an exit beat still takes it", () => {
  const w = failing("feed", { feed: { exit() {} } });
  w.card._sceneFail(w.slide);
  assert.ok(!names(w).includes("_sceneEnd"));
  assert.notStrictEqual(w.slide.scene.failAt, undefined);
});
