const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(__dirname + "/../../src/card/card-world-puzzles.js", "utf8");
const { Card, fresh, step } = vm.runInNewContext(source + `
  ({ Card: HatchPetCardWorldPuzzles, fresh: worldPuzzleRound, step: worldPuzzleStep })`,
  { HatchPetCardTasting: class {} });

test("star trail blocks row wrap, crossing and shortcuts, and undo restores the required star", () => {
  const round = fresh(true, 0);
  for (const move of [-1, 1, -1, 1]) step(round, move);
  assert.deepEqual([...round.path], [6, 7]);
  assert.match(round.note, /order/);
  for (const move of [-3, -3, 1]) step(round, move);
  assert.equal(round.next, 2);
  step(round, "undo");
  assert.equal(round.next, 1);
});

for (const [worldKey, solutions] of Object.entries({
  nightsky: [[-3,-3,1,1,3,3], [3,-1,-1,-3], [-3,-3,-1,-1,3,3], [3,1,1,-3]],
  terrarium: [[1,2], [0,1], [2], [0,2]],
})) test(worldKey + " has four solvable rounds and credits the original play day once per finish", () => {
  const card = new Card();
  const s = { worldKey, house: { gameplay: { activity_day: "day1" } }, buttons: {} };
  const earned = [];
  card._activityOpen = (_, activity) => {
    s.activity = { ...activity, panel: { classList: { add() {} } } };
    return true;
  };
  card._finishActivityMark = (_, id, round) => earned.push([id, round.day]);
  card._activityMarkLine = (_, line) => line;
  card._activityMarkControls = (_, id, round, again) => [again];
  card._activityUpdate = () => {};
  assert.ok(card._worldPuzzle(s));
  s.house.gameplay.activity_day = "day2";
  const stars = worldKey === "nightsky";
  for (const [index, solution] of solutions.entries()) {
    if (!stars) {
      s.activity.buttons()[3].act();
      assert.match(s.activity.text(), /cool/);
    }
    for (const action of solution) s.activity.buttons()[stars ? [-1,-3,3,1].indexOf(action) : action].act();
    if (!stars) s.activity.buttons()[3].act();
    assert.equal(earned.length, index + 1);
    assert.deepEqual(earned.at(-1), [stars ? "stars" : "shelter", index ? "day2" : "day1"]);
    assert.equal(s.activity.buttons()[0].cap, "Again");
    if (index === 1) assert.ok(card._worldPuzzle(s), "reopening after a finish moves to the next puzzle");
    else s.activity.buttons()[0].act();
  }
});
