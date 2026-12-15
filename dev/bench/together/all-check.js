// Exercise real mounted buttons, including an undo, both routes and an
// invitation after leaving the world. Each process opens one engine.
const {pathToFileURL}=require("node:url");
const assert=require("node:assert/strict");
const solve=require("./solve"), R=require("./rules");
const [engine,index,age="adult",only]=process.argv.slice(2);
(async()=>{
  const browser=await require("playwright")[engine].launch();
  try {
    const p=await browser.newPage({viewport:{width:300,height:810},offline:true,hasTouch:true,reducedMotion:"reduce"});
    p.setDefaultTimeout(5000);
    const errors=[];
    p.on("pageerror",e=>errors.push(e.stack?.slice(0,250)));
    p.on("requestfailed",req=>errors.push(req.url().split("/").pop().slice(0,60)));
    await p.goto(pathToFileURL(index).href);
    await p.waitForFunction(()=>!!window.pair);
    await p.evaluate(()=>pair.ready);
    for(const world of Object.keys(R.worlds.catalog.worlds)){
      if(only && world!==only)continue;
      await p.evaluate(([a,w])=>pair.mount(a,w),[age,world]);
      assert.equal(await p.locator("article").count(),5);
      const play=async key=>p.evaluate(k=>Object.values(pair.pets).forEach(pet=>pet.s.buttons[k].click()),key);
      const art=async()=>p.evaluate(async()=>{
        for(const {s} of Object.values(pair.pets)){
          for(const img of s.screen.querySelectorAll(".together-layer img,.together-game img,.together-offer img"))
            await img.decode();
        }
      });
      await art();
      // Decode the actual scene actor for every role, including roles a
      // particular winning route might skip. An idle fallback fails here.
      await p.evaluate(async age=>{
        for(const [id,pet] of Object.entries(pair.pets)){
          const {s}=pet;
          if(s.drawn!==age)throw Error(id+" stage mismatch");
          for(const [role,frame] of Object.entries(s.species.together.art)){
            const img=pet.show(role);
            await img.decode();
            const grounded=id==="bird" && role==="body";
            if(!img.src.includes("/"+age+"_"+(grounded?"pat_2":frame)+".png"))
              throw Error(id+" "+age+" "+role+" fallback");
            if(role==="lights")pet.card._drapeHide(s);
          }
          pet.rest();
        }
      },age);
      for(const z of ["head","body","toss"]){
        await p.evaluate(z=>Object.values(pair.pets).forEach(pet=>z==="toss"?pet.toss():pet.touch(z)),z);
        await art();
      }
      for(const k of ["feed","clean","lights","lights"]){
        await play(k);
        await p.waitForFunction(()=>Object.values(pair.pets).every(({s})=>!s.scene));
        if(k!=="lights"){
          await p.waitForFunction(()=>Object.values(pair.pets).every(({s})=>s.screen.querySelector(".together-offer")));
          await p.evaluate(()=>Object.values(pair.pets).forEach(({s})=>s.screen.querySelector(".together-offer").click()));
        }
        await art();
      }
      assert.ok(await p.evaluate(()=>Object.values(pair.pets).every(({s,calls})=>
        !s.asleep && calls.join()==="feed,clean,lights,lights")));
      if(world==="woodland")continue;
      await p.waitForFunction(()=>Object.values(pair.pets).every(({card,s})=>card._freeBody(s)));
      for(const id of R.worlds.catalog.worlds[world].pets){
        const paths=[0,1].map(i=>solve(id,i,i));
        const issues=await p.evaluate(async ([id,paths])=>{
          const pet=pair.pets[id],{card,s}=pet,root=card.shadowRoot;
          card.closest("article").scrollIntoView();
          const issues=[];
          const check=(test,msg)=>{if(!test)issues.push([id,pet.round?.phase,msg])};
          const press=i=>card._modeButtons(s)[i].click();
          pet.join();
          for(const [route,path] of paths.entries()){
            for(const [n,key] of path.entries()){
              const i=WorldRounds.choices.indexOf(key)+(n?2:0);
              const dock=s.activity.panel.querySelector('.dock[data-slot="'+i+'"]');
              if(!dock)throw Error(id+" "+pet.round.phase+" missing "+i);
              const rect=dock.getBoundingClientRect();
              check(rect.width>=44 && rect.height>=44 && root.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)===dock,"target");
              check(dock.clientWidth>=dock.scrollWidth-1 && dock.clientHeight>=dock.scrollHeight-1,"clipped "+dock.textContent);
              const header=s.activity.panel.querySelector("header");
              check(header.scrollWidth<=header.clientWidth+1,"prompt");
              if(!n){
                press(i);press(5);
                check(pet.round.phase==="choose","undo");press(i);
              }else dock.click();
              const r=pet.round, panel=s.activity.panel;
              if(id==="octopus" && r.phase!=="done"){
                const pet=panel.querySelector(".together-actor");
                const target=panel.querySelector(r.role?".piece.jar":".piece.lid");
                check(pet.dataset.pose===(r.role?"invite":"work") && !panel.querySelector(".arm"),"role pose");
                const a=pet.getBoundingClientRect(), b=target.getBoundingClientRect();
                check(a.right>b.left && a.top<b.bottom && a.bottom>b.top,"pet contact");
              }
              if(id==="kitten" && r.phase==="done"){
                check(!!panel.querySelector(route?".quilt.tucked":".piece.caught"),"ending");
                check(panel.querySelector(".together-actor")?.dataset.pose===(route?"lights":"work"),"ending pose");
              }
              if(id==="puffin" && r.phase!=="done"){
                check(panel.querySelectorAll(".fish:not(.next)").length===r.fish.length,"placed fish");
                check(!!panel.querySelector("img.fish.next"),"incoming fish");
                check(!!panel.querySelector(".landing-ledge")===["baby","teen"].includes(s.drawn),"single ledge");
              }
              await Promise.all([...s.activity.panel.querySelectorAll("img")].map(img=>img.decode()));
            }
            check(pet.status==="saved" && pet.view.outcome==="AB"[route] && pet.view.revision===route+1,"result");
            if(!route)press(6);
            else press(4);
          }
          return issues;
        },[id,paths]);
        assert.deepEqual(issues,[]);
      }
      await p.evaluate(()=>document.querySelector("#compare button:last-child").click());
      await art();
      assert.ok(await p.evaluate(()=>Object.values(pair.pets).every(({s,view})=>
        s.screen.querySelector(".keepsake")?.dataset.route==="1" && view.revision===2)));
      assert.deepEqual(errors,[]);
      console.log(engine,age,world,"passed");
    }
    assert.deepEqual(errors,[]);
  }catch(e){throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
