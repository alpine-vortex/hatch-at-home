const HearthPlay = (({turn,side,done,miss}) => ({
  kitten: {
    start:"What's under the quilt?",
    open:(route,layout)=>({phase:"tease",fold:layout,hidden:route,paw:1-layout}),
    play:r=>{
      if(r.phase==="tease")return turn(r.hidden ? "Lift the quilt or slide the lump." : "Tuck the mouse in or slide it.",
        "Peek|Hide|Slide",i=>{
          if(i===r.hidden)return miss(i ? "Already tucked in. Try Peek." : "I see it! Try Hide.");
          // The kitten springs to the last place the toy moved.
          const fold=i===2 ? 1-r.fold : r.fold;
          return {phase:"lure",fold,hidden:i===2 ? r.hidden : i,paw:fold};
        });
      if(r.phase==="lure")return turn(r.route ? "Which fold gets the lump?" : "Where should the mouse peek out?",
        "Left|Right",i=>({phase:"paws",fold:i,hidden:r.route}));
      const near=r.paw===r.fold;
      return turn(!near ? "Slide it back to my paws." : r.hidden ? "Let me settle on the lump." : "Make the mouse twitch!",
        "Wiggle|Still|Slide",i=>{
          if(i===2)return {fold:1-r.fold};
          if(!near)return miss("Out of reach. Slide it closer.");
          if(i!==r.hidden)return miss(r.hidden ? "Too wiggly! Hold still." : "One wiggle and I'll pounce!");
          return done({ending:r.hidden ? "curl" : "catch"});
        });
    },
  },
  bunny: {
    start:"Set up a roll for two jumps.",
    open:(route,layout)=>({phase:"land",obstacle:route,foot:layout}),
    play:r=>{
      if (r.phase==="flip") return turn("Flip the roll for the way back.","Hoop|Rail",
        i=>i===r.obstacle ? miss("Try the other shape.") : {phase:"land",obstacle:i});
      const landing=r.foot^r.obstacle;
      return turn((r.foot ? "Right" : "Left")+" foot! Catch the twist.","Left|Right",
        i=>i!==landing ? miss("Short hop! Mat goes "+side(landing)+".",{mat:i}) :
          r.obstacle===r.route ? {phase:"flip",mat:i} : done({mat:i}));
    },
  },
  corgi: {
    start:"Which way around the flock?",
    open:(route,layout)=>({phase:"flank",dog:route,gate:layout^route,sheep:[0,2],blocked:false}),
    play:r=>turn(r.blocked ? "Gate shut. Nudge both to the rug." : "Close the gate or circle the flock.",
      "Left|Right|Gate",i=>{
        if(i===2) return r.blocked ? miss("Gate closed. Pick a flank.") : {blocked:true};
        const sheep=r.sheep.slice();
        if(sheep[i]===1) return miss("Already home. Try the other side.");
        if(i===r.gate && !r.blocked) return miss("A stray! Block the gate.",{dog:i});
        sheep[i]=1;
        const next={dog:i,sheep};
        return sheep.every(x=>x===1) ? done(next) : next;
      }),
  },
  hamster: {
    start:"Carry two together or one at a time?",
    open:(route,layout)=>({phase:"pipe",load:route ? 1 : 2,tray:0,bend:layout}),
    play:r=>{
      if (r.phase==="unload") return turn("A cheekful for the tray.","Empty|Return",i=>{
        if (i) return r.load ? miss("Empty your cheeks first.") : {phase:"pipe",load:1,bend:1-r.bend};
        if (!r.load) return miss("Go back for the last seed.");
        const next={load:r.load-1,tray:r.tray+1};
        return r.tray===1 ? done(next) : next;
      });
      return turn("Only one fits the short pipe.","Short|Bend|Drop",i=>{
        if(i===2) return r.load===2 ? {load:1} : miss("Keep the last seed.");
        if(!i && r.load===2) return miss("Cheeks full! Drop one or detour.");
        return {phase:"unload",path:i};
      });
    },
  },
  ferret: {
    start:"Who hides the sock first?",
    open:(route,layout)=>({phase:route ? "seek":"hide",cuff:layout,role:route}),
    play:r=>{
      if (r.phase==="hide") return turn("Tuck a sock under a cuff.","Left|Right",
        i=>({phase:"tube",cuff:i}));
      const target=r.cuff^r.layout;
      return turn(r.phase==="seek" ? "Trace the bulge. Lift a cuff." : "Lead me through the tube.",
        "Left|Right",i=>{
          if (i!==target) return miss("Empty! Follow the open link.",{hint:true});
          return r.role!==r.route ? done() : {phase:r.role ? "hide":"seek",role:1-r.role,cuff:1-r.cuff,hint:false};
        });
    },
  },
}))(PlayTurns);
