// Review 2026-12-19, slice C, lead 5: a care scene draws the pet as it was at the tap (`s.scene.held`), and an
// answer that lands meanwhile marks the slide drawn (`drawnSig`, `_sig`) from the live states. A press end
// redraws; a quiet end (the card leaving the page, Hop's or Crate's board opening) used to leave both marks, so
// the next update skipped this pet and the pre-care picture (the poop back, the sick frames) stayed until its
// entities next changed. A quiet end now marks the slide for the next update, without drawing (the card may be
// off the page). On the timer_trace.js sandbox.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const ended = (how) => {
  const w = world({ screen: true, methods: ["_sceneEnd"], globals: { SCENES: { clean: {} } },
    slide: (el) => ({ perch: el("perch") }) });
  const { card, slide: s } = w;
  s.scene = { kind: "clean", els: [], held: {}, answered: true, result: "ok", raf: 0 };
  s.drawnSig = "drawn from the live states";
  card._sig = "the house as last seen";
  card._sceneEnd(s, how);
  assert.strictEqual(s.scene, null);
  return { w, s, card, redraws: w.calls.filter((c) => c.name === "_redraw").length };
};

test("a quiet end marks the slide for the next update, without drawing", () => {
  const { s, card, redraws } = ended({ quiet: true });
  assert.strictEqual(s.drawnSig, null, "this slide is drawn on the next update");
  assert.strictEqual(card._sig, null, "and the next update is not skipped");
  assert.strictEqual(redraws, 0, "nothing is drawn now (the card may be off the page)");
});

for (const how of [{ swipe: true }, {}]) {
  test(`an end ${JSON.stringify(how)} draws at once, as before`, () => {
    assert.strictEqual(ended(how).redraws, 1);
  });
}
