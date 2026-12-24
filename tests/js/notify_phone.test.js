// UX audit 2026-12-23, U2: "notify me" turned on and the pet said "I'll ping your phone! ♪" for someone
// with no phone in the Home Assistant app. The server's reply now says whether there is one
// ({phone}); without one the pet says so and the row keeps a note. An older server sends no `phone`.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const COPY = { notifyOn: "on line", notifyOff: "off line", notifyNoPhone: "no phone line", notifyNoReach: "no reach line" };

// A status box that holds the "notify me" row: the switch, its row, and what follows the row.
function page(noteThere = false) {
  const note = { textContent: "the note", classList: { contains: (c) => c === "nophone" }, remove() { row.nextElementSibling = null; } };
  const row = { nextElementSibling: noteThere ? note : null, html: [],
    insertAdjacentHTML(where, html) { row.html.push([where, html]); row.nextElementSibling = note; } };
  const button = { attrs: {}, textContent: "", setAttribute(k, v) { button.attrs[k] = v; }, closest: () => row };
  return { row, button, note, status: { querySelector: (q) => (q === ".bell.notify" ? button : null) } };
}

async function turn(enabled, reply, { noteThere = false, throws = false } = {}) {
  const w = world({ methods: ["_setNotify", "_notifyNote"], consts: ["noPhoneNote"],
    globals: { SETTINGS_COPY: COPY, NO_PHONE_NOTE: "the note", NO_PHONE_WHY: { name: "the name note", push: "the push note" } } });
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

// UX second pass 2026-12-23, V9: "sign in to the Home Assistant app" was shown to people who were signed
// in. The reply now says why no phone was found, and the note and the pet's line follow it.
test("a phone held back for its name, or with no way to send: its own note, and \"can't reach\"", async () => {
  for (const [why, note] of [["name", "the name note"], ["push", "the push note"]]) {
    const r = await turn(true, { phone: false, why });
    assert.strictEqual(r.s.noPhoneWhy, why);
    assert.deepStrictEqual(r.said, ["no reach line"], why);
    assert.deepStrictEqual(r.p.row.html, [["afterend", `<div class="shellnote nophone">${note}</div>`]]);
  }
});

test("no phone signed in, a reason this card does not know, or none given: the sign-in note", async () => {
  for (const why of ["none", "constructor", undefined]) {
    const r = await turn(true, { phone: false, why });
    assert.strictEqual(r.s.noPhoneWhy, null);
    assert.deepStrictEqual(r.said, ["no phone line"], String(why));
    assert.deepStrictEqual(r.p.row.html, [["afterend", '<div class="shellnote nophone">the note</div>']]);
  }
});

test("a note already there is rewritten when the reason changes, and a phone found forgets the reason", async () => {
  const r = await turn(true, { phone: false, why: "name" }, { noteThere: true });
  assert.deepStrictEqual(r.p.row.html, [], "not a second note");
  assert.strictEqual(r.p.note.textContent, "the name note");
  const found = await turn(true, { phone: true, why: "name" }, { noteThere: true });
  assert.strictEqual(found.s.noPhoneWhy, null);
});

test("the sheet's own draw writes the note from the slide, and the copy is the pet's", () => {
  const src = require("./card-source");
  assert.match(src, /notifying && s\.noPhone \? `<div class="shellnote nophone">\$\{noPhoneNote\(s\.noPhoneWhy\)\}<\/div>`/);
  assert.match(src, /name: "another phone here has the same name\. rename yours in the Home Assistant app"/);
  assert.match(src, /push: "your phone can't get messages yet\. allow notifications in the Home Assistant app"/);
  assert.match(src, /notifyNoReach: "I can't reach your phone yet"/);
  assert.match(src, /notifyNoPhone: "I can't find your phone yet"/);
  assert.match(src, /const NO_PHONE_NOTE = "no phone found yet\. sign in to the Home Assistant app on it";/);
});
