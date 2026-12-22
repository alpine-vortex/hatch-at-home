// A close can race a tap, a server reply, or an immediate reopen.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const source = (name) => fs.readFileSync(path.join(__dirname, "../../src/card", name + ".js"), "utf8");
const Card = vm.runInNewContext(`
  class HatchPetCardCare {}
  ${source("card-games")}
  class HatchPetCardWorldPuzzles extends HatchPetCardGames {}
  ${source("card-together")}
  ${source("card-cozy-room")}
  ${source("card-flair")}
  HatchPetCard
`, {
  SERVER_GAMES: new Set(["left_right", "higher_lower", "dig"]),
  GAME_COPY: { parked: "parked", dugThere: "caught up" }, digShared: () => ({}),
  LUCKY_LINE: "lucky",
});

function fixture() {
  const card = new Card();
  const slide = { ids: { "sensor.mood": "sensor.mood" }, game: { kind: "dig", basket: 1 } };
  const lines = [], requests = [];
  card._write = (_, text) => lines.push(text);
  card._endGame = (s, text) => { s.game = null; if (text) lines.push(text); };
  card._hass = { callService: (_, __, data) => {
    const wait = Promise.withResolvers();
    requests.push({ data, ...wait });
    return wait.promise;
  }};
  return { card, slide, lines, requests };
}

test("missing mood never strands a game in thinking", async () => {
  for (const game of ["dig", "left_right", "higher_lower"]) {
    const { card, slide, lines, requests } = fixture();
    slide.ids = {};
    await card._playCall(slide, { game });
    assert.equal(slide.game, null);
    assert.match(lines[0], /not ready yet/);
    assert.equal(requests.length, 0);
  }
});

test("quick quit waits for the scored move and the server's parking receipt", async () => {
  const { card, slide, lines, requests } = fixture();
  slide.game.receipt = { session: "a", revision: 2 };
  const move = card._playCall(slide, { game: "dig", guess: "dig" });
  const quit = card._quitGame(slide, card._quitLine(slide));
  assert.equal(requests[0].data.revision, 2);
  requests[0].resolve({ response: { result: "ok", session: "a", revision: 3 } });
  await move;
  assert.equal(requests[1].data.revision, 3);
  assert.equal(requests[1].data.end, true);
  assert.ok(!lines.includes("parked"));
  requests[1].resolve({ response: { result: "ok", ended: true, parked: true } });
  await quit;
  assert.equal(lines.at(-1), "parked");
});

test("an offline close, finished dig and obsolete reply never promise a save", async () => {
  for (const scenario of ["offline", "finished", "reopened"]) {
    const { card, slide, lines, requests } = fixture();
    slide.game.receipt = { session: "a", revision: 1 };
    slide.game.finished = scenario === "finished";
    const quit = card._quitGame(slide, card._quitLine(slide));
    if (scenario === "offline") requests[0].reject(new Error("offline"));
    if (scenario === "finished") assert.equal(requests.length, 0);
    if (scenario === "reopened") {
      slide.game = { kind: "dig" };
      requests[0].resolve({ response: { result: "ok", ended: true, parked: true } });
    }
    await quit;
    if (scenario === "offline") assert.match(lines.at(-1), /open the game to check/);
    assert.ok(!lines.includes("parked"));
  }
});

test("a lucky opening can't overwrite the first guess", () => {
  const { card, slide, lines } = fixture();
  card._lucky = () => 4;
  card._sparkle = () => {};
  let later;
  card._gameLater = (_, __, ___, fn) => { later = fn; };
  card._luckyNumber(slide, slide.game, 4);
  slide.game.tap = 1;
  card._write(slide, "yes!");
  later();
  assert.equal(lines.at(-1), "yes!");
});
