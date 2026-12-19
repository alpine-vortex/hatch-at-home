// Review fix 2026-12-19, slice B 1: a slide reused for another pet (a pet removed, the editor's reorder)
// keeps nothing of the last pet's own state. `_forget` resets each field to what a fresh slide has, so B's
// Hop row and board are its own (A's tidy hopSeen opened B's board solved and dropped B's parked moves), its
// evening beat and trick are its own, and no false "first" beat fires: stageSeen, wasAsleep and moodState go
// back to undefined (their readers treat undefined as "not seen yet": no grow-up flip, no settle, an excited
// pet settled at once). On the timer_trace.js sandbox. node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const { world } = require("./timer_trace");

const today = new Date().toDateString();

function lastPet(s) {
  s.hopSeen = { day: "2026-12-19", done: true, tidy: true };
  s.followEve = today;
  s.followRetry = Date.now() + 60000;
  s.trickSaid = today;
  s.followTrick = { move: "spin", day: today };
  s.stageSeen = "adult";
  s.wasAsleep = true;
  s.moodState = "excited";
  s.memoryAllowed = true;
}

const FIELDS = ["hopSeen", "followEve", "followRetry", "trickSaid", "followTrick", "stageSeen", "wasAsleep", "moodState",
  "memoryAllowed"];

test("a slide that changes pet forgets the last pet's own state, as a fresh slide has it", () => {
  const { card, slide: s } = world({ methods: ["_forget"], screen: true });
  lastPet(s);
  card._forget(s);
  for (const f of FIELDS) assert.strictEqual(s[f], undefined, f);
});

test("a deferred slide changing pet forgets it too", () => {
  const { card, slide: s } = world({ methods: ["_forget"], screen: true });
  lastPet(s);
  s.deferred = true;
  card._forget(s);
  for (const f of FIELDS) assert.strictEqual(s[f], undefined, f);
});
