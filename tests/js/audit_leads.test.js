// The leads of docs/audit-2026-12-21.md, driven on the real parts: a furnishing draft over a save whose
// answer was lost, Status over a result not saved yet, an outing the server refuses, and a new egg over
// an unsaved draft. node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const part = (name) => fs.readFileSync(path.join(__dirname, `../../src/card/${name}.js`), "utf8");
const plain = (x) => JSON.parse(JSON.stringify(x));
const flush = () => new Promise((resolve) => setImmediate(resolve));

// The furnishing edit on a fake of habitat.py's confirm. `lose()`: the next save lands, its answer doesn't.
function furnishing() {
  const Card = vm.runInNewContext(`${part("card-habitat")}\nHatchPetCardHabitat`,
    { HatchPetCardShoreCrab: class {}, calm: () => false });
  const card = new Card();
  const server = { version: 1, world: "woodland", revision: 2, slots: [null, null], unlocked: ["hideout", "cup"] };
  const view = (result) => plain({ ...server, result });
  const s = { activity: {}, worldKey: "woodland", house: { gameplay: { pet_ref: "pet", habitat: view() } } };
  let lost = false;
  let timeout = null;
  const beats = [];
  Object.assign(card, { isConnected: true, _activityUpdate() {}, _activityClose() { s.activity = null; }, _habitatBuild: () => null,
    _deedBeat(_s, kind) { beats.push(kind); }, // deeds D3: a saved layout is the person's choice
    _stop() { timeout = null; }, _later(_, ms, run) { timeout = run; },
    _hass: { callWS(msg) {
      const slots = plain(msg.slots);
      const same = JSON.stringify(slots) === JSON.stringify(server.slots);
      let result = "ok";
      if (msg.revision !== server.revision) result = msg.revision === server.revision - 1 && same ? "ok" : "changed";
      else Object.assign(server, { revision: server.revision + 1, slots });
      const reply = view(result);
      return lost ? new Promise(() => {}) : Promise.resolve(reply);
    } } });
  const edit = { activity: s.activity, ref: "pet", base: card._habitatRead(s), draft: [null, null], spot: 0, chosen: true };
  s.habitatEdit = edit;
  return { server, edit, beats,
    save: async (slots) => { edit.draft = slots; void card._habitatConfirm(s, edit); await flush(); },
    lose: async (slots) => {
      lost = true;
      edit.draft = slots;
      void card._habitatConfirm(s, edit);
      await flush();
      lost = false;
    },
    timeOut: () => timeout(),
    push: () => { s.house.gameplay.habitat = view(); card._habitatSync(s); } };
}

test("furnishing: a save that landed without its answer is the player's own, before or after its push", async () => {
  for (const when of ["push during the wait", "push after the timeout", "no push"]) {
    const h = furnishing();
    await h.lose(["hideout", null]);
    if (when === "push during the wait") h.push();
    h.timeOut();
    assert.equal(h.edit.note, when === "push during the wait" ? "Furnishings saved." : "Not saved yet. Tap Save.", when);
    h.edit.draft = ["hideout", "cup"];
    if (when === "push after the timeout") h.push();
    assert.deepEqual(plain(h.edit.draft), ["hideout", "cup"], when);
    await h.save(["hideout", "cup"]);
    assert.deepEqual(h.server.slots, ["hideout", "cup"], when);
    assert.equal(h.edit.note, "Furnishings saved.", when);
    assert.equal(h.edit.request, null, when);
  }
});

test("furnishing: two answers lost in a row still keep the third draft", async () => {
  const h = furnishing();
  await h.lose(["hideout", null]);
  h.timeOut();
  await h.lose(["cup", null]); // refused as changed, and that answer is lost too
  h.timeOut();
  await h.save([null, "cup"]);
  assert.deepEqual(h.server.slots, [null, "cup"]);
  assert.equal(h.edit.note, "Furnishings saved.");
  // Deeds D3: only a save whose answer arrived is told as a choice, and never an emptied home.
  assert.deepEqual(h.beats, ["home"]);
  await h.save([null, null]);
  assert.equal(h.edit.note, "Furnishings saved.");
  assert.deepEqual(h.beats, ["home"]);
});

