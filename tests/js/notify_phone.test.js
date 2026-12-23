// UX audit 2026-12-23, U2: "notify me" turned on and the pet said "I'll ping your phone! ♪" for someone
// with no phone in the Home Assistant app. The server's reply now says whether there is one
// ({phone}); without one the pet says so and the row keeps a note. An older server sends no `phone`.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const COPY = { notifyOn: "on line", notifyOff: "off line", notifyNoPhone: "no phone line" };

// A status box that holds the "notify me" row: the switch, its row, and what follows the row.
function page(noteThere = false) {
  const note = { classList: { contains: (c) => c === "nophone" }, remove() { row.nextElementSibling = null; } };
  const row = { nextElementSibling: noteThere ? note : null, html: [],
    insertAdjacentHTML(where, html) { row.html.push([where, html]); row.nextElementSibling = note; } };
  const button = { attrs: {}, textContent: "", setAttribute(k, v) { button.attrs[k] = v; }, closest: () => row };
  return { row, button, status: { querySelector: (q) => (q === ".bell.notify" ? button : null) } };
}

async function turn(enabled, reply, { noteThere = false, throws = false } = {}) {
  const w = world({ methods: ["_setNotify", "_notifyNote"], globals: { SETTINGS_COPY: COPY, NO_PHONE_NOTE: "the note" } });
  const p = page(noteThere);
  const s = w.slide;
  s.status = p.status;
  s.ids = { "sensor.life_stage": "sensor.pip_life_stage" };
  s.mine = { notify_me: !enabled };
  s.noPhone = noteThere;
  w.card._callOwn = async () => { if (throws) throw new Error("offline"); return reply; };
  const ok = await w.card._setNotify(s, enabled);
  const said = w.calls.filter((c) => c.name === "_statusMessage").map((c) => c.args[1]);
  const react = w.calls.filter((c) => c.name === "_settingsChanged").map((c) => c.args[1]);
  return { ok, s, p, said, react, w };
}

test("on, and the person has a phone: the usual line, no note", async () => {
  const r = await turn(true, { phone: true });
  assert.deepStrictEqual(r.said, ["on line"]);
  assert.deepStrictEqual(r.react, ["notifyOn"]);
  assert.strictEqual(r.s.noPhone, false);
  assert.deepStrictEqual(r.p.row.html, []);
});

test("on, and no phone: the switch stays on, the pet says there is none, the row keeps a note", async () => {
  const r = await turn(true, { phone: false });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.s.mine.notify_me, true);
  assert.strictEqual(r.p.button.attrs["aria-pressed"], "true");
  assert.deepStrictEqual(r.said, ["no phone line"]);
  assert.deepStrictEqual(r.react, [null], "no \"I'll ring\" on the way out");
  assert.deepStrictEqual(r.p.row.html, [["afterend", '<div class="shellnote nophone">the note</div>']]);
});

test("an older server says nothing about a phone: as before", async () => {
  for (const reply of [undefined, null, {}]) {
    const r = await turn(true, reply);
    assert.deepStrictEqual(r.said, ["on line"]);
    assert.deepStrictEqual(r.p.row.html, []);
  }
});

test("a later answer takes the note away: a phone found, or the switch turned off", async () => {
  const found = await turn(true, { phone: true }, { noteThere: true });
  assert.strictEqual(found.p.row.nextElementSibling, null);
  const off = await turn(false, { phone: false }, { noteThere: true });
  assert.deepStrictEqual(off.said, ["off line"]);
  assert.strictEqual(off.s.noPhone, false);
  assert.strictEqual(off.p.row.nextElementSibling, null);
});

test("the note is not written twice, and a failed call changes nothing", async () => {
  const twice = await turn(true, { phone: false }, { noteThere: true });
  assert.deepStrictEqual(twice.p.row.html, []);
  const failed = await turn(true, null, { throws: true });
  assert.strictEqual(failed.ok, false);
  assert.strictEqual(failed.s.mine.notify_me, false);
  assert.deepStrictEqual(failed.p.row.html, []);
});

test("the sheet's own draw writes the note from the slide, and the copy is the pet's", () => {
  const src = require("./card-source");
  assert.match(src, /notifying && s\.noPhone \? `<div class="shellnote nophone">\$\{NO_PHONE_NOTE\}<\/div>`/);
  assert.match(src, /notifyNoPhone: "I can't find your phone yet"/);
  assert.match(src, /const NO_PHONE_NOTE = "no phone found yet\. sign in to the Home Assistant app on it";/);
});
