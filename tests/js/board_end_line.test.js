// UX audit, second pass (docs/audit-2026-12-23-ux-2.md), the boards:
// V1 a finished Hop board's line shows in the board's own note (the bubble lies under the board);
// V7 a login Home Assistant refuses is told so, once, with no resend and no second call;
// V8 the boards' lines keep their own short form at 300 px ("opening…", the price);
// V17 five snug buttons sit three to a row, so Back is inside the screen.
// node --test tests/js
const test = require("node:test");
const assert = require("node:assert");
const vm = require("vm");
const { world } = require("./timer_trace");
const src = require("./card-source");

const flush = () => new Promise((done) => setImmediate(done));
const plain = (v) => JSON.parse(JSON.stringify(v));

// _hopNote over a 4 x 3 board in a 198 x 149 screen, the pet on the top row's last cell.
function note(game) {
  const w = world({ methods: ["_hopNote"], globals: { HATCH_HOP: { MAX_MOVES: 200 }, BOARD_LIMIT: "Move limit. Undo or restart.",
    HOP_COPY: { selectedNote: "selected", armedNote: () => "armed", armedNone: () => "none", armedMove: {} } } });
  const { card, slide: s } = w;
  const el = { hidden: true, textContent: "", style: {}, offsetHeight: 29 };
  const cell = () => ({ classList: { contains: () => false } });
  s.gameBox = { getBoundingClientRect: () => ({ width: 198, height: 149 }) };
  s.game = { kind: "hop", board: { w: 4, h: 3, family: "hop" }, cell: 47, st: { pos: 3, uses: 0 }, moves: [], lit: null, special: false,
    el: { note: el, cells: Array.from({ length: 12 }, cell) }, ...game };
  card._hopNote(s);
  return el;
}

test("V1: a finished board's line is in the board's note, clear of the pet's row", () => {
  for (const line of ["solved", "couldn't save the win. open the board again to retry", "this login can't do that, sorry"]) {
    const el = note({ done: true, prompt: line });
    assert.strictEqual(el.hidden, false, line);
    assert.strictEqual(el.textContent, line);
    assert.ok(parseInt(el.style.top, 10) >= 47, `under the pet's row: ${el.style.top}`);
  }
});

test("V1: a finished board with no line yet, and a board in play, show no end line", () => {
  assert.strictEqual(note({ done: true, prompt: null }).hidden, true);
  assert.strictEqual(note({ done: false, prompt: "left over" }).hidden, true);
});

test("V1: the move limit's line is in the note too", () => {
  const el = note({ done: false, moves: Array.from({ length: 200 }, () => 1) });
  assert.strictEqual(el.hidden, false);
  assert.strictEqual(el.textContent, "Move limit. Undo or restart.");
});

test("V1: a board opened already solved draws its note once the line is known", () => {
  const open = src.slice(src.indexOf("g.prompt = g.tidy ? HOP_COPY.tidy : HOP_COPY.solved;"));
  assert.match(open.slice(0, 260), /s\.sayUntil = Date\.now\(\) \+ 60000;\s+this\._hopNote\(s\);/);
});

// hopSettleOutcome, as the card has it.
function outcome(reply) {
  const grab = (re) => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
  const ctx = {};
  vm.runInNewContext([grab(/\nconst HOP_NOTHING = [\s\S]*?;\n/), grab(/\nconst hopSettleOutcome = [\s\S]*?\n\};\n/),
    "this.out = hopSettleOutcome;"].join("\n"), ctx);
  return plain(ctx.out(reply, { tidy: false }));
}

test("V7: a refused login is an outcome of its own: no warning, nothing cleared, nothing settled", () => {
  const out = outcome({ result: "denied" });
  assert.strictEqual(out.refusal, "denied");
  assert.strictEqual(out.kind, "refused");
  assert.ok(!out.warn && !out.clear && !out.settled && !out.reload);
  assert.strictEqual(outcome({ result: "thrown" }).warn.code, "thrown", "a lost call is still a lost call");
});

const SEND = { methods: ["_hopSend", "_boardRequest"], globals: { HATCH_HOP: { encode: () => "ab" } } };

test("V7: Home Assistant's refusal of a settle is kept for that login, and the next win sends nothing", async () => {
  let calls = 0;
  const refuse = async () => { calls += 1; throw { code: "home_assistant_error", message: "Unauthorized" }; };
  const w = world({ ...SEND, fields: { _hopSettle: refuse, _hass: { user: { id: "kid" } } } });
  const { card, slide: s } = w;
  s.ids = { "sensor.mood": "sensor.mood" };
  const g = s.game = { kind: "hop", id: "b1", moves: [1, 2], done: true };
  await card._hopSend(s);
  await flush();
  const first = w.calls.filter((c) => c.name === "_hopSettled");
  assert.deepStrictEqual(plain(first[0].args[3]), { result: "denied" });
  assert.strictEqual(s.denied.get("hop:sensor.mood"), "kid");
  assert.strictEqual(g.settling, false);
  await card._hopSend(s); // the board opened again, or another win
  await flush();
  assert.strictEqual(calls, 1, "no second call");
  assert.strictEqual(w.calls.filter((c) => c.name === "_hopSettled").length, 2, "the line again");
  // Another login on the same card is asked afresh.
  card._hass = { user: { id: "mum" } };
  await card._hopSend(s);
  await flush();
  assert.strictEqual(calls, 2);
});

