// Pet-led rounds (rec 7): every species can be led, both finishes are
// reachable, every led board can still be finished, and the ordinary
// shortest line is not the led one.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const R = require("./rules");
const E = require("./engine");

const ids = Object.keys(E.activities);
const acts = id => R.worlds.catalog.games[id] ? R.worlds.choices : ["a","b","tuck","x","rotate"];
const key = r => JSON.stringify(Object.fromEntries(Object.entries(r).sort()));

// Breadth-first over every reachable board. Returns shortest wins per route
// and checks that no board is a dead end.
function explore(start, filter = () => true) {
  const seen = new Map(), back = new Map(), wins = new Map(), queue = [[start, []]];
  for (const [r, moves] of queue) {
    const k = key(r);
    if (seen.has(k)) continue;
    seen.set(k, r);
    assert.ok(seen.size < 4000, r.id + " is unbounded");
    if (r.phase === "done") {
      if (!wins.has(r.route)) wins.set(r.route, moves);
      continue;
    }
    for (const a of acts(r.id)) {
      const n = R.step(Object.freeze(r), a);
      if (n === r || !filter(n)) continue;
      const to = key(n);
      if (!back.has(to)) back.set(to, new Set());
      back.get(to).add(k);
      queue.push([n, [...moves, a]]);
    }
  }
  const able = new Set([...seen].filter(([, r]) => r.phase === "done").map(([k]) => k));
  for (const k of able) for (const p of back.get(k) || []) able.add(p);
  assert.equal(able.size, seen.size, start.id + " has a board that cannot be finished");
  return wins;
}
const routed = (route, from) => n => n.route == null || n.route === route || from;

for (const id of ids) for (const layout of [0, 1]) {
  test(id + " led round, layout " + layout, () => {
    const offered = R.starts(id, layout, 0);
    assert.equal(offered.lead, 0);
    assert.deepEqual({...R.starts(id, layout)}, {id, layout, phase: id === "fox" ? "hide" : "choose", route: null, miss: false});
    const led = R.step(offered, "x");
    assert.equal(led.lead, 1);
    assert.ok(R.prompt(led));
    assert.equal(R.step(led, "x"), led, "no second Lead");
    assert.deepEqual(R.starts(id, layout, 1), led);
    const found = explore(led), plain = explore(R.starts(id, layout));
    assert.deepEqual([...found.keys()].sort(), [0, 1], "both finishes reachable");
    for (const route of [0, 1]) {
      assert.notDeepEqual(found.get(route), plain.get(route), "the led line differs from the ordinary one");
      // The ordinary shortest line must not simply win the led board.
      // Replay it move for move: a miss or an ignored press is a failure.
      let r = led, clean = true;
      for (const a of plain.get(route)) {
        const n = R.step(r, a);
        if (n === r || n.miss) { clean = false; break; }
        r = n;
      }
      const wins = clean && r.phase === "done" && r.route === route;
      if (wins) console.log("ordinary line still wins:", id, layout, route);
      assert.ok(!wins, id + " ordinary line " + plain.get(route) + " still wins the led board");
    }
    // Restart mid-round keeps the lead; a finished round offers it again.
    const mid = R.step(led, "a");
    assert.equal(R.replay(mid).lead, 1);
    const done = [...found.get(0)].reduce(R.step, led);
    assert.equal(done.phase, "done");
    assert.equal(R.replay(done).lead, 0);
    assert.equal(R.replay(R.starts(id, layout)).lead, undefined);
  });
}

test("the engine offers the lead only at mastery and still saves A or B", async () => {
  const view = tier => ({version:1, revision:tier ? 6 : 2, tier: tier ? 3 : 1, outcome:"A", preference:null});
  const send = d => ({result:"ok", version:1, revision:7, tier:3, outcome:d.approach, preference:null});
  for (const id of ids) {
    const plain = E.open({species:id, layout:0, view:view(0), active:() => true, send, update(){}});
    assert.equal(plain.board.lead, undefined);
    assert.equal(plain.play("x"), id === "xx");
    const sent = [];
    const game = E.open({species:id, layout:0, view:view(1), active:() => true, update(){},
      send:d => { sent.push(d); return send(d); }, nonce:() => "a".repeat(32)});
    assert.equal(game.board.lead, 0);
    assert.ok(game.play("x"));
    assert.equal(game.board.lead, 1);
    assert.ok(game.play("undo"));
    assert.equal(game.board.lead, 0);
    assert.ok(game.play("x"));
    // Follow the shortest led line.
    const line = explore(game.board).get(1);
    for (const a of line) assert.ok(game.play(a));
    await Promise.resolve();
    assert.deepEqual(sent.map(d => [d.activity_id, d.approach]), [[E.activities[id], "B"]]);
  }
});

