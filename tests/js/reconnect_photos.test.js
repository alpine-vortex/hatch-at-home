// Review 2026-12-19, slice C, lead 1: a disconnect drops the journal's photos (their blob: URLs go with the
// card), so a card that comes back with the journal (or one of its pages) still open asks for them again;
// otherwise the photos row stays empty until the journal is reopened. On the timer_trace.js sandbox.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const loads = (w) => w.calls.filter((c) => c.name === "_loadPhotos").length;

for (const page of ["journal", "finds", "everyWorld"]) {
  test(`a card back on the page with the ${page} open loads the photos again`, () => {
    const w = world({ methods: ["_dropPhotos"], globals: { URL: { revokeObjectURL: () => {} } } });
    const { card, slide: s } = w;
    card._hass = { connection: {}, user: { id: "u" } };
    card.shadowRoot = { querySelector: () => null };
    s[page] = true;
    s.photos = new Map([[1, { url: "blob:1" }]]);
    w.disconnect();
    assert.strictEqual(s.photos, null, "the disconnect drops them");
    w.reconnect();
    assert.strictEqual(loads(w), 1);
  });
}

test("a card back on the page with the journal closed asks for nothing", () => {
  const w = world({ methods: ["_dropPhotos"], globals: { URL: { revokeObjectURL: () => {} } } });
  const { card } = w;
  card._hass = { connection: {}, user: { id: "u" } };
  card.shadowRoot = { querySelector: () => null };
  w.disconnect();
  w.reconnect();
  assert.strictEqual(loads(w), 0);
});
