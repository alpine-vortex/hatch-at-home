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
  kit("ferret",sock,"hearth_button",sock,ribbon,"Lift cloth","Tap tunnel","leap","dive","sleeve","A sock’s gone missing.");
  kit("otter",stone,pearl,leaf,dust,"Unroll kelp","Tap glint","tuck","roll","balance","A shell with a hidden pattern.");
  kit("octopus","tidepool_bottle","hearth_button",pearl,stone,"Press ring","Stir sand","coil","stamp","jar","Hold the jar for me?");
  kit("seal",glass,drop,pearl,drop,"Tap bead","Tap spray","fan","tap","wake","My whiskers found a wake.");
  kit("hermitcrab","woodland_snailshell",shell,seed,shell,"Shift crumb","Brush rim","peek","pluck","knock","Two neighbors need a better fit.");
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
    function keepsake(box,route,tier,arrival) {
      const x=arrival?71:81, size=arrival?24:16;
      const piece=route?kit.alternate:kit.gift;
      const base=picture(box,prop(piece),x,78,size,route?24:-8);
      if(tier>=2)picture(box,prop(piece),route?x:x-10,route?66:82,size*.63,route?-20:11);
      if(tier===3)part(box,"glint",x+7,61);
      if(arrival){
        const pet=actor(box,"work",44,64,44);
        motion(base,[{}, {top:route?"66%":"81%",rotate:"28deg"},{}],880);
        play(pet,route?kit.body:kit.head);
      }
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
        if(r.id==="kitten"){
          // Stay on the ending through the save, Retry and Toss. The keepsake
          // lives beside the pet once the player leaves the quilt.
          const curled=r.ending==="curl";
          const quilt=part(box,"play-mark quilt nest",46,79);
          quilt.classList.toggle("tucked",curled);
          const cat=actor(box,curled?"lights":"work",43,62,49);
          if(curled){
            picture(box,prop(kit.detail),64,75,14);
            motion(cat,[{top:"55%"},{top:"64%"},{}],750);
          }else{
            const mouse=token(box,toy("hearth_toymouse"),57,79,21);
            mouse.classList.add("caught");
            motion(mouse,[{left:"72%"},{}],360);
            motion(cat,[{left:"24%",top:"52%"},{top:"43%"},{top:"66%"},{}],610);
          }
        }else keepsake(box,r.route,2,true);
        token(box,maple,84,40,16);
        dock(box,4,84,40,"single");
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
