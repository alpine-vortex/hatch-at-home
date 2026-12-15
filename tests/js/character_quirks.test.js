// Baby quirks and speech style (two pets, two characters, slice 5): node --test tests/js
// _quirk / _quirkAdds: a baby's or child's quirk adds copies of existing idle moves (QUIRK_ADDS)
// and its own lines (QUIRK_LINES); _styled: its way of talking, on a line's edges only.
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");

const src = require("./card-source");
const { COPY_TABLES, FILL } = require("../../scripts/copy-scan.js");
const grab = (re) => {
  const m = src.match(re);
  assert.ok(m, `not in the card: ${re}`);
  return m[0];
};
const method = (name) => grab(new RegExp(`\\n  ${name}\\([^\\n]*\\{\\n[\\s\\S]*?\\n  \\}\\n`));

const ctx = {};
vm.runInNewContext([
  grab(/\nconst IDLE_BODY_MOVES = [^\n]*\n/),
  grab(/\nconst QUIRK_ADDS = \{[\s\S]*?\n\};\n/),
  grab(/\nconst QUIRK_NAMES = [^\n]*\n/),
  grab(/\nconst STRETCH_WORDS = \{[\s\S]*?\n\};\n/),
  grab(/\nconst QUIRK_LINES = \{[\s\S]*?\n\};\n/),
  `class Card {${["_character", "_quirk", "_quirkAdds", "_styled"].map(method).join("")}}`,
  "this.out = { Card, IDLE_BODY_MOVES, QUIRK_ADDS, QUIRK_NAMES, QUIRK_LINES, STRETCH_WORDS };",
].join("\n"), ctx);
const { Card, IDLE_BODY_MOVES, QUIRK_ADDS, QUIRK_NAMES, QUIRK_LINES, STRETCH_WORDS } = ctx.out;
const QUIRKS = ["sleepyhead", "chatterbox", "fidget", "showoff"]; // model.QUIRKS
const STYLES = ["plain", "bubbly", "soft", "stretchy"]; // model.SPEECH_STYLES

function card(character, stage = "baby") {
  const c = new Card();
  c._state = (_s, id) => (id === "sensor.life_stage" ? { state: stage, attributes: { character } } : null);
  return { c, s: {} };
}

test("every quirk the server draws has its moves, lines and name; the moves are existing ones", () => {
  for (const q of QUIRKS) {
    assert.ok(QUIRK_ADDS[q]?.length && QUIRK_LINES[q]?.length && QUIRK_NAMES[q], q);
    for (const move of QUIRK_ADDS[q]) {
      assert.ok(IDLE_BODY_MOVES.has(move) || ["mumble", "speck", "hop"].includes(move), `${q}: ${move}`);
    }
  }
  assert.deepStrictEqual(Object.keys(QUIRK_ADDS).sort(), [...QUIRKS].sort());
});

test("a quirk is a baby's or child's: at teen its personality takes over", () => {
  for (const stage of ["baby", "child"]) {
    const { c, s } = card({ quirk: "fidget" }, stage);
    assert.strictEqual(c._quirk(s), "fidget");
    assert.deepStrictEqual([...c._quirkAdds(s)], [...QUIRK_ADDS.fidget]);
  }
  for (const stage of ["egg", "teen", "adult"]) {
    const { c, s } = card({ quirk: "fidget" }, stage);
    assert.strictEqual(c._quirk(s), null, stage);
    assert.deepStrictEqual([...c._quirkAdds(s)], [], stage);
  }
  assert.strictEqual(card({ quirk: "juggler" }).c._quirk({}), null, "an unknown quirk is none");
  assert.strictEqual(card(undefined).c._quirk({}), null, "no character: no quirk");
});

test("_idleMoves adds the quirk's moves when not calm, after the species', mumble first", () => {
  const body = method("_idleMoves");
  assert.match(body, /const moves = \["mumble"\];/);
  assert.match(body, /if \(!isCalm\) \{[\s\S]*_speciesAdds\(s\)\);\n\s*moves\.push\(\.\.\.this\._quirkAdds\(s\)\);[\s\S]*\}/);
  assert.match(method("_idle"), /QUIRK_LINES\[this\._quirk\(s\)\]/);
  assert.match(method("_idle"), /const normal = this\._bag\(s, `idle\|\$\{s\.moodState\}\|\$\{stage\}`, \[\.\.\.lines, \.\.\.quirky\]\);/, "one shared draw from the daily bag");
  assert.match(src, /!teenOrAdult && this\._quirk\(s\) \? row\(null, "quirk"[^\n]*class="row quirkrow"/);
});