// The named moves, one by one, for both layouts and both approaches.
const led = (id, layout, route) => R.step(R.step(R.starts(id, layout, 0), "x"), "ab"[route]);
const play = (r, ...moves) => moves.reduce((x, a) => { const n = R.step(x, a); assert.notEqual(n, x, id_(r) + " " + a); return n; }, r);
const id_ = r => r.id;
for (const layout of [0, 1]) for (const route of [0, 1]) {
  test(`firefly: both ends differ on entry, each fix lights its mark (layout ${layout}, route ${route})`, () => {
    let r = led("firefly", layout, route);
    const copy = r.pattern;
    for (const v of copy) r = R.step(r, "ab"[v]);
    assert.equal(r.phase, "edit");
    assert.equal(r.lit.length, 3);
    assert.deepEqual(r.lit, copy);
    assert.notEqual(r.pattern[0], r.lit[0]);
    assert.notEqual(r.pattern[2], r.lit[2]);
    assert.equal(r.pattern[1], r.lit[1]);
    assert.match(R.prompt(r), /Both ends/);
    assert.ok(R.step(r, "b").miss, "the middle never changed");
    for (const first of layout ? [2, 0] : [0, 2]) {
      const one = R.step(r, "abx"[first]);
      assert.equal(one.phase, "edit");
      assert.equal(one.lit[first], one.pattern[first], "the fixed end matches");
      assert.equal(one.fixed, 1 << first, "only the fixed end has its tick");
      assert.notEqual(one.lit[2 - first], one.pattern[2 - first]);
      assert.ok(R.step(one, "abx"[first]).miss, "an already matched end is refused");
      const end = R.step(one, "abx"[2 - first]);
      assert.equal(end.phase, "done");
      assert.deepEqual(end.lit, end.pattern);
      assert.equal(end.route, route);
    }
    assert.notDeepEqual(r.pattern, R.starts("firefly", layout) && play(R.step(R.starts("firefly", layout), "ab"[route]), ...copy.map(v => "ab"[v])).pattern);
  });
  test(`treefrog: the singer hops as the bud slides (layout ${layout}, route ${route})`, () => {
    const r = led("treefrog", layout, route);
    const plain = R.step(R.starts("treefrog", layout), "ab"[route]);
    const target = (plain.seat ^ plain.anchor) * 2;
    // Sliding straight at the singer where it sits now no longer lands.
    const toward = R.step(r, target > r.flower ? "b" : "a");
    assert.equal(toward.buds, 0);
    assert.equal(toward.seat, 1 - r.seat, "the singer visibly hops");
    assert.equal(R.prompt(r), "Slide the bud to where it will hop.");
  });
  test(`hamster: stuffed cheeks change the first decision (layout ${layout}, route ${route})`, () => {
    const r = led("hamster", layout, route);
    assert.equal(r.load, 3);
    assert.match(R.prompt(r), /Three seeds won't fit\. Drop one/);
    assert.ok(R.step(r, "a").miss, "Short needs a drop first");
    assert.ok(R.step(r, "b").miss, "Bend needs a drop first");
    const two = R.step(r, "x");
    assert.equal(two.load, 2);
    assert.equal(R.prompt(two), "Only one fits the short pipe.");
    assert.equal(R.step(two, "b").phase, "unload");
    assert.ok(R.step(two, "a").miss);
    const one = R.step(two, "x");
    assert.equal(R.prompt(one), "Only one fits the short pipe.");
    const unload = R.step(one, "a");
    assert.equal(unload.phase, "unload");
    const returned = R.step(R.step(unload, "a"), "b");
    assert.equal(returned.load, 1);
    assert.equal(R.prompt(returned), "Only one fits the short pipe.");
    const plain = R.step(R.starts("hamster", layout), "ab"[route]);
    assert.ok(plain.load < 3);
  });
  test(`beaver: the first move is bracing, then the plug (layout ${layout}, route ${route})`, () => {
    const r = led("beaver", layout, route);
    assert.equal(r.phase, "pack");
    assert.ok(R.step(r, "a").miss && R.step(r, "b").miss);
    const seal = R.step(r, "x");
    assert.equal(seal.phase, "seal");
    const first = R.step(seal, "ab"[route]);
    assert.equal(first.phase, "pack", "the right plug leads on to bracing the next leak");
    assert.equal(first.fixed, 1);
    assert.ok(R.step(seal, "ab"[1 - route]).miss);
    const second = play(first, "x", "ab"[1 - route]);
    assert.equal(second.phase, "done");
    assert.equal(second.route, route);
  });
  test(`corgi: the gate swings as the dog runs (layout ${layout}, route ${route})`, () => {
    const r = led("corgi", layout, route);
    assert.ok(R.step(r, "ab"[1 - r.gate]).miss, "running away from the shown gate strays");
    assert.ok(!R.step(r, "ab"[r.gate]).miss);
  });
}
