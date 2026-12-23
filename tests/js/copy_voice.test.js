// The wording rules in AGENTS.md ("Voice and wording") that a machine can check, over every string in
// src/card/ (comments aside): the pet says "I", British spelling with "cozy", no "companion", straight
// apostrophes; and no line all species share names a body part some of them lack.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "../../src/card");
const PARTS = fs.readdirSync(DIR).filter((f) => f.endsWith(".js"));
// A line with its trailing or whole-line comment cut (a "//" inside a string follows a ":").
const code = (line) => line.replace(/(^|[^:"'`])\/\/.*$/, "$1");
const RULES = [
  [/\bi'(?:m|ll|ve|d)\b/, 'the pet says "I"'],
  [/["`*!?.♥♪] ?i (?:am|was|will|can|can't|won't|feel|love|like|saved|made|got|dreamed|hope|learned|need|slept)\b/, 'the pet says "I"'],
  [/\bcos(?:y|ier|iest)\b/i, '"cozy"'],
  [/\b(?:neighbor|colors? back|, favorite")/, "British spelling"],
  [/["`][^"`]*\byour companion\b/, '"your pet"'],
  [/’/, "a straight apostrophe"],
];

test("every card part keeps the wording rules", () => {
  const wrong = [];
  for (const file of PARTS) {
    fs.readFileSync(path.join(DIR, file), "utf8").split("\n").forEach((line, i) => {
      for (const [bad, want] of RULES) if (bad.test(code(line))) wrong.push(`${file}:${i + 1}: want ${want}: ${line.trim()}`);
    });
  }
  assert.deepStrictEqual(wrong, []);
});

test("a line every species shares names no body part some of them lack", () => {
  const BODY = /\b(?:paws?|toes?|feet|ears?|fluff|lips|whiskers?|fur|wings?|feathers?)\b/;
  const PLAYER = "put your feet up"; // said to the person, not of the pet
  const persona = fs.readFileSync(path.join(DIR, "lines.js"), "utf8").split("\nconst PERSONA = ")[1];
  const fresh = fs.readFileSync(path.join(DIR, "lines-fresh.js"), "utf8");
  const shared = fresh.split("\nconst VISIT_FRIENDS = ")[0] + fresh.split("\nconst QUIRK_LINES = ")[1];
  for (const line of `${persona}\n${shared}`.split("\n")) {
    for (const [text] of code(line).matchAll(/"[^"]*"|`[^`]*`/g)) {
      if (!text.includes(PLAYER) && !/feet up, darling/.test(text)) assert.doesNotMatch(text, BODY, text);
    }
  }
});

// AGENTS.md, "One wording per message": "hmm, that didn't work. try again soon" is the line for a call that
// failed and can be tried again. The bare "hmm, that didn't work" gave no next step (UX audit 2026-12-23, U18).
// The two board tables keep it until their own lines land (the plan's slice 4, U11 and U21).
test("a failure that can be tried again says the stock line, whole", () => {
  const BARE = /["`]hmm, that didn't work["`]/;
  const WAITING = { "card-board.js": 1, "card-crate.js": 1 };
  const wrong = [];
  const left = {};
  for (const file of PARTS) {
    fs.readFileSync(path.join(DIR, file), "utf8").split("\n").forEach((line, i) => {
      if (!BARE.test(code(line))) return;
      if (WAITING[file]) left[file] = (left[file] || 0) + 1;
      else wrong.push(`${file}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepStrictEqual(wrong, []);
  assert.deepStrictEqual(left, WAITING, "an entry no longer needed goes");
});
