const { test } = require("node:test");
const assert = require("node:assert/strict");
const R = require("./rules");

const pick = (r, i) => R.step(r, i ? "b" : "a");
function repair(r, correct, phase) {
  const loose = pick(r, 1 - correct);
  assert.deepEqual(loose, { ...r, miss: true });
  const fixed = pick(loose, correct);
  assert.equal(fixed.phase, phase);
  assert.equal(fixed.miss, false);
  assert.deepEqual(fixed, pick(r, correct));
  return fixed;
}
function finish(r, route) {
  assert.equal(r.phase, "done");
  assert.equal(r.route, route);
  assert.equal(pick(r, 0), r);
  assert.equal(R.step(r, "tuck"), r);
  const toss = R.step(r, "toss");
  assert.equal(toss.phase, "toss");
  assert.equal(R.step(toss, "toss"), toss);
  assert.deepEqual(R.step(r, "restart"), R.starts(r.id, 1 - r.layout));
}
for (const route of [0, 1]) for (const side of [0, 1]) {
  test("bird material " + route + " starting peg " + side, () => {
    const start = R.starts("bird");
    const anchor = pick(pick(start, route), side);
    assert.equal(anchor.phase, route ? "cross" : "brace");
    assert.equal(R.step(anchor, "tuck"), anchor);
    const span = repair(anchor, 1 - side, route ? "thread" : "feather");
    const ready = route ? repair(span, side, "feather") : span;
    assert.equal(pick(ready, side), ready);
    finish(R.step(ready, "tuck"), route);
    assert.deepEqual(start, R.starts("bird"));
  });
  test("squirrel job " + route + " basket side " + side, () => {
    const job = pick(R.starts("squirrel", side), route);
    const sort = route ? job : repair(job, side, "sort");
    assert.equal(sort.phase, "sort");
    const nook = repair(sort, route ? 1 - side : side, "nook");
    for (const i of [0, 1]) {
      const done = pick(nook, i);
      assert.equal(done.nook, i);
      finish(done, route);
    }
  });
}
test("preference needs three finishes and follows the last five", () => {
  assert.equal(R.preference([1, 0, 1, 0]), undefined);
  const first = [0, 0, 1, 0];
  assert.equal(R.preference(first), 0);
  const reversed = [1,1,1].reduce(R.remember, first);
  assert.equal(reversed.length, 5);
  assert.equal(R.preference(reversed), 1);
  assert.equal(R.preference(first), 0);
});
test("keepsakes grow on the first, third and sixth finishes", () => {
  assert.deepEqual([0,1,2,3,4,5,6,7].map(R.growth), [0,1,1,2,2,2,3,3]);
});
test("vary the offer without rewriting what the player picked", () => {
  const history = Object.freeze([1,1,1,0]);
  assert.equal(R.suggest(R.preference([1,0]), 1), undefined);
  assert.deepEqual([0,1,2,3].map(i => R.suggest(R.preference(history),i)), [1,1,0,1]);
  assert.equal(R.suggest(R.preference([0,0,0]), 2), 1);
});

for (const layout of [0,1]) for (const route of [0,1]) {
  test("deer path " + route + " and rustle " + layout, () => {
    const prints = pick(R.starts("deer",layout), route);
    const listen = repair(prints, route ^ layout, "listen");
    for (const choice of [0,1]) {
      const reveal = pick(listen,choice);
      assert.equal(reveal.wait,!choice);
      const done = repair(reveal,choice ? layout : 1-layout,"done");
      assert.equal(done.route,route);
      assert.equal(R.step(done,"restart").layout,1-layout);
    }
  });
  test("fox approach " + route + " with guard " + layout, () => {
    for (const tuft of [0,1]) {
      const escape = pick(pick(R.starts("fox",layout),tuft),route);
      assert.equal(escape.leaf,route ? 1-tuft : tuft);
      assert.equal(escape.caught, escape.leaf === layout);
      const done = repair(escape,1-escape.guard,"done");
      assert.equal(done.route,route);
      assert.equal(R.step(done,"restart").layout,done.exit);
    }
  });
  test("slug path " + route + " in garden " + layout, () => {
    for (const first of route ? [layout] : [0,1]) {
      let r = pick(R.starts("bananaslug",layout),route);
      let x = 0, y = 1;
      const visited = new Set();
      for (const dir of route ? [first,1-first,first,1-first] : [first,1-first,1-first,first]) {
        if (route || x) {
          const gap = pick(r,1-dir);
          assert.equal(gap.miss,true);
          assert.equal(pick(gap,dir),gap);
          assert.deepEqual(R.step(gap,"rotate"),pick(r,dir));
        }
        r = pick(r,dir);
        x += !route && r.steps.length > 2 ? -1 : 1;
        y += dir ? 1 : -1;
        assert.ok(y >= 0 && y <= 2);
        visited.add(x+","+y);
      }
      assert.equal(visited.size,4);
      assert.deepEqual([x,y], [route ? 4 : 0,1]);
      assert.equal(r.phase,"done");
      assert.equal(r.route,route);
      assert.equal(pick(r,0),r);
    }
  });
}

test("the private rule and activity sets match every playable roster", () => {
  const fs = require("node:fs");
  const front = "../../../custom_components/virtual_pet/frontend/";
  const worlds = require(front+"worlds.json");
  const ready = Object.values(worlds).flatMap(w=>w.roster.filter(id=>
    fs.existsSync(__dirname+"/"+front+"sprites/"+id+"/species.json")));
  for (const id of ready) assert.ok(worlds[R.worlds.catalog.worldOf[id]].roster.includes(id));
  const {activities} = require("./engine");
  for (const set of [activities,R.titles,R.routes]) assert.deepEqual(Object.keys(set).sort(),ready.slice().sort());
  assert.equal(new Set(Object.values(activities)).size,ready.length);
});
