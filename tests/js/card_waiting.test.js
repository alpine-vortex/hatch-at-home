// UX audit 2026-12-23, U17 and U23: the card's plain text when it has no pet to draw.
// U23: while Home Assistant starts (or every pet reloads) the card was its title with nothing under it.
// U17: "Pet not found" told everyone to edit the card, which most household members cannot do.
// On the timer_trace.js sandbox.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

function waiting(hass) {
  const w = world({ methods: ["_waiting"], fields: { _hass: hass } });
  const parts = {};
  w.card._card = w.el("card", { querySelector: (q) => (parts[q] ||= w.el(q)) });
  w.card._slides = [];
  w.card._waiting("Hatch at Home");
  return { title: parts[".title"].textContent, sub: parts[".head .sub"].textContent, addpet: parts[".addpet"].hidden };
}

test("while Home Assistant starts the card says so", () => {
  for (const state of ["NOT_RUNNING", "STARTING"]) {
    const got = waiting({ config: { state } });
    assert.strictEqual(got.title, "Hatch at Home");
    assert.strictEqual(got.sub, "Home Assistant is starting. One moment.");
    assert.strictEqual(got.addpet, true);
  }
});

test("with Home Assistant running, or no word on it, the card says it is loading", () => {
  for (const hass of [{ config: { state: "RUNNING" } }, { config: {} }, undefined]) {
    assert.strictEqual(waiting(hass).sub, "Loading your pets. One moment.");
  }
});

test("a card that already shows a pet is left alone", () => {
  const w = world({ methods: ["_waiting"] });
  w.card._card = { classList: { add: () => assert.fail("touched") }, querySelector: () => assert.fail("touched") };
  w.card._waiting("Hatch at Home");
});

const gone = (user) => world({ methods: ["_goneText"], fields: { _hass: { user } } }).card._goneText();

test("\"Pet not found\" sends someone who can't edit the card to the person who can", () => {
  assert.strictEqual(gone({ is_admin: false }),
    "The pets this card shows aren't here any more. Ask whoever runs Home Assistant to pick them again.");
});

test("an admin, or a login the card knows nothing about, is told to edit the card", () => {
  for (const user of [{ is_admin: true }, {}, undefined]) {
    assert.strictEqual(gone(user), "The pets this card shows aren't here any more. Edit the card to pick them again.");
  }
});
