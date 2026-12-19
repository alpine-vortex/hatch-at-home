const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const source = require("./card-source");

const layout = source.slice(source.indexOf("class HatchPetCardLayout"), source.indexOf("class HatchPetCardSitter"));
const habitatSame = source.match(/function habitatSame\([^]*?\n\}/)[0];
const Card = vm.runInNewContext(`${habitatSame}\n${layout}\nHatchPetCardLayout`, { HatchPetCardBuild: class {} });

test("Status protects a dirty or unconfirmed furniture draft, then stops warning when it settles", () => {
  const card = new Card();
  const activity = { id: "furnish" };
  const draft = ["hideout", null];
  const edit = { activity, base: { slots: [null, null] }, draft, request: null };
  const s = { activity, habitatEdit: edit };
  assert.match(card._statusExitMessage(s), /discard your furniture changes/);
  edit.request = {};
  assert.match(card._statusExitMessage(s), /save is in progress/);
  edit.request = null;
  assert.equal(edit.draft, draft);
  edit.base.slots = [...draft];
  assert.equal(card._statusExitMessage(s), "");
  s.activity = { id: "furnish" };
  edit.request = {};
  assert.equal(card._statusExitMessage(s), "");
});

test("Status protects the current species result only while saving or able to retry", () => {
  const card = new Card();
  const s = { activity: { id: "species-play" }, together: { status: "playing" } };
  for (const status of ["playing", "saved", "conflict", "unsaved", "local"]) {
    s.together.status = status;
    assert.equal(card._statusExitMessage(s), "");
  }
  s.together.status = "saving";
  assert.match(card._statusExitMessage(s), /result is saving/);
  s.together.status = "retry";
  assert.match(card._statusExitMessage(s), /result you can still save/);
  s.activity = null;
  assert.equal(card._statusExitMessage(s), "");
});
