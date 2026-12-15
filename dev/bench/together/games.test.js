const {test} = require("node:test");
const assert = require("node:assert/strict");
const R = require("./rules");
const E = require("./engine");
const solve = require("./solve");

// For every reachable position, including errors, prove a path to a finish.
// Limit the search to expose accidentally unbounded histories or counters.
for (const id of R.worlds.ids) for (const layout of [0,1]) for (const route of [0,1]) {
  test(id+" layout "+layout+" route "+route, async () => {
    const {view,choices}=R.worlds;
    const key=r=>JSON.stringify(Object.fromEntries(Object.entries(r).sort()));
    const first=R.step(R.starts(id,layout),choices[route]);
    const queue=[first], seen=new Set(), back=new Map(), wins=[];
    for (const r of queue) {
      const k=key(r);
      if(seen.has(k))continue;
      seen.add(k);
      assert.ok(seen.size<1000);
      assert.equal(r.route,route);
      assert.equal(r.layout,layout);
      assert.equal(R.step(r,"invalid"),r);
      if (r.phase==="done") {
        wins.push(k);
        assert.equal(R.step(r,"a"),r);
        assert.equal(R.replay(r).layout,1-layout);
        continue;
      }
      assert.ok(R.prompt(r));
      const {labels}=view(r);
      assert.ok(labels.length>0 && labels.length<=3);
      labels.forEach((label,i)=>{
        assert.ok(label);
        const next=R.step(Object.freeze(r),choices[i]);
        const to=key(next);
        if(!back.has(to))back.set(to,new Set());
        back.get(to).add(k);
        queue.push(next);
      });
    }
    const able=new Set(wins);
    for(const k of able)for(const prev of back.get(k)||[])able.add(prev);
    assert.equal(able.size,seen.size);
    const moves=solve(id,route,layout);
    assert.ok(moves.length>=3 && moves.length<=7);
    const sent=[];
    const game=E.open({species:id,layout,view:{version:1,revision:0,tier:0,outcome:null,preference:null},
      active:()=>true,send:d=>{sent.push(d);return {result:"ok",version:1,revision:1,tier:1,outcome:d.approach,preference:null};},
      update:()=>{},nonce:()=>"a".repeat(32)});
    for(const a of moves){
      const prev=game.board;
      assert.equal(sent.length,0);
      assert.ok(game.play(a));
      if(game.board.phase!=="done"){
        assert.ok(game.play("undo"));
        assert.deepEqual(game.board,prev);
        assert.ok(game.play(a));
      }
    }
    await Promise.resolve();
    assert.equal(game.status,"saved");
    assert.deepEqual(sent.map(d=>[d.activity_id,d.approach]),[[E.activities[id],"AB"[route]]]);
  });
}

for (const layout of [0,1]) {
  test("Puffin needs an intact pair of slots, layout "+layout, () => {
    for (const route of ["a","b"]) {
      const open=R.step(R.starts("puffin",layout),route);
      let wins=0;
      for(let path=0;path<8;path++){
        let r=open;
        for(let n=0;n<3;n++) r=R.step(r,path & (1<<n) ? "b" : "a");
        if(r.phase==="done") {
          wins++;
          assert.notEqual(path,0);
          assert.notEqual(path,7);
        }
      }
      assert.ok(wins>0 && wins<8);
    }
    for(const first of ["a","b"]){
      const other=first==="a"?"b":"a";
      const split=["b",first,other].reduce(R.step,R.starts("puffin",layout));
      assert.match(R.prompt(split),/Shift/);
      for(const end of ["a","b"]){
        const blocked=R.step(split,end);
        assert.ok(blocked.miss);
        assert.deepEqual(blocked.fish,split.fish);
        const packed=R.step(blocked,"x");
        assert.equal(Math.abs(packed.fish[1]-packed.fish[0]),1);
        const fits=["a","b"].map(a=>R.step(packed,a)).filter(r=>r.phase==="done");
        assert.equal(fits.length,1);
        const [one,two,long]=fits[0].fish;
        assert.deepEqual([one,two,long,long+1].sort(),[0,1,2,3]);
      }
    }
  });

  test("Kitten follows the moving fold and recovers both endings, layout "+layout, () => {
    for(const route of [0,1]){
      const key=i=>i?"b":"a";
      const first=R.step(R.starts("kitten",layout),key(route));
      const miss=R.step(first,key(route));
      assert.ok(miss.miss);
      for(const tease of ["x",key(1-route)]){
        const lure=R.step(miss,tease);
        assert.equal(lure.paw,tease==="x"?1-layout:layout);
        const far=R.step(lure,key(1-lure.paw));
        const out=R.step(far,key(route));
        assert.ok(out.miss);
        const near=R.step(out,"x");
        assert.equal(near.fold,near.paw);
        const wrong=R.step(near,key(1-route));
        assert.ok(wrong.miss);
        const win=R.step(wrong,key(route));
        assert.equal(win.phase,"done");
        assert.equal(win.ending,route?"curl":"catch");
        assert.equal(win.route,route);
      }
    }
  });

  test("Octopus swaps jobs after the lid, layout "+layout, () => {
    for(const route of ["a","b"]){
      const other=route==="a"?"b":"a";
      const lid=R.step(R.starts("octopus",layout),route);
      assert.ok(R.step(lid,other).miss);
      const stopper=R.step(R.step(lid,route),"x");
      assert.equal(stopper.role,1-lid.role);
      assert.ok(R.step(stopper,route).miss);
      assert.equal(R.step(R.step(stopper,other),"x").phase,"done");
    }
  });
}
