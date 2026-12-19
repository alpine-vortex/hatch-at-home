const {test} = require("node:test");
const assert = require("node:assert/strict");
const E = require("./engine");
const P = require("./practice");
const ref = "a".repeat(32);
const tick = () => new Promise(resolve => setImmediate(resolve));

function round(options = {}) {
  const server = P.create("bird", ref);
  const results = [], sent = [];
  const game = E.open({
    species: "bird", entity_id: "sensor.bench_0_life_stage", pet_ref: ref, stage: "teen",
    layout: 0, view: server.view(), active: () => true, update: (...args) => results.push(args),
    ...options,
    send(data) {
      sent.push(data);
      return (options.send || server.finish)(data);
    },
  });
  const complete = () => ["a","a","b","tuck"].forEach(action => game.play(action));
  return {game, complete, sent, results, server};
}

test("a round pins identity and revision and only submits one finish", async () => {
  const {game, sent, results} = round();
  for (const action of ["b","undo","a","b","b","a"]) game.play(action);
  assert.equal(sent.length, 0);
  assert.equal(game.board.phase, "feather");
  game.play("tuck");
  for (const action of ["undo","retry","tuck","toss"]) assert.equal(game.play(action), false);
  await tick();
  assert.equal(game.status, "saved");
  assert.equal(game.undo, false);
  assert.ok(game.play("toss"));
  game.endToss();
  assert.equal(game.board.phase, "done");
  assert.equal(sent.length, 1);
  assert.match(sent[0].request_id, /^[a-f0-9]{32}$/);
  assert.deepEqual(sent[0], {activity_id:"nest", entity_id:"sensor.bench_0_life_stage",
    version:1, pet_ref:ref, stage:"teen", approach:"A", request_id:sent[0].request_id,revision:0});
  assert.deepEqual(results,[["saved", {version:1,revision:1,outcome:"A",tier:1,preference:null}]]);
});

test("lost reply, disconnect and retry send the original receipt exactly", async () => {
  const server = P.create("bird",ref);
  const {game,complete,sent,results} = round({send(data) {
    if (sent.length === 2) throw Error("offline");
    const answer = server.finish(data);
    if (sent.length === 1) return Promise.reject(Error("lost reply"));
    return answer;
  }});
  complete();
  await tick();
  for (let i=0; i<2; i++) {
    assert.equal(game.status,"retry");
    assert.ok(game.play("retry"));
    await tick();
  }
  assert.equal(game.status,"saved");
  assert.equal(server.view().revision,1);
  assert.equal(sent.length,3);
  assert.ok(sent.every(request => request === sent[0] && Object.isFrozen(request)));
  assert.deepEqual(results.slice(0,2),[["retry",null],["retry",null]]);
});

test("a timeout invalidates the first reply even if it arrives after retry", async () => {
  const late = Promise.withResolvers();
  const {game,complete,results,server,sent} = round({send:data =>
    sent.length === 1 ? late.promise : server.finish(data)});
  complete();
  game.timeout();
  game.play("retry");
  await tick();
  late.resolve({result:"forbidden"});
  await tick();
  assert.equal(game.status,"saved");
  assert.equal(results.length,2);
});

test("a stale screen adopts the committed view without applying its own move", async () => {
  const server = P.create("bird",ref);
  const {game,complete,sent,results} = round({send:server.finish});
  server.finish({version:1,pet_ref:ref,request_id:"1".repeat(32),revision:0,activity_id:"nest",approach:"B"});
  complete();
  await tick();
  assert.equal(game.play("retry"),false);
  assert.equal(sent.length,1);
  assert.deepEqual(results,[["conflict",server.view()]]);
  assert.equal(results[0][1].outcome,"B");
});

test("cancelled, replaced and interrupted rounds ignore late answers and actions", async () => {
  for (const close of [true,false]) {
    let active = true;
    const {game,complete,results,sent} = round({active:()=>active});
    complete();
    if (close) game.close();
    else active = false;
    await tick();
    assert.deepEqual(results,[]);
    assert.equal(game.play("retry"),false);
    assert.equal(sent.length,1);
  }
  const {game,complete,sent} = round();
  game.play("b");
  game.close();
  complete();
  assert.equal(sent.length,0);
});

test("future, absent, corrupt and exhausted views finish locally", () => {
  const empty = P.create("bird",ref).view();
  for (const view of [undefined, {...empty,version:2}, {...empty,revision:true},
    {...empty,preference:"A"}, {...empty,tier:1}, {...empty,outcome:"B"},
    {...empty,revision:Number.MAX_SAFE_INTEGER,outcome:"B",tier:3}]) {
    const {game,sent,complete} = round({view});
    complete();
    assert.equal(game.status,"local");
    assert.equal(sent.length,0);
    assert.equal(game.play("retry"),false);
  }
});

test("incorrect successes never replace the keepsake and denial never retries", async () => {
  for (const reply of [{result:"ok",version:1,revision:1,outcome:"B",tier:1,preference:null},
    {result:"ok",version:1,revision:3,outcome:"A",tier:2,preference:"A"}, {result:"forbidden"}]) {
    const {complete,results} = round({send:()=>reply});
    complete();
    await tick();
    assert.deepEqual(results,[[reply.result === "forbidden" ? "unsaved" : "retry",null]]);
  }
});

test("two ordinary idles, one offer per local day and incarnation, two favorites then alternate", () => {
  const saved = new Map();
  const storage = {getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  const offer = (day, id=ref) => E.invitations(storage,id)("2026-12-"+day,2,1);
  const first = E.invitations(storage,ref);
  for (const n of [0,1]) assert.equal(first("2026-12-14",n,1),null);
  assert.equal(offer(14).suggestion,1);
  assert.equal(offer(14),null);
  assert.equal(offer(14,"new").suggestion,1);
  assert.deepEqual([15,16,17].map(d=>offer(d).suggestion),[1,0,1]);
  const unavailable = E.invitations(null,ref);
  assert.equal(unavailable("2026-12-14",2,0).suggestion,0);
  assert.equal(unavailable("2026-12-14",3,0),null);
});

test("a held invitation is spent only when the caller spends it", () => {
  const saved = new Map();
  const storage = {getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
  const invite = E.invitations(storage,ref);
  const held = invite("2026-12-14",2,1,true);
  assert.equal(held.suggestion,1);
  assert.equal(saved.size,0, "holding writes nothing");
  assert.equal(invite("2026-12-14",2,1,true).suggestion,1, "a crowded screen may ask again");
  held.spend();
  held.spend();
  assert.equal(saved.size,1);
  assert.equal(invite("2026-12-14",2,1,true),null, "spent for the day");
  assert.equal(E.invitations(storage,ref)("2026-12-14",2,1),null, "a later mount sees it spent");
  // The same rotation as an unheld offer: favorite twice, then the other (indexes 1, 2 on later days).
  const later = d => { const h = E.invitations(storage,ref)("2026-12-"+d,2,1,true); h.spend(); return h.suggestion; };
  assert.deepEqual([15,16,17].map(later),[1,0,1], "next days rotate as before");
  const unavailable = E.invitations(null,ref)("2026-12-14",2,0,true);
  assert.equal(unavailable.suggestion,0);
  unavailable.spend();
});
