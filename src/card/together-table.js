// Small diagrams use the same 100 × 100 coordinate system as the LCD.
// Reserve the top for the instruction, the left for the pet and the bottom
// for the two or three fixed hit targets. No clue depends on movement.
function togetherTable(box, r, {part,token,toy,actor,motion,kit,prop,stage},gesture) {
  const left = 39, right = 85, at = i => i ? right : left;
  const xs = [39,62,85], row = (fn,n=3) => Array.from({length:n},(_,i)=>fn(i));
  const find = (name,x,y=48,w=14,angle=0)=>token(box,toy(name),x,y,w,angle);
  const mark = (type,x,y,w=10,h=12,text="")=>{
    const el=part(box,"play-mark "+type,x,y);
    el.style.width=w+"%";
    el.style.height=h+"%";
    el.textContent=text;
    return el;
  };
  const ring=(x,y,w=15,active=false)=>mark("ring"+(active?" hot":""),x,y,w,w);
  const dot=(x,y,hot=false)=>mark("dot"+(hot?" hot":""),x,y,6,8);
  const bar=(x,y,w=17,angle=0)=>{const el=mark("rod",x,y,w,5);el.style.rotate=angle+"deg";return el;};
  const flag=(x,y,txt)=>mark("flag",x,y,11,12,txt);
  const {gift,alternate,detail}=kit;
  const piece=(name,x,y,w,angle=0)=>token(box,prop(name),x,y,w,angle);
  if(r.id!=="kitten" && r.id!=="octopus"){
    const looking = r.miss || (r.id==="duckling" && !r.seen);
    const pet=actor(box,looking ? "head":"work",17,46,27);
    if(!r.miss)gesture(pet);
  }
  switch(r.id){
    case "gecko":
      bar(61,58,56);
      row(i=>dot(35+i*13,58,r.specks.includes(i)),5);
      for(const i of r.specks)piece(detail,35+i*13,43,11);
      if(r.specks.length)piece(alternate,35+r.drop*13,46,r.route?12:17);
      if(!r.specks.length)find("nightsky_nighthawkfeather",35+r.drop*13,44,15);
      ring(35+r.drop*13,46,r.route?18:26,true);
      break;
    case "tarantula":
      for(const i of [0,1]){
        piece(detail,at(i),58,14);
        dot(at(i),33,i===r.feet[r.test]);
        const foot=r.feet[i^r.layout];
        if(foot!=null){
          const line=bar((at(i)+at(foot))/2,45,foot===i?18:50,foot===i?90:i?23:-23);
          if(r.test===(i^r.layout))line.classList.add("hot");
        }
      }
      break;
    case "tortoise":
      row(i=>mark(i<r.depth?"hole":"sand",xs[i],r.route?38+i*9:50,19,16));
      piece(detail,at(r.bank),52,16);
      piece(gift,r.blocked?62:at(r.bank),r.blocked?48:35,15);
      flag(at(r.bank),58,"↑");
      break;
    case "beardeddragon":
      piece(gift,r.lamp?39:51,46,18);
      piece(alternate,75,47,26);
      piece(detail,75,46,r.lamp?13:21,(r.tilt-1)*25);
      flag((r.layout^r.pose)?89:60,35,"✦");
      break;
    case "ballpython":
    case "bat": {
      const bat=r.id==="bat";
      const both=bat ? r.phase==="pocket":r.phase==="hollows"||r.phase==="coax";
      row(i=>{
        const x=xs[i],target=bat ? r.distance+r.direction : r.target;
        const wide=bat ? r.distance : (target+1)%3;
        const near=bat ? r.direction : (target+2)%3;
        const one=bat ? i>=wide && i<=wide+1 : i!==wide;
        const two=bat ? (near ? i!==wide:i!==wide+1) : i!==near;
        piece(bat?alternate:detail,x,54,17);
        if(one && (both || !r.route))piece(gift,x-5,41,11);
        if(two && (both || r.route))piece(bat?detail:alternate,x+5,41,11);
        if(bat ? r.ruled & (1<<i) : r.excluded.includes(i))flag(x,48,"×");
      });
      if(bat && !both)flag(at(r.layout),32,"↓");
      break;
    }
    case "kitten": {
      // Keep the toy visible beside the reaching paw, even without motion.
      const fold=i=>i?79:21, paw=r.paw?65:35;
      mark("quilt",50,55,76,16);
      const cat=actor(box,r.hidden?"work":"invite",paw,43,29);
      if(!r.fold)cat.style.transform="translate(-50%,-50%) scaleX(-1)";
      if(r.hidden)piece(gift,fold(r.fold),48,17);
      else find("hearth_toymouse",fold(r.fold),48,17);
      if(!r.miss)motion(cat,[{left:"50%"},{left:paw+"%"}],380);
      break;
    }
    case "bunny":
      piece(alternate,at(r.mat??r.foot),57,21);
      if(r.mat!=null)piece(detail,at(r.mat),47,12);
      piece(gift,62,r.obstacle?53:45,19,r.obstacle?38:-52);
      flag(at(r.foot^r.obstacle),38,"↓");
      break;
    case "corgi":
      piece(detail,62,50,25);
      if(r.blocked)piece(alternate,at(r.gate),35,15);else flag(at(r.gate),34,"⇧");
      r.sheep.forEach((x,i)=>piece(gift,xs[x]+(x===1?(i?6:-6):0),48+i*4,13));
      flag(at(r.dog),60,r.dog?"‹":"›");
      break;
    case "hamster":
      bar(61,48,29);ring(48,48,11);ring(74,48,11);
      piece(alternate,61,r.bend?54:39,18,r.bend?180:0);
      piece(detail,85,55,19);
      row(i=>piece(gift,33+i*6,42+i*9,11),r.load);
      row(i=>piece(gift,83+i*6,45+i*9,11),r.tray);
      break;
    case "ferret":
      for(const i of [0,1]){
        bar(r.layout?xs[1]:at(i),47,r.layout?43:17,r.layout?(i?24:-24):90);
        piece(gift,at(i),57,15);
        if(r.hint && (r.cuff^r.layout)===i)piece(detail,at(i),44,14);
      }
      find(r.phase==="seek"?"hearth_button":"hearth_lostsock",at(r.cuff),34,14);
      break;
    case "otter":
      piece(r.stone?alternate:gift,62,r.stone?35:57,r.stone?13:19);
      if(r.opened)piece(detail,62,47,20,r.seam?180:0);
      else find("tidepool_scallopshell",62,47,20,r.seam?180:0);
      dot(62,r.seam?40:54,true);
      if(r.opened)find("tidepool_pearl",82,48,14);
      break;
    case "octopus": {
      const grip=r.role===1;
      // The two drawings already include the reaching arms. Bring the
      // base or lid to that tip, keeping the alignment marks unobscured.
      const [baseX,lidX,lidY]={
        baby:[40,44,42], child:[37,41,44], teen:[35,40,46], adult:[36,40,45],
      }[stage];
      const pet=actor(box,grip?"invite":"work",grip?baseX:lidX,grip?45:lidY,36);
      pet.classList.add(grip?"grip":"twist");
      piece(gift,60,50,26).classList.add("jar");
      const lid=piece(r.phase==="lid"?alternate:detail,60,37,r.phase==="lid"?23:19);
      lid.classList.add("lid");
      if(r.aligned)flag(82,36,"↑");
      else if(grip)flag(82,36,"↻");
      else flag(82,36,"Ⅱ");
      dot(60+(r.base?6:-6),53,true);
      dot(60+((r.base^Number(!r.aligned))?6:-6),37);
      if(!r.miss){
        motion(lid,[{rotate:grip?"-16deg":"16deg"},{}],490);
        motion(pet,grip?[{scale:"1.04 .92"},{}]:[{rotate:"-9deg"},{}],490);
      }
      break;
    }
    case "seal":
      for(const i of [0,1]){
        const x=at(i);
        row(n=>ring(x,48,7+n*(i===r.flow?8:4)),3);
        piece(r.stale===i?alternate:gift,x,48,14);
        if(r.stale===i)flag(x,48,"×");
      }
      piece(detail,62,48,12);
      break;
    case "hermitcrab":
      r.sizes.forEach((size,i)=>{
        const filled=r.lead?size>3-r.placed:size<=r.placed;
        piece(filled?detail:r.route?alternate:gift,xs[i],46,17);
        if(r.openings & (1<<i))flag(xs[i],55,filled?"✓":String(size));
      });
      break;
    case "puffin": {
      row(i=>mark("cell",37+i*16,50,15,18),4);
      flag(r.hinge?85:37,33,"H");
      flag(r.hinge?37:85,33,"T");
      const fish=(size,x,y)=>piece(size===2?gift:alternate,x,y,size*14);
      fish(r.sizes[r.fish.length],61,33).classList.add("fish","next");
      r.fish.forEach((x,i)=>fish(r.sizes[i],37+16*x+8*(r.sizes[i]-1),50).classList.add("fish"));
      break;
    }
    case "treefrog":
      ring(xs[r.anchor*2],48,18,true);
      ring(xs[(r.seat^r.anchor)*2]+(r.seat^r.anchor?-6:6),48,27);
      piece(gift,xs[(r.seat^r.anchor)*2],36,12);
      piece(alternate,xs[r.anchor*2],53,20);
      piece(detail,xs[r.flower],49,14);
      if(r.buds)find("pond_lilycrown",62,34,12);
      break;
    case "axolotl":
      piece(detail,62,54,17);
      ring(r.layout?76:48,47,20,true);
      if(r.trio)for(const d of [-1,1])piece(alternate,34+r.striped*14+d*5,40,9);
      piece(gift,34+r.striped*14,50,13);
      flag(62,36,r.flow>0?"→":"←");
      break;
    case "pondturtle":
      piece(detail,at(r.snag),55,15);
      const log=piece(gift,62,48,53,r.weight?14:-14);
      log.style.height="32%";
      log.style.objectFit="fill";
      dot(at(r.weight),51,true);
      piece(alternate,at(1-r.weight),37,14);
      break;
    case "duckling":
      bar(62,45,62);
      piece(gift,xs[r.leaf],39,17,62);
      if(r.seen){
        piece(alternate,xs[r.stem],49,12);
        piece(detail,xs[r.stem],58,11);
      }
      break;
    case "beaver":
      for(const i of [0,1]){
        piece(detail,at(i),47,28);
        if(i===r.bank)mark("water",at(i),47,r.leak?10:19,27).style.zIndex=2;
      }
      if(r.phase==="pack")piece(r.leak?alternate:gift,at(r.bank),47,18);
      break;
    case "lunamoth":
      bar(56,48,25,r.inward?35:-28);bar(68,48,25,r.inward?-35:28);
      find("nightsky_moonflower",at(r.flower),56,18);
      piece(detail,at(r.curl^Number(r.inward)),36,15);
      break;
    case "owl":
      bar(62,r.height?55:39,55);
      for(const i of [0,1])piece(detail,at(i),47+(r.angle-1)*(i?9:-9),16,i?0:90);
      piece(alternate,62,45,18);
      break;
    case "firefly":
      piece(detail,29,35,10);
      r.pattern.forEach((v,i)=>piece(v?alternate:gift,xs[i],38,v?19:10));
      r.lit.forEach((v,i)=>mark("signal hot",xs[i],56,v?17:7,9));
      for(const i of [0,2])if(r.fixed&(1<<i))flag(xs[i],70,"✓");
      break;
    case "opossum":
      if (r.phase==="carry")piece(detail,62,48,20).classList.add("front");
      if (r.home)mark("quilt",62,52,58,18);
      row(i=>flag(xs[i],37,(r.first^(i%2))?"→":"←"),r.lead?3-r.route:2+r.route);
      r.stems.forEach((v,i)=>piece(r.route?alternate:gift,xs[i],53,16,v?45:-135));
      break;
  }
}
