// Each pet's own voice and tempo (two pets, two characters, slice 2): node --test tests/js
// _character reads the life_stage sensor's `character` (model.character_for), _voice puts its
// pitch and pace on its kind's voice, _idleScale its idle pace on its kind's cadence.
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  ${name}\\([^\\n]*\\{\\n[\\s\\S]*?\\n  \\}\\n`));

const ctx = { calm: () => false };
vm.runInNewContext([
  grab(/\nconst NATURE_VALUES = \{[\s\S]*?\n\};\n/),
  grab(/\nfunction nature\([\s\S]*?\n\}\n/),
  grab(/\nfunction paceOf\([\s\S]*?\n\}\n/),
  grab(/\nconst PACE_SCALE = [^\n]*\n/),
  `class Card {${["_character", "_voice", "_idleScale"].map(method).join("")}}`,
  "this.out = { Card, PACE_SCALE };",
].join("\n"), ctx);
const { Card } = ctx.out;

const voice = { sound: "tweet!", pitch: 880, pace: 30 };
function card(character, { stage = "adult", sp = { voice } } = {}) {
  const c = new Card();
  const s = { species: sp };
  c._state = (_s, id) => (id === "sensor.life_stage" ? { state: stage, attributes: { character } } : null);
  return { c, s };
}

test("no character (an older server, the bench) is the plain pet of its kind", () => {
  const { c, s } = card(undefined);
  assert.deepStrictEqual({ ...c._character(s) }, {
    voiceSemitones: 0, talkPace: 1, idlePace: 1, noticeSeconds: 0, quirk: null, style: "plain", shrug: 0,
    spot: 0, pastime: null, greeting: null,
  });
  assert.strictEqual(c._voice(s), voice); // its kind's own object, untouched
  assert.strictEqual(c._idleScale(s), 1);
});

test("out of range or the wrong type reads as plain, field by field", () => {
  const { c, s } = card({ voice_semitones: 9, talk_pace: "fast", idle_pace: 1.1, quirk: "<b>", style: 3 });
  const ch = c._character(s);
  assert.strictEqual(ch.voiceSemitones, 0);
  assert.strictEqual(ch.talkPace, 1);
  assert.strictEqual(ch.idlePace, 1.1);
  assert.strictEqual(ch.quirk, null);
  assert.strictEqual(ch.style, "plain");
});

test("its voice is its kind's at its own pitch and pace", () => {
  const { c, s } = card({ voice_semitones: 2, talk_pace: 1.1 });
  const v = c._voice(s);
  assert.strictEqual(v.sound, "tweet!");
  assert.ok(Math.abs(v.pitch - 880 * 2 ** (2 / 12)) < 1e-9);
  assert.ok(Math.abs(v.pace - 33) < 1e-9);
  assert.strictEqual(voice.pitch, 880, "the kind's voice is shared by every pet of it: never changed");
  assert.strictEqual(card({ voice_semitones: 2 }, { sp: {} }).c._voice({ species: {} }), undefined);
});

test("its idle moves come at its own pace, on top of its kind's", () => {
  const quick = { voice: { pace: 45 }, nature: undefined };
  assert.ok(Math.abs(card({ idle_pace: 1.25 }).c._idleScale({ species: { voice } }) - 1 / 1.25) < 1e-9);
  assert.ok(Math.abs(card({ idle_pace: 0.8 }, { stage: "baby" }).c._idleScale({ species: quick }) - 1.25) < 1e-9);
  assert.strictEqual(card({ idle_pace: 1.25 }, { stage: "egg" }).c._idleScale({ species: quick }), 1);
  ctx.calm = () => true;
  assert.strictEqual(card({ idle_pace: 1.25 }).c._idleScale({ species: quick }), 1, "calm: the cadence is as it was");
  ctx.calm = () => false;
});

test("_speak and the status page's sample both talk in its own voice", () => {
  assert.match(method("_speak"), /const voice = this\._voice\(s\);/);
  assert.match(src, /babble\(`\$\{s\.species\.voice\.sound\} hello there`, this\._voice\(s\)\)/);
});

test("card-check's pin (window.__hatchPlainCharacter) reads the plain pet whatever the sensor says", () => {
  const { c, s } = card({ voice_semitones: 2, talk_pace: 1.1, notice_seconds: 30, shrug: 0.2, style: "bubbly" });
  ctx.__hatchPlainCharacter = true;
  try {
    const ch = c._character(s);
    assert.deepStrictEqual([ch.voiceSemitones, ch.talkPace, ch.noticeSeconds, ch.shrug, ch.style], [0, 1, 0, 0, "plain"]);
  } finally {
    delete ctx.__hatchPlainCharacter;
  }
  assert.strictEqual(c._character(s).talkPace, 1.1);
});
