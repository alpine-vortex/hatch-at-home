// A push, tab change or late reply must not undo a more recent choice.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = (name) => fs.readFileSync(path.join(__dirname, "../../src/card", name + ".js"), "utf8");

function fixture() {
  const document = new EventTarget();
  const store = new Map();
  const localStorage = {
    getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k),
  };
  const prefs = source("prefs");
  const context = {
    localStorage, document, HTMLElement: class {}, sharedScreen: () => false,
    clearTimeout, audioPark() {}, audioWake() {}, AWAY_NOTE_AFTER_MS: 60000,
    followTextKeep() {}, PASSING_CLASSES: new Set(), nameShows: () => true,
  };
  // The typed step's end reads these (UX second pass 2026-12-23, V6): its question on show, its send's deadline.
  const line = (part, name) => source(part).match(new RegExp(`\\nconst ${name} = [^\\n]*\\n`))[0];
  const { Card, stash, read, epoch } = vm.runInNewContext(`
    ${prefs.slice(prefs.indexOf("const ANSWERS_KEY"), prefs.indexOf("let lastChirp"))}
    ${line("ui-copy", "askTextOn")}${line("ui-copy", "SEND_LATE")}${line("lines", "CALL_DEADLINE_MS")}
    ${source("card-base")}
    class HatchPetCardTick extends HatchPetCardBase {}
    ${source("card-looks")}
    class HatchPetCardStatus extends HatchPetCardLooks { _statusCueWatch() {} }
    ${source("card-sheets")}
    ${source("card-journal")}
    ({ Card: HatchPetCardJournal, stash: saveStashedAnswers, read: stashedAnswers, epoch: answerEpoch })
  `, context);
  const card = new Card();
  card._hass = { user: { id: "one" } };
  return { card, document, stash, read, epoch };
}

test("a hidden tab immediately removes the draft and finishes once without text", () => {
  const { card, document } = fixture();
  const sent = [];
  let removed = 0;
  const slide = { textStep: { entity: "e", box: { remove() { removed++; } } } };
  Object.assign(card, {
    _slides: [slide], _index: 0, _stop() {}, _later() {}, _memoryPageClose() {}, _stopTyping() {}, _dirPause() {}, _dirView() {},
    _sendFollow: async (...args) => { sent.push(args[4]); },
  });
  document.addEventListener("visibilitychange", card._onHidden);
  for (const hidden of [true, true, false]) {
    document.hidden = hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  }
  assert.deepEqual(sent, [null]);
  assert.equal(slide.textStep, null);
  assert.equal(removed, 1);
});

test("resend preserves a replacement and addition from another tab", async () => {
  const { card, stash, read } = fixture();
  const old = { question: "fav_season", at: Date.now(), id: "old" };
  stash("one", [old]);
  let finish;
  card._hass.callWS = () => new Promise((resolve) => { finish = resolve; });
  const pending = card._resendAnswers();
  const next = [{ ...old, id: "replacement" }, { ...old, question: "fav_weather", id: "new" }];
  stash("one", [old, ...next]);
  finish();
  await pending;
  assert.equal(JSON.stringify(read("one")), JSON.stringify(next));
});

test("forget or changing users cancels all later resends and writeback", async () => {
  for (const forget of [true, false]) {
    const { card, stash, read, epoch } = fixture();
    const items = ["1", "2"].map((id) => ({ id, at: Date.now() }));
    stash("one", items);
    let sent = 0;
    card._hass.callWS = async () => {
      sent++;
      if (forget) { epoch("one", true); stash("one", []); }
      else card._hass.user.id = "two";
    };
    await card._resendAnswers();
    assert.equal(sent, 1);
    assert.equal(read("one").length, forget ? 0 : 2);
  }
});

test("naming keeps the input, selection and error through a push", () => {
  const { card } = fixture();
  const input = { value: "Draft", selectionStart: 2, selectionEnd: 4 };
  const s = { nameSession: { input }, status: { contains: (el) => el === input }, statusHtml: null };
  card._state = () => ({ state: "baby" });
  card._setStatus = () => assert.fail("live form replaced");
  card._renderNameSheet(s);
  assert.equal(s.nameSession.input, input);
  assert.equal(input.selectionStart, 2);
});

test("rename success, failure and not_ready from a prior opening are ignored", async () => {
  for (const code of [null, "failed", "not_ready"]) {
    const { card } = fixture();
    const input = { value: "First", classList: { add() {} } };
    const s = { nameSheet: true, nameGen: 2, nameSession: { input }, status: { querySelector: () => input } };
    card._hass.callWS = async () => {
      s.nameSession = {};
      if (code) throw { code };
      return { name: "First" };
    };
    await card._nameSave(s);
    assert.equal(s.nameSheet, true);
    assert.equal(s.nameRetry, undefined);
  }
});

test("focus follows row identity through reorder and moves to a neighbour on deletion", () => {
  const { card } = fixture();
  const row = (focus) => ({ dataset: { focus }, className: "bell mforget", focus() { card.shadowRoot.activeElement = this; } });
  let rows = ["a", "b", "c"].map(row);
  card.shadowRoot = { activeElement: rows[1] };
  const s = { status: { contains: (el) => rows.includes(el), querySelectorAll: () => rows,
    set innerHTML(html) { rows = [...html].map(row); } } };
  card._setStatus(s, "acb");
  assert.equal(card.shadowRoot.activeElement, rows[2]);
  card._setStatus(s, "ac");
  assert.equal(card.shadowRoot.activeElement, rows[1]);
});
