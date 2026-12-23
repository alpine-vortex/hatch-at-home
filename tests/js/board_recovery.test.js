const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const board = require("../fixtures/crate_push_cases.json").boards.push;
const part = (name) => fs.readFileSync(path.join(__dirname, "../../src/card", name + ".js"), "utf8");
const source = ["hop-engine", "crate-push-engine", "card-games", "card-board", "card-crate"].map(part).join("\n");
const reply = { ...board, id: "A", day: "2026-12-12", neat_open: true };

function setup() {
  const storage = Object.create({
    getItem(k) { return this[k]; }, setItem(k, v) { this[k] = v; }, removeItem(k) { delete this[k]; },
  });
  const ctx = { localStorage: storage, SHELL_MODES: {}, REFUSALS: { too_tired: "too tired", asleep: "sleeping" },
    calm: () => true };
  const Card = vm.runInNewContext(`
    class HatchPetCardCare {}
    ${source}
    class HatchPetCardLink extends HatchPetCardCrate {}
    ${part("card-activity")}
    HatchPetCardActivity`, ctx);
  const card = new Card();
  const s = { ids: { device: "one", "sensor.mood": "mood" }, pet: { classList: { remove() {} } }, greeted: true, buttons: {} };
  card._index = 0;
  card._slides = [s];
  for (const fn of ["_modeEnter", "_gameView", "_reactFrames", "_crateLayout", "_cratePlace", "_modeSync",
    "_chirp", "_stop", "_hold"]) card[fn] = () => {};
  card._later = (_, ms, fn) => { card.expire = fn; };
  card._write = (_, text) => { card.line = text; };
  card._crateBuild = () => { s.game.el = { cells: [], wrap: { classList: { toggle() {} } }, grid: { setAttribute() {} } }; };
  const start = () => card._crateStart(s, reply, "normal", 1);
  start();
  return { card, s, start, storage, ctx };
}

test("crate: 399 can reach 400, never 401, also on reload, with undo and restart", () => {
  const { card, s, storage, start } = setup();
  storage[s.game.key] = "du".repeat(199) + "d";
  start();
  assert.equal(s.game.moves.length, 399);
  card._crateKey(s, "up");
  for (const again of [false, true]) {
    if (again) start();
    assert.equal(s.game.keys.right.enabled, false);
    card._crateMove(s, "r");
    assert.equal(s.game.moves.length, 400);
    assert.match(card.line, /Undo/);
  }
  card._crateKey(s, "undo");
  assert.equal(s.game.moves.length, 399);
  card._crateKey(s, "restart");
  assert.equal(s.game.moves.length, 0);
  assert.equal(s.game.keys.right.enabled, true);
  const hop = { moves: Array(200).fill(1) };
  card._hopMove({ game: hop }, 2);
  assert.equal(card._hopTargets(hop).plain.length, 0);
});

test("crate: sweep only prior days for this device, tolerate unavailable storage", () => {
  const { storage, start, ctx } = setup();
  for (let n = 1; n <= 90; n++) {
    const day = new Date(Date.parse(reply.day) - n * 86400000).toISOString().slice(0, 10);
    storage["hatch-crate|one|" + day + "|old"] = "d";
  }
  for (const suffix of ["two|2026-10-01|A", "one|2026-12-12|B", "one|2026-12-12|C", "one|2026-12-13|A"]) {
    storage["hatch-crate|" + suffix] = "rr";
  }
  start();
  assert.equal(Object.keys(storage).length, 4);
  ctx.localStorage = null;
  start();
});

test("crate: shared warning precedes a hint, locks position, and releases after timeout", async () => {
  const { card, s } = setup();
  const wait = Promise.withResolvers();
  let sent = 0;
  card._crateHintSend = () => { sent++; return wait.promise; };
  card._crateKey(s, "right");
  await card._crateHint(s);
  assert.equal(sent, 0);
  assert.match(card.line, /everyone/);
  const request = card._crateHint(s);
  assert.equal(sent, 1);
  for (const key of ["right", "hint", "undo", "restart"]) {
    assert.equal(s.game.keys[key].enabled, false);
    card._crateKey(s, key);
  }
  assert.equal(s.game.moves.join(""), "r");
  card.expire();
  await request;
  assert.ok(s.game.keys.undo.enabled);
  wait.resolve({ result: "ok", kind: "stuck", back: 1 });
  await Promise.resolve();
  assert.equal(s.game.hinted, false);
  assert.match(card.line, /no hint/);
});