test("each style on its own lines", () => {
  const say = (style, text) => card({ style }).c._styled({}, text);
  assert.strictEqual(say("bubbly", "pretty sky tonight"), "pretty sky tonight!");
  assert.strictEqual(say("bubbly", "the washer's done."), "the washer's done!");
  assert.strictEqual(say("bubbly", "the sun's up!"), "the sun's up!!");
  assert.strictEqual(say("bubbly", "yay yay!!"), "yay yay!!");
  assert.strictEqual(say("bubbly", "hmm..."), "hmm...");
  assert.strictEqual(say("bubbly", "ok... sorry"), "ok... sorry", "a sulk is not a cheer");
  assert.strictEqual(say("bubbly", "warm socks ♪"), "warm socks ♪");
  assert.strictEqual(say("soft", "the sun's up!"), "the sun's up~");
  assert.strictEqual(say("soft", "yay yay!!"), "yay yay!!");
  assert.strictEqual(say("stretchy", "ooh, the sunset..."), "oooh, the sunset...");
  assert.strictEqual(say("stretchy", "yay, you're back! ♥"), "yaaay, you're back! ♥");
  assert.strictEqual(say("stretchy", "hide and seek"), "hide and seek", "only a whole interjection");
  assert.strictEqual(say("stretchy", "Ooh! Bluey"), "Ooh! Bluey", "a capital may be a name or a title");
  for (const style of STYLES) {
    assert.strictEqual(say(style, "want to play?"), "want to play?", `${style}: a question`);
    assert.strictEqual(say(style, "*watches Bluey*"), "*watches Bluey*", `${style}: an emote`);
    assert.strictEqual(say(style, ""), "");
  }
  assert.strictEqual(say("bubbly", "x".repeat(40)), "x".repeat(40), "past the cap: as it was");
  assert.strictEqual(say("plain", "pretty sky tonight"), "pretty sky tonight");
  assert.strictEqual(card(undefined).c._styled({}, "pretty sky tonight"), "pretty sky tonight");
});

// Every line of the scanned copy (scripts/copy-scan.js), in every style.
function copyLines() {
  const block = src.split("\n// --- fresh-expand copy")[1].split("\n// --- end fresh-expand copy")[0];
  const tables = [...block.matchAll(/\nconst ([A-Z_]+) = /g)].map((m) => m[1]);
  const values = vm.runInNewContext(`${block.replace(/^[^\n]*\n/, "")}\n({${tables.join(", ")}})`);
  const out = [];
  const walk = (v, spec) => {
    if (typeof v === "string") out.push(v);
    else if (typeof v === "function") {
      try { out.push(v(FILL[spec.fill] ?? FILL.name, FILL.name)); } catch { /* a fill of its own: skipped */ }
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, spec));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k !== "move") walk(x, spec);
  };
  for (const name of tables) walk(values[name], COPY_TABLES[name] || {});
  return out.filter((line) => typeof line === "string" && line);
}

test("every scanned line, in every style, keeps the copy rules and changes only at its edges", () => {
  const all = copyLines();
  assert.ok(all.length > 500, String(all.length));
  let changed = 0;
  for (const style of STYLES) {
    const { c, s } = card({ style });
    for (const line of all) {
      const out = c._styled(s, line);
      if (out === line) continue;
      changed++;
      assert.ok(!out.includes("!!!") && !/\d/.test(out) && !out.includes("?"), `${style}: ${out}`);
      assert.ok([...out].length <= Math.max(40, [...line].length), `${style}: ${out}`);
      const stretched = Object.entries(STRETCH_WORDS).some(([w, long]) => line.startsWith(w) && out === long + line.slice(w.length));
      const ended = out.slice(0, -1) === line.slice(0, -1) || out.slice(0, -1) === line;
      assert.ok(stretched || ended, `${style}: "${line}" -> "${out}"`);
    }
  }
  assert.ok(changed > 100, `a style shows on plenty of lines (${changed})`);
});

test("_speak styles the line before its catchphrase, and a screen reader hears the plain words", () => {
  const speak = method("_speak");
  assert.match(speak, /const styled = this\._styled\(s, said\);/);
  assert.match(speak, /const sound = this\._soundFor\(s, said\);/);
  assert.match(speak, /text = `\$\{styled\} \$\{phrase\}`;/);
  assert.match(speak, /const plain = spoken\(heard\);/);
  assert.match(method("_idle"), /this\._write\(s, this\._styled\(s, /);
});
