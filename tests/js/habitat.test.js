const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../../src/card/card-habitat.js"), "utf8");

function fixture(reduced = false) {
  const api = vm.runInNewContext(
    `${source}\n({ Card: HatchPetCardHabitat, habitatAssign, habitatView, habitatMark })`,
    { HatchPetCardShoreCrab: class {}, calm: () => reduced },
  );
  const card = new api.Card();
  const notes = [];
  const timers = [];
  const peek = () => ({ hidden: true, getBoundingClientRect: () => ({ width: 20 }) });
  const s = {
    species: {}, pet: { getAttribute: () => "bird.png" },
    screen: {
      dataset: {}, classList: { add() {}, remove() {} },
      style: { setProperty() {}, removeProperty() {} },
    },
    habitatHome: {
      layer: { hidden: false }, idleCount: 0,
      spots: [{ id: "hideout", peek: peek() }, { id: "cup", peek: peek() }],
    },
  };
  card._activityReady = () => true;
  card._freeBody = () => true;
  card._questionOn = () => false;
  card._habitatQuiet = () => {};
  card._habitatMessage = (_, line) => notes.push(line);
  card._headCrop = (slide, el) => { el.head = slide.pet.getAttribute("src"); };
  card._moving = () => {};
  card._later = (_, delay, run, options) => timers.push({ delay, run, options });
  card._drain = (_, selector) => {
    const drained = timers.splice(0);
    for (const timer of drained) if (timer.options.group === selector.group) timer.options.undo();
  };
  return { ...api, card, s, notes, timers };
}

test("moving a prop clears its old spot, and unknown or locked props stay hidden", () => {
  const { habitatAssign, habitatView } = fixture();
  const original = ["hideout", "cup"];
  assert.deepEqual(Array.from(habitatAssign(original, 0, "cup")), ["cup", null]);
  assert.deepEqual(Array.from(habitatAssign(original, 0, null)), [null, "cup"]);
  assert.deepEqual(original, ["hideout", "cup"]);
  const layout = (slots, cup = true) => habitatView({ version: 1, revision: 1, slots, cup }).slots;
  assert.deepEqual(Array.from(layout(["hideout", "cup"], false)), ["hideout", null]);
  assert.deepEqual(Array.from(layout([["cup"], "retired"])), [null, null]);
  assert.deepEqual(Array.from(layout(["hideout", "hideout"])), ["hideout", null]);
});

test("both furnishings get a turn with two ordinary idles between their acts", () => {
  const { card, s, timers } = fixture();
  for (const [spot, prop] of ["hideout", "cup", "hideout"].entries()) {
    assert.equal(card._habitatIdle(s), false);
    assert.equal(card._habitatIdle(s), false);
    assert.equal(card._habitatIdle(s), true);
    assert.equal(s.habitatUse.prop, prop, `idle use ${spot}`);
    assert.equal(card._habitatIdle(s), false);
    assert.equal(timers.every((timer) => timer.options.hidden === "tab"), true);
    card._habitatStop(s);
    assert.equal(s.habitatUse, null);
  }
});

test("reduced motion holds distinct still poses and interrupts cleanly", () => {
  const { card, s, notes, timers } = fixture(true);
  card._habitatTap(s, 0);
  assert.equal(s.screen.dataset.habitatAct, "hideout");
  assert.equal(s.screen.dataset.habitatPhase, "use");
  const peek = s.habitatHome.spots[0].peek;
  assert.equal(peek.hidden, false);
  assert.equal(peek.head, "bird.png");
  card._habitatTap(s, 1);
  assert.equal(notes.at(-1), "Already exploring.");
  card._habitatStop(s);
  assert.equal(peek.hidden, true);

  card._habitatTap(s, 1);
  assert.equal(s.screen.dataset.habitatAct, "cup");
  assert.equal(s.screen.dataset.habitatPhase, "use");
  assert.equal(notes.at(-1), "A little sip from the cup.");
  timers.shift().run();
  assert.equal(s.screen.dataset.habitatPhase, "up");
  card._habitatStop(s);
  assert.equal(s.habitatUse, null);
  assert.equal(s.screen.dataset.habitatPhase, undefined);
});

test("the maple seed unlock adds a toss to the hideout and interruption clears it", () => {
  const { card, s, notes } = fixture(true);
  const spot = s.habitatHome.spots[0];
  spot.toss = true;
  spot.seed = { hidden: true };
  card._habitatTap(s, 0);
  assert.match(notes.at(-1), /maple seed/);
  assert.equal(spot.seed.hidden, false);
  card._habitatStop(s);
  assert.equal(spot.seed.hidden, true);
});

const worlds = {
  pond: ["reedbed", "podplant"],
  tidepool: ["shellrest", "glasslight"],
  nightsky: ["moonperch", "starframe"],
  terrarium: ["warmstone", "shadescreen"],
  hearth: ["braidedrug", "snackmat"],
};

