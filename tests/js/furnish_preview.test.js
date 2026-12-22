// Furnish's preview: the full instruction and spot labels until the first choice, then corner
// markers and one short caption; both objects and the pet stay drawn (card-habitat.js).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../../src/card/card-habitat.js"), "utf8");

function el(tag) {
  const node = {
    tag, children: [], attrs: {}, style: {}, textContent: "", className: "",
    classList: { toggle(name, on) { node.toggled = { ...node.toggled, [name]: on }; } },
    append(...kids) { node.children.push(...kids); },
    replaceChildren() { node.children = []; },
    setAttribute(k, v) { node.attrs[k] = v; },
  };
  return node;
}

function fixture() {
  const api = vm.runInNewContext(
    `${source}\n({ Card: HatchPetCardHabitat, habitatCaption })`,
    { HatchPetCardShoreCrab: class {}, calm: () => false, BASE: "/b", VERSION: "1", HEARTH_NESTS: {},
      document: { createElement: el } },
  );
  const card = new api.Card();
  const s = {
    bg: { getAttribute: () => "bg.png" }, pet: { getAttribute: () => "pet.png", style: { scale: "1" } },
    worldKey: "woodland", house: { gameplay: { pet_ref: "pet" } },
    ids: { "sensor.life_stage": "sensor.x" }, speciesId: "bird", activity: null,
  };
  let options;
  card._activityOpen = (slide, o) => { options = o; slide.activity = { ...o }; return true; };
  card._activityUpdate = () => {};
  card._habitatSync = () => {};
  card._card = { querySelector: () => null };
  card._habitatRead = () => ({ revision: 1, world: "woodland", unlocked: ["hideout", "cup"], slots: ["hideout", null] });
  return { card, s, api, opts: () => options };
}

const preview = (card, s, edit) => {
  const box = el("div");
  card._habitatPreview(box, s, edit);
  return box.children[0];
};
const spotsOf = (scene) => scene.children.filter((c) => c.className.startsWith("habitat-spot"));
const kids = (spot, cls) => spot.children.filter((c) => c.className === cls);

test("before the first choice: the instruction, the title and both full spot labels", () => {
  const { card, s, opts } = fixture();
  card._habitatOpen(s, null);
  const edit = s.habitatEdit;
  assert.equal(edit.chosen, false);
  assert.equal(opts().heading(), "Furnish");
  assert.equal(opts().text(), "Choose a spot and an item.");
  const [left, right] = spotsOf(preview(card, s, edit));
  assert.equal(kids(left, "habitat-caption")[0].textContent, "Left · Hideout");
  assert.equal(kids(right, "habitat-caption")[0].textContent, "Right · Empty");
  assert.equal(kids(left, "habitat-corner").length, 0);
});

test("the first choice swaps the instruction and the labels for markers and one caption", () => {
  const { card, s, opts } = fixture();
  card._habitatOpen(s, null);
  const edit = s.habitatEdit;
  const buttons = opts().buttons();
  buttons[3].act(); // the right spot
  assert.equal(edit.chosen, true);
  assert.equal(opts().text(), "");
  assert.equal(opts().heading(), "Right · Empty");
  buttons[2].act(); // the cup, into the right spot
  assert.equal(opts().heading(), "Right · Cup");
  const scene = preview(card, s, edit);
  const [left, right] = spotsOf(scene);
  assert.equal(kids(left, "habitat-corner")[0].textContent, "L");
  assert.equal(kids(right, "habitat-corner")[0].textContent, "R");
  assert.equal(kids(left, "habitat-caption").length + kids(right, "habitat-caption").length, 0);
  assert.equal(left.toggled.selected, false);
  assert.equal(right.toggled.selected, true);
});

test("both objects and the pet stay drawn, and each spot keeps a stable accessible name", () => {
  const { card, s, opts } = fixture();
  card._habitatOpen(s, null);
  const edit = s.habitatEdit;
  const props = (scene) => spotsOf(scene).map((spot) => spot.children.filter((c) => c.className === "habitat-prop").length);
  const before = preview(card, s, edit);
  const named = spotsOf(before).map((spot) => spot.attrs["aria-label"]);
  opts().buttons()[3].act();
  opts().buttons()[2].act(); // the cup
  const after = preview(card, s, edit);
  assert.deepEqual(props(before), [1, 0]);
  assert.deepEqual(props(after), [1, 1]);
  assert.ok(after.children.some((c) => c.className === "habitat-preview-pet"));
  assert.deepEqual(named, ["Left spot, Woodland hideout", "Right spot, empty"]);
  assert.deepEqual(spotsOf(after).map((spot) => spot.attrs["aria-label"]),
    ["Left spot, Woodland hideout", "Right spot, Acorn-cap cup"]);
  assert.equal(spotsOf(after)[1].attrs["aria-current"], "true");
  assert.equal(spotsOf(after)[0].attrs["aria-current"], undefined);
  assert.ok(spotsOf(after).every((spot) => spot.attrs.role === "group"));
  assert.ok(spotsOf(after).every((spot) => kids(spot, "habitat-corner")[0].attrs["aria-hidden"] === "true"));
});

test("a save note, a retry and a conflict take the caption's place, then the caption returns", async () => {
  const { card, s, opts } = fixture();
  card._habitatOpen(s, null);
  const edit = s.habitatEdit;
  Object.assign(card, { isConnected: true, _stop() {}, _later() {} });
  const layout = { version: 1, revision: 2, world: "woodland", unlocked: ["hideout", "cup"], slots: [null, "cup"] };
  const replies = [{ result: "not_now" }, { ...layout, result: "changed" }];
  card._hass = { callWS: async () => replies.shift() };
  opts().buttons()[3].act();
  opts().buttons()[2].act();
  await card._habitatConfirm(s, edit);
  assert.match(opts().heading(), /Not saved yet. Tap Save./);
  assert.equal(edit.request, null, "the pending guard is released for the retry");
  await card._habitatConfirm(s, edit);
  assert.match(opts().heading(), /Choose a spot and item/);
  assert.equal(opts().text(), "");
  opts().buttons()[0].act(); // the next choice clears the note
  assert.equal(opts().heading(), "Left · Empty");
});

test("while a save is pending the buttons are off and a second confirm is ignored", () => {
  const { card, s, opts } = fixture();
  card._habitatOpen(s, null);
  const edit = s.habitatEdit;
  edit.request = {};
  assert.ok(opts().buttons().slice(0, 7).filter(Boolean).every((b) => b.disabled));
  let sent = 0;
  card._hass = { callWS: async () => { sent++; } };
  edit.draft = [null, "cup"];
  card._habitatConfirm(s, edit);
  assert.equal(sent, 0);
});