test("V7: a settle that throws for another reason is a lost call, and nothing is kept", async () => {
  const w = world({ ...SEND, fields: { _hopSettle: async () => { throw new Error("offline"); }, _hass: { user: { id: "kid" } } } });
  const { card, slide: s } = w;
  s.ids = { "sensor.mood": "sensor.mood" };
  s.game = { kind: "hop", id: "b1", moves: [1], done: true };
  await card._hopSend(s);
  await flush();
  assert.deepStrictEqual(plain(w.calls.find((c) => c.name === "_hopSettled").args[3]), { result: "thrown" });
  assert.ok(!s.denied);
});

test("V7: the refused login's line is the care buttons' own, and the win is not sent again", () => {
  const w = world({ methods: ["_hopSettled"], globals: { HOP_RESEND_MS: 4000, HOP_WARNED: new Set(), BOARD_FIND: {}, REFUSALS: { asleep: "shh" },
    HOP_COPY: { unsaved: "couldn't save the win", failed: "the stock line" }, SETUP_COPY: { readOnly: "this login can't do that, sorry" },
    console: { warn() {} },
    hopSettleOutcome: () => ({ clear: false, settled: false, refusal: "denied", reload: false, tidy: false, warn: null }) } });
  const { card, slide: s } = w;
  const g = s.game = { kind: "hop", id: "b1", key: "k", day: "2026-06-15", moves: [1, 2], done: true };
  const sends = [];
  card._hopSend = () => sends.push(w.now);
  card._hopSettled(s, g, "ab", { result: "denied" });
  assert.strictEqual(g.prompt, "this login can't do that, sorry");
  assert.strictEqual(w.calls.find((c) => c.name === "_write").args[1], "this login can't do that, sorry");
  w.run(10000);
  assert.deepStrictEqual(sends, []);
  assert.ok(!w.calls.some((c) => c.name === "_hopStore"), "the moves are kept for a login that may");
});

// _pickerSay where the picker does not fit beside the line (a 300 px card).
function say(line, short) {
  const w = world({ methods: ["_pickerSay"], globals: { PICK_SHORT: "pick a game!" }, returns: { _fitPicker: false } });
  const { card, slide: s } = w;
  const g = s.game = { picking: true };
  if (short === undefined) card._pickerSay(s, g, line);
  else card._pickerSay(s, g, line, short);
  const later = w.calls.find((c) => c.name === "_gameLater");
  if (later) later.args[3]();
  return { g, swapped: !!later, wrote: w.calls.filter((c) => c.name === "_write").map((c) => c.args[1]) };
}

test("V8: a boards line falls back to its own short form, and \"opening…\" stays", () => {
  assert.deepStrictEqual(say("today is dig day!").wrote, ["today is dig day!", "pick a game!"], "the games' line, as before");
  const price = say("joy per win · costs 10 energy", "costs 10 energy");
  assert.deepStrictEqual(price.wrote, ["joy per win · costs 10 energy", "costs 10 energy"]);
  assert.strictEqual(price.g.prompt, "costs 10 energy");
  const opening = say("opening…", "opening…");
  assert.strictEqual(opening.swapped, false);
  assert.deepStrictEqual(opening.wrote, ["opening…"]);
});

test("V8: both boards say \"opening…\" with itself as the short form, and the levels pass their price's", () => {
  assert.strictEqual((src.match(/_pickerSay\?\.\(s, picking, HOP_COPY\.opening, HOP_COPY\.opening\)/g) || []).length, 2);
  assert.strictEqual((src.match(/_pickerSay\?\.\(s, [\w.]+, [\w.]+(?:\(s\))?, this\._boardsShort\(s\)\)/g) || []).length, 3);
  assert.doesNotMatch(src, /_pickerSay\?\.\(s, [\w.]+, [^,()]+(?:\(s\))?\);/, "no boards line left with the games' fallback");
});

test("V8: a 300 px card gets the short boards line at once", () => {
  const C = { pick: "joy per win · costs 10 energy", pickShort: "costs 10 energy", tiredShort: "needs 15 energy", pickBoard: "which board?" };
  const at = (slideW, game, tired) => {
    const w = world({ methods: ["_boardsPrompt", "_boardsShort"], globals: { CRATE_COPY: C }, returns: { _pickerAvailability: tired },
      fields: { _slideW: slideW } });
    w.slide.game = game;
    return w.card._boardsPrompt(w.slide);
  };
  assert.strictEqual(at(244, { levels: true }, false), "costs 10 energy");
  assert.strictEqual(at(244, { levels: true }, true), "needs 15 energy");
  assert.strictEqual(at(244, { boards: true }, false), "which board?");
  assert.strictEqual(at(274, { levels: true }, false), "joy per win · costs 10 energy", "a 330 px card has the room");
  assert.strictEqual(at(274, { levels: true }, true), "needs 15 energy. practice is free");
});

test("V17: five snug buttons are three to a row, the fourth two cells wide", () => {
  assert.match(src, /\.gpick\.wrap\.snug:has\(> button:nth-child\(5\):last-child\) \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
  assert.match(src, /\.gpick\.wrap\.snug button:nth-child\(4\):nth-last-child\(2\) \{ grid-column: span 2; \}/);
  assert.match(src, /\.gpick\.wrap\.snug button:nth-child\(5\):last-child \{ grid-column: auto; justify-self: stretch; width: auto; \}/);
});
