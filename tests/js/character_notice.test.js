// Each pet's own reaction to the house (two pets, two characters, slice 3): node --test tests/js
// _liveMoment: a house moment heard live reaches a pet after its own noticeSeconds, and a quiet
// one it lets pass its shrug's share of the time (a hash, no draw). Everything else, the catch-up
// and card-check's direct _moment calls, is as before.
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

const ctx = { document: { hidden: false } };
vm.runInNewContext([
  grab(/\nconst turnHash = [\s\S]*?\n\};\n/),
  grab(/\nconst SHRUG_MOMENTS = [^\n]*\n/),
  grab(/\nconst NOTICE_MOMENTS = [^\n]*\n/),
  ...["FLAVOUR", "BEAT", "KEPT"].map((name) => grab(new RegExp(`\\nconst ${name} = [^\\n]*\\n`))),
  grab(/\nconst MOMENT_CLASS = \{[\s\S]*?\n\};\n/),
  `class Card {${["_character", "_liveMoment"].map(method).join("")}}`,
  "this.out = { Card, SHRUG_MOMENTS, NOTICE_MOMENTS, turnHash };",
].join("\n"), ctx);
const { Card, SHRUG_MOMENTS, NOTICE_MOMENTS, turnHash } = ctx.out;

function card(character, device = "dev1") {
  const c = new Card();
  c.isConnected = true; // on show: tests/js/card_return.test.js has the card nobody can see
  const s = { ids: { device } };
  const said = [];
  const timers = [];
  c._state = (_s, id) => (id === "sensor.life_stage" ? { state: "adult", attributes: { character } } : null);
  c._moment = (_s, m, capture) => said.push({ m, capture });
  c._later = (scope, ms, fn) => timers.push({ scope, ms, fn });
  return { c, s, said, timers };
}
const at = (i) => new Date(Date.UTC(2026, 11, 14, 18, 0, i)).toISOString();

test("the plain pet (an older server, the bench) says every moment at once", () => {
  const { c, s, said, timers } = card(undefined);
  for (const type of [...NOTICE_MOMENTS, "hatched", "news"]) c._liveMoment(s, { type, at: at(1) });
  assert.strictEqual(said.length, NOTICE_MOMENTS.size + 2);
  assert.strictEqual(timers.length, 0);
});

test("a house moment waits its noticeSeconds, on the slide's own ledger", () => {
  const { c, s, said, timers } = card({ notice_seconds: 25 });
  const m = { type: "sunset", at: at(1) };
  c._liveMoment(s, m);
  assert.strictEqual(said.length, 0);
  assert.deepStrictEqual(timers.map((t) => [t.scope, t.ms]), [[s, 25000]]);
  timers[0].fn();
  assert.deepStrictEqual(said, [{ m, capture: undefined }]);
});

test("a pet asleep by the time it notices lets the moment go (the tuck came with \"bedtime soon\")", () => {
  const { c, s, said, timers } = card({ notice_seconds: 20 });
  c._liveMoment(s, { type: "tv_off_late", at: at(3) });
  c._liveMoment(s, { type: "sunset", at: at(3) });
  s.asleep = true;
  timers[0].fn();
  assert.strictEqual(said.length, 0);
  s.asleep = false;
  timers[1].fn();
  assert.deepStrictEqual(said.map((x) => x.m.type), ["sunset"]);
});

test("the rest are said at once, the doorbell and the news too", () => {
  const { c, s, said, timers } = card({ notice_seconds: 25, shrug: 0.5 });
  for (const type of ["doorbell_live", "news", "house_answered", "good_morning", "became_sick", "forecast"]) {
    c._liveMoment(s, { type, at: at(2) });
  }
  assert.strictEqual(said.length, 6);
  assert.strictEqual(timers.length, 0);
});

test("a quiet moment is let pass about its shrug's share of the time; a cue never is", () => {
  const { c, s, said, timers } = card({ shrug: 0.25 });
  const n = 4000;
  for (let i = 0; i < n; i++) c._liveMoment(s, { type: "watching", title: "Bluey", at: at(i) });
  const share = 1 - said.length / n;
  assert.ok(share > 0.2 && share < 0.3, String(share));
  assert.strictEqual(timers.length, 0);
  const cues = card({ shrug: 0.5 });
  for (let i = 0; i < 200; i++) {
    for (const type of ["robot_out", "robot_home", "appliance_done"]) cues.c._liveMoment(cues.s, { type, at: at(i) });
  }
  assert.strictEqual(cues.said.length, 600, "robot and appliance moments carry a rim cue: never let pass");
});

test("the same moment is let pass the same way every time, and two pets apart", () => {
  const m = { type: "sunset", at: at(7) };
  const pass = (device) => {
    const { c, s, said } = card({ shrug: 0.5 }, device);
    c._liveMoment(s, m);
    return said.length === 0;
  };
  assert.strictEqual(pass("dev1"), pass("dev1"));
  const devices = Array.from({ length: 200 }, (_, i) => `dev${i}`).map(pass);
  assert.ok(devices.includes(true) && devices.includes(false), "not every pet lets the same sunset pass");
  assert.ok(turnHash("x") >= 0 && turnHash("x") < 2 ** 32);
});

test("every live dispatch goes through _liveMoment; the catch-up does not", () => {
  assert.match(method("_channelMoment"), /else this\._liveMoment\(s, m\);/);
  assert.match(src, /batch\.forEach\(\(m\) => this\._liveMoment\(s, m\)\);/);
  assert.match(src, /held\.forEach\(\(m\) => this\._liveMoment\(x, m\)\)/);
  assert.match(src, /this\._moment\(s, m, said\);/); // the catch-up captures words only
  for (const type of SHRUG_MOMENTS) assert.ok(NOTICE_MOMENTS.has(type));
});
