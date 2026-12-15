const PondPlay = (({turn,side,done,miss}) => ({
  treefrog: {
    start:"Where shall the second frog sit?",
    open:(route,layout)=>({phase:"bloom",seat:route,anchor:layout,flower:1,buds:0}),
    play:r=>{
      const target=(r.seat^r.anchor)*2;
      if (r.phase==="seat") return turn("Move the singer to the other pad.","Near|Far",
        i=>i===r.seat ? miss("That bud is open already.") : {phase:"bloom",seat:i});
      return turn("Slide the bud between the rings.","Left|Right",i=>{
        const flower=r.flower+(i ? 1 : -1);
        if (flower<0 || flower>2) return miss("Pad edge! Slide back.");
        if (flower!==target) return {flower};
        return r.buds ? done({flower,buds:2}) : {flower,buds:1,phase:"seat"};
      });
    },
  },
  axolotl: {
    start:"Which bubbles should move?",
    open:(route,layout)=>({phase:"pull",trio:route,striped:layout ? 0 : 4,flow:layout ? 1 : -1}),
    play:r=>turn(r.trio && r.striped===2 ? "Split the cluster at the rock." : "Pull the stripe through the arch.",
      "Pull|Split|Reverse",i=>{
        if (i===2) return {flow:-r.flow};
        if (i===1) return r.trio && r.striped===2 ? {trio:0} : miss("Split at the middle rock.");
        const striped=r.striped+r.flow;
        if (striped<0 || striped>4) return miss("Stuck! Reverse the current.");
        if (r.trio && r.striped===2) return miss("Too wide. Split at the rock.");
        return striped===(r.layout ? 3 : 1) ? done({striped}) : {striped};
      }),
  },
  pondturtle: {
    start:"Board which end of the log?",
    open:(route,layout)=>({phase:"tip",weight:route,snag:layout,passed:0}),
    play:r=>turn("Lift the "+side(r.snag)+" end over the snag.","Left|Right|Loose",i=>{
      if (i!==2) return {weight:i};
      if (r.weight===r.snag) return miss("Still caught. Step to the other end.");
      return r.passed ? done() : {snag:1-r.snag,passed:1};
    }),
  },
  duckling: {
    start:"Which edge shall we explore?",
    open:(route,layout)=>({phase:"peek",leaf:layout,stem:route ? 2 : 0,seen:false}),
    play:r=>turn(!r.seen ? "Tip up to find the stem." : "Line up the leaf with its stem.",
      "Tip|Slide|Match",i=>{
        if(i===2) return !r.seen ? miss("Take a look below first.") :
          r.leaf===r.stem ? done() : miss("Follow the ripple to the stem.");
        return {seen:r.seen || i===0,leaf:(r.leaf+(i ? 2 : 1))%3};
      }),
  },
  beaver: {
    start:"Which leak shall we mend first?",
    open:(route,layout)=>({phase:"seal",leak:route,bank:layout,fixed:0}),
    play:r=>turn(r.phase==="pack" ? "I’ll brace it. Pack the edges." :
      r.leak ? "A narrow leak needs a plug." : "Bridge the wide gap.","Stick|Mud|Pack",i=>{
        if(r.phase==="pack")return i!==2 ? miss("Washed loose! Fit it again.",{phase:"seal"}) :
          r.fixed ? done() : {phase:"seal",fixed:1,leak:1-r.leak,bank:1-r.bank};
        if(i!==r.leak)return miss(r.leak ? "Try a mud plug." : "Too wide. Try the branch.");
        return {phase:"pack"};
      }),
  },
}))(PlayTurns);
