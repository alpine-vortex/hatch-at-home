// Woodland scenes for the card and offline bench. Coordinates are percentages
// of the LCD. A sprite's feet sit at the bottom of its transparent canvas.
const WoodlandScenes = (() => {
  const fern = "terrarium_pressedfern", dew = "terrarium_dewdrop", leaf = "pond_willowleaf";
  const kits = {
    deer: { gift: "woodland_fourleafclover", alternate: fern,
      meal: "woodland_fourleafclover", wash: dew, eat: "Lift clover", rinse: "Shake grass",
      invite: "An ear turns toward the trail. Follow the prints?" },
    fox: { gift: leaf, alternate: "woodland_frostedleaf",
      meal: "woodland_wildstrawberry", wash: fern, eat: "Roll berry", rinse: "Stir tuft",
      invite: "A leaf under one paw. Can you sneak it past?" },
    bananaslug: { gift: leaf, alternate: "terrarium_tinymushroom",
      meal: leaf, wash: dew, eat: "Turn leaf", rinse: "Split dew",
      invite: "A trail stops short. Shall we join the glints?" },
  };
  function create(id, age, helpers) {
    const {motion, part, actor, picture, token, dock, toy, maple, mushroom, layer, message, prop, kit, poses} = helpers;
    const deer = id === "deer", fox = id === "fox", slug = id === "bananaslug";
    const child = age === "child";
    const bird = BASE + "/ui/visitor_woodland_chickadee_1.png";
    const heart = BASE + "/ui/stat_heart_full.png";
    const floor = side => side ? 81 : 32; // leave the hideout clear
    const xAt = side => side ? 79 : 21;
    const offset = n => ({left:n + "%"});
    const face = (el, side) => { if (!side) el.style.transform = "translate(-50%,-50%) scaleX(-1)"; };
    // Preserve the trail's topology at every screen ratio. The dark outline
    // keeps silver legible on both the game mat and the daytime floor.
    function path(box, points, kind = "") {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("class", "trail-map " + kind);
      svg.setAttribute("viewBox", "0 0 100 100");
      svg.setAttribute("preserveAspectRatio", "none");
      svg.setAttribute("aria-hidden", "true");
      for (const color of (kind === "furrow" ? ["#855433","#d89758"] : ["#286861","#e8ffff"])) {
        const line = document.createElementNS(svg.namespaceURI, "polyline");
        line.setAttribute("points", points.map(p => p.join(",")).join(" "));
        line.setAttribute("stroke", color);
        svg.append(line);
      }
      box.append(svg);
      return svg;
    }
    function tracks(box, x, y, dir) {
      for (const i of [-1,0,1]) picture(box, prop(kit.gift), x + dir * i * 4, y - i * 9, 7, dir * 20);
    }
    function show(el, key, side, layout) {
      if (key === "head" || key === "body") face(el, side !== "l");
      if (key === "lights" && slug) picture(layer, prop(kit.meal), 33, 78, 22, 66);
      if (key !== "invite") return;
      if (deer) {
        face(el, layout);
        el.style.left = layout ? "50%" : "59%";
        tracks(layer, floor(layout), 80, layout ? 1 : -1);
        motion(el, [{}, {rotate:layout ? "6deg" : "-6deg"}, {}], 680);
      } else if (fox) {
        const pin = picture(layer, prop(kit.gift), 62, 82, 16, 40);
        motion(pin, [offset(80), offset(58), {}], 580);
        motion(el, [{}, {top:"61%"}, {top:"67%"}, {}], 640);
      } else {
        path(layer, [[18,83],[30,73],[39,83]]);
        part(layer, "glint", 77, 78);
        motion(el, [offset(36), {}], 980);
      }
    }
    function touch(el, head, left) {
      const dir = left ? -1 : 1;
      if (deer) {
        motion(el, head ? [{}, {rotate:dir * 7 + "deg"}, {rotate:dir * -3 + "deg"}, {}]
          : [{}, {top:"52%", ...offset(50 + dir * 5)}, {top:"66%"}, {}], 640);
        message(head ? "One ear turns your way." : "A little spring in those steps!");
      } else if (fox) {
        motion(el, [{}, {rotate:dir * -9 + "deg", top:"68%"}, {rotate:dir * 4 + "deg"}, {}], 770);
        message(head ? "A nose tips up to meet you." : child ? "Wrapped in a warm tail." : "A stretch from nose to tail.");
      } else {
        motion(el, [{}, offset(50 + dir * (head ? 8 : -6)), {}], 920);
        part(layer, "glint", 50 - dir * 20, 80);
        message(head ? "Feelers reach out for a pat." : child ? "Curled into a comma!" : "A shy slide back.");
      }
    }
    // Aim the care item at the snout, front paw or leading edge, respectively.
    const tip = (poses.contact[0] - .5) * 46.5;
    const bite = 65 + (poses.contact[1] - .5) * 62;
    function care(key) {
      const eat = key === "feed";
      const item = picture(layer, prop(eat ? kit.meal : kit.wash), 50 + tip + (slug && eat ? 4 : 0), eat ? bite : 81, 14);
      if (eat && deer) motion(item, [offset(76), offset(50 + tip), {}], 520);
      if (!eat && deer) motion(item, [{top:"84%"}, {top:"56%"}, {}], 500);
      if (!eat && fox) motion(item, [{rotate:"-35deg"}, {rotate:"32deg"}, {}], 500);
      if (!eat && slug) motion(item, [offset(32), {}], 520);
    }
    function extra(pet, eat) {
      const x = 50 + tip, src = prop(eat ? kit.meal : kit.wash);
      if (deer) {
        const sprig = picture(layer, eat ? src : prop(kit.detail), x + 6, eat ? 61 : 81, 20);
        motion(sprig, eat ? [{top:"83%"}, {top:"55%"}, {}] :
          [{}, {rotate:"18deg"}, {rotate:"-26deg"}, {}], 810);
        motion(pet, eat ? [{}, offset(57), {}] : [{}, {top:"56%"}, {top:"68%"}, {}], 920);
        if (!eat) for (const i of [-1,0,1]) {
          const drop = picture(layer, src, x + 9 + 8*i, 55 + 9*i, 8);
          motion(drop, [{top:"78%", ...offset(x)}, {top:"38%"}, {}], 820 + i*100);
        }
        message(eat ? "A long sniff of the last clover." : "One high step shakes off the dew.");
      } else if (fox) {
        if (!eat) picture(layer, prop(kit.detail), x, 83, 23);
        const item = picture(layer, src, x, eat ? bite : 69, 13);
        motion(item, eat ? [offset(84), {rotate:"-220deg", ...offset(x)}, {}] :
          [{rotate:"-24deg"}, {rotate:"31deg"}, {}], 680);
        motion(pet, [offset(35), {top:eat ? "57%" : "49%", ...offset(45)}, {top:"68%"}, {}], 860);
        message(eat ? "One paw stops the rolling berry." : "Nose first into the tuft!");
      } else if (eat) {
        const bitten = picture(layer, src, x+6, bite, 20, 45);
        bitten.classList.add("bitten");
        motion(bitten, [{rotate:"-120deg"}, {}], 940);
        message("Little scallops all along the leaf.");
      } else {
        path(layer, [[30,82],[46,86],[70,81]]);
        for (const x of [30,70]) motion(picture(layer, src, x, 80, 13), [offset(50), {}], 670);
        motion(pet, [offset(31),offset(31),{}], 1200);
        message("Two beads joined by a silver thread.");
      }
    }
    function flight(box) {
      if (slug) path(box, [[61,76],[73,65],[85,76],[73,87],[61,76]]);
      const pet = actor(box, deer ? "invite" : "work", slug ? 39 : 49, 64, 44);
      const seed = picture(box, maple, fox ? 63 : 73, 76, 15);
      motion(seed, [{left:"14%",top:"74%",rotate:"-160deg"},
        {left:fox ? "80%" : "46%",top:"37%",rotate:"50deg",offset:.38},
        {left:fox ? "54%" : "73%",top:"76%",offset:.72}, {}], 1100);
      motion(pet, deer ? [{rotate:"-8deg"}, {rotate:"9deg"}, {}] : fox ?
        [offset(28), {top:"49%", ...offset(55)}, {top:"68%"}, {}] : [offset(25), {}], 1050);
    }
    function keepsake(box, route, tier, arrival, layout) {
      const x = arrival ? (fox ? 76 : 68) : 82, span = arrival ? 20 : 11;
      if (deer) {
        const side = 1 - layout, pos = arrival ? floor(side) : x;
        tracks(box, pos, 77, route ? -1 : 1);
        picture(box, prop(route ? kit.alternate : kit.gift), pos + 7, 81, 14);
        if (tier >= 2) picture(box, bird, pos - 5, 61, 13);
        if (arrival) {
          const pet = actor(box, "invite", side ? 50 : 60);
          face(pet, side);
          motion(pet, [{}, offset(side ? 55 : 56), {}], 900);
        }
      } else if (fox) {
        path(box, route ? [[x-span,84],[x+6,84],[x+6,69],[x-4,69]] :
          [[x-span,84],[x+7,67]], "furrow");
        if (tier >= 2) picture(box, prop(kit.alternate), x+3, 72, 16);
        if (arrival) motion(actor(box, "work"), [offset(36), {top:"53%"}, {}], 780);
        const pin = picture(box, prop(kit.gift), x-4, 82, 15, 58);
        if (arrival) motion(pin, [offset(85), {}], 720);
      } else {
        const points = route ? [[x-span,80],[x-span/2,66],[x,80],[x+span/2,66],[x+span,80]]
          : [[x-span,76],[x,64],[x+span,76],[x,88],[x-span,76]];
        path(box, points);
        if (tier >= 2) picture(box, route ? mushroom : prop(kit.gift), x+span, 76, 13);
        if (arrival) motion(actor(box, "work", 43, 57, 37),
          [{left:"35%", top:"62%"}, {left:route ? "45%" : "55%", top:"51%"}, {}], 1070);
      }
      if (tier === 3) part(box, "glint", deer && arrival ? floor(1-layout) : x, 58);
    }
    const choices = r => r.phase === "choose" || r.phase === "feint";
    function labels(r) {
      if (choices(r)) return WoodlandRules.routes[id];
      if (r.phase === "listen") return ["Wait","Walk"];
      if (r.phase === "trail") return r.miss ? ["Rotate"] : ["Up","Down"];
      return ["Left","Right"];
    }
    function buttons(r, slots, slot) {
      labels(r).forEach((label,i) => {
        if (label === "Rotate") {
          slots[4] = slot("rotate", label, "icon_mode_restart", ["x"], "Rotate piece");
          return;
        }
        const key = i ? "b" : "a", side = i ? "Right" : "Left";
        const keys = [key,"Arrow"+side];
        if (r.phase === "trail") keys.push("Arrow"+label);
        const icon = r.phase === "trail" ? label : side;
        const action = { hide:"Hide under", escape:"Flick", prints:"Step", crossing:"Cross" }[r.phase];
        slots[(r.phase === "choose" ? 0 : 2)+i] =
          slot(key, label, "icon_mode_"+icon.toLowerCase(), keys,
            action ? action+" "+side.toLowerCase() : label === "Turn" ? "Double back" : label);
      });
    }
    function targets(box, r, favorite) {
      const garden = r.phase === "trail";
      labels(r).forEach((label,i) => {
        const rotate = label === "Rotate";
        const pos = rotate ? 50 : garden ? xAt(i) : choices(r) ? 54 + i*30 : xAt(i);
        const selected = choices(r) && favorite === i;
        const index = rotate ? 4 : (r.phase === "choose" ? 0 : 2)+i;
        const tap = dock(box, index, pos, garden ? 83 : 65,
          "pick" + (garden ? " bend" : "") + (selected ? " favorite" : ""));
        if (selected) {
          tap.setAttribute("aria-label", tap.getAttribute("aria-label") + ", favorite");
          token(box, heart, pos+9, 41, 8).classList.add("front");
        }
        if (choices(r)) token(box, prop(i ? kit.alternate : kit.gift), pos, 57, 21, fox && i ? 70 : 0);
        if (garden && !rotate) token(box, prop(r.route ? kit.alternate : kit.gift), pos-7, 83, 11, i ? 40 : -40);
        part(box, "tag", garden && !rotate ? pos+5 : pos, garden ? 83 : 81).textContent = label;
      });
    }
    function crossing(box, r) {
      const done = r.phase === "done", prints = r.phase === "prints", listen = r.phase === "listen";
      const side = prints ? r.prints : r.rustle;
      const x = xAt(side), dir = side ? 1 : -1;
      for (const i of [0,1]) {
        const plant = token(box, prop(r.route ? kit.alternate : kit.gift), xAt(i)-8, 66, 13);
        if (!prints && i === side) motion(plant, [{rotate:"20deg"},{rotate:"-24deg"},{}], 610);
      }
      // The finished board adds Toss above the right shrub. Keep the
      // entire trail and the chickadee's flight below its tap target.
      const belowToss = done && side;
      if (prints || (!listen && !r.wait)) tracks(box, belowToss ? 85 : x+2, belowToss ? 73 : 57, dir);
      if (listen) {
        token(box, prop(kit.detail), x, 56, 20);
        part(box,"notch",x,39);
        token(box, prop(kit.alternate), xAt(1-side), 58, 16);
      } else if (r.wait) {
        const guest = token(box, bird, belowToss ? 87 : x+3, belowToss ? 74 : 52, 19);
        motion(guest, [{top:belowToss ? "83%" : "65%"}, {}], 670);
      }
      const pet = actor(box, done ? "work" : "invite", done ? (r.crossing ? 63 : 34) : 50, done ? 67 : 62, done ? 38 : 34);
      face(pet, done ? r.crossing : side);
      if (done) motion(pet, [offset(50), {top:"49%"}, {}], 840);
      else if (listen) motion(pet, [offset(xAt(r.prints)), {top:"56%"}, {}], 620);
      else if (r.miss) motion(pet, [{},offset(50-dir*5),{}], 430);
    }
    function feint(box, r) {
      const done = r.phase === "done", choose = r.phase === "feint", hide = r.phase === "hide";
      const guard = r.guard ?? r.layout;
      const x = choose ? 19 : guard ? 61 : 39;
      const pet = actor(box, hide || choose ? "invite" : "work", x, 59, choose ? 37 : 40);
      face(pet, choose ? r.tuft : hide ? guard : 1-guard);
      if (choose) {
        token(box, prop(kit.detail), 20, 77, 18);
        token(box, prop(kit.alternate), r.tuft ? 29 : 10, 73, 14).classList.add("front");
        return;
      }
      for (const i of [0,1]) token(box, prop(kit.detail), xAt(i), 61, 19);
      if (!done) part(box,"notch",xAt(guard),39);
      if (hide) return;
      const end = done ? xAt(r.exit) : xAt(r.leaf);
      const start = done && r.route ? xAt(1-r.exit) : xAt(r.tuft);
      path(box, r.route ? [[start,57],[start,72],[end,72],[end,57]] : [[start,71],[end,61]], "furrow");
      const lure = token(box, prop(kit.gift), end, done ? 65 : 60, 15, 28);
      lure.classList.add("front");
      motion(lure, [offset(done ? xAt(r.leaf) : start), {top:r.route ? "84%" : "46%"}, {}], 740);
      motion(pet, r.miss ? [{}, offset(xAt(guard)), {}] :
        [offset(r.layout ? 63 : 37), {top:"46%"}, {}], 650);
    }
    function garden(box, r) {
      const points = [[23,51]], done = r.phase === "done";
      const advance = bend => {
        const [x,y] = points.at(-1);
        return [x + (r.route ? 14 : points.length <= 2 ? 27 : -27), y + (bend ? 16 : -16)];
      };
      for (const bend of r.steps) points.push(advance(bend));
      if (r.route) token(box, mushroom, 82, done ? 62 : 48, 16);
      else token(box, prop(kit.gift), 19, 48, 13);
      if (points.length > 1) {
        path(box, points);
        const [x,y] = points.at(-1), [px,py] = points.at(-2);
        token(box, prop(kit.detail), (x+px)/2, (y+py)/2, 13, Math.atan2(y-py,x-px)*180/Math.PI);
      }
      for (const [x,y] of points.slice(1)) token(box, prop(r.route ? kit.alternate : kit.gift), x,y,10);
      const [x,y] = points.at(-1);
      if (!done) {
        const target = WoodlandRules.bend(r);
        for (const bend of target == null ? [0,1] : [target]) part(box,"glint",...advance(bend));
        if (r.miss) {
          const [dx,dy] = advance(1-target);
          const wrong = token(box, prop(r.route ? kit.alternate : kit.gift), (x+dx)/2, Math.min(67,Math.max(43,(y+dy)/2)), 13, target ? -40 : 40);
          wrong.classList.add("gap");
        }
      }
      const pet = actor(box,"work", done && r.route ? x-9 : x, y-8, 24);
      const back = !r.route && points.length > 3;
      face(pet,!back);
      if (points.length > 1 && !r.miss) {
        const [px,py] = points.at(-2);
        motion(pet, [{left:px+"%",top:py-8+"%"}, {}], 650);
      }
    }
    function board(box, r, favorite) {
      const done = r.phase === "done";
      if (!done) targets(box,r,favorite);
      if (deer) crossing(box,r);
      else if (fox) feint(box,r);
      else garden(box,r);
      if (done) {
        token(box,heart,50,87,9);
        // Leave both heights of the zigzag clear of the toss target.
        const [x,y] = slug ? [17,81] : [86,39];
        token(box,maple,x,y,16).classList.add("front");
        dock(box,4,x,y,"single");
      }
    }
    return {show, touch, care, extra, flight, keepsake, buttons, board};
  }
  return {kits, create};
})();
