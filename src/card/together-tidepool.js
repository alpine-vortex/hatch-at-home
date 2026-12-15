const TidepoolPlay = (({turn,side,done,miss}) => ({
  otter: {
    start:"Rock below or pebble above?",
    open:(route,layout)=>({phase:"crack",seam:layout,stone:route,opened:0}),
    play:r=>turn(r.seam===r.stone ? "Seam aligned. Let me tap!" : "Turn the seam toward the stone.",
      "Rotate|Tap",i=>{
        if (!i) return {seam:1-r.seam};
        if (r.seam!==r.stone) return miss("A dull thud. Rotate the shell.");
        return r.opened ? done({opened:2}) : {opened:1,seam:1-r.seam};
      }),
  },
  octopus: {
    start:"Who steadies the jar?",
    open:(route,layout)=>({phase:"lid",role:route,aligned:false,base:layout}),
    play:r=>turn(r.aligned ? "Marks match. Lift the tab!" :
      r.role ? "I’ll grip. Give it a turn." : "Hold still while I turn.",
      "Hold|Turn|Lift",i=>{
        if (i===2) {
          if(!r.aligned) return miss("Line up both marks first.");
          return r.phase==="lid" ? {phase:"stopper",role:1-r.role,aligned:false,base:1-r.base} : done();
        }
        if (i!==r.role) return i ? miss("Both spun. Hold the base.",{base:1-r.base}) : miss("Both holding! Your turn.");
        return {aligned:!r.aligned};
      }),
  },
  seal: {
    start:"Follow the fork or cut ahead?",
    open:(route,layout)=>({phase:"wake",flow:layout,forks:0,stale:null}),
    play:r=>{
      const fresh=r.flow^r.route;
      return turn(r.route ? "Predict the opposite edge." : "Follow the widening rings.","Left|Right",i=>{
        if(i!==fresh) return miss("Old trail. Try the unbroken wake.",{stale:i});
        const next={flow:1-r.flow,forks:r.forks+1,stale:null};
        return r.forks===1 ? done(next) : next;
      });
    },
  },
  hermitcrab: {
    start:"Which spare shells shall we try?",
    open:(route,layout)=>({phase:"tip",sizes:layout^route ? [2,3,1] : [3,1,2],openings:0,placed:0}),
    play:r=>turn(r.phase==="tip" ? "Tip all three to see their sizes." :
      ["Small goes first.","Now find the middle size.","Last home for the big crab."][r.placed],
      "Left|Middle|Right",i=>{
        if(r.phase==="tip"){
          if(r.openings & (1<<i))return miss("Already open. Try another.");
          const openings=r.openings | (1<<i);
          return {openings,phase:openings===7 ? "fit":"tip"};
        }
        if(r.sizes[i]!==r.placed+1)return miss("Wrong fit. Try another opening.");
        return r.placed===2 ? done({placed:3}) : {placed:r.placed+1};
      }),
  },
  puffin: {
    start:"What goes in the bill first?",
    open:(route,layout)=>({phase:"load",sizes:route ? [1,1,2] : [2,1,1],fish:[],hinge:layout}),
    play:r=>{
      // Each end owns two cells. The first short fish slides in one notch.
      // Splitting the shorts leaves no intact pair until the puffin shifts them.
      const size=r.sizes[r.fish.length];
      const free=x=>r.fish.every((at,j)=>x+size<=at || x>=at+r.sizes[j]);
      const slot=edge=>{
        const outer=edge ? 3 : 0, inner=edge ? 2 : 1;
        if(size===2)return [edge*2].find(free);
        if(!r.fish.length)return inner;
        return [outer,inner].find(free);
      };
      const split=size===2 && slot(0)==null && slot(1)==null;
      const prompt=split ? "Split catch! Shift to free a pair." :
        size===2 ? "Fit a long fish at one end." : "Pick an end for a short fish.";
      return turn(prompt,"Hinge|Tip|Shift",i=>{
        if(i===2){
          if(!r.fish.length)return miss("Place a fish first.");
          const packed=r.sizes.slice(0,r.fish.length);
          let from=r.fish.includes(0) ? 4-packed.reduce((a,b)=>a+b) : 0;
          const fish=packed.map(width=>{const x=from;from+=width;return x;});
          return {fish};
        }
        const x=slot(i^r.hinge);
        if(x==null)return miss(split ? prompt : "That end is full. Try the other.");
        const fish=[...r.fish,x];
        return fish.length===3 ? done({fish}) : {fish};
      });
    },
  },
}))(PlayTurns);