for (const [world, [starter, earned]] of Object.entries(worlds)) {
  test(`${world} shows only its unlocked furnishings and independently uses both`, () => {
    const { habitatView, card, s, notes } = fixture(true);
    const raw = { version: 1, revision: 2, world, unlocked: [starter, earned, "hideout"] };
    assert.equal(habitatView({ ...raw, slots: [starter, earned] }, "woodland"), null);
    assert.deepEqual(Array.from(habitatView({ ...raw, slots: ["hideout", earned] }, world).slots),
      [null, earned]);
    assert.deepEqual(Array.from(habitatView({
      ...raw, slots: [starter, earned], unlocked: [starter],
    }, world).slots), [starter, null]);
    s.habitatHome.spots[0].id = starter;
    s.habitatHome.spots[1].id = earned;
    for (const id of [starter, earned]) {
      assert.equal(card._habitatIdle(s), false);
      assert.equal(card._habitatIdle(s), false);
      assert.equal(card._habitatIdle(s), true);
      assert.equal(s.habitatUse.prop, id);
      assert.equal(s.screen.dataset.habitatPhase, "use");
      card._habitatStop(s);
    }
    assert.notEqual(notes[0], notes[1]);
  });
}

test("an edit conflict shows the confirmed layout and scopes its receipt to the world and pet", async () => {
  const { card, s } = fixture();
  const pond = { version: 1, revision: 2, world: "pond", unlocked: ["reedbed", "podplant"],
    slots: [null, "reedbed"] };
  const game = { pet_ref: "pet", habitat: pond };
  Object.assign(s, { activity: {}, house: { gameplay: game }, worldKey: "pond" });
  Object.assign(card, { isConnected: true, _activityUpdate() {}, _habitatSync() {}, _stop() {} });
  const edit = { activity: s.activity, ref: game.pet_ref, base: card._habitatRead(s), draft: ["podplant", null] };
  card._hass = { async callWS(msg) {
    assert.equal(msg.world, "pond");
    assert.equal(msg.revision, 2);
    return { ...pond, revision: 3, slots: ["reedbed", "podplant"], result: "changed" };
  } };
  await card._habitatConfirm(s, edit);
  assert.match(edit.note, /Another screen saved first/);
  assert.deepEqual(Array.from(edit.draft), ["reedbed", "podplant"]);
  assert.deepEqual(card._habitatRead(s).slots, edit.draft);
  s.worldKey = "hearth";
  game.habitat = { ...pond, world: "hearth", unlocked: ["braidedrug"], slots: [null, null] };
  assert.equal(card._habitatRead(s).revision, 2);
  s.worldKey = "pond";
  game.habitat = pond;
  game.pet_ref = "new pet";
  assert.equal(card._habitatRead(s).revision, 2);
});

test("activity art reads only confirmed, bounded results and accepts bank zero", () => {
  const { habitatMark } = fixture();
  assert.equal(habitatMark("podplant", { channel: 0 }), 0);
  assert.equal(habitatMark("podplant", { channel: "0" }), null);
  assert.equal(habitatMark("snackmat", { hearth: 0 }), 0);
  assert.equal(habitatMark("snackmat", { hearth: 4 }), null);
  assert.equal(habitatMark("shadescreen", { shelter: 6 }), 6);
  assert.equal(habitatMark("shadescreen", { shelter: 8 }), null);
  const trail = [6, 3, 0, 1, 2, 5, 8];
  assert.equal(habitatMark("starframe", { stars: trail }), trail);
  assert.equal(habitatMark("starframe", { stars: [0, 3, 9] }), null);
  assert.equal(habitatMark("starframe", {}), null);
});

test("Furnish keeps an unconfirmed edit for retry and recovers from a rejected placement", async () => {
  const { card, s } = fixture();
  const pond = { version: 1, revision: 2, world: "pond", unlocked: ["reedbed", "podplant"],
    slots: [null, "reedbed"] };
  Object.assign(s, { activity: {}, house: { gameplay: { pet_ref: "pet", habitat: pond } }, worldKey: "pond" });
  Object.assign(card, { isConnected: true, _activityUpdate() {}, _habitatSync() {}, _stop() {} });
  const edit = { activity: s.activity, ref: "pet", base: card._habitatRead(s),
    draft: ["podplant", null], spot: 0 };
  const requests = [];
  card._hass = { async callWS(msg) {
    requests.push(msg);
    return requests.length === 1 ? {result: "not_now"} : {...pond, result: "illegal"};
  } };
  await card._habitatConfirm(s, edit);
  assert.match(edit.note, /Not saved yet. Tap Save./);
  assert.equal(card._habitatButtons(s, edit)[6].retrySave, true);
  assert.deepEqual(edit.draft, ["podplant", null]);
  assert.equal(card._habitatButtons(s, edit)[6].disabled, false);
  await card._habitatConfirm(s, edit);
  assert.deepEqual(requests[1], requests[0]);
  assert.match(edit.note, /Choose a spot and item/);
  assert.equal(card._habitatButtons(s, edit)[6].retrySave, false);
  assert.deepEqual(Array.from(edit.draft), [null, "reedbed"]);
  assert.equal(card._habitatButtons(s, edit)[6].disabled, true);
});
