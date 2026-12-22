// Each kit supplies fallback finds and gesture names. The species art overrides
// the finds only when the active slide needs an illustration.
const WorldScenes = (() => {
  const leaf="pond_willowleaf", stone="nightsky_moonstone", drop="terrarium_dewdrop";
  const star="nightsky_paperstar", twig="terrarium_curledbark", seed="terrarium_seedpod";
  const feather="woodland_jayfeather", dust="nightsky_stardust", fern="terrarium_pressedfern";
  const spool="hearth_spool", ribbon="hearth_ribbon", sock="hearth_lostsock", roll="hearth_thimble";
  const pearl="tidepool_pearl", shell="tidepool_scallopshell", glass="tidepool_blueseaglass";
  const kits = {};
  function kit(id,gift,alternate,meal,wash,eat,rinse,head,body,toss,invite) {
    kits[id]={gift,alternate,meal,wash,eat,rinse,head,body,toss,invite};
  }
  kit("gecko",drop,stone,dust,drop,"Slide speck","Touch glint","blink","flick","bounce","Two specks behind the glass!");
  kit("tarantula",fern,"terrarium_crystalcluster",ribbon,dust,"Pluck silk","Lift fringe","tap","pluck","string","Which foot feels the tug?");
  kit("tortoise",twig,stone,leaf,stone,"Slide leaf","Tilt sand","reach","tuck","bury","A little room to turn?");
  kit("beardeddragon","nightsky_lantern",twig,seed,fern,"Nudge shadow","Open shade","wave","bob","shadow","Hold a light for my shadow?");
  kit("ballpython",dust,"terrarium_mosscrown",dust,fern,"Lift mote","Unroll mat","coil","stretch","scent","Can you find the warm spot?");
  kit("kitten","hearth_toymouse","hearth_knittedheart",ribbon,drop,"Roll cloth","Tap bead","knead","tap","unwind","Something moved under the quilt!");
  kit("bunny",spool,roll,fern,"pond_cattailfluff","Slide hay","Lift tuft","tilt","leap","hurdle","One roll, two jumps!");
  kit("corgi","hearth_button","hearth_knittedheart",ribbon,drop,"Open towel","Tap spray","lean","turn","circle","Two little strays off the rug.");
  kit("hamster",seed,"woodland_acorn",seed,dust,"Roll crumb","Clear dust","puff","turn","pipe","A delivery for the other tray!");
  kit("ferret",sock,"hearth_button",sock,ribbon,"Lift cloth","Tap tunnel","leap","dive","sleeve","A sock's gone missing.");
  kit("otter",stone,pearl,leaf,dust,"Unroll kelp","Tap glint","tuck","roll","balance","A shell with a hidden pattern.");
  kit("octopus","tidepool_bottle","hearth_button",pearl,stone,"Press ring","Stir sand","coil","stamp","jar","Hold the jar for me?");
  kit("seal",glass,drop,pearl,drop,"Tap bead","Tap spray","fan","tap","wake","My whiskers found a wake.");
  kit("hermitcrab","woodland_snailshell",shell,seed,shell,"Shift crumb","Brush rim","peek","pluck","knock","Two neighbours need a better fit.");
  kit("puffin","tidepool_gullfeather","tidepool_periwinkle",pearl,drop,"Tap glint","Tap spray","tap","tilt","ledge","Four spaces for three fish.");
  kit("treefrog","pond_lilyflower","pond_lilycrown",drop,"pond_frogbit","Tap mark","Touch splash","puff","leap","land","A bud between two voices.");
  kit("axolotl",drop,pearl,glass,dust,"Pull curl","Send mote","fan","float","pull","Can we scoop the striped bubble?");
  kit("pondturtle",twig,leaf,drop,glass,"Tap ripple","Tilt log","reach","paddle","tip","Hop aboard the log.");
  kit("duckling","pond_cattailfluff",leaf,feather,drop,"Turn feather","Tap spray","shake","flick","under","Who owns this floating leaf?");
  kit("beaver",twig,"woodland_acorncup",twig,stone,"Turn chip","Pack mud","stamp","knead","wedge","Water coming through!");
  kit("bat","nightsky_constellation","nightsky_fallenstar",twig,dust,"Tap ledge","Shake wing","tuck","swing","ping","Two echoes and a hidden moth.");
  kit("lunamoth","nightsky_moonflower",dust,fern,dust,"Move stem","Lift dust","stretch","fan","spin","A paper star on my ribbon.");
  kit("owl",feather,fern,twig,feather,"Touch shadow","Tap tuft","turn","puff","rustle","I heard a rustle. Look with me?");
  kit("firefly",star,"nightsky_lantern",dust,drop,"Touch mote","Move halo","blink","coil","light","A little light wants an answer.");
  kit("opossum",leaf,fern,seed,leaf,"Nudge crumb","Flip leaf","coil","peek","wrap","Help me bundle a bed?");
  const moves = {
    blink:[{top:68},{top:65}],flick:[{rotate:6},{rotate:-8},{rotate:4}],tap:[{top:69},{top:64},{top:69}],
    pluck:[{left:55},{left:46},{left:52}],reach:[{left:58,top:61}],tuck:[{top:71,scale:.87}],
    wave:[{rotate:-8},{rotate:12},{rotate:-6}],bob:[{top:58},{top:68}],coil:[{rotate:17,scale:.9},{rotate:-14}],
    stretch:[{left:55,scale:1.08}],knead:[{top:68,rotate:6},{top:64},{top:68,rotate:-6}],
    tilt:[{rotate:14}],leap:[{top:45,rotate:11},{top:55,rotate:-10}],lean:[{left:56,rotate:7}],
    turn:[{rotate:12},{rotate:-9}],puff:[{scale:1.09},{scale:.98}],dive:[{top:76},{top:53}],
    roll:[{rotate:38},{rotate:-21}],stamp:[{top:62},{top:70}],fan:[{rotate:5,scale:1.06},{rotate:-5}],
    peek:[{left:46,scale:.94},{left:55}],float:[{top:58,left:41}],paddle:[{left:54},{left:58,rotate:5}],
    shake:[{rotate:7},{rotate:-7},{rotate:5},{rotate:-5}],swing:[{rotate:15},{rotate:-15},{rotate:6}],
  };
  function create(id,age,h) {
    const {motion,part,actor,picture,token,dock,toy,maple,layer,prop,poses,kit}=h;
    const anchor=poses.anchor;
    const biteX=50+(poses.contact[0]-.5)*46.5, biteY=65+(poses.contact[1]-.5)*62;
    const tip=50+(anchor[0]-.5)*46.5;
    const eye=65+(anchor[1]-.5)*60;
    function play(el,name,dir=1,board=false) {
      // Keep the same species gestures in the small play area. Offset from
      // the actor's position so a reach never jumps across the board.
      const x=board?parseFloat(el.style.left):50, y=board?parseFloat(el.style.top):65;
      const distance=board ? .38 : 1;
      const frames=moves[name].map(({left,top,rotate,scale})=>({
        ...(left && {left:x+(left-50)*dir*distance+"%"}),
        ...(top && {top:y+(top-65)*distance+"%"}),
        ...(rotate && {rotate:rotate*dir+"deg"}),...(scale && {scale:String(scale)}),
      }));
      motion(el,[{},...frames,{}],board?540:820);
    }
    function show(el,key,side) {
      if(side==="l")el.style.transform="translate(-50%,-50%) scaleX(-1)";
      if(key==="invite"){
        picture(layer,prop(kit.gift),72,76,16);
        play(el,kit.head);
      } else if(key==="lights") {
        if(id==="bat" && el.dataset.custom){
          const hook={baby:46,child:37,teen:36,adult:36}[age];
          const peg=picture(layer,prop(kit.alternate),49,hook,21);
          el.before(peg);
        }else picture(layer,prop(kit.alternate),27,81,13);
      }
    }
    function touch(el,head,left) {
      const move=head?kit.head:kit.body;
      play(el,move,left?-1:1);
      if(["blink","pluck","stamp","fan","coil"].includes(move))
        part(layer,"glint",left?100-tip:tip,head?eye:78);
    }
    function care(key) {
      const eat=key==="feed";
      const el=picture(layer,prop(eat?kit.meal:kit.wash),eat?biteX:32,eat?biteY+4:69,13);
      motion(el,eat?[{left:"79%",top:"84%"},{}]:[{top:"85%"},{top:"54%"},{}],540);
      play(layer.querySelector(".together-actor"),eat?kit.head:kit.body);
    }
    function extra(pet,eat) {
      const src=prop(eat?kit.meal:kit.wash);
      const kind=eat?kit.head:kit.body;
      play(pet,kind);
      const item=picture(layer,src,eat?biteX+5:28,eat?biteY:67,16);
      const turns=["coil","roll","turn","flick","shake"].includes(kind);
      motion(item,[{left:"52%",top:"83%",rotate:turns?"-170deg":"-25deg"},
        {top:eat?"60%":"47%",rotate:turns?"35deg":"10deg"},{}],950);
      if(!eat && ["seal","duckling","puffin","corgi","hamster","lunamoth","axolotl"].includes(id))for(const j of [-1,1]) {
        const piece=picture(layer,src,29+j*10,54+j*9,8);
        motion(piece,[{left:"32%",top:"76%"},{}],760);
      }
    }
    // The board has the exact solved turn. A home visit has only the saved
    // approach and tier, so reconstruct a representative arrangement.
    function result(box, route, tier, r) {
      const {gift, alternate, detail, meal, wash} = kit;
      const piece = (name, x, y, w, angle = 0) => token(box, prop(name), x, y, w, angle);
      const find = (name, x, y, w, angle = 0) => token(box, toy(name), x, y, w, angle);
      const mark = (kind, x, y, w, height, angle = 0) => {
        const el = part(box, "play-mark " + kind, x, y);
        Object.assign(el.style, {width:w+"%", height:height+"%", rotate:angle+"deg"});
        return el;
      };
      const beam = (x, y, w, angle = 0) => mark("rod", x, y, w, 8, angle);
      const ring = (x, y, w, height = w) => mark("ring hot", x, y, w, height);
      const shine = (x, y) => part(box, "glint", x, y);
      const side = i => i ? 76 : 24;
      switch (id) {
        case "gecko": {
          const lens = 21+(r?.drop ?? (route ? 3 : 1))*14;
          beam(50,71,87);
          if (!route) mark("lens-arc",lens,49,48,43);
          else ring(lens,49,35,51);
          piece(alternate,lens,49,route ? 31 : 32,route ? 0 : -24);
          piece(detail,lens-7,46,12);
          if (tier >= 2) piece(detail,lens+9,55,10);
          if (tier === 3) find("nightsky_nighthawkfeather",lens,35,20,-25);
          break;
        }
        case "tarantula":
          for (const i of [0,1]) {
            const x=side(i);
            beam(route ? 50 : x,52,route ? 72 : 53,route ? (i ? -39 : 39) : 90);
            piece(detail,x,79,24);
            if (tier >= 2) piece(gift,x,25,19);
          }
          if (tier === 3) piece(alternate,50,52,19);
          break;
        case "tortoise":
          mark("sand",52,61,85,50,route ? -15 : 0);
          mark("hole",38,route ? 57 : 67,route ? 26 : 42,route ? 48 : 24,-13);
          piece(gift,route ? 56 : 40,route ? 42 : 52,37,route ? -25 : 0);
          if (tier >= 2) piece(detail,side(r?.bank ?? route),73,26);
          if (tier === 3) piece(alternate,74,39,15);
          break;
        case "beardeddragon":
          piece(alternate,69,53,route ? 51 : 34,route ? 0 : -19);
          piece(detail,64,49,route ? 40 : 29,r ? (r.tilt-1)*25 : route ? 21 : -21);
          if (tier >= 2) piece(gift,r?.lamp ? 27 : 40,78,26);
          if (tier === 3) shine(75,25);
          break;
        case "ballpython": {
          const x=28+(r?.target ?? (route ? 1 : 0))*22;
          piece(detail,54,70,72);
          if (route) ring(x,52,44,47);
          else beam(x+10,53,49,-22);
          piece(route ? alternate : gift,x,53,28,route ? 0 : -36);
          if (tier >= 2) piece(route ? gift : alternate,72,64,22);
          if (tier === 3) shine(x,30);
          break;
        }
        case "kitten":
          mark("quilt nest"+(route ? " tucked" : ""),50,61,86,47);
          if (route) piece(detail,61,52,31,-13);
          else find("hearth_toymouse",58,58,36).classList.add("caught");
          if (tier >= 2) piece(alternate,31,73,23);
          if (tier === 3) piece(gift,73,72,16);
          break;
        case "bunny":
          mark("sand",side(r?.mat ?? route),78,36,16);
          if (route) beam(50,59,58,-9);
          else ring(50,48,39,62);
          piece(gift,50,route ? 63 : 48,32,route ? 76 : -34);
          if (tier >= 2) piece(detail,side(r?.mat ?? route),68,20);
          if (tier === 3) piece(alternate,side(1-(r?.mat ?? route)),78,22);
          break;
        case "corgi": {
          // Both sheep reach the rug. The two ways around it leave them
          // side by side across the rug or one behind the other diagonally.
          const angle = route ? -36 : 0;
          mark("flock-path " + (route ? "left-flank" : "right-flank"),route ? 31 : 74,62,43,62);
          mark("quilt",53,65,80,36,angle);
          piece(detail,53,65,74,angle);
          piece(gift,route ? 64 : 31,route ? 46 : 63,28,-12);
          piece(gift,route ? 43 : 74,route ? 80 : 63,28,12);
          if (tier >= 2) {
            const gate = side(r?.gate ?? route);
            piece(alternate,gate,42,20,gate < 50 ? -21 : 21);
          }
          if (tier === 3) shine(route ? 26 : 56,36);
          break;
        }
        case "hamster": {
          // The pair spans the divider. The shuttled seeds stack in one
          // compartment, leaving the other half of the tray open.
          piece(detail,60,73,76,route ? -7 : 0);
          piece(gift,route ? 72 : 42,65,24,route ? 21 : -16);
          piece(gift,route ? 72 : 77,route ? 36 : 65,24,route ? -16 : 21);
          if (tier >= 2) {
            beam(26,40,35,route ? 40 : 0);
            piece(alternate,20,36,25,route ? 154 : 0);
          }
          if (tier === 3) shine(route ? 37 : 60,38);
          break;
        }
        case "ferret": {
          const x=side(r ? r.cuff^r.layout : route);
          beam(50,52,71,route ? -26 : 18);
          piece(gift,x,62,42,route ? -32 : 24);
          find(route ? "hearth_button" : "hearth_lostsock",x,route ? 41 : 65,route ? 25 : 23);
          if (tier >= 2) piece(detail,100-x,57,29);
          if (tier === 3) piece(alternate,50,38,16);
          break;
        }
        case "otter":
          piece(gift,51,route ? 74 : 69,route ? 36 : 62,route ? 18 : 0);
          piece(detail,50,51,46,r?.seam ? 180 : 0);
          if (route) piece(alternate,73,64,26);
          if (tier >= 2) find("tidepool_pearl",52,47,24);
          if (tier === 3) find("tidepool_scallopshell",26,68,22,-23);
          break;
        case "octopus":
          piece(gift,46,61,49).classList.add("jar");
          piece(route ? detail : alternate,route ? 74 : 53,route ? 65 : 34,34,route ? 5 : -39).classList.add("lid");
          if (tier >= 2) mark("dot hot",r?.base ? 55 : 37,53,10,11);
          if (tier === 3) piece(route ? alternate : detail,23,71,19);
          break;
        case "seal": {
          const x=side(r ? r.flow^1^route : route);
          ring(x,61,37,45);
          ring(route ? 52 : 100-x,route ? 34 : 56,route ? 51 : 25,29);
          piece(gift,x,61,28);
          if (tier >= 2) piece(detail,51,66,21,route ? 30 : -28);
          if (tier === 3) piece(alternate,100-x,54,18);
          break;
        }
        case "hermitcrab":
          for (const [i,size] of (r?.sizes ?? (route ? [2,3,1] : [3,1,2])).entries()) {
            mark("cell",20+30*i,67,28,29);
            piece(route ? alternate : gift,20+30*i,60,13+size*7,route ? 22 : -13);
          }
          if (tier >= 2) piece(detail,50,29,20);
          if (tier === 3) shine(78,33);
          break;
        case "puffin": {
          const sizes=r?.sizes ?? (route ? [1,1,2] : [2,1,1]);
          const slots=r?.fish ?? (route ? [1,0,2] : [0,2,3]);
          mark("sand",50,70,94,32);
          for (const i of [0,1,2,3]) mark("cell",17+i*22,60,22,38);
          slots.forEach((x,i) => {
            const fish=piece(sizes[i]===2 ? gift : alternate,17+x*22+11*(sizes[i]-1),60,22*sizes[i]);
            fish.classList.add("fish");
            if (!i) fish.classList.add("lead-fish");
          });
          if (tier >= 2) piece(detail,side(r?.hinge ?? route),29,26);
          if (tier === 3) shine(side(1-(r?.hinge ?? route)),30);
          break;
        }
        case "treefrog":
          for (const x of [route ? 21 : 34, route ? 79 : 66]) {
            ring(x,68,36,36);
            piece(alternate,x,67,40);
            piece(detail,x,50,26);
          }
          if (tier >= 2) piece(gift,side(r?.flower === 2 ? 1 : r ? 0 : route),35,22);
          if (tier === 3) find("pond_lilycrown",50,44,18);
          break;
        case "axolotl": {
          const x=r ? 20+r.striped*15 : route ? 62 : 44;
          piece(detail,47,73,52);
          ring(x,53,route ? 29 : 46,route ? 36 : 53);
          piece(gift,x,53,route ? 24 : 32);
          if (route) for (const d of [-1,1]) piece(alternate,x+d*19,42,18);
          if (tier >= 2) piece(wash,38,33,15);
          if (tier === 3) shine(76,29);
          break;
        }
        case "pondturtle":
          mark("water",51,70,91,38);
          piece(detail,side(r?.snag ?? route),67,25);
          piece(gift,50,59,80,route ? 14 : -14);
          if (tier >= 2) piece(alternate,side(route),43,24);
          if (tier === 3) ring(side(1-route),79,24,17);
          break;
        case "duckling": {
          const x=29+(r?.stem ?? route*2)*21;
          mark("water",51,48,92,24);
          piece(gift,x,41,38,route ? -31 : 62);
          beam(x,route ? 66 : 58,route ? 37 : 24,90);
          piece(alternate,x,route ? 83 : 66,route ? 32 : 22);
          if (tier >= 2) piece(detail,x+13,route ? 73 : 62,22);
          if (tier === 3) ring(100-x,48,23,13);
          break;
        }
        case "beaver":
          mark("water",50,63,93,56);
          for (const i of [0,1]) {
            const x=side(i);
            piece(detail,x,66,49);
            const first=i===(r?.layout ?? 0);
            const mud=first===Boolean(route);
            piece(mud ? alternate : gift,x,61,first ? 42 : 29,mud ? 0 : i ? 16 : -24);
          }
          // The first patch sits along the crest on the return visit.
          if (tier >= 2) piece(route ? alternate : gift,50,41,30,route ? 0 : 16);
          if (tier === 3) ring(50,83,24,15);
          break;
        case "bat": {
          const x=r ? 22+(r.distance+r.direction)*28 : route ? 67 : 40;
          ring(x,49,route ? 28 : 63,route ? 32 : 60);
          piece(alternate,x,51,33);
          if (tier >= 2) piece(detail,74,73,25);
          if (tier === 3) piece(gift,28,72,21);
          break;
        }
        case "lunamoth":
          beam(51,59,67,route ? 28 : -28);
          beam(51,59,46,route ? -32 : 32);
          piece(detail,side(route),43,31,route ? 26 : -26);
          find("nightsky_moonflower",side(r?.flower ?? 1-route),70,28);
          if (tier >= 2) piece(alternate,50,62,27);
          if (tier === 3) shine(50,30);
          break;
        case "owl":
          beam(50,route ? 68 : 42,74,route ? 6 : -9);
          piece(alternate,50,route ? 60 : 39,42);
          piece(detail,side(route),route ? 65 : 42,31,route ? 21 : -62);
          if (tier >= 2) piece(detail,side(1-route),route ? 65 : 42,23,route ? -12 : 31);
          if (tier === 3) piece(gift,side(r?.height ?? route),83,18);
          break;
        case "firefly": {
          const pattern=r?.pattern ?? (route ? [1,1,0] : [0,0,1]);
          beam(50,66,87);
          pattern.forEach((value,i) => {
            const x=22+28*i;
            mark("signal hot",x,63,value ? 24 : 9,13);
            if (tier >= 2) piece(value ? alternate : gift,x,39,value ? 26 : 16);
          });
          if (tier === 3) piece(detail,22+56*(r?.layout ?? 0),79,19);
          break;
        }
        case "opossum": {
          mark("quilt nest"+(route ? " tucked" : ""),51,67,88,39);
          const stems=r?.stems ?? (route ? [1,0,1] : [0,1]);
          stems.forEach((stem,i) => piece(route ? alternate : gift,
            50+(i-(stems.length-1)/2)*23,62,route ? 34 : 41,stem ? 42 : -136));
          if (tier >= 2) piece(detail,50,41,31);
          if (tier === 3) piece(wash,78,77,16);
          break;
        }
      }
    }
    function keepsake(box,route,tier,arrival) {
      const display = part(box,"outcome-display field-play");
      result(display,route,tier);
      if (arrival) play(actor(box,"work",43,64,43),route ? kit.body : kit.head);
    }
    function flight(box) {
      const kind=kit.toss;
      const pet=actor(box,"work",45,62,43);
      const end={
        bounce:[77,82],string:[74,58],bury:[74,85],shadow:[73,68],scent:[80,70],
        unwind:[81,79],hurdle:[45,83],circle:[63,81],pipe:[84,78],sleeve:[68,78],
        balance:[49,69],jar:[74,79],wake:[82,68],knock:[61,75],ledge:[71,72],
        land:[45,84],pull:[59,77],tip:[83,85],under:[66,58],wedge:[73,76],
        ping:[73,63],spin:[66,73],rustle:[79,48],light:[76,62],wrap:[68,79],
      }[kind];
      const [x,y]=end;
      if(["jar","pipe","sleeve","wrap","wedge","tip","bury"].includes(kind)){
        const support = {pipe:kit.alternate,wrap:kit.detail,wedge:kit.detail,bury:kit.alternate};
        picture(box,prop(support[kind] || kit.gift),69,79,27,kind==="tip"?25:0);
      }
      if(["string","unwind","scent","wake","pull","light","ping","circle"].includes(kind)){
        for(const i of [1,2,3]) {
          const dot=part(box,"glint",x-7*i,y+(i%2?6:-4));
          motion(dot,[{opacity:0},{opacity:1}],260*i);
        }
      }
      const item=picture(box,maple,x,y,16);
      if(["shadow","under","land","bury"].includes(kind))item.style.zIndex="-1";
      const bounce=kind==="bounce", spin=kind==="spin";
      motion(item,[{left:"16%",top:"73%",rotate:spin?"-520deg":"-80deg"},
        {left:kind==="pull"?"86%":"44%",top:bounce?"82%":"39%"},
        {left:kind==="knock"?"55%":"68%",top:bounce?"49%":"69%"},{}],1060);
      play(pet,kind==="hurdle"||kind==="land"?"leap":kit.body);
    }
    const short={"Clockwise":"Clock","Counter":"Back","Long first":"Long","Short first":"Short",
      "Left curl":"Left","Right curl":"Right","One trip":"Pair","Shallows":"Edge","Intercept":"Cut","Reverse":"Flip"};
    function buttons(r,slots,slot){
      const start=r.phase==="choose";
      WorldRounds.view(r).labels.forEach((label,i)=>{
        const key=WorldRounds.choices[i];
        slots[(start?0:2)+i]=slot(key,short[label]||label,["icon_mode_left","icon_mode_right","icon_mode_keep"][i],
          i===2?[key]:[key,i?"ArrowRight":"ArrowLeft"],label);
      });
    }
    function board(box,r){
      box.classList.add("field-play");
      if(r.phase==="done"){
        const display=part(box,"outcome-display field-play");
        result(display,r.route,3,r);
        const curled=id==="kitten" && r.ending==="curl";
        const pet=actor(box,curled ? "lights" : "work",id==="kitten" ? 44 : 24,curled ? 55 : 64,37);
        play(pet,r.route ? kit.body : kit.head,1,true);
        return;
      }
      togetherTable(box,r,h,pet=>play(pet,r.route?kit.body:kit.head,1,true));
      const {labels}=WorldRounds.view(r);
      labels.forEach((label,i)=>{
        const binary = labels.length === 2;
        const tap = dock(box, 2+i, binary ? 28+44*i : 20+30*i, 81, "pick " + (binary ? "binary" : "third"));
        const caption=document.createElement("span");
        caption.textContent=label;
        tap.append(caption);
      });
    }
    return {show,touch,care,extra,keepsake,flight,buttons,board};
  }
  return Object.freeze({kits,create});
})();