test("furnishing: another screen's save is still a conflict, also after a lost answer", async () => {
  const h = furnishing();
  await h.lose(["hideout", null]);
  Object.assign(h.server, { revision: h.server.revision + 1, slots: [null, "hideout"] });
  h.timeOut();
  await h.save(["hideout", "cup"]);
  assert.match(h.edit.note, /Another screen saved first/);
  assert.deepEqual(plain(h.edit.draft), [null, "hideout"]);
});

test("Status asks before it closes over an activity's result that is saving or can be saved again", async () => {
  const link = "class HatchPetCardLink {}";
  const Activity = vm.runInNewContext(`${link}\n${part("card-activity")}\nHatchPetCardActivity`, {});
  const layout = part("card-layout");
  const at = layout.indexOf("  _statusExitMessage(s) {");
  const message = vm.runInNewContext(`(function ${layout.slice(at, layout.indexOf("\n  }\n", at) + 4).trim()})`, {});
  const card = new Activity();
  let answer;
  Object.assign(card, { _activityUpdate() {}, _later() {}, _stop() {},
    _hass: { callWS: () => new Promise((resolve) => { answer = resolve; }) } });
  const s = { activity: { id: "stars" }, ids: { "sensor.life_stage": "sensor.x" },
    house: { gameplay: { pet_ref: "pet", activity_day: "2026-12-21", activity_marks: {} } } };
  const round = { mark: [1], day: "2026-12-21" };
  assert.equal(message(s), "");
  void card._finishActivityMark(s, "stars", round);
  assert.match(message(s), /result is saving/);
  answer(null);
  await flush();
  assert.equal(round.save, "retry");
  assert.match(message(s), /result you can still save/);
  void card._finishActivityMark(s, "stars", round);
  answer({ result: "ok" });
  await flush();
  assert.equal(message(s), "");
});

test("an outing the server refuses closes with a line; another pet's closes quietly", async () => {
  const Outing = vm.runInNewContext(`${part("card-outing")}\nHatchPetCardOuting`, { HatchPetCardPondChannel: class {} });
  for (const [result, lines] of [["not_now", ["try again in a moment"]], ["pet_changed", []]]) {
    const card = new Outing();
    const said = [];
    const s = { activity: {}, house: { gameplay: { pet_ref: "pet" } } };
    Object.assign(card, { _activityUpdate() {}, _later() {}, _stop() {}, _activityClose() { s.activity = null; },
      _write: (_, text, ms) => { assert.ok(ms > 0); said.push(text); }, _hass: { callWS: async () => ({ result }) } });
    await card._outingSend(s, { activity: s.activity, ref: "pet", revision: null }, "view");
    assert.equal(s.activity, null);
    assert.deepEqual(said, lines);
  }
});

test("a new egg's name sheet opens over an unsaved draft: the old pet's activity ends first", () => {
  const sheets = part("card-sheets");
  const at = sheets.indexOf("  _openName(s, from) {");
  const openName = vm.runInNewContext(`(function ${sheets.slice(at, sheets.indexOf("\n  }\n", at) + 4).trim()})`, { Date });
  const order = [];
  const s = { activity: { id: "furnish" }, screen: { classList: { remove() {} } }, status: { querySelector: () => null } };
  openName.call({ _clearNameTimers() {}, _state: () => null, _nameFocus() {},
    _activityClose() { order.push("close"); s.activity = null; },
    _toggleStatus(_, lay, name) { order.push(s.activity ? "asks" : name ? "name sheet" : "status"); } }, s, "lay");
  assert.deepEqual(order, ["close", "name sheet"]);
});
