// Tomorrow's game (F6): the acknowledgement is lifted onto the first page of the paged picker and the
// server's follow-up is marked said only once the button is on the screen. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
const GAMES = [{ key: "left_right", label: "L" }, { key: "dig", label: "D" }];
const ctx = { REFUSALS: {}, GAMES, PICK_SHORT: "pick a game!", calm: () => true, sharedScreen: () => ctx.shared,
  shared: false,
  getComputedStyle: (el) => ({ display: "block", visibility: "visible", opacity: "1", overflow: el.clips ? "hidden" : "visible", ...el.css }),
  document: { hidden: false, createElement: () => makeEl() } };
vm.runInNewContext(`class HatchPetCardCare {}\n${read("src/card/card-games.js")}\nthis.Games = HatchPetCardGames;`, ctx);

// rect: left, top, right, bottom in px (a 284 px card by default: the compact width).
function makeEl(extra = {}) {
  const attrs = {};
  return { attrs, dataset: {}, isConnected: true, setAttribute: (k, v) => { attrs[k] = String(v); },
    focus() { this.focused = true; }, removeAttribute(k) { delete this.attrs[k]; }, rect: { left: 10, top: 10, right: 100, bottom: 54 },
    getBoundingClientRect() { const r = this.rect; return { ...r, width: r.right - r.left, height: r.bottom - r.top }; }, ...extra };
}

function picker({ user = "u1", day = new Date().toDateString(), rect } = {}) {
  const species = makeEl(), dig = makeEl(rect ? { rect } : {}), lr = makeEl();
  const order = [lr, dig, species];
  const list = { children: order, querySelector(sel) {
    if (sel === "[data-species-game]") return species;
    const key = /data-game="(\w+)"/.exec(sel)?.[1];
    return key === "dig" ? dig : key === "left_right" ? lr : null;
  }, prepend(b) { order.splice(order.indexOf(b), 1); order.unshift(b); } };
  species.after = (b) => { order.splice(order.indexOf(b), 1); order.splice(order.indexOf(species) + 1, 0, b); };
  for (const b of [lr, dig, species]) b.parentElement = list;
  const screen = makeEl({ clips: true, rect: { left: 0, top: 0, right: 284, bottom: 213 } });
  const box = makeEl({ hidden: false, clips: true, parentElement: screen, rect: { left: 0, top: 0, right: 284, bottom: 213 }, querySelector: (sel) => (sel === ".gpick" ? list : list.querySelector(sel.replace(".gpick ", ""))) });
  list.parentElement = box;
  const calls = [], later = [];
  const card = new ctx.Games();
  card._hass = { user: { id: user }, callWS: async (m) => { calls.push(m); return {}; } };
  card.isConnected = true;
  card._questionOn = () => false;
  card._gameLater = (s, g, ms, fn) => later.push({ ms, run: () => { if (s.game === g) fn(); } });
  const s = { screen, gameBox: box, game: { picking: true }, ids: { "sensor.life_stage": "sensor.pip_life_stage" },
    house: { gameplay: { pet_ref: "ref1" } },
    followGame: { key: "dig", day, user: "u1", entity: "sensor.pip_life_stage", ref: "ref1", line: "hi", said: false } };
  return { card, s, calls, later, order, species, dig, lr };
}
const flush = () => new Promise((r) => setImmediate(r));

test("the picked game sits after the first-page button, marked, and nothing is marked said before it shows", () => {
  const t = picker();
  t.card._pickerAcknowledge(t.s);
  assert.strictEqual(t.order.indexOf(t.dig), t.order.indexOf(t.species) + 1);
  assert.strictEqual("followed" in t.dig.dataset, true);
  assert.match(t.dig.attrs["aria-description"], /picked this yesterday/);
  assert.strictEqual(t.calls.length, 0, "no call yet");
  assert.strictEqual(t.s.followGame.said, false);
});

test("seen on screen: one call without hold, then the pick is retired for the day", async () => {
  const t = picker();
  t.card._pickerAcknowledge(t.s);
  t.later.shift().run();
  await flush();
  assert.strictEqual(JSON.stringify(t.calls), JSON.stringify([{ type: "virtual_pet/follow", entity_id: "sensor.pip_life_stage", at: "picker" }]));
  assert.strictEqual(t.s.followGame.acked, true);
  assert.strictEqual(t.s.followGame.said, true);
  // the next opening the same day: no new mark, no new call
  const dig2 = t.dig;
  delete dig2.dataset.followed;
  t.card._pickerAcknowledge(t.s);
  assert.strictEqual("followed" in dig2.dataset, false);
  assert.strictEqual(t.later.length, 0);
});

test("a picker closed before the check keeps the follow-up for the next time", async () => {
  const t = picker();
  t.card._pickerAcknowledge(t.s);
  t.s.game = null; // closed (or another game started)
  t.later.shift().run();
  await flush();
  assert.strictEqual(t.calls.length, 0);
  assert.strictEqual(t.s.followGame.acked, undefined);
  // reopened: the same card, the same follow-up, asked again
  t.s.game = { picking: true };
  t.card._pickerAcknowledge(t.s);
  t.later.shift().run();
  await flush();
  assert.strictEqual(t.calls.length, 1);
});