test("crate: retry confirms payment before Next, refusal leaves the reward in view", async () => {
  const { card, s } = setup();
  const g = s.game;
  g.done = true;
  g.moves = ["r", "r"];
  card._crateSend = async () => { throw Error("offline"); };
  await card._crateSettle(s);
  assert.match(card.line, /couldn't save the win/);
  card._crateSend = async () => ({ result: "ok", next_round: 2, disposition: "collection", found: true });
  await card._crateNext(s);
  assert.ok(g.settled);
  for (const [result, reason] of [["too_tired", /tired/], ["asleep", /sleeping/], [null, /tap Next to retry/], ["enough", /last round/]]) {
    card._crateFetch = async () => { if (!result) throw Error("offline"); return { result }; };
    await card._crateNext(s);
    assert.equal(s.game, g);
    assert.match(card.line, /collection/);
    assert.match(card.line, reason);
    assert.equal(g.keys.restart.enabled, result !== "enough");
  }
});

test("picker: practice remains open at 14, paid board and game buttons recover at 15", () => {
  const { card, s } = setup();
  const practice = { disabled: false }, paid = [{}, {}, {}], row = { setAttribute() {} };
  const activity = { dataset: { label: "Outing" }, setAttribute() {} };
  s.species = {};
  s.gameBox = {
    dataset: {},
    querySelectorAll(selector) { return selector.includes(":not([data-crate=practice])") ? paid : [...paid, practice]; },
    querySelector: (key) => key === ".ghop" ? row : activity,
  };
  for (const energy of [14, 15]) {
    card._state = () => ({ state: String(energy) });
    card._pickerAvailability(s);
    assert.equal(practice.disabled, false);
    assert.ok(paid.every((b) => b.disabled === (energy < 15)));
  }
  for (const key of ["calling", "sick", "asleep", "egg"]) {
    s[key] = true;
    card._activityAvailability(s);
    assert.notEqual(activity.textContent, "Outing");
    s[key] = false;
    card._activityAvailability(s);
    assert.equal(activity.textContent, "Outing");
  }
});

test("the last Higher or Lower round offers an optional close call, unrelated to pay", () => {
  const { card, s, ctx } = setup();
  ctx.SHELL_MODES.higher_lower = { slots: Array(8).fill(null) };
  s.game = { kind: "higher_lower" };
  let mode;
  card._modeEnter = (_, m) => { mode = m; };
  assert.equal(card._finalPrediction(s, { round: 3, rounds: 5 }), false);
  assert.equal(card._finalPrediction(s, { round: 4, rounds: 5 }), true);
  const slot = mode.slots[1];
  assert.equal(slot.on(), false);
  slot.act();
  assert.ok(slot.on());
  assert.match(card.line, /1 or 2/);
  slot.act();
  assert.equal(slot.on(), false);
  assert.match(card._rewardLine("neat", { reward: { happiness: 4, energy: -10 } }), /\+4 joy, -10 energy/);
});

test("local play only sends a wish for the active day", async () => {
  const { card, s } = setup();
  s.ids["sensor.life_stage"] = "sensor.stage";
  s.house = { gameplay: { pet_ref: "sample", play_day: "2026-12-12" } };
  const calls = [];
  card._hass = { callWS: (msg) => calls.push(msg) };
  for (const day of [undefined, "2026-12-11", "2026-12-12"]) await card._activityWon(s, "channel", day);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].activity, "channel");
});

test("a refused local result offers Replay, a lost reply offers Save again", async () => {
  const { card, s } = setup();
  s.ids["sensor.life_stage"] = "sensor.stage";
  s.activity = { id: "pond-channel" };
  s.house = { gameplay: { pet_ref: "sample", activity_day: "2026-12-12" } };
  card._activityUpdate = () => {};
  for (const [result, retry] of [["forbidden", false], ["unknown_command", false],
    ["invalid", false], ["pet_changed", false], ["save_failed", true], ["offline", true]]) {
    const round = { mark: 1 };
    card._hass = { async callWS() {
      if (["invalid", "pet_changed"].includes(result)) return { result };
      throw Object.assign(new Error(), { code: result });
    } };
    await card._finishActivityMark(s, "channel", round);
    assert.equal(card._activityMarkLine(round, "done"), retry ? "Not saved yet. Tap Save." : "Couldn't save.", result);
    const [action] = card._activityMarkControls(s, "channel", round, {});
    assert.equal(action.cap, retry ? "Save" : "Replay");
    assert.ok(!action.disabled);
  }
});

test("a second viewer's Hop win updates the open board choice without replacing its button", () => {
  const { card, s } = setup();
  const button = () => ({
    dataset: {}, setAttribute(name, value) { this[name] = value; }, getAttribute(name) { return this[name]; },
  });
  const row = button(), hop = button();
  row.hidden = true;
  s.game = { picking: true, boards: true };
  s.gameBox = {
    querySelector: (key) => key === ".ghop" ? row : key === '[data-board="hop"]' ? hop : null,
    querySelectorAll: () => [],
  };
  card._hass = { config: { time_zone: "UTC" } };
  const record = { day: new Date().toISOString().slice(0, 10), done: false };
  card._state = () => ({ state: "80", attributes: { hop_day: record } });
  card._fitPicker = () => {};
  card._hopRowRefresh(s);
  assert.equal(hop.textContent, "Hop of the Day");
  record.done = true;
  card._hopRowRefresh(s);
  assert.equal(hop.textContent, "Hop ✓");
  record.tidy = true;
  card._hopRowRefresh(s);
  assert.equal(hop.textContent, "Hop ✓ tidy");
  assert.match(hop["aria-label"], /tidy/i);
  assert.equal(row.hidden, true);
});
