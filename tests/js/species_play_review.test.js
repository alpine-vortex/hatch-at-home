const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const cardSource = require("./card-source");
const method = (source, name) => source.match(new RegExp(`\\n  ${name}\\([^\\n]*\\) \\{[\\s\\S]*?\\n  \\}\\n`))[0];
const konst = (source, name) => source.match(new RegExp(`\\nconst ${name} = [^\\n]*;[^\\n]*\\n`))[0];

test("_freeBody can ignore only the status page when joining from it", () => {
  const tick = cardSource;
  const ctx = { Date, IDLE_MOODS: new Set(["content"]), card: null };
  vm.runInNewContext(`${konst(tick, "IDLE_MOODS")}class Card {${method(tick, "_freeBody")}}this.check = Card.prototype._freeBody;`, ctx);
  const s = {
    species: {}, asleep: false, calling: false, scene: false, linking: false, power: false, visitor: false,
    moodState: "content", screen: { classList: { contains: name => name === "show-status" } },
    poseUntil: 0, propUntil: 0, flairUntil: 0, movingUntil: 0,
  };
  const card = { _owned: () => false };
  assert.equal(ctx.check.call(card, s), false, "Status still blocks ordinary body actions");
  assert.equal(ctx.check.call(card, s, { status: false }), true, "the status page alone is exempt");
  s.movingUntil = Date.now() + 1000;
  assert.equal(ctx.check.call(card, s, { status: false }), false, "a moving body remains busy");
});

function joinHarness({ busy }) {
  const source = read("src/card/together-controller.js");
  const join = source.match(/    function join\(picker = false\) \{[\s\S]*?\n    \}\n    function move\(/)[0].replace(/\n    function move\($/, "");
  let status = true;
  const log = [];
  const s = { screen: { classList: { contains: name => name === "show-status" && status } } };
  const card = {
    _freeBody: (_s, options) => { log.push(["free", options]); return !busy; },
    _toggleStatus: () => { log.push(["close"]); status = false; },
    _activityOpen: () => { log.push(["open"]); return true; },
    _habitatSync: () => {},
  };
  const ctx = {
    ready: () => true, s, card, message: () => {}, clear: () => {}, begin: () => {}, state: { layout: 0 },
    start: () => {}, title: "Test", line: () => "", buttons: () => [], board: () => {}, options: {},
    session: null, rest: () => {},
  };
  vm.runInNewContext(`${join}this.join = join;`, ctx);
  return { join: ctx.join, log, isStatusOpen: () => status };
}

test("join leaves Status open when the body is busy", () => {
  const h = joinHarness({ busy: true });
  h.join();
  assert.equal(h.isStatusOpen(), true);
  assert.equal(h.log.length, 1);
  assert.equal(h.log[0][0], "free");
  assert.equal(h.log[0][1].status, false);
});

test("join closes Status and opens the round when the body is free", () => {
  const h = joinHarness({ busy: false });
  h.join();
  assert.equal(h.isStatusOpen(), false);
  assert.deepEqual(h.log.map(row => row[0]), ["free", "close", "open"]);
});

test("the Status round entry is disabled whenever the body cannot start a round; Body pat is not", () => {
  const source = read("src/card/card-together.js");
  const ctx = { WoodlandRules: { titles: { bird: "Woodland Play" } } };
  vm.runInNewContext(`class Card {${method(source, "_togetherLinks")}${method(source, "_togetherWait")}}this.Card = Card;`, ctx);
  const slide = {};
  const play = { id: "bird", ready: () => true, available: () => true };
  const card = Object.assign(new ctx.Card(), {
    _togetherFor: () => play,
    _freeBody: (_s, options) => options.status === false && !slide.busy,
  });
  slide.busy = true;
  const busy = card._togetherLinks(slide, value => value);
  assert.match(busy, /data-focus="species-play" aria-disabled="true"/);
  assert.match(busy, /data-focus="body-pat">Body pat/);
  slide.moodState = "hungry";
  assert.equal(card._togetherWait(slide, play), "Can you feed me first?");
  slide.moodState = "dirty";
  assert.equal(card._togetherWait(slide, play), "Can you clean up first?");
  slide.busy = false;
  assert.match(card._togetherLinks(slide, value => value), /together-entry[^>]*>Woodland Play/);
});

test("the sleeping play pose stays under the Status page", () => {
  // The page has no z-index; the play layer (1) and the lights pose's drape (2) would draw over it.
  const css = cardSource.split("\nconst TOGETHER_STYLE = ")[1].split("\n`;")[0];
  assert.match(css, /\.screen\.show-status > \.together-layer \{ visibility:hidden; \}/);
  assert.match(css, /\.screen:not\(\.show-status\):has\(\.together-layer \[data-pose="lights"\]\) > \.drape \{\s*z-index:2;/);
  assert.match(css, /\.screen > \.status\.wipe-up \{ z-index:3; \}/);
});
