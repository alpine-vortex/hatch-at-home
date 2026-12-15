const SkyPlay = (({turn,side,done,miss}) => ({
  bat: {
    start:"Which echo comes first?",
    open:(route,layout)=>({phase:"perch",distance:layout,direction:layout^route,ruled:0}),
    play:r=>{
      if(r.phase==="perch")return turn("Fly to the opposite perch.","Left|Right",
        i=>i===r.layout ? miss("Listen from across the gap.") : {phase:"echo"});
      if(r.phase==="echo") return turn("Send the other kind of ping.","Wide|Narrow",
        i=>i===r.route ? miss("Try the other ping.") : {phase:"pocket"});
      return turn("Find where both echoes meet.","Left|Middle|Right",i=>
        i===r.distance+r.direction ? done() : miss("Quiet. Try a different pocket.",{ruled:r.ruled | (1<<i)}));
    },
  },
  lunamoth: {
    start:"Which way shall we curl?",
    open:(route,layout)=>({phase:"tail",curl:route,flower:layout,inward:false,hits:0}),
    play:r=>turn(r.inward ? "Reverse to release the star." : "Cast toward the moonflower.",
      "Reverse|Cross",i=>{
        if (i) return {inward:!r.inward};
        const landing=r.curl^Number(r.inward);
        if (landing!==r.flower) return miss("Wide! Cross to pull it in.");
        return r.hits ? done() : {curl:1-r.curl,flower:1-r.flower,inward:false,hits:1};
      }),
  },
  owl: {
    start:"Which perch shall we try?",
    open:(route,layout)=>({phase:"look",height:route,angle:layout ? 2 : 0}),
    play:r=>{
      if(r.phase==="climb")return turn("The shadow passed "+(r.layout ? "below." : "above."),"High|Low",
        i=>i===r.layout ? {height:i,phase:"look"} : miss("Try the other branch."));
      return turn("Balance the feathers. Part the leaves.","Left|Right|Part",i=>{
        if (i===2) return r.angle!==1 ? miss("Turn until the feathers match.") :
          r.height===r.layout ? done() : {phase:"climb"};
        const angle=r.angle+(i ? 1 : -1);
        return angle<0 || angle>2 ? miss("Turn back toward the sound.") : {angle};
      });
    },
  },
  firefly: {
    start:"Which lantern shall we answer?",
    open:(route,layout)=>({phase:"signal",pattern:[route,layout,1-route],lit:[]}),
    play:r=>{
      if (r.phase==="edit") return turn("Match the new row. Flip one mark.","First|Middle|Last",
        i=>i===r.layout*2 ? done() : miss("Only the end mark changed."));
      return turn("Copy the row, one light at a time.","Dot|Bar",i=>{
        if (i!==r.pattern[r.lit.length])return miss("Look at the next unlit mark.");
        const lit=[...r.lit,i];
        return lit.length===3 ? {phase:"edit",lit,pattern:lit.map((v,j)=>j===r.layout*2?1-v:v)} : {lit};
      });
    },
  },
  opossum: {
    start:"What kind of bed shall we carry?",
    open:(route,layout)=>({phase:"leaves",stems:[],first:layout^route}),
    play:r=>{
      if (r.phase==="carry") return turn("Carry it home and open it up.","Nest|Unwrap",
        i=>r.home ? (i ? done() : miss("Home already. Unwrap it.")) :
          i ? miss("Keep it tucked until the nest.") : {home:true});
      return turn("Alternate the stems. Curl to test.","Left|Right|Curl",i=>{
        if(i===2){
          if(r.stems.length<2+r.route)return miss("One more leaf first.");
          const bad=r.stems.findIndex((s,j)=>s!==(r.first^(j%2)));
          return bad<0 ? {phase:"carry"} : miss("Loose stem! Turn it "+side(r.first^(bad%2))+".",
            {stems:r.stems.slice(0,bad)});
        }
        if(r.stems.length===2+r.route)return miss("Bundle full. Give it a curl.");
        return {stems:[...r.stems,i]};
      });
    },
  },
}))(PlayTurns);
