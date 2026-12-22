const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = readFileSync(path.join(__dirname, "../../src/card/card-games.js"), "utf8");
const ctx = {};
vm.runInNewContext(`class HatchPetCardCare {}\n${source}\nthis.Card = HatchPetCardGames;`, ctx);

function pet() {
  const slide = {
    calling: true,
    ids: { "sensor.life_stage": "sensor.pip_life_stage" },
    house: { gameplay: { pet_ref: "a", comfort_call: 123 } },
    screen: { classList: { contains: () => false } },
  };
  const mood = { attributes: { reason_key: "call_happiness" } };
  const requests = [], replies = [], lines = [];
  const card = Object.assign(new ctx.Card(), {
    _slides: [slide], _index: 0,
    _state: () => mood,
    _hass: {
      callWS(request) {
        requests.push({ ...request });
        return new Promise((resolve, reject) => replies.push({ resolve, reject }));
      },
    },
    _tapped() {}, _clearAsk() {}, _rimCue() {},
    _owned: () => false,
    _write: (_slide, line) => lines.push(line),
  });
  return { card, slide, mood, requests, replies, lines };
}

test("Play answers the current request for company directly and coalesces a double tap", async () => {
  const { card, slide, requests, replies, lines } = pet();
  assert.equal(card._canComfortPlay(slide), true);
  const first = card._startGame(slide);
  card._startGame(slide);
  assert.equal(slide.game, undefined);
  assert.deepEqual(requests, [{
    type: "virtual_pet/comfort_call", entity_id: "sensor.pip_life_stage", pet_ref: "a", started: 123,
  }]);
  replies[0].resolve({ result: "ok" });
  await first;
  assert.deepEqual(lines, ["a moment together…", "thanks for staying ♥"]);
});

test("the direct path requires the genuine mood and the server call reference", () => {
  const { card, slide, mood } = pet();
  mood.attributes.reason_key = "call_fake";
  assert.equal(card._canComfortPlay(slide), false);
  mood.attributes.reason_key = "call_happiness";
  slide.house.gameplay.comfort_call = null;
  assert.equal(card._canComfortPlay(slide), false);
});

test("a delayed response cannot speak for the next pet or block its own call", async () => {
  const { card, slide, requests, replies, lines } = pet();
  const first = card._comfortPlay(slide, slide.house.gameplay);
  slide.house.gameplay = { pet_ref: "b", comfort_call: 321 };
  const next = card._comfortPlay(slide, slide.house.gameplay);
  replies[0].resolve({ result: "ok" });
  await first;
  assert.equal(lines.filter(line => line.startsWith("thanks")).length, 0);
  assert.equal(requests.length, 2);
  replies[1].reject(Error("lost connection"));
  await next;
  assert.equal(lines.at(-1), "hmm, that didn't work. tap Play again");
  assert.equal(slide.comfortPending, null);
});
