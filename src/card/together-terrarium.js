const TerrariumPlay = (({turn,side,done,miss}) => ({
  gecko: {
    start:"Which lens shall we fill?",
    open:(route,layout)=>({phase:"roll",drop:2,specks:layout^route ? [0,3] : [1,4]}),
    play:r=>{
      if (r.phase === "focus") return turn("A wing! Switch lenses for the rest.","Wide|Close",
        i=>i===r.route ? miss("Try the other lens.") : done());
      return turn("Roll into the bright specks.","Left|Right",i=>{
        const drop = r.drop + (i ? 1 : -1);
        if (drop < 0 || drop > 4) return miss("Glass edge. Roll back.");
        const specks = r.specks.filter(x=>x!==drop);
        return {drop,specks,phase:specks.length ? "roll":"focus"};
      });
    },
  },
  tarantula: {
    start:"How shall we string the stones?",
    open:(route,layout)=>({phase:"thread",feet:[],test:layout}),
    play:r=>{
      if (r.phase === "thread") return turn(((r.feet.length^r.layout) ? "Right" : "Left")+" stone to which foot?", "Left|Right",
        i=>({feet:[...r.feet,i],phase:r.feet.length ? "pluck":"thread"}));
      if (r.phase === "pluck") return turn("Pluck a stone to test the silk.","Left|Right",i=>({
        phase:"tension",test:i^r.layout,
      }));
      const wrong = r.feet.findIndex((foot,j)=>foot!==(j^r.route^r.layout));
      const felt = side(r.feet[r.test]);
      return turn("Tug on "+felt+" foot. "+(wrong<0 ? "Tie it off!" : r.route ? "Cross the lines." : "Uncross them."),
        "Flip L|Flip R|Tie",i=>{
          if (i===2) return wrong<0 ? done() : miss("Move the "+side(wrong^r.layout)+" strand.");
          return {test:i^r.layout,feet:r.feet.map((f,j)=>j===(i^r.layout) ? 1-f : f)};
        });
    },
  },
  tortoise: {
    start:"Where should the tunnel bend?",
    open:(route,layout)=>({phase:"dig",depth:0,bank:layout^route,blocked:false}),
    play:r=>{
      if (r.blocked) return turn("Spoil blocks the turn. Push aside.","Left|Right",
        i=>i===r.bank ? {blocked:false,phase:"dig",bank:1-i} : miss("Push to the "+side(r.bank)+" bank."));
      if (r.phase === "dig") return turn("Clear the "+(r.depth ? "bend." : "entrance."),"Scoop|Turn",
        i=>i ? (r.depth===2 ? done() : miss("A little more room first.")) :
          r.depth===2 ? miss("Room to turn now!") : {phase:"pile",depth:r.depth+1});
      return turn("Brace the "+side(r.bank)+" bank.","Left|Right",i=>i===r.bank ?
        {phase:"dig",bank:1-i} : {blocked:true});
    },
  },
  beardeddragon: {
    start:"What shape shall we cast?",
    open:(route,layout)=>({phase:"lamp",lamp:layout,tilt:1,pose:route}),
    play:r=>{
      if (r.phase==="lamp") return turn(r.pose ? "Move the lamp away for a bob." : "Bring the lamp close to wave.",
        "Near|Far",i=>({lamp:i,phase:i===r.pose ? "tilt":"lamp",miss:i!==r.pose,why:i ? "Too small. Bring it close." : "Too big. Move it back."}));
      if (r.phase==="swap") return turn("Now cast the other shadow.","Near|Far",
        i=>i===r.lamp ? miss("Move the lamp across.") : done({lamp:i,pose:i}));
      const target = (r.layout^r.pose)*2;
      return turn("Tilt toward the missing edge.","Left|Right",i=>{
        const tilt=Math.max(0,Math.min(2,r.tilt+(i?1:-1)));
        return tilt===target ? {tilt,phase:"swap"} : miss("The outlines don't meet.",{tilt});
      });
    },
  },
  ballpython: {
    start:"Which clue shall we try first?",
    open:(route,layout)=>({phase:"sample",target:layout+route,excluded:[]}),
    play:r=>{
      if (r.phase==="sample") return turn(r.route ? "Two warm spots. Check scent." : "Two scents. Check warmth.",
        "Flick|Bask",i=>i===r.route ? miss("Try the other sense.") : {phase:"hollows"});
      return turn("Which hollow has both clues?","Left|Middle|Right",i=>i===r.target ? done() :
        miss("Only one clue there.",{excluded:[...new Set([...r.excluded,i])]}));
    },
  },
}))(PlayTurns);