test("a hidden tab, or a button outside the clip, waits, tries three more times, then leaves it", async () => {
  // a long label wrapped out of the picker's box on a compact card
  const t = picker({ rect: { left: 10, top: 190, right: 100, bottom: 240 } });
  t.card._pickerAcknowledge(t.s);
  for (let i = 0; i < 4; i += 1) t.later.shift().run();
  await flush();
  assert.strictEqual(t.later.length, 0, "gives up");
  assert.strictEqual(t.calls.length, 0);
  const wide = picker({ rect: { left: 200, top: 10, right: 330, bottom: 54 } }); // sticks out the side
  wide.card._pickerAcknowledge(wide.s);
  wide.later.shift().run();
  assert.strictEqual(wide.calls.length, 0);
  const none = picker({ rect: { left: 10, top: 10, right: 10, bottom: 10 } }); // no box
  none.card._pickerAcknowledge(none.s);
  none.later.shift().run();
  assert.strictEqual(none.calls.length, 0);
  const h = picker();
  ctx.document.hidden = true;
  h.card._pickerAcknowledge(h.s);
  h.later.shift().run();
  ctx.document.hidden = false;
  h.later.shift().run(); // back on the tab: seen now
  await flush();
  assert.strictEqual(h.calls.length, 1);
});

test("a long label that fits the box is acknowledged; one that wraps past the scrollport is not", async () => {
  const fits = picker({ rect: { left: 10, top: 120, right: 140, bottom: 205 } }); // three wrapped rows
  fits.card._pickerAcknowledge(fits.s);
  fits.later.shift().run();
  await flush();
  assert.strictEqual(fits.calls.length, 1);
  const spills = picker({ rect: { left: 10, top: 120, right: 140, bottom: 260 } });
  spills.card._pickerAcknowledge(spills.s);
  spills.later.shift().run();
  assert.strictEqual(spills.calls.length, 0);
  const css = picker();
  css.dig.css = { display: "none" };
  css.card._pickerAcknowledge(css.s);
  css.later.shift().run();
  assert.strictEqual(css.calls.length, 0, "display none (the games page of a different mode)");
});

test("a failed call is retried at the next opening of the same card, not suppressed", async () => {
  const t = picker();
  let fail = true;
  t.card._hass.callWS = async (m) => { t.calls.push(m); if (fail) throw new Error("offline"); return {}; };
  t.card._pickerAcknowledge(t.s);
  t.later.shift().run();
  await flush();
  assert.strictEqual(t.s.followGame.acked, undefined, "not retired by a failed call");
  assert.strictEqual(t.s.followGame.acking, false);
  fail = false;
  t.s.game = { picking: true }; // the picker opens again
  t.card._pickerAcknowledge(t.s);
  t.later.shift().run();
  await flush();
  assert.strictEqual(t.calls.length, 2);
  assert.strictEqual(t.s.followGame.acked, true);
  t.card._pickerAcknowledge(t.s);
  assert.strictEqual(t.later.length, 0, "retired: no third call");
});

test("another person's pick, an old day, or a shared screen shows and marks nothing", async () => {
  const other = picker({ user: "u2" });
  other.card._pickerAcknowledge(other.s);
  assert.strictEqual("followed" in other.dig.dataset, false);
  const old = picker({ day: "Mon Jan 01 2001" });
  old.card._pickerAcknowledge(old.s);
  assert.strictEqual("followed" in old.dig.dataset, false);
  const shared = picker();
  shared.card._pickerAcknowledge(shared.s);
  ctx.shared = true;
  shared.later.shift().run();
  await flush();
  ctx.shared = false;
  assert.strictEqual(shared.calls.length, 0);
});

test("a pending question holds the check", () => {
  const q = picker();
  q.card._questionOn = () => true;
  q.card._pickerAcknowledge(q.s);
  q.later.shift().run();
  assert.strictEqual(q.later.length, 1, "retries instead of marking");
  assert.strictEqual(q.calls.length, 0);
});

test("a switch of person, pet, incarnation or sharing clears the marker and the saved pick", () => {
  const t = picker();
  t.card._pickerAcknowledge(t.s);
  assert.strictEqual("followed" in t.dig.dataset, true);
  t.s.gameBox.querySelectorAll = () => [t.dig];
  t.s.house.gameplay.pet_ref = "ref2"; // a new egg
  t.card._pickerFollowClear(t.s);
  assert.strictEqual("followed" in t.dig.dataset, false);
  assert.strictEqual(t.s.followGame, null);
  for (const change of [(x) => { ctx.shared = true; }, (x) => { x.card._hass.user.id = "u2"; },
    (x) => { x.s.ids["sensor.life_stage"] = "sensor.other_life_stage"; }]) {
    const u = picker();
    u.card._pickerAcknowledge(u.s);
    u.s.gameBox.querySelectorAll = () => [u.dig];
    change(u);
    u.card._pickerFollowClear(u.s);
    ctx.shared = false;
    assert.strictEqual("followed" in u.dig.dataset, false);
    assert.strictEqual(u.s.followGame, null);
  }
});

test("a held reply that comes back after a switch is not tagged with the new viewer", async () => {
  const t = picker();
  t.s.followGame = null;
  t.s.game = { picking: true };
  t.s.ids.device = "d";
  t.s.gameBox.querySelector = (sel) => (sel === ".gpick" ? t.s.gameBox.list : null);
  let release;
  t.card._followFetch = () => new Promise((r) => { release = () => r({ kind: "game", beat: "day", choice: "dig" }); });
  const pending = t.card._pickerFollow(t.s);
  t.card._hass.user.id = "u2"; // someone else signs in before the reply
  release();
  await pending;
  assert.strictEqual(t.s.followGame, null);
  assert.strictEqual(t.calls.length, 0);
});

test("a shared screen never acknowledges a cached pick", async () => {
  const t = picker();
  t.card._pickerAcknowledge(t.s);
  ctx.shared = true;
  assert.strictEqual(t.card._followGame(t.s), null);
  t.later.shift().run();
  await flush();
  ctx.shared = false;
  assert.strictEqual(t.calls.length, 0);
});
